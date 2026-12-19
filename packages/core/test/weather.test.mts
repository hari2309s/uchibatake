import { assert, test } from "./t.mts";
import { adviceLine, meanings, noticeJobs, noticeStands, read, taskStands } from "../src/weather.ts";
import { durationWords } from "../src/forecast.ts";
import { day, forecast, planting, space } from "./make.mts";

const week = (los: number[], today: Partial<ReturnType<typeof day>> = {}) => forecast(los.map((lo, i) => day(`2026-12-${String(5 + i).padStart(2, "0")}`, { lo, ...(i === 0 ? today : {}) })));

test("read: tonight's low is tomorrow morning's; frost, heat and rain from the thresholds", () => {
  const r = read(week([5, -1, 3], { hi: 12 }));
  assert.equal(r.frostTonight, true);
  assert.equal(r.frostNight, 0);
  assert.equal(r.low, -1);
  const later = read(week([5, 3, 2, 0]));
  assert.equal(later.frostTonight, false);
  assert.equal(later.frostNight, 2, "frost on the third night");
  const hot = read(week([18, 18], { hi: 30, rainMm: 15, rainSoFarMm: 5 }));
  assert.deepEqual([hot.heatToday, hot.heavyRainToday, hot.rainedToday, hot.rainDueToday], [true, true, true, true]);
});

test("notice jobs: only what applies to what's growing, tender plants first, three at most", () => {
  const spaces = [space("balc", { name: "Balcony" }), space("frame", { name: "Back garden", type: "backyard", shelter: { protections: ["cold-frame"], warm_wall: false } }), space("gh", { type: "greenhouse" }), space("sill", { type: "windowsill" })];
  const ps = [planting("basil", { crop_id: "basil", space_id: "balc" }), planting("kale", { crop_id: "kale", space_id: "frame" }), planting("leek", { crop_id: "leeks", space_id: "gh" })];
  const frost = noticeJobs("frost", ps, spaces);
  assert.equal(frost.length, 3);
  assert.equal(frost[0], "Bring the basil in, or against the house wall");
  assert.equal(frost[1], "Close the cold frame lid");
  assert.deepEqual(noticeJobs("frost", [planting("p", { crop_id: "basil", space_id: "sill" })], spaces), [], "nothing outside: no frost jobs");
  assert.deepEqual(noticeJobs("frost", [planting("p", { crop_id: "basil", space_id: "balc", status: "ended" })], spaces), []);
  assert.deepEqual(noticeJobs("rain", ps, spaces), ["Tip out the saucers after the rain", "Raise pots onto bricks so the water drains away"]);
  assert.deepEqual(noticeJobs("heat", ps, spaces), ["Open the cold frame lid", "Water deeply early tomorrow, not in the heat of the day", "Move the pots out of the afternoon sun"]);
});

test("advice: one calm line for Home, in the family's units", () => {
  assert.equal(adviceLine(week([5, -1]), read(week([5, -1])), true), "Frost tonight, down to −1°. Have the fleece ready before dark.");
  assert.equal(adviceLine(week([5, -1]), read(week([5, -1])), false), "Frost tonight, down to −1°.");
  assert.match(adviceLine(week([5, 3, 2, 0]), read(week([5, 3, 2, 0])), true), /^Mild for now, but frost is coming on Monday night\./);
  const wet = week([8, 8], { rainSoFarMm: 6 });
  assert.equal(adviceLine(wet, read(wet), true), "No frost this week. Everything outside can stay uncovered. No watering outside today. The rain has it.");
  assert.match(adviceLine(week([5, -1]), read(week([5, -1])), true, "F"), /down to 30°F|down to 30°/);
});

