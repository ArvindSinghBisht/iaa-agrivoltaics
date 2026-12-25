import { api, escape as e, value } from "./api.js?v=data3";

const number = (n) => n.toLocaleString("en-IN");
const compare = new Intl.Collator("en-IN", { numeric: true, sensitivity: "base" });
const clean = (text) => String(text ?? "").trim().replace(/\s+/g, " ");
const searchable = (text) => clean(text).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();

// Group spelling variants for browsing only. The original sector and district
// remain available on each source record, including mixed-sector projects.
function sectorLabel(raw) {
  const sector = clean(raw).replace(/ sector$/i, "");
  if (/^(f&v\b|fruits and vegetables)/i.test(sector)) return "Fruit & vegetables";
  if (/^(marine|fishery)/i.test(sector)) return "Marine & fisheries";
  if (/^(poultry|meat)/i.test(sector)) return "Meat & poultry";
  if (/^(mixed|rte\/ dairy)/i.test(sector)) return "Mixed sectors";
  if (/^rte/i.test(sector)) return "Prepared food";
  return sector;
}

function districtLabel(row) {
  const district = clean(row.district).replace(/ district$/i, "");
  if (row.state === "Maharashtra") {
    if (/^sholapur$/i.test(district)) return "Solapur";
    if (/^aurgangabad$/i.test(district)) return "Aurangabad";
  }
  return district;
}

const statusLabel = (row) => {
  const text = clean(row.raw?.status || row.raw?.operational_status);
  return text && value(text).replace(/^./, (c) => c.toUpperCase());
};
const fields = {
  Sector: (row) => sectorLabel(row.raw?.sector),
  District: districtLabel,
  Status: statusLabel,
  Crop: (row) => row.raw?.crop_name,
  Season: (row) => row.raw?.season_name,
  Year: (row) => row.year,
  State: (row) => row.state,
  Location: (row) => located(row) ? "With coordinates" : "By place",
};
const located = (row) => row.latitude != null && row.longitude != null;

function groupChoices(key, items) {
  const keys = key === "food-grains" ? ["Crop", "Season", "Year"] :
    key === "cold-chain" ? ["Sector", "District", "Status"] :
    ["District", "Status", "Year"];
  return ["State", ...keys, "Location"].filter((field) => {
    const values = new Set(items.map((row) => clean(fields[field](row)).toLowerCase()));
    return values.size > 1 && (values.size < items.length || field === "Status");
  });
}

export function groupRecords(rows, field) {
  const groups = new Map();
  for (const row of rows) {
    const title = field ? clean(fields[field](row)) || `${field} not supplied` : "";
    const key = title.toLowerCase();
    if (!groups.has(key)) groups.set(key, { title, rows: [] });
    groups.get(key).rows.push(row);
  }
  for (const group of groups.values()) {
    group.rows.sort((a, b) =>
      compare.compare(b.year || "", a.year || "") || compare.compare(a.name, b.name));
  }
  return [...groups.values()].sort((a, b) => field === "Year"
    ? compare.compare(b.title, a.title)
    : b.rows.length - a.rows.length || compare.compare(a.title, b.title));
}

