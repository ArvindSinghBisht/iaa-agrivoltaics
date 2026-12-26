import { api, clearApiCache, escape as e, label, value } from "./api.js?v=data4";
import { renderRecords } from "./record-list.js?v=3";
const $ = (id) => document.getElementById(id);
/** Review layout pack. Set data-portal-next="off" on the body to restore the previous behaviour. */
function portalNext() {
  return document.body?.dataset?.portalNext === "on";
}
/** Interactive Kubai line icon markup for dynamic chrome. */
function kubai(name, size = 16) {
  return (
    '<kubai-icon name="' +
    e(name) +
    '" icon-style="line" size="' +
    size +
    '" trigger="parent" aria-hidden="true"></kubai-icon>'
  );
}
const content = $("content"),
  notice = $("notice");
const filters = {
  dataset: "",
  state: "",
  district: "",
  year: "",
  yearFrom: "",
  yearTo: "",
  q: "",
  crop: "",
  crops: [],
  season: "",
  unit: "",
};
/** Serialize portal filters for dashboard API query params. */
function filterParams(extra = {}) {
  const params = { ...filters, ...extra };
  const cropList = Array.isArray(params.crops)
    ? params.crops
    : typeof params.crops === "string"
      ? params.crops.split(",")
      : [];
  const crops = [
    ...new Set(cropList.map((name) => String(name).trim()).filter(Boolean)),
  ];
  if (crops.length) {
    params.crops = crops.join(",");
    delete params.crop;
  } else {
    delete params.crops;
  }
  if (params.year) {
    delete params.yearFrom;
    delete params.yearTo;
  }
  for (const key of Object.keys(params)) {
    const value = params[key];
    if (value === "" || value == null || (Array.isArray(value) && !value.length))
      delete params[key];
  }
  return params;
}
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
  pointsKey: "",
  pin: null,
  /** Last opened map record — Fit cycles back here after India. */
  focusPoint: null,
  fit: true,
  /**
   * Fit button cycle:
   * ready → state → india → point (if a pin was opened) → ready…
   */
  fitCycle: "ready",
  /** sites = pins only; coverage = state fills for area-listed records. */
  mapMode: "coverage",
  /** Mode to restore after a place search switches the map to Sites. */
  mapModeBeforeSearch: "",
  /** Layer and crop filters to restore when Coverage returns after Sites opened mapped layers. */
  sitesLayerRestore: null,
  sitesRevealLoading: false,
  /** Cached per-state totals for Coverage mode (null until loaded). */
  coverageRollup: null,
  coverageLoading: false,
  coverageToken: 0,
  coverageFilterKey: "",
  coverageSummaryKey: "",
  summaryDistrictKey: "",
  coverageInflight: null,
  /** Per-district totals while a state is selected in Coverage. */
  districtRollup: null,
  districtRollupState: "",
  /** Geo district highlighted after a Coverage district click. */
  coverageDistrict: "",
  cropMap: null,
  cropMetric: "",
  cropHighlight: null,
  cropHighlightLocked: null,
  /** Mandis / cold-chain placed on district centroids (approx). */
  approxPoints: [],
  approxReady: false,
  explore: {
    q: "",
    active: new Set(),
    reading: "",
    listState: "",
    showAllState: false,
    task: "",
    searchScroll: false,
    generation: 0,
    areaPick: 0,
    ready: false,
  },
};
/*
 * Farm-map typology (AgriWebb-style): Areas / Water / Infrastructure / Buildings.
 * Maps WP1 datasets into those groups — read-only landmarks, not a farm editor.
 */
const FARM_MAP_GROUPS = [
  {
    id: "areas",
    label: "Areas",
    hint: "Production zones",
    icon: "sprout",
    color: "#56742C",
    mark: "zone",
    keys: ["food-grains", "egg-production", "land-statistics"],
  },
  {
    id: "water",
    label: "Water",
    hint: "Irrigation typology",
    icon: "globe",
    color: "#3A6A8C",
    mark: "zone",
    keys: ["irrigation-typology"],
  },
  {
    id: "infrastructure",
    label: "Infrastructure",
    hint: "Solar, markets, cold chain",
    icon: "sun",
    color: "#1F5A3D",
    mark: "landmark",
    keys: ["agrivoltaics", "utility-solar", "substations", "re-tech-potential", "mandis", "cold-chain"],
  },
  {
    id: "buildings",
    label: "Buildings & orgs",
    hint: "Producer organisations",
    icon: "map-pin",
    color: "#A8651E",
    mark: "landmark",
    keys: ["fpos"],
  },
];
function farmGroupFor(key) {
  return FARM_MAP_GROUPS.find((g) => g.keys.includes(key)) || null;
}
function farmMarkFor(key) {
  return farmGroupFor(key)?.mark || "landmark";
}
const EXPLORE_TASKS = [
  {
    id: "crops",
    label: "Browse by crop",
    icon: "sprout",
    layers: ["food-grains"],
    reading: "food-grains",
  },
  {
    id: "infra",
    label: "See infrastructure landmarks",
    icon: "sun",
    layers: ["agrivoltaics", "mandis", "cold-chain"],
    reading: "agrivoltaics",
  },
  {
    id: "orgs",
    label: "Find buildings and FPO hubs",
    icon: "map-pin",
    layers: ["fpos"],
    reading: "fpos",
  },
];
const colours = [
  "#0e9488",
  "#b98f55",
  "#bd7525",
  "#247cad",
  "#8b705a",
  "#61743b",
  "#697c76",
];
const indiaBounds = L.latLngBounds([6.5, 67.8], [37.15, 97.5]);
const indiaReferenceBounds = indiaBounds;
/** Extra pad so southern/western states (Kerala, Goa) can fit without clipping. */
let indiaMaxBounds = indiaBounds.pad(0.14);
const map = L.map("map", {
  zoomControl: false,
  attributionControl: false,
  minZoom: 4.4,
  maxZoom: 18,
  maxBounds: indiaMaxBounds,
  maxBoundsViscosity: 0.85,
  zoomSnap: 0.1,
  zoomDelta: 0.5,
  zoomAnimationThreshold: 12,
  scrollWheelZoom: true,
  preferCanvas: false,
  worldCopyJump: false,
}).setView([22.8, 82.0], 5);
L.control.zoom({ position: "topright" }).addTo(map);
L.control.scale({ position: "bottomright", imperial: false }).addTo(map);
map.createPane("iaaBase");
map.getPane("iaaBase").style.zIndex = "350";
map.getPane("iaaBase").style.pointerEvents = "none";
map.createPane("iaaMask");
map.getPane("iaaMask").style.zIndex = "340";
map.getPane("iaaMask").style.pointerEvents = "none";
map.createPane("iaaVeil");
map.getPane("iaaVeil").style.zIndex = "450";
map.getPane("iaaVeil").style.pointerEvents = "none";
/* List/Fit selection pin sits above clustered markers (markerPane = 600). */
map.createPane("iaaSelection");
map.getPane("iaaSelection").style.zIndex = "650";
let indiaMask = null;
/* SVG keeps the country mask on a transform during zoom. A canvas this padded
   was redrawing the coastline on every camera frame. */
const indiaMaskRenderer = L.svg({ pane: "iaaMask", padding: 1.5 });
const basemapRenderer = L.svg({ pane: "iaaBase", padding: 0.75 });
const veilRenderer = L.svg({ pane: "iaaVeil", padding: 1.2 });
/** Cover everything outside the India outline so neighbors do not show. */
function paintIndiaOnlyMask(indiaGeo) {
  if (indiaMask) {
    map.removeLayer(indiaMask);
    indiaMask = null;
  }
  const world = [
    [-85, -180],
    [-85, 180],
    [85, 180],
    [85, -180],
  ];
  const holes = [];
  const features = indiaGeo.type === "FeatureCollection"
    ? indiaGeo.features
    : indiaGeo.type === "Feature"
      ? [indiaGeo]
      : [{ geometry: indiaGeo }];
  for (const feature of features) {
    const geometry = feature.geometry || feature;
    if (!geometry) continue;
    const polys =
      geometry.type === "Polygon"
        ? [geometry.coordinates]
        : geometry.type === "MultiPolygon"
          ? geometry.coordinates
          : [];
    for (const poly of polys) {
      const outer = poly[0];
      if (!outer || outer.length < 3) continue;
      holes.push(outer.map(([lng, lat]) => [lat, lng]));
    }
  }
  if (!holes.length) return;
  indiaMask = L.polygon([world, ...holes], {
    pane: "iaaMask",
    renderer: indiaMaskRenderer,
    stroke: false,
    /* Match Vercel Map paper outside the country outline. */
    fillColor: "#e7efe9",
    fillOpacity: 1,
    interactive: false,
  }).addTo(map);
}
function mapChromeInsets() {
  const mapRect = map.getContainer().getBoundingClientRect();
  const insets = { top: 10, right: 10, bottom: 10, left: 10 };
  const consider = (el) => {
    if (!el || !mapRect) return;
    const box = el.getBoundingClientRect();
    if (box.width < 4 || box.height < 4) return;
    const overlaps =
      box.bottom > mapRect.top + 2 &&
      box.top < mapRect.bottom - 2 &&
      box.right > mapRect.left + 2 &&
      box.left < mapRect.right - 2;
    if (!overlaps) return;
    const tall = box.height > mapRect.height * 0.42;
    const wide = box.width > mapRect.width * 0.42;
    if (wide && box.top <= mapRect.top + 28) {
      insets.top = Math.max(insets.top, Math.round(box.bottom - mapRect.top + 8));
      return;
    }
    if (tall && box.left <= mapRect.left + 28) {
      insets.left = Math.max(insets.left, Math.round(box.right - mapRect.left + 8));
      return;
    }
    if (box.bottom >= mapRect.bottom - 28) {
      insets.bottom = Math.max(
        insets.bottom,
        Math.round(mapRect.bottom - box.top + 8),
      );
    }
    if (!wide && box.right >= mapRect.right - 36) {
      insets.right = Math.max(
        insets.right,
        Math.round(mapRect.right - box.left + 8),
      );
    }
  };
  consider($("map-toolbar"));
  consider($("layer-control"));
  consider(map.getContainer().querySelector(".leaflet-control-zoom"));
  return insets;
}
let cameraFlying = false;
let cameraTarget = "";
let cameraFlightToken = 0;
let cameraFlightDone = Promise.resolve();
let cameraFlightSize = null;
let zoomAnimationBeforeFlight = null;
let zoomSnapBeforeFlight = null;

/* Camera moves use Leaflet's CSS zoom so outlines transform instead of redrawing. */
function holdMapZoomAnimation() {
  if (zoomAnimationBeforeFlight == null)
    zoomAnimationBeforeFlight = map.options.zoomAnimation;
  if (zoomSnapBeforeFlight == null) zoomSnapBeforeFlight = map.options.zoomSnap;
  /* CSS zoom transforms the outlines. flyTo redraws them on every frame. */
  map.options.zoomAnimation = true;
  map.options.zoomSnap = 0;
}

function releaseMapZoomAnimation() {
  if (zoomAnimationBeforeFlight == null && zoomSnapBeforeFlight == null) return;
  if (zoomAnimationBeforeFlight != null)
    map.options.zoomAnimation = zoomAnimationBeforeFlight;
  if (zoomSnapBeforeFlight != null) map.options.zoomSnap = zoomSnapBeforeFlight;
  zoomAnimationBeforeFlight = null;
  zoomSnapBeforeFlight = null;
}

function cancelMapZoomAnimation() {
  if (map._animatingZoom && typeof map._onZoomTransitionEnd === "function")
    map._onZoomTransitionEnd();
}

function flightDuration(fromZoom, toZoom, fromCenter, toCenter) {
  const zoomDelta = Math.abs(toZoom - fromZoom);
  const pan = Math.min(1, map.distance(fromCenter, toCenter) / 900000);
  return Math.min(1.15, Math.max(0.62, 0.46 + zoomDelta * 0.18 + pan * 0.22));
}

function afterCamera(fn) {
  if (!cameraFlying) {
    fn();
    return;
  }
  const token = cameraFlightToken;
  const wait = () => {
    if (token !== cameraFlightToken) return;
    if (cameraFlying) {
      setTimeout(wait, 40);
      return;
    }
    fn();
  };
  setTimeout(wait, 40);
}

function flyCamera(center, zoom, key) {
  const token = ++cameraFlightToken;
  holdMapZoomAnimation();
  cancelMapZoomAnimation();
  const fromZoom = map.getZoom();
  const fromCenter = map.getCenter();
  const duration = flightDuration(fromZoom, zoom, fromCenter, center);
  const prevViscosity = map.options.maxBoundsViscosity;
  const size = map.getSize();
  cameraFlying = true;
  cameraTarget = key;
  cameraFlightSize = size ? { x: size.x, y: size.y } : null;
  map.options.zoomSnap = 0;
  map.options.maxBoundsViscosity = 0;
  let flightStarted = false;
  let settledFlight = false;
  let finishTimer = 0;
  let resolveFlight = () => {};
  cameraFlightDone = new Promise((resolve) => {
    resolveFlight = resolve;
  });
  const markStart = () => {
    if (token === cameraFlightToken) flightStarted = true;
  };
  map.once("movestart", markStart);
  map.setView(center, zoom, {
    animate: mapMotion(),
    duration: Math.min(0.35, duration),
  });
  const finish = (fromTimeout = false) => {
    if (settledFlight) return;
    if (token === cameraFlightToken && !fromTimeout) {
      const arrived =
        Math.abs(map.getZoom() - zoom) < 0.05 &&
        map.getCenter().distanceTo(L.latLng(center)) < 2500;
      if (!arrived) {
        map.once("moveend", onMoveEnd);
        return;
      }
    }
    settledFlight = true;
    if (finishTimer) window.clearTimeout(finishTimer);
    map.off("moveend", onMoveEnd);
    map.off("movestart", markStart);
    if (token === cameraFlightToken) {
      cameraFlying = false;
      map.options.maxBoundsViscosity = prevViscosity;
      releaseMapZoomAnimation();
    }
    resolveFlight();
  };
  const onMoveEnd = () => {
    if (token !== cameraFlightToken) return;
    /* Size changes can queue a moveend before the flight has landed. */
    if (!flightStarted || map._animatingZoom) {
      map.once("moveend", onMoveEnd);
      return;
    }
    finish();
  };
  map.once("moveend", onMoveEnd);
  finishTimer = window.setTimeout(() => finish(true), Math.round(duration * 1000) + 180);
  return cameraFlightDone;
}

function waitForMapLayout() {
  return new Promise((resolve) => {
    requestAnimationFrame(() => requestAnimationFrame(resolve));
  });
}

/** Coverage and Sites change the map height when the crop legend hides or returns. */
async function refitCountryMap() {
  if (filters.state || filters.district || String(filters.q || "").trim() || state.pin) return;
  map.invalidateSize({ pan: false });
  /* Snap to the new frame so Coverage and Sites never sit on the previous camera. */
  await fitIndiaReference(0, { animate: false });
}

function indiaFlightMatchesSize() {
  const size = map.getSize();
  return Boolean(
    cameraFlightSize &&
      size &&
      cameraFlightSize.x === size.x &&
      cameraFlightSize.y === size.y,
  );
}

/** Country frame for the current map size, without moving the camera to measure it. */
function indiaFitTarget() {
  const size = map.getSize();
  if (!size || size.y < 80 || size.x < 80) return null;
  const phone =
    typeof matchMedia === "function" && matchMedia("(max-width: 700px)").matches;
  const insets = mapChromeInsets();
  const padTop = phone ? 2 : insets.top > 12 ? insets.top : 2;
  const padBottom = phone ? 18 : 2;
  const padLeft = 4;
  const padRight = 4;
  const availableY = Math.max(size.y - padTop - padBottom, 80);
  const availableX = Math.max(size.x - padLeft - padRight, 80);
  const north = indiaBounds.getNorth();
  const south = indiaBounds.getSouth();
  const west = indiaBounds.getWest();
  const east = indiaBounds.getEast();
  const mid = indiaBounds.getCenter();
  const zoom0 = Math.max(map.getZoom() || 4, 2);
  const northPt = map.project([north, mid.lng], zoom0);
  const southPt = map.project([south, mid.lng], zoom0);
  const westPt = map.project([mid.lat, west], zoom0);
  const eastPt = map.project([mid.lat, east], zoom0);
  const vSpan = Math.abs(southPt.y - northPt.y);
  const hSpan = Math.abs(eastPt.x - westPt.x);
  let scale = Infinity;
  if (vSpan > 0) scale = Math.min(scale, availableY / vSpan);
  if (hSpan > 0) scale = Math.min(scale, availableX / hSpan);
  if (!Number.isFinite(scale) || scale <= 0) scale = 1;
  const zoom = zoom0 + Math.log2(scale);
  const northFit = map.project([north, mid.lng], zoom);
  const southFit = map.project([south, mid.lng], zoom);
  const westFit = map.project([mid.lat, west], zoom);
  const eastFit = map.project([mid.lat, east], zoom);
  const frameX = padLeft + availableX / 2;
  const frameY = padTop + availableY / 2;
  const centerPoint = L.point(
    (westFit.x + eastFit.x) / 2 - (frameX - size.x / 2),
    (northFit.y + southFit.y) / 2 - (frameY - size.y / 2),
  );
  return { center: map.unproject(centerPoint, zoom), zoom };
}

function fitIndiaReference(attempt = 0, { animate = mapMotion(), settled = false } = {}) {
  const size = map.getSize();
  if (!size || size.y < 80 || size.x < 80) {
    if (attempt < 8) {
      return new Promise((resolve) => {
        setTimeout(() => {
          resolve(fitIndiaReference(attempt + 1, { animate, settled }));
        }, 140);
      });
    }
    return Promise.resolve();
  }
  if (!animate || settled) {
    const target = indiaFitTarget();
    if (!target) return Promise.resolve();
    if (cameraFlying) {
      cameraFlightToken += 1;
      cameraFlying = false;
      map.stop();
      releaseMapZoomAnimation();
    }
    map.options.minZoom = Math.min(4.4, target.zoom);
    indiaMaxBounds = indiaBounds.pad(0.8);
    map.setMaxBounds(indiaMaxBounds);
    const prevSnap = map.options.zoomSnap;
    map.options.zoomSnap = 0;
    map.setView(target.center, target.zoom, { animate: false });
    map.options.zoomSnap = prevSnap;
    return Promise.resolve();
  }
  if (animate && !settled) {
    if (cameraFlying && cameraTarget === "india" && indiaFlightMatchesSize())
      return cameraFlightDone;
    const target = indiaFitTarget();
    if (!target) return Promise.resolve();
    const fromCenter = map.getCenter();
    const fromZoom = map.getZoom();
    map.options.minZoom = Math.min(4.4, target.zoom);
    if (
      Math.abs(target.zoom - fromZoom) < 0.05 &&
      map.distance(fromCenter, target.center) < 1200
    ) {
      if (cameraFlying && cameraTarget === "india") return cameraFlightDone;
      return Promise.resolve();
    }
    return flyCamera(target.center, target.zoom, "india");
  }
  return Promise.resolve();
}
async function loadPortalBasemap() {
  try {
    const [india, indiaStates] = await Promise.all([
      fetch("/portal/india-outline.json").then((response) => {
        if (!response.ok) throw new Error("outline");
        return response.json();
      }),
      fetch("/portal/india-states.json").then((response) => {
        if (!response.ok) throw new Error("states");
        return response.json();
      }),
    ]);
    /* Start the large district file after the country outlines, so first paint is not competing with it. */
    const districtsReady = fetch("/portal/india-districts.json").then((response) => {
      if (!response.ok) throw new Error("districts");
      return response.json();
    });
    const base = { pane: "iaaBase", interactive: false };
    paintIndiaOnlyMask(india);
    /* Vercel Map mode: solid India land fill + outlines (no street tiles). */
    landFill = L.geoJSON(india, {
      ...base,
      renderer: basemapRenderer,
      style: {
        color: "#8aa394",
        weight: 1.1,
        fillColor: "#d7e6d8",
        fillOpacity: 0.92,
      },
    }).addTo(map);
    L.geoJSON(indiaStates, {
      ...base,
      renderer: basemapRenderer,
      style: { color: "#8ea0a8", weight: 0.8, opacity: 0.85, fill: false },
      onEachFeature(feature, layer) {
        const key = stateKey(feature.properties?.name || "");
        if (!key || key.startsWith("disputed") || !layer.getBounds) return;
        stateShapes.set(key, { bounds: layer.getBounds(), feature });
      },
    }).addTo(map);
    L.geoJSON(india, {
      ...base,
      renderer: basemapRenderer,
      style: { color: "#16324a", weight: 2, fill: false },
    }).addTo(map);
    applyBasemapLandStyle();
    /* Paint India first. District geometry is large and only needed after a state opens. */
    await new Promise((resolve) => requestAnimationFrame(resolve));
    const indiaDistricts = await districtsReady;
    indexDistricts(indiaDistricts);
    if (state.mapMode === "coverage" && state.coverageRollup) {
      paintCoverageChoropleth(state.coverageRollup);
    } else if (state.mapMode === "sites") {
      paintSitesHover();
    }
    if (state.mapMode === "coverage" && filters.state) {
      ensureDistrictRollup(filters.state)
        .then(() => drawMap())
        .catch(() => {});
    }
    if (!state.approxReady) {
      ensureApproxPoints()
        .then(() => {
          if (state.approxPoints.length) paintApproxPins();
        })
        .catch(() => {});
    }
    /* A located site keeps the camera; a late boundary load must not refit the state. */
    if (!state.pin && filters.district) zoomToDistrict(filters.state, filters.district);
    else if (!state.pin && filters.state) zoomToState(filters.state);
    else if (state.fit && !filters.q) fitIndiaReference();
  } catch {
    /* The India outline stays absent if the boundary files do not load. */
  }
}
/* Density map: state rollups at country zoom → soft clusters mid-zoom → pins.
   Clusters: Leaflet.markercluster with drill-to-zoom and soft translucent badges. */
const HC_CLUSTER_ANIM_MS = 380;
/** Below this zoom, one soft marker per state (no proximity mega-badges). */
const MAP_STATE_MAX_ZOOM = 5.5;
/** Individual pins instead of clusters at and above this zoom. */
const MAP_PIN_ZOOM = 12;
/** Ignore frameFilters / revealPoint while Fit point restores the state frame. */
let fitPointLock = false;
let fitPointGen = 0;
/** Block pin-drill zoom briefly after Fit point so openRecord cannot steal the camera. */
let fitPointCooldownUntil = 0;
/** Cap cluster drill just below pin zoom so one click can resolve the group. */
const MAP_CLUSTER_DRILL_MAX_ZOOM = MAP_PIN_ZOOM - 0.25;
/** Prefer spiderfy when a cluster is this small — one click expands it. */
const MAP_CLUSTER_SPIDERFY_AT_MOST = 8;
/** Treat near-coincident pins as tight enough to spiderfy immediately (~5 km). */
const MAP_CLUSTER_TIGHT_SPAN = 0.05;
/** Minimum lat/lng span for cluster bounds (~35 km) so tight groups do not overshoot. */
const MAP_CLUSTER_MIN_SPAN = 0.32;
function highchartsGridRadius(zoom) {
  if (zoom < 7) return 56;
  if (zoom < 8) return 48;
  if (zoom < 10) return 40;
  if (zoom < 12) return 32;
  return 28;
}
/** Expand coincident / tiny cluster bounds so flyToBounds stays on land with markers. */
function expandClusterBounds(bounds) {
  if (!bounds || !bounds.isValid()) return bounds;
  const sw = bounds.getSouthWest();
  const ne = bounds.getNorthEast();
  const latSpan = Math.abs(ne.lat - sw.lat);
  const lngSpan = Math.abs(ne.lng - sw.lng);
  if (latSpan >= MAP_CLUSTER_MIN_SPAN && lngSpan >= MAP_CLUSTER_MIN_SPAN) {
    return bounds.pad(0.2);
  }
  const center = bounds.getCenter();
  const half = Math.max(MAP_CLUSTER_MIN_SPAN, latSpan, lngSpan) / 2;
  return L.latLngBounds(
    [center.lat - half, center.lng - half],
    [center.lat + half, center.lng + half],
  );
}
function createMarkerClusterGroup() {
  if (typeof L.markerClusterGroup !== "function") {
    console.warn("Leaflet.markercluster missing; falling back to layer group.");
    return L.layerGroup();
  }
  const group = L.markerClusterGroup({
    showCoverageOnHover: false,
    zoomToBoundsOnClick: false,
    spiderfyOnMaxZoom: true,
    removeOutsideVisibleBounds: true,
    animate: false,
    animateAddingMarkers: false,
    chunkedLoading: true,
    disableClusteringAtZoom: MAP_PIN_ZOOM,
    maxClusterRadius: highchartsGridRadius,
    spiderfyDistanceMultiplier: 1.15,
    polygonOptions: {
      color: "#475569",
      weight: 1,
      opacity: 0.35,
      fillColor: "#64748b",
      fillOpacity: 0.06,
      dashArray: "3 5",
    },
    spiderLegPolylineOptions: {
      weight: 1.25,
      color: "#475569",
      opacity: 0.35,
    },
    iconCreateFunction(cluster) {
      return clusterBadgeIcon(cluster);
    },
  });
  group.on("clusterclick", (event) => {
    const cluster = event.layer;
    if (!cluster || typeof cluster.getBounds !== "function") return;
    L.DomEvent.stop(event);
    const raw = cluster.getBounds();
    if (!raw.isValid()) return;
    const count =
      typeof cluster.getChildCount === "function" ? cluster.getChildCount() : 0;
    const sw = raw.getSouthWest();
    const ne = raw.getNorthEast();
    const tight =
      Math.abs(ne.lat - sw.lat) < MAP_CLUSTER_TIGHT_SPAN &&
      Math.abs(ne.lng - sw.lng) < MAP_CLUSTER_TIGHT_SPAN;
    const canSpiderfy = typeof cluster.spiderfy === "function";
    /* Small or coincident groups expand on the first click. */
    if (canSpiderfy && (count <= MAP_CLUSTER_SPIDERFY_AT_MOST || tight)) {
      cluster.spiderfy();
      return;
    }
    const bounds = expandClusterBounds(raw);
    const fitZoom = map.getBoundsZoom(bounds, false, L.point(48, 48));
    const fromZoom = map.getZoom();
    const nextZoom = Math.min(
      MAP_CLUSTER_DRILL_MAX_ZOOM,
      Number.isFinite(fitZoom) ? fitZoom : fromZoom + 3,
    );
    if (nextZoom <= fromZoom + 0.15) {
      if (canSpiderfy) cluster.spiderfy();
      return;
    }
    map.fitBounds(bounds, {
      padding: [48, 48],
      maxZoom: nextZoom,
      animate: mapMotion(),
    });
  });
  return group;
}
let markers = createMarkerClusterGroup().addTo(map);
/** @type {Map<string, L.Marker>} */
const pinMarkersById = new Map();
let mapDrawMode = "";
function mapShouldShowStates() {
  return map.getZoom() < MAP_STATE_MAX_ZOOM;
}
function mapPointMode() {
  if (state.mapMode === "coverage") {
    if (filters.state && !mapShouldShowStates()) return "coverage-district";
    if (mapShouldShowStates() && !filters.state) return "coverage";
  }
  return mapShouldShowStates() ? "states" : "detail";
}
let landFill = null;
/** @type {"map" | "satellite"} */
let basemapMode = "map";
/*
 * Match agrivoltaics-atlas.vercel.app Map / Satellite:
 * Map = filled India landmass (no street tiles); Satellite = Esri imagery.
 * Typology, clusters, India lock, and surrounding UI stay as-is.
 */
const ESRI_ATTR = "Tiles © Esri";
const satelliteTiles = L.tileLayer(
  "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
  {
    maxZoom: 19,
    bounds: indiaBounds,
    attribution: ESRI_ATTR,
  },
);
const streetTiles = L.tileLayer(
  "https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}",
  {
    maxZoom: 19,
    /* India street tiles stop at 17. Deeper zooms return “Map data not yet available”. */
    maxNativeZoom: 17,
    bounds: indiaBounds,
    attribution: ESRI_ATTR,
  },
);
const SITE_STREET_ZOOM = 11;
function siteStreetsOn() {
  return basemapMode === "map" && map.getZoom() >= SITE_STREET_ZOOM;
}
function syncStreetBasemap() {
  const streets = siteStreetsOn();
  if (streets) showTileLayer(streetTiles);
  else hideTileLayer(streetTiles);
  applyBasemapLandStyle();
  const credit = $("map-street-credit");
  if (credit) credit.hidden = !streets && basemapMode !== "satellite";
}
function applyBasemapLandStyle() {
  if (!landFill) return;
  if (basemapMode === "satellite" || siteStreetsOn()) {
    landFill.setStyle({ fillOpacity: 0, opacity: siteStreetsOn() ? 0.35 : 0 });
    return;
  }
  landFill.setStyle({
    fillOpacity: 0.92,
    fillColor: "#d7e6d8",
    opacity: 1,
    weight: 1.1,
    color: "#8aa394",
  });
}
function coverageFillOpacity(area, selected) {
  if (basemapMode === "satellite") {
    if (selected) return 0.42;
    return area ? 0.34 : 0.08;
  }
  return selected ? 0.88 : area ? 0.72 : 0.1;
}
function setBasemapMode(mode) {
  if (mode !== "map" && mode !== "satellite") return;
  basemapMode = mode;
  const frame = map.getContainer();
  frame.classList.toggle("satellite", mode === "satellite");
  frame.classList.remove("terrain");
  frame.dataset.basemap = mode;
  if (mode === "satellite") showTileLayer(satelliteTiles);
  else hideTileLayer(satelliteTiles);
  syncStreetBasemap();
  coverageLayer?.eachLayer((layer) => coverageLayer.resetStyle(layer));
  const pressed = {
    "map-streets": mode === "map",
    "map-basemap": mode === "satellite",
  };
  for (const [id, on] of Object.entries(pressed)) {
    const button = $(id);
    if (button) button.setAttribute("aria-pressed", on ? "true" : "false");
  }
  const terrain = $("map-terrain");
  if (terrain) terrain.hidden = true;
}
function setSatellite(on) {
  setBasemapMode(on ? "satellite" : "map");
}
let selectionMarker = null;
let stateHighlight = null;
/** Fades neighbouring states while one state is framed. */
let stateVeil = null;
/** Coverage choropleth layer (GeoJSON fills by state/district). */
let coverageLayer = null;
let coverageSvgRenderer = null;
/** Sites-mode hover targets so a state or district can highlight along its border. */
let sitesHoverLayer = null;
/** Approximate place pins (district centroids). */
let approxLayer = null;
const APPROX_DATASETS = new Set([
  "mandis",
  "cold-chain",
  "egg-production",
  "food-grains",
  "fpos",
  "irrigation-typology",
  "agrivoltaics",
  "land-statistics",
  "re-tech-potential",
  "substations",
  "utility-solar",
]);
const THEME_ORDER = [
  "Projects",
  "Energy",
  "Markets",
  "Livestock",
  "Agriculture",
  "Source review",
];
const stateShapes = new Map();
const districtShapes = new Map();
const districtByName = new Map();
function stateKey(name) {
  return String(name || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z]+/g, " ")
    .replace(/\bislands?\b/g, "")
    .trim()
    .replace(/\s+/g, " ");
}
const STATE_ALIAS = {
  "dadra and nagar haveli": "dadra and nagar haveli and daman and diu",
  "daman and diu": "dadra and nagar haveli and daman and diu",
  "the dadra and nagar haveli and daman and diu":
    "dadra and nagar haveli and daman and diu",
};
const DISTRICT_STATE_ALIAS = {
  odisha: "orissa",
  orissa: "orissa",
  uttarakhand: "uttaranchal",
  uttaranchal: "uttaranchal",
};
const TELANGANA_DISTRICTS = new Set([
  "adilabad",
  "hyderabad",
  "karimnagar",
  "khammam",
  "mahbubnagar",
  "medak",
  "nalgonda",
  "nizamabad",
  "rangareddi",
  "warangal",
]);
function shapeFor(name) {
  const key = stateKey(name);
  return stateShapes.get(STATE_ALIAS[key] || key) || null;
}
function districtStateKey(name) {
  const key = stateKey(name);
  return DISTRICT_STATE_ALIAS[key] || key;
}
const prefersReducedMotion =
  typeof matchMedia === "function" &&
  matchMedia("(prefers-reduced-motion: reduce)").matches;
