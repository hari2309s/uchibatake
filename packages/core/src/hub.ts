import type { SensorKind, SensorValue } from "./types.ts";

/*
 * A Home Assistant hub's states in the app's terms: which entity is which value, paired by
 * name, in the app's units, and when the device last reported. Talking to the hub (its
 * address and key, kept on the phone) is in the app (apps/web/src/lib/sensors/hub.ts).
 */

export interface Hub {
  url: string;
  token: string;
}

export interface HubState {
  entity_id: string;
  state: string;
  attributes: { friendly_name?: string; device_class?: string; unit_of_measurement?: string };
  /** When the hub last heard from the device (last_reported, newer hubs) or saw the value change. */
  last_reported?: string;
  last_updated?: string;
}

/** When the device last reported, as the hub knows it (ms), or null. */
export function reportedAt(s: HubState | undefined): number | null {
  const t = Date.parse(s?.last_reported ?? s?.last_updated ?? "");
  return Number.isFinite(t) ? t : null;
}

export type HubProblem = "address" | "unreachable" | "key" | "other";

/** "homeassistant.example.com" → "https://homeassistant.example.com", without a trailing slash. */
export function normaliseUrl(raw: string): string | null {
  const t = raw.trim().replace(/\/+$/, "");
  if (!t) return null;
  const withScheme = /^https?:\/\//i.test(t) ? t : `https://${t}`;
  try {
    const u = new URL(withScheme);
    return `${u.protocol}//${u.host}${u.pathname.replace(/\/+$/, "")}`;
  } catch {
    return null;
  }
}

/** What each kind of sensor reads, in order: the first is the one it needs. */
export const VALUES_FOR: Record<SensorKind, SensorValue[]> = {
  air: ["temp", "humidity"],
  soil: ["soil"],
  light: ["lux"],
  tank: ["ph", "ec", "level"],
};

const unit = (s: HubState) => s.attributes.unit_of_measurement ?? "";
const dc = (s: HubState) => s.attributes.device_class ?? "";

/** Hub entities that could be this value. */
export function candidates(states: HubState[], value: SensorValue | "battery"): HubState[] {
  const sensors = states.filter((s) => s.entity_id.startsWith("sensor."));
  const match: Record<SensorValue | "battery", (s: HubState) => boolean> = {
    temp: (s) => dc(s) === "temperature" || /°[CF]$/.test(unit(s)),
    humidity: (s) => dc(s) === "humidity",
    soil: (s) => dc(s) === "moisture",
    lux: (s) => dc(s) === "illuminance" || unit(s) === "lx",
    ph: (s) => dc(s) === "ph" || /\bph\b/i.test(s.entity_id),
    ec: (s) => dc(s) === "conductivity" || /^[µu]?S\/cm$|^mS\/cm$/.test(unit(s)),
    level: (s) => unit(s) === "%" && !["battery", "humidity", "moisture"].includes(dc(s)),
    battery: (s) => dc(s) === "battery",
  };
  return sensors.filter(match[value]);
}

/** The entity's "device" part ("sensor.greenhouse_temperature" → "greenhouse"), to pair values from one sensor. */
const stem = (id: string) => id.replace(/^sensor\./, "").replace(/_(temperature|temp|humidity|moisture|soil.*|illuminance|lux|light.*|battery|ph|ec|conductivity|level|water_level)$/i, "");

/** The best guess for each value, near the main one (same stem). */
export function guessEntities(states: HubState[], kind: SensorKind, main: string): Partial<Record<SensorValue | "battery", string>> {
  const out: Partial<Record<SensorValue | "battery", string>> = { [VALUES_FOR[kind][0]]: main };
  for (const v of [...VALUES_FOR[kind].slice(1), "battery" as const]) {
    const near = candidates(states, v).find((s) => stem(s.entity_id) === stem(main));
    if (near) out[v] = near.entity_id;
  }
  return out;
}

export const nameOf = (s: HubState) => s.attributes.friendly_name ?? s.entity_id;

/** A state as a number in the app's units (°C, %, lux, pH, mS/cm), or null if it isn't one now. */
export function valueOf(s: HubState | undefined, value: SensorValue | "battery"): number | null {
  if (!s) return null;
  const n = Number(s.state);
  if (!Number.isFinite(n) || s.state === "" ) return null;
  const u = unit(s);
  if (value === "temp" && u === "°F") return Math.round(((n - 32) * 5 / 9) * 10) / 10;
  if (value === "ec") return /^[µu]S\/cm$/.test(u) ? n / 1000 : n;
  return n;
}
