import "fake-indexeddb/auto";
import { assert, test } from "./t.mts";
import { FieldDB } from "../src/lib/data/db.ts";
import { completeTask, endPlanting, live, reopenTask, skipTask, snoozeTask } from "../src/lib/data/repo.ts";
import { planting } from "./make.mts";
import { addToList, completeJob, doneShopping, endPlenty, ensureListKey, giveToChild, keepBuying, markPlenty, noteAsked, notForUs, pickedInstead, remindToGrow, removeItem, reopenJob, setBought, setPlentyCount, settleChildJobs, undoAdd } from "../src/lib/data/list.ts";
import { cardSeen, carryJobId, growCard, listView, lotsSnoozed, parseList, pickJob, pickJobIdOf, plentyCount, plentyNow } from "@uchibatake/core/kitchen";
import { tasksForDay } from "@uchibatake/core/queries";
import type { Member, Space } from "@uchibatake/core/types";

let n = 0;
const field = () => new FieldDB(`kitchen-list-${++n}`);
const TODAY = "2026-12-17";

test("kitchen list: typed items go on the list, matched to the catalogue's crops by name", async () => {
  const db = field();
  const made = await addToList(db, "h", parseList("peterselie, oat milk, 2 tins of tomatoes"), "m-sam", TODAY);
  assert.deepEqual(made.map((i) => [i.name, i.qty, i.crop_id, i.added_by]), [
    ["Peterselie", null, "parsley", "m-sam"],
    ["Oat milk", null, null, "m-sam"],
    ["Tomatoes", "2 tins", "tomatoes", "m-sam"],
  ]);
  assert.ok(made.every((i) => i.dirty === 1), "each goes to the family's phones");
});

test("kitchen list: ticked into the bag, out again, and gone after Done shopping", async () => {
  const db = field();
  const [leeks, rice] = await addToList(db, "h", parseList("leeks\nrice"), null, TODAY);
  await setBought(db, leeks.id, true);
  let items = await live(db.list_items);
  assert.deepEqual(listView(items, [], [], TODAY, null).bag.map((i) => i.name), ["Leeks"]);
  await setBought(db, leeks.id, false);
  await setBought(db, rice.id, true);
  items = await live(db.list_items);
  await doneShopping(db, items);
  const view = listView(await live(db.list_items), [], [], TODAY, null);
  assert.deepEqual(view.shop.map((x) => x.item.name), ["Leeks"], "what wasn't bought stays");
  assert.equal(view.bag.length, 0);
});

test("kitchen list: keep buying lasts this week; picking instead takes it off", async () => {
  const db = field();
  const [parsley, kale] = await addToList(db, "h", parseList("parsley, kale"), null, TODAY);
  await keepBuying(db, parsley.id, TODAY);
  assert.equal((await db.list_items.get(parsley.id))!.buy_until, "2026-12-23");
  await pickedInstead(db, kale.id, TODAY);
  const view = listView(await live(db.list_items), [], [], TODAY, null);
  assert.deepEqual(view.shop.map((x) => x.item.name), ["Parsley"]);
  assert.equal((await db.list_items.get(kale.id))!.picked_on, TODAY);
});

test("kitchen list: undo takes back exactly the rows just added (K06)", async () => {
  const db = field();
  await addToList(db, "h", parseList("milk"), null, TODAY);
  const made = await addToList(db, "h", parseList("floury potatoes, rookworst"), null, TODAY, "stamppot");
  assert.ok(made.every((i) => i.recipe_id === "stamppot"));
  await undoAdd(db, made.map((i) => i.id));
  assert.deepEqual((await live(db.list_items)).map((i) => i.name), ["Milk"]);
});

