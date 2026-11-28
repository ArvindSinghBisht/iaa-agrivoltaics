# WP1 data flow and available functions

Browser → Next.js route → controller → service → repository → PostgreSQL. Only server-side code can access database credentials. All public dashboard requests use no-store responses. Setup imports the original CSV files once into wp1.datasets/wp1.records, keeping every source column in raw JSONB and creating typed indexes for geography, periods and coordinates. Reads never fall back to source CSVs or reference/sample packs.

| Screen | Backend-driven contents |
| --- | --- |
| Overview | Dataset metadata, counts, mapped coverage, source warnings |
| Explore data | Paginated records; dataset/state/district/year/crop/season/unit/search filters; original columns; current-page CSV export |
| Projects | Imported site cards, capacity/status where supplied, source detail and nearby geocoded records |
| Location profile | Exact source-state/district record groups; original values and explicit coverage gaps |
| Data catalogue | Filename, SHA256, original columns, record/map coverage, units, periods, import timestamp and quality notes |
| Compare | Two to four selected record IDs fetched from the backend; source units and periods; missing values |
| Knowledge and policies | No uploaded documents; available dataset notes are fetched from backend metadata |
| Shading planner | One screen with backend geometry calculation from user inputs; map persists; no fabricated weather-based heatmap |

The interactive map is never recreated on tab changes. It supports pan/zoom, clickable source points, source-driven layer toggles, fit-results and a movable/resizable floating mode. Approximate coordinates retain their accuracy labels. Source rows without coordinates are searchable in tables and not placed at invented centroids.

## HTTP API

All paths start with `/api/v1/wp1/dashboard` and are public read endpoints except the calculation POST.

| Method | Path | Purpose |
| --- | --- | --- |
| GET | /summary | Dataset catalogue, computed counts and filter facets |
| GET | /records | Paginated source records (limit 1–200, offset); dataset/state/district/year/q/crop/season/unit filters |
| GET | /records/:id | All source fields, provenance and quality notes for one UUID |
| GET | /features | GeoJSON of valid coordinates under the selected filters |
| GET | /nearby?lat=…&lng=…&radius=… | Straight-line nearby source records, radius 0.1–500 km, up to 100 nearest |
| GET | /profile?state=…&district=… | Exact source location profile; first 200 rows, with total and matching dataset counts |
| GET | /compare?ids=uuid,uuid | Two to four records; no cross-unit scoring |
| POST | /shading | height, width, pitch (metres), tilt and sunElevation (degrees); cross-section shadow and pitch coverage |

No electrical feeders/substations, livestock-feeder locations, hourly weather, soil temperatures, policies or field-verified site performance were included in the seven source files. Egg production is livestock data, not a list of livestock feeders. National food-grain statistics are not silently copied to districts. The irrigation-labelled file actually has road-length/surface columns, and is flagged throughout. Egg source totals that differ from supplied deshi + improved components are retained and flagged; no correction is invented.

Source records are user-provided information and are not labelled as partner-approved projects. Public source access is separate from protected canonical project review, dataset publication and monitoring APIs preserved from the backend. To change these uploaded source records, update/import the private CSVs with the documented CLI.

## Verification

Automated SQL tests import all 7,052 records, check repeat import behavior, geography/period filters, exact values, coordinates, nearby calculations, missing records, injection-like search strings, mixed comparisons and shading. Frontend DOM integration starts a real production Next.js HTTP server backed by disposable PostgreSQL/PostGIS, modifies a record in the database, and verifies that Refresh data changes the rendered project. This is separate from optional native Chrome browser testing.
