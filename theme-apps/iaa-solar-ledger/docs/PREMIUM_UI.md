# WP1 premium map workspace

The portal and administration UIs use the open-source [Tabler](https://github.com/tabler/tabler) kit (vendored under `public/*/vendor/tabler/`) with an IAA field-atlas skin: forest primary, Field Sans, map-first workbench. The guided WP1 flow and PostgreSQL-backed data are unchanged.

The map-click handler now wraps longitude before nearby requests. A click in another wrapped world copy therefore sends a valid longitude between -180 and 180, resolving the reported -279-degree request. Backend coordinate validation remains strict.

## Run

Copy your working .env into the extracted IAA-WP1 folder next to package.json. Run npm ci, then npm run dev. For a fresh database run npm run setup before starting. This theme does not repair missing database credentials; no data is invented when a connection is unavailable.

## Review

Desktop and mobile interfaces were rendered and inspected in headless Chromium with the actual Next.js server and a disposable PostgreSQL/PostGIS database. Overview and project navigation completed without browser JavaScript errors. Map tiles were blocked by this execution environment's network rules; coordinate markers, source values and UI remained functional. Users need internet access to OpenStreetMap for the basemap. The local fonts and Leaflet library do not use a CDN.

Map counts, source records, filters, source details and calculation outputs remain backend-driven. There is no weather or crop-yield simulation added by the visual redesign. Existing deployment instructions apply.