test("kitchen list: Not for us stops basil's card on every phone, and Bring back undoes it (K04, K09)", async () => {
  const db = field();
  for (const d of ["2026-09-20", "2026-10-30", "2026-12-01"]) await addToList(db, "h", parseList("basil"), null, d).then((r) => doneShopping(db, r.map((i) => ({ ...i, bought_at: 1 }))));
  const sill = { id: "sill", household_id: "h", created_at: 0, updated_at: 0, deleted_at: null, dirty: 0, name: "Kitchen windowsill", type: "windowsill", facing: null, sun_checks: null, sun: null, size: null, size_note: null, containers: [], ground: null, plan: [], rack: null, greenhouse: null, sort: 0 } as const satisfies Space;
  const place = { climate: "temperate", hemisphere: 1, grow: null } as const;
  assert.equal(growCard(await live(db.list_items), [], [sill], TODAY, place)?.cropId, "basil");
  await notForUs(db, "h", "basil", "Basil", "m-sam", TODAY);
  const items = await live(db.list_items);
  const mark = items.find((i) => i.kind === "not-for-us")!;
  assert.equal(mark.dirty, 1, "it goes to the family's phones");
  assert.equal(growCard(items, [], [sill], TODAY, place), null);
  await removeItem(db, mark.id);
  assert.equal(growCard(await live(db.list_items), [], [sill], TODAY, place)?.cropId, "basil");
});

test("kitchen list: what the list asked goes to every family phone, and only the latest answer is kept (K04, K05)", async () => {
  const db = field();
  await noteAsked(db, "h", "lots", "courgette", "Courgette", "m-sam", "2026-08-01");
  await noteAsked(db, "h", "lots", "runner-beans", "Runner beans", "m-sam", "2026-08-02");
  await noteAsked(db, "h", "lots", "courgette", "Courgette", "m-rosie", "2026-08-20");
  await noteAsked(db, "h", "grow", "basil", "Basil", null, "2026-08-20");
  await noteAsked(db, "h", "grow-done", "basil", "Basil", "m-sam", "2026-08-21");
  const items = await live(db.list_items);
  // The beans' answer is past its week: gone as the courgette's newer one was kept.
  assert.deepEqual(items.map((i) => [i.qty, i.crop_id, i.added_on]).sort(), [["grow-done", "basil", "2026-08-21"], ["lots", "courgette", "2026-08-20"]]);
  assert.ok(items.every((i) => i.kind === "asked" && i.dirty === 1), "sealed and shared like the list");
  assert.equal(lotsSnoozed(items, "courgette", "2026-08-21"), true);
  assert.deepEqual(cardSeen(items), { crop: "basil", on: "2026-08-21", done: true });
  assert.deepEqual(listView(items, [], [], "2026-08-21", null), { shop: [], field: [], bag: [] });
});

test("kitchen list: Remind us in March is an ordinary reminder on its first day (K04)", async () => {
  const db = field();
  await remindToGrow(db, "h", "Start basil on the kitchen windowsill", "2027-03-01");
  const [r] = await live(db.reminders);
  assert.deepEqual([r.title, r.on, r.repeat, r.done_at], ["Start basil on the kitchen windowsill", "2027-03-01", "none", null]);
});

test("kitchen list: Lots of these marks the crop for the week, and Not so many now takes it back (K05)", async () => {
  const db = field();
  await markPlenty(db, "h", "courgette", "Courgette", "m-rosie", TODAY);
  // Sam said so too, on his phone.
  await markPlenty(db, "h", "courgette", "Courgette", "m-sam", TODAY);
  const marks = plentyNow(await live(db.list_items), TODAY);
  assert.deepEqual(marks.map((m) => [m.kind, m.crop_id, m.dirty]), [["plenty", "courgette", 1]], "one per crop");
  // "About how many?": their own word, on the mark the list shows (a list row: sealed on the way).
  assert.equal(plentyCount(await live(db.list_items), "courgette", TODAY), null);
  await setPlentyCount(db, await live(db.list_items), "courgette", TODAY, 6);
  assert.equal(plentyCount(await live(db.list_items), "courgette", TODAY), 6);
  // Changed: on both phones' marks, so they agree whatever their clocks.
  await setPlentyCount(db, await live(db.list_items), "courgette", TODAY, 9);
  assert.deepEqual((await live(db.list_items)).filter((i) => i.kind === "plenty").map((i) => i.qty), ["9", "9"]);
  assert.equal(plentyCount(await live(db.list_items), "courgette", TODAY), 9);
  await endPlenty(db, await live(db.list_items), "courgette", TODAY);
  assert.equal(plentyNow(await live(db.list_items), TODAY).length, 0, "both taken back, so neither comes back");
});

