import "server-only";
import { isDue } from "@uchibatake/core/push-time";
import { refuse } from "./guard";
import { heartbeat, ranWell } from "./heartbeat";

/*
 * One run of the daily note (app/api/push/tick/route.ts): which browsers are due, claiming each one's
 * day, sending, and giving the day back when a push service fails. The database and the push
 * services come in from the route (PushStore, Send), so a run can be tested without either.
 *
 * A browser's day is claimed (last_sent_on set, only if it wasn't already) before its push goes, so
 * two runs that overlap can't both send it; if the push service fails for a while, the claim is
 * given back for the next run.
 */

export interface Sub {
  id: string;
  endpoint: string;
  p256dh: string;
  auth: string;
  hour: number;
  minute: number;
  tz: string;
  last_sent_on: string | null;
  /** 0–6 for a weekly note (local day); null or absent: every day. */
  weekday?: number | null;
}

type DbError = { code?: string; message: string } | null;

/** The rows the run reads and writes (uchi_push), as the route reaches them. */
export interface PushStore {
  /** Browsers due by the database's reckoning, after `after` (id order), at most `limit`. */
  due(now: Date, after: string, limit: number): Promise<{ data: Sub[] | null; error: DbError }>;
  /** Sets the day only if it isn't already that day; claimed is false when another run has it. */
  claim(id: string, date: string): Promise<{ claimed: boolean; error: DbError }>;
  /** Puts the day back to what it was, unless something has changed it since. */
  giveBack(id: string, was: string | null, date: string): Promise<{ error: DbError }>;
  remove(id: string): Promise<{ error: DbError }>;
}

/** Sends one browser its push; throws (with the push service's statusCode, if any) when it can't. */
export type Send = (s: Sub) => Promise<void>;

export const PAGE = 1000;
const BATCH = 25;
/** Batches start only within this; the last one (database writes, up to the 10 s send timeout) and the heartbeat (5 s) still fit in 60 s. */
export const RUN_BUDGET_MS = 35_000;
/** The same allowlist as the table: never post anywhere else. */
const PUSH_HOST = /^https:\/\/(fcm\.googleapis\.com|android\.googleapis\.com|updates\.push\.services\.mozilla\.com|[a-z0-9-]+\.push\.services\.mozilla\.com|web\.push\.apple\.com|[a-z0-9-]+\.notify\.windows\.com)\//;

export interface TickResult {
  sent: number;
  removed: number;
  failed: number;
  /** The first database error writing a row (claiming a day, giving it back, removing a browser), or a call that threw; the rest are usually the same. */
  dbError: string | null;
  /** The database couldn't say who is due (e.g. a missing migration): nobody after this point was sent anything. */
  dueError: string | null;
}

const said = (e: NonNullable<DbError>) => `${e.code ?? ""} ${e.message}`;
/** A call that threw: its type only (a message from below can carry a push address). */
const threw = (e: unknown) => `a call threw: ${e instanceof Error ? e.name : typeof e}`;

/** One run. A failing browser never stops the others; a database that can't say who is due ends the run (dueError). */
export async function runTick(store: PushStore, send: Send, now: Date, clock: () => number = Date.now): Promise<TickResult> {
  const started = clock();
  const r: TickResult = { sent: 0, removed: 0, failed: 0, dbError: null, dueError: null };
  const wrote = (res: { error: DbError }) => {
    if (res.error) r.dbError ??= said(res.error);
    return !res.error;
  };
  const one = async ({ s, date }: { s: Sub; date: string }) => {
    /** This run holds the browser's day and hasn't sent or given it back yet. */
    let holding = false;
    try {
      if (!PUSH_HOST.test(s.endpoint)) {
        if (wrote(await store.remove(s.id))) r.removed++;
        return;
      }
      // Claim today first: only one run gets the row back.
      const claim = await store.claim(s.id, date);
      if (!wrote(claim)) {
        r.failed++;
        return;
      }
      if (!claim.claimed) return; // another run has it
      holding = true;
      try {
        await send(s);
        holding = false;
        r.sent++;
      } catch (e) {
        const status = (e as { statusCode?: number } | null)?.statusCode;
        if (status === 404 || status === 410) {
          holding = false;
          if (wrote(await store.remove(s.id))) r.removed++; // unsubscribed or expired
        } else {
          // Counted and tried once here; a give-back that throws is only logged (below).
          holding = false;
          r.failed++;
          wrote(await store.giveBack(s.id, s.last_sent_on, date));
        }
      }
    } catch (e) {
      // A database call that threw (a dropped connection) rather than answering: this browser only.
      r.dbError ??= threw(e);
      if (!holding) return;
      r.failed++;
      await store.giveBack(s.id, s.last_sent_on, date).catch(() => undefined);
    }
  };

  // Only the due ones, from the database, a page at a time.
  let after = "00000000-0000-0000-0000-000000000000";
  for (;;) {
    const picked = await store.due(now, after, PAGE).catch((e: unknown) => ({ data: null, error: { message: threw(e) } }));
    if (picked.error) {
      r.dueError = said(picked.error);
      break;
    }
    const page = picked.data ?? [];
    if (!page.length) break;
    after = page[page.length - 1].id;
    const due = page.map((s) => ({ s, ...isDue(s, now) })).filter((x) => x.due);
    for (let i = 0; i < due.length && clock() - started < RUN_BUDGET_MS; i += BATCH) await Promise.all(due.slice(i, i + BATCH).map(one));
    if (page.length < PAGE || clock() - started >= RUN_BUDGET_MS) break;
  }
  return r;
}

/** What a run says: in the log (counts and database errors only: no push addresses or keys), to the heartbeat, and back to pg_cron. */
export async function tickAnswer(r: TickResult, heartbeatUrl: string | undefined, f: typeof fetch = fetch): Promise<Response> {
  const { sent, removed, failed, dbError, dueError } = r;
  if (dueError) {
    // e.g. the database missing a migration (uchi_push_due's columns): nobody (else) gets a note until it's fixed.
    const before = sent || removed || failed ? ` (after sending ${sent}, removing ${removed}, ${failed} not sent)` : "";
    console.error(`[push/tick] uchi_push_due failed: ${dueError}${before}`);
    return refuse("later", 500);
  }
  if (failed || dbError) console.warn(`[push/tick] ${failed} not sent (sent ${sent}, removed ${removed})${dbError ? `; a database write failed: ${dbError}` : ""}`);
  // A good run tells the heartbeat check, so a job that stops running or keeps failing gets noticed.
  if (ranWell(r)) await heartbeat(heartbeatUrl, f);
  return Response.json({ sent, removed, failed });
}