const paths = {
  "Fruit & vegetables": "M12 8C3 2 1 14 7 21Q9 23 12 21Q15 23 17 21C23 14 21 2 12 8ZM12 8Q12 2 18 2Q18 7 12 8ZM12 8L9 4",
  Dairy: "M9 3H15V7L18 12V20Q18 22 16 22H8Q6 22 6 20V12L9 7ZM8 3H16M9 7H15M6 13Q9 11 12 13T18 13",
  "Marine & fisheries": "M3 7L8 10Q15 3 22 12Q15 21 8 14L3 17ZM14 7Q11 12 14 17M17 11H17.2",
  "Meat & poultry": "M10 14C3 6 17 -1 21 6C24 13 14 20 10 14ZM9 13L5 17Q1 16 2 19Q2 21 5 20Q6 23 8 21Q9 20 8 19L12 15",
  "Mixed sectors": "M3 3H10V10H3ZM14 3H21V10H14ZM3 14H10V21H3ZM14 14H21V21H14Z",
  Irradiation: "M12 2V5M12 19V22M2 12H5M19 12H22M5 5L7 7M17 17L19 19M5 19L7 17M17 7L19 5M16 12A4 4 0 1 1 8 12A4 4 0 1 1 16 12",
  "Prepared food": "M3 15H21M5 15A7 7 0 0 1 19 15M12 8V5M10 5H14M4 19H20",
  pin: "M19 10Q19 15 12 22Q5 15 5 10A7 7 0 1 1 19 10ZM14.5 10A2.5 2.5 0 1 1 9.5 10A2.5 2.5 0 1 1 14.5 10",
  check: "M22 12A10 10 0 1 1 2 12A10 10 0 1 1 22 12M7.5 12L11 15.5L17 9",
  clock: "M22 12A10 10 0 1 1 2 12A10 10 0 1 1 22 12M12 6V12L16 14",
  calendar: "M4 5H20V21H4ZM8 3V7M16 3V7M4 10H20M8 15H11",
  arrow: "M9 5L16 12L9 19",
  search: "M17 10A7 7 0 1 1 3 10A7 7 0 1 1 17 10ZM15 15L21 21",
};
function icon(key, size = 16) {
  return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${paths[key]}"/></svg>`;
}

function statusIcon(status) {
  return /^(completed|operational)$/i.test(status) ? "check" : "clock";
}

function groupIcon(field, title, cropIcon) {
  if (field === "Crop") return cropIcon(title, 20);
  const key = field === "Sector" && Object.hasOwn(paths, title) ? title :
    field === "Status" ? statusIcon(title) : ["Year", "Season"].includes(field) ? "calendar" : "pin";
  return `<span class="record-symbol" data-symbol="${e(key)}">${icon(key, 19)}</span>`;
}

function rowLabel(row, field, state, mixed) {
  const raw = row.raw || {};
  const status = statusLabel(row);
  const district = districtLabel(row);
  const place = [field !== "District" && district, field !== "State" && row.state !== state && row.state]
    .filter(Boolean).join(", ");
  let name = row.name || "Unnamed record";
  const facts = [];
  if (row.dataset_key === "food-grains") {
    name = [field !== "Crop" && raw.crop_name, field !== "Season" && raw.season_name,
      field !== "Year" && row.year].filter(Boolean).join(" · ") || name;
    if (raw.production != null && raw.production !== "") facts.push(`${raw.production} ${raw.unit_name || ""}`);
  } else if (row.dataset_key === "egg-production" || row.dataset_key === "land-statistics") {
    if (field === "District" && row.year) name = row.year;
    else if (field === "Year" && district) name = district;
    else if (row.year && !name.includes(row.year)) name = `${name} · ${row.year}`;
    if (raw.total_production_lakh) facts.push(`${raw.total_production_lakh} lakh eggs`);
    if (raw.net_sown_area_ha) facts.push(`${raw.net_sown_area_ha} ha sown`);
  } else {
    const capacity = raw.capacity_mw || raw.capacity_mw_reported;
    if (capacity) facts.push(`${capacity} MW`);
    if (raw.sector && field !== "Sector") facts.push(sectorLabel(raw.sector));
    if (raw.discom_name) facts.push(raw.discom_name);
  }
  if (mixed) facts.push(located(row) ? "With coordinates" : "By place");
  const info = [
    place && !name.includes(place) ? `${icon("pin", 13)}${e(place)}` : "",
    ...facts.map(e),
    status && field !== "Status" ? `<span class="record-status" data-icon="${statusIcon(status)}">${icon(statusIcon(status), 13)}${e(status)}</span>` : "",
  ].filter(Boolean);
  return `<span class="record-copy"><strong>${e(name)}</strong>
    ${info.length ? `<small>${info.map((item) => `<span>${item}</span>`).join("")}</small>` : ""}</span>`;
}

