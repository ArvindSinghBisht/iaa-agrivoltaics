import { api, escape as e, label, value } from "./api.js";
import { mountThemeSwitcher } from "./theme-switcher.js";
const $ = (id) => document.getElementById(id);
const content = $("content"),
  notice = $("notice");
const filters = {
  dataset: "",
  state: "",
  district: "",
  year: "",
  q: "",
  crop: "",
  season: "",
  unit: "",
};
const state = {
  view: "home",
  offset: 0,
  summary: null,
  page: null,
  selected: new Set(),
  hiddenLayers: new Set(),
  request: 0,
  floating: false,
  points: [],
  pin: null,
  fit: true,
};
const colours = [
  "#17764f",
  "#b98f55",
  "#bd7525",
  "#247cad",
  "#8b705a",
  "#61743b",
  "#697c76",
];
const map = L.map("map", { zoomControl: true, worldCopyJump: true }).setView(
  [22.5, 79],
  5,
);
// India map reference: live provider geometry. No bundled boundary coordinates.
const tiles=L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',{maxZoom:19,attribution:'Imagery © Esri and its data providers'});
let indiaReferenceBounds=null,indiaReferenceLayer=null,indiaSatelliteVisible=false;
map.createPane('indiaReference');map.getPane('indiaReference').style.zIndex='350';map.getPane('indiaReference').style.pointerEvents='none';
function fitIndiaReference(){if(indiaReferenceBounds)map.fitBounds(indiaReferenceBounds,{paddingTopLeft:[35,65],paddingBottomRight:[35,35],maxZoom:6});}
async function fetchIndiaReference(){
 const service='https://livingatlas.esri.in/server/rest/services/LivingAtlas/IND_AdminBoundary/MapServer';
 async function query(layer,where,fields){const u=new URL(service+'/'+layer+'/query');for(const [key,value]of Object.entries({where,outFields:fields,returnGeometry:'true',outSR:'4326',geometryPrecision:'6',maxAllowableOffset:'0.002',f:'geojson'}))u.searchParams.set(key,value);const r=await fetch(u);if(!r.ok)throw new Error('Boundary source unavailable');const data=await r.json();if(data.type!=='FeatureCollection'||!data.features?.length)throw new Error('Boundary source unavailable');return data;}
 try{
  const [country,north,metadata]=await Promise.all([query(0,'1=1','country'),query(1,"state LIKE 'Jammu%' OR state='Ladakh'",'state'),fetch(service+'?f=json').then(r=>{if(!r.ok)throw new Error('Boundary source unavailable');return r.json();})]);
  indiaReferenceLayer=L.geoJSON(country,{pane:'indiaReference',interactive:false,style:{color:'#426e50',weight:1.7,fillColor:'#f7faf3',fillOpacity:1}}).addTo(map);indiaReferenceBounds=indiaReferenceLayer.getBounds();
  L.geoJSON(north,{pane:'indiaReference',interactive:false,style:{color:'#6c8d64',weight:1,fill:false},onEachFeature:(feature,layer)=>{const name=feature.properties?.state;if(name)layer.bindTooltip(e(name),{permanent:true,direction:name.includes('Jammu')?'left':'right',offset:name.includes('Jammu')?[-8,7]:[8,-5],className:'india-reference-label'});}}).addTo(map);
  const credit=metadata.copyrightText||'India administrative boundary source';map.attributionControl.addAttribution('Boundaries: '+e(credit));$('map-note').textContent='India reference boundary · '+credit;
  if(!filters.state&&!filters.district&&!filters.q)fitIndiaReference();
 }catch{$('map-note').textContent='India reference boundary could not load. Check access to the boundary provider; another political outline has not been substituted.';}
}
tiles.on('tileerror',()=>{$('map-note').textContent='Satellite imagery could not load. The India reference outline and source points remain available.';});
const markers = L.layerGroup().addTo(map);
let selectionMarker = null;
const colour = (key) =>
  colours[
    Math.max(0, state.summary?.datasets.findIndex((d) => d.key === key) ?? 0) %
      colours.length
  ];
const title = () =>
  state.summary?.datasets.find((d) => d.key === filters.dataset)?.title ||
  "All supplied datasets";
const empty = (text) => '<div class="empty">' + e(text) + "</div>";
const heading = (k, h, p) =>
  '<div class="eyebrow">' +
  e(k) +
  "</div><h1>" +
  e(h) +
  '</h1><p class="sub">' +
  e(p) +
  "</p>";
