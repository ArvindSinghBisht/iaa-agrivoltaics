# Run the integrated WP1 application

1. Install Node.js 22 or newer. Extract this ZIP and open PowerShell inside `IAA-WP1`, beside `package.json`.
2. Copy your existing working `.env` into this folder. Keep both `DATABASE_URL` (pooled runtime) and `MIGRATION_DATABASE_URL` (direct owner connection). If omitted, setup prompts for the database URL and derives the direct Neon hostname. Do not paste credentials into browser files.
3. Run:

```powershell
npm ci
npm run setup
npm run dev
```

Setup applies internal database updates, creates the first administrator if needed, and imports the seven CSVs into PostgreSQL. It does not require you to run SQL. Choose your administrator email and a password of at least 12 characters. Existing administrators and passwords are retained; an existing global administrator without a local password can initialize local sign-in once.

Open **http://localhost:3000/** for the merged IAA app (Farm planning UI). Use **Atlas** in the rail or **http://localhost:3000/portal/** for the WP1 Field Atlas. Public data does not require login. Use **http://localhost:3000/backend/** for administration.

The dashboard reads `/api/v1/wp1/dashboard/*`. Its project cards, filters, source values, map coordinates, counts, details and comparisons all come from those APIs. If a live database is unavailable, the same APIs fall back to the bundled WP1 snapshot (`data/wp1-dashboard-snapshot.json`) so the map and counts still load.

To update the supplied data:

```powershell
npm run data:import
```

This re-reads your edited server-side files in `data/wp1-source/`. Unchanged files are skipped. Click Refresh data in WP1 after import.

For a local production run:

```powershell
npm run build
npm start
```

For Render/Vercel, follow docs/DEPLOYMENT_WP1.md. Do not run setup automatically during a public web request or commit `.env` to Git.

Troubleshooting:

- 28P01: the database credentials are invalid. Use the connection that already passed your database check.
- Permission denied: setup needs a direct owner connection with access to the application schemas and PostGIS installation. It does not modify the managed `auth` schema.
- Migration checksum mismatch: stop and retain the error; do not delete the tracker or rewrite old applied files.
- Empty dashboard before setup: run `npm run setup` against the same database used by the server.
- Basemap unavailable: map tiles require internet access to OpenStreetMap. Source coordinates and tables still work; the leaflet library itself is bundled locally.
