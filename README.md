# IAA Agrivoltaics

This repository contains the **India Agrivoltaics Alliance (IAA)** WP1 full-stack portal along with earlier standalone/backend editions and generated theme previews.

## Primary app (production)

- **`IAALLAINCE/`** — **WP1 full-stack 0.5** (Next.js 16). This is the active portal served at `/portal/index.html` (and redirected from `/`). It exposes the WP1 explorer, Projects register, Plan layout calculator, Guide, `/backend/` admin console, and `/api/v1/wp1/dashboard/*` APIs backed by PostgreSQL (with bundled `data/wp1-dashboard-snapshot.json` fallback when `DATABASE_URL` is unset).

```bash
cd IAALLAINCE
npm ci
npm run setup
npm run dev
```

Open http://localhost:3000/portal/index.html (or http://localhost:3000/).

### Vercel deployment

Set the Vercel project **Root Directory** to `IAALLAINCE` (framework: **Next.js**, default `npm run build`). Do **not** point Vercel at `iaa-agrivoltaics-portal/` — that is the older standalone explorer.

For database-backed routes and shared rate limiting on Vercel, configure `DATABASE_URL` (pooled PostgreSQL/Neon connection) and `NODE_ENV=production`. See `IAALLAINCE/docs/DEPLOYMENT_WP1.md` and `IAALLAINCE/START_HERE.md` for full deployment and environment details.

## Other directories in this repository

- `theme-apps/` — generated theme preview copies of `IAALLAINCE/` (`iaa-field-atlas`, `iaa-cartograph`, `iaa-solar-ledger`, `iaa-daylight-lab`)
- `IAA-NextJS-Backend/` — earlier backend v0.3.0 with an older embedded portal
- `iaa-agrivoltaics-portal/` — earlier standalone explorer (Next.js 15, static `data/information-layer.json`, `#plan` 5-step wizard)
- `tools/chrome-devtools-mcp/` — MCP helper manifest (run `npm ci` inside that folder if needed; `node_modules/` is ignored)

## Legacy apps (reference only)

### `IAA-NextJS-Backend`

```bash
cd IAA-NextJS-Backend
npm ci
cp .env.example .env
npm run db:check
npm run db:migrate
ALLOW_DEMO_SEED=true npm run db:seed:dev
npm run dev -- -H 0.0.0.0 -p 38471
```

### `iaa-agrivoltaics-portal`

```bash
cd iaa-agrivoltaics-portal
npm run dev
```

## Notes

- Requires Node.js 22 or newer (and PostgreSQL 16 with PostGIS for database-backed API routes).
- Do not commit `.env` or `node_modules/`.
