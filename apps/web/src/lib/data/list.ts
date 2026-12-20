import { cropById } from "@uchibatake/content";
import { addDays, isoDate } from "@uchibatake/core/dates";
import { carryJobId, countToPick, inBag, isOpen, isPlentyNow, matchCrop, type FieldMatch, type Parsed } from "@uchibatake/core/kitchen";
import { onSpaceWords } from "@uchibatake/core/space-words";
import { capitalise } from "@uchibatake/core/words";
import type { ListItem, Member, New, Task } from "@uchibatake/core/types";
import { currentPairing, familyKey } from "../family/pairing";
import { getMeta, type FieldDB } from "./db";
import { addTask, completeTask, create, live, remove, reopenTask, update } from "./repo";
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

/**
 * K04 / K05: a question the list asked about a crop, kept like the list (sealed) so every family phone
 * waits the same. Earlier answers to the same question go as this one is kept ("lots": that crop's,
 * and any past its week; the K04 card: all of them, one card at a time), so the rows stay few.
 */
export async function noteAsked(db: FieldDB, householdId: string, question: "lots" | "grow" | "grow-done", cropId: string, name: string, by: string | null, today: string): Promise<void> {
  await db.transaction("rw", db.list_items, async () => {
    const grow = question !== "lots";
    const old = (i: ListItem) => (grow ? i.qty !== "lots" : i.qty === "lots" && (i.crop_id === cropId || addDays(i.added_on, 7) <= today));
    for (const i of await live(db.list_items)) if (i.kind === "asked" && old(i)) await remove(db.list_items, i.id);
    const row: New<ListItem> = { kind: "asked", name, qty: question, crop_id: cropId, added_by: by, added_on: today, bought_at: null, picked_on: null, cleared_at: null, buy_until: null, recipe_id: null, task_id: null };
    await create(db.list_items, row, householdId);
  });
  void ensureListKey(db).catch(() => null);
}

/** K05 "Lots of these": the crop leaves the shop list for this week, on every family phone. */
export async function markPlenty(db: FieldDB, householdId: string, cropId: string, name: string, by: string | null, today: string): Promise<void> {
  const row: New<ListItem> = { kind: "plenty", name, qty: null, crop_id: cropId, added_by: by, added_on: today, bought_at: null, picked_on: null, cleared_at: null, buy_until: null, recipe_id: null, task_id: null };
  await create(db.list_items, row, householdId);
  void ensureListKey(db).catch(() => null);
}

/**
 * K05 "About how many are ready?": the family's own count, on every mark for that crop this week (two
 * phones may each have made one), so they all agree whatever each phone's clock. Sealed, like every list row.
 */
export async function setPlentyCount(db: FieldDB, items: ListItem[], cropId: string, today: string, count: number): Promise<void> {
  for (const i of items) if (i.crop_id === cropId && isPlentyNow(i, today)) await update(db.list_items, i.id, { qty: String(count) });
}

/** K05 "Not so many now": every mark on that crop this week is taken back (two phones may each have made one). */
export async function endPlenty(db: FieldDB, items: ListItem[], cropId: string, today: string): Promise<void> {
  const now = Date.now();
  for (const i of items) if (i.crop_id === cropId && isPlentyNow(i, today)) await update(db.list_items, i.id, { cleared_at: now });
}

/** K04 "Remind us in April": an ordinary reminder, on the first day it can start. */
export const remindToGrow = (db: FieldDB, householdId: string, title: string, on: string) =>
  create(db.reminders, { title, on, time: null, repeat: "none", task_id: null, planting_id: null, done_at: null }, householdId);

/**
 * K10: the item was dealt with another way (bought, kept with the shop things, picked, taken off): its
 * child's open job goes, and the item no longer follows the job, so a 済 given or taken back later (on
 * a phone that hadn't heard yet) never undoes what was done with it here. `keepIfStamped`: ticked into
 * the bag after the child's 済 but before it settled here; kept linked (a bagged item is never moved),
 * so ticked back out, the 済 still picks it.
 */
async function endJobFor(db: FieldDB, id: string, keepIfStamped = false): Promise<void> {
  const taskId = (await db.list_items.get(id))?.task_id;
  if (!taskId) return;
  // The picking job if open, and the carrying that goes with it. Once picked (stamped on the child's
  // phone, maybe not yet settled here), the carrying stays: the colander's full.
  const [pick, carry] = await db.tasks.bulkGet([taskId, carryJobId(taskId)]);
  const stamped = !!pick?.done_at && !pick.deleted_at;
  // Not here yet (sync can bring the list before the job): it may be stamped already, so a bagged item keeps it.
  if (keepIfStamped && (stamped || !pick)) return;
  await update(db.list_items, id, { task_id: null });
  if (!pick || pick.deleted_at || stamped) return;
  await remove(db.tasks, pick.id);
  if (carry && !carry.done_at && !carry.deleted_at) await remove(db.tasks, carry.id);
}

