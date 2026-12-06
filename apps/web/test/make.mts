/** Small factories for rows and forecasts, so each test says only what matters to it. */
import type { Planting, Reading, Sensor, SensorHour, Space } from "@uchibatake/core/types";
import type { Day, Forecast } from "@uchibatake/core/forecast";

const row = (id: string) => ({ id, household_id: "h", created_at: 0, updated_at: 0, deleted_at: null, dirty: 0 as const });

export function space(id: string, over: Partial<Space> = {}): Space {
  return { ...row(id), name: id, type: "balcony", facing: null, sun_checks: null, sun: null, size: null, size_note: null, containers: [], ground: null, plan: [], rack: null, greenhouse: null, shelter: null, night_low: null, sort: 0, ...over };
}

export function planting(id: string, over: Partial<Planting> = {}): Planting {
  return { ...row(id), crop_id: "kale", own_name: null, nickname: null, space_id: "s", start_method: "plant", started_on: "2026-01-01", status: "growing", ended_on: null, lost_cause: null, quantity_note: null, ...over };
}

export function reading(id: string, over: Partial<Reading> = {}): Reading {
  return { ...row(id), space_id: "s", on: "2026-11-20", low: null, high: null, outside_low: null, by: null, source: "typed", ...over };
}

export function sensor(id: string, over: Partial<Sensor> = {}): Sensor {
  return { ...row(id), space_id: "s", kind: "air", via: "hub", spot: null, entities: {}, hub: null, reader: "phone", offset_c: 0, removed_on: null, ...over };
}

export function hour(sensorId: string, h: string, over: Partial<SensorHour> = {}): SensorHour {
  return { ...row(`${sensorId}|${h}`), sensor_id: sensorId, space_id: "s", hour: h, last_at: 0, temp_min: null, temp_max: null, temp: null, humidity: null, soil: null, lux: null, ph: null, ec: null, level: null, battery: null, ...over };
}

export function day(date: string, over: Partial<Day> = {}): Day {
  return { date, code: 0, words: "Clear", hi: 10, lo: 5, rainChance: 0, rainMm: 0, sunrise: "08:00", sunset: "17:00", sunshine: 3600, daylight: 8 * 3600, ...over };
}

export function forecast(days: Day[]): Forecast {
  return { at: 0, lat: 52.37, lon: 4.89, now: { tempC: 5, words: "Clear", windKmh: 5 }, days };
}
