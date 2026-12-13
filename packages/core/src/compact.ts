import { isoDate } from "./dates.ts";
import { CLOCK_SLACK_MS, type SharedTable } from "./merge.ts";
import type { Row } from "./types.ts";

/*
 * Keeping a field small over the years. Two kinds of rows pile up:
 *
 * - Deletions. A deleted row stays as a tombstone so the deletion spreads to the family's
 *   other phones. Once it's old (30 days) and sent to the server if this phone shares there, it shrinks to a
 *   "gone" note: just its id and when. A gone note still wins over older copies arriving from
 *   another phone, and tells a phone that missed the deletion, so nothing deleted comes back.
 * - Sensor hours. Each sensor writes a row an hour. The screens show the last day or two, and
 *   each night's coldest and warmest go into the space's readings for good; hours older than
 *   90 days go, on every phone by the same rule, and on the server (uchi_compact).
 */

const DAY = 86_400_000;
export const GONE_AFTER_DAYS = 30;
export const SENSOR_HOURS_DAYS = 90;

/** A deleted row, shrunk to what's needed to recognise it (kept per phone, never synced). */
export interface Gone {
  /** `${tbl}|${id}` */
  key: string;
  tbl: SharedTable;
  id: string;
  updated_at: number;
  deleted_at: number;
}

/** A gone note as it travels between phones: id, updated_at, deleted_at. */
export type GoneItem = [string, number, number];

export const goneKey = (t: SharedTable, id: string) => `${t}|${id}`;
export const goneItem = (g: Gone): GoneItem => [g.id, g.updated_at, g.deleted_at];

export const isGoneItem = (v: unknown): v is GoneItem =>
  Array.isArray(v) && v.length === 3 && typeof v[0] === "string" && v[0].length > 0 && v[0].length <= 200 && Number.isFinite(v[1]) && Number.isFinite(v[2]);

/**
 * Whether a row may shrink to a gone note: deleted over 30 days ago, and, on a phone that shares
 * through the server, already sent there (not dirty). A phone that doesn't never clears dirty,
 * and its paired phones learn of the deletion from the note itself.
 */
export const canForget = (r: Row, now: number, serverSync: boolean): boolean =>
  typeof r.deleted_at === "number" && r.deleted_at < now - GONE_AFTER_DAYS * DAY && (!serverSync || r.dirty !== 1);

/** The oldest sensor hour kept ("YYYY-MM-DDTHH", this phone's time). */
export const oldestHour = (now: number): string => `${isoDate(new Date(now - SENSOR_HOURS_DAYS * DAY))}T00`;

/** A row too old to keep at all (a sensor hour past 90 days): left out wherever it comes from. */
export const tooOld = (t: SharedTable, r: Row, now: number): boolean => {
  if (t !== "sensor_hours") return false;
  const hour = (r as Row & { hour?: unknown }).hour;
  return typeof hour === "string" && hour < oldestHour(now);
};

/**
 * What a gone note from another phone does to this phone's copy: a full tombstone made from
 * this phone's own row, when the note is newer; null when this copy is as new or newer. A note
 * stamped far ahead of this phone's clock counts as now (the same guard as mergeRows).
 */
export function tombstoneFrom<T extends Row>(local: T, item: GoneItem, now: number): T | null {
  const at = item[1] > now + CLOCK_SLACK_MS ? now : item[1];
  if (local.updated_at >= at) return null;
  return { ...local, updated_at: at, deleted_at: Math.min(item[2], at), dirty: 1 };
}
