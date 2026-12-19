"use client";

import { useMemo } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { getSettings, live, noticeOn } from "./repo";
import { tasksForDay } from "@uchibatake/core/queries";
import { parseIsoDate } from "@uchibatake/core/dates";
import { getOwnKey, type OwnKey } from "../own-key";
import { useData } from "./provider";
import type { FieldDB } from "./db";
import { currentPairing } from "../family/pairing";
import { waitingForFamilyKey } from "./sync";
import type { FishStock, Harvest, Household, JournalEntry, ListItem, Member, Notice, Planting, Reading, Reminder, Seed, Sensor, SensorHour, Settings, Space, Task, WaterCheck } from "@uchibatake/core/types";

/**
 * useLiveQuery that starts from the last result for the same query on this
 * device's database, so screens visited before render their content at once
 * (so a screen seen before never shows its loader); the live query refreshes it right after.
 */
const lastValues = new WeakMap<FieldDB, Map<string, unknown>>();
function useCached<T>(db: FieldDB, key: string, query: () => Promise<T>, deps: unknown[]): T | undefined {
  let cache = lastValues.get(db);
  if (!cache) lastValues.set(db, (cache = new Map()));
  const c = cache;
  return useLiveQuery(
    async () => {
      const value = await query();
      c.set(key, value);
      return value;
    },
    deps,
    c.get(key) as T | undefined
  );
}

const bySort = <T extends { sort: number }>(a: T, b: T) => a.sort - b.sort;

export function useHousehold(): Household | undefined {
  const { db, householdId } = useData();
  return useCached(db, "household", async () => db.households.get(householdId), [db, householdId]);
}

export function useMembers(): Member[] | undefined {
  const { db } = useData();
  return useCached(db, "members", async () => (await live(db.members)).sort(bySort), [db]);
}

export function useSpaces(): Space[] | undefined {
  const { db } = useData();
  return useCached(db, "spaces", async () => (await live(db.spaces)).sort(bySort), [db]);
}

/** Spaces for plants: every space but water ones (fish live there, FI03). */
export function usePlantSpaces(): Space[] | undefined {
  const spaces = useSpaces();
  return useMemo(() => spaces?.filter((x) => x.type !== "water"), [spaces]);
}

export function useSpace(id: string): Space | null | undefined {
  const { db } = useData();
  return useCached(db, `space:${id}`, async () => {
    const s = await db.spaces.get(id);
    return s && !s.deleted_at ? s : null;
  }, [db, id]);
}

/** Plantings, optionally only those in a space; growing first, then by start date. */
export function usePlantings(spaceId?: string): Planting[] | undefined {
  const { db } = useData();
  return useCached(db, `plantings:${spaceId ?? "*"}`, async () => {
    const rows = spaceId ? await db.plantings.where("space_id").equals(spaceId).toArray() : await db.plantings.toArray();
    return rows
      .filter((p) => !p.deleted_at)
      .sort((a, b) => Number(a.status !== "growing") - Number(b.status !== "growing") || a.started_on.localeCompare(b.started_on));
  }, [db, spaceId]);
}

export function usePlanting(id: string): Planting | null | undefined {
  const { db } = useData();
  return useCached(db, `planting:${id}`, async () => {
    const p = await db.plantings.get(id);
    return p && !p.deleted_at ? p : null;
  }, [db, id]);
}

/** The day's jobs (open ones carry forward; done ones stay on their day). */
export function useTasksForDay(day: string): Task[] | undefined {
  const { db } = useData();
  // Only open jobs due by then (carried over or snoozed) and the jobs done that day, by index: never every job ever made.
  return useCached(db, `tasks:${day}`, async () => {
    const start = parseIsoDate(day);
    start.setHours(0, 0, 0, 0);
    const end = new Date(start);
    end.setDate(end.getDate() + 1);
    const [open, done] = await Promise.all([db.tasks.where("open_due").belowOrEqual(day).toArray(), db.tasks.where("done_at").between(start.getTime(), end.getTime(), true, false).toArray()]);
    return tasksForDay([...open, ...done], day);
  }, [db, day]);
}

