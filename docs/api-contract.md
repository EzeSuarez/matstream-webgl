# MatStream delivery & telemetry contract

Everything a client needs to show MatStream ads and report views. This is what
the Unreal plugin 1.2 and the Babylon/WebGPU web clients already use today.
Source of truth: the `matStreamLive` dashboard (`src/app/api/...`).

- **Base URL:** `https://matstream.live`
- **CORS:** open (`Access-Control-Allow-Origin: *`) for `/api/*`, so a browser can
  call these endpoints directly. The existing web games proxy through their own
  backend only to keep any future key off the client.

## 1. Fetch an ad

### Public network fill (no account, no key)

```
GET /api/ads/public
```

Returns one random **network** campaign (active, funded advertiser). Call it
several times to collect distinct campaigns (the Unreal plugin makes 4 parallel
calls and keeps the unique ones).

> After the planned change in the dashboard, only campaigns **not bound to a
> zone or project** are served here. Studio campaigns stay private to their own
> keyed zones. (Written 2026-12-13; confirm it is deployed before relying on it.)

### Keyed (your project's own zones)

```
GET /api/ads?projectId=<PROJECT_ID>&zoneId=<ZONE_ID>
Authorization: Bearer <PROJECT_API_KEY>
```

Alternative form: `GET /api/v1/delivery?zoneId=<ZONE_ID>` with header
`x-api-key: <PROJECT_API_KEY>`. (Present in the dashboard; not used by the
shipped clients yet. Verify its response before depending on it.)

Errors you must handle:

| Status | Meaning | What clients do |
|---|---|---|
| 401 | Missing/invalid API key | Fall back to the public fill |
| 404 | `Zone not found in this project` (body has `id:"none"`) | Fall back to the public fill |
| 429 or fallback payload | Rate limited (100 req / 10 s per key, 60 / 10 s per IP on public) | Server returns a branded fallback ad; just render it |
| 5xx | Server error | Keep the current ad, retry with backoff (10 s, doubling, max 300 s) |

### Response

```json
{
  "id": "campaign uuid",
  "mediaUrl": "https://... (signed, valid ~2 hours; may be .png/.jpg/.gif/.mp4/.webm)",
  "mediaType": "IMAGE | VIDEO | ...",
  "qrActive": true,
  "qrContent": "https://matstream.live/r/<shortCode>",
  "videoSoundEnabled": false,
  "videoSoundRadius": 1200.0,
  "warning": "optional, keyed route only"
}
```

| Field | Notes |
|---|---|
| `mediaUrl` | Detect video by extension (`.mp4`, `.webm`, `.m3u8`). `.gif` is an animated image and must be decoded/played by the client. Cache by URL. |
| `qrActive` | Mirrors the dashboard's **Generate QR code overlay** toggle. |
| `qrContent` | A click-through link. Empty when the campaign has no QR and no action URL. |
| `videoSoundEnabled`, `videoSoundRadius` | 3D audio: audible within the radius (world units), linear falloff. |

**QR rule used by the Unreal plugin 1.2:** show the QR only when
`qrActive && qrContent != ""`. An action URL with the toggle off just makes the
billboard clickable. *Open question:* the current web clients draw a QR
whenever `qrContent` is non-empty and ignore `qrActive`; align on one rule
before the SDKs ship.

## 2. Report telemetry

```
POST /api/analytics
Content-Type: application/json
Authorization: Bearer <PROJECT_API_KEY>      (optional)
```

Without the header the event is attributed to the public network. With a valid
key it is attributed to your zone. An invalid key returns 401.

```json
{
  "campaignId": "campaign uuid (required)",
  "zoneId": "your zone id, or PUBLIC_NETWORK",
  "eventType": "VIEW | CLICK",
  "viewTime": 12.5,
  "distance": 640.0,
  "impressionCount": 25,
  "deviceId": "stable per-install UUID",
  "mapName": "level / scene name",
  "movementState": "STATIONARY | WALKING | DRIVING_OR_RUNNING"
}
```

- Rate limit: **15 events / 10 s** per IP + `deviceId`; above that the server
  answers `429`. Batch: send one `VIEW` per zone every 30 s, not per frame.
- Views are what advertisers are billed on, so send only attention that really
  happened (see the rules below).

## 3. When does a view count? (reference implementation)

The Unreal plugin counts view time for a zone only while **all** are true:

1. The camera is within `MaxViewDistance` of the surface (default 3000 uu).
2. The surface centre is inside the view cone: dot(camera forward, direction to
   surface) ≥ `MinDotProductViewAngle` (default 0.3).
3. Nothing opaque blocks a ray from the camera to the surface centre.

Accumulate `viewTime`, the summed distance and the sample count. Every 30 s, if
`viewTime ≥ 1 s`, send a `VIEW` and reset the counters. Send a `CLICK`
immediately when the player opens the link.

Stricter, industry-style rules (screen share, surface angle, 5-ray visibility,
anti-AFK, frequency capping) are planned for the whole platform; see the
dashboard repo's `TODO.md`.
