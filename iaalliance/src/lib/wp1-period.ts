/** First calendar year encoded in a WP1 period label (`2018-19` → 2018, `2015` → 2015). */
export function periodStartYear(value: string | null | undefined): number | null {
  if (!value) return null;
  const match = String(value).match(/^(\d{4})/);
  if (!match) return null;
  const year = Number(match[1]);
  return Number.isFinite(year) ? year : null;
}

/** Split a comma-separated crops query into unique, trimmed names (max 40). */
export function parseCropList(
  crops: string | string[] | undefined,
  crop?: string,
): string[] {
  const raw = Array.isArray(crops)
    ? crops
    : typeof crops === "string"
      ? crops.split(",")
      : [];
  const fromList = [
    ...new Set(raw.map((name) => String(name).trim()).filter(Boolean)),
  ].slice(0, 40);
  if (fromList.length) return fromList;
  const single = crop?.trim();
  return single ? [single] : [];
}