export function useTask(id: string): Task | null | undefined {
  const { db } = useData();
  return useCached(db, `task:${id}`, async () => {
    const t = await db.tasks.get(id);
    return t && !t.deleted_at ? t : null;
  }, [db, id]);
}

/** Live jobs by id, whatever their day (K10: the picking job behind a carrying job). Missing ids are left out. */
export function useTasksById(ids: string[]): Map<string, Task> | undefined {
  const { db } = useData();
  const key = ids.join(",");
  return useCached(db, `tasks-by-id:${key}`, async () => {
    const found = key ? await db.tasks.bulkGet(key.split(",")) : [];
    return new Map(found.filter((t): t is Task => !!t && !t.deleted_at).map((t) => [t.id, t]));
  }, [db, key]);
}

export function useHarvests(plantingId?: string): Harvest[] | undefined {
  const { db } = useData();
  return useCached(db, `harvests:${plantingId ?? "*"}`, async () => {
    const rows = plantingId ? await db.harvests.where("planting_id").equals(plantingId).toArray() : await db.harvests.toArray();
    return rows.filter((h) => !h.deleted_at).sort((a, b) => b.picked_on.localeCompare(a.picked_on));
  }, [db, plantingId]);
}

/** Journal pages, newest first: all of them, or (by index) the ones about one plant. */
export function useJournal(plantingId?: string): JournalEntry[] | undefined {
  const { db } = useData();
  return useCached(db, `journal:${plantingId ?? "*"}`, async () => {
    const rows = plantingId ? await db.journal_entries.where("planting_ids").equals(plantingId).toArray() : await db.journal_entries.toArray();
    return rows.filter((j) => !j.deleted_at).sort((a, b) => b.written_on.localeCompare(a.written_on) || b.created_at - a.created_at);
  }, [db, plantingId]);
}

/** The notice for a day, or null when there's none (undefined while it's read). */
export function useNoticeOn(day: string | null | undefined): Notice | null | undefined {
  const { db } = useData();
  return useCached(db, `notice:${day ?? ""}`, async () => (day ? ((await noticeOn(db, day)) ?? null) : null), [db, day]);
}

/** Every live notice for a day, by index (at most one a day of each kind). */
export function useNoticesOn(day: string | null | undefined): Notice[] | undefined {
  const { db } = useData();
  return useCached(db, `notices:${day ?? ""}`, async () => (day ? (await db.notices.where("for_date").equals(day).toArray()).filter((n) => !n.deleted_at) : []), [db, day]);
}

export function useSeeds(): Seed[] | undefined {
  const { db } = useData();
  return useCached(db, "seeds", async () => (await live(db.seeds)).sort((a, b) => a.name.localeCompare(b.name)), [db]);
}

/** A space's readings, newest first. */
export function useReadings(spaceId: string): Reading[] | undefined {
  const { db } = useData();
  return useCached(db, `readings:${spaceId}`, async () => (await db.readings.where("space_id").equals(spaceId).toArray()).filter((r) => !r.deleted_at).sort((a, b) => b.on.localeCompare(a.on) || b.updated_at - a.updated_at), [db, spaceId]);
}

/** Fish in water spaces (all of them, or one space's), newest first. */
export function useFish(spaceId?: string): FishStock[] | undefined {
  const { db } = useData();
  return useCached(db, `fish:${spaceId ?? "*"}`, async () => (await live(db.fish)).filter((f) => !spaceId || f.space_id === spaceId).sort((a, b) => b.home_on.localeCompare(a.home_on)), [db, spaceId]);
}

/** A water space's checks, newest first. */
export function useWaterChecks(spaceId: string): WaterCheck[] | undefined {
  const { db } = useData();
  return useCached(db, `water_checks:${spaceId}`, async () => (await db.water_checks.where("space_id").equals(spaceId).toArray()).filter((c) => !c.deleted_at).sort((a, b) => b.on.localeCompare(a.on) || b.updated_at - a.updated_at), [db, spaceId]);
}

