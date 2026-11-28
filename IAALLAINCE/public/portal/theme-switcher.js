const THEMES = [
  { id: "field", label: "Field Atlas", href: "/portal/themes/field.css" },
  {
    id: "cartograph",
    label: "Cartograph",
    href: "/portal/themes/cartograph.css",
  },
  { id: "ledger", label: "Solar Ledger", href: "/portal/themes/ledger.css" },
  { id: "daylight", label: "Daylight Lab", href: "/portal/themes/daylight.css" },
];

const STORAGE_KEY = "iaa-portal-theme";
const LINK_ID = "iaa-theme-skin";

function validTheme(id) {
  return THEMES.some((t) => t.id === id) ? id : "field";
}

function readInitialTheme() {
  const fromQuery = new URLSearchParams(location.search).get("theme");
  if (fromQuery) return validTheme(fromQuery);
  try {
    return validTheme(localStorage.getItem(STORAGE_KEY) || "field");
  } catch {
    return "field";
  }
}

function ensureLink() {
  let link = document.getElementById(LINK_ID);
  if (!link) {
    link = document.createElement("link");
    link.id = LINK_ID;
    link.rel = "stylesheet";
    document.head.appendChild(link);
  }
  return link;
}

export function applyTheme(id) {
  const theme = THEMES.find((t) => t.id === validTheme(id)) || THEMES[0];
  document.body.dataset.theme = theme.id;
  const link = ensureLink();
  if (theme.id === "field") {
    link.removeAttribute("href");
  } else {
    link.href = theme.href;
  }
  try {
    localStorage.setItem(STORAGE_KEY, theme.id);
  } catch {
    /* ignore */
  }
  const select = document.getElementById("theme-select");
  if (select && select.value !== theme.id) select.value = theme.id;
  return theme.id;
}

export function mountThemeSwitcher() {
  const initial = readInitialTheme();
  applyTheme(initial);

  const header = document.querySelector("body.field-workbench > header");
  if (!header || document.getElementById("theme-switcher")) return;

  const wrap = document.createElement("label");
  wrap.id = "theme-switcher";
  wrap.className = "theme-switcher";
  wrap.title = "Switch UI direction";
  wrap.innerHTML = `<span>Theme</span><select id="theme-select" aria-label="Portal theme">${THEMES.map(
    (t) => `<option value="${t.id}">${t.label}</option>`,
  ).join("")}</select><a class="theme-gallery-link" href="/portal/themes/">Gallery</a>`;

  const admin = header.querySelector(".admin-link");
  if (admin) header.insertBefore(wrap, admin);
  else header.appendChild(wrap);

  const select = wrap.querySelector("#theme-select");
  select.value = initial;
  select.addEventListener("change", () => {
    applyTheme(select.value);
    const url = new URL(location.href);
    url.searchParams.set("theme", select.value);
    history.replaceState({}, "", url);
  });
}
