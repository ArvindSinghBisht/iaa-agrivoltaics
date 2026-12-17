export const escape = (value) =>
  String(value ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );
export async function api(path, params = {}, options = {}) {
  const url = new URL("/api/v1/wp1/dashboard/" + path, location.origin);
  for (const [k, v] of Object.entries(params))
    if (v !== "" && v !== undefined && v !== null) url.searchParams.set(k, v);
  const response = await fetch(url, {
    cache: "no-store",
    ...options,
    headers: {
      Accept: "application/json",
      ...(options.body ? { "Content-Type": "application/json" } : {}),
      ...options.headers,
    },
  });
  const data = await response.json();
  if (!response.ok)
    throw new Error(
      data.error?.message ||
        "Backend request failed (" + response.status + ").",
    );
  return data;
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
