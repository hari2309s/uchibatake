import { assert, test } from "./t.mts";
import { deg, inUnits } from "../src/forecast.ts";

test("a forecast job says its temperature in °C, and each phone shows it in its own unit", () => {
  const low = -2.04;
  const text = `Frost tonight, down to ${deg(low, "C")}.`;
  assert.equal(text, "Frost tonight, down to −2°.", "what an older build shows, too");
  assert.equal(inUnits(text, "C", low), text);
  assert.equal(inUnits(text, undefined, low), text);
  assert.equal(inUnits(text, "F", low), "Frost tonight, down to 28°.");
  // Rounded once, from the kept value: the same number the notice and the weather row show.
  assert.equal(inUnits(`It drops to ${deg(1.46, "C")} tonight.`, "C", 1.46), "It drops to 1° tonight.");
  assert.equal(inUnits(`It drops to ${deg(0.26, "C")} tonight.`, "F", 0.26), `It drops to ${deg(0.26, "F")} tonight.`);
  assert.equal(inUnits("Frost tonight, down to 28°.", "F", null), "Frost tonight, down to 28°.", "a job without the value is as written");
});
