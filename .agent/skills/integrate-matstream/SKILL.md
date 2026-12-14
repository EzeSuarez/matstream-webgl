---
name: integrate-matstream-webgl
description: Integrate @matstream/webgl into any WebGL, Three.js, PlayCanvas, or custom 3D web engine.
---
# Integrate `@matstream/webgl`

1. Create a `MatStreamClient` (public fill needs no keys; keyed zones take `projectId` + `apiKey`).
2. Create a `SessionAdPool` with the client (`poolSize: 4`, `refreshIntervalMs: 60_000`) and call `pool.start()`.
3. For each 3D billboard/surface, create an `AttentionTracker({ zoneId, maxDistance, minDot })`.
4. Render the assigned `AdData.mediaUrl` onto your WebGL texture using `computeCropFitUV(width, height, formatOrAspect)` for UV scaling/offset.
5. On each frame (or throttled), call `tracker.sample(dt, { cameraPos, cameraForward, targetPos, isOccluded })`.
6. Every 30s, call `tracker.flush(meta)` and pass non-null events to `client.postEvent(event)`.
7. On user click/interact, call `client.postEvent(tracker.createClickEvent(meta))` and open `ad.qrContent` if present.
8. Check `shouldShowQR(ad, qrRule)` before rendering a QR overlay.
