import "fake-indexeddb/auto";
import { assert, test } from "./t.mts";
import { FieldDB, setMeta } from "../src/lib/data/db.ts";
import { create, getSettings, live, update } from "../src/lib/data/repo.ts";
import { seedDemo } from "../src/lib/demo/seed.ts";
import { exportField, zip } from "../src/lib/export.ts";
import { importField } from "../src/lib/field-import.ts";
import { unzip } from "../src/lib/unzip.ts";
import { space } from "./make.mts";
import type { Household, New, Space } from "@uchibatake/core/types";

let n = 0;
async function demo() {
  const db = new FieldDB(`import-demo-${++n}`);
  await seedDemo(db, new Date(2026, 10, 23, 9, 0));
  return db;
}
/** A new phone: a guest's empty field, as onboarding leaves it before anything is added. */
async function emptyPhone(id = `guest-${++n}`) {
  const db = new FieldDB(`import-empty-${n}`);
  await create(db.households, { id, name: "Our field", place: "", address: null, area: null, climate: null, season_table: null, since: "2026-12-07", people_count: null, likes: [], diet: [], experience: null, onboarded_at: null } as unknown as New<Household>, id);
  return db;
}

test("import: an empty phone takes the exported field whole: its id, its rows, its settings", async () => {
  const from = await demo();
  const to = await emptyPhone();
  const r = await importField(to, await exportField(from));
  assert.equal(r.ok, true);
  assert.equal((r as { kind: string }).kind, "adopted");
  const [h] = await live(to.households);
  assert.equal(h.id, (await live(from.households))[0].id, "the field keeps its id (so its family phones still recognise it)");
  assert.equal((await live(to.spaces)).length, (await live(from.spaces)).length);
  assert.equal((await live(to.plantings)).length, (await live(from.plantings)).length);
  assert.equal((await live(to.households)).length, 1, "the empty field made way");
  assert.deepEqual(await getSettings(to), await getSettings(from));
});

test("import: the same file again changes nothing; an edit made elsewhere comes in alone", async () => {
  const from = await demo();
  const to = await emptyPhone();
  await importField(to, await exportField(from));
  const again = await importField(to, await exportField(from));
  assert.deepEqual(again, { ok: true, kind: "merged", changes: 0, photos: 0 });
  const space = (await live(from.spaces))[0];
  await update(from.spaces, space.id, { name: "The long balcony" });
  const edit = await importField(to, await exportField(from));
  assert.equal((edit as { changes: number }).changes, 1);
  assert.equal((await to.spaces.get(space.id))!.name, "The long balcony");
});

test("import: a different field is refused while this phone has its own; so is a field shared through an account", async () => {
  const from = await demo();
  const mine = await emptyPhone();
  await create(mine.spaces, { name: "My sill", type: "windowsill", facing: null, sun_checks: null, sun: null, size: null, size_note: null, containers: [], ground: null, plan: [], rack: null, greenhouse: null, sort: 0 } as unknown as New<Space>, (await live(mine.households))[0].id);
  assert.deepEqual(await importField(mine, await exportField(from)), { ok: false, problem: "different-field" });
  assert.equal((await live(mine.spaces)).length, 1, "nothing of theirs came in");
  const shared = await emptyPhone();
  await setMeta(shared, "sharing", { household: "x", role: "owner" });
  assert.deepEqual(await importField(shared, await exportField(from)), { ok: false, problem: "sharing-on" });
});

test("import: a file that isn't a field says so", async () => {
  const to = await emptyPhone();
  assert.deepEqual(await importField(to, new Blob(["hello"])), { ok: false, problem: "not-a-field" });
});

/** A one-file ZIP with a deflated entry, made here by hand; `says` is the unpacked size it claims. */
async function deflatedZip(text: Uint8Array, says = text.length): Promise<Blob> {
  const deflated = new Uint8Array(await new Response(new Blob([text as BlobPart]).stream().pipeThrough(new CompressionStream("deflate-raw"))).arrayBuffer());
  const name = new TextEncoder().encode("a.json");
  const local = new DataView(new ArrayBuffer(30));
  local.setUint32(0, 0x04034b50, true);
  local.setUint16(8, 8, true);
  local.setUint32(18, deflated.length, true);
  local.setUint32(22, says, true);
  local.setUint16(26, name.length, true);
  const cen = new DataView(new ArrayBuffer(46));
  cen.setUint32(0, 0x02014b50, true);
  cen.setUint16(10, 8, true);
  cen.setUint32(20, deflated.length, true);
  cen.setUint32(24, says, true);
  cen.setUint16(28, name.length, true);
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true);
  end.setUint16(8, 1, true);
  end.setUint16(10, 1, true);
  end.setUint32(12, 46 + name.length, true);
  end.setUint32(16, 30 + name.length + deflated.length, true);
  return new Blob([local.buffer, name, deflated, cen.buffer, name, end.buffer] as BlobPart[]);
}

test("unzip: a file that unpacks to more than it says (a ZIP bomb) is refused, not unpacked", async () => {
  const zeros = new Uint8Array(5_000_000);
  assert.equal(await unzip(await deflatedZip(zeros, 1000)), null);
  assert.equal((await unzip(await deflatedZip(zeros)))!.get("a.json")!.length, 5_000_000, "honest about its size: fine");
});

