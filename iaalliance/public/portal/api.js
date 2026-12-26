export const escape = (value) =>
  String(value ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );
const readCache = new Map();
const inflight = new Map();
const READ_CACHE_MS = 30000;

let reloadUntil = 0;

export function clearApiCache() {
  readCache.clear();
  /* Refresh must see a database edit even while the browser still holds a short cache. */
  reloadUntil = Date.now() + 4000;
}

function wait(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function api(path, params = {}, options = {}) {
  const url = new URL("/api/v1/wp1/dashboard/" + path, location.origin);
  for (const [k, v] of Object.entries(params))
    if (v !== "" && v !== undefined && v !== null) url.searchParams.set(k, v);
  const method = String(options.method || "GET").toUpperCase();
  const key = method + " " + url.pathname + url.search;
  const cacheable = method === "GET" && !options.body;
  if (cacheable) {
    const hit = readCache.get(key);
    if (hit && Date.now() - hit.at < READ_CACHE_MS) return hit.data;
    if (inflight.has(key)) return inflight.get(key);
  }
  const run = (async () => {
    let lastError = null;
    for (let attempt = 0; attempt < 3; attempt++) {
      const response = await fetch(url, {
        cache: Date.now() < reloadUntil ? "reload" : "default",
        ...options,
        headers: {
          Accept: "application/json",
          ...(options.body ? { "Content-Type": "application/json" } : {}),
          ...options.headers,
        },
      });
      const data = await response.json();
      if (response.ok) {
        if (cacheable) readCache.set(key, { at: Date.now(), data });
        return data;
      }
      lastError = new Error(
        data.error?.message ||
          "Backend request failed (" + response.status + ").",
      );
      if (response.status !== 429 || attempt === 2) throw lastError;
      const retryAfter = Number(response.headers.get("Retry-After"));
      const pause = Number.isFinite(retryAfter)
        ? Math.min(Math.max(retryAfter, 1), 8) * 1000
        : 1500 * (attempt + 1);
      await wait(pause);
    }
    throw lastError;
  })();
  if (cacheable) inflight.set(key, run);
  try {
    return await run;
  } finally {
    if (cacheable) inflight.delete(key);
  }
}
export const label = (k) =>
  String(k)
    .replace(/_/g, " ")
    .replace(/\b\w/g, (c) => c.toUpperCase());
const SLUG_ACRONYMS = new Set([
  "fpo",
  "nfsm",
  "icar",
  "itsl",
  "viuc",
  "pes",
  "iimr",
  "goa",
  "uk",
  "up",
  "mp",
  "ap",
]);
/** Turn slug-like tokens (fpo_hub) into readable labels; leave normal prose alone. */
export const value = (v) => {
  if (v === "" || v === null || v === undefined) return "Not supplied";
  const s = String(v).trim();
  if (!s) return "Not supplied";
  if (/^[a-z0-9]+(?:_[a-z0-9]+)+$/i.test(s)) {
    return s
      .split("_")
      .map((part) => {
        const lower = part.toLowerCase();
        if (SLUG_ACRONYMS.has(lower)) return lower.toUpperCase();
        return part.charAt(0).toUpperCase() + lower.slice(1);
      })
      .join(" ");
  }
  return s;
};
