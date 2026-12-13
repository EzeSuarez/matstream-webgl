# matstream-webgl

> **Status: pre-release. Not published. No stable API yet.**

MatStream for plain WebGL: fetch live ads from the MatStream cloud, show them on
any 3D surface, and report real attention (views, clicks) back to the dashboard.
This is the engine-agnostic **core**. Engine adapters build on top of it:

| Package | Repo | Status |
|---|---|---|
| `@matstream/webgl` (this) | `matstream-webgl` | Skeleton |
| `@matstream/babylon` | `matstream-babylon` | Skeleton |
| Unreal Engine plugin | on Fab | **Live** (UE 5.4 – 5.9) |
| Unity, Meta Quest | none yet | Planned |

## What the core will do

- **Client:** fetch ads (public network fill or your own keyed zones), with
  fallback, retry and backoff.
- **Session ad pool:** a few unique campaigns shared by every surface, one
  decoded texture per creative, periodic refresh (rotation).
- **Media:** images, animated GIFs, MP4/WebM video; crop-to-fit UV helper.
- **Attention tracking:** distance, view angle, occlusion hook, 30 s `VIEW`
  reports, instant `CLICK`, QR/click-through handling.
- **Zero dependencies on a 3D engine:** you give it textures and camera data; it
  gives you the current creative and takes care of reporting.

The behaviour mirrors the Unreal plugin 1.2 so a campaign looks and bills the
same on every platform.

## Start here

- [`docs/api-contract.md`](docs/api-contract.md): the endpoints, payloads, error
  handling and view rules. A developer can integrate from this alone today.
- [`ROADMAP.md`](ROADMAP.md): what is planned and in what order.

## License

Copyright © 2026 EazyLabs / MatStream. All rights reserved. See `LICENSE`.
