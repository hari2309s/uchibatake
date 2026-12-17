"use client";

import { findKey, readActivation, readLicence, seatHash, unverifiedActivation, type Licence } from "@uchibatake/licence";
import type { Plan } from "@uchibatake/plans";
import { useEffect, useState } from "react";
import { deviceId } from "./sensors/device";
import { download } from "./download";
import { LICENCE_STORE, offlineModeChanged } from "./offline-mode";
import { stopAnalytics } from "./analytics";
import { formatDay } from "@uchibatake/core/dates";

export { offlineMode, useOfflineMode } from "./offline-mode";

/*
 * The Offline licence on this phone (packages/licence for the format).
 *
 * - Kept in this browser only: the key and this phone's activation. Each is checked
 *   against its public key, both shipped with the app (the licence pair signs keys, the
 *   activation pair signs activations: docs/adr/0004), every time the app starts: no server.
 * - Activating needs a connection once: the key and this phone's seat (a hash of its
 *   random id and the licence id) go to /api/licence/activate.
 * - Now and then, when the phone is online anyway, it asks /api/licence/status whether
 *   the licence was refunded (the licence id only). At most once a week; never needed
 *   to keep working.
 * - If the activation pair is ever replaced, this phone's activation stops checking out;
 *   the next time it's online it asks for a new one by itself (the same seat, so no
 *   phone is counted twice).
 * - Offline mode: a phone with an activation talks to no service of ours but the refund
 *   check: no analytics, no account or sharing, no push. The weather still comes when
 *   there's a connection.
 */

export const LICENCE_PUBLIC_KEY = process.env.NEXT_PUBLIC_LICENCE_PUBLIC_KEY ?? "";
export const ACTIVATION_PUBLIC_KEY = process.env.NEXT_PUBLIC_LICENCE_ACTIVATION_PUBLIC_KEY ?? "";
/** True when this build can check licences: both public keys, and two different pairs (the server refuses one pair for both). */
export const LICENCE_ON = !!LICENCE_PUBLIC_KEY && !!ACTIVATION_PUBLIC_KEY && LICENCE_PUBLIC_KEY !== ACTIVATION_PUBLIC_KEY;

const KEY = LICENCE_STORE;
const CHECK_EVERY_MS = 7 * 24 * 3_600_000;
const RENEW_EVERY_MS = 24 * 3_600_000;

interface Stored {
  key: string;
  activation: string;
  /** When the refund check last answered (ms). */
  checkedAt?: number;
  refunded?: boolean;
  /** When this phone last asked for a new activation by itself (ms). */
  renewTriedAt?: number;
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
    if (!(await readActivation(s.activation, ACTIVATION_PUBLIC_KEY, { licence: licence.id, seat }))) return { kind: "invalid" };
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
  const r = await askForActivation(key, licence);
  if (!r.ok) return r;
  write({ key, activation: r.activation, checkedAt: Date.now() });
  stopAnalytics();
  return { ok: true, licence };
}

/** The server's activation for this phone's seat, checked with the activation public key before it's believed. */
async function askForActivation(key: string, licence: Licence): Promise<{ ok: true; activation: string } | Extract<ActivateResult, { ok: false }>> {
  const seat = await seatHash(deviceId(), licence.id);
  let res: Response;
  try {
    res = await fetch("/api/licence/activate", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ key, seat }) });
  } catch {
    return { ok: false, problem: "offline" };
  }
  const body = (await res.json().catch(() => null)) as { activation?: string; problem?: string } | null;
  if (res.ok && body?.activation && (await readActivation(body.activation, ACTIVATION_PUBLIC_KEY, { licence: licence.id, seat }))) return { ok: true, activation: body.activation };
  const p = body?.problem;
  if (p === "full") return { ok: false, problem: "full", seats: licence.seats };
  if (p === "refunded" || p === "unknown" || p === "not-set-up" || p === "key") return { ok: false, problem: p };
  return { ok: false, problem: "later" };
}

/**
 * After the activation pair is replaced (docs/adr/0004): this phone's own activation (this
 * licence, this phone's seat) no longer checks out, so it asks for a new one. Quiet, online
 * only, at most once a day after a real answer (a dropped connection tries again when the
 * phone is next online). Only for this phone's own seat, which the server already counts:
 * an activation copied from another phone never takes a seat by itself (pasting the key does).
 * One at a time (the app asks on opening and on coming online).
 */