function mapMotion() {
  return !prefersReducedMotion;
}
function motionAllowed() {
  return !(
    typeof matchMedia === "function" &&
    matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}
const tileFadeTimers = new WeakMap();
function showTileLayer(layer) {
  const pending = tileFadeTimers.get(layer);
  if (pending) {
    clearTimeout(pending);
    tileFadeTimers.delete(layer);
  }
  if (!map.hasLayer(layer)) {
    if (motionAllowed()) layer.setOpacity(0);
    layer.addTo(map);
  }
  layer.bringToBack();
  if (!motionAllowed()) {
    layer.setOpacity(1);
    return;
  }
  requestAnimationFrame(() => {
    if (map.hasLayer(layer)) layer.setOpacity(1);
  });
}
function hideTileLayer(layer) {
  if (!map.hasLayer(layer)) return;
  const pending = tileFadeTimers.get(layer);
  if (pending) clearTimeout(pending);
  if (!motionAllowed()) {
    map.removeLayer(layer);
    layer.setOpacity(1);
    return;
  }
  layer.setOpacity(0);
  const timer = window.setTimeout(() => {
    tileFadeTimers.delete(layer);
    if (Number(layer.options.opacity) === 0 && map.hasLayer(layer)) {
      map.removeLayer(layer);
      layer.setOpacity(1);
    }
  }, 340);
  tileFadeTimers.set(layer, timer);
}
async function fadeCoverageAway() {
  /* Pins should replace coverage immediately. A timed fade held the Sites switch. */
}
function settleMapMarks(kind) {
  const host = map.getContainer();
  host.classList.remove("atlas-pins-enter");
  if (!motionAllowed() || kind !== "sites") return;
  void host.offsetWidth;
  host.classList.add("atlas-pins-enter");
  window.setTimeout(() => host.classList.remove("atlas-pins-enter"), 360);
}
function clearStateHighlight() {
  if (stateHighlight) {
    map.removeLayer(stateHighlight);
    stateHighlight = null;
  }
  if (stateVeil) {
    map.removeLayer(stateVeil);
    stateVeil = null;
  }
}
function placeKey(name) {
  return String(name || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, " ")
    .replace(/\bdistrict\b/g, " ")
    .trim()
    .replace(/\s+/g, " ");
}
const DISTRICT_ALIAS = {
  ahmedabad: "ahmadabad",
  ahemdabad: "ahmadabad",
  ananthapur: "anantapur",
  anantpur: "anantapur",
  kadapa: "cuddapah",
  "kadapa ysr": "cuddapah",
  bangalore: "bangalore urban",
  "bangalore urban": "bangalore urban",
  bengaluru: "bangalore urban",
  bombay: "greater bombay",
  mumbai: "greater bombay",
  poona: "pune",
  calcutta: "kolkata",
  trivandrum: "thiruvananthapuram",
  gurugram: "gurgaon",
  prayagraj: "allahabad",
  "s p s nellore": "nellore",
  hissar: "hisar",
  sonipat: "sonepat",
  palwal: "faridabad",
  mewat: "gurgaon",
  nuh: "gurgaon",
  "nuh mewat": "gurgaon",
  mehsana: "mahesana",
  banaskantha: "banas kantha",
  sabarkantha: "sabar kantha",
  kutch: "kachchh",
  panchmahal: "panch mahals",
  panchmhal: "panch mahals",
  dangs: "the dangs",
  "vadodara baroda": "vadodara",
  baroda: "vadodara",
  balasore: "baleshwar",
  balangir: "bolangir",
  bhubaneswar: "khordha",
  bhubaneshwar: "khordha",
  khorda: "khordha",
  khurda: "khordha",
  kendujhar: "keonjhar",
  mayurbhanja: "mayurbhanj",
  cuttak: "cuttack",
  "phulbani kandhamal": "kandhamal",
  almorah: "almora",
  dehradun: "dehra dun",
  nainital: "naini tal",
  pithorgarh: "pithoragarh",
  "uttar kashi": "uttarkashi",
  kashipur: "udham singh nagar",
  garhwal: "pauri garhwal",
  mahabubnagar: "mahbubnagar",
  mehboobnagar: "mahbubnagar",
  mabubnagar: "mahbubnagar",
  nalagonda: "nalgonda",
  nizambad: "nizamabad",
  rangareddy: "rangareddi",
  "medak district": "medak",
  sangareddy: "medak",
  vikarabad: "rangareddi",
  malkajgiri: "hyderabad",
  "yadadari bhavanagiri": "nalgonda",
  tandur: "rangareddi",
  kanyakumari: "kanniyakumari",
  "the nilgiris": "nilgiris",
  ramananthapuram: "ramanathapuram",
  thirunelveli: "tirunelveli kattabo",
  tirunilveli: "tirunelveli kattabo",
  tiruchirappalli: "tiruchchirappalli",
  tirucharipalli: "tiruchchirappalli",
  "tiruchirapalli trichy": "tiruchchirappalli",
  trichy: "tiruchchirappalli",
  tuticorin: "thoothukudi",
  "south arcot cuddalore": "cuddalore",
  "north arcot vellore": "vellore",
  "chengalpattu mgr kanchipuram": "kancheepuram",
  kanchipuram: "kancheepuram",
  "thiruvallur district": "thiruvallur",
  tirupur: "tiruppur",
  belagavi: "belgaum",
  kalaburagi: "gulbarga",
  "gulbarga kalaburagi": "gulbarga",
  mysuru: "mysore",
  hubli: "dharwad",
  davangere: "davanagere",
  shivamogga: "shimoga",
  shimoge: "shimoga",
  chickmagalur: "chikmagalur",
  "bijapur vijayapura": "bijapur",
  vijayapura: "bijapur",
  tumakuru: "tumkur",
  raigad: "raigarh",
  navi: "thane",
  "navi mumbai": "thane",
  beed: "bid",
  aurangabad: "aurangabad",
  "chhatrapati sambhajinagar": "aurangabad",
  howrah: "haora",
  hooghly: "hugli",
  bardhaman: "barddhaman",
  siliguri: "darjiling",
  mohali: "rupnagar",
  visakhapatnam: "vishakhapatnam",
  vijayawada: "krishna",
  tirupati: "chittoor",
  "gautam buddh nagar": "gautam buddha nagar",
  faizabad: "ayodhya",
  pondicherry: "puducherry",
  orissa: "orissa",
};
function boundsOfGeometry(geometry) {
  let south = 90,
    north = -90,
    west = 180,
    east = -180;
  const walk = (coords) => {
    if (typeof coords[0] === "number") {
      const lng = coords[0];
      const lat = coords[1];
      if (lat < south) south = lat;
      if (lat > north) north = lat;
      if (lng < west) west = lng;
      if (lng > east) east = lng;
      return;
    }
    for (const part of coords) walk(part);
  };
  walk(geometry.coordinates);
  return L.latLngBounds([south, west], [north, east]);
}
function rememberDistrict(sk, dk, entry) {
  if (!sk || !dk) return;
  districtShapes.set(sk + "|" + dk, entry);
  if (!districtByName.has(dk)) districtByName.set(dk, []);
  districtByName.get(dk).push(entry);
}
function indexDistricts(collection) {
  for (const feature of collection.features || []) {
    const rawState = feature.properties?.state || "";
    const sk = districtStateKey(rawState);
    const dk = placeKey(feature.properties?.district || "");
    if (!sk || !dk || !feature.geometry) continue;
    const entry = {
      bounds: boundsOfGeometry(feature.geometry),
      feature,
      stateKey: sk,
    };
    rememberDistrict(sk, dk, entry);
    if (stateKey(rawState) === "andhra pradesh" && TELANGANA_DISTRICTS.has(dk)) {
      rememberDistrict("telangana", dk, { ...entry, stateKey: "telangana" });
    }
  }
}
function districtLookupKey(districtName) {
  const raw = placeKey(districtName);
  if (!raw) return "";
  if (DISTRICT_ALIAS[raw]) return DISTRICT_ALIAS[raw];
  const parts = String(districtName || "")
    .split(/[\/,&]| and /i)
    .map((part) => placeKey(part))
    .filter(Boolean);
  for (const part of parts) {
    if (DISTRICT_ALIAS[part]) return DISTRICT_ALIAS[part];
  }
  return raw;
}
function districtShape(stateName, districtName) {
  const dk = districtLookupKey(districtName);
  const sk = districtStateKey(stateName);
  if (sk && districtShapes.get(sk + "|" + dk))
    return districtShapes.get(sk + "|" + dk);
  const named = districtByName.get(dk) || [];
  if (named.length === 1) return named[0];
  if (sk) {
    const inState = named.filter((entry) => entry.stateKey === sk);
    if (inState.length === 1) return inState[0];
    const soft = [];
    for (const [key, entry] of districtShapes) {
      if (!key.startsWith(sk + "|")) continue;
      const label = key.slice(sk.length + 1);
      if (dk && (label.includes(dk) || dk.includes(label))) soft.push(entry);
    }
    if (soft.length === 1) return soft[0];
  }
  const parts = String(districtName || "")
    .split(/[\/,&]/)
    .map((part) => part.trim())
    .filter(Boolean);
  if (parts.length > 1) {
    for (const part of parts) {
      const hit = districtShape(stateName, part);
      if (hit) return hit;
    }
  }
  return null;
}
function paintStateVeil(shape) {
  if (stateVeil) {
    map.removeLayer(stateVeil);
    stateVeil = null;
  }
  const geometry = shape?.feature?.geometry;
  if (!geometry) return;
  const polys =
    geometry.type === "Polygon"
      ? [geometry.coordinates]
      : geometry.type === "MultiPolygon"
        ? geometry.coordinates
        : [];
  const holes = [];
  for (const poly of polys) {
    const outer = poly?.[0];
    if (!outer || outer.length < 3) continue;
    holes.push(outer.map(([lng, lat]) => [lat, lng]));
  }
  if (!holes.length) return;
  const world = [
    [-85, -180],
    [-85, 180],
    [85, 180],
    [85, -180],
  ];
  const veilOpacity = basemapMode === "satellite" ? 0.32 : 0.4;
  stateVeil = L.polygon([world, ...holes], {
    pane: "iaaVeil",
    renderer: veilRenderer,
    stroke: false,
    fillColor: "#e7efe9",
    fillOpacity: veilOpacity,
    interactive: false,
  }).addTo(map);
}
function paintHighlight(shape) {
  clearStateHighlight();
  if (!shape) return;
  paintStateVeil(shape);
  stateHighlight = L.geoJSON(shape.feature, {
    pane: "iaaBase",
    renderer: basemapRenderer,
    interactive: false,
    style: {
      color: "#0e3b38",
      weight: 2.4,
      fillColor: "#8fe0d3",
      fillOpacity: 0.45,
      opacity: 1,
    },
  }).addTo(map);
  document.dispatchEvent(
    new CustomEvent("atlas:area-changed", {
      detail: { shape, name: shape.name || filters.state || "" },
    }),
  );
}
function farmControlOverlapsMap() {
  const farm = $("layer-control");
  const mapEl = map?.getContainer();
  if (!farm || farm.hidden || !farm.offsetParent || !mapEl) return false;
  const box = farm.getBoundingClientRect();
  const mapRect = mapEl.getBoundingClientRect();
  return (
    box.width > 4 &&
    box.height > 4 &&
    box.bottom > mapRect.top + 2 &&
    box.top < mapRect.bottom - 2 &&
    box.right > mapRect.left + 2 &&
    box.left < mapRect.right - 2
  );
}
function areaFitPadding() {
  const size = map.getSize();
  const toolbar = $("map-toolbar");
  const farm = $("layer-control");
  const phone =
    typeof matchMedia === "function" && matchMedia("(max-width: 700px)").matches;
  const farmH =
    !phone && farmControlOverlapsMap()
      ? Math.min(170, Math.round(farm.getBoundingClientRect().height + 20))
      : 0;
  /* On mobile, #map-toolbar sits above #map (not overlaying it), so use snug
     margins that clear the right-side zoom buttons while letting states fill the frame. */
  let padTop = phone
    ? 14
    : Math.max(84, Math.round((toolbar?.offsetHeight || 52) + 32));
  let padBottom = phone ? 24 : Math.max(56, farmH || 56);
  let padLeft = phone ? 14 : 56;
  let padRight = phone ? 48 : 64;
  /* Float PiP / short map: keep a real content box so state fit still zooms in. */
  if (size && size.x > 80 && size.y > 80) {
    const maxX = Math.max(16, Math.floor(size.x * (phone ? 0.14 : 0.16)));
    const maxY = Math.max(14, Math.floor(size.y * (phone ? 0.12 : 0.2)));
    padLeft = Math.min(padLeft, maxX);
    padRight = Math.min(padRight, maxX);
    padTop = Math.min(padTop, maxY);
    padBottom = Math.min(padBottom, maxY);
    const minW = Math.min(220, Math.floor(size.x * (phone ? 0.72 : 0.58)));
    const minH = Math.min(160, Math.floor(size.y * (phone ? 0.76 : 0.55)));
    if (size.x - padLeft - padRight < minW) {
      const spare = Math.max(0, size.x - minW);
      padLeft = Math.floor(spare / 2);
      padRight = spare - padLeft;
    }
    if (size.y - padTop - padBottom < minH) {
      const spare = Math.max(0, size.y - minH);
      padTop = Math.floor(spare / 2);
      padBottom = spare - padTop;
    }
  }
  return {
    paddingTopLeft: [padLeft, padTop],
    paddingBottomRight: [padRight, padBottom],
  };
}
function shapeTallRatio(bounds) {
  const south = bounds.getSouth();
  const north = bounds.getNorth();
  const west = bounds.getWest();
  const east = bounds.getEast();
  const midLat = ((north + south) / 2) * (Math.PI / 180);
  const latSpan = Math.abs(north - south);
  const lngSpan = Math.abs(east - west) * Math.cos(midLat);
  return latSpan / Math.max(lngSpan, 0.01);
}
/** True when the shape corners sit inside the padded map frame (not under chrome). */
function shapeInsidePaddedView(bounds, pad) {
  const size = map.getSize();
  if (!size || size.y < 80) return true;
  const [padLeft, padTop] = pad.paddingTopLeft;
  const [padRight, padBottom] = pad.paddingBottomRight;
  const corners = [
    bounds.getNorthWest(),
    bounds.getNorthEast(),
    bounds.getSouthWest(),
    bounds.getSouthEast(),
  ].map((ll) => map.latLngToContainerPoint(ll));
  let top = Infinity,
    bottom = -Infinity,
    left = Infinity,
    right = -Infinity;
  for (const pt of corners) {
    top = Math.min(top, pt.y);
    bottom = Math.max(bottom, pt.y);
    left = Math.min(left, pt.x);
    right = Math.max(right, pt.x);
  }
  return (
    top >= padTop - 1 &&
    bottom <= size.y - padBottom + 1 &&
    left >= padLeft - 1 &&
    right <= size.x - padRight + 1
  );
}
/** Fit a state/district outline inside the visible map frame (below toolbar). */
function fitShapeBounds(bounds, { maxZoom = 8, attempt = 0, animate = mapMotion(), settled = false, lock = true, key = "" } = {}) {
  if (!bounds) return;
  if (animate && !settled) {
    const ready = map.getSize();
    if ((!ready || ready.x < 80 || ready.y < 80) && attempt < 8) {
      setTimeout(
        () => fitShapeBounds(bounds, { maxZoom, attempt: attempt + 1, animate, key }),
        140,
      );
      return;
    }
    if (cameraFlying && key && cameraTarget === key) return;
    const fromCenter = map.getCenter();
    const fromZoom = map.getZoom();
    const alreadyFramed = shapeInsidePaddedView(bounds, areaFitPadding());
    holdMapZoomAnimation();
    cancelMapZoomAnimation();
    cameraFlying = true;
    cameraTarget = key || "shape";
    fitShapeBounds(bounds, { maxZoom, animate: false, settled: true, lock: false, key });
    const targetCenter = map.getCenter();
    const targetZoom = map.getZoom();
    const settledClose =
      Math.abs(targetZoom - fromZoom) < 0.05 &&
      map.distance(fromCenter, targetCenter) < 1200;
    /* A finished fit should not bounce for a small correction. */
    const smallCorrection =
      alreadyFramed &&
      Math.abs(targetZoom - fromZoom) < 0.4 &&
      map.distance(fromCenter, targetCenter) < 90000;
    if (settledClose || smallCorrection) {
      if (!settledClose)
        map.setView(fromCenter, fromZoom, { animate: false });
      cameraFlying = false;
      releaseMapZoomAnimation();
      return;
    }
    map.setView(fromCenter, fromZoom, { animate: false });
    flyCamera(targetCenter, targetZoom, key || "shape");
    return;
  }
  /* Kill any in-flight India pan/zoom so a stale transition cannot undo this fit. */
  const prevZoomAnim = map.options.zoomAnimation;
  map.options.zoomAnimation = false;
  map.stop();
  map.invalidateSize({ pan: false });
  const ready = map.getSize();
  if ((!ready || ready.x < 80 || ready.y < 80) && attempt < 8) {
    setTimeout(
      () => fitShapeBounds(bounds, { maxZoom, attempt: attempt + 1, animate: false, settled, lock, key }),
      140,
    );
    return;
  }
  const pad = areaFitPadding();
  const tall = shapeTallRatio(bounds);
  let zoomCap = Number(maxZoom) || 8;
  /* Tall coastal states (Kerala, Goa strip) need a lower cap so padding is honored. */
  if (tall > 1.55) zoomCap = Math.min(zoomCap, 6.8);
  if (tall > 2.1) zoomCap = Math.min(zoomCap, 6.2);
  const prevViscosity = map.options.maxBoundsViscosity;
  const zoom0 = map.getZoom();
  map.options.maxBoundsViscosity = 0;
  map.setMaxBounds(null);
  try {
    map.fitBounds(bounds, {
      ...pad,
      maxZoom: zoomCap,
      animate: false,
    });
    /* A second fit during the same search can be ignored by the map. Force the frame. */
    if (!shapeInsidePaddedView(bounds, pad)) {
      const zoom = Math.min(
        map.getBoundsZoom(bounds, false, [
          pad.paddingTopLeft[0] + pad.paddingBottomRight[0],
          pad.paddingTopLeft[1] + pad.paddingBottomRight[1],
        ]),
        zoomCap,
      );
      if (Number.isFinite(zoom))
        map.setView(bounds.getCenter(), zoom, { animate: false });
    }
    /* Small PiP: heavy chrome padding can leave the camera at country scale. */
    if (map.getZoom() <= zoom0 + 0.2) {
      map.fitBounds(bounds.pad(0.06), {
        padding: [14, 14],
        maxZoom: zoomCap,
        animate: false,
      });
    }
    for (let step = 0; step < 10; step++) {
      if (shapeInsidePaddedView(bounds, pad)) break;
      const size = map.getSize();
      const [padLeft, padTop] = pad.paddingTopLeft;
      const [padRight, padBottom] = pad.paddingBottomRight;
      const nw = map.latLngToContainerPoint(bounds.getNorthWest());
      const se = map.latLngToContainerPoint(bounds.getSouthEast());
      let dx = 0;
      let dy = 0;
      if (nw.y < padTop) dy = nw.y - padTop;
      else if (se.y > size.y - padBottom) dy = se.y - (size.y - padBottom);
      if (nw.x < padLeft) dx = nw.x - padLeft;
      else if (se.x > size.x - padRight) dx = se.x - (size.x - padRight);
      if (dx || dy) map.panBy([dx, dy], { animate: false });
      if (!shapeInsidePaddedView(bounds, pad)) {
        map.setZoom(map.getZoom() - 0.35, { animate: false });
        map.panInsideBounds(bounds.pad(0.04), { animate: false });
      }
    }
  } finally {
    map.setMaxBounds(indiaMaxBounds);
    map.options.maxBoundsViscosity = prevViscosity;
    map.options.zoomAnimation = prevZoomAnim;
  }
  if (!lock) return;
  const lockedCenter = map.getCenter();
  const lockedZoom = map.getZoom();
  const token = ++fitShapeBounds._lock;
  const relock = () => {
    if (token !== fitShapeBounds._lock) return;
    /* A pin or open card chosen after the state fit owns the camera. */
    if (state.pin || document.querySelector("#map .leaflet-popup")) return;
    if (cameraFlying) return;
    if (Math.abs(map.getZoom() - lockedZoom) <= 0.2) return;
    map.options.zoomAnimation = false;
    map.stop();
    map.setView(lockedCenter, lockedZoom, { animate: false });
  };
  relock();
  /* Stale zoom-transition ends (~300ms) can undo the fit after moveend fires. */
  for (const ms of [120, 280, 450, 700]) setTimeout(relock, ms);
}
fitShapeBounds._lock = 0;
function showArea(shape, maxZoom) {
  paintHighlight(shape);
  if (!shape?.bounds) return;
  const key = filters.district
    ? `${filters.state}|${filters.district}`
    : filters.state || "shape";
  fitShapeBounds(shape.bounds, { maxZoom: maxZoom ?? 7.2, key });
}
function holdArea(shape) {
  paintHighlight(shape);
  if (!shape?.bounds || map.getBounds().contains(shape.bounds)) return;
  fitShapeBounds(shape.bounds, { maxZoom: map.getZoom() });
}
function revealPoint(lat, lng, zoom = 11) {
  if (lat == null || lng == null) return;
  /* Fit point owns the camera at state framing — do not drill into the pin. */
  if (fitPointLock || Date.now() < fitPointCooldownUntil) return;
  if (state.fitCycle === "at-point") {
    rememberFitPoint(lat, lng);
    return;
  }
  const point = L.latLng(lat, lng);
  const targetZoom = Math.min(
    Math.max(Number(zoom) || 11, MAP_STATE_MAX_ZOOM + 0.5),
    15,
  );
  map.setView(point, targetZoom, { animate: mapMotion(), duration: 0.28 });
}
function focusPointIdKey(id) {
  return id == null || id === "" ? "" : String(id);
}
function propsForFocusPoint(point) {
  if (!point) return null;
  const want = focusPointIdKey(point.id);
  const match = (props) =>
    want
      ? focusPointIdKey(props?.id) === want
      : false;
  for (const item of visiblePointFeatures()) {
    if (match(item.props)) return item.props;
  }
  for (const feature of state.points || []) {
    if (match(feature.properties)) return feature.properties;
  }
  return null;
}
/** Place the free selection pin (outside clusters) and optionally open its card. */
function placeSelectionPin(props, lat, lng, { openPopup = true, autoPan = true } = {}) {
  if (!props || lat == null || lng == null) return null;
  fitShapeBounds._lock += 1;
  if (selectionMarker) {
    map.removeLayer(selectionMarker);
    selectionMarker = null;
  }
  selectionMarker = L.marker([lat, lng], {
    pane: "iaaSelection",
    icon: pinIcon(props.dataset_key, true),
    zIndexOffset: 1200,
    recordId: props.id,
    interactive: true,
  }).addTo(map);
  selectionMarker.bindPopup(pinCard(props), pinPopupOptions({ autoPan }));
  if (openPopup) selectionMarker.openPopup();
  rememberFitPoint(lat, lng, props.id);
  return selectionMarker;
}
/** Always reopen via a free selection pin — never cluster drill (that over-zooms). */
function openFocusPin(point, { autoPan = false } = {}) {
  if (!point || point.lat == null || point.lng == null) return false;
  const props = propsForFocusPoint(point);
  if (!props) return false;
  return !!placeSelectionPin(props, point.lat, point.lng, {
    openPopup: true,
    autoPan,
  });
}
/** After Fit India: Fit-state framing with the pin card open (never street-zoom into the pin). */
function revealFocusPoint(point) {
  if (!point || point.lat == null || point.lng == null) return;
  const token = ++fitPointGen;
  fitPointLock = true;
  fitPointCooldownUntil = Date.now() + 4000;
  clearFocusOverlay();
  map.stop();
  const props = propsForFocusPoint(point);
  let stateName =
    activeFitState() || String(props?.state || "").trim() || "";
  /* Keep state filter so Fit point can reuse the same outline as Fit state. */
  if (stateName) {
    if (!filters.state) filters.state = stateName;
    if (!state.explore.listState) state.explore.listState = stateName;
  }
  let settled = false;
  const frameStateOrPad = () => {
    if (stateName && zoomToState(stateName)) return true;
    /* No state shape: wide pad around the pin (~state scale), never pin-drill. */
    const pad = 1.35;
    map.fitBounds(
      [
        [point.lat - pad, point.lng - pad],
        [point.lat + pad, point.lng + pad],
      ],
      {
        animate: mapMotion(),
        duration: 0.65,
        maxZoom: 8,
        padding: [40, 40],
      },
    );
    return false;
  };
  const openCard = () => {
    if (token !== fitPointGen) return;
    const tryOpen = (attempt) => {
      if (token !== fitPointGen) return;
      if (mapPointMode() === "detail" && mapDrawMode !== "detail") drawMap();
      else if (
        mapPointMode() === "detail" &&
        focusPointIdKey(point.id) &&
        !pinMarkersById.has(focusPointIdKey(point.id))
      ) {
        drawMap();
      }
      if (openFocusPin(point, { autoPan: false })) {
        fitPointLock = false;
        fitPointCooldownUntil = Date.now() + 2500;
        return;
      }
      if (attempt < 12) setTimeout(() => tryOpen(attempt + 1), 60);
      else {
        fitPointLock = false;
        fitPointCooldownUntil = Date.now() + 2500;
      }
    };
    tryOpen(0);
  };
  const finish = () => {
    if (settled || token !== fitPointGen) return;
    settled = true;
    openCard();
  };
  frameStateOrPad();
  map.once("moveend", finish);
  setTimeout(finish, 950);
}
function zoomToState(name) {
  const shape = shapeFor(name);
  if (!shape) return false;
  showArea(shape, 7.2);
  return true;
}
/** Retry until state polygons are ready — first click can race the basemap load. */
function ensureZoomToState(name, attempts = 10) {
  const label = String(name || "").trim();
  if (!label || state.pin) return;
  if (cameraFlying && (cameraTarget === label || cameraTarget === filters.state))
    return;
  map.invalidateSize({ pan: false });
  const zoomBefore = map.getZoom();
  if (zoomToState(label)) {
    state.fitCycle = "at-state";
    syncFitButton();
    /* PiP may still be settling — one more fit if the camera barely moved. */
    if (map.getZoom() <= zoomBefore + 0.25 && attempts > 0) {
      setTimeout(() => {
        if (state.pin || filters.state !== label || cameraFlying) return;
        map.invalidateSize({ pan: false });
        zoomToState(label);
        state.fitCycle = "at-state";
        syncFitButton();
      }, 140);
    }
    return;
  }
  if (attempts <= 0) return;
  setTimeout(() => ensureZoomToState(label, attempts - 1), 120);
}
function zoomToDistrict(stateName, districtName) {
  const shape = districtShape(stateName, districtName);
  if (!shape) return false;
  showArea(shape, 9);
  return true;
}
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
  const message = error?.message || String(error);
  notice.textContent = message;
  if (/too many requests|backend request failed|failed to fetch|network/i.test(message))
    $("status").textContent = "Backend unavailable — retry Refresh data";
  else $("status").textContent = message;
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
          e(displayTitle(d.key, d.title)) +
          " (" +
          d.records +
          ")</option>",
      )
      .join("");
  $("dataset").value = prior;
  const placeStates = (s.facets.states || []).filter(
    (name) => name && !/^india$/i.test(String(name).trim()),
  );
  const placeDistricts = (s.facets.districts || []).filter(
    (name) => name && !/^\d+$/.test(String(name).trim()),
  );
  options("state", placeStates, "All areas", filters.state);
  options("district", placeDistricts, "All locations", filters.district);
  options("year", s.facets.years, "All periods", filters.year);
  options("crop", s.facets.crops, "All crops", filters.crop);
  options("season", s.facets.seasons, "All seasons", filters.season);
  options("unit", s.facets.units, "All units", filters.unit);
}
function formatClusterCount(count) {
  const n = Number(count) || 0;
  if (n < 1000) return String(n);
  if (n < 10000) return (n / 1000).toFixed(1).replace(/\.0$/, "") + "k";
  return Math.round(n / 1000) + "k";
}
function clusterSizeClass(count) {
  if (count < 5) return "tiny";
  if (count < 15) return "small";
  if (count < 50) return "medium";
  if (count < 120) return "large";
  return "xlarge";
}
function clusterSizePx(sizeClass, compact) {
  if (compact) {
    return { tiny: 20, small: 22, medium: 26, large: 28, xlarge: 30 }[sizeClass] || 22;
  }
  return { tiny: 20, small: 22, medium: 26, large: 28, xlarge: 32 }[sizeClass] || 22;
}
/**
 * Highcharts-style cluster marker: always-visible dataLabel count,
 * zone sizing, and a dark hover fill (states.hover.fillColor).
 */