function showError(error) {
  notice.hidden = false;
  notice.textContent = error.message || String(error);
  $("status").textContent = "Backend unavailable — retry Refresh data";
}
function options(id, items, first, selected) {
  $(id).innerHTML =
    '<option value="">' +
    e(first) +
    "</option>" +
    (selected && !items.includes(selected)
      ? '<option selected value="' +
        e(selected) +
        '">' +
        e(selected) +
        " (no matching coverage)</option>"
      : "") +
    items
      .map(
        (x) =>
          "<option " +
          (x === selected ? "selected" : "") +
          ' value="' +
          e(x) +
          '">' +
          e(x) +
          "</option>",
      )
      .join("");
}
function syncFacets() {
  const s = state.summary;
  const prior = filters.dataset;
  $("dataset").innerHTML =
    '<option value="">All datasets</option>' +
    s.datasets
      .map(
        (d) =>
          '<option value="' +
          e(d.key) +
          '">' +
          e(d.title) +
          " (" +
          d.records +
          ")</option>",
      )
      .join("");
  $("dataset").value = prior;
  options("state", s.facets.states, "All areas", filters.state);
  options("district", s.facets.districts, "All locations", filters.district);
  options("year", s.facets.years, "All periods", filters.year);
  options("crop", s.facets.crops, "All crops", filters.crop);
  options("season", s.facets.seasons, "All seasons", filters.season);
  options("unit", s.facets.units, "All units", filters.unit);
}
function drawMap() {
  markers.clearLayers();
  for (const f of state.points) {
    const p = f.properties;
    if (state.hiddenLayers.has(p.dataset_key)) continue;
    const c = f.geometry.coordinates;
    const kind = state.summary.datasets.find(
      (d) => d.key === p.dataset_key,
    )?.theme;
    const marker =
      kind === "Projects"
        ? L.marker([c[1], c[0]], {
            icon: L.divIcon({
              className: "atlas-site",
              html: "<span></span>",
              iconSize: [12, 12],
              iconAnchor: [6, 6],
            }),
          }).addTo(markers)
        : L.circleMarker([c[1], c[0]], {
            radius: 6,
            color: "white",
            weight: 1,
            fillColor: colour(p.dataset_key),
            fillOpacity: 0.9,
          }).addTo(markers);
    const theme = state.summary.datasets.find(
      (d) => d.key === p.dataset_key,
    )?.theme;
    marker.options.className =
      theme === "Projects" ? "site-point" : "facility-point";
    if (marker.getElement())
      marker
        .getElement()
        .classList.add(theme === "Projects" ? "site-point" : "facility-point");
    marker.bindTooltip(e(p.name));
    marker.on("click", (event) => {
      L.DomEvent.stopPropagation(event);
      openRecord(p.id);
    });
  }
  $("map-legend").innerHTML = (state.summary?.datasets || [])
    .filter((d) => d.mapped_records > 0)
    .map(
      (d) =>
        '<label><input type="checkbox" data-layer="' +
        e(d.key) +
        '" ' +
        (!state.hiddenLayers.has(d.key) ? "checked" : "") +
        '><span class="legend-dot ' +
        (d.theme === "Projects" ? "site-symbol" : "") +
        '" style="background:' +
        colour(d.key) +
        '"></span>' +
        e(d.title) +
        "</label>",
    )
    .join("");
  if (state.fit) {
    fitMap();
    state.fit = false;
  }
}
function fitMap() {
  if(indiaReferenceBounds&&!filters.state&&!filters.district&&!filters.dataset&&!filters.q){fitIndiaReference();return;}
  const points = state.points
    .filter((f) => !state.hiddenLayers.has(f.properties.dataset_key))
    .map((f) => [f.geometry.coordinates[1], f.geometry.coordinates[0]]);
  if (points.length)
    map.fitBounds(L.latLngBounds(points), {
      paddingTopLeft: [70, 80],
      paddingBottomRight: [40, 60],
      maxZoom: 12,
    });
}
async function load() {
  const generation = ++state.request;
  notice.hidden = true;
  $("status").textContent = "Fetching backend records…";
  try {
    const [summary, features, page] = await Promise.all([
      api("summary", filters),
      api("features", filters),
      api("records", { ...filters, limit: 50, offset: state.offset }),
    ]);
    if (generation !== state.request) return;
    state.summary = summary;
    $("context-label").textContent =
      filters.district || filters.state
        ? "Exploring " +
          [filters.district, filters.state].filter(Boolean).join(", ")
        : filters.q
          ? "Search: " + filters.q
          : state.pin
            ? "Selected map point · " +
              state.pin.lat.toFixed(4) +
              ", " +
              state.pin.lng.toFixed(4)
            : "Choose a location to get started.";
    state.points = features.features;
    state.page = page;
    $("map-coordinates").textContent = state.pin
      ? state.pin.lat.toFixed(4) + "° / " + state.pin.lng.toFixed(4) + "°"
      : summary.mapped.toLocaleString() +
        " MAPPED RECORDS / " +
        summary.datasets.length +
        " SOURCE COLLECTIONS";
    syncFacets();
    drawMap();
    $("status").textContent =
      summary.total.toLocaleString() +
      " matching records · " +
      summary.mapped.toLocaleString() +
      " mapped";
    await render(generation);
  } catch (error) {
    if (generation !== state.request) return;
    markers.clearLayers();
    state.page = null;
    content.innerHTML =
      heading(
        "WP1",
        "Unable to load records",
        "The dashboard does not substitute sample values when an API request fails.",
      ) +
      empty(
        "Run npm run setup with your database connection, then use Refresh data.",
      );
    showError(error);
  }
}
function sourceLine(row) {
  return (
    '<p class="muted">' +
    e(row.filename) +
    " · CSV row " +
    e(row.source_row) +
    " · " +
    e(row.state || "Area not supplied") +
    (row.district ? " / " + e(row.district) : "") +
    "</p>"
  );
}
function card(row) {
  return (
    '<article class="card record-card"><span class="badge">' +
    e(row.dataset_title) +
    "</span><h3>" +
    e(row.name) +
    "</h3>" +
    sourceLine(row) +
    '<div class="metric-grid">' +
    Object.entries(row.raw)
      .filter(
        ([k, v]) =>
          v &&
          [
            "status",
            "capacity_mw",
            "year",
            "agricultural_year",
            "crop_name",
            "total_production_lakh",
            "location_accuracy",
          ].includes(k),
      )
      .map(
        ([k, v]) =>
          "<div><small>" +
          e(label(k)) +
          "</small>" +
          e(v) +
          (k === "capacity_mw" ? " MW" : "") +
          "</div>",
      )
      .join("") +
    '</div><div class="actions"><button data-open="' +
    e(row.id) +
    '">View source record</button>' +
    (row.latitude !== null
      ? '<button class="quiet" data-locate="' +
        e(row.id) +
        '">Locate & nearby</button>'
      : '<span class="badge">Coordinates not supplied</span>') +
    '<label><input type="checkbox" data-compare="' +
    e(row.id) +
    '" ' +
    (state.selected.has(row.id) ? "checked" : "") +
    "> Compare</label></div></article>"
  );
}
function pager() {
  const p = state.page;
  return (
    '<div class="pager"><span>' +
    e(
      p.total
        ? `${p.offset + 1}–${Math.min(p.offset + p.limit, p.total)} of ${p.total.toLocaleString()}`
        : "No records",
    ) +
    '</span><button class="quiet" data-page="prev" ' +
    (p.offset === 0 ? "disabled" : "") +
    '>Previous</button><button class="quiet" data-page="next" ' +
    (p.offset + p.limit >= p.total ? "disabled" : "") +
    ">Next</button></div>"
  );
}
function table(items) {
  if (!items.length) return empty("No records match the selected filters.");
  const fields = [...new Set(items.flatMap((x) => Object.keys(x.raw)))].filter(
    (f) => !f.startsWith("unnamed_"),
  );
  return (
    '<div class="table-wrap"><table><thead><tr><th>Record</th>' +
    fields.map((k) => "<th>" + e(label(k)) + "</th>").join("") +
    "<th>Source row</th></tr></thead><tbody>" +
    items
      .map(
        (row) =>
          '<tr><td><button data-open="' +
          e(row.id) +
          '">Open</button><label><input aria-label="Compare ' +
          e(row.name) +
          '" type="checkbox" data-compare="' +
          e(row.id) +
          '" ' +
          (state.selected.has(row.id) ? "checked" : "") +
          "></label></td>" +
          fields.map((k) => "<td>" + e(value(row.raw[k])) + "</td>").join("") +
          "<td>" +
          e(row.source_row) +
          "</td></tr>",
      )
      .join("") +
    "</tbody></table></div>"
  );
}
async function render(generation = state.request) {
  if (!state.summary) return;
  const s = state.summary,
    p = state.page;
  if (state.view === "home") {
    content.innerHTML =
      heading(
        "Looking at",
        filters.district || filters.state || "India",
        "Pick a state, a district, or a point on the map to narrow the files.",
      ) +
      '<button class="location-picker" data-action="choose"><span>State / district</span><strong>' +
      e(
        [filters.district, filters.state].filter(Boolean).join(", ") ||
          "Choose a location",
      ) +
      '</strong><b aria-hidden="true">⌄</b></button><div class="sheet-section-title">What’s on file here</div>' +
      locationSections(s.counts, s.datasets) +
      '<div class="sheet-note">' +
      e(s.reviewStatus) +
      '</div><div class="sheet-links"><button class="quiet" data-goto="catalogue">Sources & coverage</button><button class="quiet" data-goto="explore">Browse every record →</button></div>';
  }
  if (["explore", "projects"].includes(state.view)) {
    content.innerHTML =
      heading(
        state.view === "projects" ? "Project registry" : "Information explorer",
        title(),
        "Filter by source geography and period. Every displayed value comes from the backend.",
      ) +
      '<div class="row"><span class="muted">' +
      p.total.toLocaleString() +
      ' matching records</span><button class="quiet" data-action="choose">Filter results</button><button id="download-page" class="quiet">Download current page CSV</button></div>' +
      (filters.dataset === "irrigation-typology"
        ? '<p class="warning">' +
          e(s.datasets.find((d) => d.key === filters.dataset).note) +
          "</p>"
        : "") +
      (state.view === "projects"
        ? p.items.map(card).join("") ||
          empty("No project records match the filters.")
        : table(p.items)) +
      pager();
  }
  if (state.view === "catalogue") {
    content.innerHTML =
      heading(
        "Data catalogue",
        "Understand every source",
        "Coverage, original columns, units, provenance and import time are supplied by the backend.",
      ) +
      s.datasets
        .map(
          (d) =>
            '<article class="card record-card"><div class="row"><h2>' +
            e(d.title) +
            '</h2><button data-dataset="' +
            e(d.key) +
            '">View data</button></div><dl><dt>Source file</dt><dd>' +
            e(d.filename) +
            "</dd><dt>Records / mapped</dt><dd>" +
            d.records +
            " / " +
            d.mapped_records +
            "</dd><dt>Source areas</dt><dd>" +
            d.states +
            " states/areas · " +
            d.districts +
            " district/city names</dd><dt>Periods</dt><dd>" +
            e(d.first_period || "Not supplied") +
            " — " +
            e(d.last_period || "Not supplied") +
            "</dd><dt>Units</dt><dd>" +
            e(d.unit || "See original fields; no single numeric unit") +
            "</dd><dt>Imported</dt><dd>" +
            e(d.imported_at) +
            "</dd><dt>Update frequency</dt><dd>Not supplied; refresh through the server import command.</dd><dt>Source checksum</dt><dd>" +
            e(d.sha256) +
            "</dd><dt>Original fields</dt><dd>" +
            d.fields.map(e).join(", ") +
            "</dd><dt>Quality / interpretation</dt><dd>" +
            e(d.note) +
            "</dd><dt>Access</dt><dd>Public read access to imported source records. No external reuse licence was supplied.</dd></dl></article>",
        )
        .join("");
  }
  if (state.view === "district") {
    content.innerHTML = heading(
      "Location",
      filters.district || filters.state || "Select a source location",
      "The map follows available coordinates; profile panels match exact source state and district names.",
    );
    if (!filters.state) {
      content.innerHTML += empty(
        "Choose a state / area above. Select a district / city to narrow the profile.",
      );
      return;
    }
    const profile = await api("profile", {
      state: filters.state,
      district: filters.district,
      year: filters.year,
    });
    if (generation !== state.request) return;
    content.innerHTML +=
      locationSections(profile.counts, s.datasets) +
      '<details class="source-details"><summary>View original records</summary>' +
      table(profile.records.items) +
      '<p class="muted">' +
      e(profile.notice) +
      '</p><p class="muted">' +
      profile.records.total +
      " matching rows. First " +
      profile.records.limit +
      ' shown here; use All source records for pagination.</p></details><div class="sheet-links"><button class="quiet" data-goto="explore">All source records →</button><button data-goto="shading">Try a layout here →</button></div>';
  }
  if (state.view === "compare") {
    content.innerHTML = heading(
      "Compare",
      "Source-by-source comparison",
      "Select two to four records in Projects or Explore data. Units and periods remain visible.",
    );
    if (state.selected.size < 2) {
      content.innerHTML += empty(
        "Select at least two records using their Compare checkboxes.",
      );
      return;
    }
    const result = await api("compare", { ids: [...state.selected].join(",") });
    if (generation !== state.request) return;
    const fields = [
      ...new Set(result.items.flatMap((x) => Object.keys(x.raw))),
    ];
    content.innerHTML +=
      '<p class="warning">' +
      e(result.notice) +
      '</p><button id="clear-compare" class="quiet">Clear comparison</button><div class="table-wrap"><table><thead><tr><th>Source field</th>' +
      result.items
        .map(
          (r) =>
            "<th>" +
            e(r.name) +
            "<p>" +
            e(r.dataset_title) +
            '</p><button class="quiet" data-open="' +
            e(r.id) +
            '">Details</button></th>',
        )
        .join("") +
      "</tr></thead><tbody>" +
      fields
        .map(
          (k) =>
            "<tr><th>" +
            e(label(k)) +
            "</th>" +
            result.items
              .map((r) => "<td>" + e(value(r.raw[k])) + "</td>")
              .join("") +
            "</tr>",
        )
        .join("") +
      "</tbody></table></div>";
  }
  if (state.view === "knowledge") {
    content.innerHTML =
      heading(
        "Learn",
        "Solar and farming, explained simply",
        "Open a question to understand the basics, then explore a location on the map.",
      ) +
      '<div class="learning-list"><details open><summary>What is agrivoltaics?</summary><p>It means using the same land for agriculture and solar electricity. The design needs to leave enough room and suitable light for the intended farming activity.</p></details><details><summary>What does the map show?</summary><p>Points represent source records with supplied coordinates. Select a point to see its original information. A missing point does not mean a facility does not exist; its coordinates may not have been supplied.</p></details><details><summary>What do panel height and spacing change?</summary><p>They affect the space below and between panels, and how shadows fall. Use “Try a solar layout” to explore the geometry using your own inputs.</p></details><details><summary>Does more shade mean better crops?</summary><p>Not automatically. Crop response depends on the crop, local weather, water and the design. This portal does not invent crop-yield predictions from a shading diagram.</p></details><details><summary>Where does the information come from?</summary>' +
      s.datasets
        .map(
          (d) =>
            "<p><strong>" +
            e(d.title) +
            '</strong><br><span class="sub">' +
            e(d.note) +
            "</span></p>",
        )
        .join("") +
      '<button class="quiet" data-goto="catalogue">View data and sources →</button></details><details><summary>Are policies and publications available?</summary><p>No policy or publication documents were included in the current source upload. Source notes remain available in the data catalogue.</p></details></div><button data-goto="home">Explore a location →</button>';
  }
  if (state.view === "shading") {
    content.innerHTML =
      heading(
        "WP1 · Shading planner",
        "Array and shading, together",
        "Enter your design and sun elevation. Geometry is calculated by the backend; no weather or ground temperatures are fabricated.",
      ) +
      '<div class="journey"><span class="current">1 · Set your layout</span><span>2 · See the effect</span></div><form id="shading-form" class="card planner">' +
      [
        ["height", "How high is the lower panel edge? (m)", "0.1", "100"],
        ["width", "How wide is the panel? (m)", "0.1", "100"],
        ["pitch", "How far apart are the rows? (m)", "0.1", "1000"],
        ["tilt", "How steep is the panel? (degrees)", "0", "90"],
        ["sunElevation", "How high is the sun? (degrees)", "0", "90"],
      ]
        .map(
          ([key, name, min, max]) =>
            "<label>" +
            e(name) +
            '<input required type="number" step="any" min="' +
            min +
            '" max="' +
            max +
            '" name="' +
            key +
            '"></label>',
        )
        .join("") +
      '<button>Show my shading →</button></form><div id="shading-result"></div><p class="warning">The selected map location provides context only. The supplied CSVs contain no hourly weather, irradiance or soil temperature data. This calculation uses your entered sun elevation; it cannot produce a weather-based ground heatmap.</p>';
  }
}
function selectView(view) {
  if(["home","district"].includes(view)){filters.dataset="";filters.crop="";filters.season="";filters.unit="";filters.year="";filters.q="";$("query").value="";}
  state.view = view;
  state.offset = 0;
  document
    .querySelectorAll("#tabs button")
    .forEach((b) => b.classList.toggle("active", b.dataset.view === view));
  if (view === "projects") {
    filters.dataset =
      state.summary?.datasets.find((d) => d.theme === "Projects")?.key || "";
    filters.crop = "";
    filters.season = "";
    filters.unit = "";
  }
  history.replaceState(null, "", "#" + view);
  $("filter-drawer").hidden = true;
  map.invalidateSize();
  load();
}
async function openRecord(id) {
  try {
    const row = await api("records/" + encodeURIComponent(id));
    $("record-content").innerHTML =
      '<span class="eyebrow">Source record</span><h1>' +
      e(row.name) +
      "</h1>" +
      sourceLine(row) +
      '<p class="sub">' +
      e(row.dataset_note) +
      "</p>" +
      (row.quality_notes || [])
        .map((n) => '<p class="warning">' + e(n) + "</p>")
        .join("") +
      "<dl>" +
      Object.entries(row.raw)
        .map(
          ([k, v]) =>
            "<dt>" + e(label(k)) + "</dt><dd>" + e(value(v)) + "</dd>",
        )
        .join("") +
      '</dl><div class="row"><label><input type="checkbox" data-compare="' +
      e(row.id) +
      '" ' +
      (state.selected.has(row.id) ? "checked" : "") +
      "> Add to comparison</label>" +
      (row.latitude !== null
        ? '<button data-locate="' +
          e(row.id) +
          '">Locate & nearby infrastructure</button>'
        : '<span class="badge">Map location not supplied</span>') +
      '</div><div id="nearby-content"></div>';
    if (!$("record-dialog").open) $("record-dialog").showModal();
    if (row.latitude !== null) {
      map.flyTo([row.latitude, row.longitude], Math.max(map.getZoom(), 11));
      await nearby(row.latitude, row.longitude, "nearby-content");
    }
  } catch (error) {
    showError(error);
  }
}
async function nearby(lat, lng, target) {
  const result = await api("nearby", { lat, lng, radius: 50 });
  const block =
    "<h2>Nearby source records · " +
    result.radiusKm +
    ' km</h2><p class="sub">' +
    e(result.method) +
    "</p>" +
    (result.items.length
      ? '<div class="table-wrap"><table><thead><tr><th>Name</th><th>Dataset</th><th>Distance</th><th>Accuracy</th></tr></thead><tbody>' +
        result.items
          .map(
            (r) =>
              '<tr><td><button class="quiet" data-open="' +
              e(r.id) +
              '">' +
              e(r.name) +
              "</button></td><td>" +
              e(r.dataset_key) +
              "</td><td>" +
              Number(r.distance_km).toFixed(2) +
              " km</td><td>" +
              e(r.location_accuracy || "Not supplied") +
              "</td></tr>",
          )
          .join("") +
        "</tbody></table></div>"
      : empty("No geocoded source records within this radius.")) +
    result.unavailable.map((x) => '<p class="muted">' + e(x) + "</p>").join("");
  if ($(target)) $(target).innerHTML = block;
}
map.on("click", async (event) => {
  try {
    const { lat, lng } = event.latlng.wrap();
    state.pin = { lat, lng };
    $("map-coordinates").textContent =
      lat.toFixed(4) + "° / " + lng.toFixed(4) + "°";
    if (selectionMarker) map.removeLayer(selectionMarker);
    selectionMarker = L.circleMarker([lat, lng], {
      radius: 9,
      color: "#bd7525",
      fillOpacity: 0.2,
    }).addTo(map);
    $("context-label").textContent =
      "Selected map point · " + lat.toFixed(4) + ", " + lng.toFixed(4);
    content.innerHTML =
      heading(
        "Location selected",
        "What is near this point?",
        "Select a source record below to learn more. Distances are based on supplied coordinates.",
      ) +
      '<div class="journey"><span>1 · Location selected</span><span class="current">2 · Explore nearby</span></div><div id="point-nearby">Finding nearby records…</div>';
    await nearby(lat, lng, "point-nearby");
  } catch (error) {
    showError(error);
  }
});
$("close-dialog").onclick = () => $("record-dialog").close();
$("record-dialog").addEventListener("click", (event) => {
  if (event.target === $("record-dialog")) $("record-dialog").close();
});
$("tabs").onclick = (event) => {
  const b = event.target.closest("[data-view]");
  if (b) selectView(b.dataset.view);
};
$("search").onsubmit = (event) => {
  event.preventDefault();
  filters.q = $("query").value.trim();
  const match = state.summary?.facets.states.find(
    (x) => x.toLowerCase() === filters.q.toLowerCase(),
  );
  if (match) {
    filters.state = match;
    filters.district = "";
    filters.q = "";
    state.fit = true;
    selectView("district");
    return;
  }
  state.offset = 0;
  state.fit = true;
  if (!["projects", "explore"].includes(state.view)) {
    state.view = "explore";
    document
      .querySelectorAll("#tabs button")
      .forEach((b) =>
        b.classList.toggle("active", b.dataset.view === state.view),
      );
  }
  load();
};
for (const key of [
  "dataset",
  "state",
  "district",
  "year",
  "crop",
  "season",
  "unit",
])
  $(key).onchange = () => {
    filters[key] = $(key).value;
    if (key === "dataset") {
      filters.crop = "";
      filters.season = "";
      filters.unit = "";
    }
    if (key === "state") filters.district = "";
    state.offset = 0;
    state.fit = true;
    load();
  };
