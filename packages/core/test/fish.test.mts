import { fishById } from "@uchibatake/content";
import { assert, test } from "./t.mts";
import { fishFor, litresOf, readCheck, settlingDay, waterReady } from "../src/fish.ts";
import type { WaterCheck } from "../src/types.ts";

const check = (on: string, v: Partial<WaterCheck>): WaterCheck =>
  ({ id: on, household_id: "h", created_at: 0, updated_at: 0, deleted_at: null, dirty: 0, space_id: "s", on, temp: null, ammonia: null, nitrite: null, nitrate: null, ph: null, by: null, ...v }) as WaterCheck;

test("fish: litres from a tub's inside measurements, said as a round figure", () => {
  assert.equal(litresOf(100, 60, 50), 300);
  assert.equal(litresOf(40, 30, 30), 35);
  assert.equal(litresOf(0, 60, 50), 0);
});

test("fish: how many, at a low family density (5 kg per 1,000 L)", () => {
  assert.equal(fishFor(300, fishById("common-carp")!), 3);
  assert.equal(fishFor(1800, fishById("common-carp")!), 18);
  assert.equal(fishFor(300, fishById("rainbow-trout")!), 1);
  assert.equal(fishFor(80, fishById("common-carp")!), 0);
});

test("fish: settling day counts from the day it was filled", () => {
  assert.equal(settlingDay({ water: { kind: "tub", litres: 300, depth_cm: 50, pump: "yes", filled_on: "2026-12-01" } }, "2026-12-18"), 18);
  assert.equal(settlingDay({ water: { kind: "tub", litres: 300, depth_cm: 50, pump: "yes", filled_on: null } }, "2026-12-18"), null);
});

test("fish: ready when nitrite is 0, ammonia under 1, and nitrate rising, twice", () => {
  const a = check("2026-12-20", { ammonia: 0.5, nitrite: 0, nitrate: 10 });
  const b = check("2026-12-23", { ammonia: 0.25, nitrite: 0, nitrate: 20 });
  assert.equal(waterReady([a, b]), true);
  assert.equal(waterReady([b]), false, "one check isn't enough");
  assert.equal(waterReady([a, { ...b, nitrate: 5 }]), false, "nitrate must be rising");
  assert.equal(waterReady([a, { ...b, nitrite: 0.5 }]), false);
  assert.equal(waterReady([a, { ...b, on: a.on }]), false, "two tests on one day aren't a rise over days");
});

test("fish: reading a check, settling vs with fish, in words", () => {
  const settling = readCheck(check("x", { ammonia: 4, nitrite: 1 }), { settling: true, plantsOnTop: false });
  assert.equal(settling.find((r) => r.key === "ammonia")!.attention, true);
  assert.equal(settling.find((r) => r.key === "nitrite")!.attention, false, "nitrite is expected while settling");
  const carp = fishById("common-carp")!;
  const withFish = readCheck(check("x", { ammonia: 0, nitrite: 1, nitrate: 200, ph: 7.2, temp: 9 }), { settling: false, plantsOnTop: true, fish: carp });
  const by = (k: string) => withFish.find((r) => r.key === k)!;
  assert.equal(by("ammonia").meaning, "All fine");
  assert.equal(by("nitrite").attention, true);
  assert.equal(by("nitrate").attention, true, "over 150 with plants on top");
  assert.equal(by("ph").attention, true, "plants on top: 6–7");
  assert.equal(by("temp").attention, false);
  const trout = readCheck(check("x", { ammonia: 0.6 }), { settling: false, plantsOnTop: false, fish: fishById("rainbow-trout")! });
  assert.equal(trout[0].attention, true, "trout: harmful from 0.5");
});