function highchartsClusterHtml(count, color, noun, sizeClass, zone) {
  return (
    '<div class="iaa-mc iaa-hc-cluster iaa-mc-' +
    sizeClass +
    " iaa-hc-zone-" +
    zone +
    '" style="--pin:' +
    color +
    ';--hc-hover:#1e293b" title="' +
    e(String(count)) +
    " " +
    noun +
    '" aria-label="' +
    e(String(count)) +
    " " +
    noun +
    '"><span class="iaa-hc-label">' +
    formatClusterCount(count) +
    "</span></div>"
  );
}
function clusterZone(count) {
  /* Highcharts cluster.zones by point count */
  if (count < 10) return "small";
  if (count < 50) return "medium";
  return "large";
}
function clusterBadgeIcon(cluster) {
  const childMarkers = cluster.getAllChildMarkers();
  const count = cluster.getChildCount();
  const tally = Object.create(null);
  for (const child of childMarkers) {
    const key = child.options.datasetKey || "record";
    tally[key] = (tally[key] || 0) + 1;
  }
  const datasetKey =
    Object.entries(tally).sort((a, b) => b[1] - a[1])[0]?.[0] || "record";
  const color = pinColor(datasetKey);
  const sizeClass = clusterSizeClass(count);
  const size = clusterSizePx(sizeClass);
  const zone = clusterZone(count);
  const noun =
    state.summary?.datasets.find((d) => d.key === datasetKey)?.theme ===
    "Projects"
      ? "sites"
      : "records";
  return L.divIcon({
    className:
      "iaa-mc-wrap marker-cluster marker-cluster-" +
      sizeClass +
      " iaa-hc-wrap",
    html: highchartsClusterHtml(count, color, noun, sizeClass, zone),
    iconSize: L.point(size, size),
    iconAnchor: L.point(size / 2, size / 2),
  });
}
/** A place search lists every matching collection, so the map and counts follow that list. */
function searchShowsAllLayers() {
  return String(filters.q || "").trim().length >= 2;
}
function defaultCropLayerOnly() {
  const keys = (state.summary?.datasets || []).map((dataset) => dataset.key);
  if (!keys.includes("food-grains") || !state.hiddenLayers.size) return false;
  return keys.every((key) =>
    key === "food-grains"
      ? !state.hiddenLayers.has(key)
      : state.hiddenLayers.has(key),
  );
}
/** A drilled place with no records in the default crop layer still lists the records it does have. */
function placeShowsAllLayers() {
  if (!(filters.state || filters.district) || !defaultCropLayerOnly()) return false;
  const counts = state.summary?.counts || [];
  const visible = counts
    .filter((row) => !state.hiddenLayers.has(row.dataset_key))
    .reduce((sum, row) => sum + Number(row.records || 0), 0);
  if (visible > 0) return false;
  return counts.some((row) => Number(row.records || 0) > 0);
}
function browseShowsAllLayers() {
  return searchShowsAllLayers() || placeShowsAllLayers();
}
function approxMatchesSearch(row) {
  const q = String(filters.q || "").trim().toLowerCase();
  if (q.length < 2) return true;
  if (Number(state.summary?.total || 0) === 0) return false;
  const hay = [row.name, row.state, row.district, row.dataset_key]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();
  return hay.includes(q);
}
function datasetHidden(key) {
  if (state.view === "projects" || browseShowsAllLayers()) return false;
  return state.hiddenLayers.has(key);
}
function coordinateLayerKeys() {
  return (state.summary?.counts || [])
    .filter((row) => Number(row.mapped || 0) > 0)
    .map((row) => row.dataset_key);
}
function loadedMappedLayerKeys() {
  const keys = new Set();
  for (const feature of state.points || []) {
    const key = feature.properties?.dataset_key;
    if (key) keys.add(key);
  }
  return keys;
}
function rememberSitesLayers() {
  if (state.sitesLayerRestore) return;
  state.sitesLayerRestore = {
    hidden: [...state.hiddenLayers],
    active: [...state.explore.active],
    reading: state.explore.reading,
    task: state.explore.task,
    dataset: filters.dataset,
    crop: filters.crop,
    crops: [...(filters.crops || [])],
    coverageRollup: state.coverageRollup,
    coverageFilterKey: state.coverageFilterKey,
  };
}
/** Sites has nothing to pin while only crop or other unmapped layers are on. */
async function revealMappedLayersForSites() {
  if (state.view === "projects" || state.mapMode !== "sites") return false;
  if (visiblePointFeatures().length > 0) return false;
  const mapped = coordinateLayerKeys();
  if (!mapped.length) return false;
  rememberSitesLayers();
  const keys = (state.summary?.datasets || []).map((dataset) => dataset.key);
  state.hiddenLayers = new Set(keys.filter((key) => !mapped.includes(key)));
  state.explore.active = new Set(mapped.filter((key) => keys.includes(key)));
  state.explore.reading = state.explore.active.has("agrivoltaics")
    ? "agrivoltaics"
    : [...state.explore.active][0] || "";
  state.explore.task = "";
  const loaded = loadedMappedLayerKeys();
  const needsReload =
    mapped.some((key) => !loaded.has(key)) ||
    filters.dataset === "food-grains" ||
    Boolean(filters.crop) ||
    Boolean(filters.crops?.length);
  if (!needsReload) {
    state.approxReady = false;
    return false;
  }
  if (state.sitesRevealLoading) return false;
  filters.dataset = "";
  filters.crop = "";
  filters.crops = [];
  state.approxReady = false;
  state.offset = 0;
  state.sitesRevealLoading = true;
  try {
    await load();
  } finally {
    state.sitesRevealLoading = false;
  }
  return true;
}
async function restoreLayersAfterSites() {
  const saved = state.sitesLayerRestore;
  if (!saved) return false;
  state.sitesLayerRestore = null;
  state.hiddenLayers = new Set(saved.hidden);
  state.explore.active = new Set(saved.active);
  state.explore.reading = saved.reading;
  state.explore.task = saved.task;
  filters.dataset = saved.dataset;
  filters.crop = saved.crop;
  filters.crops = [...saved.crops];
  state.approxReady = false;
  state.offset = 0;
  await load();
  return true;
}
function visiblePointFeatures() {
  const list = [];
  for (const feature of state.points || []) {
    const props = feature.properties;
    if (datasetHidden(props.dataset_key)) continue;
    const lat = Number(feature.geometry.coordinates[1]);
    const lng = Number(feature.geometry.coordinates[0]);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue;
    list.push({ feature, props, lat, lng });
  }
  return list;
}
/** Datasets currently drawn on the map (null = every mapped layer). */
function visibleDatasetKeys() {
  const keys = (state.summary?.datasets || []).map((d) => d.key);
  if (!keys.length) return null;
  if (browseShowsAllLayers() || !state.hiddenLayers.size) return null;
  return new Set(keys.filter((key) => !state.hiddenLayers.has(key)));
}
function recordHasLocation(row) {
  return row != null && row.latitude != null && row.longitude != null;
}
function areaListedCount(total, mapped) {
  return Math.max(0, Number(total || 0) - Number(mapped || 0));
}
/** Keep chrome counts aligned with what the map actually draws. */
function visibleSummaryTotals() {
  const ignoreHidden = state.view === "projects" || browseShowsAllLayers();
  const counts = (state.summary?.counts || []).filter(
    (row) => ignoreHidden || !state.hiddenLayers.has(row.dataset_key),
  );
  if (!counts.length && !state.hiddenLayers.size) {
    const total = Number(state.summary?.total || 0);
    const mapped = Number(state.summary?.mapped || 0);
    return { total, mapped, byPlace: areaListedCount(total, mapped) };
  }
  const total = counts.reduce((sum, row) => sum + Number(row.records || 0), 0);
  const mapped = counts.reduce((sum, row) => sum + Number(row.mapped || 0), 0);
  return { total, mapped, byPlace: areaListedCount(total, mapped) };
}
function recordsErrorMessage(error) {
  const message = error?.message || String(error || "");
  if (/too many requests/i.test(message))
    return "Too many requests. Wait a minute, then try again.";
  return message || "The records did not load.";
}
function coverageFilterKey() {
  return JSON.stringify({
    dataset: filters.dataset,
    q: filters.q,
    year: filters.year,
    yearFrom: filters.yearFrom,
    yearTo: filters.yearTo,
    season: filters.season,
    crop: filters.crop,
    crops: filters.crops,
    unit: filters.unit,
    coverageDataset: coveragePeriodDataset(),
  });
}
function setMapCoordinates(text, titleText = text) {
  const coords = $("map-coordinates");
  if (!coords) return;
  coords.textContent = text;
  coords.title = titleText;
}
function syncMappedCountLabel() {
  const coords = $("map-coordinates");
  const status = $("status");
  const totals = visibleSummaryTotals();
  const visible = visiblePointFeatures().length;
  const filtered = state.view !== "projects" && state.hiddenLayers.size > 0;
  const mode = state.mapMode === "coverage" ? "coverage" : "sites";
  const mappedShown = filtered ? visible : totals.mapped;
  if (coords && !state.pin) {
    if (mode === "coverage" && state.coverageLoading) {
      setMapCoordinates("Loading place coverage…");
    } else if (
      mode === "sites" &&
      mappedShown === 0 &&
      totals.byPlace > 0 &&
      (filters.dataset === "food-grains" || filters.crops?.length || filters.crop)
    ) {
      setMapCoordinates(
        "State-level crop data (no pins) · switch to Coverage",
        "State-level crop estimates do not have site coordinates. Switch to Coverage or enable a site layer.",
      );
    } else {
      setMapCoordinates(
        mappedShown.toLocaleString("en-IN") +
          " with coordinates · " +
          totals.byPlace.toLocaleString("en-IN") +
          " by place",
      );
    }
  }
  if (status && state.summary) {
    const phrases = [
      totals.total.toLocaleString("en-IN") +
        (totals.total === 1 ? " matching record" : " matching records"),
      (filtered ? visible : totals.mapped).toLocaleString("en-IN") +
        " with coordinates",
      totals.byPlace.toLocaleString("en-IN") + " by place",
    ];
    status.replaceChildren();
    phrases.forEach((phrase, index) => {
      if (index) {
        const sep = document.createElement("span");
        sep.className = "status-sep";
        sep.textContent = " · ";
        status.append(sep);
      }
      const part = document.createElement("span");
      part.className = "status-phrase";
      part.textContent = phrase;
      status.append(part);
    });
  }
  syncMapModeButtons();
}
function syncMapModeButtons() {
  const sites = $("map-mode-sites");
  const coverage = $("map-mode-coverage");
  if (sites) sites.setAttribute("aria-pressed", state.mapMode === "sites" ? "true" : "false");
  if (coverage)
    coverage.setAttribute(
      "aria-pressed",
      state.mapMode === "coverage" ? "true" : "false",
    );
  syncExploreLead();
}
function syncExploreLead() {
  const lead = document.querySelector(".inspire-lead");
  if (!lead || !portalNext()) return;
  const place = [filters.district, filters.state].filter(Boolean).join(", ");
  if (place) {
    lead.textContent =
      state.mapMode === "sites"
        ? "Sites shows pins for " + place + " where coordinates were supplied."
        : filters.district
          ? "Coverage colours " + place + ". Pick a layer or a year."
          : "Coverage colours " + place + ". Pick a district, a layer, or a year.";
    return;
  }
  if (filters.q) {
    lead.textContent = "Showing records that match “" + filters.q + "”.";
    return;
  }
  lead.textContent =
    state.mapMode === "sites"
      ? "Sites shows pins where coordinates were supplied. Pick a state to see records without coordinates at the district or state centre."
      : "Coverage colours each place. Pick a state, then a layer or a year.";
}
function clearPlaceForSearch() {
  if (!portalNext()) return;
  filters.state = "";
  filters.district = "";
  state.explore.listState = "";
  state.explore.showAllState = false;
  if ($("state")) $("state").value = "";
  if ($("district")) $("district").value = "";
}
function revealPanelBlock(node) {
  const panel = $("panel");
  if (!panel || !node) return;
  const top = node.getBoundingClientRect().top - panel.getBoundingClientRect().top + panel.scrollTop;
  const gap = window.matchMedia("(max-width: 700px)").matches ? 14 : 8;
  panel.scrollTop = Math.max(0, top - gap);
}
function clearCoverageLayer() {
  if (coverageLayer) {
    if (map.hasLayer(coverageLayer)) map.removeLayer(coverageLayer);
    coverageLayer = null;
  }
  const host = $("map");
  if (host) delete host.dataset.coverageStates;
}
function clearSitesHover() {
  if (sitesHoverLayer) {
    if (map.hasLayer(sitesHoverLayer)) map.removeLayer(sitesHoverLayer);
    sitesHoverLayer = null;
  }
}
function sitesPlaceName(name) {
  const key = stateKey(name);
  const known = (state.summary?.facets?.states || []).find(
    (label) => stateKey(label) === key || stateKey(STATE_ALIAS[stateKey(label)] || "") === key,
  );
  return known || String(name || "");
}
function paintSitesHover() {
  clearSitesHover();
  if (state.mapMode !== "sites") return;
  const features = [];
  if (filters.state) {
    const sk = districtStateKey(filters.state);
    for (const [key, entry] of districtShapes) {
      if (!entry?.feature || (sk && !key.startsWith(sk + "|"))) continue;
      features.push({
        type: "Feature",
        properties: {
          name: entry.feature.properties?.district || key.slice(sk.length + 1),
          level: "district",
        },
        geometry: entry.feature.geometry,
      });
    }
  }
  if (!features.length) {
    for (const [key, shape] of stateShapes) {
      if (!shape?.feature) continue;
      features.push({
        type: "Feature",
        properties: {
          name: sitesPlaceName(shape.feature.properties?.name || key),
          level: "state",
        },
        geometry: shape.feature.geometry,
      });
    }
  }
  if (!features.length) return;
  sitesHoverLayer = L.geoJSON(
    { type: "FeatureCollection", features },
    {
      renderer: L.svg({ padding: 0.5 }),
      style: {
        color: "#0e3b38",
        weight: 1,
        opacity: 0,
        fill: true,
        fillColor: "#0e3b38",
        fillOpacity: 0,
      },
      onEachFeature(feature, layer) {
        const name = feature.properties?.name || "Place";
        layer.bindTooltip(String(name), {
          sticky: true,
          opacity: 0.95,
          className: "coverage-tip",
        });
        const restyle = () => sitesHoverLayer?.resetStyle(layer);
        const emphasize = () => {
          layer.setStyle({
            color: "#0e3b38",
            weight: 2.8,
            opacity: 1,
            fillOpacity: 0.12,
          });
          layer.bringToFront();
        };
        layer.on("mouseover", emphasize);
        layer.on("mouseout", restyle);
        layer.on("focus", emphasize);
        layer.on("blur", restyle);
        layer.on("click", (event) => {
          L.DomEvent.stop(event);
          if (feature.properties?.level === "district") {
            if (!filters.state) return;
            state.coverageDistrict = name;
            const known = (state.summary?.facets?.districts || []).includes(name);
            if (known) {
              filters.district = name;
              if ($("district")) $("district").value = name;
              state.explore.listState = filters.state;
              state.explore.showAllState = true;
              state.offset = 0;
              state.fit = true;
              load();
              return;
            }
            zoomToDistrict(filters.state, name);
            drawMap();
            return;
          }
          drillMapToState(name);
        });
      },
    },
  ).addTo(map);
}
let neighborLayer = null;
function clearNeighborStates() {
  if (neighborLayer) {
    if (map.hasLayer(neighborLayer)) map.removeLayer(neighborLayer);
    neighborLayer = null;
  }
}
/** While one state is open, keep the other states on the map and clickable. */
function paintNeighborStates() {
  clearNeighborStates();
  if (!filters.state || !stateShapes.size) return;
  const current = stateKey(filters.state);
  const features = [];
  for (const [key, shape] of stateShapes) {
    if (!shape?.feature || key === current) continue;
    features.push({
      type: "Feature",
      properties: {
        name: sitesPlaceName(shape.feature.properties?.name || key),
        level: "state",
      },
      geometry: shape.feature.geometry,
    });
  }
  if (!features.length) return;
  neighborLayer = L.geoJSON(
    { type: "FeatureCollection", features },
    {
      pane: "iaaBase",
      renderer: L.svg({ padding: 0.5, pane: "iaaBase" }),
      style: {
        color: "#3f5d52",
        weight: 1.15,
        opacity: 0.72,
        fillColor: "#cfe0d4",
        fillOpacity: basemapMode === "satellite" ? 0.16 : 0.28,
      },
      onEachFeature(feature, layer) {
        const name = feature.properties?.name || "State";
        layer.bindTooltip(`Explore ${e(name)}`, {
          sticky: true,
          opacity: 0.95,
          className: "coverage-tip",
        });
        const rest = () => neighborLayer?.resetStyle(layer);
        layer.on("mouseover", () => {
          layer.setStyle({
            color: "#0e3b38",
            weight: 2.2,
            opacity: 1,
            fillOpacity: basemapMode === "satellite" ? 0.28 : 0.46,
          });
          layer.bringToFront();
          coverageLayer?.bringToFront();
          sitesHoverLayer?.bringToFront();
        });
        layer.on("mouseout", rest);
        layer.on("click", (event) => {
          L.DomEvent.stop(event);
          drillMapToState(name);
        });
      },
    },
  ).addTo(map);
  neighborLayer.eachLayer((layer) => {
    const path = layer.getElement?.();
    const name = layer.feature?.properties?.name;
    if (path && name) {
      path.setAttribute("data-state", name);
      path.classList.add("state-neighbor");
    }
  });
  coverageLayer?.bringToFront();
  sitesHoverLayer?.bringToFront();
}
function clearApproxLayer() {
  if (approxLayer) {
    if (map.hasLayer(approxLayer)) map.removeLayer(approxLayer);
    approxLayer = null;
  }
}
function visibleRollupRow(row) {
  if (!row) return { total: 0, mapped: 0, area: 0, name: "", counts: [] };
  const counts = (row.counts || []).filter(
    (c) => !datasetHidden(c.dataset_key),
  );
  if (!row.counts?.length) {
    return {
      name: row.name,
      total: row.total || 0,
      mapped: row.mapped || 0,
      area: row.area || 0,
      counts: [],
    };
  }
  const total = counts.reduce((sum, c) => sum + Number(c.records || 0), 0);
  const mapped = counts.reduce((sum, c) => sum + Number(c.mapped || 0), 0);
  return {
    name: row.name,
    total,
    mapped,
    area: areaListedCount(total, mapped),
    counts,
  };
}
const CROP_COLORS = {
  Wheat: "#C97A0A",
  Rice: "#0E7C6B",
  Maize: "#CA9A04",
  Barley: "#7B5C3E",
  Jowar: "#8C4632",
  Bajra: "#3F6F4A",
  Ragi: "#7A2E4D",
  "Small Millets": "#567568",
  Tur: "#D4601E",
  Gram: "#B43463",
  Urad: "#3B4C5A",
  Moong: "#1F9D55",
  Lentil: "#C44536",
  "Other Pulses": "#7E5C82",
  Groundnut: "#B84A27",
  Castorseed: "#524491",
  Sesamum: "#9C6D3B",
  Nigerseed: "#7A8B1E",
  Soybean: "#4D7C0F",
  Sunflower: "#D98A00",
  "Rapeseed & Mustard": "#9B7E00",
  Linseed: "#3B7A9E",
  Safflower: "#C43E3E",
  Sugarcane: "#6D4596",
  Cotton: "#2563A8",
  Jute: "#1E6F78",
  Mesta: "#5C6BC0",
};
const CROP_GROUPS = [
  {
    id: "cereals",
    label: "Cereals & Millets",
    crops: ["Rice", "Wheat", "Maize", "Barley", "Jowar", "Bajra", "Ragi", "Small Millets"],
  },
  {
    id: "pulses",
    label: "Pulses",
    crops: ["Tur", "Gram", "Urad", "Moong", "Lentil", "Other Pulses"],
  },
  {
    id: "oilseeds",
    label: "Oilseeds",
    crops: [
      "Groundnut",
      "Soybean",
      "Rapeseed & Mustard",
      "Sunflower",
      "Sesamum",
      "Castorseed",
      "Linseed",
      "Safflower",
      "Nigerseed",
    ],
  },
  {
    id: "fibre",
    label: "Commercial & Fibre",
    crops: ["Sugarcane", "Cotton", "Jute", "Mesta"],
  },
];
const CROP_QUICK_PICKS = ["Wheat", "Rice", "Cotton", "Sugarcane", "Soybean", "Groundnut"];
/**
 * 24×24 monoline + soft-tint botanical crop icons matching the Kubai line-icon style (e.g. egg.js).
 * Visual forms researched from openfarmcc/open-crop-icons, Tabler/Lucide wheat/bean motifs,
 * and botanical inflorescence/pod morphology for Indian field crops.
 */
const CROP_ICON_SVG = {
  Rice:
    '<path d="M5 22C5 9 11 1 19 6M5 21Q3 16 2 14M6 17Q9 13 12 13"/><path d="M10 6Q14 8 11 12Q8 10 10 6ZM15 5Q19 7 16 11Q13 9 15 5ZM19 6Q23 7 21 12Q18 11 19 6ZM17 13Q21 15 18 19Q15 17 17 13ZM12 15Q16 16 14 20Q11 19 12 15Z" fill="currentColor" fill-opacity=".2"/>',
  Wheat:
    '<path d="M5 21 17 9"/><path d="M9 17Q3 16 4 10Q10 11 9 17ZM13 13Q7 12 8 6Q14 7 13 13ZM17 9Q11 8 12 2Q18 3 17 9ZM9 17Q10 23 16 22Q15 16 9 17ZM13 13Q14 19 20 18Q19 12 13 13ZM17 9Q18 15 22 13Q22 9 17 9Z" fill="currentColor" fill-opacity=".18"/><path d="M17 9Q15 3 22 2Q22 8 17 9Z"/>',
  Maize:
    '<path d="M8.6 12.6C8.6 7.4 10.2 4 12 4s3.4 3.4 3.4 8.6c0 3.1-1.2 5.2-3.4 5.2s-3.4-2.1-3.4-5.2z" fill="currentColor" fill-opacity="0.18"/><path d="M12 5.4v11.8M9.3 9.4h5.4M9 12.8h6"/><path d="M12 20.6c-3.8-1-6.2-4.1-6.5-8.4 2.7.9 4.8 3.1 6.5 6.4 1.7-3.3 3.8-5.5 6.5-6.4-.3 4.3-2.7 7.4-6.5 8.4z" fill="currentColor" fill-opacity="0.12"/>',
  Barley:
    '<path d="M6.5 21 15 10.2"/><path d="M15 10.2 19.6 2.8M13.2 11.4 17 3.1M11.3 13.4 14.3 4.1M15.4 12.2 21 5.6"/><path d="M10.4 16.4c-1.8-1.4-2.1-3.2-.8-4.5 1.8.8 2.3 2.7.8 4.5z" fill="currentColor" fill-opacity="0.18"/><path d="M12.6 13.8c-1.8-1.4-2.1-3.2-.8-4.5 1.8.8 2.3 2.7.8 4.5z" fill="currentColor" fill-opacity="0.18"/><path d="M11.2 17.2c1.6 1.2 3.3 1.2 4.3-.3-1.1-1.5-2.9-1.6-4.3.3z" fill="currentColor" fill-opacity="0.18"/><path d="M13.3 14.7c1.6 1.2 3.3 1.2 4.3-.3-1.1-1.5-2.9-1.6-4.3.3z" fill="currentColor" fill-opacity="0.18"/>',
  Jowar:
    '<path d="M12 21.2v-7.5M12 18.8c-3.4-.2-5.4-1.6-6.2-3.8"/><path d="M12 3.6c2.8 0 4.8 2.6 4.8 5.6 0 2.7-1.9 4.9-4.8 4.9s-4.8-2.2-4.8-4.9c0-3 2-5.6 4.8-5.6z" fill="currentColor" fill-opacity="0.18"/><circle cx="12" cy="7.2" r=".9" fill="currentColor"/><circle cx="9.8" cy="9.6" r=".9" fill="currentColor"/><circle cx="14.2" cy="9.6" r=".9" fill="currentColor"/><circle cx="12" cy="11.2" r=".9" fill="currentColor"/><circle cx="10.4" cy="6.8" r=".7" fill="currentColor"/><circle cx="13.6" cy="6.8" r=".7" fill="currentColor"/>',
  Bajra:
    '<path d="M12 21.5v-5.3M12 19.6c3.2-.2 5-1.4 5.8-3.4"/><rect x="9.3" y="3.2" width="5.4" height="13" rx="2.7" fill="currentColor" fill-opacity="0.18"/><path d="M9.6 6.8h4.8M9.5 10h5M9.6 13.2h4.8M7.6 6.2l1.2.4M15.2 6.6l1.2-.4M7.5 10h1.2M15.3 10h1.2M7.7 13.6l1.2-.4M15.1 13.2l1.2.4"/>',
  Ragi:
    '<path d="M12 21.2v-7.4"/><path d="M12 14.2c-4.2-.8-6.8-3.3-6.6-6.6 0-1.2.8-1.9 1.7-1.6" stroke-width="2.2"/><path d="M12 13.8c-2.6-1.4-3.7-4.3-3-7.6" stroke-width="2.2"/><path d="M12 13.6V4.4" stroke-width="2.2"/><path d="M12 13.8c2.6-1.4 3.7-4.3 3-7.6" stroke-width="2.2"/><path d="M12 14.2c4.2-.8 6.8-3.3 6.6-6.6 0-1.2-.8-1.9-1.7-1.6" stroke-width="2.2"/><circle cx="12" cy="14" r="2.2" fill="currentColor" fill-opacity="0.22"/>',
  "Small Millets":
    '<path d="M12 21c-.2-4.8-2-9.6-5.2-13.2M12 21c.2-4.2 1.8-8.3 4.8-11.4"/><path d="M6.8 7.8c-1.8-1.4-2.1-3.3-.6-4.2 1.7.4 2.5 2.2 1.8 4.1-.4.4-.8.4-1.2.1z" fill="currentColor" fill-opacity="0.18"/><path d="M16.8 9.6c1.8-1.2 2.2-3.1.8-4.1-1.7.3-2.6 2-2 3.9.4.5.8.5 1.2.2z" fill="currentColor" fill-opacity="0.18"/><circle cx="5.2" cy="10.4" r=".7" fill="currentColor"/><circle cx="18.6" cy="12" r=".7" fill="currentColor"/><circle cx="9.2" cy="11.2" r=".7" fill="currentColor"/>',
  Tur:
    '<path d="M5 5.2c2.2 0 4.2 1.1 5.2 2.8M6.6 5.8c-.4 2 .7 3.6 2.6 3.8"/><path d="M10.2 8c2.2.2 3 2.1 2.9 3.4 1.6.5 2.6 1.8 2.6 3.2 1.6.4 2.7 1.8 2.7 3.3 0 1.3-1 2.2-2.4 2.1-1.8-.1-3-1.4-3-3.1-1.6-.4-2.7-1.7-2.7-3.2-1.7-.4-2.7-1.8-2.6-3.3.1-1.4 1.1-2.5 2.5-2.4z" fill="currentColor" fill-opacity="0.18"/><circle cx="10.3" cy="10.7" r=".95" fill="currentColor"/><circle cx="13.1" cy="13.8" r=".95" fill="currentColor"/><circle cx="15.8" cy="17" r=".95" fill="currentColor"/>',
  Gram:
    '<path d="M5.5 6.5c2 0 3.6 1 4.4 2.7"/><path d="M9.8 9.2c3.5-1.2 7.2.4 7.7 3.8.5 3.1-2 5.9-5.5 6-3.1.1-5.4-2.1-5.3-5.1.1-2.1 1.3-4.1 3.1-4.7z" fill="currentColor" fill-opacity="0.18"/><path d="M15.4 11.4c1.3.4 2.2 1.3 3.2 1.1-.6 1.4-1.8 2.2-3.1 2.4"/><path d="M10.2 13.8c.5 1.8 2.2 2.8 4 2.3"/>',
  Urad:
    '<path d="M12 4.2v3.6M8.2 5.4c1.2-.2 2.6.6 3.8 2.2 1.2-1.6 2.6-2.4 3.8-2.2"/><path d="M11.6 8.2 6.8 17.6c-.8 1.5.2 3.1 1.9 3.1 1.1 0 2-.7 2.4-1.8l2.2-6.2" fill="currentColor" fill-opacity="0.18"/><path d="M12.4 8.2l4.8 9.4c.8 1.5-.2 3.1-1.9 3.1-1.1 0-2-.7-2.4-1.8l-1.5-4.3" fill="currentColor" fill-opacity="0.18"/><circle cx="10.2" cy="14" r=".95" fill="currentColor"/><circle cx="8.9" cy="17.5" r=".95" fill="currentColor"/><circle cx="14.2" cy="14" r=".95" fill="currentColor"/><circle cx="15.4" cy="17.5" r=".95" fill="currentColor"/>',
  Moong:
    '<path d="M9.6 4.4 12 6.2l2.4-1.8M12 3.2v2.4"/><rect x="9.6" y="6.2" width="4.8" height="14.6" rx="2.4" fill="currentColor" fill-opacity="0.18"/><circle cx="12" cy="9.4" r=".9" fill="currentColor"/><circle cx="12" cy="12.4" r=".9" fill="currentColor"/><circle cx="12" cy="15.4" r=".9" fill="currentColor"/><circle cx="12" cy="18.2" r=".9" fill="currentColor"/>',
  Lentil:
    '<circle cx="9.6" cy="9.8" r="5" fill="currentColor" fill-opacity="0.16"/><path d="M7.2 8.8a3.2 3.2 0 0 1 2.2-2.1"/><circle cx="14.5" cy="14.3" r="5.3" fill="currentColor" fill-opacity="0.22"/><path d="M12 13.3a3.4 3.4 0 0 1 2.4-2.2"/><path d="M14.5 19.6c-2.9 0-5.3-2.4-5.3-5.3"/>',
  "Other Pulses":
    '<path d="M4.2 12.2c1.8 5.2 6.2 7.8 11.4 6.5 3.1-.8 5-3.2 5.2-6.8-4.2 1.2-10.2 1.6-16.6.3z" fill="currentColor" fill-opacity="0.18"/><path d="M4.2 12.2 2.8 9.2"/><circle cx="8.6" cy="14" r="1.45" fill="currentColor" fill-opacity="0.28"/><circle cx="12.8" cy="14.3" r="1.45" fill="currentColor" fill-opacity="0.28"/><circle cx="16.9" cy="13.5" r="1.3" fill="currentColor" fill-opacity="0.28"/>',
  Groundnut:
    '<path d="M7 10C10 9 9 5 13 3A5.8 5.8 0 0 1 21 10C20 13 16 13 15 16C14 20 11 22 7 21A5.8 5.8 0 0 1 7 10Z" fill="currentColor" fill-opacity=".18"/><path d="m6 14 4 4m-4 0 4-4m3-7 4 4m-4 0 4-4"/>',
  Castorseed:
    '<circle cx="12" cy="12" r="5.6" fill="currentColor" fill-opacity="0.18"/><path d="M12 3.2v3.2M12 17.6v3.2M3.2 12h3.2M17.6 12h3.2M5.8 5.8l2.2 2.2M16 16l2.2 2.2M18.2 5.8 16 8M8 16l-2.2 2.2"/><path d="M12 8.2V12l3.1 1.9M12 12l-3.1 1.9"/>',
  Sesamum:
    '<path d="M9.4 4.4c0-.6 1.2-1 2.6-1s2.6.4 2.6 1v6.2c0 1.4-1.1 2.4-2.6 2.4s-2.6-1-2.6-2.4V4.4z" fill="currentColor" fill-opacity="0.18"/><path d="M12 3.6v9.2"/><path d="M8.4 15.4c-1.4 1.6-2 3.1-1.3 4.2.8 1.2 2.5 1 3.1-.3.6-1.3.1-2.9-1.8-3.9z" fill="currentColor" fill-opacity="0.18"/><path d="M15.6 15.4c1.4 1.6 2 3.1 1.3 4.2-.8 1.2-2.5 1-3.1-.3-.6-1.3-.1-2.9 1.8-3.9z" fill="currentColor" fill-opacity="0.18"/>',
  Nigerseed:
    '<path d="M12 21.2v-7.4M12 18.6l-3.2-1.8M12 18.6l3.2-1.8"/><circle cx="12" cy="9.4" r="2.3" fill="currentColor" fill-opacity="0.3"/><path d="M12 3.4v3.4M12 12v3.4M6 9.4h3.4M14.6 9.4H18M7.8 5.2l2.3 2.3M13.9 11.3l2.3 2.3M16.2 5.2l-2.3 2.3M10.1 11.3l-2.3 2.3"/>',
  Soybean:
    '<path d="M3 21 5 18C3 15 4 12 7 11C7 8 9 6 12 6Q15 2 22 2Q22 9 18 12C18 15 16 17 13 17C11 21 7 21 5 18Z" fill="currentColor" fill-opacity=".14"/><circle cx="8" cy="15.5" r="1.6"/><circle cx="12.5" cy="11.5" r="1.6"/><circle cx="17" cy="7" r="1.5"/>',
  Sunflower:
    '<path d="M12 3.2c1.1 0 1.8 1.4 1.8 3.1 1.4-1.1 2.9-1.2 3.7-.4.8.8.7 2.3-.4 3.7 1.7 0 3.1.7 3.1 1.8s-1.4 1.8-3.1 1.8c1.1 1.4 1.2 2.9.4 3.7-.8.8-2.3.7-3.7-.4 0 1.7-.7 3.1-1.8 3.1s-1.8-1.4-1.8-3.1c-1.4 1.1-2.9 1.2-3.7.4-.8-.8-.7-2.3.4-3.7-1.7 0-3.1-.7-3.1-1.8s1.4-1.8 3.1-1.8c-1.1-1.4-1.2-2.9-.4-3.7.8-.8 2.3-.7 3.7.4 0-1.7.7-3.1 1.8-3.1z" fill="currentColor" fill-opacity="0.14"/><circle cx="12" cy="11.4" r="3.9" fill="currentColor" fill-opacity="0.26"/><path d="M10.4 10.6h.1M13.6 10.6h.1M12 12.6h.1" stroke-width="2.1"/>',
  "Rapeseed & Mustard":
    '<path d="M12 13.6v7.6M12 17.6l3-2"/><circle cx="12" cy="6.2" r="2.2" fill="currentColor" fill-opacity="0.18"/><circle cx="12" cy="12.6" r="2.2" fill="currentColor" fill-opacity="0.18"/><circle cx="8.8" cy="9.4" r="2.2" fill="currentColor" fill-opacity="0.18"/><circle cx="15.2" cy="9.4" r="2.2" fill="currentColor" fill-opacity="0.18"/><circle cx="12" cy="9.4" r="1.2" fill="currentColor"/>',
  Linseed:
    '<path d="M12 13.8v7.4M12 17.8l-3.4-1.6M12 19l3.2-1.8"/><path d="M12 4.2c1.6 0 2.6 1.7 1.8 3.5 1.8-.4 3.4.8 3 2.5-.3 1.5-1.9 2.3-3.4 1.6.4 1.6-.5 3.1-1.4 3.1s-1.8-1.5-1.4-3.1c-1.5.7-3.1-.1-3.4-1.6-.4-1.7 1.2-2.9 3-2.5-.8-1.8.2-3.5 1.8-3.5z" fill="currentColor" fill-opacity="0.18"/><circle cx="12" cy="9.2" r="1.3" fill="currentColor"/>',
  Safflower:
    '<path d="M12 17.2v4"/><path d="M7.6 11.8c.2 3.2 2.1 5.4 4.4 5.4s4.2-2.2 4.4-5.4H7.6z" fill="currentColor" fill-opacity="0.18"/><path d="M5.6 12.6l2-.2M16.4 12.4l2 .2M8.2 11.6 6.8 6.4M10.4 11.6l-.8-6.4M12 11.6V4M13.6 11.6l.8-6.4M15.8 11.6l1.4-5.2"/>',
  Sugarcane:
    '<path d="M6 21 8 6L12 7 10 22ZM14 20 14 9H18V20Z" fill="currentColor" fill-opacity=".18"/><path d="m7.5 11 4 .6m-4.6 4.7 4 .6M14 14H18M16 9Q14 3 8 2M16 9Q17 3 22 3Q21 7 16 9ZM8 7Q6 4 2 5Q4 8 8 7"/>',
  Cotton:
    '<path d="M12 22V16M4 13Q6 19 12 18Q18 19 20 13L15 14L12 11L9 14Z" fill="currentColor" fill-opacity=".22"/><path d="M5 13C.5 10 3 4 7.5 6C8.5 1 15.5 1 16.5 6C21 4 23.5 10 19 13M7.5 6Q10 7 9 10M16.5 6Q14 7 15 10"/>',
  Jute:
    '<path d="M8.4 4.2c1.2 4.6 1.8 10.6 0 16.8M12 3.2v18M15.6 4.2c-1.2 4.6-1.8 10.6 0 16.8"/><path d="M7.6 12.4h8.8M8.4 10.8l7.2 3.2" stroke-width="2"/><path d="M10.2 6.4 12 3.8l1.8 2.6"/>',
  Mesta:
    '<path d="M12 6.6a2.6 2.6 0 0 1 2.5 2.1 2.6 2.6 0 0 1 2.6 3.5 2.6 2.6 0 0 1-1.6 3.9 2.6 2.6 0 0 1-3.5 1.8 2.6 2.6 0 0 1-3.5-1.8 2.6 2.6 0 0 1-1.6-3.9 2.6 2.6 0 0 1 2.6-3.5A2.6 2.6 0 0 1 12 6.6z" fill="currentColor" fill-opacity="0.18"/><path d="M12 12.2 17.4 6.8"/><circle cx="17.8" cy="6.2" r="1.1" fill="currentColor"/><circle cx="15.2" cy="5.8" r=".8" fill="currentColor"/><circle cx="18.2" cy="8.8" r=".8" fill="currentColor"/>',
};
function cropColor(name) {
  if (Object.hasOwn(CROP_COLORS, name)) return CROP_COLORS[name];
  const palette = ["#0E7C6B", "#C97A0A", "#2563A8", "#6D4596", "#B43463", "#1E6F78", "#B84A27"];
  let h = 0;
  const s = String(name || "");
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
  return palette[h % palette.length];
}
function cropIconSvg(name, size = 16) {
  const drawing = Object.hasOwn(CROP_ICON_SVG, name) ? CROP_ICON_SVG[name] : CROP_ICON_SVG.Wheat;
  return (
    '<svg class="crop-svg" width="' +
    size +
    '" height="' +
    size +
    '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
    drawing +
    "</svg>"
  );
}
function cropIconBadge(name, size = 18) {
  const family = CROP_GROUPS.find((g) => g.crops.includes(name))?.id;
  const motion = name === "Cotton" || name === "Sunflower" ? "bloom" :
    family === "pulses" || name === "Soybean" || name === "Groundnut" ? "pod" : "sway";
  return (
    `<span class="crop-badge" data-motion="${motion}" style="--crop:` +
    cropColor(name) +
    '" aria-hidden="true">' +
    cropIconSvg(name, size) +
    "</span>"
  );
}
function hexToRgb(hex) {
  const m = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(String(hex || ""));
  if (!m) return [30, 110, 92];
  return [parseInt(m[1], 16), parseInt(m[2], 16), parseInt(m[3], 16)];
}
function selectedCrops() {
  return filters.crops?.length ? filters.crops : filters.crop ? [filters.crop] : [];
}

function cropMapModel(lookup) {
  const names = state.hiddenLayers.has("food-grains") ? [] : selectedCrops();
  const units = new Map();
  let sample = false;
  for (const row of lookup.values()) {
    if (row.crop_sample) sample = true;
    for (const [crop, unit] of Object.entries(row.crop_units || {})) {
      if (names.includes(crop)) units.set(crop, unit);
    }
  }
  // Never rank bales against tonnes. Switch between the individual maps instead.
  const mixed = new Set(units.values()).size > 1;
  const crop = mixed && names.includes(state.cropMetric) ? state.cropMetric :
    mixed ? names.find((name) => units.has(name)) : names.length === 1 ? names[0] : null;
  const unit = (crop ? units.get(crop) : units.values().next().value) || "";
  return { names, crop, unit, mixed, sample, bins: [], features: [] };
}

function formatOutput(value) {
  return value.toLocaleString("en-IN", { maximumFractionDigits: 2 });
}

// Split the observed values into up to five groups. Keep ties together and
// label the actual extents so small samples never produce empty colour bands.
function outputBins(features, crop) {
  const values = features.map((f) => f.properties.output).filter(Number.isFinite)
    .sort((a, b) => a - b);
  const bins = [];
  for (let start = 0; start < values.length;) {
    let end = start + Math.ceil((values.length - start) / (5 - bins.length));
    while (end < values.length && values[end] === values[end - 1]) end++;
    bins.push({ min: values[start], max: values[end - 1] });
    start = end;
  }
  const rgb = hexToRgb(cropColor(crop));
  bins.forEach((bin, i) => {
    const t = bins.length === 1 ? 1 : 0.22 + (0.78 * i) / (bins.length - 1);
    bin.color = `rgb(${rgb.map((c) => Math.round(249 + (c - 249) * t)).join(",")})`;
    bin.label = bin.min === bin.max ? formatOutput(bin.min) :
      `${formatOutput(bin.min)}–${formatOutput(bin.max)}`;
  });
  return bins;
}

