import { getMeta, setMeta, type FieldDB } from "../data/db";
import type { Hub, HubProblem, HubState } from "@uchibatake/core/hub";

/*
 * Home Assistant (SN02 "Through your home hub"). The app talks to the family's
 * own hub from this phone, with a long-lived access token they make in their
 * Home Assistant profile. The address and token stay on this phone (meta,
 * never shared); readings go from the hub to this phone, nowhere else.
 * REST API: GET /api/ and /api/states, "Authorization: Bearer <token>".
 * The hub must allow this app's address (Settings › System › Network › CORS
 * allowed origins) and, from an https page, have an https address.
 */

/** meta: the hub last linked here (for the next sensor), and every hub this phone knows, by address. */
export const HUB_KEY = "hub";
export const HUBS_KEY = "hubs";
export const getHub = (db: FieldDB) => getMeta<Hub>(db, HUB_KEY);

export async function setHub(db: FieldDB, hub: Hub): Promise<void> {
  const hubs = (await getMeta<Record<string, Hub>>(db, HUBS_KEY)) ?? {};
  await setMeta(db, HUBS_KEY, { ...hubs, [hub.url]: hub });
  await setMeta(db, HUB_KEY, hub);
}

/**
 * The hub a sensor is read from. A sensor without its address (from before hubs were kept by
 * address, or brought back from a family file, which never carries it) uses the hub this phone
 * knows, but only if it knows just one: with more, any guess could read another hub's sensor.
 */
export async function hubFor(db: FieldDB, url: string | null | undefined): Promise<Hub | undefined> {
  const last = await getHub(db);
  const hubs = (await getMeta<Record<string, Hub>>(db, HUBS_KEY)) ?? {};
  if (!url) {
    const known = new Set([...Object.keys(hubs), ...(last ? [last.url] : [])]);
    return known.size === 1 ? last ?? Object.values(hubs)[0] : undefined;
  }
  return hubs[url] ?? (last?.url === url ? last : undefined);
}

/** Every hub this phone knows, by address. */
export async function knownHubs(db: FieldDB): Promise<Hub[]> {
  const all = new Map(Object.entries((await getMeta<Record<string, Hub>>(db, HUBS_KEY)) ?? {}));
  const last = await getHub(db);
  if (last && !all.has(last.url)) all.set(last.url, last);
  return [...all.values()];
}

/**
 * For a sensor without its hub address on a phone that knows more than one: the one hub that has
 * every entity the sensor reads. Undefined when none does, or more than one could (no guessing).
 */
export function hubWithAll(entities: Partial<Record<string, string>>, statesByHub: Map<string, readonly HubState[] | null>): string | undefined {
  const ids = Object.values(entities).filter((e): e is string => !!e);
  if (!ids.length) return undefined;
  const fits = [...statesByHub].filter(([, states]) => {
    if (!states) return false;
    const have = new Set(states.map((s) => s.entity_id));
    return ids.every((id) => have.has(id));
  });
  return fits.length === 1 ? fits[0][0] : undefined;
}

export class HubError extends Error {
  constructor(readonly problem: HubProblem) {
    super(problem);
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
