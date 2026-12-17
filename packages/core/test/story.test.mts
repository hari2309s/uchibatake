import { assert, test } from "./t.mts";
import { plantStory } from "../src/story.ts";
import type { Harvest, JournalEntry, Planting } from "../src/types.ts";

const row = { household_id: "h", created_at: 0, updated_at: 0, deleted_at: null, dirty: 0 as const };
const kale = { ...row, id: "kale", crop_id: "kale", own_name: null, nickname: null, space_id: "s", start_method: "plant", started_on: "2026-09-10", status: "growing", ended_on: null, lost_cause: null, quantity_note: null } as Planting;
const page = (id: string, on: string, over: Partial<JournalEntry> = {}) => ({ ...row, id, writer_id: "m", written_on: on, title: null, text: id, seal: null, planting_ids: ["kale"], space_ids: [], photo_ids: [], kind: "note", ...over }) as JournalEntry;
const picked = (id: string, on: string) => ({ ...row, id, planting_id: "kale", crop_id: "kale", amount: 1, unit: "count", measure: null, picked_by: [], picked_on: on, note: null, photo_ids: [] }) as Harvest;

test("a plant's story: start, its pages and its pickings, oldest first", () => {
  const story = plantStory(kale, [page("late", "2026-11-02"), page("other", "2026-10-01", { planting_ids: ["peas"] }), page("early", "2026-10-05")], [picked("p1", "2026-10-20")]);
  assert.deepEqual(story.map((m) => `${m.kind}:${m.on}`), ["start:2026-09-10", "page:2026-10-05", "harvest:2026-10-20", "page:2026-11-02"]);
});

test("a plant's story: a 収 page tells its day's picking, and a page on the first day belongs to the start", () => {
  const first = page("first", "2026-09-10");
  const story = plantStory(kale, [page("pick", "2026-10-20", { seal: "収" }), first], [picked("p1", "2026-10-20"), picked("p2", "2026-10-27")]);
  assert.deepEqual(story.map((m) => `${m.kind}:${m.on}`), ["start:2026-09-10", "page:2026-10-20", "harvest:2026-10-27"]);
  assert.equal(story[0].kind === "start" && story[0].page, first);
});

test("a plant's story: deleted pages and pickings stay out", () => {
  const story = plantStory(kale, [page("gone", "2026-10-05", { deleted_at: 5 })], [{ ...picked("p1", "2026-10-20"), deleted_at: 5 }]);
  assert.deepEqual(story.map((m) => m.kind), ["start"]);
});
