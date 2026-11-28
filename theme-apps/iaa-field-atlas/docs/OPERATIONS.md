# Application operations

## Install and start

`npm ci`, `npm run setup`, `npm run dev`. Setup initializes the schema and first administrator automatically. Keep DATABASE_URL as the runtime connection and MIGRATION_DATABASE_URL as the controlled direct owner connection. Do not expose either in browser code.

For production, run `npm run build` and `npm start`, or use the prepared `.next/standalone/server.js`. The build copies public assets, reference packs and API documentation into the standalone runtime. Render configuration and a non-root multi-stage Dockerfile are included. Run setup through a controlled deployment step before starting web instances.

Built-in accounts use AUTH_MODE=local and require no external identity-provider account. SESSION_HOURS defaults to 8. Production cookies are HttpOnly, Secure and SameSite=Lax; serve the production application through HTTPS. API clients can use returned Bearer tokens. Set AUTH_MODE=oidc to retain external identity authentication.

For a separate browser origin, set CORS_ALLOWED_ORIGINS to comma-separated exact allowed origins. Cookie writes require Origin. Do not trust a forwarded client-IP header unless your edge overwrites it. Public planning and sign-in requests use database-backed throttles. Passwords and session tokens are hashed in database storage; password changes/resets/role changes invalidate sessions.

## Files and imports

Files are stored durably in PostgreSQL blobs up to 5 MiB. Pending files must be reviewed after off-system malware scanning. The backend has no automatic antivirus transport. Private downloads enforce owner/project permissions; public downloads require explicit approved attachment publication.

Imports are transactional and synchronous, with a maximum 10,000 source rows and 300 columns. Split large batches or use a hosting environment with suitable request duration; do not assume a short serverless timeout can process every permitted workbook. Original rows are retained and validation failures are quarantined.

## Backups and data

Use your database provider's backup/recovery controls and test restores separately. Preserve migration checksums and audit records. Run migrations only through the application setup tooling; never delete the tracker to bypass an error. The application schema is iaa_auth and does not modify managed identity-provider auth schemas.

Retain source rights, data versions and partner method approvals before publication. Public small-cell/person monitoring data is not released by these APIs. Clean up expired/revoked sessions and old rate-limit buckets according to your organisation's retention policy through controlled maintenance tooling.

## Verification

`npm run verify` runs TypeScript checks, unit/route/architecture tests, disposable embedded PostGIS lifecycle tests, production compilation and live HTTP smoke checks against the built server. No live Neon credentials are needed for automated tests. Native PostGIS CI tests are also retained for staging parity.

Tested flows include local account lifecycle, roles/session revocation, real JWT verification against a local JWKS fixture, import quarantine/release, files/GIS permissions, projects/review, monitoring/corrections and planning replay. The PostGIS WASM test extension is experimental and used only in development tests. Production uses pg with native PostgreSQL/PostGIS.
