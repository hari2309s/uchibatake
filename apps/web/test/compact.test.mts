import "fake-indexeddb/auto";
import { assert, test } from "./t.mts";
import { FieldDB, setMeta } from "../src/lib/data/db.ts";
import { create, live, update } from "../src/lib/data/repo.ts";
import type { Household, New } from "@uchibatake/core/types";
import { seedDemo } from "../src/lib/demo/seed.ts";
import { compactField, tidyOncePerDay } from "../src/lib/data/compact.ts";
import { ensurePairing } from "../src/lib/family/pairing.ts";
import { exportField } from "../src/lib/export.ts";
import { applyField, readFieldZip } from "../src/lib/field-import.ts";
import { goneKey } from "@uchibatake/core/compact";
import { hourId } from "../src/lib/sensors/record.ts";

const DAY = 86_400_000;
let n = 0;
async function demo(name = "a") {
  const db = new FieldDB(`compact-${name}-${++n}`);
  await seedDemo(db, new Date(2026, 10, 23, 9, 0));
  return db;
}

test("compact: an old deletion shrinks to a note, a recent one and anything still waiting for the server stay", async () => {
  const db = await demo();
  const [a, b, c] = await live(db.spaces);
  const now = Date.now();
  await db.spaces.update(a.id, { deleted_at: now - 40 * DAY, updated_at: now - 40 * DAY, dirty: 0 });
  await db.spaces.update(b.id, { deleted_at: now - 2 * DAY, updated_at: now - 2 * DAY, dirty: 0 });
  await db.spaces.update(c.id, { deleted_at: now - 40 * DAY, updated_at: now - 40 * DAY, dirty: 1 });
  await setMeta(db, "sharing", { household: "x" });
  const r = await compactField(db, now);
  assert.equal(await db.spaces.get(a.id), undefined);
  assert.equal((await db.gone.get(goneKey("spaces", a.id)))?.updated_at, now - 40 * DAY);
  assert.ok(await db.spaces.get(b.id), "recent: stays a tombstone");
  assert.ok(await db.spaces.get(c.id), "not on the server yet: stays");
  assert.ok(r.forgotten >= 1);
  // Without server sharing, the waiting one goes too (its paired phones learn from the note).
  await db.meta.delete("sharing");
  await compactField(db, now);
  assert.equal(await db.spaces.get(c.id), undefined);
});

test("compact: sensor hours past 90 days go; recent hours and nightly readings stay", async () => {
  const db = await demo();
  const sensor = (await live(db.sensors))[0];
  const base = { household_id: sensor.household_id, created_at: 1, updated_at: 1, deleted_at: null, dirty: 0, sensor_id: sensor.id, space_id: sensor.space_id, last_at: 1, temp_min: 1, temp_max: 2, temp: 1, humidity: null, soil: null, lux: null, ph: null, ec: null, level: null, battery: null } as const;
  await db.sensor_hours.bulkPut([
    { ...base, id: hourId(sensor.id, "2024-01-01T03"), hour: "2024-01-01T03" },
    { ...base, id: hourId(sensor.id, "2099-01-01T03"), hour: "2099-01-01T03" },
  ] as never);
  const readings = (await db.readings.toArray()).length;
  const r = await compactField(db);
  assert.ok(r.hours >= 1);
  assert.equal(await db.sensor_hours.get(hourId(sensor.id, "2024-01-01T03")), undefined);
  assert.ok(await db.sensor_hours.get(hourId(sensor.id, "2099-01-01T03")));
  assert.equal((await db.readings.toArray()).length, readings);
  // Once a day: a second call the same day does nothing.
  await tidyOncePerDay(db);
  await db.sensor_hours.put({ ...base, id: hourId(sensor.id, "2024-01-02T03"), hour: "2024-01-02T03" } as never);
  await tidyOncePerDay(db);
  assert.ok(await db.sensor_hours.get(hourId(sensor.id, "2024-01-02T03")), "already tidied today");
});

test("compact: a phone that missed a deletion learns it from the note in a family file, and the old copy can't bring it back", async () => {
  const sams = await demo("sam");
  await ensurePairing(sams);
  // Rosie's phone: a copy of the field from before the deletion.
  const rosies = new FieldDB(`compact-rosie-${++n}`);
  const id = `guest-${n}`;
  await create(rosies.households, { id, name: "Our field", place: "", address: null, area: null, climate: null, season_table: null, since: "2026-12-07", people_count: null, likes: [], diet: [], experience: null, onboarded_at: null } as unknown as New<Household>, id);
  const before = await readFieldZip(await exportField(sams, { forFamily: true, deletions: true, photos: false }));
  if (typeof before === "string") throw new Error(before);
  await applyField(rosies, before.data, before.files);
  const space = (await live(sams.spaces))[0];
  // Deleted on Sam's phone long ago, then shrunk to a note.
  await update(sams.spaces, space.id, { deleted_at: Date.now() - 40 * DAY });
  await sams.spaces.update(space.id, { updated_at: Date.now() - 40 * DAY });
  await compactField(sams);
  assert.equal(await sams.spaces.get(space.id), undefined);
  // Rosie's file (her old copy) doesn't bring it back to Sam's phone.
  const fromRosie = await readFieldZip(await exportField(rosies, { forFamily: true, deletions: true, photos: false }));
  if (typeof fromRosie === "string") throw new Error(fromRosie);
  await applyField(sams, fromRosie.data, fromRosie.files);
  assert.equal(await sams.spaces.get(space.id), undefined, "still gone");
  // Sam's file tells Rosie's phone: her copy becomes a tombstone.
  const fromSam = await readFieldZip(await exportField(sams, { forFamily: true, deletions: true, photos: false }));
  if (typeof fromSam === "string") throw new Error(fromSam);
  await applyField(rosies, fromSam.data, fromSam.files);
  assert.ok((await rosies.spaces.get(space.id))?.deleted_at, "deleted on Rosie's phone too");
  assert.equal((await live(rosies.spaces)).some((s) => s.id === space.id), false);
});