test("kitchen list: a field item becomes a child's job, and their 済 picks it off the list (K10)", async () => {
  const db = field();
  await db.households.put({ id: "h", household_id: "h", created_at: 0, updated_at: 0, deleted_at: null, dirty: 0 } as never);
  // What the family typed stays on the list: the job (not sealed) says only the catalogue's name.
  const [chives] = await addToList(db, "h", parseList("bieslook for the soup, 5"), "m-sam", TODAY);
  const sill = { id: "sill", name: "Kitchen windowsill" } as Space;
  const match = { planting: planting("p-chives", { crop_id: "chives", space_id: "sill" }), space: sill, readyInDays: 0 };
  const jules = { id: "m-jules", name: "Jules", kind: "child" } as Member;
  const ida = { id: "m-ida", name: "Ida", kind: "adult" } as Member;
  const task = (await giveToChild(db, chives, match, jules, ida, TODAY))!;
  assert.deepEqual([task.title, task.detail, task.assignee_id, task.due_on, task.planting_ids, task.for_id], ["Pick 5 chives", "On the kitchen windowsill.", "m-jules", TODAY, ["p-chives"], null]);
  // The second job: carrying it to the grown-up who asked, linked by its id.
  const carry = await db.tasks.get(carryJobId(task.id));
  assert.deepEqual([carry?.title, carry?.detail, carry?.assignee_id, carry?.due_on, carry?.planting_ids, carry?.for_id, carry?.source], ["Carry the colander to Ida", "Tap the box when it's done.", "m-jules", TODAY, [], "m-ida", "user"]);
  assert.equal(pickJobIdOf(carry!.id), task.id);
  assert.equal(pickJob(carry!), null, "nothing to count in the carrying");
  assert.deepEqual(tasksForDay(await live(db.tasks), TODAY).map((t) => t.title), ["Pick 5 chives", "Carry the colander to Ida"], "picking first");
  assert.equal((await db.list_items.get(chives.id))?.task_id, task.id);
  assert.equal(await giveToChild(db, chives, match, jules, ida, TODAY), null, "a second tap gives no second job");
  assert.equal((await live(db.tasks)).length, 2, "nor a second carrying");
  await settleChildJobs(db, TODAY);
  assert.equal((await db.list_items.get(chives.id))?.cleared_at, null, "not until the job is done");
  await completeTask(db, task.id, "m-jules");
  await settleChildJobs(db, TODAY);
  const after = await db.list_items.get(chives.id);
  assert.equal(after?.picked_on, TODAY);
  assert.ok(after?.cleared_at, "off the list");
  // Carried, then the picking taken back (by the child, or a grown-up on Today, Family or the job's
  // page: every screen undoes with reopenJob): back on the list, and nothing carried.
  await completeTask(db, carryJobId(task.id), "m-jules");
  await reopenJob(db, task.id);
  assert.deepEqual([(await db.list_items.get(chives.id))?.cleared_at, (await db.list_items.get(chives.id))?.picked_on], [null, null]);
  assert.equal((await db.tasks.get(carryJobId(task.id)))?.done_at, null, "the carrying's 済 goes with the picking's");
  // Taken off the list another way: the child's jobs go too.
  await removeItem(db, chives.id);
  assert.ok((await db.tasks.get(task.id))?.deleted_at, "no picking for nothing");
  assert.ok((await db.tasks.get(carryJobId(task.id)))?.deleted_at, "nor carrying");
});