$("reset").onclick = () => {
  for (const k in filters) filters[k] = "";
  $("query").value = "";
  state.offset = 0;
  state.fit = true;
  state.hiddenLayers.clear();
  load();
};
$("refresh").onclick = () => load();
$("more-filters").onclick = () => {
  $("extra-filters").hidden = !$("extra-filters").hidden;
  setTimeout(() => map.invalidateSize(), 0);
};
$("map-fit").onclick = fitMap;
$("map-toggle").onclick = () => {
  state.floating = !state.floating;
  $("workspace").classList.toggle("floating", state.floating);
  $("map-toggle").textContent = state.floating ? "Dock map ←" : "Float map →";
  if (!state.floating) {
    $("map-shell").style.left = "";
    $("map-shell").style.top = "";
    $("map-shell").style.bottom = "";
    $("map-shell").style.width = "";
    $("map-shell").style.height = "";
  }
  setTimeout(() => map.invalidateSize(), 80);
};
new ResizeObserver(() => map.invalidateSize()).observe($("map-shell"));
$("map-drag").onpointerdown = (event) => {
  if (!state.floating) return;
  event.preventDefault();
  const bar = $("map-drag"),
    shell = $("map-shell"),
    box = shell.getBoundingClientRect(),
    dx = event.clientX - box.left,
    dy = event.clientY - box.top;
  bar.setPointerCapture(event.pointerId);
  bar.onpointermove = (ev) => {
    shell.style.left =
      Math.max(0, Math.min(innerWidth - box.width, ev.clientX - dx)) + "px";
    shell.style.top =
      Math.max(0, Math.min(innerHeight - box.height, ev.clientY - dy)) + "px";
    shell.style.bottom = "auto";
  };
  bar.onpointerup = () => {
    bar.onpointermove = null;
    bar.onpointerup = null;
  };
};
$("map-legend").onchange = (event) => {
  const key = event.target.dataset.layer;
  if (!key) return;
  event.target.checked
    ? state.hiddenLayers.delete(key)
    : state.hiddenLayers.add(key);
  drawMap();
};
document.addEventListener("change", (event) => {
  const input = event.target;
  if (!input.dataset.compare) return;
  const id = input.dataset.compare;
  if (input.checked && state.selected.size >= 4) {
    input.checked = false;
    showError(new Error("Choose at most four records for comparison."));
    return;
  }
  input.checked ? state.selected.add(id) : state.selected.delete(id);
  $("compare-count").textContent = state.selected.size || "";
  document
    .querySelectorAll('[data-compare="' + id + '"]')
    .forEach((x) => (x.checked = state.selected.has(id)));
});
document.addEventListener("click", async (event) => {
  const b = event.target.closest("button");
  if (!b) return;
  try {
    if (b.dataset.goto) {
      selectView(b.dataset.goto);
      return;
    }
    if (b.dataset.action === "choose") {
      $("filter-drawer").hidden = false;
      map.invalidateSize();
      return;
    }
    if (b.dataset.open) {
      await openRecord(b.dataset.open);
      return;
    }
    if (b.dataset.locate) {
      const r = await api("records/" + encodeURIComponent(b.dataset.locate));
      if (r.latitude !== null) {
        map.flyTo([r.latitude, r.longitude], 12);
        $("record-dialog").close();
        state.view = "explore";
        await load();
        content.insertAdjacentHTML(
          "afterbegin",
          '<div class="card" id="location-nearby">Loading nearby records…</div>',
        );
        await nearby(r.latitude, r.longitude, "location-nearby");
      }
      return;
    }
    if (b.dataset.dataset) {
      filters.dataset = b.dataset.dataset;
      filters.crop = "";
      filters.season = "";
      filters.unit = "";
      state.fit = true;
      selectView("explore");
      return;
    }
    if (b.dataset.page) {
      state.offset = Math.max(
        0,
        state.offset + (b.dataset.page === "next" ? 50 : -50),
      );
      await load();
      $("panel").scrollTop = 0;
      return;
    }
    if (b.id === "clear-compare") {
      state.selected.clear();
      $("compare-count").textContent = "";
      render();
    }
    if (b.id === "download-page") {
      const rows = state.page.items,
        fields = [...new Set(rows.flatMap((r) => Object.keys(r.raw)))];
      const csvCell = (v) =>
        '"' +
        String(v ?? "")
          .replace(/^[=+\-@\t\r]/, "'$&")
          .replace(/"/g, '""') +
        '"';
      const csv = [
        fields.map(csvCell).join(","),
        ...rows.map((r) => fields.map((f) => csvCell(r.raw[f])).join(",")),
      ].join("\r\n");
      const a = document.createElement("a");
      a.href = URL.createObjectURL(
        new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8" }),
      );
      a.download = "wp1-current-page.csv";
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    }
  } catch (error) {
    showError(error);
  }
});
document.addEventListener("submit", async (event) => {
  if (event.target.id !== "shading-form") return;
  event.preventDefault();
  try {
    const data = Object.fromEntries(
      [...new FormData(event.target)].map(([k, v]) => [k, Number(v)]),
    );
    const result = await api(
      "shading",
      {},
      { method: "POST", body: JSON.stringify(data) },
    );
    $("shading-result").innerHTML =
      '<article class="card"><h2>What your layout means</h2><div id="array-illustration"></div><dl><dt>Cross-section shadow length</dt><dd>' +
      e(
        result.shadowLength === null
          ? "Unavailable"
          : result.shadowLength.toFixed(2) + " m",
      ) +
      "</dd><dt>Row-pitch shadow fraction</dt><dd>" +
      e(
        result.coverage === null
          ? "Unavailable"
          : (result.coverage * 100).toFixed(1) + "%",
      ) +
      "</dd></dl>" +
      (result.coverage !== null
        ? '<div class="bar"><span style="width:' +
          result.coverage * 100 +
          '%"></span></div>'
        : "") +
      '<p class="muted">' +
      e(result.notice) +
      "</p></article>";
    drawArray(result);
  } catch (error) {
    showError(error);
  }
});
const initial = location.hash.slice(1);
if (
  [...$("tabs").querySelectorAll("[data-view]")].some(
    (x) => x.dataset.view === initial,
  )
)
  state.view = initial;
document
  .querySelectorAll("#tabs button")
  .forEach((b) => b.classList.toggle("active", b.dataset.view === state.view));
load();

function toggleFilters(open) {
  $("filter-drawer").hidden = !open;
  map.invalidateSize();
  if (open) $("state").focus();
}
$("choose-location").onclick = () => toggleFilters(true);
$("change-location").onclick = () => toggleFilters(true);
$("close-filters").onclick = () => {
  toggleFilters(false);
  if (filters.state && state.view === "home") selectView("district");
};
$("help-toggle").onclick = () => $("help-dialog").showModal();
$("close-help").onclick = () => $("help-dialog").close();
function drawArray(result) {
  const node = $("array-illustration");
  if (!node) return;
  const p = result.inputs,
    rad = Math.PI / 180,
    scale = 220 / Math.max(p.pitch, p.width, 1),
    h = Math.min(95, p.height * scale),
    w = p.width * scale,
    x = 40,
    y = 140 - h,
    dx = w * Math.cos(p.tilt * rad),
    dy = w * Math.sin(p.tilt * rad),
    shadow =
      result.shadowLength === null
        ? 0
        : Math.min(270, result.shadowLength * scale);
  node.innerHTML =
    '<svg role="img" aria-label="Cross-section of your panel height, tilt and ground shadow" viewBox="0 0 360 185"><path d="M15 142H345" stroke="#b6c8b9" stroke-width="3"/><path d="M40 140H' +
    (40 + shadow) +
    '" stroke="#bfca9c" stroke-width="9"/><path d="M' +
    x +
    " 140V" +
    y +
    '" stroke="#82998c" stroke-width="4"/><path d="M' +
    x +
    " " +
    y +
    "L" +
    (x + dx) +
    " " +
    (y - dy) +
    '" stroke="#17764f" stroke-width="9"/><text x="20" y="174" fill="#667970" font-size="11">Side view · supplied design inputs · ground shadow in pale green</text></svg>';
}

let layoutRefresh;
document.addEventListener("input", (event) => {
  if (!event.target.closest("#shading-form")) return;
  const form = $("shading-form");
  clearTimeout(layoutRefresh);
  if (!$("shading-result")?.textContent || !form.checkValidity()) return;
  layoutRefresh = setTimeout(
    () =>
      form.dispatchEvent(
        new Event("submit", { bubbles: true, cancelable: true }),
      ),
    450,
  );
});

const navSymbols = {
  home: '<circle cx="12" cy="12" r="7"/><path d="M12 2v5m0 10v5M2 12h5m10 0h5"/>',
  projects:
    '<rect x="4" y="4" width="6" height="6"/><rect x="14" y="4" width="6" height="6"/><rect x="4" y="14" width="6" height="6"/><rect x="14" y="14" width="6" height="6"/>',
  shading: '<path d="M4 15l4-8h12l-4 8H4zm3 0-1 5m8-5-1 5M10 7l-3 8m9-8-3 8"/>',
  compare:
    '<path d="M7 3v18M17 3v18M3 8h8m2 8h8"/><circle cx="7" cy="8" r="2"/><circle cx="17" cy="16" r="2"/>',
  knowledge: '<path d="M3 5h6l3 2 3-2h6v14h-6l-3 2-3-2H3V5zm9 2v14"/>',
};
for (const button of document.querySelectorAll("#tabs [data-view]")) {
  const paths = navSymbols[button.dataset.view];
  if (paths)
    button.insertAdjacentHTML(
      "afterbegin",
      '<svg class="nav-symbol" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.4" aria-hidden="true">' +
        paths +
        "</svg>",
    );
}

function locationSections(counts, datasets) {
  const groups = [
    ["Projects", "What projects are here?", "Site register"],
    ["Agriculture", "What is grown here?", "Crop production"],
    [
      "Markets",
      "Where are markets and facilities?",
      "FPOs, mandis & cold chains",
    ],
    ["Livestock", "What livestock information is available?", "Egg production"],
    [
      "Source review",
      "What needs source review?",
      "File and field mismatch",
    ],
  ];
  return (
    '<div class="location-sections">' +
    groups
      .map(([theme, question, caption], index) => {
        const source = datasets.filter((d) => d.theme === theme);
        const matches = source
          .map((d) => ({ d, c: counts.find((c) => c.dataset_key === d.key) }))
          .filter((x) => x.c && x.c.records > 0);
        const count = matches.reduce((a, x) => a + x.c.records, 0);
        return (
          '<details class="location-section" ' +
          (index === 0 ? "open" : "") +
          '><summary><span class="section-number">' +
          String(index + 1).padStart(2, "0") +
          "</span><span><strong>" +
          e(question) +
          "</strong><small>" +
          e(caption) +
          '</small></span><span class="section-total">' +
          count.toLocaleString() +
          '</span></summary><div class="section-body">' +
          (matches.length
            ? matches
                .map(
                  ({ d, c }) =>
                    '<div class="source-row"><div><strong>' +
                    e(d.title) +
                    "</strong><span>" +
                    c.records.toLocaleString() +
                    " source records · " +
                    c.mapped +
                    ' mapped</span></div><button data-dataset="' +
                    e(d.key) +
                    '" aria-label="View ' +
                    e(d.title) +
                    '">View →</button></div>',
                )
                .join("")
            : '<p class="muted">No matching source records for this location.</p>') +
          "</div></details>"
        );
      })
      .join("") +
    '<details class="coverage-note"><summary>What is missing?</summary><p>Electrical feeders and substations, field-level weather and livestock-feeder locations were not included in the supplied files. Records without coordinates remain available in tables.</p></details></div>'
  );
}

// Only map controls/styles are added; application records still use the existing API.
const indiaMapStyle=document.createElement('style');indiaMapStyle.textContent='.india-reference-label{background:#ffffffc9;color:#3e5d42;border:0;border-radius:2px;box-shadow:none;font:10px Arial,sans-serif;padding:2px 5px;white-space:nowrap;pointer-events:none}.india-reference-label:before{display:none}#map-toolbar{min-width:0;max-width:calc(100% - 36px);flex-wrap:wrap;gap:9px}#map-toolbar button{white-space:nowrap}';document.head.append(indiaMapStyle);
function mapControl(id,text){let button=$(id);if(!button){button=document.createElement('button');button.id=id;button.type='button';button.textContent=text;$('map-toolbar').append(button);}return button;}
mapControl('map-india','India view').onclick=fitIndiaReference;
mapControl('map-basemap','Satellite').onclick=()=>{indiaSatelliteVisible=!indiaSatelliteVisible;if(indiaSatelliteVisible){tiles.addTo(map);indiaReferenceLayer?.setStyle({fillOpacity:.08});$('map-basemap').textContent='Boundary map';}else{map.removeLayer(tiles);indiaReferenceLayer?.setStyle({fillOpacity:1});$('map-basemap').textContent='Satellite';}};
fetchIndiaReference();
mountThemeSwitcher();
