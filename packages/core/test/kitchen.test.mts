import { assert, test } from "./t.mts";
import { carryJobId, COUNTED_CROPS, fromRecipeLine, growCard, listView, matchCrop, moreComing, newRows, parseItem, parseList, pickCount, pickJob, pickJobIdOf, plentyCount, plentyNow, sameItem, tooYoungToRead } from "../src/kitchen.ts";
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

test("kitchen: something you could grow, only when every check passes (K04)", () => {
  const sill = space("sill", { type: "windowsill", name: "Kitchen windowsill" });
  const place = { climate: "temperate", hemisphere: 1, grow: null } as const;
  const bought = (crop: string, days: string[]) => days.map((d, n) => item(`${crop}-${n}`, { crop_id: crop, added_on: d }));
  const basil = bought("basil", ["2026-09-20", "2026-10-30", "2026-12-01"]);
  // Out of season: when its sowing opens, from the crop notes (indoors from March).
  const card = growCard(basil, [], [sill], "2026-12-17", place)!;
  assert.deepEqual([card.cropId, card.count, card.since, card.space.id, card.now, card.from], ["basil", 3, "2026-09-20", "sill", false, "2027-03-01"]);
  // Twice isn't often; older than 120 days doesn't count.
  assert.equal(growCard(basil.slice(1), [], [sill], "2026-12-17", place), null);
  assert.equal(growCard(basil, [], [sill], "2027-02-10", place), null);
  // Not for us, already growing, a space it doesn't fit, or no place known: no card.
  assert.equal(growCard([...basil, item("nfu", { kind: "not-for-us", crop_id: "basil" })], [], [sill], "2026-12-17", place), null);
  assert.equal(growCard(basil, [planting("b", { crop_id: "basil", space_id: "sill" })], [sill], "2026-12-17", place), null);
  assert.equal(growCard(bought("kale", ["2026-10-01", "2026-11-01", "2026-12-01"]), [], [sill], "2026-12-17", place), null);
  assert.equal(growCard(basil, [], [sill], "2026-12-17", null), null);
  // Not a catalogue crop: never.
  assert.equal(growCard(bought("rice", ["2026-10-01", "2026-11-01", "2026-12-01"]), [], [sill], "2026-12-17", place), null);
});

test("kitchen: 'with more coming' only where the sources say picking brings more, in its season (K05)", () => {
  const place = { climate: "temperate", hemisphere: 1, grow: null } as const;
  const balcony = space("balc", { name: "Balcony pots" });
  const sill = space("sill", { type: "windowsill", name: "Kitchen windowsill" });
  const beans = [planting("rb", { crop_id: "runner-beans", space_id: "balc" })];
  // In its picking season (RHS: mid-July to September), with two weeks still to run.
  assert.equal(moreComing("runner-beans", beans, [balcony], "2026-08-01", place), true);
  // Two weeks on, its season is over: say nothing.
  assert.equal(moreComing("runner-beans", beans, [balcony], "2026-09-20", place), false);
  assert.equal(moreComing("runner-beans", beans, [balcony], "2026-12-17", place), false);
  // Indoors, the outdoor dates don't hold.
  assert.equal(moreComing("runner-beans", [planting("rb", { crop_id: "runner-beans", space_id: "sill" })], [sill], "2026-08-01", place), false);
  // Kale's season (September to April) runs across the new year without a break.
  assert.equal(moreComing("kale", [planting("k", { crop_id: "kale", space_id: "balc" })], [balcony], "2026-12-25", place), true);
  assert.equal(moreComing("kale", [planting("k", { crop_id: "kale", space_id: "balc" })], [balcony], "2026-04-20", place), false, "ends within two weeks");
  // Courgettes keep going, but our notes have no picking months for them: nothing said.
  assert.equal(moreComing("courgette", [planting("c", { crop_id: "courgette", space_id: "balc" })], [balcony], "2026-08-01", place), false);
  // A crop whose sources don't say picking brings more, or one not growing, or no place known.
  assert.equal(moreComing("lettuce", [planting("l", { crop_id: "lettuce", space_id: "balc" })], [balcony], "2026-08-01", place), false);
  assert.equal(moreComing("runner-beans", [], [balcony], "2026-08-01", place), false);
  assert.equal(moreComing("runner-beans", beans, [balcony], "2026-08-01", null), false);
});

