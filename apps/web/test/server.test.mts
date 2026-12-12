import { assert, test } from "./t.mts";
import { gate, rateLimiter, readJson, refuse, sameSecret } from "../src/lib/server/guard.ts";

const post = (body: BodyInit | null, headers: Record<string, string> = {}) =>
  new Request("https://uchibatake.app/api/x", { method: "POST", body, headers: { host: "uchibatake.app", ...headers }, duplex: "half" } as RequestInit);

test("server: a body is read only if it's a JSON object no bigger than asked", async () => {
  assert.deepEqual(await readJson(post('{"key":"a"}'), 100), { key: "a" });
  assert.equal(await readJson(post("x".repeat(200)), 100), null, "too big");
  assert.equal(await readJson(post(JSON.stringify({ a: "x".repeat(200) }), { "content-length": "999999" }), 100), null, "says it's too big");
  // A body that doesn't say its size: reading stops once it's too big.
  const stream = new ReadableStream({ start(c) { for (let i = 0; i < 50; i++) c.enqueue(new TextEncoder().encode("xxxxxxxxxx")); c.close(); } });
  assert.equal(await readJson(post(stream), 100), null, "streamed, too big");
  assert.equal(await readJson(post("not json"), 100), null);
  assert.equal(await readJson(post("[1,2]"), 100), null, "an array isn't an object");
  assert.equal(await readJson(post("null"), 100), null);
  assert.equal(await readJson(post(null), 100), null, "no body");
});

test("server: only this app's pages get in, a few times per window, and a refusal is calm", async () => {
  assert.equal(gate(post("{}"), { origin: true })?.status, 403, "no origin");
  assert.equal(gate(post("{}", { origin: "https://elsewhere.example" }), { origin: true })?.status, 403);
  assert.equal(gate(post("{}", { origin: "https://uchibatake.app" }), { origin: true }), null);
  const limit = rateLimiter(2, 60_000);
  const from = { origin: "https://uchibatake.app", "x-forwarded-for": "1.2.3.4" };
  assert.equal(gate(post("{}", from), { origin: true, limit }), null);
  assert.equal(gate(post("{}", from), { origin: true, limit }), null);
  const third = gate(post("{}", from), { origin: true, limit });
  assert.equal(third?.status, 429);
  assert.deepEqual(await third!.json(), { problem: "slow-down" });
  assert.equal(gate(post("{}", { ...from, "x-forwarded-for": "5.6.7.8" }), { origin: true, limit }), null, "another address has its own count");
  const r = refuse("later", 503);
  assert.equal(r.headers.get("cache-control"), "no-store");
  assert.deepEqual(await r.json(), { problem: "later" });
});

test("server: secrets compare whole", () => {
  assert.equal(sameSecret("abc", "abc"), true);
  assert.equal(sameSecret("abc", "abd"), false);
  assert.equal(sameSecret("abc", "abcd"), false);
  assert.equal(sameSecret("", "abc"), false);
});

test("server: the photo check refuses other sites and oversized photos before anything else", async () => {
  process.env.GROQ_API_KEY = "test-only";
  const { POST } = await import("../src/app/api/diagnose/route.ts");
  assert.equal((await POST(post("{}"))).status, 403);
  const own = { origin: "https://uchibatake.app", "x-forwarded-for": "9.9.9.9" };
  const big = await POST(post(JSON.stringify({ cropId: "kale", image: "data:image/jpeg;base64," + "A".repeat(2_100_000) }), own));
  assert.equal(big.status, 400);
  assert.deepEqual(await big.json(), { problem: "bad-request" });
  delete process.env.GROQ_API_KEY;
});

