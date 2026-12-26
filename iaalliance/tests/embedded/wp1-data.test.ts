import { test } from "node:test";
import assert from "node:assert/strict";
import { embeddedDatabase } from "./database";
import { importWP1 } from "../../src/services/wp1-import";
import * as service from "../../src/services/wp1-dashboard";
import * as snapshot from "../../src/repositories/wp1-snapshot.repository";
import { GET as summaryRoute } from "../../src/app/api/v1/wp1/dashboard/summary/route";
import { GET as recordRoute } from "../../src/app/api/v1/wp1/dashboard/records/route";
import { GET as detailRoute } from "../../src/app/api/v1/wp1/dashboard/records/[id]/route";
import { POST as shadingRoute } from "../../src/app/api/v1/wp1/dashboard/shading/route";
test(
  "Uploaded WP1 source records drive database-backed dashboard APIs",
  { timeout: 120000 },
  async (t) => {
    const db = await embeddedDatabase();
    try {
      await t.test(
        "Imports all eleven source CSVs and is idempotent",
        async () => {
          const rows = await importWP1();
          assert.equal(rows.length, 11);
          assert.equal(
            rows.reduce((a, r) => a + r.records, 0),
            36448,
          );
          assert.ok(rows.every((r) => r.changed));
          const again = await importWP1();
          assert.ok(again.every((r) => !r.changed));
        },
      );
      await t.test(
        "Counts, metadata and map coverage come from PostgreSQL",
        async () => {
          const res = await summaryRoute(
            new Request("http://localhost/api/v1/wp1/dashboard/summary"),
          );
          assert.equal(res.status, 200);
          const s = await res.json();
          assert.equal(s.total, 36448);
          assert.equal(s.datasets.length, 11);
          const expectedCounts: Record<string, number> = {
            agrivoltaics: 39,
            "cold-chain": 394,
            "egg-production": 5099,
            "food-grains": 2892,
            fpos: 903,
            "irrigation-typology": 37,
            "land-statistics": 16286,
            mandis: 85,
            "re-tech-potential": 36,
            substations: 6210,
            "utility-solar": 4467,
          };
          for (const [key, count] of Object.entries(expectedCounts)) {
            assert.equal(
              s.datasets.find((d: { key: string }) => d.key === key)?.records,
              count,
              `unexpected record count for ${key}`,
            );
          }
          assert.ok(s.mapped > 0 && s.mapped < s.total);
          assert.ok(Array.isArray(s.places) && s.places.length > 10);
          assert.equal(s.districts, undefined);
          const maharashtra = await service.overview({ state: "Maharashtra" });
          assert.ok(Array.isArray(maharashtra.districts) && maharashtra.districts.length > 5);
          assert.equal(
            maharashtra.districts.reduce(
              (sum: number, row: { total: number }) => sum + row.total,
              0,
            ),
            maharashtra.total,
          );
          const offlineDistricts = await snapshot.districts({ state: "Maharashtra" });
          assert.equal(
            offlineDistricts.reduce((sum, row) => sum + row.total, 0),
            maharashtra.total,
          );
          assert.equal(
            s.places.reduce(
              (sum: number, row: { total: number }) => sum + row.total,
              0,
            ) <= s.total,
            true,
          );
        },
      );
      await t.test(
        "Crop legends retain units in database and snapshot mode",
        async () => {
          const query = { dataset: "food-grains", year: "2015-16" };
          const { places } = await service.overview({
            ...query,
            crops: "Rice,Cotton",
          });
          const offline = await snapshot.places({
            ...query,
            crops: ["Rice", "Cotton"],
          });
          for (const rows of [places, offline]) {
            const cotton = rows.find((p) => p.name === "Gujarat");
            assert.equal(cotton?.crop_units?.Cotton, "Lakh Bales");
            assert.equal(cotton?.crop_production?.Cotton, 84.01);
            assert.equal(cotton?.crop_sample, true);
            assert.ok(rows.some((p) => p.crop_units?.Rice === "Lakh Tonnes"));
            assert.ok(rows.every((p) => !p.top_crop));
          }
          const sameUnits = await service.overview({
            ...query,
            crops: "Wheat,Rice",
          });
          assert.ok(sameUnits.places.some((p) => p.top_crop === "Wheat"));
        },
      );
      await t.test(
        "Pagination and typed filters preserve original values and units",
        async () => {
          const response = await recordRoute(
            new Request(
              "http://localhost/api/v1/wp1/dashboard/records?dataset=food-grains&crop=Rice&season=Kharif&year=2015-16",
            ),
          );
          assert.equal(response.status, 200);
          const p = await response.json();
          assert.ok(p.items.length);
          assert.equal(p.items[0].raw.production, "127.98");
          assert.equal(p.items[0].raw.unit_name, "Lakh Tonnes");
          assert.equal(p.items[0].raw.is_dummy, "true");
          const second = await service.records({
            dataset: "egg-production",
            limit: "20",
            offset: "20",
          });
          assert.equal(second.items.length, 20);
          assert.equal(second.total, 5099);
          assert.equal(second.offset, 20);
          const bad = await recordRoute(
            new Request(
              "http://localhost/api/v1/wp1/dashboard/records?limit=100000",
            ),
          );
          assert.equal(bad.status, 400);
          const badOffset = await recordRoute(
            new Request(
              "http://localhost/api/v1/wp1/dashboard/records?offset=100000",
            ),
          );
          assert.equal(badOffset.status, 400);
        },
      );
      await t.test(
        "Map only includes valid coordinates; nearby distance is calculated",
        async () => {
          const geo = await service.features({});
          assert.ok(geo.features.length > 0);
          assert.ok(
            geo.features.every((f) =>
              f.geometry.coordinates.every(Number.isFinite),
            ),
          );
          assert.ok(
            geo.features.every((f) => {
              const key = f.properties.dataset_key;
              return (
                typeof key === "string" &&
                !["mandis", "cold-chain"].includes(key)
              );
            }),
          );
          const f = geo.features[0];
          const near = await service.nearby({
            lat: String(f.geometry.coordinates[1]),
            lng: String(f.geometry.coordinates[0]),
            radius: "1",
          });
          assert.ok(
            near.items.some(
              (r) => r.id === f.properties.id && r.distance_km < 0.001,
            ),
          );
          assert.ok(near.unavailable.some((s) => s.includes("substations")));
          await assert.rejects(() => service.nearby({ lat: "91", lng: "0" }));
        },
      );
      await t.test(
        "Record details expose every supplied column and quality issues",
        async () => {
          const eggs = await service.records({
            dataset: "egg-production",
            limit: "1",
          });
          const r = eggs.items[0];
          const res = await detailRoute(
            new Request(
              "http://localhost/api/v1/wp1/dashboard/records/" + r.id,
            ),
            { params: Promise.resolve({ id: r.id }) },
          );
          assert.equal(res.status, 200);
          const data = await res.json();
          assert.equal(data.raw.deshi_production_lakh, "127.95");
          assert.ok(
            data.quality_notes.some((n: string) => n.includes("differs")),
          );
          const roads = await service.records({
            dataset: "irrigation-typology",
            limit: "1",
          });
          assert.ok(roads.items[0].dataset_note.includes("road length"));
          const unknown = await detailRoute(
            new Request(
              "http://localhost/api/v1/wp1/dashboard/records/00000000-0000-4000-8000-000000000000",
            ),
            {
              params: Promise.resolve({
                id: "00000000-0000-4000-8000-000000000000",
              }),
            },
          );
          assert.equal(unknown.status, 404);
        },
      );
      await t.test(
        "Location scopes do not copy national data into district profiles",
        async () => {
          const p = await service.profile({
            state: "Chhattisgarh",
            district: "Durg",
          });
          assert.ok(p.counts.some((c) => c.dataset_key === "egg-production"));
          assert.ok(p.counts.every((c) => c.dataset_key !== "food-grains"));
          const filtered = await service.records({ q: "' OR 1=1 --" });
          assert.equal(filtered.total, 0);
        },
      );
      await t.test(
        "Comparison flags mixed types and backend shading uses supplied inputs only",
        async () => {
          const a = (
            await service.records({ dataset: "agrivoltaics", limit: "1" })
          ).items[0];
          const b = (
            await service.records({ dataset: "food-grains", limit: "1" })
          ).items[0];
          const compare = await service.compare({ ids: a.id + "," + b.id });
          assert.equal(compare.comparable, false);
          const response = await shadingRoute(
            new Request("http://localhost/api/v1/wp1/dashboard/shading", {
              method: "POST",
              headers: {
                "Content-Type": "application/json",
                "Sec-Fetch-Site": "same-origin",
              },
              body: JSON.stringify({
                height: 2,
                width: 2,
                pitch: 6,
                tilt: 0,
                sunElevation: 45,
              }),
            }),
          );
          assert.equal(response.status, 200);
          const data = await response.json();
          assert.ok(Math.abs(data.shadowLength - 4) < 1e-10);
          assert.ok(!("temperature" in data));
        },
      );
    } finally {
      await db.close();
    }
  },
);
