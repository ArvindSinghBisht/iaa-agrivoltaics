import assert from "node:assert/strict";
import test from "node:test";
import { parseCropList, periodStartYear } from "../src/lib/wp1-period";
import * as service from "../src/services/wp1-dashboard";

test("periodStartYear reads calendar and agricultural labels", () => {
  assert.equal(periodStartYear("2015"), 2015);
  assert.equal(periodStartYear("2018-19"), 2018);
  assert.equal(periodStartYear("2024-25"), 2024);
  assert.equal(periodStartYear(""), null);
  assert.equal(periodStartYear(undefined), null);
});

test("parseCropList accepts comma lists and single crop fallback", () => {
  assert.deepEqual(parseCropList("Rice, Wheat,Rice"), ["Rice", "Wheat"]);
  assert.deepEqual(parseCropList(undefined, "Maize"), ["Maize"]);
  assert.deepEqual(parseCropList(""), []);
});

test("A year or season keeps map records that have no year or season", async () => {
  const year = await service.overview({ year: "2015" });
  assert.ok(year.mapped > 0, "year 2015 should keep undated map points");
  const national = await service.overview({ year: "2024-25" });
  assert.ok(national.mapped > 0, "a national year should keep undated map points");
  const season = await service.overview({ season: "Kharif" });
  assert.ok(season.mapped > 0, "Kharif should keep records that have no season");
  const dated = await service.records({
    dataset: "egg-production",
    year: "2015",
    limit: "20",
    offset: "0",
  });
  assert.ok(dated.total > 0);
  for (const row of dated.items) assert.equal(row.year, "2015");
});

test("Dashboard records filter by multiple crops and a year range", async () => {
  const page = await service.records({
    dataset: "food-grains",
    crops: "Rice,Wheat",
    yearFrom: "2018-19",
    yearTo: "2020-21",
    limit: "50",
    offset: "0",
  });
  assert.ok(page.total > 0);
  assert.ok(page.items.length > 0);
  for (const row of page.items) {
    assert.ok(["Rice", "Wheat"].includes(String(row.raw.crop_name)));
    const year = String(row.year || "");
    assert.ok(
      ["2018-19", "2019-20", "2020-21"].includes(year),
      `unexpected year ${year}`,
    );
  }
});
