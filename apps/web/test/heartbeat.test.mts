import { assert, test } from "./t.mts";
import { heartbeat, ranWell } from "../src/lib/server/heartbeat.ts";

test("heartbeat: only a good run pings; a database write failing, or every push failing, doesn't", () => {
  assert.equal(ranWell({ sent: 0, failed: 0, dbError: null }), true, "a quiet run (nobody due) is a good run");
  assert.equal(ranWell({ sent: 40, failed: 2, dbError: null }), true, "a few push services failing");
  assert.equal(ranWell({ sent: 0, failed: 12, dbError: null }), false, "every push failed (e.g. wrong VAPID keys)");
  assert.equal(ranWell({ sent: 10, failed: 0, dbError: "42501 permission denied" }), false, "a database write failed");
});

/** console.warn's lines while f runs. */
async function warnings(f: () => Promise<unknown>): Promise<string[]> {
  const warn = console.warn;
  const logged: string[] = [];
  console.warn = (m: string) => logged.push(m);
  try {
    await f();
  } finally {
    console.warn = warn;
  }
  return logged;
}

test("heartbeat: one GET to an https check URL; nothing without one; trouble is logged without the URL, never thrown", async () => {
  const calls: string[] = [];
  const answer = (status: number) => (async (url: string) => (calls.push(url), new Response("", { status }))) as typeof fetch;
  assert.equal(await heartbeat(undefined, answer(200)), false);
  assert.equal(await heartbeat("  ", answer(200)), false);
  assert.deepEqual(await warnings(() => heartbeat("http://hc-ping.com/abc", answer(200))), ["[push/tick] PUSH_HEARTBEAT_URL is set but isn't an https address; no heartbeat sent"]);
  assert.deepEqual(calls, [], "plain http isn't used");
  assert.equal(await heartbeat(" https://hc-ping.com/abc\n", answer(200)), true, "a pasted value with spaces works");
  assert.deepEqual(calls, ["https://hc-ping.com/abc"]);
  const logs = [
    ...(await warnings(() => heartbeat("https://hc-ping.com/abc", answer(404)))),
    ...(await warnings(() => heartbeat("https://hc-ping.com/abc", (async () => Promise.reject(new TypeError("fetch failed"))) as typeof fetch))),
  ];
  assert.equal(logs.length, 2, "a check that's gone, and one that doesn't answer");
  assert.ok(logs[0].includes("404"));
  assert.equal(logs.some((l) => l.includes("hc-ping")), false, "the URL isn't logged");
});
