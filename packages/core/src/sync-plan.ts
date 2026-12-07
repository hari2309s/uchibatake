import { canonical, shared, type SharedTable } from "./merge.ts";
import type { Row } from "./types.ts";

/*
 * Live sync between two family phones (ADR-0003): each tells the other what it has (id, when,
 * and a short fingerprint), then sends only what the other lacks or has older, or has at the
 * same moment but different (so a tie settles by the merge rule on both sides).
 */

/** id, updated_at, fingerprint. */
export type Have = [string, number, string];

/** A short fingerprint of a row as the family sees it (FNV-1a, 32 bits, as hex). Only to notice differences. */
export function fingerprint(t: SharedTable, row: Row): string {
  const s = canonical(shared(t, row));
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, "0");
}

export const haves = (t: SharedTable, rows: Row[]): Have[] => rows.map((r) => [r.id, r.updated_at, fingerprint(t, r)]);

/** The rows of mine the other phone should get, given what it has. */
export function toSend(t: SharedTable, mine: Row[], theirs: Have[]): Row[] {
  const peer = new Map(theirs.map(([id, at, fp]) => [id, { at, fp }]));
  return mine.filter((r) => {
    const p = peer.get(r.id);
    if (!p || r.updated_at > p.at) return true;
    return r.updated_at === p.at && fingerprint(t, r) !== p.fp;
  });
}
