import { test } from "node:test";
import assert from "node:assert/strict";
import {
  redactMapFeature,
  redactObservationRow,
  redactPublicRecord,
  publicExportColumns,
} from "../src/lib/public-redaction";

test("Unlocated public rows drop fields outside the record allowlist", () => {
  const out = redactPublicRecord({
    id: "u1",
    dataset_key: "mandis",
    name: "Market call 9876543210",
    state: "Delhi",
    district: "Delhi",
    email: "hide@example.com",
    contact_person: "Hidden",
    search_text: "secret",
  });
  assert.equal(out.id, "u1");
  assert.equal(out.state, "Delhi");
  assert.ok(!String(out.name).includes("9876543210"));
  assert.equal((out as { email?: string }).email, undefined);
  assert.equal((out as { contact_person?: string }).contact_person, undefined);
  assert.equal((out as { search_text?: string }).search_text, undefined);
});

test("Public records keep allowlisted fields and scrub contact patterns", () => {
  const out = redactPublicRecord({
    id: "a",
    name: "Site call 9876543210",
    email: "hide@example.com",
    contact_person: "Hidden",
    search_text: "site 9876543210 hide@example.com full address line",
    raw: {
      capacity_mw: 2,
      owner_phone: "9876543210",
      contact_email: "a@b.co",
      contact_person: "Ravi",
      owner_name: "Hidden Owner",
      whatsapp: "9876543210",
      crop_name: "wheat",
      address: "12 Farm Road",
      contact: "9876543210",
    },
    secret: "nope",
  });
  assert.equal(out.id, "a");
  assert.match(String(out.name), /Site call/);
  assert.ok(!String(out.name).includes("9876543210"));
  assert.equal((out as { email?: string }).email, undefined);
  assert.equal((out as { contact_person?: string }).contact_person, undefined);
  assert.equal((out as { secret?: string }).secret, undefined);
  assert.equal((out as { search_text?: string }).search_text, undefined);
  assert.deepEqual(out.raw, { capacity_mw: 2, crop_name: "wheat" });
});

test("Observation rows use the field allowlist, not a deny list", () => {
  const out = redactObservationRow({
    id: "obs-1",
    crop_name: "Rice",
    production: "12.5",
    unit_name: "Lakh Tonnes",
    mystery_internal_flag: true,
    contact_desk: "desk@example.com",
    attributes: {
      capacity_mw: 1,
      staff_phone: "9876543210",
    },
  });
  assert.equal(out.id, "obs-1");
  assert.equal(out.crop_name, "Rice");
  assert.equal(out.production, "12.5");
  assert.equal(
    (out as { mystery_internal_flag?: boolean }).mystery_internal_flag,
    undefined,
  );
  assert.equal((out as { contact_desk?: string }).contact_desk, undefined);
  assert.deepEqual(out.attributes, { capacity_mw: 1 });
});

test("Map features only expose public keys and allowlisted attributes", () => {
  const out = redactMapFeature({
    kind: "facility",
    id: "f1",
    name: "Farm",
    private_note: "hidden",
    attributes: {
      capacity_value: 1.5,
      location_accuracy: "approximate",
      contact_reference: "remove",
    },
  });
  assert.equal(out.kind, "facility");
  assert.equal((out as { private_note?: string }).private_note, undefined);
  assert.deepEqual(out.attributes, {
    capacity_value: 1.5,
    location_accuracy: "approximate",
  });
});

test("Raw objects drop unknown and nested private fields", () => {
  const out = redactPublicRecord({
    id: "raw-1",
    raw: JSON.stringify({
      crop_name: "wheat",
      description: "Call 9876543210",
      nested_private: { crop_name: "rice", phone: "9876543210" },
      crops: { crop_name: "millet", contact_person: "Hidden" },
    }),
    quality_notes: ["Call 9876543210", { phone: "9876543210" }],
  });
  assert.deepEqual(out.raw, {
    crop_name: "wheat",
    crops: { crop_name: "millet" },
  });
  assert.deepEqual(out.quality_notes, ["Call"]);
});

test("Public export columns drop contact-like names", () => {
  assert.deepEqual(
    publicExportColumns([
      "name",
      "capacity_mw",
      "owner_phone",
      "contact_email",
      "source_record_id",
    ]),
    ["name", "capacity_mw"],
  );
});