test("server: the licence service runs only with two separate pairs, and no licence secret on a deployment", async () => {
  const { newKeyPair } = await import("@uchibatake/licence");
  const { licenceSetupProblem } = await import("../src/lib/server/licence.ts");
  const licence = await newKeyPair();
  const activation = await newKeyPair();
  const env = {
    NEXT_PUBLIC_LICENCE_PUBLIC_KEY: licence.publicKey,
    NEXT_PUBLIC_LICENCE_ACTIVATION_PUBLIC_KEY: activation.publicKey,
    LICENCE_ACTIVATION_SECRET_KEY: activation.secretKey,
    NEXT_PUBLIC_SUPABASE_URL: "https://x.supabase.co",
    SUPABASE_SECRET_KEY: "service",
  };
  assert.equal(await licenceSetupProblem(env), null);
  assert.equal(await licenceSetupProblem({ ...env, LICENCE_ACTIVATION_SECRET_KEY: undefined }), "missing");
  assert.equal(await licenceSetupProblem({ ...env, NEXT_PUBLIC_LICENCE_ACTIVATION_PUBLIC_KEY: undefined }), "missing");
  assert.equal(await licenceSetupProblem({ ...env, LICENCE_ACTIVATION_SECRET_KEY: licence.secretKey }), "activation-pair-mismatch", "a secret the app can't check");
  assert.equal(
    await licenceSetupProblem({ ...env, NEXT_PUBLIC_LICENCE_ACTIVATION_PUBLIC_KEY: licence.publicKey, LICENCE_ACTIVATION_SECRET_KEY: licence.secretKey }),
    "same-pair",
    "the licence pair used for activations too"
  );
  assert.equal(await licenceSetupProblem({ ...env, VERCEL: "1", LICENCE_SECRET_KEY: licence.secretKey }), "licence-secret-on-server");
  assert.equal(await licenceSetupProblem({ ...env, LICENCE_SECRET_KEY: licence.secretKey }), null, "locally it's kept for licence:issue");
});

test("server: the shared limit counts across instances by a keyed hash, and never shuts the route when Supabase can't answer", async () => {
  const { sharedLimiter, whoOf } = await import("../src/lib/server/rate.ts");
  const calls: Record<string, unknown>[] = [];
  let answer: { data: unknown; error: unknown } = { data: true, error: null };
  const db = { rpc: async (_fn: string, args: Record<string, unknown>) => (calls.push(args), answer) } as unknown as import("@supabase/supabase-js").SupabaseClient;
  const limit = sharedLimiter({ bucket: "diagnose", perWindow: 3, windowMs: 600_000 }, { db: () => db, secret: () => "server-secret" });
  const from = (ip: string) => post("{}", { origin: "https://uchibatake.app", "x-forwarded-for": ip });

  assert.equal(await limit(from("1.2.3.4")), null);
  assert.deepEqual(Object.keys(calls[0]).sort(), ["p_bucket", "p_limit", "p_who", "p_window_s"]);
  assert.equal(calls[0].p_window_s, 600);
  assert.ok(!JSON.stringify(calls).includes("1.2.3.4"), "the address itself never goes to the database");
  assert.equal(calls[0].p_who, await whoOf("1.2.3.4", "server-secret"));
  assert.notEqual(await whoOf("1.2.3.4", "another-secret"), calls[0].p_who, "the hash depends on the secret");

  answer = { data: false, error: null }; // another instance has used up this address's looks
  const over = await limit(from("1.2.3.4"));
  assert.equal(over?.status, 429);
  assert.deepEqual(await over!.json(), { problem: "slow-down" });

  answer = { data: null, error: { message: "function uchi_rate_hit does not exist" } };
  assert.equal(await limit(from("5.6.7.8")), null, "not set up yet: the per-instance limit decides");
  for (let i = 0; i < 2; i++) await limit(from("5.6.7.8"));
  assert.equal((await limit(from("5.6.7.8")))?.status, 429, "which still holds");

  const none = sharedLimiter({ bucket: "diagnose", perWindow: 3, windowMs: 600_000 }, { db: () => null, secret: () => undefined });
  assert.equal(await none(from("9.9.9.1")), null, "a fresh clone with no Supabase works");
});
