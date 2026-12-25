/** Keep map quantities separate from the number of source records. */
export type CropOutput = {
  crop_production?: Record<string, number>;
  crop_units?: Record<string, string>;
  crop_sample?: boolean;
  top_crop?: string | null;
};

export function addCropOutput(
  place: CropOutput,
  crop: string,
  unit: string,
  production: number,
  sample: boolean,
) {
  if (!crop || !unit || !Number.isFinite(production) || production < 0) return;
  const units = (place.crop_units ??= Object.create(null));
  const output = (place.crop_production ??= Object.create(null));
  if (sample) place.crop_sample = true;
  if (units[crop] !== undefined && units[crop] !== unit) {
    // A crop reported in different units cannot have a meaningful sum.
    units[crop] = "";
    delete output[crop];
  } else {
    units[crop] = unit;
    output[crop] = (output[crop] ?? 0) + production;
  }
}

export function rankCropOutput(places: CropOutput[]) {
  // A single colour scale also needs comparable units across states.
  const byCrop = new Map<string, string>();
  for (const place of places) {
    for (const [crop, unit] of Object.entries(place.crop_units ?? {})) {
      if (byCrop.has(crop) && byCrop.get(crop) !== unit) byCrop.set(crop, "");
      else byCrop.set(crop, unit);
    }
  }
  const units = new Set([...byCrop.values()].filter(Boolean));
  for (const place of places) {
    for (const crop of Object.keys(place.crop_units ?? {})) {
      if (!byCrop.get(crop)) {
        delete place.crop_units?.[crop];
        delete place.crop_production?.[crop];
      }
    }
    const values = Object.entries(place.crop_production ?? {});
    // A comparison must be valid across the whole map, not just one state.
    place.top_crop =
      values.length && units.size === 1
        ? values.sort(([a, x], [b, y]) => y - x || a.localeCompare(b))[0][0]
        : null;
  }
}
