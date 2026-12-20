import { assert, test } from "./t.mts";
import { isRowOf, misfit } from "../src/row-shape.ts";

const env = { id: "p1", household_id: "h", created_at: 1, updated_at: 2, deleted_at: null, dirty: 0 };
const planting = { ...env, crop_id: "kale", own_name: null, nickname: null, space_id: "s1", start_method: "seed", started_on: "2026-03-01", status: "growing", ended_on: null, lost_cause: null, quantity_note: null };
const space = { ...env, id: "s1", name: "Balcony", type: "balcony", facing: "S", sun_checks: null, sun: "full", size: "m", size_note: null, containers: ["pots"], ground: null, plan: [], rack: null, greenhouse: null, sort: 0 };

test("row shape: a whole row fits; extra fields from a newer build pass", () => {
  assert.equal(misfit("plantings", planting), null);
  assert.ok(isRowOf("plantings", { ...planting, colour: "purple" }));
});

test("row shape: a missing or mistyped field, or a word this build doesn't know, doesn't fit", () => {
  const { started_on: _gone, ...noStart } = planting;
  void _gone;
  assert.equal(misfit("plantings", noStart), "started_on missing");
  assert.equal(misfit("plantings", { ...planting, started_on: 20260301 }), "started_on doesn't fit");
  assert.equal(misfit("plantings", { ...planting, status: "sleeping" }), "status doesn't fit", "a newer build's status");
  assert.equal(misfit("spaces", { ...space, type: "rooftop" }), "type doesn't fit");
  assert.equal(misfit("spaces", { ...space, containers: ["pots", 3] }), "containers doesn't fit");
  assert.equal(misfit("tasks", { ...env, title: "Water", planting_ids: "p1" }), "detail missing");
  assert.equal(misfit("harvests", { ...env, planting_id: null, crop_id: null, amount: Number.NaN, unit: "g", measure: null, picked_by: [], picked_on: "2026-06-01", note: null, photo_ids: [] }), "amount doesn't fit");
  assert.equal(misfit("plantings", { name: "no envelope" }), "not a row");
});

test("row shape: optional fields (added later) may be absent; nullable ones may be null", () => {
  assert.equal(misfit("spaces", space), null, "an older build's space has no water, shelter or night_low");
  assert.equal(misfit("spaces", { ...space, water: null, night_low: 3 }), null);
  assert.equal(misfit("spaces", { ...space, night_low: "cold" }), "night_low doesn't fit");
  assert.equal(misfit("plantings", { ...planting, crop_id: null, own_name: "Grandma's beans" }), null);
  // K10: who a child's picking job is for; jobs from before it have none.
  const job = { ...env, title: "Pick 5 chives", detail: null, how: null, why: null, space_id: null, planting_ids: [], due_on: "2026-12-18", due_time: null, slot: null, assignee_id: "m-fleur", done_at: null, done_by: null, snoozed_until: null, skipped_at: null, source: "user", rule_key: null };
  assert.equal(misfit("tasks", job), null);
  assert.equal(misfit("tasks", { ...job, for_id: "m-ida" }), null);
  assert.equal(misfit("tasks", { ...job, for_id: 7 }), "for_id doesn't fit");
  // K04/K05: what the list asked, shared like the list.
  const asked = { ...env, kind: "asked", name: "Courgette", qty: "lots", crop_id: "courgette", added_by: null, added_on: "2026-08-20", bought_at: null, picked_on: null, cleared_at: null, buy_until: null, recipe_id: null, task_id: null };
  assert.equal(misfit("list_items", asked), null);
  assert.equal(misfit("list_items", { ...asked, kind: "wondered" }), "kind doesn't fit");
  // K10: the job's stamp an item last followed; items from before it have none.
  const item = { ...env, kind: "item", name: "Chives", qty: null, crop_id: "chives", added_by: null, added_on: "2026-12-18", bought_at: null, picked_on: null, cleared_at: null, buy_until: null, recipe_id: null, task_id: "t1" };
  assert.equal(misfit("list_items", item), null);
  assert.equal(misfit("list_items", { ...item, job_seen: null }), null);
  assert.equal(misfit("list_items", { ...item, job_seen: 1765000000000 }), null);
  assert.equal(misfit("list_items", { ...item, job_seen: "yes" }), "job_seen doesn't fit");
});

test("row shape: a deleted row only needs its envelope (it's never shown)", () => {
  assert.equal(misfit("plantings", { ...env, deleted_at: 5 }), null);
});

test("row shape: a phone's own fields (the street address) may be absent: family phones never get them", () => {
  const household = { ...env, id: "h", name: "Our field", place: "", area: null, climate: null, season_table: null, since: "2026-01-01", people_count: null, likes: [], diet: [], experience: null, onboarded_at: null };
  assert.equal(misfit("households", household), null, "no address: as a family file carries it");
  assert.equal(misfit("households", { ...household, address: 12 }), "address doesn't fit", "but never the wrong type");
});