function groupCropFeatures(model, features) {
  model.features = features;
  if (!model.names.length) return;
  if (model.crop) model.bins = outputBins(features, model.crop);
  for (const { properties: p } of features) {
    const bin = model.crop ? model.bins.findIndex((b) => p.output <= b.max) : -1;
    p.group = !Number.isFinite(p.output) ? "none" : model.crop ? `bin-${bin}` : p.top_crop;
    p.shade = p.group === "none" ? "#e3e8e5" :
      model.crop ? model.bins[bin].color : cropColor(p.top_crop);
  }
}

function restyleCoverageHighlight() {
  if (!coverageLayer) return;
  const group = state.cropHighlight;
  coverageLayer.eachLayer((layer) => {
    coverageLayer.resetStyle(layer);
    if (!group) return;
    const match = layer.feature.properties.group === group;
    layer.setStyle(match ? {
      color: "#0e3b38", weight: 2.2, opacity: 1,
      fillOpacity: basemapMode === "satellite" ? 0.6 : 0.95,
    } : { weight: 0.6, opacity: 0.3, fillOpacity: 0.1 });
    if (match) layer.bringToFront();
  });
}

function updateLegendHighlight(group, lock = false) {
  if (lock) state.cropHighlightLocked = group;
  if (state.cropHighlight !== group) {
    state.cropHighlight = group;
    restyleCoverageHighlight();
  }
  const legend = $("crop-legend");
  const info = $("crop-detail");
  if (!info) return;
  info.textContent = info.dataset.hint;
  for (const button of legend.querySelectorAll("[data-highlight]")) {
    button.setAttribute("aria-pressed", String(button.dataset.highlight === state.cropHighlightLocked));
    if (button.dataset.highlight === group) info.textContent = button.title;
  }
}

function cropScale(model) {
  const { names, features, bins, crop, unit, mixed, sample } = model;
  const groups = new Map();
  for (const { properties: p } of features) {
    if (!groups.has(p.group)) groups.set(p.group, []);
    groups.get(p.group).push(p.name);
  }
  const count = features.length - (groups.get("none")?.length || 0);
  const items = crop ? bins.map((b, i) => [`bin-${i}`, b.label, b.color]) :
    names.map((name) => [name, name, cropColor(name)]);
  if (groups.has("none")) items.push(["none", "No data", "#e3e8e5"]);
  const { yearFrom, yearTo } = filters;
  const period = filters.year || (yearFrom && yearTo ? `${yearFrom}–${yearTo}` :
    yearFrom ? `From ${yearFrom}` : yearTo ? `Through ${yearTo}` : "All years");
  const description = [
    crop ? `${crop} output` : "Leading crop",
    unit, `${count} ${count === 1 ? "state" : "states"}`,
    period, sample ? "Sample data" : "",
  ].filter(Boolean).join(" · ");
  const hint = count ? "Select a colour to highlight states" : "No output matches these filters";
  const picker = mixed ? `<div class="crop-units" role="group" aria-label="Different units: map one crop"><span>Different units<span> · map one crop</span></span>
    ${names.map((name) => `<button type="button" data-metric="${e(name)}" aria-pressed="${name === crop}">${e(name)}</button>`).join("")}
    </div>` : "";
  const controls = items.map(([id, label, color]) => {
    const places = (groups.get(id) || []).sort();
    const title = `${label}${crop && id !== "none" ? " " + unit : ""}: ${places.join(", ") || "No leading states"}`;
    return `<button type="button" class="crop-band" data-highlight="${e(id)}" style="--shade:${color}"
      aria-label="${e(label)}, ${places.length} ${places.length === 1 ? "state" : "states"}"
      title="${e(title)}" aria-pressed="${id === state.cropHighlightLocked}" ${places.length ? "" : "disabled"}>
      <span>${e(label).replace("–", "–<wbr>")}</span><b>${places.length}</b></button>`;
  }).join("");
  return `${picker}<div class="crop-caption"><strong>${e(description)}</strong>
    <span id="crop-detail" role="status" data-hint="${hint}">${hint}</span></div>
    <div class="crop-scale" role="group" aria-label="${e(description)}">${controls}</div>`;
}

function paintCropLegend() {
  const el = $("crop-legend");
  const model = state.cropMap;
  const all = state.summary?.facets?.crops || [];
  const show = model && state.view === "home" && state.mapMode === "coverage" &&
    !state.hiddenLayers.has("food-grains") &&
    (model.names.length || (state.explore.task === "crops" && all.length));
  el.hidden = !show;
  if (!show) {
    updateLegendHighlight(null, true);
    return;
  }
  const active = model.names;
  const picks = [...new Set([...CROP_QUICK_PICKS.filter((name) => all.includes(name)), ...active])];
  const html = `<div class="crop-shortcuts">
    <strong>Quick picks</strong>
    <div class="crop-picks" role="group" aria-label="Quick crop picks">
      ${picks.map((name) => `<button type="button" class="quick-crop" style="--crop:${cropColor(name)}"
        data-crop-toggle="${encodeURIComponent(name)}" aria-pressed="${active.includes(name)}">
        ${cropIconBadge(name, 20)}<span>${e(name)}</span></button>`).join("")}
    </div>
    <button type="button" data-crop-open aria-controls="explore-crop-panel">${kubai("list", 16)}All crops</button>
    ${active.length ? '<button type="button" data-crop-clear>Clear</button>' : ""}
    </div>${active.length ? cropScale(model) : ""}`;
  el.dataset.mode = !active.length ? "empty" : model.mixed ? "mixed" : model.crop ? "single" : "multi";
  if (el._rendered === html) return;
  el._rendered = html;
  const focus = el.contains(document.activeElement) ? document.activeElement?.dataset : null;
  const offsets = [".crop-picks", ".crop-units", ".crop-scale"].map((selector) =>
    [selector, el.querySelector(selector)?.scrollLeft || 0]);
  el.innerHTML = html;
  for (const [selector, left] of offsets) {
    const strip = el.querySelector(selector);
    if (strip) strip.scrollLeft = left;
  }
  if (focus) {
    const button = [...el.querySelectorAll("button")].find((b) =>
      Object.keys(focus).some((key) => key !== "tapBound" && b.dataset[key] === focus[key]));
    (button || el.querySelector("[data-crop-open]")).focus({ preventScroll: true });
  }
  updateLegendHighlight(state.cropHighlightLocked);
}

