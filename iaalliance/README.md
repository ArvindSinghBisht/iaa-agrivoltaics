# Portal review pack

The layout and map fixes from the site review live behind `data-portal-next="on"` on the portal body and `public/portal/portal-next.css`. Set the attribute to `off` and remove that stylesheet to restore the previous chrome. With the pack on, each mapped dataset uses a mark that matches its name on the pin, the approximate marker, the layer legend, and the pin card. Agrivoltaics shows a solar panel over crops, food grains a wheat ear, and cold chain a cold store. FPOs, mandis, and egg production use the Kubai users, store, and egg icons. Irrigation typology uses the Kubai droplet icon and is named Irrigation typology. National Sites view shows only records with coordinates; mandi and cold-chain district centres appear after a state is selected. Record cards keep the full site name and the place. The Projects list keeps one heading, with the match count and the Filter action on one quiet line. Status and capacity sit as plain text, and the card actions sit on one line. The header keeps the Administration link beside Help. On phones Help sits directly beside Administration, and both use the same quiet button. The same pack uses a bottom tab bar, one search, 48px controls, and record cards that lead with the place name. From 701px to 900px the map stays above the list, so the panel no longer covers it. On a phone, Float map sits in the bottom-right corner as a small map card, so the list stays open beside it. Explore keeps the map as a short band and gives the list the remaining height above the tab bar. On a short phone the first state stays above the tab bar, and a landscape phone puts the list beside the map. Search moves the map to the matching state or mapped records, Locate & nearby opens the site pin, Compare lists each record as its own card, and Plan layout can calculate on the published site. On a phone, Farm map layers sits under the map, and Plan layout opens on the form. A filtered Explore view can be linked with `state`, `district`, `year`, `crop`, `q`, and `mode=sites`.

# Farm map typology

Map layers are grouped like a farm map: **Areas** (production), **Water** (irrigation), **Infrastructure** (solar, markets, cold chain), and **Buildings & orgs** (FPOs). Area/water records show soft zone rings; the rest stay as landmarks. Read-only — no paddock drawing. The India basemap matches agrivoltaics-atlas.vercel.app: **Map** is the filled India landmass at country and state zoom; at a site zoom of about 3 km it switches to Esri street tiles. **Satellite** is Esri imagery. Surrounding atlas features stay the same.

# WP1 field-atlas layout

Current interface: a location sheet beside an interactive national map, organised around practical questions. See docs/FIELD_ATLAS_LAYOUT.md. This replaces the earlier premium/guided visual editions while retaining the data and API workflow.

In **Explore**, choose a state, then select a collection by its icon and count. Neighbouring states stay on the map: click one to explore it. State, district, and India fits use a short camera move that keeps the outlines smooth. Reduced motion jumps straight to the new frame. The largest collection opens first. Cold-chain projects can be grouped by sector, district or status; other collections offer fields such as crop, season and year when useful. The list filter searches loaded records without changing the map. For collections over 100 records, **Load more** adds the next page and updates the groups. The collection total always refers to the whole selection. **Expand all** reveals all loaded rows.

The grouping labels in `public/portal/record-list.js` combine spelling variants for display only. Each record retains its own ID, even when two names match. Open a row and choose **View source record** to see the original fields.

# Premium map workspace

See docs/PREMIUM_UI.md for the new visual edition and the longitude-wrapping fix. Run instructions and the PostgreSQL-backed source-data workflow below remain applicable.

# Guided WP1 interface update

This edition adds location-first navigation, five main tasks, on-demand filters, a persistent map, a layout illustration, and expandable learning questions. See docs/GUIDED_UI_UPDATE.md. All seven uploaded datasets and their PostgreSQL-backed APIs are retained.

# IAA WP1 full-stack application — 0.5

WP1 now renders database-backed source records through Next.js APIs. The browser contains no embedded project, facility, livestock or production datasets. The supplied CSV files are private server-side import inputs; HTTP reads use PostgreSQL, not CSV fallbacks.

