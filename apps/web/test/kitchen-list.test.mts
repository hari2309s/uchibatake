import "fake-indexeddb/auto";
import { assert, test } from "./t.mts";
import { FieldDB } from "../src/lib/data/db.ts";
import { live } from "../src/lib/data/repo.ts";
import { addToList, doneShopping, ensureListKey, keepBuying, pickedInstead, setBought, undoAdd } from "../src/lib/data/list.ts";
import { listView, parseList } from "@uchibatake/core/kitchen";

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

test("kitchen list: a field that isn't shared needs no family key", async () => {
  assert.equal(await ensureListKey(field()), null);
});
