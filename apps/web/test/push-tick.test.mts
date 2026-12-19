import { assert, test } from "./t.mts";
import { PAGE, runTick, tickAnswer, type PushStore, type Sub, type TickResult } from "../src/lib/server/push-tick.ts";

/*
 * One run of the daily note against a store that behaves like uchi_push: claiming sets the day only
 * if it isn't already that day; giving back only if nothing changed it since. The fake's due() gives
 * every row, so the run's own isDue check is tested too.
 */

const NOW = new Date("2026-12-18T08:05:00Z");
const TODAY = "2026-12-18";
const FCM = "https://fcm.googleapis.com/fcm/send/";

const sub = (id: string, over: Partial<Sub> = {}): Sub => ({ id, endpoint: FCM + id, p256dh: "p", auth: "a", hour: 8, minute: 0, tz: "UTC", last_sent_on: null, ...over });
/** A run's result: nothing happened, apart from `over`. */
const result = (over: Partial<TickResult> = {}): TickResult => ({ sent: 0, removed: 0, failed: 0, dbError: null, dueError: null, ...over });
const DENIED = "42501 permission denied for table uchi_push";

type Fail = {
  /** true: from the first page; "later": from the second. */
  due?: true | "later";
  claim?: boolean;
  remove?: boolean;
  /** Calls that throw (a dropped connection) instead of answering. */
  throws?: ("claim" | "giveBack")[];
};
function fakeStore(subs: Sub[], fail: Fail = {}) {
  const rows = new Map(subs.map((s) => [s.id, { ...s }]));
  const denied = { code: "42501", message: "permission denied for table uchi_push" };
  const dropped = () => Promise.reject(new TypeError("fetch failed: https://fcm.googleapis.com/…"));
  const store: PushStore = {
    async due(_now, after, limit) {
      if (fail.due === true || (fail.due === "later" && after !== "00000000-0000-0000-0000-000000000000")) return { data: null, error: { code: "57014", message: "canceling statement due to statement timeout" } };
      const page = [...rows.values()].filter((s) => s.id > after).sort((a, b) => (a.id < b.id ? -1 : 1)).slice(0, limit);
      return { data: page.map((s) => ({ ...s })), error: null };
    },
    async claim(id, date) {
      if (fail.throws?.includes("claim")) return dropped();
      if (fail.claim) return { claimed: false, error: denied };
      const s = rows.get(id);
      if (!s || s.last_sent_on === date) return { claimed: false, error: null };
      s.last_sent_on = date;
      return { claimed: true, error: null };
    },
    async giveBack(id, was, date) {
      if (fail.throws?.includes("giveBack")) return dropped();
      const s = rows.get(id);
      if (s && s.last_sent_on === date) s.last_sent_on = was;
      return { error: null };
    },
    async remove(id) {
      if (fail.remove) return { error: denied };
      rows.delete(id);
      return { error: null };
    },
  };
  return { store, rows };
}

/** A push service: records who got a push; `status` makes it fail for those ids (a number: that status; else thrown as is). */
function pushService(status: Record<string, number | "odd"> = {}) {
  const got: string[] = [];
  const send = async (s: Sub) => {
    const st = status[s.id];
    if (st === "odd") throw "not an error";
    if (st) throw Object.assign(new Error("push service"), { statusCode: st });
    got.push(s.id);
  };
  return { got, send };
}

/** console's lines while f runs. */
async function logged(f: () => Promise<unknown>): Promise<string[]> {
  const { warn, error } = console;
  const lines: string[] = [];
  console.warn = console.error = (m: string) => lines.push(m);
  try {
    await f();
  } finally {
    Object.assign(console, { warn, error });
  }
  return lines;
}

test("push tick: each browser that's due gets one push; one not due yet, or already sent today, gets none", async () => {
  const { store, rows } = fakeStore([sub("a"), sub("b"), sub("later", { hour: 20 }), sub("done", { last_sent_on: TODAY })]);
  const p = pushService();
  assert.deepEqual(await runTick(store, p.send, NOW), result({ sent: 2 }));
  assert.deepEqual(p.got.sort(), ["a", "b"]);
  assert.equal(rows.get("a")!.last_sent_on, TODAY, "the day is claimed");
  assert.equal(rows.get("later")!.last_sent_on, null);
  // A second run (overlapping, or the next quarter hour) sends nothing again.
  assert.deepEqual(await runTick(store, p.send, NOW), result());
  assert.equal(p.got.length, 2);
});

test("push tick: a gone browser (404/410) is removed; a failing push service gives the day back for the next run", async () => {
  const { store, rows } = fakeStore([sub("gone"), sub("flaky"), sub("odd"), sub("fine")]);
  assert.deepEqual(await runTick(store, pushService({ gone: 410, flaky: 503, odd: "odd" }).send, NOW), result({ sent: 1, removed: 1, failed: 2 }));
  assert.equal(rows.has("gone"), false);
  assert.equal(rows.get("flaky")!.last_sent_on, null, "given back");
  assert.equal(rows.get("odd")!.last_sent_on, null, "something thrown that isn't an error: given back too");
  const next = pushService();
  await runTick(store, next.send, NOW);
  assert.deepEqual(next.got.sort(), ["flaky", "odd"], "the next run sends them");
});

test("push tick: an address that isn't a known push service is removed, never posted to", async () => {
  const { store, rows } = fakeStore([sub("odd", { endpoint: "https://evil.example/fcm.googleapis.com/" })]);
  const p = pushService();
  assert.deepEqual(await runTick(store, p.send, NOW), result({ removed: 1 }));
  assert.deepEqual(p.got, []);
  assert.equal(rows.size, 0);
});

