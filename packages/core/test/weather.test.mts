import { assert, test } from "./t.mts";
import { adviceLine, calledOffWords, closeWords, fleeceWords, forecastMayChange, freshNotice, freshTask, lowAfter, meanings, noticeJobs, noticeReminder, noticeStands, read, taskStands } from "../src/weather.ts";
import type { Notice } from "../src/types.ts";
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
  assert.equal(taskStands({ rule_key: null, done_at: null }, week([5, 3])), true);
});

test("weather: closing a cold frame follows tonight's forecast too: asked on a cold night, not a mild one", () => {
  const close = { rule_key: "shelter:close:s:2026-12-05", done_at: null };
  assert.equal(taskStands(close, week([5, 1])), true, "1°: close it");
  assert.equal(taskStands(close, week([5, 2])), true, "2°: still close it");
  assert.equal(taskStands(close, week([5, 4])), false, "gone mild: not asked");
  // The frost notice keeps three jobs and may leave the cloches out: asked twice beats not at all.
  assert.equal(taskStands(close, week([5, -1])), true, "deepened to a frost: still asked");
  assert.equal(taskStands({ ...close, done_at: 1 }, week([5, 4])), true, "done: the family's 済 stays");
  assert.equal(taskStands(close, week([5])), true, "the forecast can't say: as made");
});

test("weather: a frost that deepens shows its newest low, on the notice and its jobs", () => {
  const notice = { id: "weather:frost:2026-12-05", kind: "frost" as const, for_date: "2026-12-05", low: -1, high: null };
  assert.equal(freshNotice(notice, week([5, -6])).low, -6);
  assert.equal(freshNotice(notice, week([5, -6.4])).low, -6, "rounded, as made");
  assert.equal(freshNotice(notice, week([5, -1])), notice, "unchanged: the same notice");
  assert.equal(freshNotice(notice, week([5, 3])).low, -1, "called off: as made (it isn't shown as standing)");
  assert.equal(freshNotice(notice, null), notice);
  assert.equal(freshNotice({ ...notice, id: "demo-notice-frost" }, week([5, -6])).low, -1, "the demo's story keeps its own");
  const heat = { id: "weather:heat:2026-12-05", kind: "heat" as const, for_date: "2026-12-05", low: null, high: 31 };
  assert.equal(freshNotice(heat, week([18, 18], { hi: 34 })).high, 34);
  // The jobs: the fleece and closing a cold frame say tonight's low as forecast now (in °C, as made).
  const fleece = { rule_key: "weather:fleece:2026-12-05", done_at: null, ...fleeceWords(-1) };
  assert.deepEqual(freshTask(fleece, week([5, -6])), { ...fleece, detail: "Frost tonight, down to −6°.", why: "The forecast says −6° tonight.", temp_c: -6 });
  assert.equal(freshTask(fleece, week([5, -1])), fleece, "unchanged: the same job");
  assert.equal(freshTask({ ...fleece, done_at: 1 }, week([5, -6])).detail, "Frost tonight, down to −1°.", "done: as it was when ticked");
  assert.equal(freshTask(fleece, week([5, 3])), fleece, "called off: as made, never 'Frost tonight, down to 3°'");
  const close = { rule_key: "shelter:close:s:2026-12-05", done_at: null, why: "Shelter keeps a little of the day's warmth in overnight.", ...closeWords(2) };
  assert.equal(freshTask(close, week([5, 1])).detail, "It drops to 1° tonight.");
  assert.equal(lowAfter("2026-12-05", week([5, 1])), 1);
  assert.equal(lowAfter("2026-12-06", week([5, 1])), null, "no morning after: can't say");
});

test("weather: until the forecast is read, only a night's open job waits", () => {
  assert.equal(forecastMayChange({ rule_key: "weather:fleece:2026-12-05", done_at: null }), true);
  assert.equal(forecastMayChange({ rule_key: "shelter:close:s:2026-12-05", done_at: null }), true);
  assert.equal(forecastMayChange({ rule_key: "weather:fleece:2026-12-05", done_at: 1 }), false);
  assert.equal(forecastMayChange({ rule_key: "shelter:air:s:2026-12-05", done_at: null }), false);
  assert.equal(forecastMayChange({ rule_key: null, done_at: null }), false);
});

test("weather: a notice called off says so calmly; while it stands, nothing", () => {
  const frost = { id: "weather:frost:2026-12-05", kind: "frost" as const, for_date: "2026-12-05" };
  assert.deepEqual(calledOffWords(frost, week([5, 3]), "C"), { title: "No frost tonight after all", body: "The forecast has warmed up: down to 3°. Nothing more needs doing for it." });
  assert.equal(calledOffWords(frost, week([5, 3]), "F")?.body.includes("37°"), true, "in the family's units");
  assert.equal(calledOffWords(frost, week([5, -2]), "C"), null);
  assert.equal(calledOffWords(frost, null, "C"), null, "no forecast: can't say");
  assert.equal(calledOffWords({ ...frost, id: "demo-notice-frost" }, week([5, 3]), "C"), null, "the demo's story stands");
  assert.equal(calledOffWords({ id: "weather:heat:2026-12-05", kind: "heat", for_date: "2026-12-05" }, week([18, 18], { hi: 24 }), "C")?.title, "Not so hot today after all");
});

test("weather: a notice's reminder follows it: quiet once called off or all done, counting what's left", () => {
  const notice = (left: number, over: Partial<Notice> = {}): Notice => ({
    id: "weather:frost:2026-12-05", household_id: "h", created_at: 0, updated_at: 0, deleted_at: null, dirty: 0,
    kind: "frost", for_date: "2026-12-05", low: -2, high: null, remind_at: "16:00",
    checklist: [0, 1, 2].map((i) => ({ id: String(i), text: `Job ${i}`, done_at: i < 3 - left ? 1 : null, done_by: null })),
    ...over,
  });
  const linked = { title: "Frost tonight: 3 things before dark", on: "2026-12-05", notice_id: "weather:frost:2026-12-05" };
  assert.deepEqual(noticeReminder(linked, [notice(2)], week([5, -2])), { stands: true, title: "Frost tonight: 2 things before dark" });
  assert.deepEqual(noticeReminder(linked, [notice(1)], week([5, -2])), { stands: true, title: "Frost tonight: 1 thing before dark" });
  assert.equal(noticeReminder(linked, [notice(2)], week([5, 3]))?.stands, false, "the frost is off: no reminder at 16:00");
  assert.equal(noticeReminder(linked, [notice(0)], week([5, -2]))?.stands, false, "everything done: nothing to remind");
  assert.equal(noticeReminder(linked, [notice(2, { deleted_at: 1 })], week([5, 3])), null, "its notice gone: an ordinary reminder");
  // Made before reminders kept the link: found by its words, on the notice's day.
  const older = { title: "Frost tonight: 3 things before dark", on: "2026-12-05", notice_id: undefined };
  assert.equal(noticeReminder(older, [notice(2)], week([5, 3]))?.stands, false);
  assert.equal(noticeReminder({ ...older, on: "2026-12-04" }, [notice(2)], week([5, 3])), null, "another day's: not this notice's");
  assert.equal(noticeReminder({ title: "Water the windowsill", on: "2026-12-05" }, [notice(2)], week([5, 3])), null, "an ordinary reminder");
});