test("kitchen list: with no grown-up to carry it to, a child's job is the picking alone (K10)", async () => {
  const db = field();
  await db.households.put({ id: "h", household_id: "h", created_at: 0, updated_at: 0, deleted_at: null, dirty: 0 } as never);
  const [chives] = await addToList(db, "h", parseList("chives"), null, TODAY);
  const match = { planting: planting("p-chives", { crop_id: "chives", space_id: undefined }), space: null, readyInDays: 0 };
  const task = (await giveToChild(db, chives, match, { id: "m-jules", name: "Jules", kind: "child" } as Member, null, TODAY))!;
  assert.equal(task.title, "Pick some chives");
  assert.deepEqual((await live(db.tasks)).map((t) => t.id), [task.id]);
});

test("kitchen list: a carrying job already stamped stays when the item goes another way (K10)", async () => {
  const db = field();
  await db.households.put({ id: "h", household_id: "h", created_at: 0, updated_at: 0, deleted_at: null, dirty: 0 } as never);
  const [chives] = await addToList(db, "h", parseList("chives, 3"), "m-sam", TODAY);
  const match = { planting: planting("p-chives", { crop_id: "chives", space_id: undefined }), space: null, readyInDays: 0 };
  const task = (await giveToChild(db, chives, match, { id: "m-jules", name: "Jules", kind: "child" } as Member, { id: "m-ida", name: "Ida", kind: "adult" } as Member, TODAY))!;
  await completeTask(db, carryJobId(task.id), "m-jules");
  await keepBuying(db, chives.id, TODAY);
  assert.ok((await db.tasks.get(task.id))?.deleted_at, "the open picking goes");
  assert.equal((await db.tasks.get(carryJobId(task.id)))?.deleted_at, null, "a 済 is never taken away");
});

test("kitchen list: the carrying follows its picking: put off, skipped, given again, its plant ended (K10)", async () => {
  const db = field();
  await db.households.put({ id: "h", household_id: "h", created_at: 0, updated_at: 0, deleted_at: null, dirty: 0 } as never);
  const [chives] = await addToList(db, "h", parseList("chives, 3"), "m-sam", TODAY);
  const match = { planting: planting("p-chives", { crop_id: "chives", space_id: undefined }), space: null, readyInDays: 0 };
  const jules = { id: "m-jules", name: "Jules", kind: "child" } as Member;
  const ida = { id: "m-ida", name: "Ida", kind: "adult" } as Member;
  const first = (await giveToChild(db, chives, match, jules, ida, TODAY))!;
  await snoozeTask(db, first.id, "2026-12-18");
  assert.equal((await db.tasks.get(carryJobId(first.id)))?.snoozed_until, "2026-12-18", "tomorrow, both");
  await skipTask(db, first.id);
  assert.ok((await db.tasks.get(carryJobId(first.id)))?.skipped_at, "skipped, both");
  await reopenTask(db, first.id);
  assert.equal((await db.tasks.get(carryJobId(first.id)))?.skipped_at, null, "and back, both");
  await skipTask(db, first.id);
  // Given again after the skip: one new pair, the old carrying gone.
  const second = (await giveToChild(db, chives, match, jules, ida, TODAY))!;
  assert.notEqual(second.id, first.id);
  assert.deepEqual(tasksForDay(await live(db.tasks), TODAY).map((t) => t.id), [second.id, carryJobId(second.id)]);
  // The plant ends while the picking is open: both go.
  await endPlanting(db, "p-chives", TODAY);
  assert.deepEqual((await live(db.tasks)).filter((t) => !t.skipped_at).map((t) => t.id), []);
});

