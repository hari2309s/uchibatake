import { assert, test } from "./t.mts";
import { cropById } from "../src/crops/index.ts";
import { USE_IT_UP, keepingTip, sourceBy } from "../src/use-it-up.ts";

test("use it up: every tip is for a catalogue crop, with an NCHFP freezing page as its source", () => {
  for (const [id, u] of Object.entries(USE_IT_UP)) {
    assert.ok(cropById(id), `${id} is a crop`);
    assert.match(u.source.url, /^https:\/\/nchfp\.uga\.edu\/how\/freeze\/[a-z-]+\/[a-z-]+\/$/, `${id}'s source`);
    assert.ok(u.tip.length > 0 && u.tip.length <= 260, `${id}'s tip is short`);
    // Plain words: no imperial units, no "blanch" without saying what it is.
    assert.doesNotMatch(u.tip, /inch|quart|pound|cup\b|blanch/i, `${id}'s tip in plain words`);
  }
});

test("use it up: a crop with no source gets nothing (NCHFP gives no way to freeze cucumbers)", () => {
  assert.equal(keepingTip("cucumbers"), undefined);
  assert.equal(keepingTip("courgette")?.source.url, "https://nchfp.uga.edu/how/freeze/vegetable/freezing-summer-squash/");
  assert.equal(keepingTip("constructor"), undefined, "never something off the object itself");
});

test("use it up: the line under a tip names who it's from, read from its own source", () => {
  for (const u of Object.values(USE_IT_UP)) assert.equal(sourceBy(u.source), "National Center for Home Food Preservation");
  assert.equal(sourceBy({ title: "Love Food Hate Waste: Courgettes", url: "https://example.org/" }), "Love Food Hate Waste");
});
