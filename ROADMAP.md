# Roadmap: matstream-webgl

Order matters: each step is shippable and tested before the next.

- [ ] **0. Contract** — `docs/api-contract.md` agreed (QR rule, error handling).
- [x] **1. Client** — `fetchAd()`, public + keyed, typed response, fallback, retry/backoff.
- [x] **2. Telemetry** — `postEvent()`, `deviceId`, 30 s VIEW batching, instant CLICK, 429 handling.
- [x] **3. Session pool + rotation** — N unique campaigns, stable pick per zone, refresh timer, keep-last-on-failure.
- [x] **4. Media** — image / GIF (decode + frame timing) / video; crop-to-fit helper; size and frame caps.
- [x] **5. Attention tracker** — distance, view cone, occlusion callback, accumulate, report.
- [x] **6. Example** — one plain-WebGL page that shows an ad on a quad.
- [ ] **7. Package + publish** — build, types, npm `@matstream/webgl` (decision pending: public vs private).
- [ ] **8. Port the strict view rules** (IAB-style) once the platform defines them.

Open decisions:

- QR rule: toggle decides (Unreal 1.2) vs any link shows a QR (web clients today).
- Licensing and whether the package is public.
