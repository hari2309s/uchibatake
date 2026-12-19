import { createClient } from "@supabase/supabase-js";
import * as webpush from "web-push";
import { CATCH_UP_MIN, isDue } from "@uchibatake/core/push-time";
import { refuse, sameSecret } from "@/lib/server/guard";
import { heartbeat, ranWell } from "@/lib/server/heartbeat";

/*
 * The daily note while the app is closed. Called every 15 minutes by Supabase
 * (pg_cron, see supabase/migrations/20261127000000_uchi_push.sql) with a shared
 * secret. Each phone whose time has come (or came within the last hour, if a
 * run was missed), in its own time zone, gets a push
 * with no field data in it: just "wake up"; the service worker (src/sw/sw.ts) writes the note from the
 * phone's own field.
 *
 * The database picks the browsers that are due (uchi_push_due, migrations
 * 20261205000000 and 20261211000000), and each one is checked again with isDue.
 * A browser's day is claimed (last_sent_on set, only if it wasn't already)
 * before its push goes, so two runs that overlap can't both send it; if the
 * push service fails for a while, the claim is given back for the next run.
 *
 * Server-only env: UCHI_CRON_SECRET, VAPID_PRIVATE_KEY, VAPID_SUBJECT
 * (mailto: or https:), SUPABASE_SECRET_KEY (service role). Public:
 * NEXT_PUBLIC_VAPID_PUBLIC_KEY, NEXT_PUBLIC_SUPABASE_URL. Optional: PUSH_HEARTBEAT_URL, pinged
 * after each good run (lib/server/heartbeat.ts).
 */

interface Sub {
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

const PAGE = 1000;
const BATCH = 25;
const SEND_TIMEOUT_MS = 10_000;
/** Batches start only within this; the last one (up to SEND_TIMEOUT_MS) and the heartbeat (5 s) still fit in maxDuration. */
const RUN_BUDGET_MS = 40_000;
/** The same allowlist as the table: never post anywhere else. */
const PUSH_HOST = /^https:\/\/(fcm\.googleapis\.com|android\.googleapis\.com|updates\.push\.services\.mozilla\.com|[a-z0-9-]+\.push\.services\.mozilla\.com|web\.push\.apple\.com|[a-z0-9-]+\.notify\.windows\.com)\//;

export const maxDuration = 60;

export async function POST(req: Request) {
  const secret = process.env.UCHI_CRON_SECRET;
  if (!secret || !sameSecret(req.headers.get("x-cron-secret") ?? "", secret)) return refuse("forbidden", 403);
  const pub = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
  const priv = process.env.VAPID_PRIVATE_KEY;
  const subject = process.env.VAPID_SUBJECT;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SECRET_KEY;
  if (!pub || !priv || !subject || !url || !key) {
    // pg_cron doesn't read the answer: the server log is where a broken daily note shows. Names only, never values.
    const missing = Object.entries({ NEXT_PUBLIC_VAPID_PUBLIC_KEY: pub, VAPID_PRIVATE_KEY: priv, VAPID_SUBJECT: subject, NEXT_PUBLIC_SUPABASE_URL: url, SUPABASE_SECRET_KEY: key })
      .filter(([, v]) => !v)
      .map(([k]) => k);
    console.error(`[push/tick] not set up: missing ${missing.join(", ")}`);
    return refuse("not-set-up", 503);
  }
  webpush.setVapidDetails(subject, pub, priv);
  const admin = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });

  const now = new Date();
  const started = Date.now();
  let sent = 0;
  let removed = 0;
  let failed = 0;
  /** The first database error writing a row (claiming a day, giving it back, removing a browser), for the log; the rest are usually the same. */
  let dbError: string | null = null;
  const wrote = (r: { error: { code?: string; message: string } | null }) => {
    if (r.error) dbError ??= `${r.error.code ?? ""} ${r.error.message}`;
    return !r.error;
  };
  const send = async (due: { s: Sub; date: string }[]) => {
    for (let i = 0; i < due.length && Date.now() - started < RUN_BUDGET_MS; i += BATCH) {
      await Promise.all(
        due.slice(i, i + BATCH).map(async ({ s, date }) => {
          if (!PUSH_HOST.test(s.endpoint)) {
            if (wrote(await admin.from("uchi_push").delete().eq("id", s.id))) removed++;
            return;
          }
          // Claim today first: only one run gets the row back.
          const claim = await admin.from("uchi_push").update({ last_sent_on: date }).eq("id", s.id).or(`last_sent_on.is.null,last_sent_on.neq.${date}`).select("id");
          if (!wrote(claim)) {
            failed++;
            return;
          }
          if (!claim.data?.length) return; // another run has it
          try {
            // The only payload: which wake this is. Nothing about the field.
            await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, JSON.stringify({ wake: "daily" }), { TTL: 3600, urgency: "normal", timeout: SEND_TIMEOUT_MS });
            sent++;
          } catch (e) {
            const status = (e as { statusCode?: number }).statusCode;
            if (status === 404 || status === 410) {
              if (wrote(await admin.from("uchi_push").delete().eq("id", s.id))) removed++; // unsubscribed or expired
            } else {
              // Give the day back, unless something else has changed it since.
              wrote(await admin.from("uchi_push").update({ last_sent_on: s.last_sent_on }).eq("id", s.id).eq("last_sent_on", date));
              failed++;
            }
          }
        })
      );
    }
  };
  const dueOf = (page: Sub[]) => page.map((s) => ({ s, ...isDue(s, now) })).filter((x) => x.due);

  // Only the due ones, from the database, a page at a time.
  let after = "00000000-0000-0000-0000-000000000000";
  for (;;) {
    const picked = await admin.rpc("uchi_push_due", { p_now: now.toISOString(), p_catch_up: CATCH_UP_MIN, p_after: after, p_limit: PAGE });
    if (picked.error) {
      // e.g. the database missing a migration (uchi_push_due's columns): nobody gets a note until it's fixed.
      console.error(`[push/tick] uchi_push_due failed: ${picked.error.code ?? ""} ${picked.error.message}`);
      return refuse("later", 500);
    }
    const page = (picked.data ?? []) as Sub[];
    if (!page.length) break;
    after = page[page.length - 1].id;
    await send(dueOf(page));
    if (page.length < PAGE || Date.now() - started >= RUN_BUDGET_MS) break;
  }
  // Counts only: no push addresses or keys in the log.
  if (failed || dbError) console.warn(`[push/tick] ${failed} not sent (sent ${sent}, removed ${removed})${dbError ? `; a database write failed: ${dbError}` : ""}`);
  // A good run tells the heartbeat check, so a job that stops running or keeps failing gets noticed.
  if (ranWell({ sent, failed, dbError })) await heartbeat(process.env.PUSH_HEARTBEAT_URL);
  return Response.json({ sent, removed, failed });
}
