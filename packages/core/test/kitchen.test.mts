import { assert, test } from "./t.mts";
import { cardSeen, carryJobId, fromRecipeLine, growCard, growsWell, listView, lotsSnoozed, matchCrop, moreComing, newRows, parseItem, parseList, pickCount, pickJob, pickJobIdOf, pickedLots, plentyCount, plentyNow, sameItem, tooYoungToRead } from "../src/kitchen.ts";
import type { Harvest, ListItem } from "../src/types.ts";
import { addDays } from "../src/dates.ts";
import { planting, space } from "./make.mts";
import { fitFor, lightSuits, rankSpaces } from "../src/fit.ts";
import { suitedCrops } from "../src/microclimate.ts";
import { cropById, CROPS } from "@uchibatake/content";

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
  // Courgettes keep going, July to October (Gardeners' World).
  assert.equal(moreComing("courgette", [planting("c", { crop_id: "courgette", space_id: "balc" })], [balcony], "2026-08-01", place), true);
  // Chard keeps going, but our notes have no picking months for it: nothing said.
  assert.equal(moreComing("chard", [planting("ch", { crop_id: "chard", space_id: "balc" })], [balcony], "2026-08-01", place), false);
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
  // Only crops picked one by one are counted: curated with the crop.
  assert.deepEqual(CROPS.filter((c) => c.countedOneByOne).map((c) => c.id).sort(), ["aubergines", "courgette", "cucumbers", "daikon", "napa-cabbage", "peppers", "pumpkins", "sweetcorn", "tomatoes"]);
  // Regrown from scraps: no picking season, so nothing about more.
  const place = { climate: "temperate", hemisphere: 1, grow: null } as const;
  assert.equal(moreComing("runner-beans", [planting("rb", { crop_id: "runner-beans", space_id: "b", start_method: "scraps" })], [space("b")], "2026-08-01", place), false);
});

test("kitchen: the card's space fits the crop's light, if the family said what light it gets (K04)", () => {
  const place = { climate: "temperate", hemisphere: 1, grow: null } as const;
  const bought = (crop: string) => ["2026-09-20", "2026-10-30", "2026-12-01"].map((d, n) => item(`${crop}-${n}`, { crop_id: crop, added_on: d }));
  // Basil wants full sun: never a sill they said is part sun or shade; one whose light isn't known still can.
  const partSill = space("part", { type: "windowsill", name: "Kitchen windowsill", sun: "part", sort: 0 });
  const shadeSill = space("shade", { type: "windowsill", name: "Hall windowsill", sun: "shade", sort: 1 });
  const unknownSill = space("unknown", { type: "windowsill", name: "Bedroom windowsill", sort: 2 });
  const sunnySill = space("sunny", { type: "windowsill", name: "Front windowsill", sun: "full", sort: 3 });
  assert.equal(growCard(bought("basil"), [], [partSill, shadeSill], "2026-12-17", place), null);
  assert.equal(growCard(bought("basil"), [], [partSill, shadeSill, unknownSill], "2026-12-17", place)?.space.id, "unknown");
  // One they said suits it comes first, even after one whose light isn't known.
  assert.equal(growCard(bought("basil"), [], [partSill, unknownSill, sunnySill], "2026-12-17", place)?.space.id, "sunny");
  // Chives take sun or part sun: the part-sun sill is fine.
  assert.equal(growCard(bought("chives"), [], [shadeSill, partSill], "2026-12-17", place)?.space.id, "part");
  // A rack with a grow light isn't judged by its window: still a place for basil, though the hall is dark.
  const litRack = space("rack", { type: "rack", name: "Hallway rack", sun: "shade", rack: { light: "yes", medium: "soil" } as never });
  assert.equal(growCard(bought("basil"), [], [shadeSill, litRack], "2026-12-17", place)?.space.id, "rack");
  assert.equal(growCard(bought("basil"), [], [{ ...litRack, rack: { light: "no", medium: "soil" } as never }], "2026-12-17", place), null, "no light: its window's sun is all it gets");
  // Out of season, a space they said suits it beats one whose light isn't known, even if that one opens sooner.
  const unknownBalcony = space("ub", { type: "balcony", name: "Back balcony", sort: 0 });
  const sunnyBalcony = space("sb", { type: "balcony", name: "Front balcony", sun: "full", sort: 1 });
  assert.equal(growCard(bought("basil"), [], [unknownBalcony, sunnyBalcony], "2026-12-17", place)?.space.id, "sb");
});

