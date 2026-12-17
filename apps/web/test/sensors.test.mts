import "fake-indexeddb/auto";
import { assert, test } from "./t.mts";
import { FieldDB } from "../src/lib/data/db.ts";
import { hourKey, nightOf, recordSample } from "../src/lib/sensors/record.ts";
import { sensor } from "./make.mts";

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


test("hubFor: a sensor without its hub address is read from the hub this phone knows, only if it knows one", async () => {
  const { hubFor, setHub } = await import("../src/lib/sensors/hub.ts");
  const db = fresh();
  assert.equal(await hubFor(db, null), undefined, "no hub here: nothing to read from");
  await setHub(db, { url: "https://home-a.example", token: "a" });
  assert.equal((await hubFor(db, null))?.url, "https://home-a.example", "one hub: that one");
  await setHub(db, { url: "https://home-b.example", token: "b" });
  assert.equal(await hubFor(db, undefined), undefined, "two hubs: no guessing");
  assert.equal((await hubFor(db, "https://home-a.example"))?.token, "a", "by address: that hub");
});

test("hubWithAll: a sensor without its hub's address finds the one hub with all its entities, or none", async () => {
  const { hubWithAll } = await import("../src/lib/sensors/hub.ts");
  const st = (...ids: string[]) => ids.map((entity_id) => ({ entity_id, state: "1", attributes: {} }));
  const hubs = new Map([
    ["https://a.example", st("sensor.balcony_temp", "sensor.balcony_humidity")],
    ["https://b.example", st("sensor.balcony_temp", "sensor.tank_level")],
    ["https://c.example", null],
  ]);
  assert.equal(hubWithAll({ temp: "sensor.balcony_temp", humidity: "sensor.balcony_humidity" }, hubs), "https://a.example", "only one hub has both");
  assert.equal(hubWithAll({ temp: "sensor.balcony_temp" }, hubs), undefined, "two hubs could: no guessing");
  assert.equal(hubWithAll({ temp: "sensor.unknown" }, hubs), undefined, "none has it");
  assert.equal(hubWithAll({}, hubs), undefined, "nothing to match by");
});
