import { assert, test } from "./t.mts";
import { ownAlmanac } from "../src/own-almanac.ts";
import type { Harvest } from "../src/types.ts";
import { planting, space } from "./make.mts";

const row = (id: string) => ({ id, household_id: "h", created_at: 0, updated_at: 0, deleted_at: null, dirty: 0 as const });
const pick = (id: string, planting_id: string, picked_on: string): Harvest => ({ ...row(id), planting_id, crop_id: "spinach", amount: 1, unit: "count", measure: null, picked_by: [], picked_on, note: null, photo_ids: [] });
const balcony = space("s", { name: "Balcony" });

test("own almanac: days from sowing to the first picking, beside the guide's", () => {
  const p = planting("p1", { crop_id: "spinach", start_method: "seed", started_on: "2026-03-01" });
  const a = ownAlmanac("spinach", [p], [pick("h2", "p1", "2026-04-20"), pick("h1", "p1", "2026-04-12")], [balcony], "2026-12-18");
  assert.equal(a.guideDays, 30);
  assert.equal(a.ownDays, 42);
  assert.equal(a.past[0].line, "Sown 1 March, Balcony. First picked 42 days later.");
  assert.equal(a.compare, "Last time, your first picking came 12 days later than the guide's 30.");
});

test("own almanac: close to the guide is the same; several sowings use the middle one", () => {
  const ps = [
    planting("a", { crop_id: "spinach", start_method: "seed", started_on: "2025-03-01" }),
    planting("b", { crop_id: "spinach", start_method: "seed", started_on: "2026-03-01" }),
    planting("c", { crop_id: "spinach", start_method: "seed", started_on: "2026-08-01" }),
  ];
  const hs = [pick("1", "a", "2025-03-29"), pick("2", "b", "2026-04-02"), pick("3", "c", "2026-09-20")];
  const a = ownAlmanac("spinach", ps, hs, [balcony], "2026-12-18");
  assert.equal(a.ownDays, 32);
  assert.equal(a.compare, "Over three sowings, your first picking usually came about when the guide says (30 days).");
  // Newest first; last year's carries its year.
  assert.equal(a.past[0].planting.id, "c");
  assert.match(a.past[2].line, /^Sown 1 March 2025, Balcony\./);
});

test("own almanac: losses are told plainly; bought plants and planned ones don't count toward days", () => {
  const ps = [
    planting("lost", { crop_id: "spinach", start_method: "seed", started_on: "2026-10-01", status: "lost", lost_cause: "cold", ended_on: "2026-11-20" }),
    planting("bought", { crop_id: "spinach", start_method: "plant", started_on: "2026-04-01" }),
    planting("later", { crop_id: "spinach", start_method: "seed", started_on: "2026-12-01", status: "planned" }),
  ];
  const a = ownAlmanac("spinach", ps, [pick("1", "bought", "2026-04-10")], [balcony], "2026-12-18");
  assert.equal(a.past.length, 2);
  assert.equal(a.past[0].line, "Sown 1 October, Balcony. Lost to the cold, 20 November.");
  assert.equal(a.past[1].line, "Planted 1 April, Balcony. First picked 10 April.");
  assert.equal(a.ownDays, null);
  assert.equal(a.compare, null);
});

test("own almanac: a picking dated before the sowing counts no days", () => {
  const p = planting("p", { crop_id: "spinach", start_method: "seed", started_on: "2026-05-01" });
  const a = ownAlmanac("spinach", [p], [pick("1", "p", "2026-04-28")], [balcony], "2026-12-18");
  assert.equal(a.past[0].daysToPick, null);
  assert.equal(a.past[0].line, "Sown 1 May, Balcony. First picked 28 April.");
  assert.equal(a.compare, null);
});

test("own almanac: nothing grown yet is nothing to say", () => {
  const a = ownAlmanac("spinach", [], [], [], "2026-12-18");
  assert.equal(a.past.length, 0);
  assert.equal(a.compare, null);
});
