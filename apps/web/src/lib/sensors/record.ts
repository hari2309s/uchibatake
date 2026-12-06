import type { FieldDB } from "../data/db";
import { create, update } from "../data/repo";
import type { New, Reading, Sensor, SensorHour, SensorValue } from "@uchibatake/core/types";
import { addDays, isoDate } from "@uchibatake/core/dates";

/*
 * A reading from a sensor goes into its hour (SensorHour), and an air sensor's
 * night (6 pm to 9 am) into the space's readings, like a typed min/max: so
 * "4° warmer than outside", the frost notice's refine line and MC02's
 * "measured" all work the same with or without a sensor.
 */

export type Sample = Partial<Record<SensorValue | "battery", number | null>>;

const pad = (n: number) => String(n).padStart(2, "0");
/** Local "YYYY-MM-DDTHH". */
export const hourKey = (d: Date) => `${isoDate(d)}T${pad(d.getHours())}`;
export const hourId = (sensorId: string, hour: string) => `${sensorId}|${hour}`;

const round1 = (n: number) => Math.round(n * 10) / 10;

export async function recordSample(db: FieldDB, sensor: Sensor, sample: Sample, outsideLow: number | null, at = new Date()): Promise<void> {
  const temp = typeof sample.temp === "number" ? round1(sample.temp + sensor.offset_c) : null;
  const hour = hourKey(at);
  const id = hourId(sensor.id, hour);
  const v = (k: SensorValue | "battery") => (typeof sample[k] === "number" ? round1(sample[k]!) : null);
  await db.transaction("rw", db.sensor_hours, db.readings, async () => {
    const prev = await db.sensor_hours.get(id);
    const keep = (k: keyof SensorHour, n: number | null) => n ?? ((prev?.[k] as number | null | undefined) ?? null);
    const row = {
      sensor_id: sensor.id,
      space_id: sensor.space_id,
      hour,
      last_at: at.getTime(),
      temp_min: temp === null ? (prev?.temp_min ?? null) : Math.min(temp, prev?.temp_min ?? temp),
      temp_max: temp === null ? (prev?.temp_max ?? null) : Math.max(temp, prev?.temp_max ?? temp),
      temp: keep("temp", temp),
      humidity: keep("humidity", v("humidity")),
      soil: keep("soil", v("soil")),
      lux: keep("lux", v("lux")),
      ph: keep("ph", v("ph")),
      ec: keep("ec", v("ec")),
      level: keep("level", v("level")),
      battery: keep("battery", v("battery")),
    };
    if (prev && !prev.deleted_at) await update(db.sensor_hours, id, row);
    else if (!prev) await create(db.sensor_hours, { ...row, id } as New<SensorHour>, sensor.household_id);
    if (sensor.kind === "air" && temp !== null) await rollUpNight(db, sensor, at, outsideLow);
  });
}

/** The night this hour belongs to: the morning it ends ("YYYY-MM-DD"), or null outside 6 pm–9 am. */
export function nightOf(d: Date): string | null {
  const h = d.getHours();
  if (h >= 18) return addDays(isoDate(d), 1);
  if (h < 9) return isoDate(d);
  return null;
}

/** The space's reading for the night: coldest and warmest from the sensor's hours, 6 pm to 9 am. */
async function rollUpNight(db: FieldDB, sensor: Sensor, at: Date, outsideLow: number | null) {
  const on = nightOf(at);
  if (!on) return;
  const from = `${addDays(on, -1)}T18`;
  const to = `${on}T08`;
  // Only that night's hours (indexed by hour), not every hour the sensor has ever recorded.
  const hours = (await db.sensor_hours.where("hour").between(from, to, true, true).toArray()).filter((h) => h.sensor_id === sensor.id && !h.deleted_at && h.temp_min !== null);
  if (!hours.length) return;
  const low = Math.min(...hours.map((h) => h.temp_min!));
  const high = Math.max(...hours.map((h) => h.temp_max!));
  const id = `sensor|${sensor.id}|${on}`;
  const prev = await db.readings.get(id);
  // The outside low is the forecast's for the morning it ends (as for typed readings); kept once known.
  const patch = { low: Math.round(low), high: Math.round(high), outside_low: prev?.outside_low ?? (on === isoDate(at) ? outsideLow : null) };
  if (prev && !prev.deleted_at) await update(db.readings, id, patch);
  else if (!prev) await create(db.readings, { id, space_id: sensor.space_id, on, by: null, source: "sensor", ...patch } as New<Reading>, sensor.household_id);
}