test("unzip: reads the export's stored files, and deflated ones (a ZIP made again elsewhere)", async () => {
  const files = await unzip(await exportField(await demo()));
  assert.ok(files!.get("field.json")!.length > 1000);
  // A one-file ZIP with a deflated entry, made here by hand.
  const text = new TextEncoder().encode('{"hello":"field"}'.repeat(20));
  const zipped = await deflatedZip(text);
  const got = await unzip(zipped);
  assert.equal(new TextDecoder().decode(got!.get("a.json")), '{"hello":"field"}'.repeat(20));
  assert.equal(await unzip(new Blob(["not a zip"])), null);
});

test("empty field: the family set up in onboarding and a deleted photo leave it empty; a plant doesn't", async () => {
  const { isEmptyField } = await import("../src/lib/field-import.ts");
  const phone = await emptyPhone();
  const h = (await live(phone.households))[0].id;
  await create(phone.members, { name: "Sam", kind: "adult", mark: { kind: "letter" }, role: "owner", user_id: null, sort: 0 } as never, h);
  await phone.photos.put({ id: "ph", household_id: h, created_at: 0, updated_at: 1, deleted_at: 2, dirty: 0, blob: new Blob(["x"]), mime: "image/jpeg", width: 1, height: 1, owner_table: "plantings", owner_id: "p" });
  assert.equal(await isEmptyField(phone), true);
  await create(phone.plantings, { crop_id: "kale", own_name: null, nickname: null, space_id: "s", start_method: "plant", started_on: "2026-12-07", status: "growing", ended_on: null, lost_cause: null, quantity_note: null } as never, h);
  assert.equal(await isEmptyField(phone), false);
});

test("import: rows that aren't rows, and photos that aren't images, stay out", async () => {
  const { readFieldJson } = await import("@uchibatake/core/field-file");
  // A whole space comes in; not a row, nonsense, and a row that isn't a whole space (row-shape.ts) don't.
  const data = readFieldJson({ format: "uchibatake-field-1", spaces: [space("s1"), { id: "s2" }, "nonsense", { id: "s3", household_id: "h", updated_at: 1, deleted_at: null }] });
  assert.deepEqual((data as { tables: { spaces: { id: string }[] } }).tables.spaces.map((r) => r.id), ["s1"]);
  // A file whose photos say they're web pages: the field comes in, those photos don't.
  const from = await demo();
  const h = (await live(from.households))[0].id;
  await from.photos.put({ id: "ph1", household_id: h, created_at: 1, updated_at: 1, deleted_at: null, dirty: 0, blob: new Blob([new Uint8Array([1, 2, 3])], { type: "image/jpeg" }), mime: "image/jpeg", width: 1, height: 1, owner_table: "plantings", owner_id: "p" });
  const good = await importField(await emptyPhone(), await exportField(from));
  assert.equal((good as { photos: number }).photos, 1, "an image comes in");
  const files = (await unzip(await exportField(from)))!;
  const json = JSON.parse(new TextDecoder().decode(files.get("field.json")));
  assert.equal(json.photos.length, 1);
  for (const p of json.photos) p.mime = "text/html";
  files.set("field.json", new TextEncoder().encode(JSON.stringify(json)));
  const to = await emptyPhone();
  const r = await importField(to, zip([...files].map(([name, data]) => ({ name, data }))));
  assert.equal(r.ok, true);
  assert.equal((r as { photos: number }).photos, 0);
  assert.equal(await to.photos.count(), 0);
});

test("import: a row filed under another household doesn't come in", async () => {
  const files = (await unzip(await exportField(await demo())))!;
  const json = JSON.parse(new TextDecoder().decode(files.get("field.json")));
  const stray = json.spaces[0].id;
  json.spaces[0].household_id = "someone-else";
  files.set("field.json", new TextEncoder().encode(JSON.stringify(json)));
  const to = await emptyPhone();
  assert.equal((await importField(to, zip([...files].map(([name, data]) => ({ name, data }))))).ok, true);
  assert.equal(await to.spaces.get(stray), undefined);
  assert.equal(await to.spaces.count(), json.spaces.length - 1);
});

test("photos: this phone's thumbnail stays on this phone, and one in a file is never taken", async () => {
  const from = await demo();
  const h = (await live(from.households))[0].id;
  const jpeg = (b: number[]) => new Blob([new Uint8Array(b)], { type: "image/jpeg" });
  await from.photos.put({ id: "ph1", household_id: h, created_at: 1, updated_at: 1, deleted_at: null, dirty: 0, blob: jpeg([1, 2, 3]), thumb: jpeg([9]), mime: "image/jpeg", width: 1, height: 1, owner_table: "plantings", owner_id: "p" });
  const files = (await unzip(await exportField(from)))!;
  const json = JSON.parse(new TextDecoder().decode(files.get("field.json")));
  assert.equal("thumb" in json.photos[0], false, "the file carries the photo, not the thumbnail");
  // A file that says it has one (it can only be text here) doesn't put that into the database.
  json.photos[0].thumb = "not a picture";
  files.set("field.json", new TextEncoder().encode(JSON.stringify(json)));
  const to = await emptyPhone();
  await importField(to, zip([...files].map(([name, data]) => ({ name, data }))));
  const got = await to.photos.get("ph1");
  assert.ok(got, "the photo comes in");
  assert.equal(got!.thumb, undefined, "its thumbnail is made on this phone");
});
