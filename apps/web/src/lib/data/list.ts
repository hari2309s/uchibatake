import { addDays } from "@uchibatake/core/dates";
import { inBag, isOpen, isPlentyNow, matchCrop, type Parsed } from "@uchibatake/core/kitchen";
import type { ListItem, New } from "@uchibatake/core/types";
import { currentPairing, familyKey } from "../family/pairing";
import { getMeta, type FieldDB } from "./db";
import { create, remove, update } from "./repo";
import { SHARING_KEY } from "./share";
import { engineFor } from "./sharing";
import type { SyncEngine } from "./sync";

/*
 * The kitchen list's changes (K01–K03, K06). Every row is shared with the family's phones like the
 * field, sealed on the way (lib/data/sync.ts): on a shared field the family's key is made the first
 * time something goes on the list, if no family phone has made it yet.
 */

/**
 * The family's key for the list on a shared field: this phone's, or the family's first, made only
 * once a sync has just read the share (so a phone that's offline, or hasn't seen the family's key
 * mark yet, never makes a second one). Null: not shared, or no key here yet (the list waits on
 * this phone until it has one: Kitchen list › Bring the family's key).
 */
export async function ensureListKey(db: FieldDB): Promise<string | null> {
  if (!(await getMeta(db, SHARING_KEY))) return null;
  // A key here already (from pairing phones, before sharing): marked, so no family phone makes another.
  if (await currentPairing(db)) return familyKey(db);
  const engine = engineFor(db);
  if (!engine) return null;
  await engine.sync();
  if (engine.getStatus().state !== "idle") return null;
  const key = await familyKey(db);
  if (key) void engine.sync(); // the list, and the key's mark, go now
  return key;
}

/**
 * After a sync that has just read the share (lib/data/sharer): list rows waiting on this phone for
 * want of a key get the family's first, if no family phone has made one. So something added
 * offline reaches the family once the phone is back, without anything else being added.
 */
export async function keyForWaitingList(db: FieldDB, engine: SyncEngine): Promise<void> {
  if (engine.getStatus().state !== "idle") return;
  // A key here: its mark goes with the next sync, even before anything is on the list (familyKey marks it).
  if (await currentPairing(db)) {
    await familyKey(db);
    return;
  }
  if (!(await db.list_items.where("dirty").equals(1).count())) return;
  if (await familyKey(db)) void engine.sync();
}

/** New rows for what was typed, pasted or taken from a recipe; the rows made. */
export async function addToList(db: FieldDB, householdId: string, parsed: Parsed[], by: string | null, today: string, recipeId: string | null = null): Promise<ListItem[]> {
  if (!parsed.length) return [];
  const made: ListItem[] = [];
  for (const p of parsed) {
    const row: New<ListItem> = {
      kind: "item",
      name: p.name,
      qty: p.qty,
      crop_id: matchCrop(p.name),
      added_by: by,
      added_on: today,
      bought_at: null,
      picked_on: null,
      cleared_at: null,
      buy_until: null,
      recipe_id: recipeId,
      task_id: null,
    };
    made.push(await create(db.list_items, row, householdId));
  }
  void ensureListKey(db).catch(() => null);
  return made;
}

/** K04 "Not for us": that crop is never suggested again, on any family phone (taken back from Settings). */
export async function notForUs(db: FieldDB, householdId: string, cropId: string, name: string, by: string | null, today: string): Promise<void> {
  const row: New<ListItem> = { kind: "not-for-us", name, qty: null, crop_id: cropId, added_by: by, added_on: today, bought_at: null, picked_on: null, cleared_at: null, buy_until: null, recipe_id: null, task_id: null };
  await create(db.list_items, row, householdId);
  void ensureListKey(db).catch(() => null);
}

/** K05 "Lots of these": the crop leaves the shop list for this week, on every family phone. */
export async function markPlenty(db: FieldDB, householdId: string, cropId: string, name: string, by: string | null, today: string): Promise<void> {
  const row: New<ListItem> = { kind: "plenty", name, qty: null, crop_id: cropId, added_by: by, added_on: today, bought_at: null, picked_on: null, cleared_at: null, buy_until: null, recipe_id: null, task_id: null };
  await create(db.list_items, row, householdId);
  void ensureListKey(db).catch(() => null);
}

/** K05 "Not so many now": every mark on that crop this week is taken back (two phones may each have made one). */
export async function endPlenty(db: FieldDB, items: ListItem[], cropId: string, today: string): Promise<void> {
  const now = Date.now();
  for (const i of items) if (i.crop_id === cropId && isPlentyNow(i, today)) await update(db.list_items, i.id, { cleared_at: now });
}

/** K04 "Remind us in April": an ordinary reminder, on the first day it can start. */
export const remindToGrow = (db: FieldDB, householdId: string, title: string, on: string) =>
  create(db.reminders, { title, on, time: null, repeat: "none", task_id: null, planting_id: null, done_at: null }, householdId);

/** K03: ticked into the bag, or back out of it. */
export const setBought = (db: FieldDB, id: string, bought: boolean) => update(db.list_items, id, { bought_at: bought ? Date.now() : null });

/** K03 Done shopping: what's in the bag leaves the list. */
export async function doneShopping(db: FieldDB, items: ListItem[]): Promise<void> {
  const now = Date.now();
  for (const i of items.filter(inBag)) await update(db.list_items, i.id, { cleared_at: now });
}

/** K01 Keep buying: back with the shop things for this week, even though the field has it. */
export const keepBuying = (db: FieldDB, id: string, today: string) => update(db.list_items, id, { buy_until: addDays(today, 6) });

/** K01 Pick it instead: once the picking is logged (収), the item is done. */
export const pickedInstead = (db: FieldDB, id: string, today: string) => update(db.list_items, id, { picked_on: today, cleared_at: Date.now() });

/** Takes an item off the list. */
export const removeItem = (db: FieldDB, id: string) => remove(db.list_items, id);

/** K06 Undo: exactly the rows just added. */
export async function undoAdd(db: FieldDB, ids: string[]): Promise<void> {
  for (const id of ids) await remove(db.list_items, id);
}

/** What's on the list now, for screens that only need the open items. */
export const openItems = (items: ListItem[]) => items.filter(isOpen);
