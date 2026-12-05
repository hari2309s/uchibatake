import { assert, test } from "./t.mts";
import { finishedReadings, hasShelter, hotSummer, protectionsFor, rankForShelter, shelterOf, shelterWords, warmerBy } from "../src/lib/microclimate.ts";
import { reading, space } from "./make.mts";

test("readings: tonight's sensor reading counts only once the night is over (9 am)", () => {
  const rs = [reading("typed", { on: "2026-12-06" }), reading("s5", { on: "2026-12-05", source: "sensor" }), reading("s6", { on: "2026-12-06", source: "sensor" })];
  const ids = (now: Date) => finishedReadings(rs, now.getTime()).map((r) => r.id);
  assert.deepEqual(ids(new Date(2026, 11, 6, 8, 59)), ["typed", "s5"]);
  assert.deepEqual(ids(new Date(2026, 11, 6, 9, 0)), ["typed", "s5", "s6"]);
});

test("warmer by: the average night difference, rounded; unknown without pairs", () => {
  assert.equal(warmerBy([]), null);
  assert.equal(warmerBy([reading("a", { low: 3, outside_low: null })]), null);
  assert.equal(warmerBy([reading("a", { low: 3, outside_low: -1 }), reading("b", { low: 2, outside_low: -1 })]), 4);
});

test("shelter: what a space has, and a heated greenhouse is frost-free", () => {
  assert.deepEqual(shelterOf(space("a")), { protections: [], frostFree: false });
  assert.equal(shelterOf(space("g", { type: "greenhouse", greenhouse: { heated: "frost", vents: [] } })).frostFree, true);
  assert.equal(hasShelter(space("a", { shelter: { protections: ["fleece"], warm_wall: false } })), true);
  assert.equal(hasShelter(space("g", { type: "greenhouse", greenhouse: { heated: "no", vents: [] } })), false);
  assert.equal(shelterWords(space("a")), null);
  assert.match(shelterWords(space("a", { shelter: { protections: ["cold-frame"], warm_wall: true } }))!, /^Cold frame · warm wall/);
});

test("protections: none indoors; bubble wrap only in a greenhouse; cooling only where summers are hot", () => {
  assert.deepEqual(protectionsFor(space("w", { type: "windowsill" }), true), []);
  const gh = protectionsFor(space("g", { type: "greenhouse" }), false);
  assert.ok(gh.includes("bubble-wrap") && gh.includes("fleece"));
  assert.ok(!gh.includes("cold-frame"));
  const balcony = protectionsFor(space("b"), false);
  assert.ok(!balcony.includes("bubble-wrap"));
  assert.ok(!balcony.includes("shade-cloth"), "no cooling where summers are mild");
  assert.ok(protectionsFor(space("b"), true).includes("shade-cloth"));
  assert.equal(hotSummer(null), false);
});

test("where to shelter first: glass, then measured warmth, then a south wall; indoors last", () => {
  const spaces = [
    space("sill", { type: "windowsill", sort: 0 }),
    space("yard", { type: "backyard", sort: 1 }),
    space("balc", { type: "balcony", facing: "SW", sort: 2 }),
    space("gh", { type: "greenhouse", sort: 3 }),
    space("frame", { type: "balcony", facing: "N", sort: 4 }),
  ];
  const ranked = rankForShelter(spaces, { frame: [reading("r1", { low: 4, outside_low: -1, source: "sensor" }), reading("r2", { low: 3, outside_low: -1, source: "sensor" })] });
  assert.deepEqual(ranked.map((r) => r.space.id), ["gh", "balc", "frame", "yard", "sill"]);
  assert.equal(ranked.find((r) => r.space.id === "frame")!.reason, "Measured: 5° warmer than outside at night. From the sensor, last 2 nights.");
  assert.match(ranked.find((r) => r.space.id === "balc")!.reason, /south-west wall stays warmest/);
  const f = rankForShelter(spaces, { frame: [reading("r1", { low: 4, outside_low: -1 })] }, "F");
  assert.equal(f.find((r) => r.space.id === "frame")!.reason, "Measured: 9° warmer than outside at night. From your readings.");
});