```powershell
npm ci
npm run setup
npm run dev
```

Use your working `.env` database settings. Setup applies internal application updates, initializes administrator sign-in, and imports all seven supplied CSVs automatically. No manual SQL execution is required.

Open **http://localhost:3000/portal/index.html** (or the site root) for WP1. Public browsing requires no login. Local development can open the API console at **http://localhost:3000/backend/**; hosted production keeps it off unless `ENABLE_ADMIN_CONSOLE=true`, `ALLOW_HOSTED_ADMIN_CONSOLE=true`, and `AUTH_MODE=oidc`. Hosted production always uses OIDC (local password auth cannot be reopened) and never accepts shared admin password login. Public WP1 reads are rate-limited. WP2 assessment creation requires a signed-in account and is capped per user.

Production builds run `scripts/migrate-app-db.mjs` and `scripts/seed-wp1-from-snapshot.mjs` when `DATABASE_URL` is configured, so `/api/v1/ready` and the portal use live Postgres tables instead of the bundled snapshot fallback.

Portal UI polish follows [unslop](https://github.com/heydamir/unslop) by Damir Sokolovsky (CC BY 4.0): quiet chrome, map as the color moment. Section labels stay in sentence case. Plan layout puts each value on one row with its slider and unit, and a compact field diagram underneath updates as a value changes and keeps both panel rows inside the drawing. Farm map layers starts closed so the India map stays visible. The map bar groups Map and Satellite, and Coverage and Sites, as two segmented controls, with Fit and Float map as quiet actions. Line icons from [Kubai Icons](https://github.com/kubai087/kubai-icons). Map clusters follow [Highcharts Maps marker-clusters](https://www.highcharts.com/docs/maps/marker-clusters) behavior (drill-to-zoom, 500ms animation, dark hover, zoom-aware grid radius) on [Leaflet.markercluster](https://github.com/Leaflet/Leaflet.markercluster).

See [START_HERE.md](START_HERE.md) for Windows setup, [docs/WP1_FULLSTACK.md](docs/WP1_FULLSTACK.md) for data flow and endpoints, and [docs/DEPLOYMENT_WP1.md](docs/DEPLOYMENT_WP1.md) for Render/Vercel deployment.

## Source collections

| Collection | Source rows |
| --- | ---: |
| Agrivoltaic sites | 39 |
| Cold-chain projects | 394 |
| Food-grain production | 495 |
| FPO hubs | 903 |
| Egg production | 5,099 |
| Irrigation typology (source label; fields describe road lengths) | 37 |
| Mandis | 85 |
| **Total** | **7,052** |

Counts in the dashboard are calculated by the backend; this table documents the uploaded release. All original nonempty records and source columns are retained. Coordinates, historical geography names, units and quality notes remain visible. Missing coordinates are not geocoded. Records with a district or state are drawn at that district or state centre and marked approximate. National food-grain totals stay listed and are not pinned. Public reads allow a short burst of browsing, and a repeated request is reused for 30 seconds. No feeder/substation/weather/policy sources were supplied.

## Data changes

Update a CSV in `data/wp1-source/`, preserving its header, then run `npm run data:import` using the migration-owner connection. Imports are atomic, checksum-aware and repeatable; unchanged files are skipped. Refresh the dashboard to see new database values. The canonical project-review APIs and uploaded source-record APIs are separate: creating a project draft in the older administration console does not automatically add it to this uploaded source release.

## Verification

`npm run verify` runs TypeScript, SQL-backed automated tests, production build, HTTP smoke checks and frontend DOM integration against a disposable PostgreSQL/PostGIS database. Native browser checks are also provided as `npm run test:browser` and require Chrome/Chromium (`CHROMIUM_PATH` on your machine). See VERIFICATION.json for checks actually executed here.

Existing authentication, administration, planning and monitoring API modules remain in the source for compatibility. This release's public frontend is WP1. Your live Neon instance was not changed during package preparation.
