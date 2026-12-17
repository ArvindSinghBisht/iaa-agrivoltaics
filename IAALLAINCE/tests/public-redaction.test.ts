import { test } from "node:test";
import assert from "node:assert/strict";
import {
  redactMapFeature,
  redactPublicRecord,
  publicExportColumns,
} from "../src/lib/public-redaction";

test("Public records keep allowlisted fields and scrub contact patterns", () => {
  const out = redactPublicRecord({
    id: "a",
    name: "Site call 9876543210",
    email: "hide@example.com",
    contact_person: "Hidden",
    raw: {
      capacity_mw: 2,
      owner_phone: "9876543210",
      contact_email: "a@b.co",
      contact_person: "Ravi",
      owner_name: "Hidden Owner",
      whatsapp: "9876543210",
      crop_name: "wheat",
    },
    secret: "nope",
  });
  assert.equal(out.id, "a");
  assert.match(String(out.name), /Site call/);
  assert.ok(!String(out.name).includes("9876543210"));
  assert.equal((out as { email?: string }).email, undefined);
  assert.equal((out as { contact_person?: string }).contact_person, undefined);
  assert.equal((out as { secret?: string }).secret, undefined);
  assert.deepEqual(out.raw, { capacity_mw: 2, crop_name: "wheat" });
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