test("meanings: frost, rain and daylight, numbered for the weather screen", () => {
  const f = forecast([day("2026-12-05", { rainChance: 80, daylight: 7.8 * 3600 }), day("2026-12-06", { lo: -2, rainChance: 70 }), day("2026-12-07")]);
  const [frost, rain, light] = meanings(f, read(f), true);
  assert.equal(frost.t, "Frost tonight");
  assert.match(frost.x, /^Down to −2°/);
  assert.equal(rain.t, "Rain on 2 days");
  assert.equal(light.t, "7 h 50 min of daylight");
  assert.equal(durationWords(60), "barely any");
  assert.equal(durationWords(5400, true), "1h 30m");
});

test("sky: each weather code draws its own sky, the moon at night", async () => {
  const { skyOf } = await import("../src/forecast.ts");
  assert.equal(skyOf(0), "sun");
  assert.equal(skyOf(0, false), "moon");
  assert.equal(skyOf(2, false), "some-moon");
  assert.equal(skyOf(3, false), "cloud");
  assert.equal(skyOf(48), "fog");
  assert.equal(skyOf(53), "drizzle");
  assert.equal(skyOf(81), "rain");
  assert.equal(skyOf(86), "snow");
  assert.equal(skyOf(95), "storm");
});

test("sun up: from the day's sunrise and sunset, so a forecast kept overnight still has a morning", async () => {
  const { sunUp } = await import("../src/forecast.ts");
  const d = { sunrise: "08:20", sunset: "16:35" };
  assert.equal(sunUp(d, new Date(2026, 10, 24, 10, 0), false), true, "a kept night forecast, read in the morning");
  assert.equal(sunUp(d, new Date(2026, 10, 24, 7, 59)), false);
  assert.equal(sunUp(d, new Date(2026, 10, 24, 16, 35)), false);
  assert.equal(sunUp({ sunrise: "", sunset: "" }, new Date(), false), false, "no times: what the forecast said");
});

test("weather: a rule-made notice stands only while the newest forecast says so", () => {
  const frost = { id: "weather:frost:2026-12-05", kind: "frost" as const, for_date: "2026-12-05" };
  assert.equal(noticeStands(frost, week([5, -2])), true);
  assert.equal(noticeStands(frost, week([5, 3])), false, "the frost is off: no 'Frost tonight' beside 'No frost this week'");
  assert.equal(adviceLine(week([5, 3]), read(week([5, 3])), true).startsWith("No frost this week"), true);
  // Heat and heavy rain, today.
  assert.equal(noticeStands({ id: "weather:heat:2026-12-05", kind: "heat", for_date: "2026-12-05" }, week([18, 18], { hi: 24 })), false);
  assert.equal(noticeStands({ id: "weather:rain:2026-12-05", kind: "rain", for_date: "2026-12-05" }, week([8, 8], { rainMm: 20 })), true);
  // A forecast kept from the day before is read from the notice's day; one that doesn't reach it can't say.
  assert.equal(noticeStands({ ...frost, id: "weather:frost:2026-12-06", for_date: "2026-12-06" }, week([5, 3, -1])), true);
  assert.equal(noticeStands({ ...frost, id: "weather:frost:2026-12-20", for_date: "2026-12-20" }, week([5, 3])), true);
  // No forecast, or a notice the rules didn't make (the demo's story): shown.
  assert.equal(noticeStands(frost, null), true);
  assert.equal(noticeStands({ ...frost, id: "demo-notice-frost" }, week([5, 3])), true);
  // A kept forecast that reaches only today can't say what tonight brings (tonight's low is tomorrow's).
  assert.equal(noticeStands(frost, week([5])), true);
  // The frost's fleece job follows it; once done it's the family's 済 and stays; other jobs always show.
  const fleece = { rule_key: "weather:fleece:2026-12-05", done_at: null };
  assert.equal(taskStands(fleece, week([5, -2])), true);
  assert.equal(taskStands(fleece, week([5, 3])), false);
  assert.equal(taskStands({ ...fleece, done_at: 1 }, week([5, 3])), true);
  assert.equal(taskStands({ rule_key: "shelter:close:s:2026-12-05", done_at: null }, week([5, 3])), true);
  assert.equal(taskStands({ rule_key: null, done_at: null }, week([5, 3])), true);
});