// One browser per result set. Changing a group never changes the map filters
// or refetches records. Only the selected collection needs a page of data.
export function renderRecords(host, options) {
  const { counts, title, back, params, datasetTitle, mark, cropIcon, detail, select } = options;
  const collections = counts.filter((c) => c.records > 0).map((c) => ({ ...c }))
    .sort((a, b) => b.records - a.records);
  const total = collections.reduce((n, c) => n + c.records, 0);
  const root = document.createElement("div");
  root.className = "record-browser";
  host.replaceChildren(root);
  root.innerHTML = `<div class="record-heading">${back || ""}
    <h3>${e(title)}</h3><span>${number(total)} ${total === 1 ? "record" : "records"}</span></div>`;
  if (!collections.length) {
    root.insertAdjacentHTML("beforeend", '<p class="inspire-empty">No matching records in the selected layers.</p>');
    return;
  }
  root.insertAdjacentHTML("beforeend", `
    <div class="record-collections" role="group" aria-label="Collections">
      ${collections.map(({ dataset_key: key, records }) => {
        const label = `${mark(key)}<span>${e(datasetTitle(key))}</span><b>${number(records)}</b>`;
        return collections.length === 1 ? `<div>${label}</div>` :
          `<button type="button" data-collection="${e(key)}">${label}</button>`;
      }).join("")}
    </div>
    <div class="record-body"></div>`);
  const body = root.querySelector(".record-body");
  const pages = new Map();
  let current, field, selected;

  function clearSelection() {
    if (!selected) return;
    selected.setAttribute("aria-expanded", "false");
    body.querySelector(".inspire-detail")?.remove();
    selected = null;
    select(null);
  }

  function paintGroups() {
    clearSelection();
    const rows = pages.get(current.dataset_key);
    const query = searchable(body.querySelector("input")?.value);
    const filtered = query ? rows.filter((row) =>
      searchable([row.name, row.state, row.district, row.year, row.raw?.sector, row.raw?.crop_name,
        sectorLabel(row.raw?.sector), districtLabel(row), statusLabel(row)].join(" ")).includes(query)) : rows;
    const groups = groupRecords(filtered, field);
    const mixed = current.mapped && current.records > current.mapped && field !== "Location";
    const groupList = body.querySelector(".record-groups");
    const expand = body.querySelector("[data-expand]");
    expand.hidden = !field || groups.length < 2;
    const summary = body.querySelector("[role=status]");
    summary.textContent = query ? `${number(filtered.length)} of ${number(rows.length)} match` :
      field ? `${groups.length} ${field === "Status" ? "statuses" : field.toLowerCase() + "s"}` : `${number(rows.length)} listed`;
    groupList.replaceChildren();
    if (!filtered.length) {
      groupList.innerHTML = '<p class="inspire-empty">No matches. Try another name or clear the search.</p>';
      return;
    }
    const updateExpand = () => {
      const all = !groupList.querySelector("details:not([open])");
      expand.textContent = all ? "Collapse all" : "Expand all";
      expand.dataset.expand = all ? "close" : "open";
    };
    const sections = [];
    for (const [index, group] of groups.entries()) {
      const section = document.createElement(field ? "details" : "div");
      groupList.append(section);
      const list = document.createElement("ul");
      const fill = (limit) => {
        list.querySelector(".record-rest")?.remove();
        const start = list.childElementCount;
        list.insertAdjacentHTML("beforeend", group.rows.slice(start, limit).map((row) =>
          `<li><button type="button" class="record-row" data-record="${e(row.id)}" aria-expanded="false">
            ${rowLabel(row, field, params.state, mixed)}${icon("arrow", 14)}
          </button></li>`).join(""));
        if (limit < group.rows.length) {
          list.insertAdjacentHTML("beforeend", `<li class="record-rest"><button type="button">Show ${number(group.rows.length - limit)} more</button></li>`);
          list.querySelector(".record-rest button").onclick = () => {
            fill(group.rows.length);
            list.children[limit].querySelector("button").focus();
          };
        }
      };
      if (field) {
        sections.push({ section, showAll: () => fill(group.rows.length) });
        section.innerHTML = `<summary>${groupIcon(field, group.title, cropIcon)}
          <strong>${e(group.title)}</strong><b>${group.rows.length}</b>${icon("arrow", 15)}</summary>`;
        section.open = index === 0 || !!query;
        section.ontoggle = () => {
          if (section.open && !list.childElementCount) fill(group.rows.length);
          if (!section.open && selected && section.contains(selected)) clearSelection();
          updateExpand();
        };
      }
      section.append(list);
      if (!field || section.open) fill(field && !query && groups.length > 1 ? 4 : group.rows.length);
    }
    expand.onclick = () => {
      const open = expand.dataset.expand === "open";
      for (const { section, showAll } of sections) {
        section.open = open;
        if (open) showAll();
      }
      updateExpand();
    };
    updateExpand();
  }

  function paintCollection() {
    const { dataset_key: key, records, mapped } = current;
    const rows = pages.get(key);
    const choices = groupChoices(key, rows);
    if (!choices.includes(field)) field = choices[0];
    const note = key === "food-grains" && rows.some((r) => String(r.raw?.is_dummy) === "true")
      ? "State-level estimates · Sample data"
      : !mapped ? "By place · No site coordinates" : mapped === records ?
      "All records have coordinates" : `${number(mapped)} with coordinates · ${number(records - mapped)} by place`;
    const search = body.querySelector("input")?.value || "";
    body.innerHTML = `<p class="record-note">${icon("pin", 14)}${note}</p>
      ${rows.length < records ? `<div class="record-page"><span>${number(rows.length)} of ${number(records)} loaded</span>
        <button type="button" data-next>Load ${Math.min(records - rows.length, 100)} more</button></div>` : ""}
      ${records > 8 ? `<label class="record-filter">${icon("search")}<input type="search"
        placeholder="${rows.length < records ? "Search loaded records" : "Find a name or place"}" aria-label="Filter this collection" value="${e(search)}"></label>` : ""}
      ${choices.length > 1 ? `<div class="record-options" role="group" aria-label="Group by">${choices.map((name) =>
        `<button type="button" data-group="${name}" aria-pressed="${field === name}">${name}</button>`).join("")}</div>` : ""}
      <div class="record-tools"><span role="status"></span><button type="button" data-expand>Expand all</button></div>
      <div class="record-groups"></div>`;
    paintGroups();
  }

  async function loadPage(collection) {
    const key = collection.dataset_key;
    const rows = pages.get(key) || [];
    const next = body.querySelector("[data-next]");
    if (next) {
      next.disabled = true;
      next.textContent = "Loading…";
    } else body.innerHTML = '<p role="status">Loading records…</p>';
    let page;
    try {
      page = await api("records", { ...params, dataset: key, offset: rows.length, limit: 100 });
      if (!page.items.length && page.total > rows.length) throw new Error("No results returned");
    } catch {
      if (!root.isConnected || current !== collection) return;
      if (next) {
        next.disabled = false;
        next.textContent = "Retry loading";
      } else body.innerHTML = '<p role="alert">Records could not load.</p><button type="button" data-next>Try again</button>';
      return;
    }
    if (!root.isConnected || current !== collection) return;
    pages.set(key, rows.concat(page.items));
    collection.records = page.total;
    paintCollection();
    if (next) (body.querySelector("[data-next]") || body.querySelector("input"))?.focus({ preventScroll: true });
  }

  function choose(collection) {
    if (collection === current) return;
    clearSelection();
    current = collection;
    field = undefined;
    body.replaceChildren();
    for (const button of root.querySelectorAll("[data-collection]"))
      button.setAttribute("aria-pressed", String(button.dataset.collection === current.dataset_key));
    if (pages.has(current.dataset_key)) paintCollection();
    else return loadPage(current);
  }
  root.addEventListener("input", paintGroups);
  root.addEventListener("click", (event) => {
    const button = event.target.closest("button");
    if (!button) return;
    const data = button.dataset;
    if (data.collection) choose(collections.find((c) => c.dataset_key === data.collection));
    else if ("next" in data) loadPage(current);
    else if (data.group) {
      field = data.group;
      for (const option of body.querySelectorAll("[data-group]"))
        option.setAttribute("aria-pressed", String(option === button));
      paintGroups();
    } else if (data.record) {
      const wasSelected = button === selected;
      clearSelection();
      if (wasSelected) return;
      const row = pages.get(current.dataset_key).find((r) => r.id === data.record);
      selected = button;
      button.setAttribute("aria-expanded", "true");
      button.insertAdjacentHTML("afterend", detail(row));
      select(row);
      button.scrollIntoView({ block: "nearest" });
    }
  });
  return choose(collections[0]);
}
