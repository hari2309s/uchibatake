import { getMeta, rowTable, setMeta, type FieldDB } from "./db";
import type { Row } from "@uchibatake/core/types";
import { canonical, isSealed, isSharedTable, shared, SHARED_TABLES, type SharedTable } from "@uchibatake/core/merge";
import { openRow, sealRow } from "../family/keys";
import { tooOld } from "@uchibatake/core/compact";
import { dropNotes, goneFor } from "./compact";
import { canWrite, CLOCK_AHEAD, FIELD_FULL, fromRemote, LAST_SHARED_KEY, NEEDS_UPDATE, RemoteError, SHARING_KEY, toRemote, type PullCursor, type Remote, type RemoteRow, type Sharing, type SyncStatus } from "./share";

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
 * What sharing means (this phone's share, who may change what, the rows, the notes) is in ./share.ts.
 */

const CURSOR_KEY = "shareCursor";
/** The build that left rows out because it couldn't read them; a different build reads everything again. */
const WAITING_KEY = "shareWaiting";
/** The household key ("" for none) that couldn't open some sealed rows; with another key, everything is read again. */
const SEALED_WAITING_KEY = "shareSealedWaiting";
/** Set while the share is being read from the start, until a run reads it through (waitingForFamilyKey). */
const READING_KEY = "shareReadingFromStart";
/** The id start of a shared field's family-key mark (pairing.ts markFamilyKey): one per field, the same on every phone. */
export const FAMILY_KEY_MARK = "family-key-";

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
      /** The family's household key for this field, if this phone has it: sealed tables travel only with it. */
      key?: (s: Sharing) => Promise<string | undefined>;
      /**
       * The share's family-key mark is sealed with a key other than this phone's: two phones made
       * one at once, and the share kept the other's. This phone lets its own go (pairing.ts dropFamilyKey).
       */
      onKeyClash?: () => Promise<void>;
    } = {}
  ) {
    this.build = opts.build ?? process.env.NEXT_PUBLIC_BUILD ?? "dev";
    this.limits = { ...LIMITS, ...opts.limits };
    this.key = opts.key ?? (async () => undefined);
    this.onKeyClash = opts.onKeyClash;
  }
  private readonly key: (s: Sharing) => Promise<string | undefined>;
  private readonly onKeyClash?: () => Promise<void>;
  /** This run found the family's key mark sealed with another key than this phone's. */
  private clash = false;
  /** This run's household key (undefined: this phone doesn't have it yet). */
  private runKey: string | undefined;
  /** Sealed rows this run couldn't open (no key here yet, or another one). */
  private held = 0;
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
      this.held = 0;
      this.clash = false;
      this.runKey = await this.key(sharing);
      // An earlier build left rows out: this one may read them, so read the share again from the start.
      const waiting = await getMeta<string>(this.db, WAITING_KEY);
      if (waiting !== undefined && waiting !== this.build) await this.db.meta.bulkDelete([CURSOR_KEY, WAITING_KEY]);
      // Sealed rows were left out for want of the family's key: with a different key now, read again.
      const sealedWaiting = await getMeta<string>(this.db, SEALED_WAITING_KEY);
      if (sealedWaiting !== undefined && sealedWaiting !== (this.runKey ?? "")) await this.db.meta.bulkDelete([CURSOR_KEY, SEALED_WAITING_KEY]);
      // Reading the share from the start (joining, or again with a new key): until a run reads it
      // through, this phone can't know whether the family has a key, so it mustn't make one.
      if ((await getMeta(this.db, CURSOR_KEY)) === undefined) await setMeta(this.db, READING_KEY, 1);
      // A phone joining an existing share takes what's there first.
      if ((await getMeta<number>(this.db, LAST_SHARED_KEY)) === undefined) await this.pull(sharing.household);
      await this.push(sharing);
      await this.pull(sharing.household);
      await setMeta(this.db, LAST_SHARED_KEY, Date.now());
      if (this.moved) this.lastMovedAt = Date.now();
      if (this.unreadable) await setMeta(this.db, WAITING_KEY, this.build);
      if (this.held) await setMeta(this.db, SEALED_WAITING_KEY, this.runKey ?? "");
      if (!this.more) await this.db.meta.delete(READING_KEY);
      if (this.clash) await this.onKeyClash?.();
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
      // Sealed rows go only sealed: without the family's key here, they wait on this phone. Nor do
      // they go once this run has found the family's key mark sealed with another key (that one stays).
      if (isSealed(t) && (!this.runKey || this.clash)) continue;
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
      await this.remote.push(sharing.household, await this.forServer(sharing, t, rows));
      return rows;
    } catch (err) {
      // The server refused stamps too far ahead of its own time (this phone's clock): move them
      // back to the server's time, and send once more.
      if (!(err instanceof RemoteError && err.kind === "clock" && err.serverNow !== undefined)) throw err;
      const fixed = await this.restamp(t, rows, err.serverNow);
      this.clockAhead = true;
      await this.remote.push(sharing.household, await this.forServer(sharing, t, fixed));
      return fixed;
    }
  }

  /** Rows as the server keeps them: a sealed table's contents locked with the family's key (only its envelope readable). */
  private async forServer(sharing: Sharing, t: SharedTable, rows: Row[]): Promise<Omit<RemoteRow, "server_updated_at">[]> {
    const out = rows.map((r) => toRemote(t, r));
    if (!isSealed(t)) return out;
    const key = this.runKey;
    if (!key) throw new Error("no household key for a sealed table");
    return Promise.all(out.map(async (r) => ({ ...r, data: { sealed: await sealRow(key, sealedAs(sharing.household, r), r.data) } })));
  }

  /**
   * A page's sealed rows, opened with the family's key before the merge (WebCrypto can't run inside
   * a database transaction). Rows that can't be opened here are left out and counted: they're read
   * again once this phone has the key they were sealed with.
   */
  private async openSealed(household: string, rows: RemoteRow[]): Promise<RemoteRow[]> {
    const out: RemoteRow[] = [];
    for (const r of rows) {
      if (!isSharedTable(r.tbl) || !isSealed(r.tbl)) {
        out.push(r);
        continue;
      }
      const sealed = typeof r.data?.sealed === "string" ? r.data.sealed : null;
      const data = this.runKey && sealed ? await openRow(this.runKey, sealedAs(household, r), sealed) : null;
      if (data) out.push({ ...r, data });
      else {
        this.held++;
        if (this.runKey && r.id.startsWith(FAMILY_KEY_MARK)) this.clash = true;
      }
    }
    return out;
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
      const page = await this.remote.pull(household, after, this.limits.pullPage);
      if (!page.length) break;
      // The cursor moves over the whole page; sealed rows this phone can't open yet are left out.
      const rows = await this.openSealed(household, page);
      const byTable = new Map<SharedTable, RemoteRow[]>();
      for (const r of rows) if ((SHARED_TABLES as readonly string[]).includes(r.tbl)) {
          const list = byTable.get(r.tbl);
          if (list) list.push(r);
          else byTable.set(r.tbl, [r]);
        }
      if (!byTable.size) {
        const tail = page[page.length - 1];
        last = after = { ts: tail.server_updated_at, id: tail.id };
        if (page.length < this.limits.pullPage) break;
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
      const tail = page[page.length - 1];
      last = after = { ts: tail.server_updated_at, id: tail.id };
      if (page.length < this.limits.pullPage) break;
    }
    if (last) await setMeta(this.db, CURSOR_KEY, last);
  }
}

/**
 * What a sealed row's contents are bound to (keys.ts sealRow): its field, table, id, time and
 * whether it's deleted. A copy the server moved, or an older one sent again as newer, won't open.
 */
const sealedAs = (household: string, r: Pick<RemoteRow, "tbl" | "id" | "updated_at" | "deleted">) => `${household}:${r.tbl}:${r.id}:${r.updated_at}:${r.deleted ? 1 : 0}`;

/**
 * Whether the shared list holds rows sealed with a key this phone doesn't have, or the share
 * hasn't been read through yet (so it might): either way it mustn't make a key of its own.
 */
export async function waitingForFamilyKey(db: FieldDB): Promise<boolean> {
  return (await getMeta<string>(db, SEALED_WAITING_KEY)) !== undefined || (await getMeta(db, READING_KEY)) !== undefined;
}

/** Forgets this phone's share bookkeeping (sharing off, or a different field). */
export async function forgetSharing(db: FieldDB): Promise<void> {
  await db.meta.bulkDelete([SHARING_KEY, LAST_SHARED_KEY, CURSOR_KEY, WAITING_KEY, SEALED_WAITING_KEY, READING_KEY]);
}
