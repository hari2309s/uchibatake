import { issueActivation, issueLicence, newKeyPair, newLicenceId, seatHash } from "@uchibatake/licence";
import { assert, test } from "./t.mts";

/*
 * The licence on a phone (lib/licence.ts), against a pretend server that signs with test keys.
 * The browser bits it uses (window, localStorage, fetch) are stood in for here.
 */

const keys = await newKeyPair();
process.env.NEXT_PUBLIC_LICENCE_PUBLIC_KEY = keys.publicKey;
const store = new Map<string, string>();
const g = globalThis as unknown as Record<string, unknown>;
g.window = { addEventListener() {}, removeEventListener() {} };
g.localStorage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) };
// Node has its own navigator (read-only): only whether it's online is stood in for.
let online = true;
Object.defineProperty(globalThis.navigator, "onLine", { get: () => online, configurable: true });

type Reply = { status: number; body: unknown } | "offline";
let reply: (url: string, body: { key?: string; seat?: string } | null) => Promise<Reply> = async () => "offline";
const asked: string[] = [];
g.fetch = async (url: string, init?: { body?: string }) => {
  asked.push(url);
  const r = await reply(url, init?.body ? JSON.parse(init.body) : null);
  if (r === "offline") throw new TypeError("Failed to fetch");
  return { ok: r.status < 300, status: r.status, json: async () => r.body };
};

const L = await import("../src/lib/licence.ts");
const { offlineMode } = await import("../src/lib/offline-mode.ts");

const licence = { id: newLicenceId(), product: "offline" as const, seats: 5, issued: "2026-12-05" };
const key = await issueLicence(licence, keys.secretKey);
/** The server: signs an activation for whatever seat asks (like /api/licence/activate with a free seat). */
const server = (over?: Reply) => async (url: string, body: { key?: string; seat?: string } | null): Promise<Reply> => {
  if (over) return over;
  if (url.startsWith("/api/licence/status")) return { status: 200, body: { refunded: false } };
  return { status: 200, body: { activation: await issueActivation({ lic: licence.id, seat: body!.seat!, at: "2026-12-05" }, keys.secretKey) } };
};

const fresh = () => {
  store.clear();
  L.forgetLicence();
  asked.length = 0;
};

test("licence: switching it on (once, online) turns Offline mode on, and it checks out with no server", async () => {
  fresh();
  assert.equal(offlineMode(), false);
  reply = server();
  const r = await L.activate(`  here it is: https://x.app/licence#${key}\n`);
  assert.deepEqual(r, { ok: true, licence: { v: 1, ...licence } });
  assert.equal(offlineMode(), true);
  reply = async () => "offline";
  assert.deepEqual(await L.licenceState(), { kind: "active", licence: { v: 1, ...licence } });
  // What the server was sent: the key and a seat, never the phone's own id.
  const phone = store.get("uchibatake-device")!;
  assert.ok(phone);
  assert.ok(!JSON.stringify([...asked]).includes(phone));
});

test("licence: each problem comes back as its reason, and nothing is kept", async () => {
  for (const [over, problem] of [
    [{ status: 409, body: { problem: "full" } }, "full"],
    [{ status: 409, body: { problem: "refunded" } }, "refunded"],
    [{ status: 409, body: { problem: "unknown" } }, "unknown"],
    [{ status: 503, body: { problem: "later" } }, "later"],
    ["offline", "offline"],
  ] as const) {
    fresh();
    reply = server(over);
    const r = await L.activate(key);
    assert.equal(r.ok, false);
    assert.equal((r as { problem: string }).problem, problem);
    if (problem === "full") assert.equal((r as { seats?: number }).seats, 5, "says how many phones it's for");
    assert.equal(offlineMode(), false);
  }
  fresh();
  assert.deepEqual(await L.activate("UCHI1-not.a-key"), { ok: false, problem: "key" });
  assert.equal(asked.length, 0, "a key that isn't ours never leaves the phone");
});

test("licence: an activation copied from another phone doesn't check out here", async () => {
  fresh();
  const other = await issueActivation({ lic: licence.id, seat: await seatHash("someone-elses-phone", licence.id), at: "2026-12-05" }, keys.secretKey);
  store.set("uchibatake-licence", JSON.stringify({ key, activation: other }));
  L.forgetLicence(); // clears the remembered check…
  store.set("uchibatake-licence", JSON.stringify({ key, activation: other })); // …then the copied record
  assert.equal((await L.licenceState()).kind, "invalid");
});

test("licence: the refund check runs at most weekly, online only, and a refund turns Offline mode off", async () => {
  fresh();
  reply = server();
  await L.activate(key);
  asked.length = 0;
  await L.refundCheck();
  assert.equal(asked.length, 0, "checked at activation: not again this week");
  const week = 7 * 24 * 3_600_000;
  online = false;
  await L.refundCheck(Date.now() + week + 1);
  assert.equal(asked.length, 0, "not while offline");
  online = true;
  reply = async (url) => (url.startsWith("/api/licence/status") ? { status: 200, body: { refunded: true } } : "offline");
  await L.refundCheck(Date.now() + week + 1);
  assert.deepEqual(asked, [`/api/licence/status?id=${encodeURIComponent(licence.id)}`], "only the licence id");
  assert.equal(offlineMode(), false);
  assert.equal((await L.licenceState()).kind, "refunded");
});

test("licence: a failed refund check changes nothing", async () => {
  fresh();
  reply = server();
  await L.activate(key);
  reply = async () => "offline";
  await L.refundCheck(Date.now() + 8 * 24 * 3_600_000);
  assert.equal(offlineMode(), true);
  assert.equal((await L.licenceState()).kind, "active");
});
