import { readCode, writeCode, type Code } from "@uchibatake/core/pair-codes";
import { getMeta, setMeta, type FieldDB } from "../data/db";
import { householdId } from "../data/repo";
import { isEmptyField } from "../field-import";
import { newHouseholdKey } from "./keys";

/*
 * Pairing family phones (ADR-0003). A field's pairing, kept with it on each paired phone:
 * its id and the household key. "Pair a family phone" makes it (the first time) and shows the
 * pairing code (with the key); later catch-ups show a sync code (without it). A new phone
 * scans the pairing code: it keeps the key at once, and its field becomes the family's once
 * that arrives. "Make a new pairing code" replaces the key (after a phone is lost): phones
 * with the old key can't open new files or sync until they scan a pairing code again.
 * The licence doesn't travel: each phone activates its own.
 */

export const PAIRING_KEY = "pairing";
const PHONE_NAME = "uchibatake-phone-name";

export interface Pairing {
  field: string;
  key: string;
}

export const getPairing = (db: FieldDB) => getMeta<Pairing>(db, PAIRING_KEY);

/** This field's pairing, made now if it has none. */
export async function ensurePairing(db: FieldDB): Promise<Pairing> {
  const field = await householdId(db);
  const p = await getPairing(db);
  if (p && p.field === field) return p;
  const next = { field, key: newHouseholdKey() };
  await setMeta(db, PAIRING_KEY, next);
  return next;
}

/** A new household key (the old one stops working for files and syncs). */
export async function renewPairing(db: FieldDB): Promise<Pairing> {
  const next = { field: await householdId(db), key: newHouseholdKey() };
  await setMeta(db, PAIRING_KEY, next);
  return next;
}

/** What this phone is called on the others' screens ("Rosie's phone"); kept on this phone only. */
export function phoneName(): string {
  try {
    const saved = localStorage.getItem(PHONE_NAME);
    if (saved) return saved;
  } catch {
    // Storage blocked: a plain name.
  }
  const ua = typeof navigator === "undefined" ? "" : navigator.userAgent;
  return /iPhone/.test(ua) ? "An iPhone" : /iPad/.test(ua) ? "An iPad" : /Android/.test(ua) ? "An Android phone" : "A family phone";
}

export function setPhoneName(name: string) {
  try {
    if (name.trim()) localStorage.setItem(PHONE_NAME, name.trim().slice(0, 40));
    else localStorage.removeItem(PHONE_NAME);
  } catch {
    // Not kept.
  }
}

/** The pairing code (first time): the field, its key, this phone's name, and a connection note. */
export const pairCode = (p: Pairing, note: string) => writeCode({ kind: "pair", field: p.field, key: p.key, name: phoneName(), note });
export const syncCode = (p: Pairing, note: string) => writeCode({ kind: "sync", field: p.field, name: phoneName(), note });
export const replyCode = (note: string) => writeCode({ kind: "reply", name: phoneName(), note });
export { readCode, type Code };

export type JoinProblem = "has-field" | "sharing-on";

/**
 * Whether this phone can take a family's pairing code. Nothing changes here: the same field
 * (a key refresh), or an empty phone joining (its field becomes the family's only once the
 * family's has arrived, by live sync or a field file).
 */
export async function checkJoin(db: FieldDB, field: string): Promise<{ ok: true; join: boolean } | { ok: false; problem: JoinProblem }> {
  if ((await householdId(db)) === field) return { ok: true, join: false };
  if (await getMeta(db, "sharing")) return { ok: false, problem: "sharing-on" };
  if (!(await isEmptyField(db))) return { ok: false, problem: "has-field" };
  return { ok: true, join: true };
}

/**
 * A scanned pairing code waits here until the family's field has arrived (live, or by a field
 * file): only then is it this phone's pairing. Showing a code or catching up never uses it, so
 * a failed first try changes nothing.
 */
export const PENDING_KEY = "pairing-pending";
/** When this phone last caught up with a family phone (live or by file): until then it isn't "paired" with one. */
export const LAST_FAMILY_SYNC = "family-last-sync";
export const getPending = (db: FieldDB) => getMeta<Pairing>(db, PENDING_KEY);
export async function rememberPending(db: FieldDB, p: Pairing): Promise<void> {
  await setMeta(db, PENDING_KEY, { field: p.field, key: p.key });
}

/** The family's field is here: its pairing is this phone's now. */
export async function confirmPairing(db: FieldDB, p: Pairing): Promise<void> {
  await db.transaction("rw", db.meta, async () => {
    await db.meta.put({ key: PAIRING_KEY, value: { field: p.field, key: p.key } });
    await db.meta.delete(PENDING_KEY);
    await db.meta.put({ key: LAST_FAMILY_SYNC, value: Date.now() });
  });
}

/** This field's own pairing, if it has one (a pairing kept for a field this phone no longer holds doesn't count). */
export async function currentPairing(db: FieldDB): Promise<Pairing | undefined> {
  const p = await getPairing(db);
  return p && p.field === (await householdId(db)) ? p : undefined;
}
