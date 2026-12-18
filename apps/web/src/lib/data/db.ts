import Dexie, { type Table } from "dexie";
import type { Gone } from "@uchibatake/core/compact";
import { DEVICE_KEY } from "../sensors/device";
import type { FishStock, Harvest, Household, JournalEntry, ListItem, Member, Notice, Photo, Planting, Reading, Reminder, Row, Seed, Sensor, SensorHour, Space, Task, WaterCheck } from "@uchibatake/core/types";

/** Device-only key/value rows (settings, caches, onboarding progress). Never synced. */
export interface MetaRow {
  key: string;
  value: unknown;
}

export const SYNCED_TABLES = [
  "households",
  "members",
  "spaces",
  "plantings",
  "tasks",
  "harvests",
  "journal_entries",
  "seeds",
  "reminders",
  "notices",
  "photos",
  "readings",
  "sensors",
  "sensor_hours",
  "fish",
  "water_checks",
  "list_items",
] as const;
export type SyncedTable = (typeof SYNCED_TABLES)[number];

/**
 * A field table by name, for code that works on every table alike (sync, import, moving phones,
 * family phones). Each table holds its own kind of row; all of them are Rows, which is all this
 * code relies on. The one place that view is taken.
 */
export const rowTable = (db: FieldDB, t: SyncedTable): Table<Row, string> => db[t] as unknown as Table<Row, string>;

export class FieldDB extends Dexie {
  households!: Table<Household, string>;
  members!: Table<Member, string>;
  spaces!: Table<Space, string>;
  plantings!: Table<Planting, string>;
  tasks!: Table<Task, string>;
  harvests!: Table<Harvest, string>;
  journal_entries!: Table<JournalEntry, string>;
  seeds!: Table<Seed, string>;
  reminders!: Table<Reminder, string>;
  notices!: Table<Notice, string>;
  photos!: Table<Photo, string>;
  readings!: Table<Reading, string>;
  sensors!: Table<Sensor, string>;
  sensor_hours!: Table<SensorHour, string>;
  fish!: Table<FishStock, string>;
  water_checks!: Table<WaterCheck, string>;
  list_items!: Table<ListItem, string>;
  meta!: Table<MetaRow, string>;
  /** Deleted rows shrunk to a note (core/compact.ts): never synced, never read by screens. */
  gone!: Table<Gone, string>;

  constructor(name: string, options?: ConstructorParameters<typeof Dexie>[1]) {
    super(name, options);
    // Indexes only for what we query by; `dirty` on every synced table for the sync engine.
    this.version(1).stores({
      households: "id, dirty",
      members: "id, household_id, dirty",
      spaces: "id, household_id, dirty",
      plantings: "id, space_id, crop_id, status, dirty",
      tasks: "id, due_on, rule_key, dirty",
      harvests: "id, planting_id, picked_on, dirty",
      journal_entries: "id, written_on, dirty",
      seeds: "id, dirty",
      reminders: "id, on, dirty",
      notices: "id, for_date, dirty",
      photos: "id, owner_id, dirty",
      meta: "key",
    });
    // v2: thermometer (and later sensor) readings per space (microclimates).
    this.version(2).stores({ readings: "id, space_id, on, dirty" });
    // v3: sensors (SN01–SN07) and their readings, an hour per row.
    this.version(3).stores({ sensors: "id, space_id, dirty", sensor_hours: "id, sensor_id, hour, dirty" });
    // v4: today's jobs by index (open ones by due day, done ones by when), not every job ever made.
    this.version(4)
      .stores({ tasks: "id, due_on, rule_key, dirty, open_due, done_at" })
      .upgrade((tx) =>
        tx
          .table("tasks")
          .toCollection()
          .modify((t: Task) => {
            const d = openDue(t);
            if (d) t.open_due = d;
            else delete t.open_due;
          })
      );
    // v5: fish in water spaces and the family's water checks (FI06, FI08).
    this.version(5).stores({ fish: "id, space_id, dirty", water_checks: "id, space_id, on, dirty" });
    // v6: old deletions shrunk to gone notes, so a field stays small over the years (core/compact.ts).
    this.version(6).stores({ gone: "key, tbl" });
    // v7: a sensor's home hub address stays on the phone that reads it (core/merge.ts LOCAL_ONLY).
    // Copies that came from other phones before that are dropped here; nothing to share on.
    this.version(7)
      .stores({})
      .upgrade((tx) => {
        let me: string | null;
        try {
          me = localStorage.getItem(DEVICE_KEY);
        } catch {
          // No storage: no sensor can be this phone's to read (its id would change each visit).
          me = null;
        }
        return tx
          .table("sensors")
          .toCollection()
          .modify((s: Sensor) => {
            if (s.reader !== me && "hub" in s) delete s.hub;
          });
      });
    // v8: a plant's journal pages by index, not by reading every page (7 is the sensors' hub upgrade).
    this.version(8).stores({ journal_entries: "id, written_on, dirty, *planting_ids" });
    // v9: the family's kitchen list (K01–K10).
    this.version(9).stores({ list_items: "id, added_on, crop_id, dirty" });
    // Every write keeps open_due right, including rows arriving from another phone.
    this.tasks.hook("creating", (_key, t) => {
      const d = openDue(t);
      if (d) t.open_due = d;
      else delete t.open_due;
    });
    this.tasks.hook("updating", (changes, _key, t) => {
      const d = openDue({ ...t, ...(changes as Partial<Task>) });
      return { open_due: d ?? undefined };
    });
  }
}

/** The day an open job is due (a later snooze wins), or null when it's done, skipped or deleted. */
export function openDue(t: Pick<Task, "done_at" | "skipped_at" | "deleted_at" | "due_on" | "snoozed_until">): string | null {
  if (t.done_at || t.skipped_at || t.deleted_at) return null;
  return t.snoozed_until && t.snoozed_until > t.due_on ? t.snoozed_until : t.due_on;
}

const instances = new Map<string, FieldDB>();

const dbName = (userId: string) => `uchibatake-${userId}`;

/** One database per person (guest, demo or account), so households never mix on a shared device. */
export function openFieldDB(userId: string, options?: ConstructorParameters<typeof Dexie>[1]): FieldDB {
  let db = instances.get(userId);
  if (!db) {
    db = new FieldDB(dbName(userId), options);
    instances.set(userId, db);
  }
  return db;
}

/** Deletes a person's on-device database and drops the cached handle. */
export async function forgetFieldDB(userId: string): Promise<void> {
  const db = instances.get(userId) ?? new FieldDB(dbName(userId));
  instances.delete(userId);
  db.close();
  await Dexie.delete(dbName(userId));
}

export async function getMeta<T>(db: FieldDB, key: string): Promise<T | undefined> {
  return (await db.meta.get(key))?.value as T | undefined;
}

export async function setMeta(db: FieldDB, key: string, value: unknown): Promise<void> {
  await db.meta.put({ key, value });
}
