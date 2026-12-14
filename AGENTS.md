# AGENTS.md — `@matstream/webgl`

## Purpose
Engine-agnostic TypeScript core for MatStream spatial media on the web:
- Ad delivery client (`GET /api/ads`, `GET /api/ads/public`) with fallback & exponential backoff
- Session ad pool & rotation
- Crop-to-fit UV math (matching Unreal Engine plugin 1.2)
- Spatial attention tracker & analytics reporting (`POST /api/analytics`)
- Browser media loading (image, GIF, video)

## Hard Rules
1. **Zero runtime engine dependencies**: Never import Babylon.js, Three.js, or PlayCanvas in `src/`.
2. **Contract source of truth**: Follow `docs/api-contract.md` strictly. Do not invent undocumented API fields.
3. **Never start dev servers or launch browser automation** without explicit user permission.
4. **Respond in English**, ultra-concise and direct.
5. **Test every change**: Run `npm test` and `npm run build` after edits.

## Commands
- `npm run build` — compile TypeScript ESM + `.d.ts` to `dist/`
- `npm test` — run Node built-in unit tests (`node --test`)
- `npm run typecheck` — `tsc --noEmit`

## Key Files
- `llms.txt` — AI-first quickstart index
- `docs/api-contract.md` — HTTP delivery & telemetry contract
- `ROADMAP.md` — ordered milestones and open decisions
- `src/client.ts` — network client, retry backoff, device ID, `shouldShowQR`
- `src/pool.ts` — session campaign pool & per-zone assignment
- `src/crop.ts` — crop-to-fit UV math + `detectAdLayout` (`landscape`/`portrait`/`square`)
- `src/attention.ts` — view cone, distance, occlusion accumulation
- `src/media.ts` — image/GIF/video browser loader
