import type { Table } from "dexie";
import { getMeta, setMeta, type FieldDB } from "./db";
import { track } from "../analytics";
import { DEFAULT_SETTINGS, type Harvest, type JournalEntry, type New, type Notice, type Planting, type Reading, type Row, type Seed, type Sensor, type Settings, type Space, type Task } from "@uchibatake/core/types";
import { SETTINGS_KEY } from "@/sw/shared";
import { isoDate } from "@uchibatake/core/dates";
import { carryJobId } from "@uchibatake/core/kitchen";

/**
 * Every local write goes through here, so each change is stamped
 * (`updated_at` always moves forward, even if the clock is behind the last
 * edit) and marked dirty for the sync engine that comes later.
 */

export function newId(): string {
  return crypto.randomUUID();
}

/** An edit time that never goes backwards for the same row. */
export function nextStamp(prev?: number): number {
  return Math.max(Date.now(), (prev ?? 0) + 1);
}

/**
 * Inserts a row with fresh bookkeeping. `madeByRule`: a row any phone in the
 * family could make the same way (same id, from the forecast or a rule). It
 * starts with the oldest possible edit time, so when phones share, a version
 * someone has touched (a ticked job) always wins over a freshly made copy.
 */
export async function create<T extends Row>(table: Table<T, string>, data: New<T>, householdId: string, opts?: { madeByRule?: boolean }): Promise<T> {
  const now = Date.now();
  const row = { ...data, id: data.id ?? newId(), household_id: householdId, created_at: now, updated_at: opts?.madeByRule ? 1 : now, deleted_at: null, dirty: 1 } as T;
  await table.add(row);
  return row;
}

/** Applies a patch to a live row; returns the new row, or null if it's gone. */
export async function update<T extends Row>(table: Table<T, string>, id: string, patch: Partial<Omit<T, "id" | "household_id" | "created_at">>): Promise<T | null> {
  return table.db.transaction("rw", table, async () => {
    const prev = await table.get(id);
    if (!prev || prev.deleted_at) return null;
    const next = { ...prev, ...patch, updated_at: nextStamp(prev.updated_at), dirty: 1 } as T;
    await table.put(next);
    return next;
  });
}

/** Soft delete: the row stays (for sync) but every read skips it. */
export async function remove<T extends Row>(table: Table<T, string>, id: string): Promise<void> {
  await table.db.transaction("rw", table, async () => {
    const prev = await table.get(id);
    if (!prev || prev.deleted_at) return;
    const stamp = nextStamp(prev.updated_at);
    await table.put({ ...prev, deleted_at: stamp, updated_at: stamp, dirty: 1 } as T);
  });
}

/** Live (not deleted) rows of a table. */
export async function live<T extends Row>(table: Table<T, string>): Promise<T[]> {
  return (await table.toArray()).filter((r) => !r.deleted_at);
}

/** The notice for a day ("YYYY-MM-DD"), by index: there's at most one a day worth showing. */
export async function noticeOn(db: FieldDB, day: string, kind?: Notice["kind"]): Promise<Notice | undefined> {
  return (await db.notices.where("for_date").equals(day).toArray()).find((n) => !n.deleted_at && (!kind || n.kind === kind));
}

// ── Household context ───────────────────────────────────────────────────────

/** The household on this device (one per database). */
export async function householdId(db: FieldDB): Promise<string> {
  const h = (await live(db.households))[0];
  if (!h) throw new Error("No household on this device yet");
  return h.id;
}

// ── Tasks ───────────────────────────────────────────────────────────────────

/**
 * Done: the 済 seal. Remembers who did it. Ticking a plant's start job
 * ("Sow peas") makes that planned plant a growing one, started today.
 */
export async function completeTask(db: FieldDB, id: string, by: string | null) {
  const t = await update(db.tasks, id, { done_at: Date.now(), done_by: by, skipped_at: null });
  if (t) track("job_done", { source: t.source });
  // A skipped picking done after all (K10): there's carrying to do again.
  const c = t && (await carryOf(db, id));
  if (c && c.skipped_at && !c.done_at) await update(db.tasks, c.id, { skipped_at: null });
  if (t?.rule_key?.startsWith("start:")) {
    const p = await db.plantings.get(t.rule_key.slice("start:".length));
    if (p && !p.deleted_at && p.status === "planned") {
      await update(db.plantings, p.id, { status: "growing", started_on: isoDate() });
    }
  }
  return t;
}

/**
 * K10: a child's picking job and its carrying job (core/kitchen carryJobId) go together: skipped,
 * put off, brought back or removed with it. Never one already stamped 済, except when the picking's
 * own 済 is taken back (nothing was picked, so nothing was carried).
 */
async function carryOf(db: FieldDB, id: string): Promise<Task | undefined> {
  const c = await db.tasks.get(carryJobId(id));
  return c && !c.deleted_at ? c : undefined;
}

/** Undo a done or a skip. */
export async function reopenTask(db: FieldDB, id: string) {
  const wasDone = !!(await db.tasks.get(id))?.done_at;
  const t = await update(db.tasks, id, { done_at: null, done_by: null, skipped_at: null });
  const c = t && (await carryOf(db, id));
  if (c && wasDone && c.done_at) await update(db.tasks, c.id, { done_at: null, done_by: null, skipped_at: null });
  else if (c && c.skipped_at && !c.done_at) await update(db.tasks, c.id, { skipped_at: null });
  return t;
}

/** "Tomorrow": moves the job to another day without a fuss. */
export async function snoozeTask(db: FieldDB, id: string, until: string) {
  const t = await update(db.tasks, id, { snoozed_until: until });
  const c = t && (await carryOf(db, id));
  if (c && !c.done_at && !c.skipped_at) await update(db.tasks, c.id, { snoozed_until: until });
  return t;
}