test("kitchen list: a stamped carrying is only taken back with the picking's own 済; a skip brought back either way (K10)", async () => {
  const db = field();
  await db.households.put({ id: "h", household_id: "h", created_at: 0, updated_at: 0, deleted_at: null, dirty: 0 } as never);
  const [chives] = await addToList(db, "h", parseList("chives"), "m-sam", TODAY);
  const match = { planting: planting("p-chives", { crop_id: "chives", space_id: undefined }), space: null, readyInDays: 0 };
  const task = (await giveToChild(db, chives, match, { id: "m-jules", name: "Jules", kind: "child" } as Member, { id: "m-ida", name: "Ida", kind: "adult" } as Member, TODAY))!;
  const carry = carryJobId(task.id);
  // Carried first, then the picking skipped and brought back: the carrying's 済 stays.
  await completeTask(db, carry, "m-jules");
  await skipTask(db, task.id);
  await reopenTask(db, task.id);
  assert.ok((await db.tasks.get(carry))?.done_at);
  // Skipped, then done after all: the carrying is back.
  await reopenTask(db, carry);
  await skipTask(db, task.id);
  assert.ok((await db.tasks.get(carry))?.skipped_at);
  await completeTask(db, task.id, "m-sam");
  assert.equal((await db.tasks.get(carry))?.skipped_at, null);
});

test("kitchen list: items follow their child's job both ways, from any screen or phone (K10)", async () => {
  const db = field();
  await db.households.put({ id: "h", household_id: "h", created_at: 0, updated_at: 0, deleted_at: null, dirty: 0 } as never);
  const match = { planting: planting("p-chives", { crop_id: "chives", space_id: undefined }), space: null, readyInDays: 0 };
  const jules = { id: "m-jules", name: "Jules", kind: "child" } as Member;
  const ida = { id: "m-ida", name: "Ida", kind: "adult" } as Member;
  const [chives] = await addToList(db, "h", parseList("chives"), "m-sam", TODAY);
  const task = (await giveToChild(db, chives, match, jules, ida, TODAY))!;
  // Done on any screen: picked off the list at once.
  await completeJob(db, task.id, "m-sam", TODAY);
  assert.equal((await db.list_items.get(chives.id))?.picked_on, TODAY);
  // A phone that has the picked item but an older copy of the job (sync brought the list first):
  // never puts it back.
  const done = (await db.tasks.get(task.id))!;
  await db.tasks.put({ ...done, done_at: null, done_by: null, updated_at: done.updated_at - 10_000 });
  await settleChildJobs(db, TODAY);
  assert.equal((await db.list_items.get(chives.id))?.picked_on, TODAY, "an older job copy doesn't undo a pick");
  await db.tasks.put(done);
  // Taken back on a phone without the list's key (only the job changes there): the next phone that
  // settles puts the item back.
  await reopenTask(db, task.id);
  await settleChildJobs(db, TODAY);
  assert.deepEqual([(await db.list_items.get(chives.id))?.picked_on, (await db.list_items.get(chives.id))?.cleared_at], [null, null]);
  // Undoing the carrying, or a skip, leaves the item as it is.
  await completeJob(db, carryJobId(task.id), "m-jules", TODAY);
  await reopenJob(db, carryJobId(task.id));
  assert.equal((await db.list_items.get(chives.id))?.cleared_at, null, "carrying isn't picking");
  await skipTask(db, task.id);
  await reopenJob(db, task.id);
  assert.equal((await db.list_items.get(chives.id))?.cleared_at, null, "a skip undone: still on the list");
});

