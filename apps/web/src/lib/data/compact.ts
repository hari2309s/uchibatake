import { canForget, goneItem, goneKey, oldestHour, tombstoneFrom, type Gone, type GoneItem } from "@uchibatake/core/compact";
import { SHARED_TABLES, type SharedTable } from "@uchibatake/core/merge";
import type { Row } from "@uchibatake/core/types";
import { getMeta, rowTable as table, setMeta, type FieldDB } from "./db";
import { SHARING_KEY } from "./share";
import { isoDate } from "@uchibatake/core/dates";

/*
 * Keeping the field small (core/compact.ts says why and when). Every place rows come in from
 * another phone or the server asks `goneFor` first and passes it to the merge, and drops the
 * notes of rows it brings back; phones pass their notes on (`goneItems`, `applyGone`).
 * Callers run these inside their own transaction, with db.gone in it.
 */

/** This phone's gone note for each id (its updated_at), or undefined. */
export async function goneFor(db: FieldDB, t: SharedTable, ids: string[]): Promise<(number | undefined)[]> {
  const notes = await db.gone.bulkGet(ids.map((id) => goneKey(t, id)));
  return notes.map((g) => g?.updated_at);
}

/** Rows written again (newer than their note): their notes go. */
export async function dropNotes(db: FieldDB, t: SharedTable, rows: Row[]): Promise<void> {
  if (rows.length) await db.gone.bulkDelete(rows.map((r) => goneKey(t, r.id)));
}

/** This phone's gone notes for a table, as they travel. */
export async function goneItems(db: FieldDB, t: SharedTable): Promise<GoneItem[]> {
  return (await db.gone.where("tbl").equals(t).toArray()).map(goneItem);
}

/** Gone notes from another phone: this phone's copy becomes a tombstone if the note is newer; with no copy, the note is kept. */
export async function applyGone(db: FieldDB, t: SharedTable, items: GoneItem[], now = Date.now()): Promise<number> {
  if (!items.length) return 0;
  const locals = await table(db, t).bulkGet(items.map((i) => i[0]));
  const notes = await db.gone.bulkGet(items.map((i) => goneKey(t, i[0])));
  const tombs: Row[] = [];
  const keep: Gone[] = [];
  items.forEach((item, i) => {
    const local = locals[i];
    if (local) {
      const tomb = tombstoneFrom(local, item, now);
      if (tomb) tombs.push(tomb);
    } else if (!notes[i] || notes[i]!.updated_at < item[1]) {
      keep.push({ key: goneKey(t, item[0]), tbl: t, id: item[0], updated_at: Math.min(item[1], now), deleted_at: Math.min(item[2], now) });
    }
  });
  if (tombs.length) await table(db, t).bulkPut(tombs);
  if (keep.length) await db.gone.bulkPut(keep);
  return tombs.length;
}

/** Shrinks old, shared deletions to gone notes, and lets sensor hours past 90 days go. */
export async function compactField(db: FieldDB, now = Date.now()): Promise<{ forgotten: number; hours: number }> {
  let forgotten = 0;
  let hours = 0;
  const serverSync = !!(await getMeta(db, SHARING_KEY));
  await db.transaction("rw", [...SHARED_TABLES.map((t) => table(db, t)), db.gone], async () => {
    for (const t of SHARED_TABLES) {
      const old = await table(db, t).filter((r) => canForget(r, now, serverSync)).toArray();
      if (!old.length) continue;
      await db.gone.bulkPut(old.map((r) => ({ key: goneKey(t, r.id), tbl: t, id: r.id, updated_at: r.updated_at, deleted_at: r.deleted_at! })));
      await table(db, t).bulkDelete(old.map((r) => r.id));
      forgotten += old.length;
    }
    const stale = await db.sensor_hours.where("hour").below(oldestHour(now)).primaryKeys();
    await db.sensor_hours.bulkDelete(stale);
    hours = stale.length;
  });
  return { forgotten, hours };
}

const TIDIED_KEY = "tidiedOn";

/** Once a day, quietly. */
export async function tidyOncePerDay(db: FieldDB, now = Date.now()): Promise<void> {
  const today = isoDate(new Date(now));
  if ((await getMeta<string>(db, TIDIED_KEY)) === today) return;
  await compactField(db, now);
  await setMeta(db, TIDIED_KEY, today);
}
