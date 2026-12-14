import test from "node:test";
import assert from "node:assert/strict";
import {
  AttentionTracker,
  MatStreamClient,
  SessionAdPool,
  computeCropFitUV,
  detectAdLayout,
  detectMediaKind,
  shouldShowQR,
} from "../dist/index.js";

test("detectAdLayout classifies landscape, portrait, and square creatives", () => {
  assert.equal(detectAdLayout(1920, 1080), "landscape");
  assert.equal(detectAdLayout(1080, 1920), "portrait");
  assert.equal(detectAdLayout(1024, 1024), "square");
  assert.equal(detectAdLayout(0, 0), "landscape");
});

test("computeCropFitUV crops horizontally when media is wider than target", () => {
  const uv = computeCropFitUV(1920, 1080, "SQUARE_1X1");
  assert.ok(Math.abs(uv.uScale - 1080 / 1920) < 1e-6);
  assert.equal(uv.vScale, 1);
  assert.ok(Math.abs(uv.uOffset - (1 - uv.uScale) * 0.5) < 1e-6);
  assert.equal(uv.vOffset, 0);
});

test("computeCropFitUV crops vertically when media is taller than target", () => {
  const uv = computeCropFitUV(500, 500, "BANNER_4X1");
  assert.equal(uv.uScale, 1);
  assert.ok(Math.abs(uv.vScale - 0.25) < 1e-6);
  assert.equal(uv.uOffset, 0);
  assert.ok(Math.abs(uv.vOffset - 0.375) < 1e-6);
});

test("computeCropFitUV accepts numeric aspect ratio for auto format", () => {
  const uv = computeCropFitUV(1600, 900, 16 / 9);
  assert.equal(uv.uScale, 1);
  assert.equal(uv.vScale, 1);
  assert.equal(uv.uOffset, 0);
  assert.equal(uv.vOffset, 0);
});

test("detectMediaKind identifies image, gif, and video URLs with query strings", () => {
  assert.equal(detectMediaKind("https://cdn.example.com/ad.mp4?token=123"), "video");
  assert.equal(detectMediaKind("https://cdn.example.com/ad.webm"), "video");
  assert.equal(detectMediaKind("https://cdn.example.com/ad.gif?v=2"), "gif");
  assert.equal(detectMediaKind("https://cdn.example.com/ad.png"), "image");
});

test("shouldShowQR enforces toggle rule by default and supports legacy any-link", () => {
  const linkOnly = { qrActive: false, qrContent: "https://matstream.live/r/abc" };
  const toggleOn = { qrActive: true, qrContent: "https://matstream.live/r/abc" };
  const emptyLink = { qrActive: true, qrContent: "" };

  assert.equal(shouldShowQR(linkOnly), false);
  assert.equal(shouldShowQR(linkOnly, "toggle"), false);
  assert.equal(shouldShowQR(linkOnly, "any-link"), true);
  assert.equal(shouldShowQR(toggleOn, "toggle"), true);
  assert.equal(shouldShowQR(emptyLink, "toggle"), false);
});

test("MatStreamClient falls back to public fill on 401/404 and backs off on 5xx", async () => {
  let now = 1_000;
  const calls: string[] = [];

  const mockFetch = (async (input: RequestInfo | URL) => {
    const url = String(input);
    calls.push(url);

    if (url.includes("/api/ads?")) {
      return new Response(JSON.stringify({ id: "none" }), { status: 404 });
    }
    if (calls.length === 2) {
      return new Response(
        JSON.stringify({
          id: "camp-1",
          mediaUrl: "https://cdn.matstream.live/banner.png",
          mediaType: "IMAGE",
          qrActive: true,
          qrContent: "https://matstream.live/r/camp1",
        }),
        { status: 200 }
      );
    }
    return new Response("server error", { status: 503 });
  }) as typeof fetch;

  const client = new MatStreamClient({
    projectId: "proj-1",
    apiKey: "key-1",
    fetchFn: mockFetch,
    nowFn: () => now,
    initialBackoffMs: 10_000,
    maxBackoffMs: 300_000,
  });

  const ad = await client.fetchAd({ zoneId: "zone-a" });
  assert.equal(ad?.id, "camp-1");
  assert.equal(calls.length, 2);

  // Trigger 503 -> should engage 10s backoff
  const failed = await client.fetchAd();
  assert.equal(failed, null);
  assert.equal(client.getBackoffRemainingMs(), 10_000);

  // Blocked while within backoff window (no extra fetch call)
  const blocked = await client.fetchAd();
  assert.equal(blocked, null);
  assert.equal(calls.length, 3);

  // Advance clock past backoff -> second 503 doubles backoff to 20s
  now += 10_000;
  await client.fetchAd();
  assert.equal(client.getBackoffRemainingMs(), 20_000);
});

