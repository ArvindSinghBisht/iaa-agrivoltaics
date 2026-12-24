# WP1 guided interface update

The public WP1 UI now starts with a location question and five tasks: Explore a location, Find projects, Try a solar layout, Compare and Learn. The existing backend, source files, database schema and import workflow are retained.

- The map occupies the main workspace and remains the same map instance across tasks. Floating mode remains draggable and resizable.
- Choose location opens a drawer with state/city choices. Dataset, period, crop, season and unit filters are behind More filters.
- Exact source-state searches open a location profile; other search terms use backend record search. This is not a global address geocoding service.
- Selecting a map point shows nearby source records in the side panel. Selecting a project opens its complete source details.
- View records and Data & sources expose detailed tables and provenance without competing with the main tasks.
- Location profile original rows are collapsed by default.
- The layout tool keeps inputs, backend results and a schematic panel/shadow cross-section together. Editing valid inputs after a calculation refreshes its result. This is an explanatory cross-section, not a scaled engineering drawing or weather/temperature simulation.
- Learn uses expandable plain-language questions. Help explains the three-step journey.
- No business records, location statistics or calculated outcomes are embedded in frontend code. They still come from the database-backed API.

## Run

Keep your working .env next to package.json, then run npm ci and npm run dev. On a fresh installation, run npm run setup first. Open http://localhost:3000/. No database reset or new migration is needed for this UI update.

## Verification

The build and production HTTP smoke checks pass. Frontend DOM integration uses real production Next.js HTTP endpoints and disposable PostgreSQL/PostGIS, including database edits reflected after Refresh, hidden filter controls, complete source details, livestock filters, persistent map instance, mixed-type comparison, source catalogue, shading result and SVG illustration, expandable learning questions, and API outage recovery. Native Chrome visual testing was not available in this execution environment.
