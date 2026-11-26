# IAA Agrivoltaics

Two apps live in this workspace:

- `IAA-NextJS-Backend` — Next.js API for WP1, WP2, WP3, and administration, plus the integrated portal
- `iaa-agrivoltaics-portal` — standalone portal for the information explorer, farm planning, and local monitoring drafts

The integrated portal is served by the backend at `/`. It loads the Information Layer through `/api/v1/wp1/information-layer`. The standalone portal reads `data/information-layer.json` from its own folder.

## Requirements

- Node.js 22 or newer
- PostgreSQL 16 with PostGIS for database-backed API routes

## Backend

```bash
cd IAA-NextJS-Backend
npm ci
cp .env.example .env
```

Set `DATABASE_URL` and `MIGRATION_DATABASE_URL` in `.env` to a direct PostgreSQL connection. `MIGRATION_DATABASE_URL` must not be a pooled Neon host. Then:

```bash
npm run db:check
npm run db:migrate
ALLOW_DEMO_SEED=true npm run db:seed:dev
npm run dev -- -H 0.0.0.0 -p 38471
```

`db:seed:dev` inserts an illustrative draft project (`WP1-DEMO-001`). It is not a public release. Protected monitoring and admin routes still need a real OIDC provider (`OIDC_ISSUER`, `OIDC_AUDIENCE`, `OIDC_JWKS_URL`) and a provisioned user.

Open:

- http://127.0.0.1:38471/ — integrated portal
- http://127.0.0.1:38471/api/v1/health — process health
- http://127.0.0.1:38471/api/v1/ready — database readiness
- http://127.0.0.1:38471/?debug=1 — portal with the Live backend panel on localhost

## Frontend

```bash
cd iaa-agrivoltaics-portal
npm run dev
```

Open http://127.0.0.1:43123/. Routes inside the page: the explorer, `#plan` for farm planning, and admin screens behind the gear menu.

Admin activities (Data administration and Monitoring) ask for a username and password. The server checks them and sets an HttpOnly session cookie. Set `ADMIN_PASSWORD` (and optionally `ADMIN_USERNAME`, default `admin`) in the environment before starting. Explore and Plan stay open without signing in.

## Notes

Do not commit `.env`. Tests in the backend (`npm test`) use an embedded database and do not need this PostgreSQL instance.
