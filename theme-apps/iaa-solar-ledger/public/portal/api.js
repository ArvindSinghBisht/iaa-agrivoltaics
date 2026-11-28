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
export const value = (v) =>
  v === "" || v === null || v === undefined ? "Not supplied" : String(v);
