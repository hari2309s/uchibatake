import type { Place } from "@uchibatake/content";
import { assert, test } from "./t.mts";
import { firstSeason, type PlanSpace } from "../src/plan.ts";

const place: Place = { climate: "temperate", hemisphere: 1, grow: null };
const sp = (type: PlanSpace["type"]): PlanSpace => ({ key: type, type, name: type });

test("first season: rhubarb never promises a first-year picking", () => {
  const p = firstSeason({ spaces: [sp("backyard")], today: "2026-02-10", place });
  const rhubarb = p.items.find((i) => i.crop.id === "rhubarb")!;
  assert.ok(rhubarb);
  assert.doesNotMatch(rhubarb.line, /Ready from/);
  assert.match(rhubarb.line, /Nothing in year one/);
});

test("first season: outdoor-only in winter adds one quick thing for any windowsill", () => {
  const p = firstSeason({ spaces: [sp("balcony")], today: "2026-12-11", place });
  assert.equal(p.meanwhile?.space.key, "any-windowsill");
  assert.ok(p.meanwhile && ["sowIndoors", "scraps"].includes(p.meanwhile.how));
});

test("first season: no windowsill extra with an indoor space, or when something outside is soon", () => {
  assert.equal(firstSeason({ spaces: [sp("windowsill"), sp("balcony")], today: "2026-12-11", place }).meanwhile, null);
  assert.equal(firstSeason({ spaces: [sp("backyard")], today: "2026-04-20", place }).meanwhile, null);
});
