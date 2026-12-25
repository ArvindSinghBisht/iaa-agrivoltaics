import assert from "node:assert/strict";
import test from "node:test";
import {
  addCropOutput,
  rankCropOutput,
  type CropOutput,
} from "../src/lib/crop-output";

test("Zero is observed output, while missing or invalid quantities are not", () => {
  const place: CropOutput = {};
  addCropOutput(place, "Wheat", "Lakh Tonnes", NaN, true);
  addCropOutput(place, "Wheat", "Lakh Tonnes", -1, true);
  addCropOutput(place, "Rice", "Lakh Tonnes", 0, true);
  rankCropOutput([place]);
  assert.equal(place.crop_production?.Wheat, undefined);
  assert.equal(place.crop_production?.Rice, 0);
  assert.equal(place.top_crop, "Rice");
  assert.ok(place.crop_sample);
});

test("Conflicting units cannot share a scale within or across states", () => {
  const a: CropOutput = {};
  const b: CropOutput = {};
  addCropOutput(a, "Wheat", "Lakh Tonnes", 1, false);
  addCropOutput(b, "Wheat", "Tonnes", 100, false);
  addCropOutput(a, "Cotton", "Lakh Bales", 7, false);
  addCropOutput(a, "Cotton", "Bales", 20, false);
  rankCropOutput([a, b]);
  for (const place of [a, b]) {
    assert.equal(place.crop_production?.Wheat, undefined);
    assert.equal(place.crop_production?.Cotton, undefined);
    assert.equal(place.top_crop, null);
  }
});
