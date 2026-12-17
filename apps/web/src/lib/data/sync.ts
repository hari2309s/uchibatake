import { getMeta, rowTable, setMeta, type FieldDB, type SyncedTable } from "./db";
import type { Role, Row } from "@uchibatake/core/types";
import { canonical, keepOwnFields, shared, SHARED_TABLES, type SharedTable } from "@uchibatake/core/merge";
import { isRowOf } from "@uchibatake/core/row-shape";
import { tooOld } from "@uchibatake/core/compact";
import { dropNotes, goneFor } from "./compact";

/*
 * Sharing one family field between phones (opt-in, accounts only). Adapted
 * from Coral's engine, for a field many people write to.
 *
 * Push: rows changed here (dirty = 1) are upserted into the field's share.
 *   The server keeps the newest version of each row (updated_at) and drops
 *   older writes. A row is marked clean only if it wasn't edited again while
 *   the push was in flight.
 * Pull: rows are read in server order after a stored cursor (rewound a few
 *   seconds each time so nothing committed out of order is missed; merging is
 *   idempotent). A remote row replaces the local one unless the local one is
 *   newer.
 * Not shared: photos (they stay on each phone) and the street address.
 * Rows this build can't read (a newer build's new kinds: @uchibatake/core/row-shape) are left
 * out, and Settings says so; once the app updates, everything is read again from the start.
 */

/** Tables that are shared. Photos never leave the phone. */
export { SHARED_TABLES, type SharedTable } from "@uchibatake/core/merge";
// Every shared table is one this phone's database has.
SHARED_TABLES satisfies readonly SyncedTable[];

/**
 * What helpers may change (the server enforces the same): the day's work, and
 * plants, because ticking "Sow peas" or logging the last picking moves a plant
 * on. A helper's phone can also be the one that reads a sensor (its hours,
 * and the night's reading). Owners and editors: everything.
 */
const HELPER_TABLES: readonly SharedTable[] = ["tasks", "harvests", "journal_entries", "notices", "reminders", "plantings", "readings", "sensor_hours", "water_checks"];
export const canWrite = (role: Role, t: SharedTable) => role !== "helper" || HELPER_TABLES.includes(t);

/** This phone's share, kept in meta. */
export interface Sharing {
  household: string;
  role: Role;
}
export const SHARING_KEY = "sharing";
export const LAST_SHARED_KEY = "lastSharedAt";
const CURSOR_KEY = "shareCursor";
/** The build that left rows out because it couldn't read them; a different build reads everything again. */
const WAITING_KEY = "shareWaiting";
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

/** How much one run moves: rows per push and per pull, and rounds of each before the run ends. */
interface SyncLimits {
  pushBatch: number;
  pullPage: number;
  maxRounds: number;
  /** Runs one sync() may chain while there's more (a big field arriving): about a million rows. */
  maxRuns: number;
}
const LIMITS: SyncLimits = { pushBatch: 200, pullPage: 500, maxRounds: 50, maxRuns: 40 };
const REWIND_MS = 5_000;
/** After the server refuses a batch for size: rows tried one at a time, per run. */
const SINGLE_TRIES = 50;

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

/** Drops sub-millisecond digits so every engine parses it, then steps back a little. */
function rewind(ts: string): string {
  const ms = Date.parse(ts.replace(/(\.\d{3})\d+/, "$1"));
  return Number.isNaN(ms) ? ts : new Date(ms - REWIND_MS).toISOString();
}

export class SyncEngine {
  private running: Promise<void> | null = null;
  private again = false;
  private status: SyncStatus = { state: "idle", note: null };
  /** Rows sent and taken in by the last run (0: nothing changed anywhere). */
  moved = 0;
  /** When rows last moved either way (ms), for the sharer's pace. */
  lastMovedAt = 0;
  private listeners = new Set<() => void>();

  constructor(
    private readonly db: FieldDB,
    private readonly remote: Remote,
    private readonly sharing: () => Promise<Sharing | undefined>,
    /** Checks this account's place in the field before each run; returns it fresh (role changes), or throws "gone". */
    private readonly preflight?: (s: Sharing) => Promise<Sharing>,
    opts: {
      /** This app's build: rows an older build couldn't read are read again by a newer one. */
      build?: string;
      limits?: Partial<SyncLimits>;
    } = {}
  ) {
    this.build = opts.build ?? process.env.NEXT_PUBLIC_BUILD ?? "dev";
    this.limits = { ...LIMITS, ...opts.limits };
  }
  private readonly build: string;
  private readonly limits: SyncLimits;
  /** A run stopped at its limit with rows still to move: sync() runs again straight away. */
  private more = false;
  /** Rows left out by the last run because this build can't read them. */
  private unreadable = 0;
  /** Whether the last run moved this phone's stamps back to the server's time (its clock is ahead). */
  private clockAhead = false;
  /** The server refused a change that would grow the shared field past its limit (this run). */
  private fieldFull = false;
  /** Rows sent one at a time this run, after a refusal for size. */
  private singleTries = 0;

