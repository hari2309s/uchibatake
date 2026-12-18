import type { SyncedTable } from "./db";
import type { Role, Row } from "@uchibatake/core/types";
import { keepOwnFields, shared, SHARED_TABLES, type SharedTable } from "@uchibatake/core/merge";
import { isRowOf } from "@uchibatake/core/row-shape";

/*
 * What sharing a field between phones means, apart from the engine that moves it (./sync.ts):
 * this phone's share, who may change what, the share's rows and the server's answers, and the
 * calm notes Settings shows. Nothing here depends on the engine.
 */

/** Tables that are shared. Photos never leave the phone. */
export { SHARED_TABLES, type SharedTable } from "@uchibatake/core/merge";
// Every shared table is one this phone's database has.
SHARED_TABLES satisfies readonly SyncedTable[];

/**
 * What helpers may change (the server enforces the same): the day's work, and
 * plants, because ticking "Sow peas" or logging the last picking moves a plant
 * on. A helper's phone can also be the one that reads a sensor (its hours,
 * and the night's reading), and anyone can add to the kitchen list or tick it
 * off in the shop. Owners and editors: everything.
 */
const HELPER_TABLES: readonly SharedTable[] = ["tasks", "harvests", "journal_entries", "notices", "reminders", "plantings", "readings", "sensor_hours", "water_checks", "list_items"];
export const canWrite = (role: Role, t: SharedTable) => role !== "helper" || HELPER_TABLES.includes(t);

/** This phone's share, kept in meta. */
export interface Sharing {
  household: string;
  role: Role;
}
export const SHARING_KEY = "sharing";
export const LAST_SHARED_KEY = "lastSharedAt";
export const CLOCK_AHEAD = "This phone's clock is ahead, so its changes were given the server's time. Setting the date and time to automatic keeps the family's changes in order.";
/** The shared field has reached its size limit on the server: nothing is lost, it just stops growing there. */
export const FIELD_FULL = "Your shared field has grown as big as sharing allows. What you add now stays on this phone; the family's changes still come here.";
export const NEEDS_UPDATE = "Some of the family's changes need a newer Uchibatake. Update the app to see them.";

export interface PullCursor {
  ts: string;
  id: string;
}

export interface RemoteRow {
  tbl: SharedTable;
  id: string;
  data: Record<string, unknown>;
  updated_at: number;
  deleted: boolean;
  server_updated_at: string;
}

export interface Remote {
  push(household: string, rows: Omit<RemoteRow, "server_updated_at">[]): Promise<void>;
  /** Rows strictly after `after` in (server_updated_at, id) order. */
  pull(household: string, after: PullCursor | null, limit: number): Promise<RemoteRow[]>;
}

export class RemoteError extends Error {
  constructor(
    message: string,
    readonly kind: "offline" | "auth" | "schema" | "gone" | "clock" | "full" | "other",
    /** "clock": the server's own time (ms), when it refused rows stamped too far ahead of it. */
    readonly serverNow?: number
  ) {
    super(message);
  }
}

export type SyncState = "idle" | "syncing" | "offline" | "error";
export interface SyncStatus {
  state: SyncState;
  /** A calm sentence for Settings, or null. */
  note: string | null;
}

/** Local row → what's stored in the share: without this phone's own fields (the street address, a sensor's hub address, …). */
export function toRemote(t: SharedTable, row: Row): Omit<RemoteRow, "server_updated_at"> {
  const data = shared(t, row);
  // Older builds read a missing address as "none"; send it as null, as before.
  if (t === "households") data.address = null;
  return { tbl: t, id: row.id, data, updated_at: row.updated_at, deleted: !!row.deleted_at };
}

/** A shared row → local, keeping this phone's own fields. Null if it isn't a row of its table as this build knows it. */
export function fromRemote(r: RemoteRow, local: Row | undefined): Row | null {
  const row = keepOwnFields(r.tbl, { ...r.data, id: r.id, updated_at: r.updated_at }, local);
  row.dirty = 0;
  if (r.tbl === "households" && row.address === undefined) row.address = null;
  return isRowOf(r.tbl, row) ? row : null;
}