test("push tick: a database that can't claim or remove says so; a removal that failed isn't counted", async () => {
  assert.deepEqual(await runTick(fakeStore([sub("a")], { claim: true }).store, pushService().send, NOW), result({ failed: 1, dbError: DENIED }));
  assert.deepEqual(await runTick(fakeStore([sub("gone")], { remove: true }).store, pushService({ gone: 410 }).send, NOW), result({ dbError: DENIED }));
});

test("push tick: a database call that throws stops only that browser, and says so without the message", async () => {
  // Claiming throws: nothing held, nothing sent; the other browsers aren't stopped.
  const p = pushService();
  assert.deepEqual(await runTick(fakeStore([sub("a"), sub("b")], { throws: ["claim"] }).store, p.send, NOW), result({ dbError: "a call threw: TypeError" }));
  // Giving back throws after a failed push: counted once, the fine one still sent.
  const { store } = fakeStore([sub("flaky"), sub("fine")], { throws: ["giveBack"] });
  assert.deepEqual(await runTick(store, pushService({ flaky: 503 }).send, NOW), result({ sent: 1, failed: 1, dbError: "a call threw: TypeError" }));
});

test("push tick: every page of due browsers is read; batches stop starting after the run's budget", async () => {
  const many = Array.from({ length: PAGE + 5 }, (_, i) => sub(`s${String(i).padStart(5, "0")}`));
  assert.equal((await runTick(fakeStore(many).store, pushService().send, NOW)).sent, PAGE + 5, "past the first page");
  // Time runs out once the first batch (25) is sent: the rest wait, unclaimed, for the next run.
  const { store, rows } = fakeStore(many.slice(0, 60));
  const p = pushService();
  const r = await runTick(store, p.send, NOW, () => (p.got.length >= 25 ? 60_000 : 0));
  assert.equal(r.sent, 25, "one batch");
  assert.equal([...rows.values()].filter((s) => s.last_sent_on === null).length, 35, "the rest unclaimed");
});

test("push tick: the answer: 500 when the database can't say who is due, with what was sent before; the heartbeat only after a good run", async () => {
  const pings: string[] = [];
  const f = (async (u: string) => (pings.push(u), new Response("OK"))) as typeof fetch;
  const url = "https://hc-ping.com/check";

  let res: Response | undefined;
  let lines = await logged(async () => (res = await tickAnswer(await runTick(fakeStore([sub("a")], { due: true }).store, pushService().send, NOW), url, f)));
  assert.equal(res!.status, 500);
  assert.deepEqual(await res!.json(), { problem: "later" });
  assert.deepEqual(lines, ["[push/tick] uchi_push_due failed: 57014 canceling statement due to statement timeout"]);

  // The second page fails: the first page's pushes went, and the log says so.
  const many = Array.from({ length: PAGE + 5 }, (_, i) => sub(`s${String(i).padStart(5, "0")}`));
  const later = await runTick(fakeStore(many, { due: "later" }).store, pushService().send, NOW);
  assert.equal(later.sent, PAGE);
  lines = await logged(() => tickAnswer(later, url, f));
  assert.deepEqual(lines, [`[push/tick] uchi_push_due failed: 57014 canceling statement due to statement timeout (after sending ${PAGE}, removing 0, 0 not sent)`]);
  assert.deepEqual(pings, [], "no ping");

  res = await tickAnswer(result({ sent: 3, removed: 1 }), url, f);
  assert.deepEqual(await res.json(), { sent: 3, removed: 1, failed: 0 });
  assert.deepEqual(pings, [url]);

  const warned = await logged(() => tickAnswer(result({ failed: 4 }), url, f));
  assert.deepEqual(warned, ["[push/tick] 4 not sent (sent 0, removed 0)"]);
  assert.equal(pings.length, 1, "every push failing: no ping");
});

test("push tick: the route refuses a wrong secret, and names (never shows) the settings it's missing", async () => {
  const { POST } = await import("../src/app/api/push/tick/route.ts");
  const keys = ["UCHI_CRON_SECRET", "VAPID_PRIVATE_KEY", "NEXT_PUBLIC_VAPID_PUBLIC_KEY", "VAPID_SUBJECT", "NEXT_PUBLIC_SUPABASE_URL", "SUPABASE_SECRET_KEY"];
  const kept = Object.fromEntries(keys.map((k) => [k, process.env[k]]));
  const call = (secret: string) => POST(new Request("https://u.app/api/push/tick", { method: "POST", headers: { "x-cron-secret": secret } }));
  // Made up here, not written out: a literal would look like a real key to the secrets scan.
  const cron = "x".repeat(24);
  try {
    for (const k of keys) delete process.env[k];
    process.env.UCHI_CRON_SECRET = cron;
    process.env.VAPID_PRIVATE_KEY = "private-value";
    assert.equal((await call("wrong")).status, 403);
    let res: Response | undefined;
    const lines = await logged(async () => (res = await call(cron)));
    assert.equal(res!.status, 503);
    assert.deepEqual(lines, ["[push/tick] not set up: missing NEXT_PUBLIC_VAPID_PUBLIC_KEY, VAPID_SUBJECT, NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SECRET_KEY"]);
    assert.equal(lines[0].includes("private-value"), false);
    delete process.env.UCHI_CRON_SECRET;
    assert.equal((await call("")).status, 403, "no secret set: nobody gets in, not even with an empty one");
  } finally {
    // Key by key: process.env itself stays Node's own object.
    for (const k of keys) {
      if (kept[k] === undefined) delete process.env[k];
      else process.env[k] = kept[k];
    }
  }
});