/** K03: ticked into the bag, or back out of it. */
export async function setBought(db: FieldDB, id: string, bought: boolean): Promise<void> {
  if (bought) await endJobFor(db, id, true);
  await update(db.list_items, id, { bought_at: bought ? Date.now() : null });
}

/** K03 Done shopping: what's in the bag leaves the list. */
export async function doneShopping(db: FieldDB, items: ListItem[]): Promise<void> {
  const now = Date.now();
  for (const i of items.filter(inBag)) await update(db.list_items, i.id, { cleared_at: now });
}

/** K01 Keep buying: back with the shop things for this week, even though the field has it. */
export async function keepBuying(db: FieldDB, id: string, today: string): Promise<void> {
  await endJobFor(db, id);
  await update(db.list_items, id, { buy_until: addDays(today, 6) });
}

/** K01 Pick it instead: once the picking is logged (収), the item is done (a child's job for it too). */
export async function pickedInstead(db: FieldDB, id: string, today: string): Promise<void> {
  await endJobFor(db, id);
  await update(db.list_items, id, { picked_on: today, cleared_at: Date.now() });
}

/** Takes an item off the list. */
export async function removeItem(db: FieldDB, id: string): Promise<void> {
  await endJobFor(db, id);
  await remove(db.list_items, id);
}

/** K06 Undo: exactly the rows just added. */
export async function undoAdd(db: FieldDB, ids: string[]): Promise<void> {
  for (const id of ids) await remove(db.list_items, id);
}

/** What's on the list now, for screens that only need the open items. */
export const openItems = (items: ListItem[]) => items.filter(isOpen);

/**
 * K10: a grown-up gives a field item to a child as today's picking job ("Pick 5 chives"). Tasks
 * aren't sealed (the list is), so the job says only the catalogue crop's name, a count, and where
 * it grows: never what the family typed on the list. The item remembers the job; when the child
 * stamps it 済, the item is picked (settleChildJobs). Null: it already has an open job.
 */
export function giveToChild(db: FieldDB, item: ListItem, match: FieldMatch, child: Member, grownUp: Member | null, today: string): Promise<Task | null> {
  // All or nothing: the item only knows its jobs once both are made.
  return db.transaction("rw", db.households, db.tasks, db.list_items, async () => {
    const had = (await db.list_items.get(item.id))?.task_id;
    const open = had ? await db.tasks.get(had) : undefined;
    if (open && !open.done_at && !open.deleted_at && !open.skipped_at) return null;
    // An earlier carrying not yet stamped, whose picking never happened (skipped, or gone): the new pair
    // replaces it. One whose picking is done still has a colander to carry.
    const oldCarry = had && !open?.done_at ? await db.tasks.get(carryJobId(had)) : undefined;
    if (oldCarry && !oldCarry.done_at && !oldCarry.deleted_at) await remove(db.tasks, oldCarry.id);
    return makeChildJobs(db, item, match, child, grownUp, today);
  });
}

async function makeChildJobs(db: FieldDB, item: ListItem, match: FieldMatch, child: Member, grownUp: Member | null, today: string): Promise<Task> {
  // A count a child can see drawn (core/kitchen.ts PICK_MAX); otherwise "some".
  const n = countToPick(item.qty);
  const name = (cropById(match.planting.crop_id ?? "")?.name ?? "it").toLowerCase();
  const job: Omit<New<Task>, "title" | "detail" | "for_id"> = {
    how: null,
    why: "It's on the kitchen list, and ready at home.",
    space_id: match.space?.id ?? null,
    planting_ids: [match.planting.id],
    due_on: today,
    due_time: null,
    slot: null,
    assignee_id: child.id,
    done_at: null,
    done_by: null,
    snoozed_until: null,
    skipped_at: null,
    source: "user",
    rule_key: null,
  };
  const task = await addTask(db, { ...job, title: n ? `Pick ${n} ${name}` : `Pick some ${name}`, detail: `${capitalise(onSpaceWords(match.space))}.`, for_id: null });
  // The second job (K10): carrying it to the grown-up who asked. Its 済 is when they have it. It names
  // no plant (the picking does), so a plant's open jobs going when it ends never takes it once picked.
  if (grownUp) await addTask(db, { ...job, id: carryJobId(task.id), planting_ids: [], title: `Carry the colander to ${grownUp.name}`, detail: "Tap the box when it's done.", for_id: grownUp.id });
  await update(db.list_items, item.id, { task_id: task.id });
  return task;
}