  getStatus = (): SyncStatus => this.status;

  subscribe = (fn: () => void): (() => void) => {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  };

  private set(status: SyncStatus) {
    this.status = status;
    this.listeners.forEach((fn) => fn());
  }

  /** Runs a sync; calls made meanwhile fold into one more run. */
  sync(): Promise<void> {
    if (this.running) {
      this.again = true;
      return this.running;
    }
    this.running = (async () => {
      try {
        // Calls made meanwhile always run again; a run that stopped at its limit (a big field) runs
        // again up to maxRuns: so one sync() brings a whole field, as joining and moving phones expect.
        let runs = 0;
        do {
          this.again = false;
          this.more = false;
          const locks = typeof navigator !== "undefined" ? navigator.locks : undefined;
          if (locks) await locks.request(`uchibatake-sync-${this.db.name}`, () => this.runOnce());
          else await this.runOnce();
        } while (this.again || (this.more && ++runs < this.limits.maxRuns));
      } finally {
        this.running = null;
      }
    })();
    return this.running;
  }

  private async runOnce(): Promise<void> {
    let sharing = await this.sharing();
    if (!sharing) return;
    this.set({ state: "syncing", note: null });
    try {
      this.moved = 0;
      this.unreadable = 0;
      this.clockAhead = false;
      this.fieldFull = false;
      this.singleTries = 0;
      if (this.preflight) sharing = await this.preflight(sharing);
      // An earlier build left rows out: this one may read them, so read the share again from the start.
      const waiting = await getMeta<string>(this.db, WAITING_KEY);
      if (waiting !== undefined && waiting !== this.build) await this.db.meta.bulkDelete([CURSOR_KEY, WAITING_KEY]);
      // A phone joining an existing share takes what's there first.
      if ((await getMeta<number>(this.db, LAST_SHARED_KEY)) === undefined) await this.pull(sharing.household);
      await this.push(sharing);
      await this.pull(sharing.household);
      await setMeta(this.db, LAST_SHARED_KEY, Date.now());
      if (this.moved) this.lastMovedAt = Date.now();
      if (this.unreadable) await setMeta(this.db, WAITING_KEY, this.build);
      this.set({ state: "idle", note: this.clockAhead ? CLOCK_AHEAD : this.fieldFull ? FIELD_FULL : (await getMeta<string>(this.db, WAITING_KEY)) === this.build ? NEEDS_UPDATE : null });
    } catch (err) {
      this.more = false; // a failed run waits for the next look, never chains
      const kind = err instanceof RemoteError ? err.kind : "other";
      this.set({
        state: kind === "offline" ? "offline" : "error",
        note:
          kind === "offline"
            ? "Offline. Changes will be shared when you're back online."
            : kind === "auth"
              ? "Sign in again to keep sharing."
              : kind === "gone"
                ? "This phone isn't part of the shared field any more."
                : kind === "schema"
                  ? "Sharing isn't set up on the server yet."
                  : "Sharing paused for a moment. It will try again.",
      });
    }
  }

  private table(t: SharedTable) {
    return rowTable(this.db, t);
  }

  private async push(sharing: Sharing): Promise<void> {
    for (const t of SHARED_TABLES) {
      // A helper's changes to other things stay on this phone (the server wouldn't take them).
      if (!canWrite(sharing.role, t)) continue;
      const table = this.table(t);
      for (let round = 0; ; round++) {
        if (round === this.limits.maxRounds) {
          this.more = true;
          break;
        }
        const rows = await table.where("dirty").equals(1).limit(this.limits.pushBatch).toArray();
        if (!rows.length) break;
        let sent: Row[];
        try {
          sent = await this.send(sharing, t, rows);
        } catch (err) {
          if (!(err instanceof RemoteError && err.kind === "full")) throw err;
          // The shared field is at its size limit, and something here would grow it. One row at a
          // time (a few per run), so changes that don't grow it still go; the rest wait on this phone.
          this.fieldFull = true;
          sent = [];
          for (const r of rows) {
            if (this.singleTries >= SINGLE_TRIES) break;
            this.singleTries++;
            try {
              sent.push(...(await this.send(sharing, t, [r])));
            } catch (e) {
              if (!(e instanceof RemoteError && (e.kind === "full" || e.kind === "clock"))) throw e;
            }
          }
        }
        this.moved += sent.length;
        await this.db.transaction("rw", table, async () => {
          const now = await table.bulkGet(sent.map((r) => r.id));
          const clean = sent.filter((r, i) => now[i]?.dirty === 1 && now[i]?.updated_at === r.updated_at).map((r) => ({ key: r.id, changes: { dirty: 0 as const } }));
          if (clean.length) await table.bulkUpdate(clean);
        });
        // Some were refused (they stay waiting here): on to the next table.
        if (sent.length < rows.length || rows.length < this.limits.pushBatch) break;
      }
    }
  }