/** All readings, by space (MC02's "measured" reasons). */
export function useAllReadings(): Reading[] | undefined {
  const { db } = useData();
  return useCached(db, "readings:*", async () => (await live(db.readings)).sort((a, b) => b.on.localeCompare(a.on) || b.updated_at - a.updated_at), [db]);
}

/** Sensors (removed ones too: they show as removed, and their readings stay), optionally in one space. */
export function useSensors(spaceId?: string): Sensor[] | undefined {
  const { db } = useData();
  return useCached(db, `sensors:${spaceId ?? "*"}`, async () => {
    const rows = spaceId ? await db.sensors.where("space_id").equals(spaceId).toArray() : await db.sensors.toArray();
    return rows.filter((s) => !s.deleted_at).sort((a, b) => Number(!!a.removed_on) - Number(!!b.removed_on) || a.created_at - b.created_at);
  }, [db, spaceId]);
}

/** Sensor hours from `since` ("YYYY-MM-DDTHH") on, oldest first. */
export function useSensorHours(since: string): SensorHour[] | undefined {
  const { db } = useData();
  return useCached(db, `sensor_hours:${since}`, async () => (await db.sensor_hours.where("hour").aboveOrEqual(since).toArray()).filter((h) => !h.deleted_at).sort((a, b) => a.hour.localeCompare(b.hour)), [db, since]);
}

export function useReminders(): Reminder[] | undefined {
  const { db } = useData();
  return useCached(db, "reminders", async () => (await live(db.reminders)).sort((a, b) => a.on.localeCompare(b.on) || (a.time ?? "").localeCompare(b.time ?? "")), [db]);
}

/** The kitchen list's rows (every kind; deleted ones left out), oldest first. */
export function useListItems(): ListItem[] | undefined {
  const { db } = useData();
  return useCached(db, "list_items", async () => (await live(db.list_items)).sort((a, b) => a.created_at - b.created_at), [db]);
}

/**
 * Whether this phone can't read the family's kitchen list: the field is shared, the server holds
 * list rows sealed with a key this phone hasn't got (lib/data/sync.ts), and it has none of its own.
 */
export function useListLocked(): boolean | undefined {
  const { db } = useData();
  return useLiveQuery(async () => (await waitingForFamilyKey(db)) && !(await currentPairing(db).catch(() => undefined)), [db]);
}

export function useSettings(): Settings | undefined {
  const { db } = useData();
  return useCached(db, "settings", () => getSettings(db), [db]);
}

/** A value this phone keeps (meta), live; undefined while it's read (or `initial`, when given). */
export function useMeta<T>(key: string, initial?: T): T | undefined {
  const { db } = useData();
  return useLiveQuery(async () => (await db.meta.get(key))?.value as T | undefined, [db, key], initial);
}

/** A value this phone keeps (meta), live: null when there's none, undefined only while it's read. */
export function useMetaOrNull<T>(key: string): T | null | undefined {
  const { db } = useData();
  return useLiveQuery(async () => ((await db.meta.get(key))?.value as T | undefined) ?? null, [db, key]);
}

/**
 * A journal page, or null when there's none; undefined while it's read. A deleted page comes back
 * as it is (deleted_at set): its screen says it's gone, and an edit open on it isn't mistaken for a new page.
 */
export function useJournalEntry(id: string | null): JournalEntry | null | undefined {
  const { db } = useData();
  return useLiveQuery(async () => (id ? ((await db.journal_entries.get(id)) ?? null) : null), [db, id]);
}

/** A notice, or null when there's none (or it was deleted); undefined while it's read. */
export function useNotice(id: string): Notice | null | undefined {
  const { db } = useData();
  return useLiveQuery(async () => {
    const n = await db.notices.get(id);
    return n && !n.deleted_at ? n : null;
  }, [db, id]);
}

/** The family's own AI key on this phone (photo check), or null; undefined while it's read. */
export function useOwnKey(): OwnKey | null | undefined {
  const { db } = useData();
  return useLiveQuery(() => getOwnKey(db), [db]);
}