test("kitchen: where it grows well, said only from what's known (K04)", () => {
  const chives = cropById("chives")!;
  const sill = space("sill", { type: "windowsill", sun: "part" });
  assert.equal(growsWell(chives, sill), "Sun or part sun suits chives, and that spot gets part sun. A pot 20 cm deep is big enough.");
  // Light unknown: only the pot. Open ground: no pot.
  assert.equal(growsWell(chives, space("s", { type: "windowsill" })), "A pot 20 cm deep is big enough.");
  assert.equal(growsWell(chives, space("g", { type: "backyard", sun: "full" })), "Sun or part sun suits chives, and that spot gets full sun.");
  assert.equal(growsWell(chives, space("g", { type: "backyard" })), null);
  // A water rack has no pots; a soil one has.
  assert.equal(growsWell(chives, space("r", { type: "rack", rack: { medium: "water" } as never })), null);
  assert.equal(growsWell(chives, space("r", { type: "rack", rack: { medium: "soil" } as never })), "A pot 20 cm deep is big enough.");
  // A crop that wants part sun in full sun: its sources don't settle it, so nothing about light.
  assert.equal(growsWell({ name: "Mint", sun: "part", pot: undefined }, space("b", { sun: "full" })), null);
  assert.equal(lightSuits({ sun: "part" }, { sun: "full" }), null);
  assert.equal(lightSuits({ sun: "full" }, { sun: "part" }), false);
  assert.equal(lightSuits({ sun: "sun-or-part" }, { sun: "shade" }), false);
  assert.equal(lightSuits({ sun: undefined }, { sun: "full" }), null);
  // Under a grow light: nothing said about the window.
  assert.equal(growsWell(chives, space("r", { type: "rack", sun: "part", rack: { light: "yes", medium: "soil" } as never })), "A pot 20 cm deep is big enough.");
});

test("fit: a spot's light counts where a crop is offered a home", () => {
  const basil = cropById("basil")!; // full sun
  const place = { climate: "temperate", hemisphere: 1, grow: null } as const;
  const shady = space("sh", { name: "Shady", sun: "shade", sort: 0 });
  const unknown = space("un", { name: "Unknown", sort: 1 });
  const sunny = space("su", { name: "Sunny", sun: "full", sort: 2 });
  // In season (June): too dark is possible at best, and says why; the others are good.
  assert.deepEqual(fitFor(basil, shady, "06-15", place), { space: shady, score: 1, reason: "Full sun suits basil, and that spot gets shade. Works in a pot at least 20 cm deep." });
  assert.deepEqual(suitedCrops(shady, place, null).includes("basil"), false, "never offered for a spot too dark for it");
  // A grow-light rack ranks with a spot whose light suits it, ahead of one whose light isn't known.
  const litRack = space("lr", { type: "rack", sort: 3, rack: { light: "yes", medium: "soil" } as never });
  assert.deepEqual(rankSpaces(basil, [unknown, litRack], "12-15", place).map((f) => f.space.id), ["lr", "un"]);
  assert.equal(fitFor(basil, sunny, "06-15", place).score, 2);
  assert.deepEqual(rankSpaces(basil, [shady, unknown, sunny], "06-15", place).map((f) => f.space.id), ["su", "un", "sh"]);
  // Out of season: all possible; light they said suits it first, too dark last.
  assert.deepEqual(rankSpaces(basil, [shady, unknown, sunny], "12-15", place).map((f) => f.space.id), ["su", "un", "sh"]);
  // Not here for other reasons stays not here; a grow light ignores the window.
  assert.equal(fitFor(cropById("courgette")!, space("x", { sun: "shade", type: "windowsill" }), "06-15", place).reason, "Too small for courgette.");
  assert.equal(fitFor(basil, space("r", { type: "rack", sun: "shade", rack: { light: "yes", medium: "soil" } as never }), "06-15", place).reason.includes("shade"), false);
});