export async function skipTask(db: FieldDB, id: string) {
  const t = await update(db.tasks, id, { skipped_at: Date.now() });
  const c = t && (await carryOf(db, id));
  if (c && !c.done_at && !c.skipped_at) await update(db.tasks, c.id, { skipped_at: Date.now() });
  return t;
}

/**
 * Adds a job. A rule never adds the same job twice: any row with the same
 * rule_key counts, including one the family deleted (it stays deleted).
 * Returns the existing row in that case.
 */
export async function addTask(db: FieldDB, task: New<Task>): Promise<Task> {
  const hid = await householdId(db);
  return db.transaction("rw", db.tasks, async () => {
    if (task.rule_key) {
      const existing = await db.tasks.where("rule_key").equals(task.rule_key).first();
      if (existing) return existing;
      // The same rule on another phone makes the same row, so shared fields don't get it twice.
      return create(db.tasks, { ...task, id: task.id ?? `rule:${task.rule_key}` }, hid, { madeByRule: true });
    }
    return create(db.tasks, task, hid);
  });
}

// ── Spaces, plantings, harvests, journal, seeds ─────────────────────────────

export async function addSpace(db: FieldDB, space: New<Space>) {
  const row = await create(db.spaces, space, await householdId(db));
  track("space_added", { type: space.type });
  return row;
}

export async function addPlanting(db: FieldDB, planting: New<Planting>) {
  const row = await create(db.plantings, planting, await householdId(db));
  track("plant_added", { start_method: planting.start_method, own_plant: planting.crop_id === null });
  return row;
}

/** Open jobs that were only about this plant go; shared ones just stop naming it. */
async function clearOpenJobs(db: FieldDB, id: string): Promise<void> {
  // Open jobs only, by index: done ones keep their story, and the list of every job ever made isn't read.
  for (const t of await db.tasks.orderBy("open_due").toArray()) {
    if (!t.planting_ids.includes(id)) continue;
    if (t.planting_ids.length === 1) {
      await remove(db.tasks, t.id);
      // A child's picking job: its carrying goes too, unless already stamped (it names no plant itself).
      const c = await carryOf(db, t.id);
      if (c && !c.done_at) await remove(db.tasks, c.id);
    } else await update(db.tasks, t.id, { planting_ids: t.planting_ids.filter((x) => x !== id) });
  }
}

/** Removes a plant, and any open jobs that were only about it. Journal pages stay. */
export async function removePlanting(db: FieldDB, id: string): Promise<void> {
  await db.transaction("rw", db.plantings, db.tasks, async () => {
    await remove(db.plantings, id);
    await clearOpenJobs(db, id);
  });
}

/** Ends a planting (season over, or lost) without deleting its story. Its open jobs go. */
export async function endPlanting(db: FieldDB, id: string, on: string, lost?: Planting["lost_cause"]) {
  return db.transaction("rw", db.plantings, db.tasks, async () => {
    const p = await update(db.plantings, id, { status: lost !== undefined ? "lost" : "ended", ended_on: on, lost_cause: lost ?? null });
    await clearOpenJobs(db, id);
    return p;
  });
}

export async function logHarvest(db: FieldDB, harvest: New<Harvest>) {
  if (!(harvest.amount > 0)) throw new Error("A harvest needs an amount above zero");
  const row = await create(db.harvests, harvest, await householdId(db));
  track("harvest_logged", { unit: harvest.unit });
  return row;
}

export async function addJournalEntry(db: FieldDB, entry: New<JournalEntry>) {
  const row = await create(db.journal_entries, entry, await householdId(db));
  track("journal_written", { kind: entry.kind, with_photos: entry.photo_ids.length > 0 });
  return row;
}

export async function addSeed(db: FieldDB, seed: New<Seed>) {
  return create(db.seeds, seed, await householdId(db));
}

/** A min/max reading for a space (MC04a, MC07a "Add a reading"). */
export async function addReading(db: FieldDB, reading: New<Reading>) {
  const row = await create(db.readings, reading, await householdId(db));
  track("reading_added", { source: reading.source });
  return row;
}

/** A sensor, read by this phone (SN05). */
export async function addSensor(db: FieldDB, sensor: New<Sensor>) {
  const row = await create(db.sensors, sensor, await householdId(db));
  track("sensor_added", { kind: sensor.kind, via: sensor.via });
  return row;
}

/** SN07 "Remove": the sensor stops being read; its readings stay. */
export function removeSensor(db: FieldDB, id: string, on: string) {
  return update(db.sensors, id, { removed_on: on });
}

/** Ticks one job on a notice's checklist (or unticks it). */
export async function toggleNoticeItem(db: FieldDB, noticeId: string, itemId: string, by: string | null): Promise<Notice | null> {
  // Read, toggle and write in one transaction, so two quick taps never lose a tick.
  return db.transaction("rw", db.notices, async () => {
    const n = await db.notices.get(noticeId);
    if (!n || n.deleted_at) return null;
    const checklist = n.checklist.map((c) => (c.id === itemId ? { ...c, done_at: c.done_at ? null : Date.now(), done_by: c.done_at ? null : by } : c));
    return update(db.notices, noticeId, { checklist });
  });
}

// ── Settings (device only) ──────────────────────────────────────────────────

export async function getSettings(db: FieldDB): Promise<Settings> {
  return { ...DEFAULT_SETTINGS, ...((await getMeta<Partial<Settings>>(db, SETTINGS_KEY)) ?? {}) };
}

export async function setSettings(db: FieldDB, patch: Partial<Settings>): Promise<Settings> {
  const next = { ...(await getSettings(db)), ...patch };
  await setMeta(db, SETTINGS_KEY, next);
  return next;
}