test("kitchen list: picked by an older build (no job_seen), an item still goes back when its job is taken back (K10)", async () => {
  const db = field();
  await db.households.put({ id: "h", household_id: "h", created_at: 0, updated_at: 0, deleted_at: null, dirty: 0 } as never);
  const match = { planting: planting("p-chives", { crop_id: "chives", space_id: undefined }), space: null, readyInDays: 0 };
  const jules = { id: "m-jules", name: "Jules", kind: "child" } as Member;
  // An older build picked it: picked and cleared, but no job_seen.
  const olderPick = async (name: string) => {
    const [item] = await addToList(db, "h", parseList(name), "m-sam", TODAY);
    const task = (await giveToChild(db, item, { ...match, planting: planting(`p-${name}`, { crop_id: name, space_id: undefined }) }, jules, null, TODAY))!;
    await completeTask(db, task.id, "m-jules");
    const now = (await db.list_items.get(item.id))!;
    await db.list_items.put({ ...now, picked_on: TODAY, cleared_at: Date.now(), job_seen: undefined });
    return { item, task };
  };
  // Taken back on this phone: back on the list at once.
  const chives = await olderPick("chives");
  await reopenJob(db, chives.task.id, TODAY);
  assert.deepEqual([(await db.list_items.get(chives.item.id))?.picked_on, (await db.list_items.get(chives.item.id))?.cleared_at], [null, null]);
  // Taken back on another phone: once a settle here has seen the job done, the undo arriving later puts it back.
  const mint = await olderPick("mint");
  await settleChildJobs(db, TODAY);
  assert.equal((await db.list_items.get(mint.item.id))?.picked_on, TODAY, "seen done: still picked");
  await reopenTask(db, mint.task.id);
  await settleChildJobs(db, TODAY);
  assert.equal((await db.list_items.get(mint.item.id))?.picked_on, null, "the undo arrives: back on the list");
  // Never from a job that only reads open here: that may be an older copy of it.
  const parsley = await olderPick("parsley");
  const done = (await db.tasks.get(parsley.task.id))!;
  await db.tasks.put({ ...done, done_at: null, done_by: null });
  await settleChildJobs(db, TODAY);
  assert.equal((await db.list_items.get(parsley.item.id))?.picked_on, TODAY, "an open copy can't move an item it never saw done");
});

test("kitchen list: dealt with another way after the child's 済, an item no longer follows that job (K10)", async () => {
  const db = field();
  await db.households.put({ id: "h", household_id: "h", created_at: 0, updated_at: 0, deleted_at: null, dirty: 0 } as never);
  const match = { planting: planting("p-chives", { crop_id: "chives", space_id: undefined }), space: null, readyInDays: 0 };
  const [chives] = await addToList(db, "h", parseList("chives"), "m-sam", TODAY);
  const task = (await giveToChild(db, chives, match, { id: "m-jules", name: "Jules", kind: "child" } as Member, null, TODAY))!;
  // Stamped on the child's phone, not settled here yet; a grown-up picks it instead (収).
  await completeTask(db, task.id, "m-jules");
  await pickedInstead(db, chives.id, TODAY);
  assert.equal((await db.list_items.get(chives.id))?.task_id, null);
  // The child's 済 taken back later: the chives stay picked.
  await reopenJob(db, task.id);
  await settleChildJobs(db, TODAY);
  assert.equal((await db.list_items.get(chives.id))?.picked_on, TODAY);
  // Picked instead while the job was still open: the job goes and the link with it, so a stale
  // copy of the job stamped later on a child's phone never moves the item either.
  const [parsley] = await addToList(db, "h", parseList("parsley"), "m-sam", TODAY);
  const p2 = (await giveToChild(db, parsley, { ...match, planting: planting("p-parsley", { crop_id: "parsley", space_id: undefined }) }, { id: "m-jules", name: "Jules", kind: "child" } as Member, null, TODAY))!;
  await pickedInstead(db, parsley.id, TODAY);
  assert.deepEqual([(await db.list_items.get(parsley.id))?.task_id, !!(await db.tasks.get(p2.id))?.deleted_at], [null, true]);
});

