import "fake-indexeddb/auto";
import Dexie from "dexie";
import { assert, test } from "./t.mts";
import { FieldDB, openDue } from "../src/lib/data/db.ts";
import { completeTask, reopenTask, remove, snoozeTask, update } from "../src/lib/data/repo.ts";
import { tasksForDay } from "@uchibatake/core/queries";
import { seedDemo } from "../src/lib/demo/seed.ts";
import { memoByKey } from "@uchibatake/core/memo";
import type { Task } from "@uchibatake/core/types";
import { openThisWeek, openToday } from "@uchibatake/core/notes";
import { addDays } from "@uchibatake/core/dates";
import { HOUSEHOLDS_STORE, META_STORE, NOTICES_STORE, OPEN_DUE_INDEX, PLANTINGS_STORE, TASKS_STORE } from "../src/sw/shared.ts";

let n = 0;
async function demo() {
  const db = new FieldDB(`tasks-index-${++n}`);
  await seedDemo(db, new Date(2026, 10, 23, 9, 0));
  return db;
}

/** What useTasksForDay reads: open jobs due by then, and the jobs done that day, by index. */
async function indexedDay(db: FieldDB, day: string) {
  const [y, m, d] = day.split("-").map(Number);
  const start = new Date(y, m - 1, d).getTime();
  const end = new Date(y, m - 1, d + 1).getTime();
  const [open, done] = await Promise.all([db.tasks.where("open_due").belowOrEqual(day).toArray(), db.tasks.where("done_at").between(start, end, true, false).toArray()]);
  return tasksForDay([...open, ...done], day).map((t) => t.id);
}

test("today's jobs by index are exactly the jobs from reading every job, day after day", async () => {
  const db = await demo();
  for (const day of ["2026-11-17", "2026-11-20", "2026-11-23", "2026-11-24", "2026-11-28", "2026-12-25"]) {
    assert.deepEqual(await indexedDay(db, day), tasksForDay(await db.tasks.toArray(), day).map((t) => t.id), day);
  }
});

test("open_due follows the job: done, reopened, snoozed, skipped, deleted", async () => {
  const db = await demo();
  const id = "demo-task-fleece";
  const due = async () => (await db.tasks.get(id))!.open_due;
  assert.equal(await due(), "2026-11-23");
  await completeTask(db, id, null);
  assert.equal(await due(), undefined, "done: not open");
  await reopenTask(db, id);
  assert.equal(await due(), "2026-11-23");
  await snoozeTask(db, id, "2026-11-25");
  assert.equal(await due(), "2026-11-25", "a snooze moves it");
  await update(db.tasks, id, { skipped_at: Date.now() });
  assert.equal(await due(), undefined, "skipped: not open");
  await update(db.tasks, id, { skipped_at: null });
  await remove(db.tasks, id);
  assert.equal(await due(), undefined, "deleted: not open");
  assert.equal(openDue({ done_at: null, skipped_at: null, deleted_at: null, due_on: "2026-11-23", snoozed_until: "2026-11-20" }), "2026-11-23", "an earlier snooze doesn't move it back");
});

test("open_due is worked out for rows arriving from another phone, and never shared", async () => {
  const db = await demo();
  const t = (await db.tasks.get("demo-task-fleece"))!;
  const incoming = { ...t, id: "from-elsewhere", due_on: "2026-11-30", open_due: "1999-01-01" } as Task;
  await db.tasks.bulkPut([incoming]);
  assert.equal((await db.tasks.get("from-elsewhere"))!.open_due, "2026-11-30");
  await db.tasks.bulkPut([{ ...incoming, done_at: Date.now() }]);
  assert.equal((await db.tasks.get("from-elsewhere"))!.open_due, undefined);
  const { toRemote } = await import("../src/lib/data/share.ts");
  assert.equal("open_due" in toRemote("tasks", t).data, false);
});

test("a field from before the index gets open_due on upgrade", async () => {
  const name = `tasks-v3-${++n}`;
  const old = new Dexie(name);
  old.version(3).stores({ tasks: "id, due_on, rule_key, dirty" });
  const base = { household_id: "h", created_at: 0, updated_at: 0, deleted_at: null, dirty: 0, title: "x", detail: null, how: null, why: null, space_id: null, planting_ids: [], due_time: null, slot: null, assignee_id: null, done_by: null, skipped_at: null, source: "user", rule_key: null };
  await old.table("tasks").bulkAdd([
    { ...base, id: "open", due_on: "2026-11-20", snoozed_until: null, done_at: null },
    { ...base, id: "done", due_on: "2026-11-20", snoozed_until: null, done_at: 1 },
  ]);
  old.close();
  const db = new FieldDB(name);
  assert.equal((await db.tasks.get("open"))!.open_due, "2026-11-20");
  assert.equal((await db.tasks.get("done"))!.open_due, undefined);
  assert.deepEqual((await db.tasks.where("open_due").belowOrEqual("2026-12-01").toArray()).map((t) => t.id), ["open"]);
});

test("memo: same inputs give the remembered result; the oldest is forgotten past the limit", () => {
  let calls = 0;
  const f = memoByKey((x: number) => (calls++, { x }), (x) => String(x), 2);
  const a = f(1);
  assert.equal(f(1), a);
  assert.equal(calls, 1);
  f(2);
  f(3);
  f(1);
  assert.equal(calls, 4, "1 was forgotten after 2 and 3");
});

test("the service worker's store and index names are the field's own", async () => {
  const db = await demo();
  const idb = db.backendDB();
  for (const store of [TASKS_STORE, NOTICES_STORE, HOUSEHOLDS_STORE, PLANTINGS_STORE, META_STORE]) assert.ok(idb.objectStoreNames.contains(store), store);
  assert.ok(idb.transaction(TASKS_STORE).objectStore(TASKS_STORE).indexNames.contains(OPEN_DUE_INDEX));
});

test("the closed-app note's week of open jobs, read by index, is the same as from every job", async () => {
  const db = await demo();
  const all = await db.tasks.toArray();
  for (const today of ["2026-11-20", "2026-11-23", "2026-11-28", "2026-12-10"]) {
    const indexed = await db.tasks.where(OPEN_DUE_INDEX).belowOrEqual(addDays(today, 6)).toArray();
    const ids = (ts: Task[]) => ts.map((t) => t.id).sort();
    assert.deepEqual(ids(openThisWeek(indexed, today)), ids(openThisWeek(all, today)), today);
    assert.deepEqual(ids(openToday(indexed, today)), ids(openToday(all, today)), today);
  }
});
