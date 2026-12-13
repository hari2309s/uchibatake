import { assert, test } from "./t.mts";
import { canForget, isGoneItem, oldestHour, tombstoneFrom, tooOld } from "../src/compact.ts";
import { mergeRows } from "../src/merge.ts";
import type { Row } from "../src/types.ts";

const DAY = 86_400_000;
const now = Date.UTC(2026, 11, 13, 12);
type R = Row & Record<string, unknown>;
const row = (id: string, updated_at: number, over: Record<string, unknown> = {}): R => ({ id, household_id: "h", created_at: 0, updated_at, deleted_at: null, dirty: 0, name: id, ...over });

test("compact: an old deletion may shrink, once it's been sent to the server (if this phone shares there)", () => {
  const old = row("a", now - 40 * DAY, { deleted_at: now - 40 * DAY });
  assert.ok(canForget(old, now, true));
  assert.ok(!canForget({ ...old, dirty: 1 }, now, true), "not sent to the server yet");
  assert.ok(canForget({ ...old, dirty: 1 }, now, false), "a phone without server sharing never clears dirty");
  assert.ok(!canForget(row("b", now - 10 * DAY, { deleted_at: now - 10 * DAY }), now, false), "not old enough");
  assert.ok(!canForget(row("c", now - 400 * DAY), now, false), "not deleted");
});

test("compact: sensor hours past 90 days are too old; other tables never are", () => {
  const cut = oldestHour(now);
  assert.ok(tooOld("sensor_hours", row("h1", 1, { hour: "2026-01-01T05" }), now));
  assert.ok(!tooOld("sensor_hours", row("h2", 1, { hour: cut }), now));
  assert.ok(!tooOld("sensor_hours", row("h3", 1, { hour: "2026-12-12T23" }), now));
  assert.ok(!tooOld("readings", row("r", 1, { hour: "2000-01-01T00" }), now));
});

test("compact: a gone note makes a full tombstone of an older copy, never of a newer one", () => {
  const mine = row("a", 100, { name: "Balcony" });
  const tomb = tombstoneFrom(mine, ["a", 200, 190], now)!;
  assert.deepEqual([tomb.updated_at, tomb.deleted_at, tomb.dirty, tomb.name], [200, 190, 1, "Balcony"]);
  assert.equal(tombstoneFrom(row("a", 300), ["a", 200, 190], now), null);
  assert.equal(tombstoneFrom(row("a", 200), ["a", 200, 190], now), null, "the same moment: as new");
  // A note stamped a year ahead counts as now.
  assert.equal(tombstoneFrom(row("a", 100), ["a", now + 365 * DAY, now + 365 * DAY], now)!.updated_at, now);
  assert.ok(isGoneItem(["a", 1, 1]));
  for (const bad of [["", 1, 1], ["a", "1", 1], ["a", 1], null, "a", ["a", 1, Infinity]]) assert.ok(!isGoneItem(bad), JSON.stringify(bad));
});

test("merge: a row deleted long ago here (a gone note) doesn't come back from an older copy; a newer one does", () => {
  const r = mergeRows("spaces", [undefined, undefined, undefined], [row("a", 100), row("b", 300), row("c", 5)], { dirty: 0, gone: [200, 200, undefined] });
  assert.deepEqual(r.put.map((x) => x.id), ["b", "c"]);
  assert.equal(r.kept, 1);
  // With a copy here, the note doesn't matter (there's no note for a row that's here).
  assert.equal(mergeRows("spaces", [row("a", 50)], [row("a", 100)], { dirty: 0, gone: [200] }).put.length, 1);
});

test("merge: a sensor hour past 90 days never comes in", () => {
  const r = mergeRows("sensor_hours", [undefined, undefined], [row("old", 1, { hour: "2025-01-01T03" }), row("new", 1, { hour: "2026-12-13T03" })], { dirty: 0, now });
  assert.deepEqual(r.put.map((x) => x.id), ["new"]);
});
