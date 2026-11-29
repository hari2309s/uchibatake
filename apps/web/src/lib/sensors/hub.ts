import { getMeta, setMeta, type FieldDB } from "../data/db";
import type { SensorKind, SensorValue } from "../data/types";

/*
 * Home Assistant (SN02 "Through your home hub"). The app talks to the family's
 * own hub from this phone, with a long-lived access token they make in their
 * Home Assistant profile. The address and token stay on this phone (meta,
 * never shared); readings go from the hub to this phone, nowhere else.
 * REST API: GET /api/ and /api/states, "Authorization: Bearer <token>".
 * The hub must allow this app's address (Settings › System › Network › CORS
 * allowed origins) and, from an https page, have an https address.
 */

export interface Hub {
  url: string;
  token: string;
}

/** meta: the hub last linked here (for the next sensor), and every hub this phone knows, by address. */
export const HUB_KEY = "hub";
export const HUBS_KEY = "hubs";

export const getHub = (db: FieldDB) => getMeta<Hub>(db, HUB_KEY);

export async function setHub(db: FieldDB, hub: Hub): Promise<void> {
  const hubs = (await getMeta<Record<string, Hub>>(db, HUBS_KEY)) ?? {};
  await setMeta(db, HUBS_KEY, { ...hubs, [hub.url]: hub });
  await setMeta(db, HUB_KEY, hub);
}

/** The hub a sensor is read from (sensors from before hubs were kept by address use the last one). */
export async function hubFor(db: FieldDB, url: string | null | undefined): Promise<Hub | undefined> {
  const last = await getHub(db);
  if (!url) return last;
  return (await getMeta<Record<string, Hub>>(db, HUBS_KEY))?.[url] ?? (last?.url === url ? last : undefined);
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

export class HubError extends Error {
  constructor(readonly problem: HubProblem) {
    super(problem);
  }
}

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

/** An http hub can't be reached from an https page (the browser blocks it). */
export const blockedByHttps = (url: string) => typeof location !== "undefined" && location.protocol === "https:" && url.startsWith("http:");

async function call<T>(hub: Hub, path: string, signal?: AbortSignal): Promise<T> {
  if (blockedByHttps(hub.url)) throw new HubError("address");
  let res: Response;
  try {
    res = await fetch(`${hub.url}${path}`, { headers: { Authorization: `Bearer ${hub.token}` }, signal, cache: "no-store" });
  } catch (e) {
    if ((e as Error).name === "AbortError") throw e;
    // The browser says nothing more for an unknown address, a hub that's off, or one that doesn't allow this app.
    throw new HubError("unreachable");
  }
  if (res.status === 401 || res.status === 403) throw new HubError("key");
  if (!res.ok) throw new HubError("other");
  return (await res.json()) as T;
}

/** Checks the address and key ("API running."). */
export async function checkHub(hub: Hub, signal?: AbortSignal): Promise<void> {
  await call<{ message: string }>(hub, "/api/", signal);
}

export const hubStates = (hub: Hub, signal?: AbortSignal) => call<HubState[]>(hub, "/api/states", signal);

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
