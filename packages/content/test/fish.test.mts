import { assert, test } from "./t.mts";
import { FISH, FISH_RULES, fishMarket, fishMonth } from "../src/fish.ts";

test("fish: every fish carries its sources and sane temperatures", () => {
  for (const f of FISH) {
    assert.ok(f.sources.length, `${f.id} has a source`);
    assert.ok(f.survives[0] <= f.best[0] && f.best[1] <= f.survives[1], `${f.id}: best range inside survival range`);
  }
});

test("fish: markets are the EU, the UK and Japan only", () => {
  assert.equal(fishMarket("NL"), "eu");
  assert.equal(fishMarket("gb"), "uk");
  assert.equal(fishMarket("JP"), "jp");
  for (const c of ["US", "NO", "CH", "KR", null]) assert.equal(fishMarket(c), null, String(c));
});

test("fish: the rules name what can't be kept, and suggest none of it", () => {
  assert.ok(FISH_RULES.eu.banned.includes("Pond loach"), "pond loach is on the EU list since 2025");
  assert.ok(FISH_RULES.jp.banned.includes("European perch"));
  for (const r of Object.values(FISH_RULES)) for (const f of FISH) assert.ok(!r.banned.includes(f.name), `${f.name} is suggested but banned`);
});

test("fish: feeding by water temperature (cut back below 10°, stop below 5°)", () => {
  assert.equal(fishMonth(14), "feeding");
  assert.equal(fishMonth(10), "feeding");
  assert.equal(fishMonth(7), "slow");
  assert.equal(fishMonth(4.9), "resting");
});
