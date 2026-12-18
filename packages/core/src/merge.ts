import type { Row } from "./types.ts";
import { tooOld } from "./compact.ts";

/*
 * Merging a family's field (ADR-0003): one rule, wherever rows come from: a field file from
 * another phone, live sync at home, or "Import my field". Per row, the newest version wins;
 * a deletion is a row too (deleted_at set), so it spreads like an edit. On a tie, a stable
 * comparison of the content decides, so two phones merging each other's rows end up the same,
 * whichever merges first. Merging twice changes nothing.
 */

/** The tables a family shares (server sync uses the same list). Photos' bytes never travel in rows. */
export const SHARED_TABLES = ["households", "members", "spaces", "plantings", "tasks", "harvests", "journal_entries", "seeds", "reminders", "notices", "readings", "sensors", "sensor_hours", "fish", "water_checks", "list_items"] as const;
export type SharedTable = (typeof SHARED_TABLES)[number];

/**
 * Tables whose rows the server only ever holds sealed: locked on the phone with the household key
 * (the family's own key, which never reaches the server), so what a family buys stays theirs.
 * Phone to phone at home and in field files they travel as they are (those are already the family's).
 */
export const SEALED_TABLES: readonly SharedTable[] = ["list_items"];
export const isSealed = (t: SharedTable) => SEALED_TABLES.includes(t);

export const isSharedTable = (t: string): t is SharedTable => (SHARED_TABLES as readonly string[]).includes(t);

/**
 * Fields that belong to this phone, never to the family: kept as they are here, left out of
 * what's compared and sent. `dirty` (waiting to be pushed to the server), the street address,
 * `open_due` (the database's own index field), and a sensor's home hub address (only the phone
 * that reads the sensor needs it; for a Home Assistant Cloud hub it's the home's own web address).
 */
const LOCAL_ONLY: Partial<Record<SharedTable, readonly string[]>> = { households: ["address"], tasks: ["open_due"], sensors: ["hub"] };
const ALWAYS_LOCAL = ["dirty"];

export const localOnlyFields = (t: SharedTable): readonly string[] => [...ALWAYS_LOCAL, ...(LOCAL_ONLY[t] ?? [])];

/**
 * Is this (from a file, another phone or the server) shaped like a field row? An id, the field it
 * belongs to, and its times. Anything else is left out rather than written into the database.
 */
export function isRow(v: unknown): v is Row {
  if (!v || typeof v !== "object" || Array.isArray(v)) return false;
  const r = v as Record<string, unknown>;
  return (
    typeof r.id === "string" && r.id.length > 0 && r.id.length <= 200 &&
    typeof r.household_id === "string" &&
    typeof r.updated_at === "number" && Number.isFinite(r.updated_at) &&
    (r.deleted_at === undefined || r.deleted_at === null || (typeof r.deleted_at === "number" && Number.isFinite(r.deleted_at)))
  );
}

/** A row as the family sees it: without this phone's own fields. */
export function shared<T extends Row>(t: SharedTable, row: T): Record<string, unknown> {
  const out: Record<string, unknown> = Object.fromEntries(Object.entries(row));
  for (const k of localOnlyFields(t)) delete out[k];
  return out;
}

/**
 * An incoming row, with this phone's own fields as they are here: taken from `local`, or left out
 * if this phone has none (never the incoming values). Changes and returns `next`.
 */
export function keepOwnFields(t: SharedTable, next: Record<string, unknown>, local: object | undefined): Record<string, unknown> {
  for (const k of localOnlyFields(t)) {
    if (local && k in local) next[k] = (local as Record<string, unknown>)[k];
    else delete next[k];
  }
  return next;
}

/** JSON with keys in a fixed order, so the same row reads the same on every phone. */
export function canonical(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(canonical).join(",")}]`;
  if (v && typeof v === "object")
    return `{${Object.keys(v as object)
      .sort()
      .filter((k) => (v as Record<string, unknown>)[k] !== undefined)
      .map((k) => `${JSON.stringify(k)}:${canonical((v as Record<string, unknown>)[k])}`)
      .join(",")}}`;
  return JSON.stringify(v ?? null);
}

export type Decision = "take" | "keep" | "same";

/** Whether to take the incoming version of a row, keep this phone's, or neither (they're the same). */
export function decide<T extends Row>(t: SharedTable, local: T | undefined, incoming: T): Decision {
  if (!local) return "take";
  if (incoming.updated_at !== local.updated_at) return incoming.updated_at > local.updated_at ? "take" : "keep";
  const a = canonical(shared(t, incoming));
  const b = canonical(shared(t, local));
  if (a === b) return "same";
  // Same time, different content (two phones, one millisecond): the same pick everywhere.
  return a > b ? "take" : "keep";
}

export interface MergeResult<T extends Row> {
  /** Rows to write here: the incoming versions taken, with this phone's own fields kept. */
  put: T[];
  /** How many of them are news (new rows, or newer versions). */
  taken: number;
  /** Incoming rows this phone already had, as they are. */
  same: number;
  /** Incoming rows older than this phone's (this phone's version stays). */
  kept: number;
}

/** How far ahead of this phone's clock a stamp may be before it counts as now (the server allows the same). */
export const CLOCK_SLACK_MS = 10 * 60_000;

/**
 * Merges incoming rows of one table into this phone's. `locals` is this phone's version of each
 * incoming row (same order; undefined if it doesn't have it). `dirty`: whether rows taken here
 * should be marked to be shared on (1 on a phone that also syncs with the server, else 0).
 */
export function mergeRows<T extends Row>(t: SharedTable, locals: (T | undefined)[], incoming: T[], opts: { dirty: 0 | 1; now?: number; gone?: (number | undefined)[] }): MergeResult<T> {
  // A clock guard, like the server's: with `now` (this phone's clock), a stamp more than 10 minutes
  // ahead of it, here or from the other phone, counts as now. A phone whose clock runs ahead can't
  // win every edit, and a row stamped far in the future can't hold everyone else's edits off.
  if (opts.now !== undefined) {
    const fix = <R extends Row | undefined>(r: R): R => (r && r.updated_at > opts.now! + CLOCK_SLACK_MS ? { ...r, updated_at: opts.now! } : r);
    incoming = incoming.map(fix);
    locals = locals.map(fix);
  }
  const put: T[] = [];
  let same = 0;
  let kept = 0;
  // The newest of any repeats in what came in (a file can carry a row twice).
  const latest = new Map<string, { row: T; local: T | undefined }>();
  incoming.forEach((row, i) => {
    // Deleted here long ago (a gone note, core/compact.ts), and this copy is no newer: it stays deleted.
    const gone = opts.gone?.[i];
    if (!locals[i] && gone !== undefined && row.updated_at <= gone) return void kept++;
    // Too old to keep at all (a sensor hour past 90 days): left out.
    if (opts.now !== undefined && tooOld(t, row, opts.now)) return void kept++;
    const prev = latest.get(row.id);
    if (!prev || decide(t, prev.row, row) === "take") latest.set(row.id, { row, local: locals[i] });
  });
  for (const { row, local } of latest.values()) {
    const d = decide(t, local, row);
    if (d === "same") same++;
    else if (d === "keep") kept++;
    else {
      const next = keepOwnFields(t, { ...row } as Record<string, unknown>, local);
      next.dirty = opts.dirty;
      put.push(next as T);
    }
  }
  return { put, taken: put.length, same, kept };
}