let renewing: Promise<void> | null = null;
export function renewActivation(now = Date.now()): Promise<void> {
  renewing ??= renewOnce(now).finally(() => (renewing = null));
  return renewing;
}

async function renewOnce(now: number): Promise<void> {
  const s = read();
  if (!s || s.refunded || !LICENCE_ON) return;
  if (s.renewTriedAt && now - s.renewTriedAt >= 0 && now - s.renewTriedAt < RENEW_EVERY_MS) return;
  if (typeof navigator !== "undefined" && !navigator.onLine) return;
  if ((await licenceState()).kind !== "invalid") return;
  const licence = await readLicence(s.key, LICENCE_PUBLIC_KEY);
  if (!licence) return; // not one of our keys: only pasting a right one helps
  const kept = unverifiedActivation(s.activation);
  if (!kept || kept.lic !== licence.id || kept.seat !== (await seatHash(deviceId(), licence.id))) return;
  // Marked before asking, so other tabs wait too.
  write({ ...s, renewTriedAt: now });
  const r = await askForActivation(s.key, licence);
  if (r.ok) write({ key: s.key, activation: r.activation, checkedAt: now });
  else if (r.problem === "refunded") write({ ...s, renewTriedAt: now, checkedAt: now, refunded: true });
  // No connection after all: not a real answer, so the next time online tries again.
  else if (r.problem === "offline") write(s);
}

/** "5 December 2026": how a licence's dates are written, on the screen and in the saved key. */
export const licenceDay = (iso: string) => formatDay(iso, { day: "numeric", month: "long", year: "numeric" });

/**
 * The saved licence key, as a plain text file anyone can open: the key, the link that
 * switches it on, what it's for. Only the key and what it says: nothing about this phone.
 */
export function licenceKeyText(key: string, licence: Licence, origin: string): string {
  const phones = `${licence.seats} ${licence.seats === 1 ? "phone" : "phones"}`;
  return [
    "Uchibatake · Offline licence",
    "",
    "Your licence key:",
    key,
    "",
    "To switch it on, open this link on the phone:",
    `${origin}/licence#${key}`,
    "Or open Uchibatake, go to Settings › Plan, and paste the key.",
    "",
    `For up to ${phones} in your household. Bought ${licenceDay(licence.issued)}. Updates included.`,
    "",
    `Keep it somewhere safe and private, like a password manager: anyone with the key could use one of its ${phones}.`,
    "",
  ].join("\n");
}

/** Saves this phone's licence key as a text file (only a licence that checks out). False if there's none. */
export async function saveLicenceKey(): Promise<boolean> {
  const s = read();
  const state = await licenceState();
  if (!s || state.kind !== "active") return false;
  const key = findKey(s.key) ?? s.key;
  download(new Blob([licenceKeyText(key, state.licence, location.origin)], { type: "text/plain;charset=utf-8" }), "Uchibatake licence.txt");
  return true;
}

/** Forgets the licence on this phone, without asking the server (its seat stays counted). */
export function forgetLicence(): void {
  write(null);
}

/**
 * "Take it off this phone": with a connection, frees this phone's seat for another phone
 * (/api/licence/release), then forgets the licence here either way. "freed", or "kept" when
 * the seat still counts (no connection, or the server couldn't say): switching it on here
 * again is fine then, and the seller can free it (pnpm licence:seats).
 */
export async function takeOffLicence(): Promise<"freed" | "kept"> {
  const s = read();
  let freed = false;
  const licence = s && LICENCE_ON ? await readLicence(s.key, LICENCE_PUBLIC_KEY) : null;
  if (s && licence && (typeof navigator === "undefined" || navigator.onLine)) {
    try {
      const seat = await seatHash(deviceId(), licence.id);
      const res = await fetch("/api/licence/release", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ key: s.key, seat }) });
      // Freed now, or already free: either way this phone holds no seat.
      freed = res.ok && typeof ((await res.json().catch(() => null)) as { freed?: unknown } | null)?.freed === "boolean";
    } catch {
      // No connection after all: the seat stays counted.
    }
  }
  write(null);
  return freed ? "freed" : "kept";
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
