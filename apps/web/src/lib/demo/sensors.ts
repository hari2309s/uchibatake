import type { FieldDB } from "../data/db";
import type { Reading, Sensor, SensorHour } from "@uchibatake/core/types";
import { addDays, isoDate } from "@uchibatake/core/dates";
import { hourId, hourKey, recordSample, type Sample } from "../sensors/record";
import { DEMO_HOUSEHOLD, S } from "./seed";

/*
 * The demo's pretend sensors (SN07, MC07b, MC08b): Sam & Rosie's greenhouse
 * (air, soil with a low battery, light gone quiet since 6 am), the hallway
 * rack's tank through the home hub, and a balcony trough sensor removed
 * a few weeks ago. Their readings follow a gentle late-November day; while the
 * demo is open a new one comes every five minutes, so nothing goes stale.
 */

export const DEMO_READER = "demo";
export const DS = { air: "demo-sensor-air", soil: "demo-sensor-soil", light: "demo-sensor-light", tank: "demo-sensor-tank", trough: "demo-sensor-trough" } as const;

/** The greenhouse: coldest about 3° at 5 am, warmest about 19° at 1 pm. */
function ghTemp(d: Date): number {
  const h = d.getHours() + d.getMinutes() / 60;
  const x = (h - 5 + 24) % 24;
  return x <= 8 ? 3 + (16 * (1 - Math.cos((Math.PI * x) / 8))) / 2 : 19 - (16 * (1 - Math.cos((Math.PI * (x - 8)) / 16))) / 2;
}

export function demoSample(id: string, d: Date): Sample | null {
  const t = ghTemp(d);
  if (id === DS.air) return { temp: t, humidity: Math.round(88 - ((t - 3) / 16) * 26), battery: 100 };
  if (id === DS.soil) return { soil: 46, battery: 12 };
  if (id === DS.tank) return { ph: 5.4, ec: 1.2, level: 62 };
  if (id === DS.light) {
    const h = d.getHours();
    return { lux: h >= 8 && h < 16 ? 2600 - Math.abs(12 - h) * 450 : 40, battery: 70 };
  }
  return null;
}

/** The light sensor's last reading: 6 am today, or yesterday's if it isn't two hours past that yet. */
const lightQuietFrom = (now: Date) => {
  const six = new Date(now);
  six.setHours(6, 0, 0, 0);
  if (now.getTime() - six.getTime() < 2 * 3_600_000) six.setDate(six.getDate() - 1);
  return six;
};

export function demoSensors(base: Pick<Sensor, "household_id" | "created_at" | "updated_at" | "deleted_at" | "dirty">, today: string): Sensor[] {
  const s = (id: string, p: Omit<Sensor, keyof typeof base | "id" | "reader" | "offset_c" | "removed_on" | "entities"> & Partial<Sensor>): Sensor => ({ ...base, id, reader: DEMO_READER, offset_c: 0, removed_on: null, entities: {}, ...p });
  return [
    s(DS.air, { space_id: S.greenhouse, kind: "air", via: "bluetooth", spot: "by the lettuces" }),
    s(DS.soil, { space_id: S.greenhouse, kind: "soil", via: "hub", spot: "in the grow-bags" }),
    s(DS.light, { space_id: S.greenhouse, kind: "light", via: "hub", spot: "on the shelf" }),
    s(DS.tank, { space_id: S.rack, kind: "tank", via: "hub", spot: null }),
    s(DS.trough, { space_id: S.balcony, kind: "soil", via: "bluetooth", spot: "the herb trough", removed_on: addDays(today, -26) }),
  ];
}

/** 25 hours of readings for each live demo sensor, and the greenhouse's last seven nights. */
export function demoHours(sensors: Sensor[], now: Date): { hours: SensorHour[]; readings: Reading[] } {
  const hours: SensorHour[] = [];
  for (const s of sensors) {
    if (s.removed_on) continue;
    const until = s.id === DS.light ? lightQuietFrom(now) : now;
    for (let k = 24; k >= 0; k--) {
      const at = new Date(until.getTime() - k * 3_600_000);
      const x = demoSample(s.id, at)!;
      const t = typeof x.temp === "number" ? Math.round(x.temp * 10) / 10 : null;
      const hour = hourKey(at);
      // The hour's coldest and warmest, from either end of it.
      const a = new Date(at);
      a.setMinutes(0);
      const b = new Date(at);
      b.setMinutes(59);
      const ends = t === null ? null : [ghTemp(a), ghTemp(b), t];
      hours.push({
        household_id: s.household_id, created_at: at.getTime(), updated_at: at.getTime(), deleted_at: null, dirty: 0,
        id: hourId(s.id, hour), sensor_id: s.id, space_id: s.space_id, hour, last_at: at.getTime(),
        temp_min: ends ? Math.round(Math.min(...ends) * 10) / 10 : null, temp_max: ends ? Math.round(Math.max(...ends) * 10) / 10 : null,
        temp: t, humidity: x.humidity ?? null, soil: x.soil ?? null, lux: x.lux ?? null, ph: x.ph ?? null, ec: x.ec ?? null, level: x.level ?? null, battery: x.battery ?? null,
      });
    }
  }
  const today = isoDate(now);
  const nights: [number, number, number][] = [ [1, 3, -1], [2, 4, 0], [3, 2, -2], [4, 4, 1], [5, 3, -1], [6, 5, 2], [7, 3, 0] ];
  const readings: Reading[] = nights.map(([ago, low, outside]) => ({
    household_id: DEMO_HOUSEHOLD, created_at: now.getTime(), updated_at: now.getTime(), deleted_at: null, dirty: 0,
    id: `sensor|${DS.air}|${addDays(today, 1 - ago)}`, space_id: S.greenhouse, on: addDays(today, 1 - ago), low, high: low + 14, outside_low: outside, by: null, source: "sensor",
  }));
  return { hours, readings };
}

/** A new pretend reading for each live demo sensor (the quiet light stays quiet). */
export async function demoTick(db: FieldDB, now = new Date()): Promise<void> {
  const sensors = (await db.sensors.toArray()).filter((s) => s.reader === DEMO_READER && !s.removed_on && !s.deleted_at && s.id !== DS.light);
  for (const s of sensors) {
    const x = demoSample(s.id, now);
    if (x) await recordSample(db, s, x, -1, now);
  }
}