test("kitchen list: ticked into the bag after the child's 済, then back out: the 済 still picks it (K10)", async () => {
  const db = field();
  await db.households.put({ id: "h", household_id: "h", created_at: 0, updated_at: 0, deleted_at: null, dirty: 0 } as never);
  const match = { planting: planting("p-chives", { crop_id: "chives", space_id: undefined }), space: null, readyInDays: 0 };
  const [chives] = await addToList(db, "h", parseList("chives"), "m-sam", TODAY);
  const task = (await giveToChild(db, chives, match, { id: "m-jules", name: "Jules", kind: "child" } as Member, null, TODAY))!;
  await completeTask(db, task.id, "m-jules");
  await setBought(db, chives.id, true);
  await settleChildJobs(db, TODAY);
  assert.equal((await db.list_items.get(chives.id))?.picked_on, null, "in the bag: never moved");
  await setBought(db, chives.id, false);
  await settleChildJobs(db, TODAY);
  assert.equal((await db.list_items.get(chives.id))?.picked_on, TODAY, "back out: the child picked it");

  // The list reached this phone before the job: bagged, the item keeps the job it can't see yet.
  const [mint] = await addToList(db, "h", parseList("mint"), "m-sam", TODAY);
  const mintJob = (await giveToChild(db, mint, { ...match, planting: planting("p-mint", { crop_id: "mint", space_id: undefined }) }, { id: "m-jules", name: "Jules", kind: "child" } as Member, null, TODAY))!;
  const stamped = (await db.tasks.get(mintJob.id))!;
  await db.tasks.delete(mintJob.id);
  await setBought(db, mint.id, true);
  assert.equal((await db.list_items.get(mint.id))?.task_id, mintJob.id, "still linked");
  await db.tasks.put({ ...stamped, done_at: Date.now(), done_by: "m-jules", updated_at: stamped.updated_at + 1 });
  await setBought(db, mint.id, false);
  await settleChildJobs(db, TODAY);
  assert.equal((await db.list_items.get(mint.id))?.picked_on, TODAY, "the 済 arrives: picked");
});

test("kitchen list: a settle asked for mid-run runs once more, so a job arriving meanwhile is followed (K10)", async () => {
  const db = field();
  await db.households.put({ id: "h", household_id: "h", created_at: 0, updated_at: 0, deleted_at: null, dirty: 0 } as never);
  const match = { planting: planting("p-chives", { crop_id: "chives", space_id: undefined }), space: null, readyInDays: 0 };
  const [chives] = await addToList(db, "h", parseList("chives"), "m-sam", TODAY);
  const task = (await giveToChild(db, chives, match, { id: "m-jules", name: "Jules", kind: "child" } as Member, null, TODAY))!;
  const first = settleChildJobs(db, TODAY);
  await completeTask(db, task.id, "m-jules");
  const second = settleChildJobs(db, TODAY);
  await Promise.all([first, second]);
  assert.equal((await db.list_items.get(chives.id))?.picked_on, TODAY);
});

test("kitchen list: once picked, the carrying stays when the item goes another way (K10)", async () => {
  const db = field();
  await db.households.put({ id: "h", household_id: "h", created_at: 0, updated_at: 0, deleted_at: null, dirty: 0 } as never);
  const [chives] = await addToList(db, "h", parseList("chives"), "m-sam", TODAY);
  const match = { planting: planting("p-chives", { crop_id: "chives", space_id: undefined }), space: null, readyInDays: 0 };
  const task = (await giveToChild(db, chives, match, { id: "m-jules", name: "Jules", kind: "child" } as Member, { id: "m-ida", name: "Ida", kind: "adult" } as Member, TODAY))!;
  // Stamped on the child's phone; this phone hasn't settled the item yet.
  await completeTask(db, task.id, "m-jules");
  await setBought(db, chives.id, true);
  const carry = await db.tasks.get(carryJobId(task.id));
  assert.deepEqual([carry?.deleted_at, carry?.done_at], [null, null], "the colander's full");
});

test("kitchen list: once picked, the carrying stays when its plant ends (K10)", async () => {
  const db = field();
  await db.households.put({ id: "h", household_id: "h", created_at: 0, updated_at: 0, deleted_at: null, dirty: 0 } as never);
  const [chives] = await addToList(db, "h", parseList("chives"), "m-sam", TODAY);
  const match = { planting: planting("p-chives", { crop_id: "chives", space_id: undefined }), space: null, readyInDays: 0 };
  const task = (await giveToChild(db, chives, match, { id: "m-jules", name: "Jules", kind: "child" } as Member, { id: "m-ida", name: "Ida", kind: "adult" } as Member, TODAY))!;
  await completeTask(db, task.id, "m-jules");
  await endPlanting(db, "p-chives", TODAY);
  assert.equal((await db.tasks.get(carryJobId(task.id)))?.deleted_at, null, "the chives still need carrying");
});

test("kitchen list: a field that isn't shared needs no family key", async () => {
  assert.equal(await ensureListKey(field()), null);
});
