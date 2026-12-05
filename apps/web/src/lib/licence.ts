"use client";

import { findKey, readActivation, readLicence, seatHash, type Licence } from "@uchibatake/licence";
import type { Plan } from "@uchibatake/plans";
import { useEffect, useState } from "react";
import { deviceId } from "./sensors/device";
import { LICENCE_STORE, offlineModeChanged } from "./offline-mode";
import { stopAnalytics } from "./analytics";

export { offlineMode, useOfflineMode } from "./offline-mode";

/*
 * The Offline licence on this phone (packages/licence for the format).
 *
 * - Kept in this browser only: the key and this phone's activation. Both are checked
 *   against the public key the app ships with, every time the app starts: no server.
 * - Activating needs a connection once: the key and this phone's seat (a hash of its
 *   random id and the licence id) go to /api/licence/activate.
 * - Now and then, when the phone is online anyway, it asks /api/licence/status whether
 *   the licence was refunded (the licence id only). At most once a week; never needed
 *   to keep working.
 * - Offline mode: a phone with an activation talks to no service of ours but the refund
 *   check: no analytics, no account or sharing, no push. The weather still comes when
 *   there's a connection.
 */

export const LICENCE_PUBLIC_KEY = process.env.NEXT_PUBLIC_LICENCE_PUBLIC_KEY ?? "";
/** True when this build can check licences. */
export const LICENCE_ON = !!LICENCE_PUBLIC_KEY;

const KEY = LICENCE_STORE;
const CHECK_EVERY_MS = 7 * 24 * 3_600_000;

interface Stored {
  key: string;
  activation: string;
  /** When the refund check last answered (ms). */
  checkedAt?: number;
  refunded?: boolean;
}

function read(): Stored | null {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? "null") as Stored | null;
    return v && typeof v.key === "string" && typeof v.activation === "string" ? v : null;
  } catch {
    return null;
  }
}

const listeners = new Set<() => void>();
function write(v: Stored | null) {
  try {
    if (v) localStorage.setItem(KEY, JSON.stringify(v));
    else localStorage.removeItem(KEY);
  } catch {
    // Storage blocked: the licence holds for this visit only.
  }
  verified = null;
  listeners.forEach((l) => l());
  offlineModeChanged();
}

function subscribe(l: () => void): () => void {
  listeners.add(l);
  const onStorage = (e: StorageEvent) => e.key === KEY && ((verified = null), l());
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(l);
    window.removeEventListener("storage", onStorage);
  };
}

export type LicenceState =
  | { kind: "none" }
  | { kind: "active"; licence: Licence }
  | { kind: "refunded"; licence: Licence }
  /** Kept, but it doesn't check out here (another phone's activation copied, a new public key). */
  | { kind: "invalid" };

let verified: Promise<LicenceState> | null = null;

/** This phone's licence, checked against the app's public key. */
export function licenceState(): Promise<LicenceState> {
  verified ??= (async (): Promise<LicenceState> => {
    const s = typeof window === "undefined" ? null : read();
    if (!s || !LICENCE_ON) return { kind: "none" };
    const licence = await readLicence(s.key, LICENCE_PUBLIC_KEY);
    if (!licence) return { kind: "invalid" };
    const seat = await seatHash(deviceId(), licence.id);
    if (!(await readActivation(s.activation, LICENCE_PUBLIC_KEY, { licence: licence.id, seat }))) return { kind: "invalid" };
    return s.refunded ? { kind: "refunded", licence } : { kind: "active", licence };
  })();
  return verified;
}

/** For screens: undefined while checking. */
export function useLicence(): LicenceState | undefined {
  const [state, setState] = useState<LicenceState | undefined>(undefined);
  useEffect(() => {
    let live = true;
    const load = () => void licenceState().then((s) => live && setState(s));
    load();
    const off = subscribe(load);
    return () => {
      live = false;
      off();
    };
  }, []);
  return state;
}

/** The plan this phone is on. Payments aren't open yet: without a licence, everything built is open (preview). */
export function usePlan(): Plan | undefined {
  const licence = useLicence();
  if (!licence) return undefined;
  return licence.kind === "active" ? "offline" : "preview";
}

export type ActivateResult = { ok: true; licence: Licence } | { ok: false; problem: "key" | "full" | "refunded" | "unknown" | "offline" | "later" | "not-set-up"; seats?: number };

/** Switches the licence on for this phone (online, once). */
export async function activate(input: string): Promise<ActivateResult> {
  if (!LICENCE_ON) return { ok: false, problem: "not-set-up" };
  const key = findKey(input);
  const licence = key ? await readLicence(key, LICENCE_PUBLIC_KEY) : null;
  if (!key || !licence) return { ok: false, problem: "key" };
  const seat = await seatHash(deviceId(), licence.id);
  let res: Response;
  try {
    res = await fetch("/api/licence/activate", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ key, seat }) });
  } catch {
    return { ok: false, problem: "offline" };
  }
  const body = (await res.json().catch(() => null)) as { activation?: string; problem?: string } | null;
  if (res.ok && body?.activation && (await readActivation(body.activation, LICENCE_PUBLIC_KEY, { licence: licence.id, seat }))) {
    write({ key, activation: body.activation, checkedAt: Date.now() });
    stopAnalytics();
    return { ok: true, licence };
  }
  const p = body?.problem;
  if (p === "full") return { ok: false, problem: "full", seats: licence.seats };
  if (p === "refunded" || p === "unknown" || p === "not-set-up" || p === "key") return { ok: false, problem: p };
  return { ok: false, problem: "later" };
}

/** Takes the licence off this phone (its seat stays counted: phones can't free one offline). */
export function forgetLicence(): void {
  write(null);
}

/** The refund check, when due and online. Quiet: a failed check changes nothing. */
export async function refundCheck(now = Date.now()): Promise<void> {
  const s = read();
  if (!s || s.refunded || (s.checkedAt && now - s.checkedAt < CHECK_EVERY_MS)) return;
  if (typeof navigator !== "undefined" && !navigator.onLine) return;
  const state = await licenceState();
  if (state.kind !== "active") return;
  try {
    const res = await fetch(`/api/licence/status?id=${encodeURIComponent(state.licence.id)}`, { cache: "no-store" });
    if (!res.ok) return;
    const { refunded } = (await res.json()) as { refunded?: boolean };
    write({ ...s, checkedAt: now, refunded: refunded === true });
  } catch {
    // Offline after all: next time.
  }
}
