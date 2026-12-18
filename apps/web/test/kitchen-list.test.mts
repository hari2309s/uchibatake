import "fake-indexeddb/auto";
import { assert, test } from "./t.mts";
import { FieldDB } from "../src/lib/data/db.ts";
import { live } from "../src/lib/data/repo.ts";
import { addToList, doneShopping, endPlenty, ensureListKey, keepBuying, markPlenty, notForUs, pickedInstead, remindToGrow, removeItem, setBought, undoAdd } from "../src/lib/data/list.ts";
import { growCard, listView, parseList, plentyNow } from "@uchibatake/core/kitchen";
import type { Space } from "@uchibatake/core/types";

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
  assert.equal((await keepBuying(db, parsley.id, TODAY))!.buy_until, "2026-12-23");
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
  await endPlenty(db, await live(db.list_items), "courgette", TODAY);
  assert.equal(plentyNow(await live(db.list_items), TODAY).length, 0, "both taken back, so neither comes back");
});

test("kitchen list: a field that isn't shared needs no family key", async () => {
  assert.equal(await ensureListKey(field()), null);
});