function coverageFillColor(value, max) {
  if (!value || !max) return "#dce8df";
  const t = Math.min(1, Math.sqrt(value / max));
  const stops = [
    [220, 232, 223],
    [168, 206, 186],
    [95, 168, 138],
    [30, 110, 92],
    [14, 72, 62],
  ];
  const idx = Math.min(stops.length - 2, Math.floor(t * (stops.length - 1)));
  const local = t * (stops.length - 1) - idx;
  const a = stops[idx];
  const b = stops[idx + 1];
  const rgb = a.map((c, i) => Math.round(c + (b[i] - c) * local));
  return "rgb(" + rgb.join(",") + ")";
}
function rollupFromPlaces(places) {
  return new Map(
    (places || []).map((row) => [
      stateKey(row.name),
      {
        name: row.name,
        total: Number(row.total || 0),
        mapped: Number(row.mapped || 0),
        crop_units: row.crop_units,
        crop_production: row.crop_production,
        crop_sample: row.crop_sample,
        top_crop: row.top_crop || null,
        area: areaListedCount(row.total, row.mapped),
        counts: row.counts || [],
      },
    ]),
  );
}
/** Load per-state totals so Coverage can colour places without inventing pins. */
async function ensureCoverageRollup() {
  const key = coverageFilterKey();
  if (state.coverageRollup?.size && state.coverageFilterKey === key)
    return state.coverageRollup;
  if (state.coverageInflight && state.coverageInflight.key === key)
    return state.coverageInflight.promise;
  const token = ++state.coverageToken;
  state.coverageLoading = true;
  syncMappedCountLabel();
  const promise = (async () => {
    try {
      let places = null;
      const datedOnly = coveragePeriodDataset();
      if (
        !datedOnly && !filters.state && !filters.district &&
        Array.isArray(state.summary?.places) &&
        state.coverageSummaryKey === key
      ) {
        places = state.summary.places;
      } else {
        const sum = await api(
          "summary",
          filterParams({
            state: undefined,
            district: undefined,
            ...(datedOnly ? { dataset: datedOnly } : {}),
          }),
        );
        places = sum.places || [];
      }
      if (token !== state.coverageToken && key !== coverageFilterKey())
        return state.coverageRollup;
      state.coverageRollup = rollupFromPlaces(places);
      state.coverageFilterKey = key;
      return state.coverageRollup;
    } finally {
      if (state.coverageInflight?.token === token) {
        state.coverageInflight = null;
      }
      if (token === state.coverageToken || !state.coverageInflight) {
        state.coverageLoading = false;
      }
      syncMappedCountLabel();
    }
  })();
  state.coverageInflight = { key, token, promise };
  return promise;
}
function cleanDistrictLabel(raw) {
  const cleaned = String(raw || "")
    .replace(/\(cid:\d+\)/gi, "")
    .replace(/\s+/g, " ")
    .trim();
  if (!cleaned) return "";
  const aliases = { ahemdabad: "Ahmedabad", ahmadabad: "Ahmedabad" };
  return aliases[cleaned.toLowerCase()] || cleaned;
}
async function ensureDistrictRollup(stateName) {
  const label = String(stateName || "").trim();
  if (!label) {
    state.districtRollup = null;
    state.districtRollupState = "";
    return null;
  }
  const cacheKey = label + "|" + coverageFilterKey();
  if (state.districtRollupCache?.has(cacheKey)) {
    state.districtRollup = state.districtRollupCache.get(cacheKey);
    state.districtRollupState = label;
    return state.districtRollup;
  }
  if (state.districtRollup && state.districtRollupState === label)
    return state.districtRollup;
  if (!districtShapes.size) return null;
  const datedOnly = coveragePeriodDataset();
  const rollupParams = filterParams({
    state: label,
    dataset: datedOnly || undefined,
    district: undefined,
    q: undefined,
  });
  let districtRows = null;
  if (
    !datedOnly &&
    !filters.q &&
    !filters.district &&
    Array.isArray(state.summary?.districts) &&
    state.summaryDistrictKey === coverageFilterKey() &&
    filters.state === label
  ) {
    districtRows = state.summary.districts;
  } else {
    const summary = await api("summary", rollupParams);
    if (Array.isArray(summary.districts)) districtRows = summary.districts;
  }
  const byDist = new Map();
  const addDistrict = (rawDistrict, datasetKey, records, mapped) => {
    const cleanedDist = cleanDistrictLabel(rawDistrict);
    const shape = districtShape(label, cleanedDist);
    const geoName = shape?.feature?.properties?.district;
    const name = cleanDistrictLabel(geoName || cleanedDist) || "State-level";
    const key = placeKey(name) || "state-level";
    if (!byDist.has(key)) {
      byDist.set(key, {
        name,
        state: label,
        total: 0,
        mapped: 0,
        area: 0,
        counts: Object.create(null),
      });
    }
    const entry = byDist.get(key);
    entry.total += records;
    entry.mapped += mapped;
    const dk = datasetKey || "record";
    if (!entry.counts[dk]) entry.counts[dk] = { dataset_key: dk, records: 0, mapped: 0 };
    entry.counts[dk].records += records;
    entry.counts[dk].mapped += mapped;
  };
  if (districtRows) {
    for (const row of districtRows) {
      for (const count of row.counts || []) {
        addDistrict(
          row.name,
          count.dataset_key,
          Number(count.records || 0),
          Number(count.mapped || 0),
        );
      }
      if (!(row.counts || []).length) {
        addDistrict(row.name, "record", Number(row.total || 0), Number(row.mapped || 0));
      }
    }
  } else {
    const items = await fetchRecordPages(rollupParams, 2000);
    for (const row of items) {
      addDistrict(row.district, row.dataset_key, 1, recordHasLocation(row) ? 1 : 0);
    }
  }
  for (const entry of byDist.values()) {
    entry.area = areaListedCount(entry.total, entry.mapped);
    entry.counts = Object.values(entry.counts);
  }
  state.districtRollup = byDist;
  state.districtRollupState = label;
  if (!state.districtRollupCache) state.districtRollupCache = new Map();
  state.districtRollupCache.set(cacheKey, byDist);
  return state.districtRollup;
}
function districtCentroid(entry) {
  if (!entry?.bounds?.isValid?.()) return null;
  const c = entry.bounds.getCenter();
  return { lat: c.lat, lng: c.lng };
}
async function fetchRecordPages(params, maxItems = 500) {
  const items = [];
  let offset = 0;
  while (items.length < maxItems) {
    const page = await api("records", {
      ...params,
      limit: 100,
      offset,
    });
    const batch = page.items || [];
    items.push(...batch);
    if (!batch.length || items.length >= Number(page.total || 0)) break;
    offset += batch.length;
    if (offset > 8000) break;
  }
  return items.slice(0, maxItems);
}
async function ensureApproxPoints() {
  if (state.approxReady) return state.approxPoints;
  /* District index comes from the basemap — wait until it is ready. */
  if (!districtShapes.size) return state.approxPoints;
  if (!state.unlocatedRows) {
    const payload = await api("unlocated", {});
    state.unlocatedRows = payload.items || [];
  }
  const groups = new Map();
  for (const row of state.unlocatedRows) {
    if (!APPROX_DATASETS.has(row.dataset_key)) continue;
    const stateName = String(row.state || "").trim();
    if (!stateName || /^india$/i.test(stateName)) continue;
    const districtName = cleanDistrictLabel(row.district);
    const shape = districtName ? districtShape(stateName, districtName) : null;
    let center = districtCentroid(shape);
    let approxLevel = "district";
    if (!center) {
      const stateShape = shapeFor(stateName);
      const fallback = stateShape?.bounds?.getCenter?.();
      if (!fallback) continue;
      center = { lat: fallback.lat, lng: fallback.lng };
      approxLevel = "state";
    }
    const groupKey =
      row.dataset_key +
      "|" +
      stateKey(stateName) +
      "|" +
      (districtName ? placeKey(districtName) : "") +
      "|" +
      approxLevel;
    const rowCount = Number(row.count) || 1;
    const group = groups.get(groupKey);
    if (group) {
      group.count += rowCount;
      continue;
    }
    groups.set(groupKey, {
      ...row,
      latitude: center.lat,
      longitude: center.lng,
      approx: true,
      approxLevel,
      count: rowCount,
    });
  }
  const points = [...groups.values()].map((row) => {
    if (row.count < 2) return row;
    const place = row.district || row.state || "this place";
    return {
      ...row,
      name:
        row.count.toLocaleString("en-IN") +
        " records · " +
        place,
    };
  });
  state.approxPoints = points;
  state.approxReady = true;
  const host = $("map");
  if (host) host.dataset.approx = String(points.length);
  return points;
}
function paintApproxPins() {
  clearApproxLayer();
  /* Sites always; Coverage when drilled to a state or past country zoom.
     Do not gate only on zoom — state fit can finish after drawMap, and
     zoomend may keep mapDrawMode so approx never repaints. */
  /* Records without coordinates sit on a district or state centre.
     National food-grain totals stay listed and are not pinned. */
  const placeSelected = Boolean(filters.state || filters.district);
  const show = placeSelected || !mapShouldShowStates();
  const host = $("map");
  if (!show || state.view === "projects" || !state.approxPoints?.length) {
    if (host) host.dataset.approxDrawn = "0";
    return;
  }
  approxLayer = L.layerGroup().addTo(map);
  let drawn = 0;
  const stacks = new Map();
  for (const row of state.approxPoints) {
    if (datasetHidden(row.dataset_key)) continue;
    if (filters.dataset && row.dataset_key !== filters.dataset) continue;
    if (filters.state && row.state && stateKey(filters.state) !== stateKey(row.state))
      continue;
    if (filters.district && row.district && placeKey(row.district) !== placeKey(filters.district))
      continue;
    if (!approxMatchesSearch(row)) continue;
    const stackKey =
      Number(row.latitude).toFixed(4) + "," + Number(row.longitude).toFixed(4);
    const stackIndex = stacks.get(stackKey) || 0;
    stacks.set(stackKey, stackIndex + 1);
    const angle = stackIndex * 2.4;
    const spread = stackIndex ? Math.min(0.12, 0.018 * Math.sqrt(stackIndex)) : 0;
    const lat = Number(row.latitude) + Math.sin(angle) * spread;
    const lng = Number(row.longitude) + Math.cos(angle) * spread;
    const color = pinColor(row.dataset_key);
    const illustrated = portalNext();
    const approxSize = illustrated ? 26 : 16;
    const activeCropList = selectedCrops();
    const activeCrops = activeCropList.join(", ");
    const leadCrop =
      row.dataset_key === "food-grains" && activeCropList.length
        ? state.cropMap?.crop || state.coverageRollup?.get(stateKey(row.state || ""))?.top_crop || ""
        : "";
    const pinColorFinal = leadCrop ? cropColor(leadCrop) : color;
    const pinRow =
      row.dataset_key === "food-grains" && activeCrops
        ? {
            ...row,
            name: (leadCrop || activeCrops) + (row.state ? " · " + row.state : ""),
          }
        : row;
    const marker = L.marker([lat, lng], {
      icon: L.divIcon({
        className: "approx-place-pin",
        html: illustrated
          ? '<span class="approx-dot is-illustrated" style="--pin:' +
            pinColorFinal +
            '" title="Approximate district centre">' +
            (leadCrop ? cropIconSvg(leadCrop, 13) : pinMark(pinRow.dataset_key, 13)) +
            "</span>"
          : '<span class="approx-dot" style="--pin:' +
            pinColorFinal +
            '" title="Approximate district centre"></span>',
        iconSize: [approxSize, approxSize],
        iconAnchor: [approxSize / 2, approxSize / 2],
      }),
      zIndexOffset: 200,
      datasetKey: pinRow.dataset_key,
      recordId: pinRow.id,
      title:
        (pinRow.name || "Record") +
        (pinRow.approxLevel === "state"
          ? " · approx. state centre"
          : " · approx. district centre"),
    });
    marker.bindPopup(pinCard(pinRow), pinPopupOptions());
    marker.on("click", () => {
      rememberFitPoint(lat, lng, row.id);
    });
    marker.addTo(approxLayer);
    drawn += 1;
  }
  if (host) host.dataset.approxDrawn = String(drawn);
}
function drillMapToState(name) {
  const label = String(name || "").trim();
  if (!label) return;
  map.eachLayer((layer) => {
    if (typeof layer.closeTooltip === "function") layer.closeTooltip();
  });
  filters.state = label;
  filters.district = "";
  if ($("state")) $("state").value = label;
  if ($("district")) $("district").value = "";
  if ($("context-label")) $("context-label").textContent = label;
  state.explore.listState = label;
  state.explore.showAllState = true;
  resetFitCycle();
  state.offset = 0;
  state.fit = true;
  if (portalNext()) {
    map.invalidateSize({ pan: false });
    ensureZoomToState(label);
    if ($("panel")) $("panel").scrollTop = 0;
  }
  load().then(() => {
    map.invalidateSize({ pan: false });
    ensureZoomToState(label);
    afterCamera(() => {
      if (state.pin || filters.state !== label) return;
      map.invalidateSize({ pan: false });
      ensureZoomToState(label, 2);
    });
    if (portalNext()) revealPanelBlock($("explore-dynamic"));
  });
}
function paintCoverageChoropleth(rollup, { districtMode = false } = {}) {
  clearCoverageLayer();
  const lookup = rollup instanceof Map ? rollup : new Map();
  const model = cropMapModel(lookup);
  state.cropMap = model;
  let maxArea = 0;
  const features = [];
  if (districtMode) {
    const sk = districtStateKey(filters.state || state.districtRollupState || "");
    for (const [key, entry] of districtShapes) {
      if (!entry?.feature || (sk && !key.startsWith(sk + "|"))) continue;
      const dk = key.slice(sk.length + 1);
      const raw =
        lookup.get(dk) ||
        lookup.get(placeKey(dk)) ||
        lookup.get(placeKey(cleanDistrictLabel(entry.feature.properties?.district || dk)));
      const row = visibleRollupRow(raw);
      maxArea = Math.max(maxArea, row.area || 0);
      features.push({
        type: "Feature",
        properties: {
          name: cleanDistrictLabel(row.name || entry.feature.properties?.district || dk),
          area: row.area,
          total: row.total,
          mapped: row.mapped,
          key: dk,
          level: "district",
        },
        geometry: entry.feature.geometry,
      });
    }
  } else {
    if (!stateShapes.size) {
      paintCropLegend();
      return;
    }
    for (const [key, shape] of stateShapes) {
      if (!shape?.feature) continue;
      const source = lookup.get(key);
      const row = visibleRollupRow(source);
      const crop = model.crop || source?.top_crop;
      const output = model.names.length && crop ? source?.crop_production?.[crop] : undefined;
      if (model.names.length) row.area = output ?? 0;
      maxArea = Math.max(maxArea, row.area || 0);
      features.push({
        type: "Feature",
        properties: {
          name: row.name || shape.feature.properties?.name || key,
          area: row.area,
          total: row.total,
          mapped: row.mapped,
          output,
          top_crop: crop,
          key,
          level: "state",
        },
        geometry: shape.feature.geometry,
      });
    }
  }
  groupCropFeatures(model, features);
  paintCropLegend();
  if (!features.length) return;
  coverageSvgRenderer ??= L.svg({ padding: 0.5, pane: "iaaBase" });
  coverageLayer = L.geoJSON(
    { type: "FeatureCollection", features },
    {
      pane: "iaaBase",
      renderer: coverageSvgRenderer,
      style(feature) {
        const area = Number(feature.properties?.area || 0);
        const selected =
          feature.properties?.level === "district" &&
          state.coverageDistrict &&
          placeKey(feature.properties?.name) === placeKey(state.coverageDistrict);
        const fillColor = feature.properties.shade || coverageFillColor(area, maxArea);
        const hasOutput = Number.isFinite(feature.properties.output);
        return {
          color: selected ? "#9a3412" : "#0e3b38",
          weight: selected ? 2.6 : area ? 1.15 : 0.55,
          opacity: selected ? 1 : area ? 0.8 : 0.3,
          fillColor,
          fillOpacity: hasOutput ? (basemapMode === "satellite" ? 0.54 : 0.91) :
            coverageFillOpacity(area, selected),
        };
      },
      onEachFeature(feature, layer) {
        const props = feature.properties || {};
        const place = props.name || "Place";
        const title = model.names.length
          ? Number.isFinite(props.output)
            ? `${place} · ${model.crop ? "" : "Leading: "}${props.top_crop} · ${formatOutput(props.output)} ${model.unit}${model.sample ? " · Sample data" : ""}`
            : `${place} · No output data`
          : `${place} · ${props.area.toLocaleString("en-IN")} by place · ${props.mapped.toLocaleString("en-IN")} with coordinates`;
        layer.bindTooltip(e(title), {
          sticky: true,
          opacity: 0.95,
          className: "coverage-tip",
        });
        const restyle = () => state.cropHighlight ? restyleCoverageHighlight() : coverageLayer?.resetStyle(layer);
        const emphasize = () => {
          layer.setStyle({
            color: "#0e3b38",
            weight: 2.8,
            opacity: 1,
            fillOpacity: Math.min(
              basemapMode === "satellite" ? 0.5 : 0.94,
              (layer.options.fillOpacity ?? coverageFillOpacity(props.area, false)) + 0.12,
            ),
          });
          layer.bringToFront();
        };
        layer.on("mouseover", emphasize);
        layer.on("mouseout", restyle);
        layer.on("focus", emphasize);
        layer.on("blur", restyle);
        layer.on("click", (event) => {
          L.DomEvent.stop(event);
          if (props.level === "district") {
            state.coverageDistrict = props.name;
            const known = (state.summary?.facets?.districts || []).includes(
              props.name,
            );
            if (known) {
              filters.district = props.name;
              if ($("district")) $("district").value = props.name;
              state.explore.listState = filters.state;
              state.explore.showAllState = true;
              state.offset = 0;
              state.fit = true;
              load();
              return;
            }
            zoomToDistrict(filters.state, props.name);
            drawMap();
            return;
          }
          drillMapToState(props.name);
        });
      },
    },
  ).addTo(map);
  if (state.cropHighlight) restyleCoverageHighlight();
  const host = $("map");
  if (host)
    host.dataset.coverageStates = String(
      features.filter((f) => model.names.length ? Number.isFinite(f.properties.output) : f.properties.area > 0).length,
    );
}
async function setMapMode(mode) {
  const next = mode === "coverage" ? "coverage" : "sites";
  if (
    state.mapMode === next &&
    (next === "sites" ||
      (state.coverageRollup && state.coverageFilterKey === coverageFilterKey()))
  ) {
    syncMapModeButtons();
    syncPortalNextUrl();
    return;
  }
  state.mapMode = next;
  syncMapModeButtons();
  syncPortalNextUrl();
  if (next === "coverage") {
    /* Drop site pins first so the shorter Coverage frame can refit immediately. */
    clearMapLayers();
    /* Bring the crop legend back and fit the shorter map before Coverage redraws. */
    const legendRollup = state.coverageRollup?.size
      ? state.coverageRollup
      : state.sitesLayerRestore?.coverageRollup;
    if (!filters.state && !filters.district && legendRollup?.size) {
      if (!state.coverageRollup?.size) {
        state.coverageRollup = legendRollup;
        state.coverageFilterKey =
          state.sitesLayerRestore?.coverageFilterKey || state.coverageFilterKey;
      }
      if (state.sitesLayerRestore) {
        state.hiddenLayers = new Set(state.sitesLayerRestore.hidden);
        state.explore.active = new Set(state.sitesLayerRestore.active);
        state.explore.reading = state.sitesLayerRestore.reading;
        state.explore.task = state.sitesLayerRestore.task;
      }
      state.cropMap = cropMapModel(legendRollup);
      paintCropLegend();
      /* Fit before the browser paints the shorter map on the Sites camera. */
      await refitCountryMap();
      if (state.mapMode !== "coverage") return;
    }
    if (await restoreLayersAfterSites()) {
      await waitForMapLayout();
      if (state.mapMode === "coverage") await refitCountryMap();
      return;
    }
    if (
      state.coverageFilterKey !== coverageFilterKey() ||
      !state.coverageRollup?.size
    ) {
      state.coverageRollup = null;
      state.coverageInflight = null;
      state.coverageToken += 1;
    }
    state.districtRollup = null;
    state.coverageLoading = false;
    await ensureCoverageRollup();
    if (state.mapMode !== "coverage") return;
    if (!state.coverageRollup?.size) {
      await ensureCoverageRollup();
      if (state.mapMode !== "coverage") return;
    }
    if (filters.state) await ensureDistrictRollup(filters.state);
    if (state.mapMode === "coverage") {
      drawMap();
      paintCropLegend();
    }
    paintInsights();
    syncMappedCountLabel();
    await waitForMapLayout();
    if (state.mapMode === "coverage") await refitCountryMap();
  } else {
    /* Hide the crop legend and finish the taller-map fit before pins replace coverage. */
    paintCropLegend();
    /* Fit the taller map before pins replace the coverage colours. */
    await refitCountryMap();
    if (state.mapMode !== "sites") return;
    await fadeCoverageAway();
    if (state.mapMode !== "sites") return;
    clearCoverageLayer();
    await ensureMapFeatures();
    if (state.mapMode !== "sites") return;
    if (await revealMappedLayersForSites()) {
      await waitForMapLayout();
      if (state.mapMode === "sites") await refitCountryMap();
      return;
    }
    if (state.mapMode !== "sites") return;
    await ensureApproxPoints();
    if (state.mapMode !== "sites") return;
    drawMap();
    settleMapMarks("sites");
    paintInsights();
    syncMappedCountLabel();
    await waitForMapLayout();
    if (state.mapMode === "sites") await refitCountryMap();
    await refreshExplore();
  }
}
function buildStateAggregates(points) {
  const byState = new Map();
  for (const item of points) {
    const name = String(item.props.state || "").trim() || "Unspecified";
    const key = stateKey(name) || "unspecified";
    if (!byState.has(key)) {
      byState.set(key, {
        key,
        name,
        count: 0,
        latSum: 0,
        lngSum: 0,
        tally: Object.create(null),
        bounds: null,
      });
    }
    const row = byState.get(key);
    row.count += 1;
    row.latSum += item.lat;
    row.lngSum += item.lng;
    row.tally[item.props.dataset_key] =
      (row.tally[item.props.dataset_key] || 0) + 1;
    const ll = L.latLng(item.lat, item.lng);
    row.bounds = row.bounds ? row.bounds.extend(ll) : L.latLngBounds([ll]);
  }
  return [...byState.values()].map((row) => {
    const shape = shapeFor(row.name);
    const center = shape?.bounds?.getCenter?.()
      ? shape.bounds.getCenter()
      : L.latLng(row.latSum / row.count, row.lngSum / row.count);
    const datasetKey =
      Object.entries(row.tally).sort((a, b) => b[1] - a[1])[0]?.[0] || "record";
    return {
      ...row,
      center,
      datasetKey,
      color: pinColor(datasetKey),
    };
  });
}
function pinColor(key) {
  /* Darker fills so white cluster labels stay ≥ ~4.5:1 at rest. */
  return (
    {
      agrivoltaics: "#1F5A3D",
      fpos: "#A8651E",
      mandis: "#2F5F8F",
      "cold-chain": "#3A5A68",
      "food-grains": "#56742C",
      "egg-production": "#8A6B28",
      "irrigation-typology": "#3A6A8C",
      "land-statistics": "#2F6B60",
      "re-tech-potential": "#2E7D6F",
      substations: "#5A5570",
      "utility-solar": "#C47A16",
    }[key] || colour(key)
  );
}
/** Visible layer name. The catalogue keeps the uploaded source title. */
function displayTitle(key, sourceTitle) {
  if (key === "irrigation-typology") return "Irrigation typology";
  return sourceTitle || pinLabel(key);
}
function pinLabel(key) {
  return (
    {
      agrivoltaics: "Agrivoltaic site",
      fpos: "Farmer producer organisation",
      mandis: "Market / mandi",
      "cold-chain": "Cold store",
      "food-grains": "Food grains",
      "egg-production": "Egg production",
      "irrigation-typology": "Irrigation typology",
      "land-statistics": "Land use statistics",
      "re-tech-potential": "Renewable energy potential",
      substations: "Electrical substation",
      "utility-solar": "Utility-scale solar",
    }[key] || "Mapped record"
  );
}
/** Kubai line icon when the repo already has a mark that matches the dataset name. */
function pinIconName(key) {
  return (
    {
      fpos: "users",
      mandis: "store",
      "egg-production": "egg",
      "irrigation-typology": "droplet",
      "land-statistics": "layers",
      "utility-solar": "sun",
    }[key] || "map-pin"
  );
}
/** Line marks drawn for datasets Kubai does not name directly. */
const PIN_MARK_SVG = {
  agrivoltaics:
    '<path d="M3 4.6h18l-1.2 5.4H4.2z"/><path d="M8.2 4.6v5.4M12 4.6v5.4M15.8 4.6v5.4"/><path d="M9.2 10v1.5M14.8 10v1.5"/><path d="M12 21v-6.2"/><path d="M12 17.6c-2.8-.1-4.5-1.7-4.7-3.8 2.5.2 4.2 1.7 4.7 3.8z"/><path d="M12 16.6c2.6-.1 4.2-1.6 4.4-3.5-2.3.2-3.9 1.6-4.4 3.5z"/>',
  "food-grains":
    '<path d="M12 21V5"/><path d="M12 7.2c-2.8-.3-4.1-2-3.6-4.2 2.3.3 3.8 1.8 3.6 4.2z"/><path d="M12 7.2c2.8-.3 4.1-2 3.6-4.2-2.3.3-3.8 1.8-3.6 4.2z"/><path d="M12 11.4c-2.8-.3-4.1-2-3.6-4.2 2.3.3 3.8 1.8 3.6 4.2z"/><path d="M12 11.4c2.8-.3 4.1-2 3.6-4.2-2.3.3-3.8 1.8-3.6 4.2z"/><path d="M12 15.6c-2.6-.3-3.8-1.8-3.4-3.8 2.1.3 3.5 1.7 3.4 3.8z"/><path d="M12 15.6c2.6-.3 3.8-1.8 3.4-3.8-2.1.3-3.5 1.7-3.4 3.8z"/>',
  "cold-chain":
    '<path d="M3.5 12.2 11 6.4 18.5 12.2"/><path d="M5.2 11.8V20h11.6v-8.2"/><path d="M19.2 4.2v5M17.1 5.4l4.2 2.6M17.1 8l4.2-2.6"/>',
  substations:
    '<path d="M13 2 4.5 13h6.5l-1 9 8.5-11h-6.5z"/>',
  "re-tech-potential":
    '<path d="M12 3v3M5.6 5.6l2.1 2.1M18.4 5.6l-2.1 2.1M13 9l-4 6h4l-1 6 5-7h-4z"/>',
};
function pinMark(key, size) {
  const drawing = PIN_MARK_SVG[key];
  if (drawing) {
    return (
      '<svg class="atlas-data-icon" width="' +
      size +
      '" height="' +
      size +
      '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
      drawing +
      "</svg>"
    );
  }
  return kubai(pinIconName(key), size).replace(
    "<kubai-icon ",
    '<kubai-icon class="atlas-data-icon" ',
  );
}
function pinImage(key, size) {
  const safe = encodeURIComponent(String(key || "agrivoltaics"));
  // Original InSPIRE circular PNGs.
  return "/portal/icons/" + safe + (size === 48 ? "-48.png" : "-32.png");
}
function pinGlyph(key) {
  if (portalNext()) return pinMark(key, 14);
  return (
    '<img class="pin-glyph-img" src="' +
    pinImage(key, 48) +
    '?v=cluster1" alt="" width="18" height="18" />'
  );
}
function pinIcon(key, selected) {
  const illustrated = portalNext();
  const size = illustrated ? (selected ? 36 : 30) : selected ? 34 : 22;
  const group = farmGroupFor(key);
  const kind = group ? " landmark-" + group.id : "";
  const glyph = illustrated
    ? pinMark(key, selected ? 18 : 16)
    : '<img class="atlas-pin-glyph" src="' +
      pinImage(key, 32) +
      '?v=cluster1" alt="" width="22" height="22" />';
  const core = illustrated
    ? ""
    : '<span class="atlas-pin-core" aria-hidden="true"></span>';
  return L.divIcon({
    className:
      "atlas-pin-wrap kind-" +
      String(key || "record").replace(/[^a-z0-9-]/gi, "") +
      kind +
      (illustrated ? " is-illustrated" : "") +
      (selected ? " is-selected" : ""),
    html:
      '<span class="atlas-pin" style="--pin:' +
      pinColor(key) +
      '" title="' +
      e(pinLabel(key)) +
      '" aria-hidden="true">' +
      core +
      glyph +
      '<span class="atlas-pin-pulse" aria-hidden="true"></span></span>',
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2],
    popupAnchor: [0, -(size / 2) - 2],
  });
}
function pinPhoto(props) {
  const sets = {
    agrivoltaics: ["/portal/photos/agrivoltaics-1.jpg", "/portal/photos/agrivoltaics-2.jpg"],
    fpos: ["/portal/photos/fpos-1.jpg", "/portal/photos/fpos-2.jpg"],
    mandis: ["/portal/photos/fpos-2.jpg", "/portal/photos/fpos-1.jpg"],
    "food-grains": ["/portal/photos/fpos-2.jpg", "/portal/photos/agrivoltaics-1.jpg"],
    "cold-chain": ["/portal/photos/fpos-2.jpg", "/portal/photos/fpos-1.jpg"],
    "egg-production": ["/portal/photos/fpos-1.jpg", "/portal/photos/fpos-2.jpg"],
  };
  const list = sets[props.dataset_key] || sets.agrivoltaics;
  const id = String(props.id || props.name || "");
  let index = 0;
  for (let i = 0; i < id.length; i++) index = (index + id.charCodeAt(i)) % list.length;
  return list[index];
}
function pinCard(props) {
  const count = Number(props.count) || 0;
  const grouped = count > 1;
  const placeName = props.district || props.state || "";
  const title = grouped
    ? placeName || props.name || "Record"
    : props.name || "Record";
  const region = [props.district, props.state].filter(Boolean).join(", ");
  const meta = grouped
    ? count.toLocaleString("en-IN") +
      " records" +
      (props.state ? " · " + props.state : "")
    : region || "Location supplied";
  const approxNote = props.approx
    ? props.approxLevel === "state"
      ? "Approximate state centre"
      : "Approximate district centre"
    : "";
  const alt =
    props.dataset_key === "agrivoltaics"
      ? "Agrivoltaic field"
      : props.dataset_key === "utility-solar"
        ? "Utility-scale solar installation"
        : props.dataset_key === "substations"
          ? "Electrical substation"
          : "Agricultural place";
  return (
    '<article class="pin-card" data-open="' +
    e(props.id) +
    '" role="button" tabindex="0"><img class="pin-card-photo" src="' +
    pinPhoto(props) +
    '" alt="' +
    e(alt) +
    '" /><div class="pin-card-copy"><span class="pin-card-chip" style="--pin:' +
    pinColor(props.dataset_key) +
    '">' +
    pinGlyph(props.dataset_key) +
    '<span class="pin-card-kind"><span>' +
    e(pinLabel(props.dataset_key)) +
    "</span></span></span><strong>" +
    e(title) +
    "</strong><p>" +
    e(meta) +
    "</p>" +
    (approxNote ? '<p class="pin-card-approx">' + e(approxNote) + "</p>" : "") +
    '<span class="pin-card-action">Open record</span></div></article>'
  );
}
const pinPopup = {
  className: "atlas-popup",
  closeButton: true,
  autoPan: true,
  autoPanPadding: [28, 28],
  minWidth: 280,
  maxWidth: 340,
};
/** Keep the pin card below the map toolbar, which grows when a pin is selected. */
function pinPopupOptions(extra = {}) {
  const options = { ...pinPopup, ...extra };
  if (!portalNext()) return options;
  const toolbar = $("map-toolbar");
  const mapBox = map?.getContainer?.()?.getBoundingClientRect?.();
  const bar = toolbar?.getBoundingClientRect?.();
  const top =
    mapBox && bar
      ? Math.max(28, Math.ceil(bar.bottom - mapBox.top + 12))
      : 88;
  options.autoPanPaddingTopLeft = [28, top];
  const floating = $("workspace")?.classList.contains("floating");
  options.autoPanPaddingBottomRight = [28, floating ? 78 : 48];
  return options;
}
function keepOpenPopupBelowToolbar() {
  if (!portalNext() || !map) return;
  const place = () => {
    const popup = document.querySelector(".leaflet-popup.atlas-popup");
    const toolbar = $("map-toolbar");
    if (!popup || !toolbar) return;
    map.stop();
    const overlap =
      toolbar.getBoundingClientRect().bottom +
      8 -
      popup.getBoundingClientRect().top;
    if (overlap > 0) map.panBy([0, -overlap], { animate: false });
    const mapBox = map.getContainer()?.getBoundingClientRect?.();
    const popupBox = popup.getBoundingClientRect();
    if (mapBox && popupBox.bottom > mapBox.bottom - 44) {
      map.panBy([0, popupBox.bottom - (mapBox.bottom - 44)], { animate: false });
    }
    /* The layer chip sits above the map, so a short dock can cover the pin card. */
    const layer = $("layer-control");
    const scale = document.querySelector("#map .leaflet-control-scale");
    const zoom = document.querySelector("#map .leaflet-control-zoom");
    if (zoom) {
      const card = popup.getBoundingClientRect();
      const block = zoom.getBoundingClientRect();
      const hits =
        card.bottom > block.top + 2 &&
        card.top < block.bottom - 2 &&
        card.right > block.left + 2 &&
        card.left < block.right - 2;
      if (hits) map.panBy([card.right - block.left + 12, 0], { animate: false });
    }
    for (const blocker of [layer, scale]) {
      if (!blocker) continue;
      const card = popup.getBoundingClientRect();
      const block = blocker.getBoundingClientRect();
      const hits =
        card.bottom > block.top + 2 &&
        card.top < block.bottom - 2 &&
        card.right > block.left + 2 &&
        card.left < block.right - 2;
      if (hits) map.panBy([0, card.bottom - block.top + 14], { animate: false });
    }
    const lifted =
      toolbar.getBoundingClientRect().bottom +
      8 -
      popup.getBoundingClientRect().top;
    if (lifted > 0) map.panBy([0, -lifted], { animate: false });
  };
  requestAnimationFrame(place);
  for (const timer of keepOpenPopupBelowToolbar._later || []) clearTimeout(timer);
  keepOpenPopupBelowToolbar._later = [80, 200, 420, 700].map((ms) =>
    setTimeout(place, ms),
  );
}
let areaZones = null;
function clearAreaZones() {
  if (areaZones) {
    areaZones.clearLayers();
    if (map.hasLayer(areaZones)) map.removeLayer(areaZones);
    areaZones = null;
  }
}
function clearFocusOverlay() {
  if (selectionMarker) {
    try {
      if (typeof selectionMarker.closePopup === "function")
        selectionMarker.closePopup();
    } catch {
      /* Popup may already be gone with the layer. */
    }
    if (map.hasLayer(selectionMarker)) map.removeLayer(selectionMarker);
    selectionMarker = null;
  }
  if (typeof map.closePopup === "function") map.closePopup();
  if (markers && typeof markers.eachLayer === "function") {
    markers.eachLayer((layer) => {
      if (typeof layer.closePopup === "function") layer.closePopup();
      if (typeof layer.getAllChildMarkers === "function") {
        for (const child of layer.getAllChildMarkers()) {
          if (typeof child.closePopup === "function") child.closePopup();
        }
      }
    });
  }
}
function clearMapLayers() {
  clearAreaZones();
  clearApproxLayer();
  if (state.mapMode !== "coverage") clearCoverageLayer();
  /* Keep list/Fit selection pin across cluster redraws. */
  pinMarkersById.clear();
  if (markers) {
    markers.clearLayers();
    if (map.hasLayer(markers)) map.removeLayer(markers);
  }
}
function paintAreaZones(points) {
  clearAreaZones();
  const zoom = map.getZoom();
  if (zoom < 7.4 || points.length > 140) return;
  const zones = points.filter((item) => farmMarkFor(item.props.dataset_key) === "zone");
  if (!zones.length) return;
  areaZones = L.layerGroup({ pane: "overlayPane" }).addTo(map);
  const px = zoom >= 11 ? 28 : zoom >= 9 ? 38 : 52;
  for (const item of zones) {
    const color = pinColor(item.props.dataset_key);
    L.circleMarker([item.lat, item.lng], {
      className: "farm-zone-halo",
      radius: px,
      color,
      weight: 2,
      opacity: 0.78,
      fillColor: color,
      fillOpacity: 0.18,
      interactive: false,
    }).addTo(areaZones);
  }
}
function paintFarmLegend() {
  const datasets = state.summary?.datasets || [];
  const counts = Object.fromEntries(
    (state.summary?.counts || []).map((c) => [c.dataset_key, c]),
  );
  const themes = new Map();
  for (const d of datasets) {
    const theme = d.theme || "Other";
    if (!themes.has(theme)) themes.set(theme, []);
    themes.get(theme).push(d);
  }
  const ordered = [
    ...THEME_ORDER.filter((t) => themes.has(t)),
    ...[...themes.keys()].filter((t) => !THEME_ORDER.includes(t)),
  ];
  const html = ordered
    .map((theme) => {
      const items = themes.get(theme) || [];
      if (!items.length) return "";
      const body = items
        .map((d) => {
          const count = counts[d.key];
          const narrowed = !!(
            filters.state ||
            filters.district ||
            filters.q ||
            filters.year ||
            filters.crop ||
            (filters.crops && filters.crops.length) ||
            filters.season ||
            filters.dataset
          );
          const mapped = Number(
            (count ? count.mapped : narrowed ? 0 : d.mapped_records) || 0,
          );
          const records = Number(
            (count ? count.records : narrowed ? 0 : d.record_count) || 0,
          );
          const byPlace = areaListedCount(records, mapped);
          const mark = farmMarkFor(d.key);
          const markClass =
            mark === "zone"
              ? "is-zone"
              : mapped
                ? "is-landmark"
                : "is-place";
          const hint = filters.dataset === "food-grains" && d.key !== "food-grains"
            ? "Enable to leave crop filters"
            : mapped
            ? mapped.toLocaleString("en-IN") +
              " coords" +
              (byPlace
                ? " · " + byPlace.toLocaleString("en-IN") + " by place"
                : "")
            : byPlace.toLocaleString("en-IN") + " by place";
          return (
            "<label><input type=\"checkbox\" data-layer=\"" +
            e(d.key) +
            '" ' +
            (!state.hiddenLayers.has(d.key) ? "checked" : "") +
            '><span class="farm-legend-mark ' +
            markClass +
            (portalNext() ? " is-illustrated" : "") +
            '" style="--pin:' +
            pinColor(d.key) +
            '">' +
            (portalNext() ? pinMark(d.key, 18) : "") +
            '</span><span class="farm-legend-copy"><strong>' +
            e(displayTitle(d.key, d.title)) +
            "</strong><em>" +
            e(hint) +
            "</em></span></label>"
          );
        })
        .join("");
      const onCount = items.filter((d) => !state.hiddenLayers.has(d.key)).length;
      return (
        '<div class="farm-legend-group" data-theme="' +
        e(theme) +
        '"><div class="farm-legend-head is-theme" style="--group:' +
        pinColor(items[0].key) +
        '"><span>' +
        e(theme) +
        "</span><em>" +
        onCount +
        "/" +
        items.length +
        ' on</em></div><div class="farm-legend-items">' +
        body +
        "</div></div>"
      );
    })
    .join("");
  const model = state.cropMap;
  const max = Math.max(0, ...(model?.features || []).map((f) => f.properties.area));
  const modeNote = state.mapMode === "coverage" && model?.names.length
    ? `<p class="farm-legend-note">${model.crop
        ? `Darker shades show more ${e(model.crop)} output${model.unit ? " in " + e(model.unit) : ""}.`
        : "Each colour identifies the selected crop with the highest output in that state."}
        Grey means no output data.${model.sample ? " State estimates are sample data." : ""}</p>`
    : state.mapMode === "coverage"
      ? `<p class="farm-legend-note">Darker areas have more records listed by place. Open a state to explore it.</p>
        ${max ? `<div class="coverage-ramp" aria-label="Records by place"><span>0</span><i></i><span>${max.toLocaleString("en-IN")} records</span></div>` : ""}`
      : '<p class="farm-legend-note">' +
        (filters.state || filters.district
          ? "Sites show coordinates. Other rows use the district or state centre and are marked approximate."
          : "Sites show coordinates. Choose a state to see records without coordinates at the district or state centre.") +
        "</p>";
  const legend = $("map-legend");
  const focused = legend.contains(document.activeElement) ? document.activeElement.dataset.layer : null;
  const drawer = $("layer-control");
  const scroll = drawer.scrollTop;
  const markup = '<div class="farm-legend">' + modeNote + html + "</div>";
  if (legend._rendered !== markup) {
    legend._rendered = markup;
    legend.innerHTML = markup;
    drawer.scrollTop = scroll;
    if (focused) [...legend.querySelectorAll("[data-layer]")].find((i) => i.dataset.layer === focused)?.focus({ preventScroll: true });
  }
}
function ensureClusterGroup() {
  if (markers && typeof markers.addLayers === "function") return markers;
  markers = createMarkerClusterGroup();
  return markers;
}
function stateBadgeSize(count) {
  /* Quiet country rollups — keep size nearly flat so big states do not dominate. */
  if (count < 10) return { className: "tiny", px: 22 };
  if (count < 40) return { className: "small", px: 24 };
  if (count < 100) return { className: "medium", px: 26 };
  return { className: "large", px: 28 };
}
function drawStateOverview(points) {
  clearMapLayers();
  /* No heat underlay — state chips alone stay readable at country scale. */
  markers = L.layerGroup().addTo(map);
  mapDrawMode = "states";
  const aggregates = buildStateAggregates(points);
  for (const row of aggregates) {
    const badge = stateBadgeSize(row.count);
    const noun = row.count === 1 ? "record" : "records";
    const zone = clusterZone(row.count);
    const marker = L.marker(row.center, {
      icon: L.divIcon({
        className: "iaa-mc-wrap iaa-state-wrap marker-cluster iaa-hc-wrap",
        html: highchartsClusterHtml(
          row.count,
          row.color,
          noun,
          badge.className,
          zone,
        ),
        iconSize: L.point(badge.px, badge.px),
        iconAnchor: L.point(badge.px / 2, badge.px / 2),
      }),
      title: row.name,
      zIndexOffset: 900 + row.count,
      stateName: row.name,
      recordCount: row.count,
    });
    marker.on("click", (event) => {
      L.DomEvent.stop(event);
      filters.state = row.name;
      filters.district = "";
      if ($("state")) $("state").value = row.name;
      if ($("district")) $("district").value = "";
      if ($("context-label"))
        $("context-label").textContent = row.name;
      state.explore.listState = row.name;
      state.explore.showAllState = true;
      resetFitCycle();
      state.offset = 0;
      state.fit = true;
      const stateBounds = expandClusterBounds(
        row.bounds?.isValid?.() ? row.bounds : L.latLngBounds([row.center]),
      );
      zoomToState(row.name) ||
        map.fitBounds(stateBounds, {
          paddingTopLeft: [70, 80],
          paddingBottomRight: [40, 60],
          maxZoom: Math.min(MAP_CLUSTER_DRILL_MAX_ZOOM, 8),
          animate: mapMotion(),
        });
      load();
    });
    marker.addTo(markers);
  }
}
function drawDetailClusters(points) {
  clearMapLayers();
  markers = ensureClusterGroup().addTo(map);
  mapDrawMode = "detail";
  const batch = [];
  for (const item of points) {
    const { feature, props, lat, lng } = item;
    const theme = state.summary?.datasets.find(
      (d) => d.key === props.dataset_key,
    )?.theme;
    const marker = L.marker([lat, lng], {
      icon: pinIcon(props.dataset_key, false),
      title: props.name + " · " + pinLabel(props.dataset_key),
      zIndexOffset: theme === "Projects" ? 240 : 80,
      datasetKey: props.dataset_key,
      recordId: props.id,
    });
    marker.feature = feature;
    marker.on("mouseover", () => {
      const el = marker.getElement();
      el?.classList.add("is-hot");
      if (el) el.style.zIndex = "650";
      const pin = el?.querySelector(".atlas-pin");
      if (pin)
        document.dispatchEvent(new CustomEvent("atlas:pin-hot", { detail: pin }));
    });
    marker.on("mouseout", () => {
      const el = marker.getElement();
      el?.classList.remove("is-hot");
      if (el && !el.classList.contains("is-selected")) el.style.zIndex = "";
    });
    marker.bindPopup(pinCard(props), pinPopupOptions());
    marker.on("popupopen", () => {
      const el = marker.getElement();
      el?.classList.add("is-selected");
      if (el) el.style.zIndex = "700";
      rememberFitPoint(lat, lng, props.id);
      state.pin = { lat, lng };
      syncClearSelectionButton();
      keepOpenPopupBelowToolbar();
    });
    marker.on("popupclose", () => {
      const el = marker.getElement();
      el?.classList.remove("is-selected");
      if (el) el.style.zIndex = "";
    });
    if (props.id != null && props.id !== "")
      pinMarkersById.set(String(props.id), marker);
    batch.push(marker);
  }
  if (typeof markers.addLayers === "function") markers.addLayers(batch);
  else batch.forEach((m) => m.addTo(markers));
  paintAreaZones(points);
}
function drawMap() {
  const points = visiblePointFeatures();
  if (state.mapMode === "coverage" && state.coverageRollup) {
    const useDistricts =
      Boolean(filters.state) &&
      !(filters.crops?.length || filters.crop || filters.dataset === "food-grains") &&
      state.districtRollup &&
      state.districtRollupState === filters.state &&
      [...districtShapes.keys()].some((key) =>
        key.startsWith(districtStateKey(filters.state) + "|"),
      );
    clearSitesHover();
    paintCoverageChoropleth(
      useDistricts ? state.districtRollup : state.coverageRollup,
      { districtMode: useDistricts },
    );
    if (mapShouldShowStates() && !filters.state) {
      clearMapLayers();
      markers = L.layerGroup().addTo(map);
      mapDrawMode = "coverage";
    } else {
      drawDetailClusters(points);
      paintApproxPins();
      mapDrawMode = useDistricts ? "coverage-district" : mapPointMode();
    }
  } else {
    clearCoverageLayer();
    state.cropMap = null;
    paintCropLegend();
    if (mapShouldShowStates()) drawStateOverview(points);
    else drawDetailClusters(points);
    paintApproxPins();
    paintSitesHover();
  }

  if (
    filters.state &&
    (state.mapMode === "sites" || mapDrawMode === "coverage-district")
  ) {
    paintNeighborStates();
  } else {
    clearNeighborStates();
  }

  paintFarmLegend();
  syncMappedCountLabel();
  /* Fit point owns the camera — do not let state framing steal it. */
  if (state.fit && !fitPointLock) {
    state.fit = false;
    frameFilters();
  } else if (state.fit && fitPointLock) {
    state.fit = false;
  }
}
map.on("popupopen", () => {
  syncClearSelectionButton();
  keepOpenPopupBelowToolbar();
});
map.on("zoomend", () => {
  syncStreetBasemap();
  if (!state.points?.length) return;
  const next = mapPointMode();
  if (next !== mapDrawMode) drawMap();
  else {
    if (next === "detail") paintAreaZones(visiblePointFeatures());
    if (
      state.mapMode === "coverage" &&
      filters.state &&
      state.approxPoints?.length
    ) {
      paintApproxPins();
    }
  }
});
function frameFilters() {
  const narrowed =
    filters.dataset ||
    filters.q ||
    filters.crop ||
    (filters.crops && filters.crops.length) ||
    filters.season ||
    filters.year ||
    filters.yearFrom ||
    filters.yearTo ||
    filters.unit;
  if (
    indiaReferenceBounds &&
    !filters.state &&
    !filters.district &&
    !narrowed
  ) {
    clearStateHighlight();
    fitIndiaReference();
    return;
  }
  if (filters.district && zoomToDistrict(filters.state, filters.district)) return;
  if (filters.state && zoomToState(filters.state)) return;
  if (!filters.state && !filters.district) clearStateHighlight();
  if (filters.q) fitMappedSearch();
}
function fitMappedSearch() {
  const q = String(filters.q || "").trim();
  if (!q || !map) return;
  clearFocusOverlay();
  state.pin = null;
  state.focusPoint = null;
  if (shapeFor(q) && zoomToState(q)) {
    state.fitCycle = "at-state";
    syncFitButton();
    return;
  }
  const points = visiblePointFeatures();
  if (!points.length) {
    if (!filters.state && !filters.district) fitIndiaReference();
    return;
  }
  /* Coverage fill hides the basemap once the search zooms in. Pins belong on Sites. */
  if (state.mapMode !== "sites") {
    if (!state.mapModeBeforeSearch) state.mapModeBeforeSearch = state.mapMode;
    void setMapMode("sites").then(() => {
      if (String(filters.q || "").trim() !== q) return;
      fitMappedSearch();
    });
    return;
  }
  if (points.length === 1) {
    const point = points[0];
    const show = () => {
      if (String(filters.q || "").trim() !== q) return;
      revealPoint(point.lat, point.lng, 12);
      placeSelectionPin(point.props, point.lat, point.lng, {
        openPopup: true,
        autoPan: false,
      });
    };
    show();
    return;
  }
  const bounds = L.latLngBounds(points.map((point) => [point.lat, point.lng]));
  if (!bounds.isValid()) return;
  map.invalidateSize({ pan: false });
  map.fitBounds(bounds.pad(0.18), {
    maxZoom: 11,
    paddingTopLeft: [28, 28],
    paddingBottomRight: [56, 40],
    animate: mapMotion(),
  });
}
function activeFitState() {
  return (filters.state || state.explore.listState || "").trim();
}
function rememberFitPoint(lat, lng, id) {
  if (lat == null || lng == null) return;
  const next = {
    lat: Number(lat),
    lng: Number(lng),
    id: id == null || id === "" ? null : String(id),
  };
  if (!Number.isFinite(next.lat) || !Number.isFinite(next.lng)) return;
  state.focusPoint = next;
  state.pin = { lat: next.lat, lng: next.lng };
  if (state.fitCycle === "ready") syncFitButton();
  syncClearSelectionButton();
}
function hasMapSelection() {
  return !!(state.focusPoint || state.pin || selectionMarker);
}
function hasLocationFilter() {
  return !!(filters.state || filters.district || filters.q || state.explore.listState);
}
function canExploreIndiaAgain() {
  return hasMapSelection() || hasLocationFilter();
}
function syncClearSelectionButton() {
  const pinOnly = hasMapSelection();
  const locationOn = hasLocationFilter();
  const clearBtn = $("map-clear-selection");
  if (clearBtn) {
    clearBtn.hidden = !pinOnly;
    clearBtn.title = "Clear the selected map point";
    clearBtn.setAttribute("aria-label", "Clear selection");
    clearBtn.innerHTML = kubai("x", 14) + "Clear";
  }
  /* Location filters reset in the header; point selection resets on the map. */
  const locBtn = $("clear-location");
  if (locBtn) locBtn.hidden = !locationOn;
}
function syncCompareTab() {
  const tab = $("tab-compare");
  if (!tab) return;
  const n = state.selected.size;
  tab.hidden = n < 1 && state.view !== "compare";
  const count = $("compare-count");
  if (count) count.textContent = n || "";
  if (!tab.hidden && portalNext()) revealTab(tab);
}
/** Measure chrome so the floating PiP clears the site header. */
function syncFocusLayoutMetrics() {
  const header = $("siteHeader");
  const loc = $("location-context");
  let bottom = 0;
  if (header) bottom = Math.max(bottom, header.getBoundingClientRect().bottom);
  if (loc && loc.offsetParent)
    bottom = Math.max(bottom, loc.getBoundingClientRect().bottom);
  if (!bottom) bottom = 132;
  document.documentElement.style.setProperty(
    "--header-offset",
    Math.round(bottom) + "px",
  );
}
function ensureMapFocusSnap() {
  let snap = document.querySelector(".map-focus-snap");
  if (snap) return snap;
  snap = document.createElement("div");
  snap.className = "map-focus-snap";
  snap.setAttribute("aria-hidden", "true");
  snap.innerHTML =
    '<i data-corner="tl"></i><i data-corner="tr"></i><i data-corner="bl"></i><i data-corner="br"></i>';
  document.body.appendChild(snap);
  return snap;
}
function clearMapShellInlineBox(shell) {
  if (!shell) return;
  shell.style.left = "";
  shell.style.top = "";
  shell.style.right = "";
  shell.style.bottom = "";
  shell.style.width = "";
  shell.style.height = "";
  shell.classList.remove("is-free-float");
  document.body.classList.remove("is-free-float-layout", "is-map-dragging");
}
function phoneFloatLayout() {
  if (typeof matchMedia !== "function") return false;
  return (
    matchMedia("(max-width: 700px)").matches ||
    (matchMedia("(max-height: 520px)").matches && innerWidth <= 980)
  );
}
/** Corner Float size on a phone: a small map card, with the list still open beside it. */
function phoneFloatSize() {
  const short = innerHeight <= 560;
  return {
    w: Math.min(
      short ? 152 : 168,
      Math.max(132, Math.round(innerWidth * (short ? 0.42 : 0.44))),
    ),
    h: short ? 168 : 208,
  };
}
function phoneFloatHeight() {
  return phoneFloatSize().h;
}
/** Space below the floating map so it clears the phone tab bar. */
function floatBottomClearance() {
  if (!phoneFloatLayout()) return 16;
  const tabs = $("tabs");
  const nav = tabs
    ? Math.max(0, innerHeight - tabs.getBoundingClientRect().top)
    : 68;
  return Math.ceil(nav) + 8;
}
/** Place the floating PiP in the bottom-right with a usable default size. */
function placeDefaultFloatPip(shell) {
  if (!shell) return;
  const narrow = phoneFloatLayout();
  const phoneSize = phoneFloatSize();
  const w = narrow
    ? phoneSize.w
    : Math.min(480, Math.max(300, innerWidth - 32));
  const h = narrow
    ? phoneSize.h
    : Math.min(340, Math.max(240, Math.floor(innerHeight * 0.42)));
  const pad = 16;
  const bottomPad = floatBottomClearance();
  const header =
    parseFloat(
      getComputedStyle(document.documentElement).getPropertyValue(
        "--header-offset",
      ),
    ) || 132;
  shell.style.width = w + "px";
  shell.style.height = h + "px";
  shell.style.right = "auto";
  shell.style.bottom = "auto";
  shell.style.left = Math.max(pad, innerWidth - w - pad) + "px";
  shell.style.top =
    Math.max(header + pad, innerHeight - h - bottomPad) + "px";
  document.documentElement.style.setProperty("--float-pip-w", w + "px");
  document.documentElement.style.setProperty("--float-pip-h", h + "px");
}
/** Nearest viewport corner for the floating map. */
function snapMapShellToCorner(shell) {
  if (!shell) return;
  const box = shell.getBoundingClientRect();
  const header =
    parseFloat(
      getComputedStyle(document.documentElement).getPropertyValue(
        "--header-offset",
      ),
    ) || 132;
  const pad = 16;
  const bottomPad = floatBottomClearance();
  const corners = [
    { id: "tl", left: pad, top: header + pad },
    { id: "tr", left: innerWidth - box.width - pad, top: header + pad },
    { id: "bl", left: pad, top: innerHeight - box.height - bottomPad },
    {
      id: "br",
      left: innerWidth - box.width - pad,
      top: innerHeight - box.height - bottomPad,
    },
  ];
  let best = corners[0];
  let bestDist = Infinity;
  for (const corner of corners) {
    const d = (box.left - corner.left) ** 2 + (box.top - corner.top) ** 2;
    if (d < bestDist) {
      bestDist = d;
      best = corner;
    }
  }
  shell.style.right = "auto";
  shell.style.bottom = "auto";
  shell.style.left = Math.max(0, best.left) + "px";
  shell.style.top = Math.max(0, best.top) + "px";
}
/** Docked = map beside list; Float = full-width list + movable map PiP. */
function setFloatingMap(on) {
  state.floating = !!on;
  $("workspace")?.classList.toggle("floating", state.floating);
  document.body.classList.toggle("wb-floating", state.floating);
  const btn = $("map-toggle");
  if (btn) {
    btn.innerHTML =
      kubai("panels-top-left", 14) +
      (state.floating ? "Dock map" : "Float map");
    btn.title = state.floating
      ? "Dock the map beside the list again"
      : "Float the map so the list has full width for states and analysis";
    btn.setAttribute("aria-label", state.floating ? "Dock map" : "Float map");
  }
  const shell = $("map-shell");
  clearMapShellInlineBox(shell);
  if (state.floating) {
    syncFocusLayoutMetrics();
    ensureMapFocusSnap();
    placeDefaultFloatPip(shell);
  }
  const layers = $("layer-control");
  if (layers) {
    const narrow =
      typeof matchMedia === "function" && matchMedia("(max-width: 700px)").matches;
    if (portalNext()) {
      if (!layers.dataset.userToggled) layers.open = true;
    } else {
      layers.open = !state.floating && !narrow;
    }
  }
  const hint = document.querySelector(".map-focus-hint");
  if (hint && portalNext()) {
    hint.textContent = phoneFloatLayout()
      ? "Map is floating. Use Dock map to return."
      : "Map is floating — this list has the full width for states and analysis. Drag or resize the map, or press Esc / Dock map to return.";
  }
  requestAnimationFrame(() => {
    map.invalidateSize({ pan: false });
    const focus = activeFitState();
    if (focus) ensureZoomToState(focus, 4);
    else if (filters.q && !state.pin) fitMappedSearch();
    else if (!filters.q && !state.pin) fitIndiaReference();
      setTimeout(() => {
      map.invalidateSize({ pan: false });
      if (focus && !state.pin) zoomToState(focus);
      else if (filters.q && !state.pin) fitMappedSearch();
    }, 160);
  });
}
function dockMap() {
  if (state.floating) setFloatingMap(false);
}
function syncWorkbenchChrome() {
  const view = state.view || "home";
  for (const cls of [...document.body.classList]) {
    if (cls.startsWith("wb-view-")) document.body.classList.remove(cls);
  }
  document.body.classList.add("wb-view-" + view);
  document.body.classList.toggle("wb-floating", !!state.floating);
  const job = $("wb-job-context");
  if (job) {
    if (view === "home") {
      job.hidden = true;
      job.innerHTML = "";
    } else {
      const place =
        ($("context-label")?.textContent || "All of India").trim() ||
        "All of India";
      const titles = {
        projects: "Projects",
        shading: "Plan layout",
        knowledge: "Guide",
        compare: "Compare",
        explore: "All records",
        district: "Location profile",
        catalogue: "Data catalogue",
      };
      job.hidden = false;
      job.innerHTML =
        "<strong>" +
        e(titles[view] || "Workbench") +
        "</strong><span>Map stays docked as context · " +
        e(place) +
        "</span>";
    }
  }
  syncCompareTab();
}
/** Clear only the selected pin/popup; keep the current state/district filter. */
function clearPinSelection() {
  clearFocusOverlay();
  state.focusPoint = null;
  state.pin = null;
  fitPointLock = false;
  fitPointCooldownUntil = 0;
  if (state.fitCycle === "at-point" || state.fitCycle === "at-india") {
    state.fitCycle = hasLocationFilter() ? "at-state" : "ready";
  }
  if ($("context-label")) {
    $("context-label").textContent =
      filters.district || filters.state
        ? [filters.district, filters.state].filter(Boolean).join(", ")
        : filters.q
          ? "Search: " + filters.q
          : "All of India";
  }
  syncClearSelectionButton();
  syncMappedCountLabel();
  syncFitButton();
  if (state.view === "home" && content && /Location selected/i.test(content.textContent || "")) {
    content.innerHTML = "";
  } else if (typeof render === "function" && state.summary) {
    void render();
  }
  if (typeof drawMap === "function") drawMap();
}
/** Drop pin + place filters and return to the full India map. */
function exploreIndiaAgain({ reload = true } = {}) {
  clearFocusOverlay();
  state.focusPoint = null;
  state.pin = null;
  state.explore.listState = "";
  state.explore.showAllState = false;
  state.explore.q = "";
  filters.state = "";
  filters.district = "";
  filters.q = "";
  if ($("state")) $("state").value = "";
  if ($("district")) $("district").value = "";
  if ($("query")) $("query").value = "";
  if ($("explore-q")) $("explore-q").value = "";
  fitPointLock = false;
  fitPointCooldownUntil = 0;
  resetFitCycle();
  clearStateHighlight();
  syncClearSelectionButton();
  if ($("context-label")) $("context-label").textContent = "All of India";
  syncMappedCountLabel();
  if (!$("map-coordinates")?.textContent) setMapCoordinates("Map ready");
  syncWorkbenchChrome();
  state.offset = 0;
  state.fit = true;
  if (reload) load();
  else {
    drawMap();
    fitIndiaReference();
  }
}
function clearMapSelection({ reload = true } = {}) {
  exploreIndiaAgain({ reload });
}
function applyPortalNextUrl() {
  if (!portalNext()) return;
  const params = new URLSearchParams(location.search);
  const stateName = (params.get("state") || "").trim();
  const districtName = (params.get("district") || "").trim();
  const year = (params.get("year") || "").trim();
  const q = (params.get("q") || "").trim();
  const crops = (params.get("crops") || params.get("crop") || "").split(",").map((s) => s.trim()).filter(Boolean);
  const mode = params.get("mode");
  if (stateName) {
    filters.state = stateName;
    state.explore.listState = stateName;
    state.explore.showAllState = true;
  }
  if (stateName && districtName) {
    filters.district = districtName;
    state.coverageDistrict = districtName;
  }
  if (year) filters.year = year;
  if (q) {
    filters.q = q;
    state.explore.q = q;
    if ($("query")) $("query").value = q;
    if ($("explore-q")) $("explore-q").value = q;
  }
  if (crops.length) {
    filters.crops = [...new Set(crops)];
    filters.dataset = "food-grains";
    state.explore.task = "crops";
  }
  if (mode === "sites" || mode === "coverage") state.mapMode = mode;
}
function syncPortalNextUrl() {
  if (!portalNext()) return;
  const params = new URLSearchParams();
  if (filters.state) params.set("state", filters.state);
  if (filters.district) params.set("district", filters.district);
  if (filters.year) params.set("year", filters.year);
  if (filters.q) params.set("q", filters.q);
  const crops = selectedCrops();
  if (crops.length) params.set(crops.length === 1 ? "crop" : "crops", crops.join(","));
  if (state.mapMode === "sites") params.set("mode", "sites");
  const query = params.toString();
  const next = location.pathname + (query ? "?" + query : "") + location.hash;
  if (next !== location.pathname + location.search + location.hash)
    history.replaceState(null, "", next);
}
function syncFitButton() {
  const btn = $("map-fit");
  if (!btn) return;
  const cycle = state.fitCycle;
  const hasPoint = !!state.focusPoint;
  let label = "Fit state";
  let title = "Zoom to the selected state";
  let pressed = false;
  if (portalNext() && !activeFitState() && cycle !== "at-state") {
    label = "Fit India";
    title = "Fit the full India map";
  } else if (cycle === "at-state") {
    label = "Fit India";
    title = "Zoom out to the full India map";
    pressed = true;
  } else if (cycle === "at-india" && hasPoint) {
    label = "Fit point";
    title = "Return to the selected point on the state map";
    pressed = true;
  } else if (cycle === "at-point") {
    label = "Fit state";
    title = "Zoom to the selected state";
  }
  btn.setAttribute("aria-pressed", pressed ? "true" : "false");
  btn.title = title;
  btn.setAttribute("aria-label", label);
  btn.innerHTML = kubai("locate", 14) + label;
  syncClearSelectionButton();
}
function resetFitCycle() {
  state.fitCycle = "ready";
  syncFitButton();
}
function fitMap() {
  const name = activeFitState();
  const point = state.focusPoint;
  /* State → India */
  if (state.fitCycle === "at-state") {
    state.fitCycle = "at-india";
    clearFocusOverlay();
    clearStateHighlight();
    fitIndiaReference();
    syncFitButton();
    return;
  }
  /* India → selected data point */
  if (state.fitCycle === "at-india" && point) {
    state.fitCycle = "at-point";
    revealFocusPoint(point);
    syncFitButton();
    return;
  }
  /* Ready / after point / India with no pin → selected state */
  if (name && zoomToState(name)) {
    state.fitCycle = "at-state";
    clearFocusOverlay();
    syncFitButton();
    return;
  }
  state.fitCycle = "ready";
  clearFocusOverlay();
  clearStateHighlight();
  fitIndiaReference();
  syncFitButton();
}
function exploreCount(key) {
  return (
    state.summary?.counts?.find((c) => c.dataset_key === key) || {
      records: 0,
      mapped: 0,
    }
  );
}
function exploreCountLabel(count) {
  if (!count?.records) return "";
  const listed = count.records.toLocaleString("en-IN");
  const located = count.mapped.toLocaleString("en-IN");
  if (!count.mapped) return listed + " listed · none with a location";
  if (count.mapped < count.records)
    return located + " with a location · " + listed + " listed";
  return located + " with a location";
}
function ensureExplore() {
  const keys = (state.summary?.datasets || []).map((d) => d.key);
  if (!state.explore.ready && keys.length) {
    const first = keys.includes("food-grains")
      ? "food-grains"
      : keys.includes("agrivoltaics")
        ? "agrivoltaics"
        : keys[0] || "";
    state.explore.active = new Set(first ? [first] : []);
    state.explore.reading = first;
    state.explore.task =
      first === "food-grains"
        ? "crops"
        : first === "agrivoltaics"
          ? "infra"
          : "";
    if (first === "food-grains") {
      state.hiddenLayers = new Set(keys.filter((key) => key !== "food-grains"));
    }
    state.explore.ready = true;
  }
  for (const key of [...state.explore.active])
    if (!keys.includes(key)) state.explore.active.delete(key);
  if (state.explore.reading && !keys.includes(state.explore.reading))
    state.explore.reading = [...state.explore.active][0] || "";
}
function cropYearOptions(selected) {
  const years = state.summary?.facets?.years || [];
  return (
    '<option value="">Any</option>' +
    years
      .map(
        (year) =>
          '<option value="' +
          e(year) +
          '"' +
          (year === selected ? " selected" : "") +
          ">" +
          e(year) +
          "</option>",
      )
      .join("")
  );
}
function paintCropPanel() {
  const panel = $("explore-crop-panel");
  if (!panel) return;
  const on = state.explore.task === "crops" || selectedCrops().length > 0;
  panel.hidden = !on;
  if (!on) {
    panel.innerHTML = "";
    return;
  }
  const crops = state.summary?.facets?.crops || [];
  const cropSet = new Set(crops);
  const selected = new Set(selectedCrops());
  const search = $("crop-search")?.value || "";
  const focusedChip = panel.contains(document.activeElement) ? document.activeElement.dataset.explore : null;
  const searchFocused = document.activeElement === $("crop-search");
  const used = new Set();
  const renderChip = (name) => {
    const active = selected.has(name);
    return (
      '<button type="button" class="iaa-check crop-chip' +
      (active ? " on" : "") +
      '" style="--crop:' +
      cropColor(name) +
      '" data-explore="crop:' +
      encodeURIComponent(name) +
      '" aria-pressed="' +
      (active ? "true" : "false") +
      '">' +
      cropIconBadge(name) +
      '<span class="crop-chip-label">' +
      e(name) +
      "</span></button>"
    );
  };
  let groupsHtml = "";
  if (crops.length) {
    for (const group of CROP_GROUPS) {
      const items = group.crops.filter((name) => cropSet.has(name));
      if (!items.length) continue;
      for (const name of items) used.add(name);
      groupsHtml +=
        '<div class="crop-group"><h4 class="crop-group-title">' +
        e(group.label) +
        '</h4><div class="explore-crop-grid" role="group" aria-label="' +
        e(group.label) +
        '">' +
        items.map(renderChip).join("") +
        "</div></div>";
    }
    const extras = crops.filter((name) => !used.has(name));
    if (extras.length) {
      groupsHtml +=
        '<div class="crop-group"><h4 class="crop-group-title">Other crops</h4><div class="explore-crop-grid" role="group" aria-label="Other crops">' +
        extras.map(renderChip).join("") +
        "</div></div>";
    }
  } else {
    groupsHtml = '<p class="small muted">Crop names load with food-grain records.</p>';
  }
  panel.innerHTML =
    '<div class="explore-crop-head"><strong>Crops' +
    (selected.size ? " (" + selected.size + ")" : "") +
    "</strong>" +
    (selected.size
      ? '<button type="button" class="quiet" data-explore="crops-clear">Clear</button>'
      : '<span class="small muted">Pick one or more</span>') +
    `</div><label class="crop-search">${kubai("search", 16)}<input type="search" id="crop-search" aria-label="Find a crop" placeholder="Find a crop…" value="${e(search)}"></label>
    <p id="crop-no-match" hidden>No matching crops</p><div class="explore-crop-groups">` +
    groupsHtml +
    '</div><div class="explore-year-range" role="group" aria-label="Year range">' +
    '<label>From<select id="crop-year-from">' +
    cropYearOptions(filters.yearFrom) +
    "</select></label>" +
    '<label>To<select id="crop-year-to">' +
    cropYearOptions(filters.yearTo) +
    "</select></label></div>";
  searchCropPanel();
  if (searchFocused) $("crop-search").focus({ preventScroll: true });
  const activeChip = panel.querySelector(".iaa-check.on:not([hidden])");
  const groupsWrap = panel.querySelector(".explore-crop-groups");
  if (activeChip && groupsWrap) {
    const top = activeChip.offsetTop - groupsWrap.offsetTop - 32;
    if (top > 0) groupsWrap.scrollTop = top;
  }
  if (focusedChip) {
    const chip = [...panel.querySelectorAll(".crop-chip")].find((b) => b.dataset.explore === focusedChip);
    chip?.focus({ preventScroll: true });
    if (chip && groupsWrap) groupsWrap.scrollTop = chip.offsetTop - groupsWrap.offsetTop - 36;
  }
  paintCropLegend();
}
function yearSortValue(year) {
  return Number(String(year).slice(0, 4)) || 0;
}
function periodYears() {
  const incoming = (state.summary?.facets?.years || [])
    .map((year) => String(year || "").trim())
    .filter(Boolean);
  const known = new Set(state.periodYears || []);
  for (const year of incoming) known.add(year);
  if (filters.year) known.add(filters.year);
  state.periodYears = [...known].sort(
    (a, b) => yearSortValue(a) - yearSortValue(b) || String(a).localeCompare(String(b)),
  );
  return state.periodYears;
}
function periodKind(year) {
  if (!year) return "All dated layers";
  if (/^\d{4}-\d{2}$/.test(year)) return "National food-grain estimate";
  return "State egg production";
}
function nationalFoodYear(year) {
  return /^\d{4}-\d{2}$/.test(String(year || ""));
}
function coveragePeriodDataset() {
  if (filters.dataset) return "";
  if (filters.year && !nationalFoodYear(filters.year)) return "egg-production";
  return "";
}
function periodNote() {
  if (filters.year && nationalFoodYear(filters.year))
    return (
      filters.year +
      " food-grain figures are national. Coverage colours the place records that have no year."
    );
  if (filters.year)
    return (
      filters.year +
      " colours state egg production. Undated sites and hubs stay on the map."
    );
  if (filters.season)
    return filters.season + " narrows national food-grain rows. Other layers stay on the map.";
  return "Undated sites and hubs stay on the map while you slide.";
}
function syncYearSlideLabel() {
  const label = $("year-slide-value");
  const slide = $("year-slide");
  const note = $("year-slide-note");
  const kind = $("year-slide-kind");
  if (label) label.textContent = filters.year || "All years";
  if (kind) kind.textContent = periodKind(filters.year);
  if (note) note.textContent = periodNote();
  if (slide) {
    slide.setAttribute("aria-valuetext", filters.year || "All years");
    slide.classList.toggle("is-all", !filters.year);
  }
  const allYears = $("explore-time")?.querySelector('[data-year=""]');
  if (allYears) allYears.classList.toggle("on", !filters.year);
}
function applyYearSlide(index) {
  const years = periodYears();
  const year = years[Number(index)] || "";
  if (!year || filters.year === year) {
    syncYearSlideLabel();
    return;
  }
  filters.year = year;
  filters.yearFrom = "";
  filters.yearTo = "";
  if ($("year")) $("year").value = filters.year;
  state.offset = 0;
  state.fit = true;
  syncYearSlideLabel();
  clearTimeout(state.explore.timeTimer);
  state.explore.timeTimer = setTimeout(() => load(), 180);
}
function paintTimeScrubber() {
  const box = $("explore-time");
  if (!box || !state.summary) return;
  if (box.contains(document.activeElement) && document.activeElement?.id === "year-slide")
    return;
  const years = periodYears();
  const seasons = (state.summary.facets?.seasons || [])
    .map((s) => String(s || "").trim())
    .filter(Boolean);
  if (!years.length && !seasons.length) {
    box.hidden = true;
    box.innerHTML = "";
    return;
  }
  box.hidden = false;
  const selectedIndex = filters.year
    ? Math.max(0, years.indexOf(filters.year))
    : Math.max(0, years.length - 1);
  let html =
    '<p class="inspire-section-label">Period<span>Year</span></p>';
  if (years.length) {
    html +=
      '<div class="year-slide">' +
      '<div class="year-slide-head">' +
      '<button type="button" class="time-chip' +
      (!filters.year ? " on" : "") +
      '" data-year="">All years</button>' +
      '<span class="year-slide-read"><strong id="year-slide-value">' +
      e(filters.year || "All years") +
      '</strong><small id="year-slide-kind">' +
      e(periodKind(filters.year)) +
      "</small></span></div>" +
      '<input id="year-slide" type="range" min="0" max="' +
      Math.max(0, years.length - 1) +
      '" step="1" value="' +
      selectedIndex +
      '" aria-label="Year" aria-valuetext="' +
      e(filters.year || "All years") +
      '"' +
      (!filters.year ? ' class="is-all"' : "") +
      " />" +
      '<div class="year-slide-ends"><span>' +
      e(years[0]) +
      "</span><span>" +
      e(years[years.length - 1]) +
      '</span></div><p class="year-slide-note" id="year-slide-note">' +
      e(periodNote()) +
      "</p></div>";
  }
  if (seasons.length) {
    html += '<div class="time-scrub is-season">';
    html +=
      '<button type="button" class="time-chip' +
      (!filters.season ? " on" : "") +
      '" data-season="">All seasons</button>';
    for (const season of seasons) {
      html +=
        '<button type="button" class="time-chip' +
        (filters.season === season ? " on" : "") +
        '" data-season="' +
        e(season) +
        '">' +
        e(season) +
        "</button>";
    }
    html += "</div>";
  }
  box.innerHTML = html;
}
function paintInsights() {
  const box = $("explore-insights");
  if (!box || !state.summary) return;
  const gaps = [...(state.summary.gaps || [])];
  for (const count of state.summary.counts || []) {
    if (datasetHidden(count.dataset_key)) continue;
    if (count.records > 0 && !count.mapped) {
      const dsTitle = displayTitle(
        count.dataset_key,
        state.summary.datasets.find((d) => d.key === count.dataset_key)?.title,
      );
      gaps.push(
        dsTitle +
          ": " +
          Number(count.records).toLocaleString("en-IN") +
          (count.dataset_key === "food-grains"
            ? count.records === 1
              ? " record is a national total and stays listed without a map pin."
              : " records are national totals and stay listed without a map pin."
            : count.records === 1
              ? " record has no supplied coordinates and is placed at the district or state centre."
              : " records have no supplied coordinates and are placed at the district or state centre."),
      );
    }
  }
  const compareRows = [];
  const districtCompare =
    Boolean(filters.state) &&
    state.districtRollup &&
    state.districtRollupState === filters.state;
  if (districtCompare) {
    for (const row of state.districtRollup.values()) {
      const vis = visibleRollupRow(row);
      if (vis.area > 0 || vis.total > 0) compareRows.push(vis);
    }
    compareRows.sort((a, b) => b.area - a.area || b.total - a.total);
  } else if (state.coverageRollup?.size) {
    for (const row of state.coverageRollup.values()) {
      const vis = visibleRollupRow(row);
      if (vis.area > 0 || vis.total > 0) compareRows.push(vis);
    }
    compareRows.sort((a, b) => b.area - a.area || b.total - a.total);
  }
  const top = compareRows.slice(0, 8);
  const max = top[0]?.area || top[0]?.total || 1;
  const placeTotal = (state.summary.places || []).reduce(
    (sum, row) => sum + Number(row.total || 0),
    0,
  );
  const emptyFilter =
    Number(state.summary.total || 0) > 0 &&
    (Number(state.summary.mapped || 0) === 0 || placeTotal === 0);
  if (!gaps.length && !top.length && !emptyFilter) {
    box.hidden = true;
    box.innerHTML = "";
    return;
  }
  box.hidden = false;
  let html = "";
  if (emptyFilter && state.mapMode === "coverage") {
    html +=
      '<p class="small muted">' +
      (placeTotal
        ? "This period has no coordinates. Coverage still colours places by records listed there."
        : portalNext()
          ? "These figures are national, so Coverage has no state or district fills. Clear the crop, year, or season to colour places again."
          : "This period is a national estimate, so Coverage has no state or district fills. Clear the year or season to colour places again.") +
      "</p>";
  }
  if (top.length) {
    html +=
      '<p class="inspire-section-label">' +
      (districtCompare ? "Compare districts" : "Compare states") +
      "<span>By-place records in the current filters</span></p><div class=\"compare-bars\">";
    for (const row of top) {
      const value = row.area || row.total;
      const pct = Math.max(4, Math.round((value / max) * 100));
      html +=
        '<button type="button" class="compare-bar" data-explore="' +
        (districtCompare
          ? "district:" + encodeURIComponent(row.name)
          : "state:" + encodeURIComponent(row.name)) +
        '" aria-label="' +
        e(row.name + " — " + value.toLocaleString("en-IN")) +
        '"><span class="compare-bar-label" title="' +
        e(row.name) +
        '">' +
        e(row.name) +
        '</span><span class="compare-bar-track"><i style="width:' +
        pct +
        '%"></i></span><span class="compare-bar-value">' +
        value.toLocaleString("en-IN") +
        "</span></button>";
    }
    html += "</div>";
  } else if (state.mapMode === "coverage" && state.coverageLoading) {
    html += '<p class="small muted">Loading place coverage…</p>';
  }
  if (gaps.length) {
    html +=
      '<details class="gaps-panel"><summary>Coverage gaps</summary><ul>' +
      gaps.map((g) => "<li>" + e(g) + "</li>").join("") +
      "</ul></details>";
  }
  box.innerHTML = html;
}
function paintExploreChrome() {
  ensureExplore();
  const datasets = state.summary?.datasets || [];
  const byKey = (key) => datasets.find((d) => d.key === key);
  $("explore-tasks").innerHTML = EXPLORE_TASKS.filter((t) =>
    t.layers.some(byKey),
  )
    .map((t) => {
      const on = state.explore.task === t.id;
      return (
        '<button type="button" class="with-kubai' +
        (on ? " on" : "") +
        '" data-explore="task:' +
        t.id +
        '" aria-pressed="' +
        (on ? "true" : "false") +
        '">' +
        kubai(t.icon || "leaf", 15) +
        e(t.label) +
        "</button>"
      );
    })
    .join("");
  paintCropPanel();
  $("explore-layers").innerHTML = datasets
    .map((d) => {
      const on = state.explore.active.has(d.key);
      const em = exploreCountLabel(exploreCount(d.key));
      return (
        '<button type="button" class="iaa-check' +
        (on ? " on" : "") +
        '" data-explore="layer:' +
        e(d.key) +
        '" aria-pressed="' +
        (on ? "true" : "false") +
        '"><span class="box" aria-hidden="true"></span><span>' +
        e(displayTitle(d.key, d.title)) +
        "</span>" +
        (em ? "<em>" + e(em) + "</em>" : "") +
        "</button>"
      );
    })
    .join("");
  const active = [...state.explore.active];
  const reading = $("explore-reading");
  if (active.length > 1 && !state.explore.showAllState && state.explore.q.trim().length < 2) {
    reading.hidden = false;
    reading.innerHTML = active
      .map((key) => {
        const d = byKey(key);
        const on = key === state.explore.reading;
        return (
          '<button type="button" role="tab" aria-selected="' +
          (on ? "true" : "false") +
          '" class="' +
          (on ? "on" : "") +
          '" data-explore="read:' +
          e(key) +
          '">' +
          e(d ? displayTitle(d.key, d.title) : key) +
          "</button>"
        );
      })
      .join("");
  } else {
    reading.hidden = true;
    reading.innerHTML = "";
  }
}
function detailLines(row) {
  const lines = [
    ["State", row.state],
    ["District", row.district],
    ["Period", row.year],
  ];
  const skip = new Set([
    "latitude",
    "longitude",
    "state_name",
    "source_state",
    "source_district",
    "city",
    "city_town",
    "area_name",
    "year",
    "agricultural_year",
    "name",
    "project_name",
  ]);
  for (const [key, field] of Object.entries(row.raw || {})) {
    if (!field || skip.has(key) || String(key).startsWith("unnamed_")) continue;
    lines.push([detailFactLabel(key), field]);
    if (lines.length >= 8) break;
  }
  return lines.filter((pair) => pair[1]);
}
function detailHtml(row) {
  return (
    '<div class="inspire-detail">' +
    detailLines(row)
      .map(
        (pair) =>
          "<p><span>" + e(pair[0]) + "</span><b>" + e(detailFactValue(pair[1])) + "</b></p>",
      )
      .join("") +
    '<div class="actions"><button type="button" data-open="' +
    e(row.id) +
    '">View source record</button>' +
    (recordHasLocation(row)
      ? '<button type="button" class="quiet" data-locate="' +
        e(row.id) +
        '">Nearby records</button>'
      : "") +
    "</div></div>"
  );
}
function browseRecords(title, counts, params, back = "") {
  const datasetTitle = (key) => displayTitle(key, state.summary.datasets.find((d) => d.key === key)?.title);
  return renderRecords($("explore-dynamic"), {
    title, counts, params, back, datasetTitle,
    mark: (key) => `<span class="record-symbol" style="--mark:${pinColor(key)}">${pinMark(key, 19)}</span>`,
    cropIcon: cropIconBadge,
    detail: detailHtml,
    select: focusExploreRecord,
  });
}
/** Drill-down chrome: leave the state list behind; one clear way back. */
function exploreBackToStates(label = "All states") {
  const backState = filters.district ? filters.state || "" : "";
  return (
    '<button type="button" class="inspire-back" data-explore="state:' +
    encodeURIComponent(backState) +
    '">' +
    "<span aria-hidden=\"true\">←</span> " +
    e(label) +
    "</button>"
  );
}
function paintLayer(key, facet, params) {
  const dataset = state.summary.datasets.find((x) => x.key === key);
  const count = facet.counts.find((x) => x.dataset_key === key);
  const states = facet.facets?.states || [];
  const picked = state.explore.listState || filters.state;
  if (states.length <= 1 || !count || count.records <= 18 || picked) {
    return browseRecords(picked || "All states", count ? [count] : [], params, picked ? exploreBackToStates() : "");
  }
  const totals = new Map(facet.places.map((row) => [row.name, row.total]));
  $("explore-dynamic").innerHTML = `
    <p class="inspire-stats"><b>${count.records.toLocaleString("en-IN")}</b> ${e(dataset?.title || "records")}</p>
    <p class="small muted">Choose a state to explore its records.</p>
    <div class="inspire-list">${states.map((name) => `
      <button type="button" class="inspire-row state-choice" data-explore="state:${encodeURIComponent(name)}">
        ${kubai("map-pin", 16)}<strong>${e(name)}</strong>
        <small>${totals.get(name)?.toLocaleString("en-IN") || ""}</small>
      </button>`).join("")}</div>`;
  document.dispatchEvent(new CustomEvent("atlas:list-updated"));
}
function ensureReadingHasRecords() {
  const counts = state.summary?.counts || [];
  const current = counts.find((row) => row.dataset_key === state.explore.reading);
  if (current?.records && !state.hiddenLayers.has(state.explore.reading)) return;
  const next = counts.find(
    (row) => row.records > 0 && !state.hiddenLayers.has(row.dataset_key),
  );
  if (!next) return;
  state.explore.reading = next.dataset_key;
  state.explore.active.add(next.dataset_key);
}
async function refreshExplore() {
  if (!$("explore-dynamic") || !state.summary) return;
  ensureReadingHasRecords();
  paintExploreChrome();
  const generation = ++state.explore.generation;
  const q = state.explore.q.trim();
  const box = $("explore-dynamic");
  const stateName = state.explore.listState || filters.state;
  if (
    state.explore.showAllState &&
    (stateName || filters.district) &&
    q.length < 2
  ) {
    box.innerHTML = '<p class="inspire-empty">Loading the source records…</p>';
    try {
      await paintAllForState(stateName, generation);
    } catch (error) {
      if (generation !== state.explore.generation) return;
      box.innerHTML =
        '<p class="inspire-empty">' +
        e(recordsErrorMessage(error)) +
        "</p>";
    }
    return;
  }
  if (!state.explore.reading && q.length < 2) {
    box.innerHTML =
      '<p class="inspire-empty">Choose a task, or open More layers.</p>';
    return;
  }
  box.innerHTML = '<p class="inspire-empty">Loading the source records…</p>';
  try {
    const searching = q.length >= 2;
    const reading = state.explore.reading;
    const params = filterParams({
      dataset: searching ? filters.dataset : reading,
      state: state.explore.listState || filters.state, q: searching ? q : "",
    });
    const facet = await api("summary", params);
    if (generation !== state.explore.generation) return;
    if (searching) await browseRecords(`Results for “${q}”`, facet.counts, params);
    else await paintLayer(reading, facet, params);
  } catch (error) {
    if (generation !== state.explore.generation) return;
    box.innerHTML =
      '<p class="inspire-empty">' +
        e(recordsErrorMessage(error)) +
      "</p>";
  }
}
function areaFilters(name) {
  const query = filterParams({
    dataset: undefined,
    state: undefined,
    district: undefined,
    q: undefined,
  });
  if (name) query.state = name;
  if (filters.district) query.district = filters.district;
  return query;
}
/** Highlight a list record on the map, or explain when it has no coordinates. */
function focusExploreRecord(row) {
  if (selectionMarker) {
    map.removeLayer(selectionMarker);
    selectionMarker = null;
  }
  if (focusExploreRecord._openPopup) {
    map.off("moveend", focusExploreRecord._openPopup);
    focusExploreRecord._openPopup = null;
  }
  if (!row) {
    state.focusPoint = null;
    state.pin = null;
    syncFitButton();
    syncMappedCountLabel();
    return;
  }
  if (row.latitude != null && row.longitude != null) {
    /* List picks should always move the map, even after Fit-point lock. */
    fitPointLock = false;
    fitPointCooldownUntil = 0;
    placeSelectionPin(row, row.latitude, row.longitude, {
      openPopup: false,
      autoPan: false,
    });
    const point = L.latLng(row.latitude, row.longitude);
    const zoom = Math.min(
      Math.max(map.getZoom() || 6, MAP_STATE_MAX_ZOOM + 1.5, 8),
      MAP_PIN_ZOOM,
    );
    const openCard = () => {
      focusExploreRecord._openPopup = null;
      if (!selectionMarker || !map.hasLayer(selectionMarker)) return;
      selectionMarker.setPopupContent(pinCard(row));
      selectionMarker.openPopup();
    };
    focusExploreRecord._openPopup = openCard;
    map.once("moveend", openCard);
    map.setView(point, zoom, { animate: mapMotion(), duration: 0.28 });
    /* If the camera does not move, moveend may not fire — open the card anyway. */
    clearTimeout(focusExploreRecord._popupFallback);
    focusExploreRecord._popupFallback = setTimeout(() => {
      if (focusExploreRecord._openPopup) {
        map.off("moveend", focusExploreRecord._openPopup);
        openCard();
      }
    }, 700);
    setMapCoordinates(
      Number(row.latitude).toFixed(4) +
        "°, " +
        Number(row.longitude).toFixed(4) +
        "°",
    );
    syncClearSelectionButton();
    return;
  }
  state.focusPoint = null;
  state.pin = null;
  syncClearSelectionButton();
  setMapCoordinates(
    "No coordinates — showing the state" +
      (row.state ? " (" + row.state + ")" : ""),
  );
  if (row.state) {
    paintHighlight(shapeFor(row.state));
    if (state.mapMode !== "coverage") ensureZoomToState(row.state, 4);
  }
  const shell = $("map-shell");
  if (shell) {
    shell.classList.remove("map-no-location");
    void shell.offsetWidth;
    shell.classList.add("map-no-location");
    clearTimeout(focusExploreRecord._pulse);
    focusExploreRecord._pulse = setTimeout(
      () => shell.classList.remove("map-no-location"),
      900,
    );
  }
}
async function paintAllForState(name, generation) {
  const params = areaFilters(name);
  const loaded = filterParams();
  const summary =
    state.summary && JSON.stringify(params) === JSON.stringify(loaded)
      ? state.summary
      : await api("summary", params);
  if (generation !== state.explore.generation) return;
  const visibleKeys = visibleDatasetKeys();
  const counts = (summary.counts || []).filter(
    (row) =>
      row.records > 0 && (!visibleKeys || visibleKeys.has(row.dataset_key)),
  );
  const place = [filters.district, name].filter(Boolean).join(", ");
  return browseRecords(
    place, counts, params,
    exploreBackToStates(filters.district ? "All areas" : "All states"),
  );
}
function restoreMapModeAfterSearch() {
  if (searchShowsAllLayers() || !state.mapModeBeforeSearch) return false;
  const restore = state.mapModeBeforeSearch;
  state.mapModeBeforeSearch = "";
  if (state.mapMode === restore) return false;
  state.mapMode = restore;
  syncMapModeButtons();
  syncPortalNextUrl();
  return true;
}
function featuresFilterKey() {
  return JSON.stringify(filterParams());
}
async function ensureMapFeatures() {
  const key = featuresFilterKey();
  if (state.pointsKey === key) return state.points || [];
  const payload = await api("features", filterParams());
  if (featuresFilterKey() !== key) return state.points || [];
  state.points = payload.features || [];
  state.pointsKey = key;
  return state.points;
}
async function load() {
  const generation = ++state.request;
  notice.hidden = true;
  $("status").textContent = "Fetching backend records…";
  restoreMapModeAfterSearch();
  try {
    const featureKey = featuresFilterKey();
    /* Coverage can colour places from the summary. Pins wait until Sites, a search, or a drilled state needs them. */
    const needFeaturesNow =
      state.mapMode === "sites" || Boolean(filters.q || state.pin);
    const wantStatePins = Boolean(filters.state || filters.district);
    const featuresRequest =
      needFeaturesNow || wantStatePins
        ? api("features", filterParams())
        : null;
    const [summary, page, features] = await Promise.all([
      api("summary", filterParams()),
      api("records", filterParams({ limit: 50, offset: state.offset })),
      needFeaturesNow ? featuresRequest : Promise.resolve(null),
    ]);
    if (generation !== state.request) return;
    if (!needFeaturesNow && featuresRequest) {
      featuresRequest
        .then((payload) => {
          if (generation !== state.request || featuresFilterKey() !== featureKey)
            return;
          state.points = payload.features || [];
          state.pointsKey = featureKey;
          if (state.mapMode === "sites" || filters.state || filters.district)
            drawMap();
        })
        .catch(() => {});
    }
    state.summary = summary;
    state.coverageSummaryKey = coverageFilterKey();
    state.summaryDistrictKey = coverageFilterKey();
    ensureExplore();
    /* A #projects link should open the agrivoltaic list, the same as the tab. */
    if (state.view === "projects" && !filters.dataset) {
      const projectKey =
        summary.datasets?.find((d) => d.theme === "Projects")?.key || "";
      if (projectKey) {
        filters.dataset = projectKey;
        filters.crop = "";
        filters.crops = [];
        return load();
      }
    }
    /* Keep India coverage cache when only drilling state/district. */
    state.districtRollup = null;
    state.districtRollupState = "";
    if (!filters.district) state.coverageDistrict = "";
    if (state.coverageFilterKey !== coverageFilterKey()) {
      state.districtRollupCache = new Map();
      state.cropHighlight = state.cropHighlightLocked = null;
      state.coverageRollup = null;
      state.coverageInflight = null;
      state.coverageToken += 1;
      state.coverageFilterKey = coverageFilterKey();
    }
    $("context-label").textContent =
      filters.district || filters.state
        ? [filters.district, filters.state].filter(Boolean).join(", ")
        : filters.q
          ? "Search: " + filters.q
          : state.pin
            ? "Selected map point · " +
              state.pin.lat.toFixed(4) +
              ", " +
              state.pin.lng.toFixed(4)
            : "All of India";
    if (needFeaturesNow) {
      state.points = features?.features || [];
      state.pointsKey = featureKey;
    } else if (state.pointsKey !== featureKey) {
      state.points = [];
      state.pointsKey = "";
    }
    state.page = page;
    if (state.pin)
      setMapCoordinates(
        state.pin.lat.toFixed(2) + "°, " + state.pin.lng.toFixed(2) + "°",
        state.pin.lat.toFixed(4) + "°, " + state.pin.lng.toFixed(4) + "°",
      );
    syncFacets();
    if (state.mapMode === "coverage") {
      await ensureCoverageRollup();
      if (filters.state) await ensureDistrictRollup(filters.state);
    }
    if (filters.district) state.coverageDistrict = filters.district;
    if (state.mapMode === "sites" || filters.state) await ensureApproxPoints();
    if (generation !== state.request) return;
    if (
      state.mapMode === "coverage" &&
      (!state.coverageRollup?.size ||
        state.coverageFilterKey !== coverageFilterKey())
    ) {
      await ensureCoverageRollup();
      if (filters.state) await ensureDistrictRollup(filters.state);
      if (generation !== state.request) return;
    }
    if (state.mapMode === "sites" && state.view !== "projects") {
      const reloaded = await revealMappedLayersForSites();
      if (reloaded || generation !== state.request) return;
    }
    drawMap();
    syncClearSelectionButton();
    document.body.classList.add("is-ready");
    afterCamera(() => {
      requestAnimationFrame(() => {
        if (generation !== state.request) return;
        map.invalidateSize({ pan: false });
        if (!filters.state && !filters.district && !state.pin && !filters.q)
          fitIndiaReference();
        else if (filters.q && !filters.state && !filters.district && !state.pin)
          fitMappedSearch();
        else if (filters.state && !filters.district && !state.pin)
          ensureZoomToState(filters.state, 3);
      });
    });
    await refreshExplore();
    paintTimeScrubber();
    paintInsights();
    syncMappedCountLabel();
    syncPortalNextUrl();
    syncExploreLead();
    if (state.view !== "home") syncWorkbenchChrome();
    await render(generation);
    if (portalNext() && (filters.q || filters.district) && $("panel")) {
      state.explore.searchScroll = Boolean(filters.q);
      revealPanelBlock($("explore-dynamic"));
    } else if (portalNext() && state.explore.searchScroll && $("panel") && !filters.q) {
      state.explore.searchScroll = false;
      $("panel").scrollTop = 0;
    }
    if (filters.q && !filters.state && !filters.district && !state.pin) {
      fitMappedSearch();
      setTimeout(() => {
        if (filters.q && !filters.state && !filters.district && !state.pin)
          fitMappedSearch();
      }, 360);
    }
  } catch (error) {
    if (generation !== state.request) return;
    markers.clearLayers();
    state.page = null;
    const exploreBox = $("explore-dynamic");
    if (exploreBox)
      exploreBox.innerHTML =
        '<p class="inspire-empty">' +
        e(recordsErrorMessage(error)) +
        "</p>";
    content.innerHTML =
      heading(
        "WP1",
        "Unable to load records",
        /too many requests/i.test(error?.message || "")
          ? "The atlas paused after too many requests. Wait a minute, then refresh."
          : "The dashboard does not substitute sample values when an API request fails.",
      ) +
      empty(
        /too many requests/i.test(error?.message || "")
          ? "Wait a minute, then use Refresh data."
          : "Run npm run setup with your database connection, then use Refresh data.",
      );
    showError(error);
  } finally {
    if (generation === state.request) $("crop-legend").removeAttribute("aria-busy");
  }
}
function sourceLine(row) {
  const place =
    [row.district, row.state].filter(Boolean).join(", ") || "Area not supplied";
  return (
    '<p class="muted source-line"><span class="source-place">' +
    e(place) +
    "</span></p>"
  );
}
function card(row) {
  return (
    '<article class="card record-card">' +
    (state.view === "projects"
      ? ""
      : '<span class="badge">' + e(row.dataset_title) + "</span>") +
    "<h3>" +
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
          e(
            {
              status: "Status",
              capacity_mw: "Capacity",
              year: "Year",
              agricultural_year: "Year",
              crop_name: "Crop",
              total_production_lakh: "Production",
              location_accuracy: "Location",
            }[k] || detailFactLabel(k),
          ) +
          "</small>" +
          e(v) +
          (k === "capacity_mw" ? " MW" : "") +
          "</div>",
      )
      .join("") +
    '</div><div class="actions"><button class="quiet" data-open="' +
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
    fields.map((k) => "<th>" + e(detailFactLabel(k)) + "</th>").join("") +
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
  /* A later record reload must not rebuild the planner and wipe typed values. */
  if (state.view === "shading" && $("shading-form")) return;
  const s = state.summary,
    p = state.page;
  if (state.view === "home") {
    content.innerHTML =
      heading(
        "Location",
        filters.district || filters.state || "India",
        "Search on the Map, or choose a state and district.",
      ) +
      '<button class="location-picker" data-action="choose"><span>State / district</span><strong>' +
      e(
        [filters.district, filters.state].filter(Boolean).join(", ") ||
          "Choose a location",
      ) +
      '</strong><b aria-hidden="true">⌄</b></button><div class="sheet-section-title">Information at this location</div>' +
      locationSections(s.counts, s.datasets) +
      '<div class="sheet-note">' +
      e(s.reviewStatus) +
      '</div><div class="sheet-links"><button class="quiet" data-goto="catalogue">Sources & coverage</button><button class="quiet" data-goto="explore">All source records</button></div>';
  }
  if (["explore", "projects"].includes(state.view)) {
    const ep = new URLSearchParams();
    if (filters.dataset) ep.set("dataset", filters.dataset);
    if (filters.state) ep.set("state", filters.state);
    if (filters.district) ep.set("district", filters.district);
    if (filters.year) ep.set("year", filters.year);
    if (filters.q) ep.set("q", filters.q);
    if (filters.crops?.length) ep.set("crops", filters.crops.join(","));
    if (filters.season) ep.set("season", filters.season);
    const exportHref =
      "/api/v1/wp1/dashboard/export" + (ep.toString() ? "?" + ep.toString() : "");
    content.innerHTML =
      heading(
        state.view === "projects" ? "Projects" : "Records",
        title(),
        "Filter by place and period.",
      ) +
      '<div class="registry-bar"><span class="registry-count">' +
      p.total.toLocaleString("en-IN") +
      (p.total === 1 ? ' matching record</span>' : ' matching records</span>') +
      '<div class="registry-actions"><a class="quiet" href="' +
      e(exportHref) +
      '" download="iaalliance-current-view.csv">Export CSV</a><button class="quiet" data-action="choose">Filter</button></div></div>' +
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
      ' shown here; use All source records for pagination.</p></details><div class="sheet-links"><button class="quiet" data-goto="explore">All source records</button><button data-goto="shading">Try a layout here</button></div>';
  }
  if (state.view === "compare") {
    content.innerHTML = heading(
      "Compare",
      "Source-by-source comparison",
      "Select two to four records in Projects or on the Map. Units and periods remain visible.",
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
      '</p><button id="clear-compare" class="quiet">Clear comparison</button><div class="compare-stack">' +
      result.items
        .map(
          (r) =>
            '<article class="compare-card"><h2>' +
            e(r.name) +
            '</h2><p class="sub">' +
            e(r.dataset_title) +
            '</p><button class="quiet" data-open="' +
            e(r.id) +
            '">Details</button><dl>' +
            fields
              .map(
                (k) =>
                  "<div><dt>" +
                  e(detailFactLabel(k)) +
                  "</dt><dd>" +
                  e(detailFactValue(r.raw[k])) +
                  "</dd></div>",
              )
              .join("") +
            "</dl></article>",
        )
        .join("") +
      "</div>";
  }
  if (state.view === "knowledge") {
    content.innerHTML =
      heading(
        "Learn",
        "Solar and farming, explained simply",
        "Open a question to understand the basics, then search a place on the map.",
      ) +
      '<div class="learning-list"><details open><summary>What is agrivoltaics?</summary><p>It means using the same land for agriculture and solar electricity. The design needs to leave enough room and suitable light for the intended farming activity.</p></details><details><summary>What does the map show?</summary><p>Coverage colours a place by records listed there, including rows without coordinates. Sites shows pins only where coordinates were supplied. A missing pin does not mean a facility does not exist.</p></details><details><summary>What do panel height and spacing change?</summary><p>They affect the space below and between panels, and how shadows fall. Use “Try a solar layout” to explore the geometry using your own inputs.</p></details><details><summary>Does more shade mean better crops?</summary><p>Not automatically. Crop response depends on the crop, local weather, water and the design. This portal does not invent crop-yield predictions from a shading diagram.</p></details><details><summary>Where does the information come from?</summary>' +
      s.datasets
        .map(
          (d) =>
            "<p><strong>" +
            e(displayTitle(d.key, d.title)) +
            '</strong><br><span class="sub">' +
            e(d.note) +
            "</span></p>",
        )
        .join("") +
      '<button class="quiet" data-goto="catalogue">View data and sources</button></details><details><summary>Are policies and publications available?</summary><p>No policy or publication documents were included in the current source upload. Source notes remain available in the data catalogue.</p></details></div><button data-goto="home">Open the map</button>';
  }
  if (state.view === "shading") {
    content.innerHTML =
      heading(
        "Plan layout",
        "Panel spacing and shade",
        "Enter a value. The panel and shadow update.",
      ) +
      '<form id="shading-form" class="planner">' +
      '<fieldset class="planner-group"><legend>Array</legend>' +
      [
        ["height", "Lower edge height", "m", "0.1", "100", "0.1", "8", "0.1", "2"],
        ["width", "Panel width", "m", "0.1", "100", "0.1", "6", "0.1", "1"],
        ["pitch", "Row spacing", "m", "0.1", "1000", "0.1", "16", "0.1", "6"],
        ["tilt", "Panel tilt", "°", "0", "90", "0", "90", "1", "25"],
      ]
        .map(
          ([key, name, unit, min, max, slideMin, slideMax, step, value]) =>
            '<label><span class="planner-label">' +
            e(name) +
            '</span><span class="planner-field"><input required type="number" inputmode="decimal" autocomplete="off" step="any" min="' +
            min +
            '" max="' +
            max +
            '" name="' +
            key +
            '" value="' +
            value +
            '" aria-label="' +
            e(name) +
            '"><span class="planner-unit" aria-hidden="true">' +
            e(unit) +
            '</span></span><input class="planner-range" type="range" min="' +
            slideMin +
            '" max="' +
            slideMax +
            '" step="' +
            step +
            '" value="' +
            value +
            '" data-for="' +
            key +
            '" aria-label="' +
            e(name) +
            '"></label>',
        )
        .join("") +
      '</fieldset><fieldset class="planner-group"><legend>Sun</legend>' +
      '<label><span class="planner-label">Sun elevation</span><span class="planner-field"><input required type="number" inputmode="decimal" autocomplete="off" step="any" min="0" max="90" name="sunElevation" value="50" aria-label="Sun elevation"><span class="planner-unit" aria-hidden="true">°</span></span><input class="planner-range" type="range" min="1" max="90" step="1" value="50" data-for="sunElevation" aria-label="Sun elevation"></label>' +
      '</fieldset></form>' +
      '<div id="shading-result" class="planner-result" aria-live="polite"><div class="planner-live"><dl><div><dt>Shadow length</dt><dd id="shade-length">—</dd></div><div><dt>Shadow share</dt><dd id="shade-share">—</dd></div></dl><div class="bar"><span id="shade-bar"></span></div></div><div id="array-illustration"></div><p class="muted" id="shade-notice">Calculating the default layout…</p></div>' +
      '<p class="planner-note">Uses the sun elevation you enter. Weather and soil temperature are not part of this calculation.</p>';
    void updateShading();
    syncShadeDock();
  }
}
async function selectView(view) {
  const previous = state.view;
  /* Returning to the map drops a dataset lock, and keeps the chosen period. */
  if (["home", "district"].includes(view)) {
    filters.dataset = "";
    if (previous !== view) clearPinSelection();
  }
  state.view = view;
  state.offset = 0;
  /* Leaving Explore docks the map — float is only for reading long panels. */
  if (previous !== view) dockMap();
  document.querySelectorAll("#tabs button").forEach((b) => {
    const on = b.dataset.view === view;
    b.classList.toggle("active", on);
    if (on) revealTab(b);
  });
  if (view === "projects") {
    if (previous !== "projects") state.mapModeBeforeProjects = state.mapMode;
    state.mapMode = "sites";
    syncMapModeButtons();
    filters.dataset =
      state.summary?.datasets.find((d) => d.theme === "Projects")?.key || "";
    filters.crop = "";
    filters.crops = [];
    filters.season = "";
    filters.unit = "";
  } else if (previous === "projects") {
    /* Projects auto-scopes the map to agrivoltaics — drop that lock when leaving. */
    filters.dataset = "";
    if (state.mapModeBeforeProjects) {
      state.mapMode = state.mapModeBeforeProjects;
      state.mapModeBeforeProjects = "";
      syncMapModeButtons();
    }
    state.coverageRollup = null;
    state.coverageFilterKey = "";
    state.coverageSummaryKey = "";
    state.coverageInflight = null;
    state.coverageToken += 1;
  }
  history.replaceState(
    null,
    "",
    portalNext()
      ? location.pathname + location.search + "#" + view
      : "#" + view,
  );
  if (!$("filter-drawer").hidden) toggleFilters(false);
  if ($("panel")) $("panel").scrollTop = 0;
  if (content) content.scrollTop = 0;
  if ($("explore-shell")) $("explore-shell").hidden = view !== "home";
  if (content) content.hidden = view === "home";
  /* Paint the chosen panel before the record reload, so the tab and the page match. */
  if (content && view !== "home" && state.summary) {
    if (view === "shading" || view === "knowledge") void render();
    else if (view === "projects")
      content.innerHTML = heading(
        "Projects",
        "Agrivoltaic sites",
        "Loading agrivoltaic sites…",
      );
    else if (view === "compare")
      content.innerHTML = heading(
        "Compare",
        "Source-by-source comparison",
        state.selected.size >= 2
          ? "Loading the selected records…"
          : "Select two to four records in Projects or on the Map.",
      );
  }
  syncWorkbenchChrome();
  document.dispatchEvent(
    new CustomEvent("atlas:view-changed", {
      detail: { from: previous, to: view },
    }),
  );
  map.invalidateSize();
  await load();
  if (
    portalNext() &&
    typeof matchMedia === "function" &&
    matchMedia("(max-width: 700px)").matches &&
    !filters.state &&
    !filters.district &&
    !filters.q &&
    !state.pin
  ) {
    map.invalidateSize({ pan: false });
    fitIndiaReference();
    /* The phone map changes height with the view. Refit once that size has settled. */
    requestAnimationFrame(() => {
      map.invalidateSize({ pan: false });
      if (
        !filters.state &&
        !filters.district &&
        !filters.q &&
        !state.pin &&
        state.fitCycle !== "at-state" &&
        state.fitCycle !== "at-point"
      )
        fitIndiaReference();
    });
  }
}
let detailMap = null;
function clearDetailMap() {
  if (!detailMap) return;
  try {
    detailMap.remove();
  } catch {
    /* Container may already have been replaced via innerHTML. */
  }
  detailMap = null;
}
const DETAIL_LABELS = {
  "dist code": "District code",
  "district code": "District code",
  "state code": "State code",
  "is demo": "Demo",
  "city town": "City / town",
  "state name": "State",
  year: "Year",
  code: "Code",
  status: "Status",
};
/** Readable sentence-case label for a source field on the record card. */
function detailFactLabel(key) {
  let text = String(key).replace(/_/g, " ").replace(/\s+/g, " ").trim().toLowerCase();
  if (DETAIL_LABELS[text]) return DETAIL_LABELS[text];
  if (/\blakh$/.test(text)) text = text.replace(/\s*lakh$/, " (lakh)");
  if (/\bha$/.test(text)) text = text.replace(/\s*ha$/, " (ha)");
  if (/\bkv$/.test(text)) text = text.replace(/\s*kv$/, " (kV)");
  if (/\bmva$/.test(text)) text = text.replace(/\s*mva$/, " (MVA)");
  if (/\bmwp$/.test(text)) text = text.replace(/\s*mwp$/, " (MWp)");
  if (/\bmw$/.test(text)) text = text.replace(/\s*mw$/, " (MW)");
  if (/\bpct$/.test(text)) text = text.replace(/\s*pct$/, " (%)");
  text = text
    .replace(/\bdiscom\b/g, "DISCOM")
    .replace(/\bkv\b/g, "kV")
    .replace(/\bmva\b/g, "MVA")
    .replace(/\bmwp\b/g, "MWp")
    .replace(/\bmw\b/g, "MW")
    .replace(/\bac\b/g, "AC")
    .replace(/\bdc\b/g, "DC");
  return text.charAt(0).toUpperCase() + text.slice(1);
}
/** Yes/No for source booleans; otherwise the usual display value. */
function detailFactValue(item) {
  if (item === true || item === false) return item ? "Yes" : "No";
  const raw = String(item ?? "").trim();
  if (/^(true|false)$/i.test(raw)) return /^true$/i.test(raw) ? "Yes" : "No";
  return value(item);
}
/** Turn a stored quality note into a sentence, or drop an internal code. */
function readableQualityNote(note) {
  const text = String(note || "").trim();
  if (!text) return "";
  if (/^fixed_swapped_state_city$/i.test(text)) return "";
  if (/^fixed_state_typo:/i.test(text)) return "";
  if (/^baif_parent_site$/i.test(text)) return "Parent site in the BAIF group.";
  const linked = text.match(/^baif_sub_site_linked_to_(.+)$/i);
  if (linked) return "Linked to " + linked[1] + ".";
  if (/^Coordinate accuracy:\s*unknown$/i.test(text)) return "";
  if (/^Coordinate accuracy:\s*approximate$/i.test(text))
    return "Coordinates are approximate.";
  if (/^[a-z0-9]+(?:_[a-z0-9]+)+$/i.test(text)) return "";
  return text;
}
function readableQualityNotes(notes) {
  return (notes || []).map(readableQualityNote).filter(Boolean);
}
function detailRows(entries) {
  return (
    '<dl class="detail-rows">' +
    entries
      .filter(([, v]) => v !== "" && v !== null && v !== undefined)
      .map(
        ([key, item]) =>
          '<div class="detail-row"><dt>' +
          e(detailFactLabel(key)) +
          "</dt><dd>" +
          e(detailFactValue(item)) +
          "</dd></div>",
      )
      .join("") +
    "</dl>"
  );
}
function refreshDetailMapSize() {
  if (!detailMap) return;
  try {
    detailMap.invalidateSize({ animate: false });
  } catch {
    /* Map may have been cleared while a timer was pending. */
  }
}
function mountDetailMap(lat, lng, key) {
  const node = $("detail-map");
  if (!node) return;
  const latN = Number(lat);
  const lngN = Number(lng);
  if (!Number.isFinite(latN) || !Number.isFinite(lngN)) return;
  clearDetailMap();
  node.replaceChildren();
  delete node._leaflet_id;
  node.classList.add("is-ready");
  node.style.background = "#f4f1ea";
  detailMap = L.map(node, {
    center: [latN, lngN],
    zoom: 11,
    minZoom: 11,
    /* India street tiles stop at 17. Zoom 18 returns “Map data not yet available”. */
    maxZoom: 17,
    zoomControl: false,
    scrollWheelZoom: false,
    doubleClickZoom: true,
    touchZoom: true,
    boxZoom: false,
    attributionControl: false,
    dragging: true,
    keyboard: false,
  });
  L.tileLayer(
    "https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}",
    { maxZoom: 17, maxNativeZoom: 17, attribution: ESRI_ATTR },
  ).addTo(detailMap);
  const color = pinColor(key);
  L.circleMarker([latN, lngN], {
    radius: 14,
    color: "#fff",
    weight: 3,
    fillColor: color,
    fillOpacity: 0.92,
    interactive: false,
  }).addTo(detailMap);
  try {
    L.marker([latN, lngN], {
      icon: pinIcon(key, true),
      interactive: false,
    }).addTo(detailMap);
  } catch {
    /* Circle marker alone is enough if the pin icon fails. */
  }
  detailMap.on("zoomend", () => {
    if (!detailMap) return;
    detailMap.setView([latN, lngN], detailMap.getZoom(), { animate: false });
  });
  const bump = () => refreshDetailMapSize();
  bump();
  requestAnimationFrame(bump);
  setTimeout(bump, 100);
  setTimeout(bump, 400);
}
async function openRecord(id) {
  try {
    const row = await api("records/" + encodeURIComponent(id));
    const raw = row.raw || {};
    const skipKeys = new Set([
      "latitude",
      "longitude",
      "state",
      "state_name",
      "source_state",
      "district",
      "source_district",
      "city",
      "city_town",
      "area_name",
      "address",
      "village",
      "block",
      "taluka",
      "pin_code",
      "pincode",
      "postal_code",
      "name",
      "Name",
      "NAME",
      "filename",
      "source_row",
      "source file",
      "source row",
      /* Shown via quality_notes banner instead of a raw row. */
      "location_accuracy",
    ]);
    const status =
      raw.status || raw.Status || raw.STATUS || raw.general_condition || "";
    const facts = Object.entries(raw).filter(([key, item]) => {
      if (skipKeys.has(key)) return false;
      if (item === "" || item === null || item === undefined) return false;
      if (String(item).trim().toLowerCase() === String(row.name || "").trim().toLowerCase())
        return false;
      if (status && /^(status|general_condition)$/i.test(key)) return false;
      return true;
    });
    const place = [row.district, row.state].filter(Boolean).join(", ");
    const photoAlt = row.dataset_key === "agrivoltaics" ? "Agrivoltaic field" : "Agricultural place";
    const coords =
      row.latitude != null && row.longitude != null
        ? Number(row.latitude).toFixed(4) +
          "°, " +
          Number(row.longitude).toFixed(4) +
          "°"
        : "";
    $("record-content").innerHTML =
      '<article class="detail-sheet"><div class="detail-top"><img class="detail-photo" src="' +
      pinPhoto(row) +
      '" alt="' +
      e(photoAlt) +
      '" /><div class="detail-intro"><p class="detail-kicker">' +
      e(row.dataset_title || pinLabel(row.dataset_key)) +
      "</p><h1>" +
      e(row.name) +
      "</h1>" +
      (place ? '<p class="detail-place">' + e(place) + "</p>" : "") +
      (status
        ? '<p class="detail-status">' + e(value(status)) + "</p>"
        : "") +
      '<label class="detail-compare"><input type="checkbox" data-compare="' +
      e(row.id) +
      '" ' +
      (state.selected.has(row.id) ? "checked" : "") +
      "> Compare</label></div></div>" +
      (facts.length
        ? '<section class="detail-section">' +
          detailRows(facts.slice(0, 8)) +
          "</section>"
        : "") +
      readableQualityNotes(row.quality_notes)
        .slice(0, 2)
        .map((note) => '<p class="warning detail-note">' + e(note) + "</p>")
        .join("") +
      (row.latitude !== null
        ? '<div class="detail-map-block"><div id="detail-map" aria-label="Map of this record"></div>' +
          (coords
            ? '<p class="detail-coords">' + e(coords) + "</p>"
            : "") +
          '<div id="nearby-content"></div></div>'
        : readableQualityNotes(row.quality_notes).some((note) =>
              /coordinate|location|map/i.test(String(note)),
            )
          ? ""
          : '<p class="detail-note">Map location not supplied.</p>');
    if (!$("record-dialog").open) $("record-dialog").showModal();
    document.dispatchEvent(
      new CustomEvent("atlas:dialog-open", {
        detail: $("record-dialog"),
      }),
    );
    if (row.latitude !== null) {
      rememberFitPoint(row.latitude, row.longitude, row.id);
      const lat = row.latitude;
      const lng = row.longitude;
      const datasetKey = row.dataset_key;
      let painted = false;
      const paint = () => {
        if (painted && detailMap) {
          refreshDetailMapSize();
          return;
        }
        painted = true;
        mountDetailMap(lat, lng, datasetKey);
      };
      const dialog = $("record-dialog");
      const onSettled = () => {
        dialog?.removeEventListener("atlas:dialog-settled", onSettled);
        paint();
        refreshDetailMapSize();
      };
      dialog?.addEventListener("atlas:dialog-settled", onSettled);
      /* Fallback if motion kit does not fire settled (reduced motion / no anime). */
      setTimeout(onSettled, 420);
      if ($("map-shell").offsetParent) revealPoint(lat, lng);
      await nearby(lat, lng, "nearby-content", row.id);
      refreshDetailMapSize();
    } else clearDetailMap();
  } catch (error) {
    showError(error);
  }
}
async function nearby(lat, lng, target, currentId = "") {
  const result = await api("nearby", { lat, lng, radius: 50 });
  const items = (result.items || []).slice(0, 4);
  const radius = String(result.radiusKm ?? 50);
  const block = items.length
    ? '<div class="detail-nearby"><p class="detail-nearby-label">Nearby · ' +
      e(radius) +
      " km</p><ul>" +
      items
        .map((r) => {
          const current = Boolean(currentId) && r.id === currentId;
          return (
            '<li' +
            (current ? ' class="is-current"' : "") +
            ">" +
            (current
              ? '<span class="detail-nearby-name">' +
                e(r.name) +
                "<small>This record</small></span>"
              : '<button type="button" class="quiet" data-open="' +
                e(r.id) +
                '">' +
                e(r.name) +
                "</button>") +
            "<span>" +
            (current ? "Here" : Number(r.distance_km).toFixed(1) + " km") +
            "</span></li>"
          );
        })
        .join("") +
      "</ul></div>"
    : '<p class="muted">No other mapped records within ' +
      e(radius) +
      " km.</p>";
  if ($(target)) $(target).innerHTML = block;
}
map.on("click", async (event) => {
  try {
    const { lat, lng } = event.latlng.wrap();
    state.pin = { lat, lng };
    syncClearSelectionButton();
    setMapCoordinates(
      lat.toFixed(2) + "°, " + lng.toFixed(2) + "°",
      lat.toFixed(4) + "°, " + lng.toFixed(4) + "°",
    );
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
      '<div class="journey"><span>1 · Location selected</span><span class="current">2 · Nearby on the map</span></div><div id="point-nearby">Finding nearby records…</div>' +
      '<p class="actions"><button type="button" class="quiet with-kubai" data-action="explore-india">' +
      kubai("globe", 14) +
      "Explore India</button></p>";
    await nearby(lat, lng, "point-nearby");
  } catch (error) {
    showError(error);
  }
});
$("close-dialog").onclick = () => $("record-dialog").close();
$("record-dialog").addEventListener("close", clearDetailMap);
$("record-dialog").addEventListener("click", (event) => {
  if (event.target === $("record-dialog")) $("record-dialog").close();
});
$("tabs").onclick = (event) => {
  const b = event.target.closest("[data-view]");
  if (b) selectView(b.dataset.view);
};
$("search").onsubmit = (event) => {
  event.preventDefault();
  const q = $("query").value.trim();
  $("query").blur();
  state.explore.q = q;
  filters.q = q;
  state.explore.listState = "";
  clearFocusOverlay();
  state.pin = null;
  state.focusPoint = null;
  if (q.length >= 2) clearPlaceForSearch();
  state.offset = 0;
  state.fit = true;
  const box = $("explore-q");
  if (box) box.value = q;
  if ($("panel")) $("panel").scrollTop = 0;
  syncClearSelectionButton();
  if (state.view !== "home") selectView("home");
  else {
    load().then(() => {
      if (!portalNext() || filters.q.trim().length < 2) {
        if ($("panel")) $("panel").scrollTop = 0;
        return;
      }
      revealPanelBlock($("explore-dynamic"));
    });
  }
};
$("explore-q").addEventListener("input", () => {
  state.explore.q = $("explore-q").value;
  $("query").value = state.explore.q;
  filters.q = state.explore.q.trim();
  state.explore.listState = "";
  if (filters.q.length >= 2) clearPlaceForSearch();
  if (!filters.q) syncClearSelectionButton();
  clearTimeout(state.explore.timer);
  state.explore.timer = setTimeout(() => {
    state.offset = 0;
    state.fit = true;
    load();
  }, 280);
});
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
      filters.crops = [];
      filters.season = "";
      filters.unit = "";
    }
    if (key === "crop") filters.crops = [];
    if (key === "year" && filters.year) {
      filters.yearFrom = "";
      filters.yearTo = "";
    }
    if (key === "state") {
      state.explore.areaPick += 1;
      filters.district = "";
      state.explore.listState = $(key).value;
      state.explore.showAllState = Boolean($(key).value);
      resetFitCycle();
      document.body.classList.add("atlas-area-switching");
      document.dispatchEvent(
        new CustomEvent("atlas:state-switching", {
          detail: { state: $(key).value || "" },
        }),
      );
    }
    if (key === "district") {
      state.explore.areaPick += 1;
      state.explore.listState = filters.state;
      state.explore.showAllState = Boolean($(key).value || filters.state);
    }
    state.offset = 0;
    state.fit = true;
    const statePick = key === "state" ? $(key).value : "";
    const pickGen = state.explore.areaPick;
    load().then(() => {
      if (key !== "state" || pickGen !== state.explore.areaPick) return;
      if (statePick) {
        map.invalidateSize({ pan: false });
        ensureZoomToState(statePick);
      } else {
        clearStateHighlight();
        fitIndiaReference();
      }
    });
  };