test("kitchen: the family's 'about how many' on a plenty mark (K05)", () => {
  const mark = (id: string, over: Partial<ListItem>) => item(id, { kind: "plenty", crop_id: "courgette", added_on: "2026-08-01", ...over });
  const T = "2026-08-03";
  assert.equal(plentyCount([mark("a", { qty: "6" })], "courgette", T), 6);
  assert.equal(plentyCount([mark("a", { qty: null })], "courgette", T), null);
  assert.equal(plentyCount([mark("a", { qty: "0" }), mark("b", { qty: "lots" })], "courgette", T), null);
  // Two phones' marks: the count said on either, the newest when both.
  assert.equal(plentyCount([mark("a", { qty: "6", updated_at: 5 }), mark("b", { qty: null, updated_at: 9 })], "courgette", T), 6);
  assert.equal(plentyCount([mark("a", { qty: "6", updated_at: 5 }), mark("b", { qty: "12", updated_at: 9 })], "courgette", T), 12);
  // Last week's, taken back, or another crop's: not this.
  assert.equal(plentyCount([mark("a", { qty: "6", added_on: "2026-07-20" })], "courgette", T), null);
  assert.equal(plentyCount([mark("a", { qty: "6", cleared_at: 3 })], "courgette", T), null);
  assert.equal(plentyCount([mark("a", { qty: "6" })], "peppers", T), null);
  // Only crops picked one by one are counted.
  assert.ok(COUNTED_CROPS.has("courgette") && !COUNTED_CROPS.has("kale") && !COUNTED_CROPS.has("garden-pea"));
  // Regrown from scraps: no picking season, so nothing about more.
  const place = { climate: "temperate", hemisphere: 1, grow: null } as const;
  assert.equal(moreComing("runner-beans", [planting("rb", { crop_id: "runner-beans", space_id: "b", start_method: "scraps" })], [space("b")], "2026-08-01", place), false);
});

test("kitchen: lots of one thing this week takes it off the shop list, on the family's word (K05)", () => {
  const balcony = space("balc", { name: "Balcony pots" });
  // Courgettes started yesterday: the crop data says they aren't ready, but the family says there are lots.
  const courgettes = planting("c", { crop_id: "courgette", space_id: "balc", started_on: "2026-08-09" });
  const mark = (id: string, added_on: string, over: Partial<ListItem> = {}) => item(id, { kind: "plenty", name: "Courgette", crop_id: "courgette", added_on, created_at: Number(id.slice(1)), ...over });
  const shop = item("courgettes", { crop_id: "courgette" });
  assert.deepEqual(plentyNow([mark("p1", "2026-08-03"), mark("p2", "2026-08-10")], "2026-08-10").map((i) => i.id), ["p2"], "the newest mark per crop");
  assert.equal(plentyNow([mark("p1", "2026-08-03")], "2026-08-10").length, 0, "a week on, it lapses");
  assert.equal(plentyNow([mark("p1", "2026-08-10", { cleared_at: 5 })], "2026-08-10").length, 0, "taken back");
  const view = listView([shop, mark("p2", "2026-08-10")], [courgettes], [balcony], "2026-08-10", null);
  assert.deepEqual(view.field.map((x) => [x.item.id, x.match.space?.id, x.match.readyInDays]), [["courgettes", "balc", 0]]);
  assert.equal(view.shop.length, 0);
  // Not growing any more: their word has nothing to stand on, so it stays a shop thing.
  assert.equal(listView([shop, mark("p2", "2026-08-10")], [{ ...courgettes, status: "ended" }], [balcony], "2026-08-10", null).shop.length, 1);
});

test("kitchen: a picking job's count, and who sees the drawing alone (K10)", () => {
  assert.equal(pickCount("Pick 5 chives"), 5);
  assert.equal(pickCount("Pick some chives"), null);
  assert.equal(pickCount("Pick 12 chives"), null, "more than ten stems can't be drawn to count");
  assert.equal(pickCount("Pick 0 chives"), null);
  assert.equal(tooYoungToRead({ kind: "child", age: 3 }), true);
  assert.equal(tooYoungToRead({ kind: "child", age: 6 }), false);
  assert.equal(tooYoungToRead({ kind: "child", age: null }), false, "no age given: we don't guess");
  assert.equal(tooYoungToRead({ kind: "adult", age: 3 }), false);
});

test("kitchen: a picking job from the list, read from its own title (K10)", () => {
  const job = (title: string, over: Partial<{ source: "rule" | "weather" | "user"; planting_ids: string[] }> = {}) => pickJob({ title, source: "user", planting_ids: ["p1"], ...over });
  assert.deepEqual(job("Pick 5 chives"), { count: 5, cropId: "chives" });
  assert.deepEqual(job("Pick some kale"), { count: null, cropId: "kale" });
  assert.equal(job("Pick 3 snails off the lettuce"), null, "a job someone typed names no crop");
  assert.equal(job("Pick 5 chives", { source: "rule" }), null);
  assert.equal(job("Pick 5 chives", { planting_ids: [] }), null);
});

test("kitchen: a carry job is the picking job's id and ':carry' (K10)", () => {
  assert.equal(carryJobId("t1"), "t1:carry");
  assert.equal(pickJobIdOf("t1:carry"), "t1");
  assert.equal(pickJobIdOf("t1"), null);
});
