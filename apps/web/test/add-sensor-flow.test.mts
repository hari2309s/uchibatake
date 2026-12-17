import { assert, test } from "./t.mts";
import { startWizard, stepsOf, wizard, type Move, type Wizard } from "../src/components/sensors/add-sensor-flow.ts";

const run = (w: Wizard, ...moves: Move[]) => moves.reduce(wizard, w);

test("add a sensor: an air sensor through the hub goes kind, via, hub, name, place, calibrate", () => {
  const w = run(startWizard("greenhouse"), { t: "set", patch: { kind: "air" } }, { t: "go", step: "via" }, { t: "set", patch: { via: "hub" } }, { t: "connect" });
  assert.equal(w.step, "hub");
  assert.equal(w.spaceId, "greenhouse", "it starts in the space it was opened from");
  assert.deepEqual(stepsOf(w), ["kind", "via", "hub", "name", "place", "calibrate"]);
  // Once the hub has answered, the same place in the flow is choosing its sensor.
  const found = run(w, { t: "set", patch: { states: [] } }, { t: "go", step: "pick" });
  assert.deepEqual(stepsOf(found), ["kind", "via", "pick", "name", "place", "calibrate"]);
  // Back from choosing goes to the hub, to look again (what it saw is forgotten).
  const back = run(found, { t: "back" });
  assert.equal(back.step, "hub");
  assert.equal(back.states, null);
});

test("add a sensor: typed readings have no naming, placing or calibrating", () => {
  const w = run(startWizard(null), { t: "set", patch: { kind: "air", via: "typed" } }, { t: "go", step: "via" }, { t: "connect" });
  assert.equal(w.step, "typed");
  assert.deepEqual(stepsOf(w), ["kind", "via", "typed"]);
  assert.deepEqual(stepsOf(run(w, { t: "set", patch: { kind: "soil", via: "hub" } })), ["kind", "via", "hub", "name", "place"], "only air sensors are calibrated");
});

test("add a sensor: a hub that won't come leads to typing readings in, and Back clears the trouble", () => {
  const w = run(startWizard(null), { t: "set", patch: { kind: "tank", via: "hub" } }, { t: "go", step: "hub" }, { t: "set", patch: { trouble: "We couldn't reach your hub." } });
  const typed = run(w, { t: "type-instead" });
  assert.equal(typed.step, "typed");
  assert.equal(typed.via, "typed");
  const back = run(w, { t: "back" });
  assert.equal(back.step, "via");
  assert.equal(back.trouble, null);
  assert.equal(run(startWizard(null), { t: "back" }).step, "kind", "nothing before the first step");
});

test("add a sensor: calibrating against the family's thermometer, in their units", async () => {
  const { calibration } = await import("../src/components/sensors/add-sensor-flow.ts");
  assert.deepEqual(calibration(18.4, null, "C"), { said: 18, yours: 18, diff: 0, offsetC: 0 }, "untouched: they match");
  assert.deepEqual(calibration(18.4, 17, "C"), { said: 18, yours: 17, diff: -1, offsetC: -1 });
  // 18.4 °C reads 65 °F; theirs says 63: two Fahrenheit degrees off is about 1.1 °C.
  assert.deepEqual(calibration(18.4, 63, "F"), { said: 65, yours: 63, diff: -2, offsetC: -1.1 });
});
