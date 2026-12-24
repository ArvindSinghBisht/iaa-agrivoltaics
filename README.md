# IAA Agrivoltaics

This repository hosts the **India Agrivoltaics Alliance (IAA)** WP1 full-stack portal.

## Application

- **`iaalliance/`** — **WP1 full-stack 0.5** (Next.js 16). Served at `/portal/index.html` (and redirected from `/`). Includes the WP1 explorer, Projects register, Plan layout calculator, Guide, `/backend/` admin console, and `/api/v1/wp1/dashboard/*` APIs backed by PostgreSQL (with bundled `data/wp1-dashboard-snapshot.json` fallback when `DATABASE_URL` is unset).

```bash
cd iaalliance
npm ci
npm run setup
npm run dev
```

Open http://localhost:3000/portal/index.html (or http://localhost:3000/).

### Vercel deployment

Set the Vercel project **Root Directory** to `iaalliance` (framework: **Next.js**, default `npm run build`).

For live database-backed routes and shared rate limiting on Vercel, add `DATABASE_URL` (pooled PostgreSQL/Neon connection). Vercel sets `NODE_ENV=production` automatically. See [iaalliance/docs/DEPLOYMENT_WP1.md](iaalliance/docs/DEPLOYMENT_WP1.md) and [iaalliance/START_HERE.md](iaalliance/START_HERE.md) for details.

## Archived legacy apps & theme previews

Earlier editions (`IAA-NextJS-Backend/`, `iaa-agrivoltaics-portal/`) and generated theme preview copies (`theme-apps/`) are preserved on the **`archive/legacy-apps`** branch to keep `main` clean.

## Notes

- Requires Node.js 22 or newer (and PostgreSQL 16 with PostGIS for database-backed API routes).
- Do not commit `.env` or `node_modules/`.
