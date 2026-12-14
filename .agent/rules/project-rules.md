# MatStream WebGL Project Rules
- Keep `src/` 100% engine-agnostic (plain TypeScript + standard Web APIs only).
- Preserve exact crop-to-fit math matching Unreal Engine 1.2 (`src/crop.ts`).
- Respect rate limits: batch `VIEW` events every 30s (min 1s viewTime), send `CLICK` immediately.
- On 5xx/network failure, keep the last working ad and back off exponentially (10s -> 300s).
- Keep `package.json` `"private": true` until publishing is explicitly approved.