test("kitchen: picked far more than a usual week, from the harvest log, so the list can ask (K05)", () => {
  const T = "2026-08-20";
  const growing = [planting("c", { crop_id: "courgette" }), planting("b", { crop_id: "runner-beans" })];
  let n = 0;
  // As the harvest sheet logs it: the planting, and its crop.
  const picked = (on: string, amount: number, over: Partial<Harvest> = {}): Harvest => ({ ...row(`h${++n}`), planting_id: "c", crop_id: "courgette", amount, unit: "count", measure: null, picked_by: [], picked_on: on, note: null, photo_ids: [], ...over });
  // Three earlier weeks of 2, 3 and 2 courgettes (usual: 2); this week 6.
  const usual = [picked("2026-07-25", 2), picked("2026-08-01", 3), picked("2026-08-08", 2)];
  const [lots] = pickedLots([...usual, picked("2026-08-15", 2), picked("2026-08-18", 4)], growing, [], T);
  assert.deepEqual([lots.cropId, lots.unit, lots.week, lots.usual], ["courgette", "count", 6, 2]);
  // Not twice the usual: nothing. Twice a tiny usual isn't lots either (2 against 1).
  assert.deepEqual(pickedLots([...usual, picked("2026-08-18", 3)], growing, [], T), []);
  assert.deepEqual(pickedLots([picked("2026-07-25", 1), picked("2026-08-01", 1), picked("2026-08-08", 1), picked("2026-08-18", 2)], growing, [], T), []);
  // Two earlier weeks aren't a usual yet.
  assert.deepEqual(pickedLots([...usual.slice(1), picked("2026-08-18", 9)], growing, [], T), []);
  // Weighed one week, counted another: never compared.
  assert.deepEqual(pickedLots([...usual, picked("2026-08-18", 900, { unit: "g" })], growing, [], T), []);
  // Marked this week, or marked and taken back ("Not so many now"), or no longer growing: not asked.
  const big = [...usual, picked("2026-08-18", 9)];
  assert.deepEqual(pickedLots(big, growing, [item("m", { kind: "plenty", crop_id: "courgette", added_on: "2026-08-17" })], T), []);
  assert.deepEqual(pickedLots(big, growing, [item("m", { kind: "plenty", crop_id: "courgette", added_on: "2026-08-17", cleared_at: 5 })], T), []);
  assert.equal(pickedLots(big, growing, [item("m", { kind: "plenty", crop_id: "courgette", added_on: "2026-08-10" })], T).length, 1, "last week's mark: asked again");
  assert.deepEqual(pickedLots(big, [planting("c", { crop_id: "courgette", status: "ended" })], [], T), []);
  // Deleted pickings, or a deleted planting's, don't count.
  assert.deepEqual(pickedLots([...usual, picked("2026-08-18", 9, { deleted_at: 3 })], growing, [], T), []);
  assert.deepEqual(pickedLots([...usual, picked("2026-08-18", 9, { planting_id: "gone" })], [...growing, planting("gone", { crop_id: "courgette", deleted_at: 4 })], [], T), []);
  // Eight weeks back is the edge: day 62 counts toward the usual, day 63 doesn't; day 7 is last week, not this.
  const edge = (day: number) => picked(addDays(T, -day), 2);
  assert.equal(pickedLots([edge(62), edge(20), edge(13), picked("2026-08-18", 9)], growing, [], T).length, 1);
  assert.deepEqual(pickedLots([edge(63), edge(20), edge(13), picked("2026-08-18", 9)], growing, [], T), []);
  assert.deepEqual(pickedLots([edge(27), edge(20), edge(13), picked(addDays(T, -7), 9)], growing, [], T), [], "a big week just gone isn't this week");
  // A crop named on the picking itself; every crop over its usual, the most over first.
  const beans = [1, 1, 1].map((a, w) => picked(addDays("2026-07-30", w * 7), a, { planting_id: null, crop_id: "runner-beans" }));
  assert.deepEqual(pickedLots([...big, ...beans, picked("2026-08-19", 20, { planting_id: null, crop_id: "runner-beans" })], growing, [], T).map((x) => x.cropId), ["runner-beans", "courgette"]);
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

test("kitchen: what the list asked is the family's, read the same on every phone (K04, K05)", () => {
  const asked = (id: string, qty: string, crop: string, added_on: string, over: Partial<ListItem> = {}) => item(id, { kind: "asked", name: crop, qty, crop_id: crop, added_on, ...over });
  const T = "2026-08-20";
  // "Not this week": that crop, for 7 days from the answer.
  assert.equal(lotsSnoozed([asked("a", "lots", "courgette", "2026-08-14")], "courgette", T), true);
  assert.equal(lotsSnoozed([asked("a", "lots", "courgette", "2026-08-13")], "courgette", T), false, "a week on: asked again");
  assert.equal(lotsSnoozed([asked("a", "lots", "courgette", T)], "runner-beans", T), false);
  assert.equal(lotsSnoozed([asked("a", "lots", "courgette", T, { deleted_at: 5 })], "courgette", T), false);
  assert.equal(lotsSnoozed([asked("a", "grow", "courgette", T)], "courgette", T), false);
  // The K04 card: the last shown or answered, by day then stamp.
  assert.equal(cardSeen([]), null);
  assert.deepEqual(cardSeen([asked("a", "grow-done", "basil", "2026-08-01"), asked("b", "grow", "chives", "2026-08-10"), asked("c", "lots", "courgette", T)]), { crop: "chives", on: "2026-08-10", done: false });
  assert.deepEqual(cardSeen([asked("a", "grow", "basil", T, { updated_at: 1 }), asked("b", "grow-done", "basil", T, { updated_at: 2 })]), { crop: "basil", on: T, done: true });
  // The same day, another phone's clock ahead: answered still beats shown.
  assert.deepEqual(cardSeen([asked("a", "grow-done", "basil", T, { updated_at: 1 }), asked("b", "grow", "basil", T, { updated_at: 90_000 })]), { crop: "basil", on: T, done: true });
  // Never on the list, never counted as bought.
  assert.deepEqual(listView([asked("a", "lots", "courgette", T)], [], [], T, null).shop, []);
});
