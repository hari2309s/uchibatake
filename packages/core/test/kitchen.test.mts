import { assert, test } from "./t.mts";
import { fromRecipeLine, listView, matchCrop, newRows, parseItem, parseList, sameItem } from "../src/kitchen.ts";
import type { ListItem } from "../src/types.ts";
import { planting, space } from "./make.mts";

const row = (id: string) => ({ id, household_id: "h", created_at: 0, updated_at: 0, deleted_at: null, dirty: 0 as const });
const item = (id: string, over: Partial<ListItem> = {}): ListItem => ({ ...row(id), kind: "item", name: id, qty: null, crop_id: null, added_by: null, added_on: "2026-12-17", bought_at: null, picked_on: null, cleared_at: null, buy_until: null, recipe_id: null, task_id: null, ...over });

test("kitchen: a pasted list is split, tidied and folded (K02)", () => {
  const pasted = "- milk\nrye bread, eggs, rice\n\n   PARSLEY\n2 tins of tomatoes\nOat milk, 2\nMilk";
  assert.deepEqual(parseList(pasted), [
    { name: "Milk", qty: null },
    { name: "Rye bread", qty: null },
    { name: "Eggs", qty: null },
    { name: "Rice", qty: null },
    { name: "Parsley", qty: null },
    { name: "Tomatoes", qty: "2 tins" },
    { name: "Oat milk", qty: "2" },
  ]);
  // A decimal comma (as written in Amsterdam) stays in its quantity.
  assert.deepEqual(parseList("Milk\n1,5 kg aardappelen"), [
    { name: "Milk", qty: null },
    { name: "Aardappelen", qty: "1.5 kg" },
  ]);
});

test("kitchen: quantities, bullets and names someone typed with care", () => {
  assert.deepEqual(parseItem("1.5 kg floury potatoes"), { name: "Floury potatoes", qty: "1.5 kg" });
  assert.deepEqual(parseItem("3 lemons"), { name: "Lemons", qty: "3" });
  assert.deepEqual(parseItem("eggs x12"), { name: "Eggs", qty: "12" });
  assert.deepEqual(parseItem("• Rye bread from Albert Cuyp"), { name: "Rye bread from Albert Cuyp", qty: null });
  assert.deepEqual(parseItem("[ ] coffee"), { name: "Coffee", qty: null });
  assert.equal(parseItem("  - "), null);
  // A number that's part of the name stays.
  assert.deepEqual(parseItem("100% juice"), { name: "100% juice", qty: null });
});

test("kitchen: recipe shop lines (K06)", () => {
  assert.deepEqual(fromRecipeLine("Floury potatoes, 1.5 kg"), { name: "Floury potatoes", qty: "1.5 kg" });
  assert.deepEqual(fromRecipeLine("Mustard, salt, pepper"), { name: "Mustard, salt, pepper", qty: null });
});

test("kitchen: crops are matched by the catalogue's own names, plurals and Dutch included", () => {
  assert.equal(matchCrop("Parsley"), "parsley");
  assert.equal(matchCrop("peterselie"), "parsley");
  assert.equal(matchCrop("Leek"), "leeks");
  assert.equal(matchCrop("tomato"), "tomatoes");
  assert.equal(matchCrop("Chive"), "chives");
  assert.equal(matchCrop("Boerenkool"), "kale");
  assert.equal(matchCrop("courgettes"), "courgette");
  assert.equal(matchCrop("Oat milk"), null);
  assert.equal(matchCrop("Rye bread"), null);
  assert.ok(sameItem("Leeks", "leek"));
  assert.ok(!sameItem("Milk", "Oat milk"));
});

test("kitchen: a ready crop moves to the field group; nearly ready stays with a soft line; keep buying wins (K01)", () => {
  const sill = space("sill", { type: "windowsill", name: "Kitchen windowsill" });
  const balcony = space("bal", { type: "balcony", name: "Balcony pots" });
  // Growing from a bought plant, in its picking window: ready now (kale in December).
  const kale = planting("k", { crop_id: "kale", space_id: "bal", start_method: "existing", started_on: "2026-09-01" });
  const items = [item("Kale", { crop_id: "kale" }), item("Milk"), item("Coffee", { bought_at: 5 }), item("Old", { cleared_at: 1 })];
  const v = listView(items, [kale], [sill, balcony], "2026-12-17", { climate: "temperate", hemisphere: 1, grow: null });
  assert.deepEqual(v.field.map((x) => x.item.name), ["Kale"]);
  assert.equal(v.field[0].match.space?.name, "Balcony pots");
  assert.deepEqual(v.shop.map((x) => x.item.name), ["Milk"]);
  assert.deepEqual(v.bag.map((x) => x.name), ["Coffee"]);
  const kept = listView([item("Kale", { crop_id: "kale", buy_until: "2026-12-20" })], [kale], [balcony], "2026-12-17", { climate: "temperate", hemisphere: 1, grow: null });
  assert.equal(kept.field.length, 0);
  assert.equal(kept.shop[0].soon, null);
  const off = listView([item("Kale", { crop_id: "kale" })], [kale], [balcony], "2026-12-17", { climate: "temperate", hemisphere: 1, grow: null }, false);
  assert.equal(off.field.length, 0);
  assert.equal(off.shop[0].soon?.readyInDays, 0);
  // Young plants put out in September: in its picking season, but the crop data can't say how far
  // along. Ready only once the family has picked from it (their own log), never on a guess.
  const planted = planting("kp", { crop_id: "kale", space_id: "bal", start_method: "plant", started_on: "2026-09-10" });
  const place = { climate: "temperate", hemisphere: 1, grow: null } as const;
  assert.equal(listView([item("Kale", { crop_id: "kale" })], [planted], [balcony], "2026-12-17", place).field.length, 0);
  assert.equal(listView([item("Kale", { crop_id: "kale" })], [planted], [balcony], "2026-12-17", place, true, new Set(["kp"])).field.length, 1);
});

test("kitchen: what a paste adds and what's already there", () => {
  const r = newRows([{ name: "Rice", qty: null }, { name: "Eggs", qty: null }], [item("rice"), item("eggs", { cleared_at: 3 })]);
  assert.deepEqual(r.already, ["Rice"]);
  assert.deepEqual(r.add.map((p) => p.name), ["Eggs"]);
});
