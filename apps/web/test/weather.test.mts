import "fake-indexeddb/auto";
import { assert, test } from "./t.mts";
import { FieldDB } from "../src/lib/data/db.ts";
import { create, live } from "../src/lib/data/repo.ts";
import type { Household, New, Planting, Space, Task } from "../src/lib/data/types.ts";
import { adviceLine, applyForecast, meanings, noticeJobs, read } from "../src/lib/weather-rules.ts";
import { durationWords } from "../src/lib/forecast.ts";
import { day, forecast, planting, space } from "./make.mts";

const week = (los: number[], today: Partial<ReturnType<typeof day>> = {}) => forecast(los.map((lo, i) => day(`2026-12-${String(5 + i).padStart(2, "0")}`, { lo, ...(i === 0 ? today : {}) })));

test("read: tonight's low is tomorrow morning's; frost, heat and rain from the thresholds", () => {
  const r = read(week([5, -1, 3], { hi: 12 }));
  assert.equal(r.frostTonight, true);
  assert.equal(r.frostNight, 0);
  assert.equal(r.low, -1);
  const later = read(week([5, 3, 2, 0]));
  assert.equal(later.frostTonight, false);
  assert.equal(later.frostNight, 2, "frost on the third night");
  const hot = read(week([18, 18], { hi: 30, rainMm: 15, rainSoFarMm: 5 }));
  assert.deepEqual([hot.heatToday, hot.heavyRainToday, hot.rainedToday, hot.rainDueToday], [true, true, true, true]);
});

test("notice jobs: only what applies to what's growing, tender plants first, three at most", () => {
  const spaces = [space("balc", { name: "Balcony" }), space("frame", { name: "Back garden", type: "backyard", shelter: { protections: ["cold-frame"], warm_wall: false } }), space("gh", { type: "greenhouse" }), space("sill", { type: "windowsill" })];
  const ps = [planting("basil", { crop_id: "basil", space_id: "balc" }), planting("kale", { crop_id: "kale", space_id: "frame" }), planting("leek", { crop_id: "leeks", space_id: "gh" })];
  const frost = noticeJobs("frost", ps, spaces);
  assert.equal(frost.length, 3);
  assert.equal(frost[0], "Bring the basil in, or against the house wall");
  assert.equal(frost[1], "Close the cold frame lid");
  assert.deepEqual(noticeJobs("frost", [planting("p", { crop_id: "basil", space_id: "sill" })], spaces), [], "nothing outside: no frost jobs");
  assert.deepEqual(noticeJobs("frost", [planting("p", { crop_id: "basil", space_id: "balc", status: "ended" })], spaces), []);
  assert.deepEqual(noticeJobs("rain", ps, spaces), ["Tip out the saucers after the rain", "Raise pots onto bricks so the water drains away"]);
  assert.deepEqual(noticeJobs("heat", ps, spaces), ["Open the cold frame lid", "Water deeply early tomorrow, not in the heat of the day", "Move the pots out of the afternoon sun"]);
});

test("advice: one calm line for Home, in the family's units", () => {
  assert.equal(adviceLine(week([5, -1]), read(week([5, -1])), true), "Frost tonight, down to −1°. Have the fleece ready before dark.");
  assert.equal(adviceLine(week([5, -1]), read(week([5, -1])), false), "Frost tonight, down to −1°.");
  assert.match(adviceLine(week([5, 3, 2, 0]), read(week([5, 3, 2, 0])), true), /^Mild for now, but frost is coming on Monday night\./);
  const wet = week([8, 8], { rainSoFarMm: 6 });
  assert.equal(adviceLine(wet, read(wet), true), "No frost this week. Everything outside can stay uncovered. No watering outside today. The rain has it.");
  assert.match(adviceLine(week([5, -1]), read(week([5, -1])), true, "F"), /down to 30°F|down to 30°/);
});

test("meanings: frost, rain and daylight, numbered for the weather screen", () => {
  const f = forecast([day("2026-12-05", { rainChance: 80, daylight: 7.8 * 3600 }), day("2026-12-06", { lo: -2, rainChance: 70 }), day("2026-12-07")]);
  const [frost, rain, light] = meanings(f, read(f), true);
  assert.equal(frost.t, "Frost tonight");
  assert.match(frost.x, /^Down to −2°/);
  assert.equal(rain.t, "Rain on 2 days");
  assert.equal(light.t, "7 h 50 min of daylight");
  assert.equal(durationWords(60), "barely any");
  assert.equal(durationWords(5400, true), "1h 30m");
});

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
