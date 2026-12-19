import { createClient } from "@supabase/supabase-js";
import * as webpush from "web-push";
import { CATCH_UP_MIN } from "@uchibatake/core/push-time";
import { refuse, sameSecret } from "@/lib/server/guard";
import { runTick, tickAnswer, type PushStore, type Sub } from "@/lib/server/push-tick";

/*
 * The daily note while the app is closed. Called every 15 minutes by Supabase
 * (pg_cron, see supabase/migrations/20261127000000_uchi_push.sql) with a shared
 * secret. Each phone whose time has come (or came within the last hour, if a
 * run was missed), in its own time zone, gets a push
 * with no field data in it: just "wake up"; the service worker (src/sw/sw.ts) writes the note from the
 * phone's own field.
 *
 * The database picks the browsers that are due (uchi_push_due, migrations
 * 20261205000000 and 20261211000000), and each one is checked again with isDue;
 * the run itself (claiming, sending, giving back) is lib/server/push-tick.ts.
 *
 * Server-only env: UCHI_CRON_SECRET, VAPID_PRIVATE_KEY, VAPID_SUBJECT
 * (mailto: or https:), SUPABASE_SECRET_KEY (service role). Public:
 * NEXT_PUBLIC_VAPID_PUBLIC_KEY, NEXT_PUBLIC_SUPABASE_URL. Optional: PUSH_HEARTBEAT_URL, pinged
 * after each good run (lib/server/heartbeat.ts).
 */

const SEND_TIMEOUT_MS = 10_000;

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
  const rows = () => admin.from("uchi_push");
  const store: PushStore = {
    due: async (now, after, limit) => {
      const r = await admin.rpc("uchi_push_due", { p_now: now.toISOString(), p_catch_up: CATCH_UP_MIN, p_after: after, p_limit: limit });
      return { data: r.data as Sub[] | null, error: r.error };
    },
    claim: async (id, date) => {
      const r = await rows().update({ last_sent_on: date }).eq("id", id).or(`last_sent_on.is.null,last_sent_on.neq.${date}`).select("id");
      return { claimed: !!r.data?.length, error: r.error };
    },
    giveBack: async (id, was, date) => ({ error: (await rows().update({ last_sent_on: was }).eq("id", id).eq("last_sent_on", date)).error }),
    remove: async (id) => ({ error: (await rows().delete().eq("id", id)).error }),
  };
  // The only payload: which wake this is. Nothing about the field.
  const send = async (s: Sub) => {
    await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, JSON.stringify({ wake: "daily" }), { TTL: 3600, urgency: "normal", timeout: SEND_TIMEOUT_MS });
  };

  return tickAnswer(await runTick(store, send, new Date()), process.env.PUSH_HEARTBEAT_URL);
}
