# Local Development Guide — trulense

## Prerequisites

- **Node.js:** v20+ (developed and verified on **v24.21.0** with native TypeScript execution)
- **npm:** Use `npm.cmd` in Windows PowerShell if `npm.ps1` is blocked by execution policy.

## Running Locally (Phase 2 Full-Stack)

1. **Install dependencies:**
   ```powershell
   npm.cmd ci
   ```
2. **Start the local backend API (Terminal 1):**
   ```powershell
   npm.cmd run dev:api
   ```
   The API listens on `http://localhost:3001` with `AUTH_MODE=local-demo` and persists to `.local-data/trulense-store.json`. No AWS credentials or cloud services are required.

3. **Start the frontend (Terminal 2):**
   - Demo mode (default): `npm.cmd run dev`
   - Connected to local API: create `.env.local` with `VITE_DATA_MODE=api` and `VITE_API_BASE_URL=http://localhost:3001`, then run `npm.cmd run dev`. If the API is offline, the frontend falls back gracefully to demo data.

## Verification Scripts

```powershell
npm.cmd run lint       # ESLint across frontend, shared, and backend
npm.cmd run typecheck  # Strict TypeScript checks (frontend + server)
npm.cmd test           # Vitest unit, domain, and API integration tests
npm.cmd run build      # Production frontend bundle to dist/
```

## Notes

- **Rollup WASM Override:** `package.json` overrides `rollup` to `@rollup/wasm-node` so Vite/Vitest run cleanly on Windows environments where Application Control blocks native `.node` addons.
- **Local Persistence Limitation:** `LocalJsonStore` is single-process and intended only for local development/testing. Production concurrency requires Amazon DynamoDB.