  /** Sends rows; the rows as sent (moved back to the server's time if it refused this phone's clock). */
  private async send(sharing: Sharing, t: SharedTable, rows: Row[]): Promise<Row[]> {
    try {
      await this.remote.push(sharing.household, rows.map((r) => toRemote(t, r)));
      return rows;
    } catch (err) {
      // The server refused stamps too far ahead of its own time (this phone's clock): move them
      // back to the server's time, and send once more.
      if (!(err instanceof RemoteError && err.kind === "clock" && err.serverNow !== undefined)) throw err;
      const fixed = await this.restamp(t, rows, err.serverNow);
      this.clockAhead = true;
      await this.remote.push(sharing.household, fixed.map((r) => toRemote(t, r)));
      return fixed;
    }
  }

  /** Rows stamped after `serverNow` get the server's time instead (only if unchanged since read). The rows as they now are. */
  private async restamp(t: SharedTable, rows: Row[], serverNow: number): Promise<Row[]> {
    const table = this.table(t);
    return this.db.transaction("rw", table, async () => {
      const now = await table.bulkGet(rows.map((r) => r.id));
      const out: Row[] = [];
      for (let i = 0; i < rows.length; i++) {
        const cur = now[i];
        if (!cur) continue;
        if (cur.dirty === 1 && cur.updated_at > serverNow) {
          const fixed = { ...cur, updated_at: serverNow, ...(cur.deleted_at && cur.deleted_at > serverNow ? { deleted_at: serverNow } : {}) };
          await table.put(fixed);
          out.push(fixed);
        } else out.push(cur);
      }
      return out;
    });
  }

  private async pull(household: string): Promise<void> {
    const stored = await getMeta<PullCursor>(this.db, CURSOR_KEY);
    let after: PullCursor | null = stored ? { ts: rewind(stored.ts), id: "" } : null;
    let last: PullCursor | null = null;
    for (let round = 0; ; round++) {
      if (round === this.limits.maxRounds) {
        this.more = true;
        break;
      }
      const rows = await this.remote.pull(household, after, this.limits.pullPage);
      if (!rows.length) break;
      const byTable = new Map<SharedTable, RemoteRow[]>();
      for (const r of rows) if ((SHARED_TABLES as readonly string[]).includes(r.tbl)) {
          const list = byTable.get(r.tbl);
          if (list) list.push(r);
          else byTable.set(r.tbl, [r]);
        }
      if (!byTable.size) {
        const tail = rows[rows.length - 1];
        last = after = { ts: tail.server_updated_at, id: tail.id };
        if (rows.length < this.limits.pullPage) break;
        continue;
      }
      // Only the tables this page touches: screens watching the others aren't woken.
      await this.db.transaction("rw", [...[...byTable.keys()].map((t) => this.table(t)), this.db.gone], async () => {
        const now = Date.now();
        for (const [t, list] of byTable) {
          const table = this.table(t);
          const locals = await table.bulkGet(list.map((r) => r.id));
          const gone = await goneFor(this.db, t, list.map((r) => r.id));
          // Newest wins; an unpushed edit here that's at least as new stays.
          const incoming: Row[] = [];
          list.forEach((r, i) => {
            const local = locals[i];
            // Deleted here long ago (a gone note) and this copy is no newer: it stays deleted.
            if (!local && gone[i] !== undefined && r.updated_at <= gone[i]!) return;
            if (!local || (local.dirty === 1 ? local.updated_at < r.updated_at : local.updated_at <= r.updated_at)) {
              // A row this build can't read is left out (the cursor moves on), and remembered: a newer
              // build reads the share again. One of another field never comes in.
              const row = fromRemote(r, local);
              if (!row) {
                this.unreadable++;
                return;
              }
              if (row.household_id !== household || tooOld(t, row, now)) return;
              // The same version this phone already has (its own push, read again by the rewound cursor):
              // nothing to write, so nothing watching it re-reads.
              if (local && local.dirty !== 1 && local.updated_at === r.updated_at && canonical(shared(t, local)) === canonical(shared(t, row))) return;
              incoming.push(row);
              // Only a new row or a newer version counts as news (the rewound cursor re-reads a few seconds).
              if (!local || local.updated_at < r.updated_at) this.moved++;
            }
          });
          if (incoming.length) await table.bulkPut(incoming);
          await dropNotes(this.db, t, incoming);
        }
      });
      const tail = rows[rows.length - 1];
      last = after = { ts: tail.server_updated_at, id: tail.id };
      if (rows.length < this.limits.pullPage) break;
    }
    if (last) await setMeta(this.db, CURSOR_KEY, last);
  }
}

/** Forgets this phone's share bookkeeping (sharing off, or a different field). */
export async function forgetSharing(db: FieldDB): Promise<void> {
  await db.meta.bulkDelete([SHARING_KEY, LAST_SHARED_KEY, CURSOR_KEY, WAITING_KEY]);
}
