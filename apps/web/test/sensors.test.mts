import "fake-indexeddb/auto";
import { assert, test } from "./t.mts";
import { FieldDB } from "../src/lib/data/db.ts";
import { hourKey, nightOf, recordSample } from "../src/lib/sensors/record.ts";
import { agoWords, brightHours, clockWords, humidityWord, latestHours, LOW_BATTERY, phWord, QUIET_MS, sensorName, sensorNotices, soilWord, stateOf, stateWords, tempWord } from "../src/lib/sensors/words.ts";
import { candidates, guessEntities, normaliseUrl, reportedAt, valueOf, type HubState } from "../src/lib/sensors/hub.ts";
import { hour, sensor, space } from "./make.mts";

let n = 0;
const fresh = () => new FieldDB(`sensors-${++n}`);
const at = (d: number, h: number, m = 0) => new Date(2026, 11, d, h, m);

test("record: an hour keeps its coldest and warmest, and the latest of each value", async () => {
  const db = fresh();
  const s = sensor("air1", { offset_c: -0.5 });
  await recordSample(db, s, { temp: 4.04, humidity: 80 }, null, at(5, 14, 5));
  await recordSample(db, s, { temp: 2.5 }, null, at(5, 14, 40));
  const h = await db.sensor_hours.get(`air1|${hourKey(at(5, 14))}`);
  assert.equal(h!.temp_min, 2, "offset applied, then rounded to a tenth");
  assert.equal(h!.temp_max, 3.5);
  assert.equal(h!.temp, 2);
  assert.equal(h!.humidity, 80, "a value the newer sample didn't carry is kept");
  assert.equal(h!.dirty, 1);
});

test("record: nights run 6 pm to 9 am, dated the morning they end", () => {
  assert.equal(nightOf(at(5, 18)), "2026-12-06");
  assert.equal(nightOf(at(6, 8, 59)), "2026-12-06");
  assert.equal(nightOf(at(6, 9)), null);
  assert.equal(nightOf(at(6, 17, 59)), null);
});

test("record: an air sensor's night becomes the space's reading, like a typed one", async () => {
  const db = fresh();
  const s = sensor("air2", { space_id: "frame" });
  await recordSample(db, s, { temp: 6 }, null, at(5, 20));
  await recordSample(db, s, { temp: 1.6 }, null, at(6, 4));
  await recordSample(db, s, { temp: 3 }, -2, at(6, 8));
  const r = await db.readings.get("sensor|air2|2026-12-06");
  assert.equal(r!.source, "sensor");
  assert.equal(r!.space_id, "frame");
  assert.equal(r!.low, 2);
  assert.equal(r!.high, 6);
  assert.equal(r!.outside_low, -2, "the outside low is the forecast's for that morning");
  // A daytime sample makes no night reading.
  await recordSample(db, s, { temp: 12 }, null, at(6, 13));
  assert.equal((await db.readings.toArray()).length, 1);
});

test("record: soil sensors don't write night readings", async () => {
  const db = fresh();
  await recordSample(db, sensor("soil1", { kind: "soil" }), { soil: 33 }, null, at(5, 22));
  assert.equal((await db.readings.toArray()).length, 0);
  assert.equal((await db.sensor_hours.toArray())[0].soil, 33);
});

test("sensor words: fine, low battery, quiet, removed", () => {
  const now = at(5, 12).getTime();
  const s = sensor("a");
  const last = hour("a", "2026-12-05T11", { last_at: now - 4 * 60_000, battery: 80 });
  assert.equal(stateOf(s, last, now), "fine");
  assert.equal(stateWords(s, last, now), "Fine · 4 min ago · battery good");
  assert.equal(stateOf(s, { ...last, battery: LOW_BATTERY - 1 }, now), "battery");
  assert.match(stateWords(s, { ...last, battery: 5 }, now), /^Battery low\. Change it this week\. Read 4 min ago\.$/);
  assert.equal(stateOf(s, { ...last, last_at: now - QUIET_MS - 1 }, now), "quiet");
  assert.match(stateWords(s, undefined, now), /No reading yet/);
  assert.equal(stateOf({ ...s, removed_on: "2026-12-01" }, last, now), "removed");
  assert.match(stateWords({ ...s, removed_on: "2026-12-01" }, last, now), /^Removed 1 Dec\. Its readings stay/);
});

test("sensor words: times, names and plain bands", () => {
  const now = 10_000_000_000;
  assert.equal(agoWords(now - 20_000, now), "just now");
  assert.equal(agoWords(now - 3 * 3600_000, now), "3 h ago");
  assert.equal(agoWords(now - 3 * 86_400_000, now), "3 days ago");
  assert.equal(clockWords(at(5, 6).getTime()), "6 am");
  assert.equal(clockWords(at(5, 18, 5).getTime()), "6:05 pm");
  assert.equal(clockWords(at(5, 0).getTime()), "12 am");
  const gh = space("g", { name: "Greenhouse" });
  assert.equal(sensorName(sensor("a", { spot: "by the tomatoes" }), gh), "Greenhouse · by the tomatoes");
  assert.equal(sensorName(sensor("a"), gh), "Greenhouse");
  assert.equal(sensorName(sensor("a", { kind: "tank" }), gh), "Greenhouse · tank");
  assert.deepEqual([-1, 3, 10, 20, 31].map(tempWord), ["freezing", "cold", "snug", "warm", "hot"]);
  assert.equal(humidityWord(90, true), "damp, air it at midday");
  assert.equal(humidityWord(30, false), "dry air");
  assert.deepEqual([10, 40, 70].map(soilWord), ["Dry", "Moist", "Wet"]);
  assert.deepEqual([5, 6, 7].map(phWord), ["a little sour", "just right", "not sour enough"]);
});

