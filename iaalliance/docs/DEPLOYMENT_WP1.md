# Deploy the integrated WP1 application

## Prepare the database once

On your Windows machine, use your working `.env` and run `npm ci` then `npm run setup`. This initializes the database and imports the source records. Do this before deploying. Reuse that same database for the deployed app. Nothing in this ZIP connects to Neon until you supply its settings and run it.

## Authentication on shared hosts

- **Private single-operator installs** may use `AUTH_MODE=local` with strong administrator credentials.
- **Shared or public production** (Render, Vercel, a published Grok app, and similar) should use `AUTH_MODE=oidc` with a real identity provider. Production forces OIDC unless a private install sets `ALLOW_PRODUCTION_LOCAL_AUTH=true`. Hosted production ignores that flag and always uses OIDC. A published Grok app is hosted because the platform sets `CURSOR_APP_ID`.
- Leave the interactive `/backend` console off in production (`ENABLE_ADMIN_CONSOLE` unset or `false`). Enabling it on hosted surfaces requires `ENABLE_ADMIN_CONSOLE=true`, `ALLOW_HOSTED_ADMIN_CONSOLE=true`, and `AUTH_MODE=oidc`. Shared `ADMIN_USERNAME`/`ADMIN_PASSWORD` login remains local-only and is refused on hosted platforms.

## Render

1. Upload the contents of the extracted IAA-WP1 folder to your Git repository; package.json must be in the selected root. Exclude node_modules, .next and .env.
2. Create a Render Node web service from that repository, or use render.yaml.
3. Build command: `npm ci && npm run build`.
4. Start command: `node .next/standalone/server.js`.
5. Set `DATABASE_URL` to the working runtime connection, `HOSTNAME` to `0.0.0.0`, and `NODE_ENV` to `production`. Prefer `AUTH_MODE=oidc` for shared production; use `AUTH_MODE=local` only for a private install you control. Render provides `PORT`.
6. Health check: `/api/v1/health`. Verify `/api/v1/ready`, `/api/v1/wp1/dashboard/summary` and the root page after deployment.

The runtime database role needs USAGE on wp1 and SELECT on wp1.datasets and wp1.records. Setup updates these automatically when the existing iaa_app runtime role is present. The import command uses MIGRATION_DATABASE_URL; the public server does not need that owner credential.

## Vercel

1. Import the same Git repository into Vercel with the extracted application folder as root and Next.js as framework.
2. Set `DATABASE_URL` (pooled Neon connection) and `NODE_ENV=production` in project environment settings. Prefer `AUTH_MODE=oidc` for shared production; use `AUTH_MODE=local` only for a private install you control (hosted production always forces OIDC).
3. Use the default Next.js build (`npm run build`). Do not configure this as a static HTML upload/export; the API functions need the Next.js runtime.
4. Deploy, then check `/api/v1/ready` and `/api/v1/wp1/dashboard/summary` before reviewing WP1.

Both UI and API use the same origin, so no separate frontend API host or CORS configuration is needed. Map tiles still require browser internet access. Vercel is not suitable for relying on local filesystem uploads; the existing backend's upload storage must be adapted to durable external storage before using its file-management module there. The WP1 dashboard data is stored in PostgreSQL and does not rely on that upload filesystem.

## Refresh source data later

Update the server-side CSV files locally, use the same database owner connection, run `npm run data:import`, and refresh the dashboard. There is no need to rebuild the frontend when only database values change. Updating application code or UI assets still requires deployment.