test("SessionAdPool deduplicates campaigns and keeps last-good pool on refresh failure", async () => {
  let failAll = false;
  let seq = 0;
  const ids = ["camp-a", "camp-b", "camp-a", "camp-c"];

  const client = new MatStreamClient({
    fetchFn: (async () => {
      if (failAll) return new Response("err", { status: 500 });
      const id = ids[seq++ % ids.length];
      return new Response(
        JSON.stringify({ id, mediaUrl: `https://cdn.example.com/${id}.jpg` }),
        { status: 200 }
      );
    }) as typeof fetch,
  });

  const pool = new SessionAdPool(client, { poolSize: 4 });
  const ads = await pool.refresh();
  assert.equal(ads.length, 3);

  const pick1 = pool.pickForZone("BILLBOARD_1");
  const pick2 = pool.pickForZone("BILLBOARD_1");
  assert.equal(pick1?.id, pick2?.id);

  // Subsequent failed refresh preserves previous pool
  failAll = true;
  const afterFail = await pool.refresh();
  assert.equal(afterFail.length, 3);
  pool.dispose();
});

test("AttentionTracker enforces distance, view cone, occlusion, and 1s minViewSeconds", () => {
  const tracker = new AttentionTracker({
    zoneId: "ZONE_1",
    maxDistance: 50,
    minDot: 0.5,
    minViewSeconds: 1.0,
  });

  // Looking directly at target at distance 10
  assert.equal(
    tracker.sample(0.6, {
      cameraPos: { x: 0, y: 0, z: 0 },
      cameraForward: { x: 0, y: 0, z: 1 },
      targetPos: { x: 0, y: 0, z: 10 },
      isOccluded: false,
    }),
    true
  );

  // Occluded -> ignored
  assert.equal(
    tracker.sample(1.0, {
      cameraPos: { x: 0, y: 0, z: 0 },
      cameraForward: { x: 0, y: 0, z: 1 },
      targetPos: { x: 0, y: 0, z: 10 },
      isOccluded: true,
    }),
    false
  );

  // Too far -> ignored
  assert.equal(
    tracker.sample(1.0, {
      cameraPos: { x: 0, y: 0, z: 0 },
      cameraForward: { x: 0, y: 0, z: 1 },
      targetPos: { x: 0, y: 0, z: 100 },
    }),
    false
  );

  // Still below 1.0s -> flush returns null
  assert.equal(tracker.flush({ campaignId: "c1", deviceId: "d1" }), null);

  // Add another 0.6s -> total 1.2s
  tracker.sample(0.6, {
    cameraPos: { x: 0, y: 0, z: 0 },
    cameraForward: { x: 0, y: 0, z: 1 },
    targetPos: { x: 0, y: 0, z: 20 },
  });

  const ev = tracker.flush({ campaignId: "c1", deviceId: "d1", mapName: "arena" });
  assert.ok(ev);
  assert.equal(ev.eventType, "VIEW");
  assert.equal(ev.viewTime, 1.2);
  assert.equal(ev.distance, 15);
  assert.equal(ev.impressionCount, 2);
  assert.equal(ev.mapName, "arena");
  // Counters reset after flush
  assert.equal(tracker.getAccumulatedViewTime(), 0);
});
