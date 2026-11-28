# WP1 premium map workspace

This visual update retains the guided public WP1 flow and its PostgreSQL-backed data. The map fills the workspace, with an ivory information panel above it, a deep forest navigation shell, editorial headings, bundled local fonts, custom line icons, restrained motion, and separate map/layer controls. Detailed records and filter controls remain available on demand. All original uploaded source files are retained.

The map-click handler now wraps longitude before nearby requests. A click in another wrapped world copy therefore sends a valid longitude between -180 and 180, resolving the reported -279-degree request. Backend coordinate validation remains strict.

## Run

Copy your working .env into the extracted IAA-WP1 folder next to package.json. Run npm ci, then npm run dev. For a fresh database run npm run setup before starting. This theme does not repair missing database credentials; no data is invented when a connection is unavailable.

## Review

Desktop and mobile interfaces were rendered and inspected in headless Chromium with the actual Next.js server and a disposable PostgreSQL/PostGIS database. Overview and project navigation completed without browser JavaScript errors. Map tiles were blocked by this execution environment's network rules; coordinate markers, source values and UI remained functional. Users need internet access to OpenStreetMap for the basemap. The local fonts and Leaflet library do not use a CDN.

Map counts, source records, filters, source details and calculation outputs remain backend-driven. There is no weather or crop-yield simulation added by the visual redesign. Existing deployment instructions apply.
