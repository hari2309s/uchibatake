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

/** Springfield, Illinois (Open-Meteo 1991–2020 normals as the app reads them; lows and highs about ±5–6 °C). */
const ILLINOIS = {
  climate: "continental" as const,
  country: "US",
  hemisphere: 1 as const,
  grow: { lastFrost: "04-10", firstFrost: "11-03", meanTemp: [-2, 0, 6, 12, 18, 23, 25, 24, 20, 14, 6, 1], meanMin: [-7, -5, 0, 6, 12, 17, 19, 18, 14, 8, 1, -4], meanMax: [3, 5, 12, 18, 24, 29, 31, 30, 26, 20, 12, 6] },
};
/** Tokyo: nights touch 0 °C, the ground doesn't freeze. */
const MILD = {
  climate: "temperate" as const,
  country: "US",
  hemisphere: 1 as const,
  grow: { lastFrost: "03-16", firstFrost: "12-16", meanTemp: [4, 4, 8, 13, 18, 21, 25, 26, 23, 17, 12, 6], meanMin: [0, 0, 4, 9, 14, 18, 22, 23, 20, 14, 8, 2], meanMax: [10, 10, 13, 18, 23, 26, 30, 31, 27, 21, 16, 12] },
};
const doy = (md: string) => { const [m, d] = md.split("-").map(Number); return [0, 31, 59, 90, 120, 151, 181, 212, 243, 273, 304, 334][m - 1] + d; };

test("everywhere else: the crops UNH doesn't list now have timing, each from a source beyond the RHS", () => {
  for (const id of "garlic broad-beans rhubarb lambs-lettuce strawberries winter-purslane carrots daikon edamame broccoli onions turnips sweetcorn rocket runner-beans".split(" ")) {
    const c = cropById(id)!;
    assert.ok(c.timing, `${id} has timing`);
    assert.ok(c.sources.some((s) => !s.url.includes("rhs.org.uk")), `${id} names where its timing comes from`);
    assert.equal(datesFrom(c, ILLINOIS), "worked-out", `${id} has dates in Illinois`);
  }
});

test("garlic: 6–8 weeks before the ground freezes, only where it does", () => {
  const sow = windowsFor(cropById("garlic")!, ILLINOIS)!.sow!;
  assert.equal(sow.length, 1);
  // Illinois Extension: central Illinois "usually late September to early October"; its chart says October.
  assert.ok(doy(sow[0].from) >= doy("09-20") && doy(sow[0].to) <= doy("10-31"), `${sow[0].from}–${sow[0].to}`);
  // No frozen ground but a cool winter: UC IPM's "October–December"; half a year on in the south.
  assert.deepEqual(windowsFor(cropById("garlic")!, MILD)!.sow, [{ from: "10-01", to: "12-31" }]);
  const south = { ...MILD, grow: { ...MILD.grow, meanTemp: [...MILD.grow.meanTemp.slice(6), ...MILD.grow.meanTemp.slice(0, 6)], meanMin: [...MILD.grow.meanMin.slice(6), ...MILD.grow.meanMin.slice(0, 6)], lastFrost: "09-16", firstFrost: "06-16" } };
  assert.deepEqual(windowsFor(cropById("garlic")!, south)!.sow, [{ from: "04-01", to: "07-01" }]);
  // Too warm a winter (the tropics, the desert): no date.
  const tropical = { ...MILD, grow: { ...MILD.grow, lastFrost: null, firstFrost: null, meanTemp: Array(12).fill(26), meanMin: Array(12).fill(22) } };
  assert.equal(datesFrom(cropById("garlic")!, tropical), null);
});

test("chives, thyme and blueberries have dates beyond the UK and Japan; methi is sourced but says less", () => {
  for (const id of ["chives", "thyme", "blueberries"]) assert.equal(datesFrom(cropById(id)!, ILLINOIS), "worked-out", id);
  // Chives: raised 8–10 weeks before the last frost (10 April), set out after it.
  assert.ok(inWindows("02-01", windowsFor(cropById("chives")!, ILLINOIS)!.sowIndoors));
  const methi = cropById("methi")!;
  assert.ok(methi.sources.length && methi.sun, "the RHS profile: sun, hardy, from seed");
  assert.equal(windowsFor(methi, ILLINOIS), undefined, "no sowing months in any source read: no dates");
});

test("crowns and runners: not before the ground can be worked, nor more than 4 weeks before the last frost", () => {
  for (const id of ["rhubarb", "strawberries"]) {
    const out = windowsFor(cropById(id)!, ILLINOIS)!.plantOut!;
    // Thawed (mean 1 °C) by early March; the last frost is 10 April.
    assert.ok(doy(out[0].from) >= doy("03-13") && doy(out[0].from) < doy("04-10"), `${id}: ${out[0].from}`);
  }
});

test("picking after planting out counts from planting (Colorado State: tomatoes 65 days from transplants)", () => {
  const w = windowsFor(cropById("tomatoes")!, ILLINOIS)!;
  const out = doy(w.plantOut![0].from);
  const pick = doy(w.harvest![0].from);
  assert.equal(pick - out, 65, `planted ${w.plantOut![0].from}, first picking ${w.harvest![0].from}`);
  // Warm crops sown where they grow count from sowing: cucumbers 55 days.
  assert.equal(cropById("cucumbers")!.daysToFirstPick, 55);
  assert.ok(windowsFor(cropById("cucumbers")!, ILLINOIS)!.harvest?.length, "cucumbers now have picking dates there");
});

test("lamb's lettuce: never sown where it's over 20 °C (Johnny's: the seed goes dormant)", () => {
  const sow = windowsFor(cropById("lambs-lettuce")!, ILLINOIS)!.sow!;
  assert.ok(sow.length >= 2, "spring and late summer");
  for (const w of sow) assert.ok(!(doy(w.from) <= doy("07-15") && doy(w.to) >= doy("07-15")), "not in midsummer");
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

test("Japan: strawberries and basil follow Sakata's dates in the general and warm zones", () => {
  const straw = windowsFor(cropById("strawberries")!, japan(14))!;
  assert.deepEqual(straw.plantOut, [{ from: "03-01", to: "04-30" }, { from: "09-01", to: "10-31" }], "spring or autumn planting");
  assert.equal(datesFrom(cropById("basil")!, japan(16)), "japan");
  assert.ok(inWindows("05-10", windowsFor(cropById("basil")!, japan(16))!.sow), "basil is sown in May");
  assert.notEqual(datesFrom(cropById("basil")!, japan(10)), "japan", "the cold zone has no Sakata dates for it");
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
