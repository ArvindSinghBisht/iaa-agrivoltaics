# Final WP1 field-atlas layout

The application now opens as a practical national map workspace. A fixed location sheet sits beside the map on desktop and below it on mobile. The welcome card, decorative slogan, serif headline and homepage step pills are removed.

The location sheet groups real source records under five questions: projects, agriculture, markets/facilities, livestock and source review. Sections expand to the corresponding backend source collections. Counts are source-row counts, not independent estimates of facilities or animals. Original units, periods and fields are available through source records. Selecting a state/district scopes these sections to exact source geography. Returning to Map clears dataset-specific filters while retaining the location and map instance, so a project-only filter cannot hide the agriculture and livestock sections.

Project points are green diamonds; mapped FPOs use circles. The symbol legend is visible by default. No unlocated source row is placed at an invented location. Nearby requests still wrap longitude and the backend retains strict coordinate validation.

Projects retain complete source details and comparison controls. The CSV upload contains no site photographs, so no stock imagery or invented project photographs are used. Layout and shading remain connected to the current map workspace and the existing backend calculation. All seven original CSVs, server APIs and database migrations are unchanged.

## Run

Copy your working .env into IAA-WP1 beside package.json, then run npm ci and npm run dev. Run npm run setup first on a fresh installation. The layout does not require a database reset. No manual SQL execution is needed.

Desktop, project-list and mobile layouts were inspected in Chromium using the actual application and a disposable PostgreSQL/PostGIS database. OpenStreetMap tiles were blocked by the review environment network; source-coordinate markers and records worked. Basemap tiles require internet access. All local fonts and map code are bundled.
