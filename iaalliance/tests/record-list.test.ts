import assert from "node:assert/strict";
import test from "node:test";
import { groupRecords } from "../public/portal/record-list.js";

test("Sector aliases are display-only and do not merge records", () => {
  const rows = ["Dairy Sector", "Dairy", "F&V", "Mixed (Dairy, F&V)", ""].map(
    (sector, id) => ({ id, name: "Same name", raw: { sector } }),
  );
  const groups = groupRecords(rows, "Sector");
  assert.deepEqual(
    groups.map(({ title, rows }) => [title, rows.length]),
    [
      ["Dairy", 2],
      ["Fruit & vegetables", 1],
      ["Mixed sectors", 1],
      ["Sector not supplied", 1],
    ],
  );
  assert.equal(groups[0].rows[0].raw.sector, "Dairy Sector");
  assert.equal(new Set(groups.flatMap((g) => g.rows)).size, rows.length);
});

test("District labels keep multiple locations intact and recent years first", () => {
  const rows = [
    { district: "Sholapur", year: "2008" },
    { district: "Solapur", year: "2020" },
    { district: "Thane, Pune", year: "2011" },
    { district: "Thane", year: "2008" },
  ].map((row) => ({ ...row, state: "Maharashtra" }));
  const districts = groupRecords(rows, "District");
  assert.deepEqual(
    districts.map((g) => g.title),
    ["Solapur", "Thane", "Thane, Pune"],
  );
  assert.deepEqual(districts[0].rows, [rows[1], rows[0]]);
  assert.deepEqual(
    groupRecords(rows, "Year").map((g) => g.title),
    ["2020", "2011", "2008"],
  );
});
