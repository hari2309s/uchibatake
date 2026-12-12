import { assert, test } from "./t.mts";
import { fieldIdOf, planImport, readFieldJson, FIELD_FORMAT } from "../src/field-file.ts";
import { space } from "./make.mts";

const row = (id: string, over: Record<string, unknown> = {}) => ({ id, household_id: "h1", created_at: 0, updated_at: 5, deleted_at: null, dirty: 0, ...over });

const household = (id: string) => row(id, { name: "Our field", place: "", address: null, area: null, climate: null, season_table: null, since: "2026-01-01", people_count: null, likes: [], diet: [], experience: null, onboarded_at: null });

test("field file: an export reads back, tables and photos, and nothing that isn't a row of its table", () => {
  const d = readFieldJson({
    format: FIELD_FORMAT,
    settings: { units: "F" },
    households: [household("h1")],
    // A whole space; something that isn't a row; a row that isn't a whole space (rows are checked per table: row-shape.ts).
    spaces: [{ ...space("s1"), household_id: "h1" }, { nope: 1 }, row("s2")],
    photos: [{ ...row("p1"), file: "photos/p1.jpeg" }],
    extra: [row("x")],
  });
  assert.ok(d && !("newer" in d));
  const f = d as Exclude<typeof d, null | { newer: true }>;
  assert.equal(f.tables.spaces!.length, 1);
  assert.equal(f.photos.length, 1);
  assert.equal(f.settings!.units, "F");
  assert.equal("extra" in f.tables, false);
  assert.equal(fieldIdOf(f), "h1");
});

test("field file: not a field, or from a newer version, says so", () => {
  assert.equal(readFieldJson({ hello: 1 }), null);
  assert.equal(readFieldJson(null), null);
  assert.deepEqual(readFieldJson({ format: "uchibatake-field-9" }), { newer: true });
});

test("import: empty phone takes the field; same field merges; another field is refused; sharing through an account is refused", () => {
  assert.equal(planImport({ fieldId: "guest-1", empty: true, sharing: false }, "h1"), "adopt");
  assert.equal(planImport({ fieldId: "h1", empty: false, sharing: false }, "h1"), "merge");
  assert.equal(planImport({ fieldId: "h1", empty: true, sharing: false }, "h1"), "merge");
  assert.equal(planImport({ fieldId: "guest-1", empty: false, sharing: false }, "h1"), "different-field");
  assert.equal(planImport({ fieldId: "h1", empty: false, sharing: true }, "h1"), "sharing-on");
});

test("photoMime: JPEG, PNG, WebP and HEIC photos; JPEG when it doesn't say; never SVG or a page", async () => {
  const { photoMime } = await import("../src/field-file.ts");
  assert.equal(photoMime("image/jpeg"), "image/jpeg");
  assert.equal(photoMime("image/JPEG"), "image/jpeg");
  assert.equal(photoMime("image/heic"), "image/heic");
  assert.equal(photoMime(undefined), "image/jpeg");
  assert.equal(photoMime(""), "image/jpeg");
  for (const bad of ["image/svg+xml", "text/html", "application/javascript", 5]) assert.equal(photoMime(bad), null, String(bad));
});