let settling: Promise<void> | null = null;
let again: string | null = null;

/** The list items made into this job (a short list: never indexed). */
const itemsFor = (db: FieldDB, taskId: string) => db.list_items.filter((i) => i.task_id === taskId && !i.deleted_at).toArray();

/** K10: how long a picked item can still be put back by its job's 済 being taken back. */
const FOLLOW_BACK_DAYS = 7;

/**
 * K10: one list item against its child's job, read and written in one transaction (so a 済 or an undo
 * written meanwhile is never missed). It follows only a change to the job newer than the one it last
 * followed (ListItem.job_seen): done, the item is picked; taken back, it returns to the list. Only the
 * job's own stamps are compared (they only go up), so neither an older copy of the job on this phone
 * (sync can bring the list before the job) nor two phones' clocks can move it the wrong way.
 */
async function followJob(db: FieldDB, itemId: string, today: string): Promise<void> {
  await db.transaction("rw", db.tasks, db.list_items, async () => {
    const i = await db.list_items.get(itemId);
    if (!i || i.deleted_at || !i.task_id || i.bought_at) return;
    const t = await db.tasks.get(i.task_id);
    if (!t || t.deleted_at || t.updated_at <= (i.job_seen ?? 0)) return;
    // Picked by a build before job_seen, and the job reads done: picked and done agree, so the item takes
    // the job's stamp now. A later undo (a newer stamp) then puts it back, as for any item. Never from an
    // open job: that could be an older copy of it, so such an item stays as it is.
    if (!isOpen(i) && t.done_at && i.job_seen == null) await update(db.list_items, i.id, { job_seen: t.updated_at });
    else if (isOpen(i) && t.done_at) await update(db.list_items, i.id, { picked_on: today, cleared_at: Date.now(), job_seen: t.updated_at });
    // Back only if this job picked it, lately: never an item picked another way, or by a build before job_seen.
    else if (!isOpen(i) && !t.done_at && i.job_seen != null && i.picked_on && i.picked_on >= addDays(today, -FOLLOW_BACK_DAYS)) await update(db.list_items, i.id, { picked_on: null, cleared_at: null, job_seen: t.updated_at });
  });
}

/**
 * K10: list items follow their child's jobs, both ways, on any phone that can read the list. So a 済
 * given or taken back on any screen, on any family phone (even one without the list's key), reaches
 * the list. One run at a time.
 */
export function settleChildJobs(db: FieldDB, today: string): Promise<void> {
  // Asked again mid-run (a job arrived meanwhile): one more run after this one.
  if (settling) {
    again = today;
    return settling;
  }
  settling = (async () => {
    try {
      for (let day: string | null = today; day; ) {
        again = null;
        for (const i of (await live(db.list_items)).filter((i) => followsJob(i, day!))) await followJob(db, i.id, day);
        day = again;
      }
    } finally {
      settling = null;
      again = null;
    }
  })();
  return settling;
}

/**
 * A list item that can still follow its child's job (K10): open, or picked lately (by this build, with
 * job_seen; or by an older one, which followJob gives the job's stamp while the job reads done).
 */
export const followsJob = (i: ListItem, today: string): boolean => !!i.task_id && !i.bought_at && (isOpen(i) || (!!i.picked_on && i.picked_on >= addDays(today, -FOLLOW_BACK_DAYS)));

/**
 * Undo a done or a skip, from any screen (the child's own, Today, Family, the job's page). A child's
 * picking job taken back puts its item back on the kitchen list: here at once, and on a phone without
 * the list's key, by the next family phone that settles (K10).
 */
export async function reopenJob(db: FieldDB, id: string, today = isoDate()): Promise<void> {
  // Items an older build picked with this job take its stamp first, while it still reads done here, so the
  // undo just below puts them back too (followJob).
  await followItems(db, id, today);
  await reopenTask(db, id);
  await followItems(db, id, today);
}

/** Done, from any screen: a child's picking job picks its item off the kitchen list at once (K10). */
export async function completeJob(db: FieldDB, id: string, by: string | null, today = isoDate()): Promise<void> {
  await completeTask(db, id, by);
  await followItems(db, id, today);
}

/** The kitchen list follows the job; the job's change is saved whatever happens there (the next settle catches up). */
async function followItems(db: FieldDB, taskId: string, today: string): Promise<void> {
  try {
    for (const i of await itemsFor(db, taskId)) await followJob(db, i.id, today);
  } catch {
    /* settled later */
  }
}
