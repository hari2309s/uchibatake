import "fake-indexeddb/auto";
import { assert, test } from "./t.mts";
import { FieldDB } from "../src/lib/data/db.ts";
import { create, live } from "../src/lib/data/repo.ts";
import type { Household, New, Planting, Space, Task } from "@uchibatake/core/types";
import { applyForecast } from "../src/lib/apply-forecast.ts";
import { day, forecast, planting, space } from "./make.mts";

const week = (los: number[], today: Partial<ReturnType<typeof day>> = {}) => forecast(los.map((lo, i) => day(`2026-12-${String(5 + i).padStart(2, "0")}`, { lo, ...(i === 0 ? today : {}) })));

async function field(spaces: Space[], ps: Planting[]) {
  const db = new FieldDB(`weather-${Math.random()}`);
  await create(db.households, { id: "h", name: "Our field", place: "De Pijp", address: null } as unknown as New<Household>, "h");
  for (const s of spaces) await create(db.spaces, s as unknown as New<Space>, "h");
  for (const p of ps) await create(db.plantings, p as unknown as New<Planting>, "h");
  return db;
}

test("apply: a frost notice with its jobs and a fleece job, once per day however often it runs", async () => {
  const db = await field([space("balc", { name: "Balcony" })], [planting("basil", { crop_id: "basil", space_id: "balc" })]);
  const f = week([5, -2]);
  await applyForecast(db, f, "h", "2026-12-05");
  await applyForecast(db, f, "h", "2026-12-05");
  const notices = await live(db.notices);
  assert.equal(notices.length, 1);
  assert.equal(notices[0].kind, "frost");
  assert.equal(notices[0].low, -2);
  assert.equal(notices[0].remind_at, "16:00", "an hour before sunset");
  const fleece = (await live(db.tasks)).filter((t) => t.rule_key === "weather:fleece:2026-12-05");
  assert.equal(fleece.length, 1);
});

test("apply: no notice when nothing growing needs it", async () => {
  const db = await field([space("sill", { type: "windowsill" })], [planting("basil", { crop_id: "basil", space_id: "sill" })]);
  await applyForecast(db, week([5, -2]), "h", "2026-12-05");
  assert.equal((await live(db.notices)).length, 0);
  assert.equal((await live(db.tasks)).length, 0);
});

test("apply: rain that has fallen skips today's outdoor watering, never indoor", async () => {
  const db = await field([space("balc"), space("sill", { type: "windowsill" })], [planting("k", { space_id: "balc" })]);
  const base = { detail: null, how: null, why: null, planting_ids: [], due_on: "2026-12-05", due_time: null, slot: null, assignee_id: null, done_at: null, done_by: null, snoozed_until: null, skipped_at: null, source: "rule" as const, rule_key: null };
  await create(db.tasks, { ...base, id: "out", title: "Water the balcony", space_id: "balc" } as unknown as New<Task>, "h");
  await create(db.tasks, { ...base, id: "in", title: "Water the windowsill", space_id: "sill" } as unknown as New<Task>, "h");
  await applyForecast(db, week([8, 8], { rainSoFarMm: 7 }), "h", "2026-12-05");
  assert.ok((await db.tasks.get("out"))!.skipped_at);
  assert.equal((await db.tasks.get("in"))!.skipped_at, null);
});

test("apply: a cold frame is aired on a mild dry day and closed before a near-frost night", async () => {
  const db = await field([space("frame", { name: "Back garden", type: "backyard", shelter: { protections: ["cold-frame"], warm_wall: false } })], [planting("k", { space_id: "frame" })]);
  await applyForecast(db, week([5, 1], { hi: 12, rainChance: 10 }), "h", "2026-12-05");
  const titles = (await live(db.tasks)).map((t) => t.title).sort();
  assert.deepEqual(titles, ["Air the cold frame", "Close the cold frame"]);
});