$("reset").onclick = () => {
  for (const k in filters) filters[k] = k === "crops" ? [] : "";
  $("query").value = "";
  if ($("explore-q")) $("explore-q").value = "";
  state.offset = 0;
  state.fit = true;
  const keys = (state.summary?.datasets || []).map((d) => d.key);
  if (keys.includes("food-grains")) {
    state.hiddenLayers = new Set(keys.filter((k) => k !== "food-grains"));
    state.explore.active = new Set(["food-grains"]);
    state.explore.reading = "food-grains";
    state.explore.task = "crops";
  } else {
    state.hiddenLayers.clear();
    state.explore.task = "";
  }
  state.explore.q = "";
  state.explore.listState = "";
  state.explore.showAllState = false;
  state.sitesLayerRestore = null;
  clearMapSelection({ reload: true });
};
$("refresh").onclick = () => {
  clearApiCache();
  state.unlocatedRows = null;
  state.approxReady = false;
  state.districtRollupCache = new Map();
  load();
};
$("more-filters").onclick = () => {
  const extra = $("extra-filters");
  if (!extra) return;
  extra.hidden = !extra.hidden;
  $("more-filters").setAttribute("aria-expanded", extra.hidden ? "false" : "true");
  syncFocusLayoutMetrics();
  setTimeout(() => map.invalidateSize(), 0);
};
$("explore-more")?.addEventListener("toggle", () => {
  const details = $("explore-more");
  const summary = details?.querySelector("summary");
  if (summary) summary.setAttribute("aria-expanded", details.open ? "true" : "false");
});
$("map-fit").onclick = fitMap;
if ($("map-clear-selection"))
  $("map-clear-selection").onclick = () => clearPinSelection();
