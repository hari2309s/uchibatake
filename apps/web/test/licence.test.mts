import { issueActivation, issueLicence, newKeyPair, newLicenceId, seatHash } from "@uchibatake/licence";
import { assert, test } from "./t.mts";

/*
 * The licence on a phone (lib/licence.ts), against a pretend server that signs with test keys.
 * The browser bits it uses (window, localStorage, fetch) are stood in for here.
 */

// The two pairs (docs/adr/0004): licence keys are signed with one, activations with the other.
const keys = await newKeyPair();
const activationKeys = await newKeyPair();
process.env.NEXT_PUBLIC_LICENCE_PUBLIC_KEY = keys.publicKey;
process.env.NEXT_PUBLIC_LICENCE_ACTIVATION_PUBLIC_KEY = activationKeys.publicKey;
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
const { deviceId } = await import("../src/lib/sensors/device.ts");

const licence = { id: newLicenceId(), product: "offline" as const, seats: 5, issued: "2026-12-05" };
const key = await issueLicence(licence, keys.secretKey);
/** The server: signs an activation for whatever seat asks (like /api/licence/activate with a free seat). */
const server = (over?: Reply) => async (url: string, body: { key?: string; seat?: string } | null): Promise<Reply> => {
  if (over) return over;
  if (url.startsWith("/api/licence/status")) return { status: 200, body: { refunded: false } };
  return { status: 200, body: { activation: await issueActivation({ lic: licence.id, seat: body!.seat!, at: "2026-12-05" }, activationKeys.secretKey) } };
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
  const other = await issueActivation({ lic: licence.id, seat: await seatHash("someone-elses-phone", licence.id), at: "2026-12-05" }, activationKeys.secretKey);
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

/** Puts a licence record on this phone as if it had been there all along (the remembered check cleared). */
function keep(record: object) {
  L.forgetLicence();
  store.set("uchibatake-licence", JSON.stringify(record));
}
/** This phone's seat, from its id as the app makes it. */
const mySeat = () => seatHash(deviceId(), licence.id);

test("licence: an activation signed with the licence pair doesn't count (the pairs are kept apart)", async () => {
  fresh();
  const seat = await mySeat();
  const byLicencePair = await issueActivation({ lic: licence.id, seat, at: "2026-12-05" }, keys.secretKey);
  reply = async () => ({ status: 200, body: { activation: byLicencePair } });
  assert.deepEqual(await L.activate(key), { ok: false, problem: "later" });
  assert.equal(offlineMode(), false, "nothing kept");
  keep({ key, activation: byLicencePair });
  assert.equal((await L.licenceState()).kind, "invalid");
});

test("licence: after the activation pair changes, this phone asks for a new one by itself, online, once a day", async () => {
  fresh();
  const seat = await mySeat();
  const old = await newKeyPair();
  keep({ key, activation: await issueActivation({ lic: licence.id, seat, at: "2026-12-05" }, old.secretKey), checkedAt: Date.now() });
  assert.equal((await L.licenceState()).kind, "invalid");
  assert.equal(offlineMode(), true, "services stay off meanwhile");
  online = false;
  await L.renewActivation();
  assert.equal(asked.length, 0, "not while offline");
  online = true;
  reply = async (url, body) => {
    assert.equal(body?.seat, seat, "the same seat: no phone counted twice");
    assert.equal(body?.key, key);
    return server()(url, body);
  };
  await L.renewActivation();
  assert.deepEqual(asked, ["/api/licence/activate"]);
  assert.equal((await L.licenceState()).kind, "active");
  // A failed renewal waits a day before trying again.
  keep({ key, activation: await issueActivation({ lic: licence.id, seat, at: "2026-12-05" }, old.secretKey), checkedAt: Date.now() });
  asked.length = 0;
  reply = async () => ({ status: 503, body: { problem: "later" } });
  const t0 = Date.now();
  await L.renewActivation(t0);
  await L.renewActivation(t0 + 3_600_000);
  assert.equal(asked.length, 1, "not again within the day");
  reply = server();
  await L.renewActivation(t0 + 25 * 3_600_000);
  assert.equal(asked.length, 2);
  assert.equal((await L.licenceState()).kind, "active");
});

test("licence: a copied activation, or a key that isn't ours, never asks by itself", async () => {
  fresh();
  reply = server();
  keep({ key, activation: await issueActivation({ lic: licence.id, seat: await seatHash("someone-elses-phone", licence.id), at: "2026-12-05" }, activationKeys.secretKey) });
  await L.renewActivation();
  const other = await newKeyPair();
  keep({ key: await issueLicence(licence, other.secretKey), activation: await issueActivation({ lic: licence.id, seat: await mySeat(), at: "2026-12-05" }, other.secretKey) });
  await L.renewActivation();
  assert.equal(asked.length, 0, "a copied seat takes no new one; a stranger's key goes nowhere");
});

test("licence: a renewal that hears the licence was refunded turns Offline mode off", async () => {
  fresh();
  keep({ key, activation: await issueActivation({ lic: licence.id, seat: await mySeat(), at: "2026-12-05" }, (await newKeyPair()).secretKey) });
  reply = async () => ({ status: 409, body: { problem: "refunded" } });
  await L.renewActivation();
  assert.equal(offlineMode(), false);
});

test("licence: a dropped connection doesn't hold a renewal back a day, and two at once ask once", async () => {
  fresh();
  const old = await newKeyPair();
  keep({ key, activation: await issueActivation({ lic: licence.id, seat: await mySeat(), at: "2026-12-05" }, old.secretKey), checkedAt: Date.now() });
  reply = async () => "offline"; // online by the phone's word, but the request never gets there
  await L.renewActivation();
  assert.equal(asked.length, 1);
  reply = server();
  await Promise.all([L.renewActivation(), L.renewActivation()]);
  assert.equal(asked.length, 2, "tried again at once, and only once for both");
  assert.equal((await L.licenceState()).kind, "active");
});

test("licence: Offline mode holds even in a build that can't check licences (services stay off for a paying phone)", async () => {
  fresh();
  reply = server();
  await L.activate(key);
  const kept = process.env.NEXT_PUBLIC_LICENCE_ACTIVATION_PUBLIC_KEY;
  delete process.env.NEXT_PUBLIC_LICENCE_ACTIVATION_PUBLIC_KEY;
  try {
    assert.equal(offlineMode(), true);
  } finally {
    process.env.NEXT_PUBLIC_LICENCE_ACTIVATION_PUBLIC_KEY = kept;
  }
});

test("licence: the saved key is plain text with the key, its link and what it's for, and nothing about this phone", async () => {
  fresh();
  const text = L.licenceKeyText(key, { v: 1, ...licence }, "https://uchibatake.app");
  const lines = text.split("\n");
  assert.equal(lines[3], key, "the key on a line of its own");
  assert.ok(lines.includes(`https://uchibatake.app/licence#${key}`), "the link that switches it on");
  assert.ok(text.includes("For up to 5 phones in your household. Bought 5 December 2026."));
  assert.equal(L.licenceKeyText(key, { v: 1, ...licence, seats: 1 }, "https://x").includes("1 phone in"), true);
  reply = server();
  await L.activate(key);
  assert.ok(!text.includes(store.get("uchibatake-device")!), "not this phone's id");
  // A licence that doesn't check out here isn't offered for saving.
  keep({ key, activation: "nonsense" });
  assert.equal(await L.saveLicenceKey(), false);
});

test("licence: taking it off frees this phone's seat when online, and forgets it here either way", async () => {
  fresh();
  reply = server();
  await L.activate(key);
  asked.length = 0;
  let sent: { key?: string; seat?: string } | null = null;
  reply = async (url, body) => {
    sent = body;
    return url === "/api/licence/release" ? { status: 200, body: { freed: true } } : "offline";
  };
  assert.equal(await L.takeOffLicence(), "freed");
  assert.deepEqual(asked, ["/api/licence/release"]);
  assert.deepEqual(sent, { key, seat: await mySeat() }, "the key and this phone's seat, nothing else");
  assert.equal(offlineMode(), false);
  assert.equal((await L.licenceState()).kind, "none");

  // No connection, or the server can't say: forgotten here, and the seat still counts.
  for (const [isOnline, answer] of [[false, null], [true, "offline"], [true, { status: 503, body: { problem: "later" } }]] as const) {
    fresh();
    reply = server();
    await L.activate(key);
    asked.length = 0;
    online = isOnline;
    reply = async () => answer ?? "offline";
    assert.equal(await L.takeOffLicence(), "kept");
    assert.equal(asked.length, isOnline ? 1 : 0);
    assert.equal(offlineMode(), false);
    online = true;
  }
});