test("sensor words: the newest hour per sensor, and bright hours in a day", () => {
  const hours = [hour("a", "2026-12-05T10", { last_at: 1, lux: 5000 }), hour("a", "2026-12-05T11", { last_at: 2, lux: 200 }), hour("b", "2026-12-05T09", { last_at: 3, lux: 1000 }), hour("a", "2026-12-05T12", { last_at: 9, deleted_at: 1 })];
  const latest = latestHours(hours);
  assert.equal(latest.get("a")!.hour, "2026-12-05T11", "a deleted hour doesn't count");
  assert.equal(latest.get("b")!.last_at, 3);
  assert.equal(brightHours(hours, "a", "2026-12-05"), 1);
  assert.equal(brightHours(hours, "b", "2026-12-05"), 1);
});

test("sensor notices: damp for three hours under glass, dry soil, a low tank, sour water, heat", () => {
  const now = at(5, 12).getTime();
  const gh = space("gh", { name: "Greenhouse", type: "greenhouse", greenhouse: { heated: "no", vents: [] } });
  const pots = space("pots", { name: "Balcony" });
  const rack = space("rack", { name: "Hallway rack", type: "rack" });
  const air = sensor("air", { space_id: "gh" });
  const soil = sensor("soil", { space_id: "pots", kind: "soil" });
  const tank = sensor("tank", { space_id: "rack", kind: "tank" });
  const hours = [
    hour("air", "2026-12-05T09", { last_at: now - 3 * 3600_000, humidity: 90 }),
    hour("air", "2026-12-05T10", { last_at: now - 2 * 3600_000, humidity: 88 }),
    hour("air", "2026-12-05T11", { last_at: now - 60_000, humidity: 91, temp_max: 31 }),
    hour("soil", "2026-12-05T11", { last_at: now - 60_000, soil: 12 }),
    hour("tank", "2026-12-05T11", { last_at: now - 60_000, level: 20, ph: 7.1 }),
  ];
  const notices = sensorNotices([gh, pots, rack], [air, soil, tank], hours, now);
  const titles = notices.map((x) => `${x.kanji} ${x.title}`);
  assert.deepEqual(titles, ["暑 The greenhouse reached 31°", "湿 Damp air in the greenhouse", "渇 The balcony soil is drying", "渇 The hallway rack tank is low", "水 The hallway rack water is not sour enough"]);
  assert.match(notices[1].detail, /^91% since 9 am\. Open the door for an hour at midday/);
  assert.ok(notices.every((x) => x.href.startsWith("/spaces/")));
  // A quiet sensor says nothing.
  assert.deepEqual(sensorNotices([gh], [air], hours, now + 3 * 3600_000), []);
});

const st = (entity_id: string, state: string, attributes: HubState["attributes"] = {}, extra: Partial<HubState> = {}): HubState => ({ entity_id, state, attributes, ...extra });

test("Home Assistant: addresses are tidied, https by default", () => {
  assert.equal(normaliseUrl("homeassistant.local:8123/"), "https://homeassistant.local:8123");
  assert.equal(normaliseUrl(" http://10.0.0.2:8123// "), "http://10.0.0.2:8123");
  assert.equal(normaliseUrl("https://ha.example.com/sub/"), "https://ha.example.com/sub");
  assert.equal(normaliseUrl("   "), null);
  assert.equal(normaliseUrl("home assistant"), null);
});

test("Home Assistant: entities are matched by what they measure, and paired by name", () => {
  const states = [
    st("sensor.greenhouse_temperature", "21.5", { device_class: "temperature", unit_of_measurement: "°C" }),
    st("sensor.greenhouse_humidity", "64", { device_class: "humidity", unit_of_measurement: "%" }),
    st("sensor.greenhouse_battery", "88", { device_class: "battery", unit_of_measurement: "%" }),
    st("sensor.kitchen_humidity", "50", { device_class: "humidity", unit_of_measurement: "%" }),
    st("sensor.tank_ec", "1200", { unit_of_measurement: "µS/cm" }),
    st("light.greenhouse", "on"),
  ];
  assert.deepEqual(candidates(states, "humidity").map((s) => s.entity_id), ["sensor.greenhouse_humidity", "sensor.kitchen_humidity"]);
  assert.deepEqual(candidates(states, "ec").map((s) => s.entity_id), ["sensor.tank_ec"]);
  assert.deepEqual(guessEntities(states, "air", "sensor.greenhouse_temperature"), { temp: "sensor.greenhouse_temperature", humidity: "sensor.greenhouse_humidity", battery: "sensor.greenhouse_battery" });
});

test("Home Assistant: values in the app's units, and when the device last spoke", () => {
  assert.equal(valueOf(st("sensor.t", "50", { unit_of_measurement: "°F" }), "temp"), 10);
  assert.equal(valueOf(st("sensor.e", "1200", { unit_of_measurement: "µS/cm" }), "ec"), 1.2);
  assert.equal(valueOf(st("sensor.h", "unavailable"), "humidity"), null);
  assert.equal(valueOf(st("sensor.h", ""), "humidity"), null);
  assert.equal(valueOf(undefined, "temp"), null);
  assert.equal(reportedAt(st("sensor.t", "1", {}, { last_reported: "2026-12-05T10:00:00Z", last_updated: "2026-12-04T10:00:00Z" })), Date.parse("2026-12-05T10:00:00Z"));
  assert.equal(reportedAt(st("sensor.t", "1", {}, { last_updated: "2026-12-04T10:00:00Z" })), Date.parse("2026-12-04T10:00:00Z"));
  assert.equal(reportedAt(st("sensor.t", "1")), null);
});