if ($("clear-location"))
  $("clear-location").onclick = () => exploreIndiaAgain({ reload: true });
$("map-toggle").onclick = () => setFloatingMap(!state.floating);
document.addEventListener("keydown", (event) => {
  if (event.key !== "Escape") return;
  if (!$("filter-drawer").hidden && !document.querySelector("dialog[open]")) {
    toggleFilters(false);
    $("change-location").focus();
    return;
  }
  /* While floating, Esc docks so the list returns beside the map. */
  if (state.floating) {
    try {
      map.closePopup();
    } catch {
      /* ignore */
    }
    dockMap();
    return;
  }
  const popupOpen =
    (typeof map.isPopupOpen === "function" && map.isPopupOpen()) ||
    !!document.querySelector("#map .leaflet-popup");
  if (popupOpen) map.closePopup();
});
let stackedMapBox = "";
new ResizeObserver(() => {
  map.invalidateSize({ pan: false });
  if (!portalNext()) return;
  const narrow =
    typeof matchMedia === "function" && matchMedia("(max-width: 900px)").matches;
  if (!narrow) {
    stackedMapBox = "";
    return;
  }
  const size = map.getSize();
  if (size.y < 80 || size.x < 80) {
    stackedMapBox = "";
    return;
  }
  const key = size.x + "x" + size.y;
  if (key === stackedMapBox) return;
  stackedMapBox = key;
  if (filters.district || filters.q || state.pin) return;
  if (filters.state && !state.pin) {
    ensureZoomToState(filters.state, 3);
    return;
  }
  if (state.fitCycle === "at-state" || state.fitCycle === "at-point") return;
  fitIndiaReference();
}).observe($("map-shell"));
syncFocusLayoutMetrics();
let floatUsedPhoneLayout = phoneFloatLayout();
window.addEventListener("resize", () => {
  syncFocusLayoutMetrics();
  const phone = phoneFloatLayout();
  if (state.floating && (phone || phone !== floatUsedPhoneLayout)) {
    placeDefaultFloatPip($("map-shell"));
    const hint = document.querySelector(".map-focus-hint");
    if (hint && portalNext()) {
      hint.textContent = phone
        ? "Map is floating. Use Dock map to return."
        : "Map is floating — this list has the full width for states and analysis. Drag or resize the map, or press Esc / Dock map to return.";
    }
    requestAnimationFrame(() => map.invalidateSize({ pan: false }));
  }
  floatUsedPhoneLayout = phone;
});
window.addEventListener("load", () => {
  syncFocusLayoutMetrics();
});
if (typeof ResizeObserver === "function") {
  const headerObserver = new ResizeObserver(() => syncFocusLayoutMetrics());
  for (const id of ["siteHeader", "tabs", "location-context"]) {
    const node = $(id);
    if (node) headerObserver.observe(node);
  }
}
/* Drag the floating map toolbar, then snap to a corner. */
$("map-toolbar").onpointerdown = (event) => {
  if (!state.floating || event.target.closest("button, a, input, select, summary"))
    return;
  event.preventDefault();
  const bar = $("map-toolbar");
  const shell = $("map-shell");
  syncFocusLayoutMetrics();
  ensureMapFocusSnap();
  const live = shell.getBoundingClientRect();
  const dx = event.clientX - live.left;
  const dy = event.clientY - live.top;
  document.body.classList.add("is-map-dragging");
  const move = (ev) => {
    const w = shell.offsetWidth;
    const h = shell.offsetHeight;
    const bottomPad = floatBottomClearance();
    const nextLeft = Math.max(0, Math.min(innerWidth - w, ev.clientX - dx));
    const nextTop = Math.max(
      0,
      Math.min(innerHeight - h - bottomPad + 16, ev.clientY - dy),
    );
    shell.style.right = "auto";
    shell.style.bottom = "auto";
    shell.style.left = nextLeft + "px";
    shell.style.top = nextTop + "px";
  };
  const stop = () => {
    document.body.classList.remove("is-map-dragging");
    snapMapShellToCorner(shell);
    bar.releasePointerCapture?.(event.pointerId);
    bar.removeEventListener("pointermove", move);
    bar.removeEventListener("pointerup", stop);
    bar.removeEventListener("pointercancel", stop);
    requestAnimationFrame(() => map.invalidateSize());
  };
  bar.setPointerCapture(event.pointerId);
  bar.addEventListener("pointermove", move);
  bar.addEventListener("pointerup", stop);
  bar.addEventListener("pointercancel", stop);
};
/* Resize the floating PiP from the SE corner. */
$("map-focus-pip-resize")?.addEventListener("pointerdown", (event) => {
  if (!state.floating) return;
  event.preventDefault();
  event.stopPropagation();
  const shell = $("map-shell");
  if (!shell) return;
  const handle = event.currentTarget;
  const startX = event.clientX;
  const startY = event.clientY;
  const startW = shell.offsetWidth;
  const startH = shell.offsetHeight;
  const applySize = (w, h) => {
    shell.style.width = w + "px";
    shell.style.height = h + "px";
    document.documentElement.style.setProperty("--float-pip-w", w + "px");
    document.documentElement.style.setProperty("--float-pip-h", h + "px");
  };
  const move = (ev) => {
    const w = Math.max(
      260,
      Math.min(innerWidth - 24, startW + (ev.clientX - startX)),
    );
    const maxH = phoneFloatLayout()
      ? phoneFloatHeight()
      : innerHeight - 24;
    const minH = phoneFloatLayout() ? 148 : 200;
    const h = Math.max(
      minH,
      Math.min(maxH, startH + (ev.clientY - startY)),
    );
    applySize(w, h);
  };
  const stop = () => {
    handle.releasePointerCapture?.(event.pointerId);
    handle.removeEventListener("pointermove", move);
    handle.removeEventListener("pointerup", stop);
    handle.removeEventListener("pointercancel", stop);
    requestAnimationFrame(() => map.invalidateSize());
  };
  handle.setPointerCapture(event.pointerId);
  handle.addEventListener("pointermove", move);
  handle.addEventListener("pointerup", stop);
  handle.addEventListener("pointercancel", stop);
});
/* Double-click toolbar resets the PiP to the bottom-right. */
$("map-toolbar")?.addEventListener("dblclick", (event) => {
  if (
    !state.floating ||
    event.target.closest("button, a, input, select, summary")
  )
    return;
  placeDefaultFloatPip($("map-shell"));
  requestAnimationFrame(() => map.invalidateSize());
});
async function setLayerVisibility(keys, visible) {
  state.sitesLayerRestore = null;
  for (const key of keys) {
    if (visible) state.hiddenLayers.delete(key);
    else state.hiddenLayers.add(key);
  }
  const active = (state.summary?.datasets || []).map((d) => d.key)
    .filter((key) => !state.hiddenLayers.has(key));
  state.explore.active = new Set(active);
  if (!state.explore.active.has(state.explore.reading))
    state.explore.reading = active[0] || "";
  state.explore.task = active.length === 1 && active[0] === "food-grains" ? "crops" : "";
  state.approxReady = false;
  // The crop query excludes every other dataset. Reload it when the user
  // enables another layer so its checked box actually shows records.
  if (visible && keys.some((key) => key !== "food-grains") &&
      (filters.dataset === "food-grains" || selectedCrops().length)) {
    filters.dataset = filters.crop = filters.yearFrom = filters.yearTo = filters.season = filters.unit = "";
    filters.crops = [];
    state.offset = 0;
    return load();
  }
  drawMap();
  paintInsights();
  await refreshExplore();
  ensureApproxPoints()
    .then(() => {
      drawMap();
      paintInsights();
    })
    .catch(() => {});
}
$("map-legend").onchange = (event) => {
  const { groupToggle, layer } = event.target.dataset;
  const keys = layer ? [layer] : FARM_MAP_GROUPS.find((g) => g.id === groupToggle)?.keys;
  if (keys) setLayerVisibility(keys, event.target.checked).catch(showError);
};
$("explore-time")?.addEventListener("click", (event) => {
  const yearBtn = event.target.closest("[data-year]");
  const seasonBtn = event.target.closest("[data-season]");
  if (!yearBtn && !seasonBtn) return;
  if (yearBtn) {
    filters.year = yearBtn.getAttribute("data-year") || "";
    filters.yearFrom = "";
    filters.yearTo = "";
    if ($("year")) $("year").value = filters.year;
  }
  if (seasonBtn) {
    filters.season = seasonBtn.getAttribute("data-season") || "";
    if ($("season")) $("season").value = filters.season;
  }
  state.offset = 0;
  state.fit = true;
  paintTimeScrubber();
  clearTimeout(state.explore.timeTimer);
  state.explore.timeTimer = setTimeout(() => load(), 180);
});
$("explore-time")?.addEventListener("input", (event) => {
  if (event.target?.id !== "year-slide") return;
  applyYearSlide(event.target.value);
});
document.addEventListener("change", (event) => {
  const input = event.target;
  if (input.id === "crop-year-from" || input.id === "crop-year-to") {
    filters.yearFrom = $("crop-year-from")?.value || "";
    filters.yearTo = $("crop-year-to")?.value || "";
    if (filters.yearFrom && filters.yearTo && yearSortValue(filters.yearFrom) > yearSortValue(filters.yearTo)) {
      [filters.yearFrom, filters.yearTo] = [filters.yearTo, filters.yearFrom];
    }
    filters.year = "";
    filters.dataset = "food-grains";
    state.explore.task = "crops";
    state.offset = 0;
    state.fit = true;
    load();
    return;
  }
  if (!input.dataset.compare) return;
  const id = input.dataset.compare;
  if (input.checked && state.selected.size >= 4) {
    input.checked = false;
    showError(new Error("Choose at most four records for comparison."));
    return;
  }
  input.checked ? state.selected.add(id) : state.selected.delete(id);
  syncCompareTab();
  document
    .querySelectorAll('[data-compare="' + id + '"]')
    .forEach((x) => (x.checked = state.selected.has(id)));
});
document.addEventListener("click", async (event) => {
  try {
    const openHost = event.target.closest("[data-open]");
    if (
      openHost?.dataset.open &&
      !event.target.closest("input, textarea, select, a, label")
    ) {
      await openRecord(openHost.dataset.open);
      return;
    }
  } catch (error) {
    showError(error);
    return;
  }
  const b = event.target.closest("button");
  if (!b) return;
  try {
    if (b.dataset.goto) {
      selectView(b.dataset.goto);
      return;
    }
    if (b.dataset.action === "choose") {
      toggleFilters(true);
      return;
    }
    if (
      b.dataset.action === "clear-selection" ||
      b.dataset.action === "explore-india"
    ) {
      exploreIndiaAgain({ reload: true });
      return;
    }
    if (b.dataset.locate) {
      const r = await api("records/" + encodeURIComponent(b.dataset.locate));
      if (r.latitude !== null) {
        if (state.view !== "home") await selectView("home");
        if (state.mapMode !== "sites") await setMapMode("sites");
        state.fit = false;
        /* Locate should reach the site even if a state fit just locked the camera. */
        fitPointLock = false;
        fitPointCooldownUntil = 0;
        /* Claim the camera before later state-fit timers can zoom back out. */
        state.pin = { lat: Number(r.latitude), lng: Number(r.longitude) };
        state.focusPoint = {
          lat: Number(r.latitude),
          lng: Number(r.longitude),
          id: r.id == null ? null : String(r.id),
        };
        if ($("map-shell").offsetParent) {
          revealPoint(r.latitude, r.longitude, 12);
          placeSelectionPin(r, r.latitude, r.longitude, {
            openPopup: true,
            autoPan: true,
          });
        }
        const host = $("explore-dynamic") || content;
        let box = $("location-nearby");
        if (!box) {
          host.insertAdjacentHTML(
            "afterbegin",
            '<div class="card" id="location-nearby">Loading nearby records…</div>',
          );
        } else {
          box.textContent = "Loading nearby records…";
        }
        await nearby(r.latitude, r.longitude, "location-nearby", r.id);
      }
      return;
    }
    if (b.dataset.explore != null) {
      const raw = b.dataset.explore;
      const cut = raw.indexOf(":");
      const kind = cut < 0 ? raw : raw.slice(0, cut);
      const picked = decodeURIComponent(cut < 0 ? "" : raw.slice(cut + 1));
      const keys = new Set((state.summary?.datasets || []).map((d) => d.key));
      if (kind === "task") {
        const task = EXPLORE_TASKS.find((t) => t.id === picked);
        if (!task) return;
        state.sitesLayerRestore = null;
        if (task.id === "crops" && state.mapMode === "sites") {
          state.mapMode = "coverage";
          syncMapModeButtons();
        }
        state.explore.task = task.id;
        state.explore.active = new Set(task.layers.filter((k) => keys.has(k)));
        state.explore.reading = state.explore.active.has(task.reading)
          ? task.reading
          : [...state.explore.active][0] || "";
        state.explore.listState = "";
        /* Keep the farm-map legend / markers in sync with the chosen task. */
        state.hiddenLayers = new Set(
          [...keys].filter((key) => !state.explore.active.has(key)),
        );
        if (task.id === "crops") {
          filters.dataset = "food-grains";
        } else {
          filters.dataset = "";
          filters.crop = "";
          filters.crops = [];
          filters.yearFrom = "";
          filters.yearTo = "";
        }
        drawMap();
        state.offset = 0;
        state.fit = true;
        await load();
        return;
      } else if (kind === "crops-clear" || kind === "crop") {
        await changeCrops(kind === "crop" ? picked : "");
        return;
      } else if (kind === "layer") {
        await setLayerVisibility([picked], state.hiddenLayers.has(picked));
        return;
      } else if (kind === "read") {
        state.explore.reading = picked;
        state.explore.listState = "";
      } else if (kind === "district") {
        if (!picked || !filters.state) return;
        state.coverageDistrict = picked;
        const known = (state.summary?.facets?.districts || []).includes(picked);
        if (known) {
          filters.district = picked;
          if ($("district")) $("district").value = picked;
          state.explore.listState = filters.state;
          state.explore.showAllState = true;
          state.offset = 0;
          state.fit = true;
          await load();
          if (portalNext()) {
            map.invalidateSize({ pan: false });
            if (!zoomToDistrict(filters.state, picked)) {
              setTimeout(() => {
                map.invalidateSize({ pan: false });
                zoomToDistrict(filters.state, picked);
              }, 280);
            }
            revealPanelBlock($("explore-dynamic"));
          }
          return;
        }
        zoomToDistrict(filters.state, picked);
        drawMap();
        return;
      } else if (kind === "state") {
        const pick = ++state.explore.areaPick;
        state.explore.listState = picked;
        state.explore.showAllState = Boolean(picked);
        filters.state = picked;
        filters.district = "";
        if ($("district")) $("district").value = "";
        if ($("state")) $("state").value = picked;
        resetFitCycle();
        /* Keep task/layer map filters so list and map stay aligned. */
        state.offset = 0;
        state.fit = true;
        document.body.classList.add("atlas-area-switching");
        document.dispatchEvent(
          new CustomEvent("atlas:state-switching", {
            detail: { state: picked || "" },
          }),
        );
        if (picked) {
          if ($("context-label")) $("context-label").textContent = picked;
          ensureZoomToState(picked);
        }
        await load();
        if (pick !== state.explore.areaPick) return;
        if (picked) {
          map.invalidateSize({ pan: false });
          requestAnimationFrame(() => ensureZoomToState(picked));
          if (portalNext()) {
            setTimeout(() => {
              map.invalidateSize({ pan: false });
              ensureZoomToState(picked);
            }, 280);
            revealPanelBlock($("explore-dynamic"));
          }
        } else {
          clearStateHighlight();
          fitIndiaReference();
        }
        return;
      }
      await refreshExplore();
      return;
    }
    if (b.dataset.dataset) {
      filters.dataset = b.dataset.dataset;
      filters.crop = "";
      filters.crops = [];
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
      syncCompareTab();
      render();
    }
  } catch (error) {
    showError(error);
  }
});
document.addEventListener("submit", (event) => {
  if (event.target.id !== "shading-form") return;
  event.preventDefault();
  if (!event.target.checkValidity()) {
    event.target.querySelector(":invalid")?.focus();
  }
  void updateShading();
});
const initial = location.hash.slice(1);
if (
  [...$("tabs").querySelectorAll("[data-view]")].some(
    (x) => x.dataset.view === initial,
  )
)
  state.view = initial;
