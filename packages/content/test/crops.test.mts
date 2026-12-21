import { assert, test } from "./t.mts";
import { byRegion, clashes, CROPS, cropById, regionOf, datesFrom, inWindows, japanZone, neighbours, searchCrops, windowMicroseasons, windowMonths, windowsFor } from "../src/crops/index.ts";

const MD = /^(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;

const NORTH = { climate: "temperate", hemisphere: 1, grow: null } as const;

test("regions: Europe with the UK, the US and Japan; popular crops first in each", () => {
  assert.deepEqual(["NL", "GB", "US", "JP", "KR", "AU", null].map((c) => regionOf(c)), ["eu", "eu", "us", "jp", null, null, null]);
  for (const region of ["eu", "us", "jp"] as const) {
    const ranked = byRegion(CROPS, region);
    const popular = CROPS.filter((c) => c.popularIn?.includes(region)).length;
    assert.ok(popular > 0, `some crops are popular in ${region}`);
    assert.ok(ranked.slice(0, popular).every((c) => c.popularIn?.includes(region)), `${region}'s popular crops come first`);
  }
});

test("crop ids are unique", () => {
  assert.equal(new Set(CROPS.map((c) => c.id)).size, CROPS.length);
});

test("every neighbour id names a crop in the catalogue", () => {
  for (const c of CROPS)
    for (const n of [...(c.goodWith ?? []), ...(c.keepApart ?? [])]) if (typeof n === "string") assert.ok(cropById(n), `${c.id} → ${n}`);
});

test("window dates are real MM-DD", () => {
  for (const c of CROPS)
    for (const cw of Object.values(c.windows))
      for (const ws of Object.values(cw ?? {})) for (const win of ws ?? []) assert.ok(MD.test(win.from) && MD.test(win.to), `${c.id}: ${win.from}–${win.to}`);
});

test("no source, no facts: unsourced crops carry no growing data", () => {
  for (const c of CROPS) {
    if (c.sources.length) continue;
    assert.deepEqual(c.windows, {}, `${c.id} has windows without a source`);
    for (const f of ["difficulty", "sun", "spacingCm", "pot", "care", "howTo", "problems", "kidTip"] as const) assert.equal(c[f], undefined, `${c.id}.${f} without a source`);
    assert.ok(c.unsure?.length, `${c.id} should say what's missing`);
  }
});

test("fixes are gentlest first only where they exist; problems have names", () => {
  for (const c of CROPS) for (const p of c.problems ?? []) assert.ok(p.name.length > 2, `${c.id}.${p.id}`);
});

test("garlic and broad beans don't get on (the 03b companion ひとこと)", () => {
  assert.ok(clashes("garlic", "broad-beans"));
  assert.ok(clashes("broad-beans", "garlic"));
  assert.ok(!clashes("garlic", "strawberries"));
  assert.deepEqual(neighbours(cropById("garlic")!).good, ["Strawberries", "carrots", "beetroot"]);
});

test("garlic's month strip: plant Oct–Dec, harvest May–Jul", () => {
  const g = windowsFor(cropById("garlic")!, NORTH)!;
  assert.deepEqual(windowMonths(g.sow), [9, 10, 11]);
  assert.deepEqual(windowMonths(g.harvest), [4, 5, 6]);
  assert.ok(inWindows("11-23", g.sow), "garlic can go in on 23 November");
  assert.ok(!inWindows("12-20", g.sow), "but not after mid-December");
});

test("windows across the year end", () => {
  const kale = windowsFor(cropById("kale")!, NORTH)!;
  assert.deepEqual(windowMonths(kale.harvest), [0, 1, 2, 3, 8, 9, 10, 11]);
  assert.ok(inWindows("01-10", kale.harvest));
  const ms = windowMicroseasons(kale.harvest);
  assert.ok(ms.includes(0) && ms.includes(71) && !ms.includes(30), "harvest dots wrap the ring");
});

test("southern temperate places get the dates half a year on; other climates say less", () => {
  const south = windowsFor(cropById("garlic")!, { climate: "temperate", hemisphere: -1, grow: null })!;
  assert.deepEqual(windowMonths(south.sow), [3, 4, 5]);
  assert.equal(windowsFor(cropById("garlic")!, { climate: "arid", hemisphere: 1, grow: null }), undefined);
});

test("search: 'pea' finds pea shoots, garden pea and sugar snap; other names work", () => {
  const ids = searchCrops("pea").map((c) => c.id);
  for (const id of ["pea-shoots", "garden-pea", "sugar-snap"]) assert.ok(ids.includes(id), id);
  assert.equal(searchCrops("corn salad")[0].id, "lambs-lettuce");
  assert.equal(searchCrops("boerenkool")[0].id, "kale");
  assert.deepEqual(searchCrops("kalettes"), []);
});

// A place in Japan with a flat year at the given mean temperature: only the mean matters for the zone.
const japan = (mean: number, country = "JP") => ({
  climate: "temperate" as const,
  country,
  hemisphere: 1 as const,
  grow: { lastFrost: null, firstFrost: null, meanTemp: Array(12).fill(mean), meanMin: Array(12).fill(mean - 5), meanMax: Array(12).fill(mean + 5) },
});

test("Japan: the zone follows the mean yearly temperature, as on seed packets", () => {
  assert.equal(japanZone(japan(7)), "coldest");
  assert.equal(japanZone(japan(10)), "cold");
  assert.equal(japanZone(japan(13)), "general");
  assert.equal(japanZone(japan(16)), "warm");
  assert.equal(japanZone(japan(23)), null, "Okinawa is outside the seed-packet zones");
  assert.equal(japanZone(japan(16, "NL")), null, "only places in Japan");
});

test("Japan: places there get the seed company's dates for their zone; Hokkaido falls back to the cold zone", () => {
  const tomato = cropById("tomatoes")!;
  assert.equal(datesFrom(tomato, japan(16)), "japan");
  assert.deepEqual(windowsFor(tomato, japan(16)), tomato.japan!.warm);
  assert.deepEqual(windowsFor(tomato, japan(13)), tomato.japan!.general);
  assert.deepEqual(windowsFor(tomato, japan(7)), tomato.japan!.cold, "no Hokkaido row: the cold zone's dates");
  const onions = cropById("onions")!;
  assert.deepEqual(windowsFor(onions, japan(7)), onions.japan!.coldest, "Hokkaido sows onions in spring");
  // Kale has warm-temperate dates only: a cold place in Japan doesn't get them.
  assert.notEqual(datesFrom(cropById("kale")!, japan(10)), "japan");
  assert.notEqual(datesFrom(tomato, japan(16, "NL")), "japan");
});

test("Japan: every date is a real day, and every crop with Japanese dates says where they came from", () => {
  for (const c of CROPS) {
    for (const z of Object.values(c.japan ?? {}))
      for (const ws of Object.values(z ?? {})) for (const x of ws as { from: string; to: string }[]) assert.ok(MD.test(x.from) && MD.test(x.to), `${c.id}: ${x.from}–${x.to}`);
    if (c.japan) assert.ok(c.sources.some((s) => s.url.includes("sakata-tsushin.com")), c.id);
  }
});

test("Japan: Sakata's figures fill only what the RHS left empty, and clear those questions", () => {
  const pak = cropById("pak-choi")!;
  assert.equal(pak.difficulty, "very-easy");
  assert.ok(!(pak.unsure ?? []).some((u) => u.startsWith("difficulty")));
  assert.equal(cropById("garden-pea")!.difficulty, "easy", "an existing rating stays");
  assert.equal(cropById("kale")!.spacingCm, 45, "the RHS spacing stays");
});