function revealTab(button) {
  const nav = $("tabs");
  if (!button || !nav) return;
  const left = button.offsetLeft;
  const right = left + button.offsetWidth;
  if (left < nav.scrollLeft) nav.scrollLeft = Math.max(0, left - 16);
  else if (right > nav.scrollLeft + nav.clientWidth)
    nav.scrollLeft = right - nav.clientWidth + 16;
}
document.querySelectorAll("#tabs button").forEach((b) => {
  const on = b.dataset.view === state.view;
  b.classList.toggle("active", on);
  if (on) revealTab(b);
});
if ($("explore-shell")) $("explore-shell").hidden = state.view !== "home";
if (content) content.hidden = state.view === "home";
syncWorkbenchChrome();
document.body.classList.remove("dark");
document.documentElement.classList.remove("dark");
try {
  localStorage.removeItem("atlas-theme");
} catch {
  /* ignore */
}
function syncLayerControlForViewport() {
  const layers = $("layer-control");
  if (!layers) return;
  const narrow =
    typeof matchMedia === "function" && matchMedia("(max-width: 700px)").matches;
  /* Farm map layers start open. A later Minimize or Open layers choice stays put. */
  if (portalNext()) {
    if (!layers.dataset.userToggled) layers.open = true;
    return;
  }
  if (narrow || state.floating) layers.open = false;
  else if (!layers.dataset.userToggled) layers.open = true;
}
async function changeCrops(picked) {
  const next = new Set(selectedCrops());
  if (!picked) next.clear();
  else if (next.has(picked)) next.delete(picked);
  else next.add(picked);
  state.sitesLayerRestore = null;
  filters.crops = [...next];
  filters.crop = "";
  filters.dataset = "food-grains";
  state.explore.task = "crops";
  state.explore.reading = "food-grains";
  state.explore.active = new Set(["food-grains"]);
  state.hiddenLayers = new Set(state.summary.datasets.map((d) => d.key).filter((k) => k !== "food-grains"));
  if (picked && state.mapMode === "sites") {
    state.mapMode = "coverage";
    syncMapModeButtons();
  }
  state.cropHighlight = state.cropHighlightLocked = null;
  state.cropMetric = "";
  state.offset = 0;
  state.fit = true;
  $("crop-legend").setAttribute("aria-busy", "true");
  await load();
  if (picked && next.has(picked)) {
    const button = [...cropLegend.querySelectorAll("[data-crop-toggle]")].find(
      (b) => b.dataset.cropToggle === encodeURIComponent(picked));
    const strip = button?.parentElement;
    if (strip && strip.scrollWidth > strip.clientWidth) {
      const x = button.getBoundingClientRect().left - strip.getBoundingClientRect().left;
      if (x < 0 || x + button.offsetWidth > strip.clientWidth)
        strip.scrollLeft += x - (strip.clientWidth - button.offsetWidth) / 2;
    }
  }
}

const cropLegend = $("crop-legend");
cropLegend.addEventListener("click", (event) => {
  const button = event.target.closest("button");
  if (!button) return;
  const data = button.dataset;
  if ("cropClear" in data) return changeCrops();
  if ("cropToggle" in data) return changeCrops(decodeURIComponent(data.cropToggle));
  if ("cropOpen" in data) {
    const panel = $("explore-crop-panel");
    revealPanelBlock(panel);
    panel.scrollIntoView({ block: "nearest" });
    $("crop-search")?.focus({ preventScroll: true });
    $("crop-search")?.select();
  } else if (data.metric) {
    state.cropMetric = data.metric;
    state.cropHighlight = state.cropHighlightLocked = null;
    drawMap();
  } else if (data.highlight) {
    updateLegendHighlight(data.highlight === state.cropHighlightLocked ? null : data.highlight, true);
  }
});
function previewCropGroup(event) {
  if (event.pointerType === "touch" || state.cropHighlightLocked) return;
  const button = event.target.closest("[data-highlight]");
  if (button && !button.disabled) updateLegendHighlight(button.dataset.highlight);
}
function leaveCropGroup(event) {
  if (event.target.closest("[data-highlight]")?.contains(event.relatedTarget)) return;
  updateLegendHighlight(state.cropHighlightLocked);
}
cropLegend.addEventListener("pointerover", previewCropGroup);
cropLegend.addEventListener("focusin", previewCropGroup);
cropLegend.addEventListener("pointerout", leaveCropGroup);
cropLegend.addEventListener("focusout", leaveCropGroup);
cropLegend.addEventListener("keydown", (event) => {
  if (event.key === "Escape") updateLegendHighlight(null, true);
});
// A taller scale or a collapsed picker changes the Leaflet canvas, not the shell.
new ResizeObserver(() => {
  map.invalidateSize({ pan: false });
  if (!filters.state && !filters.district && !filters.q && !state.pin && !state.floating)
    fitIndiaReference(0, { animate: false });
}).observe(cropLegend);

function searchCropPanel() {
  const query = $("crop-search")?.value.trim().toLowerCase() || "";
  const panel = $("explore-crop-panel");
  for (const chip of panel.querySelectorAll(".crop-chip")) {
    chip.hidden = !chip.textContent.toLowerCase().includes(query);
  }
  for (const group of panel.querySelectorAll(".crop-group")) {
    group.hidden = !group.querySelector(".crop-chip:not([hidden])");
  }
  const empty = $("crop-no-match");
  if (empty) empty.hidden = !query || !!panel.querySelector(".crop-chip:not([hidden])");
}
$("explore-crop-panel").addEventListener("input", (event) => {
  if (event.target.id === "crop-search") searchCropPanel();
});

$("layer-control")?.addEventListener("toggle", () => {
  const layers = $("layer-control");
  layers.dataset.userToggled = "1";
  layers.setAttribute("aria-expanded", layers.open ? "true" : "false");
  requestAnimationFrame(() => map.invalidateSize({ pan: false }));
});
if ($("layer-control")) {
  $("layer-control").setAttribute(
    "aria-expanded",
    $("layer-control").open ? "true" : "false",
  );
}
if (typeof matchMedia === "function") {
  matchMedia("(max-width: 700px)").addEventListener?.(
    "change",
    syncLayerControlForViewport,
  );
}
syncLayerControlForViewport();
syncFitButton();
applyPortalNextUrl();
load();

function toggleFilters(open) {
  $("filter-drawer").hidden = !open;
  $("change-location").setAttribute("aria-expanded", String(open));
  map.invalidateSize();
  if (open) $("state").focus();
}
// Dismiss the location popover before activating a map tool or a record outside it.
document.addEventListener("click", (event) => {
  if ($("filter-drawer").hidden) return;
  if (!event.target.closest("#filter-drawer, #change-location")) {
    toggleFilters(false);
  }
}, true);
if ($("choose-location"))
  $("choose-location").onclick = () => toggleFilters(true);
$("change-location").onclick = () => toggleFilters($("filter-drawer").hidden);
$("close-filters").onclick = () => {
  toggleFilters(false);
  $("change-location").focus();
  if (filters.state) {
    if (portalNext()) {
      ensureZoomToState(filters.state);
      load();
    } else if (state.view === "home") {
      selectView("district");
    }
  }
};
map.on("zoomstart", () => {
  map.eachLayer((layer) => {
    if (typeof layer.closeTooltip === "function") layer.closeTooltip();
  });
});
$("help-toggle").onclick = () => $("help-dialog").showModal();
$("close-help").onclick = () => $("help-dialog").close();
function drawArray(result) {
  const node = $("array-illustration");
  if (!node) return;
  const p = result.inputs;
  const rad = Math.PI / 180;
  const tilt = p.tilt * rad;
  const elev = Math.max(0, p.sunElevation) * rad;
  const footprint = Math.max(0, p.width * Math.cos(tilt));
  const top = p.height + p.width * Math.sin(tilt);
  const shadow = result.shadowLength;
  const padM = 0.35;
  const ground = 174;
  const plotLeft = 22;
  const plotRight = 338;
  const plotTop = 28;
  const plotW = plotRight - plotLeft;
  const worldH = Math.max(top, 0.35);
  const layoutW = Math.max(p.pitch, footprint) + footprint + padM * 2;
  const fitH = (ground - plotTop - 14) / worldH;
  const fitW = plotW / Math.max(layoutW, 0.8);
  let scale = Math.min(fitH, fitW);
  const readable = Math.min(
    fitH,
    Math.max(16 / Math.max(p.width, 0.1), 22 / Math.max(p.height, 0.4)),
  );
  if (scale < readable) {
    const room = p.pitch > 16 ? fitW * 4.2 : fitW * 1.35;
    scale = Math.min(readable, Math.max(fitW, room));
  }
  const maxPitch = Math.max(
    footprint + 0.2,
    plotW / scale - footprint - padM * 2,
  );
  let pitchDraw = Math.min(p.pitch, maxPitch);
  const shown = Math.max(p.width * scale, 18);
  const minGap = (shown + 26) / scale;
  if (pitchDraw < minGap && maxPitch >= minGap) {
    pitchDraw = minGap;
  } else if (pitchDraw * scale < shown + 18) {
    pitchDraw = Math.min(maxPitch, Math.max(pitchDraw, minGap));
  }
  const shadowDraw =
    shadow === null
      ? null
      : shadow * (pitchDraw / Math.max(p.pitch, 0.01));
  const drawnW = (pitchDraw + footprint + padM * 2) * scale;
  const originX = plotLeft + Math.max(0, (plotW - drawnW) / 2);
  const X = (m) => originX + (m + padM) * scale;
  const Y = (m) => ground - m * scale;
  const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
  const panelEnds = (origin) => {
    const a = { x: X(origin), y: Y(p.height) };
    const b = { x: X(origin + footprint), y: Y(top) };
    let dx = b.x - a.x;
    let dy = b.y - a.y;
    let len = Math.hypot(dx, dy);
    if (len < 16) {
      const mx = (a.x + b.x) / 2;
      const my = (a.y + b.y) / 2;
      let ux = Math.cos(tilt);
      let uy = -Math.sin(tilt);
      if (len > 0.4) {
        ux = dx / len;
        uy = dy / len;
      } else if (Math.abs(ux) < 0.08) {
        ux = 0;
        uy = -1;
      }
      a.x = mx - ux * 8;
      a.y = my - uy * 8;
      b.x = mx + ux * 8;
      b.y = my + uy * 8;
      dx = b.x - a.x;
      dy = b.y - a.y;
      len = Math.hypot(dx, dy) || 1;
    }
    const shiftX = clamp(a.x, plotLeft + 2, plotRight - 2) - a.x;
    const shiftB = clamp(b.x, plotLeft + 2, plotRight - 2) - b.x;
    const shift = Math.abs(shiftX) > Math.abs(shiftB) ? shiftX : shiftB;
    a.x += shift;
    b.x += shift;
    const lift = Math.min(a.y, b.y) - (plotTop + 10);
    if (lift < 0) {
      a.y -= lift;
      b.y -= lift;
    }
    const sink = Math.max(a.y, b.y) - (ground - 2);
    if (sink > 0) {
      a.y -= sink;
      b.y -= sink;
    }
    if (ground - Math.max(a.y, b.y) < 14 && Math.min(a.y, b.y) > plotTop + 28) {
      const raise = 14 - (ground - Math.max(a.y, b.y));
      a.y -= raise;
      b.y -= raise;
    }
    return { a, b, dx: b.x - a.x, dy: b.y - a.y, len: Math.hypot(b.x - a.x, b.y - a.y) || 1 };
  };
  const panel = (origin, shaded) => {
    const ends = panelEnds(origin);
    const { a, b, dx, dy, len } = ends;
    let nx = -dy / len;
    let ny = dx / len;
    if (ny > 0) {
      nx = -nx;
      ny = -ny;
    }
    const t = clamp(len * 0.2, 4, 8);
    const face = shaded ? "#3d5270" : "#1c446c";
    const edge = shaded ? "#6d7f96" : "#8eafd0";
    const cells = (len < 28 ? [0.5] : [0.25, 0.5, 0.75])
      .map((part) => {
        const x = a.x + dx * part;
        const y = a.y + dy * part;
        return (
          '<path d="M' +
          x.toFixed(1) +
          " " +
          y.toFixed(1) +
          "L" +
          (x + nx * t).toFixed(1) +
          " " +
          (y + ny * t).toFixed(1) +
          '" stroke="' +
          edge +
          '" stroke-width="0.8"/>'
        );
      })
      .join("");
    const posts =
      Math.abs(a.x - b.x) < 3
        ? '<path d="M' +
          ((a.x + b.x) / 2).toFixed(1) +
          " " +
          ground +
          "V" +
          Math.max(a.y, b.y).toFixed(1) +
          '" stroke="#6d7568" stroke-width="2"/>'
        : '<path d="M' +
          a.x.toFixed(1) +
          " " +
          ground +
          "V" +
          a.y.toFixed(1) +
          "M" +
          b.x.toFixed(1) +
          " " +
          ground +
          "V" +
          b.y.toFixed(1) +
          '" stroke="#6d7568" stroke-width="2"/>';
    return (
      posts +
      '<polygon points="' +
      a.x.toFixed(1) +
      "," +
      a.y.toFixed(1) +
      " " +
      b.x.toFixed(1) +
      "," +
      b.y.toFixed(1) +
      " " +
      (b.x + nx * t).toFixed(1) +
      "," +
      (b.y + ny * t).toFixed(1) +
      " " +
      (a.x + nx * t).toFixed(1) +
      "," +
      (a.y + ny * t).toFixed(1) +
      '" fill="' +
      face +
      '" stroke="#16324c" stroke-width="1"/>' +
      cells
    );
  };
  const crops = [];
  const gapStart = footprint + 0.3;
  const gapEnd = pitchDraw - 0.25;
  const gapPx = X(gapEnd) - X(gapStart);
  if (gapEnd > gapStart && gapPx > 22) {
    const count = Math.min(8, Math.max(2, Math.floor(gapPx / 18)));
    for (let i = 0; i < count; i++) {
      const x = gapStart + ((i + 0.5) * (gapEnd - gapStart)) / count;
      const shaded = shadowDraw !== null && x <= shadowDraw;
      crops.push(
        '<path d="M' +
          X(x).toFixed(1) +
          " " +
          ground +
          "v-11m-4 5 4-5 4 5" +
          '" stroke="' +
          (shaded ? "#5c684c" : "#2f6d38") +
          '" stroke-width="1.5" fill="none"/>',
      );
    }
  }
  const first = panelEnds(0);
  const upper = first.b.y <= first.a.y ? first.b : first.a;
  let sun = "";
  if (p.sunElevation > 0) {
    const leftEdge = Math.min(first.a.x, first.b.x);
    const sunReach = 14;
    let sx = leftEdge - 18 - Math.cos(elev) * 14;
    let sy = upper.y - 16 - Math.sin(elev) * 16;
    sx = clamp(sx, plotLeft + sunReach, plotRight - sunReach);
    sy = clamp(sy, sunReach + 2, ground - sunReach - 8);
    if (sx > leftEdge - 16) sx = clamp(leftEdge - 20, plotLeft + sunReach, plotRight - sunReach);
    if (Math.hypot(sx - upper.x, sy - upper.y) < 24) {
      sy = clamp(upper.y - 26, sunReach + 2, ground - sunReach - 8);
    }
    const shadeX =
      shadowDraw === null
        ? upper.x
        : Math.max(upper.x, clamp(X(Math.max(shadowDraw, 0)), plotLeft, plotRight));
    const shadeY = ground;
    const aim = Math.atan2(upper.y - sy, upper.x - sx);
    const rayStartX = sx + Math.cos(aim) * sunReach;
    const rayStartY = sy + Math.sin(aim) * sunReach;
    const rays = [];
    for (let i = 0; i < 8; i++) {
      const angle = (Math.PI / 4) * i + Math.PI / 8;
      rays.push(
        '<path d="M' +
          (sx + Math.cos(angle) * 8.2).toFixed(1) +
          " " +
          (sy + Math.sin(angle) * 8.2).toFixed(1) +
          "L" +
          (sx + Math.cos(angle) * 13).toFixed(1) +
          " " +
          (sy + Math.sin(angle) * 13).toFixed(1) +
          '" stroke="#c9842a" stroke-width="1.6" stroke-linecap="round"/>',
      );
    }
    sun =
      rays.join("") +
      '<circle cx="' +
      sx.toFixed(1) +
      '" cy="' +
      sy.toFixed(1) +
      '" r="6.2" fill="#e2a233"/>' +
      '<circle cx="' +
      (sx - 1.6).toFixed(1) +
      '" cy="' +
      (sy - 1.6).toFixed(1) +
      '" r="2" fill="#f6d27a"/>' +
      '<path d="M' +
      rayStartX.toFixed(1) +
      " " +
      rayStartY.toFixed(1) +
      "L" +
      upper.x.toFixed(1) +
      " " +
      upper.y.toFixed(1) +
      (shadow === null
        ? ""
        : "M" +
          upper.x.toFixed(1) +
          " " +
          upper.y.toFixed(1) +
          "L" +
          shadeX.toFixed(1) +
          " " +
          shadeY.toFixed(1)) +
      '" stroke="#c4a15a" stroke-width="1.2" stroke-dasharray="3 3" fill="none"/>';
  }
  const shadeBand =
    shadowDraw === null
      ? ""
      : '<rect x="' +
        clamp(X(0), plotLeft, plotRight).toFixed(1) +
        '" y="' +
        (ground - 3) +
        '" width="' +
        Math.max(
          0,
          clamp(X(shadowDraw), plotLeft, plotRight) - clamp(X(0), plotLeft, plotRight),
        ).toFixed(1) +
        '" height="6" fill="#243028" opacity="0.34"/>';
  const nextShaded = shadow !== null && shadow >= p.pitch;
  node.innerHTML =
    '<svg role="img" aria-label="Solar panels on a field. Lower edge ' +
    p.height +
    " m, tilt " +
    p.tilt +
    " degrees, row spacing " +
    p.pitch +
    " m, sun " +
    p.sunElevation +
    ' degrees." viewBox="0 0 360 216"><rect width="360" height="216" fill="#f4f7f2"/><rect y="' +
    ground +
    '" width="360" height="28" fill="#d9c7a2"/>' +
    shadeBand +
    crops.join("") +
    panel(pitchDraw, nextShaded) +
    panel(0, false) +
    sun +
    '<path d="M' +
    plotLeft +
    " " +
    ground +
    "H" +
    plotRight +
    '" stroke="#b7a57d" stroke-width="1.4"/>' +
    '<text x="18" y="208" fill="#5f5c54" font-size="11" font-family="IBM Plex Sans, sans-serif">Solar panels on the field · darker ground is in shade</text></svg>';
}

let layoutRefresh;
let shadeQueuedAt = 0;
let shadeSeq = 0;
function syncPlannerControl(source) {
  const form = $("shading-form");
  if (!form || !source) return;
  if (source.classList?.contains("planner-range")) {
    const field = form.elements[source.dataset.for];
    if (field) field.value = source.value;
    return;
  }
  const range = form.querySelector('.planner-range[data-for="' + source.name + '"]');
  if (!range || source.value === "") return;
  const next = Math.min(
    Number(range.max),
    Math.max(Number(range.min), Number(source.value)),
  );
  if (Number.isFinite(next)) range.value = String(next);
}
function paintShading(result) {
  const length = $("shade-length");
  const share = $("shade-share");
  const bar = $("shade-bar");
  const note = $("shade-notice");
  if (!length || !share || !bar || !note) return;
  length.textContent =
    result.shadowLength === null
      ? "Unavailable"
      : result.shadowLength.toFixed(2) + " m";
  share.textContent =
    result.coverage === null
      ? "Unavailable"
      : (result.coverage * 100).toFixed(1) + "%";
  bar.style.transform =
    "scaleX(" + (result.coverage === null ? 0 : result.coverage) + ")";
  note.textContent = result.notice || "";
  drawArray(result);
}
async function updateShading() {
  const form = $("shading-form");
  if (!form) return;
  if (!form.checkValidity()) {
    const note = $("shade-notice");
    if (note) note.textContent = "Enter a value inside each field’s range.";
    return;
  }
  const seq = ++shadeSeq;
  $("shading-result")?.setAttribute("aria-busy", "true");
  try {
    const data = Object.fromEntries(
      [...new FormData(form)].map(([k, v]) => [k, Number(v)]),
    );
    const result = await api(
      "shading",
      {},
      { method: "POST", body: JSON.stringify(data) },
    );
    if (seq !== shadeSeq) return;
    paintShading(result);
  } catch (error) {
    if (seq !== shadeSeq) return;
    const note = $("shade-notice");
    if (note)
      note.textContent =
        error?.message || "The shade result could not be updated.";
  } finally {
    if (seq === shadeSeq) $("shading-result")?.removeAttribute("aria-busy");
  }
}
function syncShadeDock() {
  document.querySelector(".planner-live")?.classList.remove("is-away");
}
addEventListener("scroll", syncShadeDock, { passive: true, capture: true });
addEventListener("resize", syncShadeDock);
document.addEventListener("input", (event) => {
  if (!event.target.closest("#shading-form")) return;
  syncPlannerControl(event.target);
  const now = Date.now();
  const wait = Math.max(0, 90 - (now - shadeQueuedAt));
  clearTimeout(layoutRefresh);
  layoutRefresh = setTimeout(() => {
    shadeQueuedAt = Date.now();
    void updateShading();
  }, wait);
});

const navToggle = $("navToggle");
const mobileMenu = $("mobileMenu");
if (navToggle && mobileMenu) {
  const setMenu = (open) => {
    mobileMenu.classList.toggle("is-open", open);
    navToggle.setAttribute("aria-expanded", open ? "true" : "false");
  };
  navToggle.onclick = () => setMenu(!mobileMenu.classList.contains("is-open"));
  $("mobileMenuClose").onclick = () => setMenu(false);
  mobileMenu.querySelectorAll("a").forEach((link) => {
    link.addEventListener("click", () => setMenu(false));
  });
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
                    e(displayTitle(d.key, d.title)) +
                    "</strong><span>" +
                    c.records.toLocaleString() +
                    " source records · " +
                    c.mapped +
                    ' mapped</span></div><button data-dataset="' +
                    e(d.key) +
                    '" aria-label="View ' +
                    e(displayTitle(d.key, d.title)) +
                    '">View</button></div>',
                )
                .join("")
            : '<p class="muted">No matching source records for this location.</p>') +
          "</div></details>"
        );
      })
      .join("") +
    '<details class="coverage-note"><summary>What is missing?</summary><p>Electrical feeders, field-level weather and livestock-feeder locations were not included in the supplied files. Substations and other records without coordinates remain available in tables.</p></details></div>'
  );
}

function mapControl(id, text) {
  let button = $(id);
  if (!button) {
    button = document.createElement("button");
    button.id = id;
    button.type = "button";
    button.textContent = text;
    $("map-toolbar").append(button);
  }
  return button;
}
function playEnter(node) {
  if (!node) return;
  node.classList.remove("iaa-enter");
  void node.offsetWidth;
  node.classList.add("iaa-enter");
}
for (const id of ["explore-dynamic", "content"]) {
  const node = $(id);
  if (!node) continue;
  new MutationObserver(() => playEnter(node)).observe(node, { childList: true });
}
const placeLabel = $("context-label");
if (placeLabel) {
  new MutationObserver(() => {
    $("change-location").title = `Change location: ${placeLabel.textContent}`;
    playEnter(placeLabel);
  }).observe(placeLabel, {
    characterData: true,
    childList: true,
    subtree: true,
  });
}
mapControl("map-streets", "Map").onclick = () => setBasemapMode("map");
mapControl("map-basemap", "Satellite").onclick = () => setBasemapMode("satellite");
if ($("map-terrain")) $("map-terrain").hidden = true;
$("map-mode-sites")?.addEventListener("click", () => {
  state.mapModeBeforeSearch = "";
  setMapMode("sites");
});
$("map-mode-coverage")?.addEventListener("click", () => {
  state.mapModeBeforeSearch = "";
  setMapMode("coverage");
});
syncMapModeButtons();
setBasemapMode("map");
loadPortalBasemap();
map.on("zoomend", () => {
  syncStreetBasemap();
  if (!state.points?.length && state.mapMode !== "coverage") return;
  if (mapPointMode() !== mapDrawMode) drawMap();
});
