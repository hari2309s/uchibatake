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

test("security headers: scripts only from here, never framed, no eval outside development", async () => {
  const { contentSecurityPolicy, securityHeaders } = await import("../src/security-headers.ts");
  const prod = contentSecurityPolicy({ dev: false });
  assert.ok(prod.includes("script-src 'self' 'unsafe-inline'"), "scripts from this site (and Next's own inline ones)");
  assert.ok(!prod.includes("unsafe-eval"), "no eval in production");
  for (const d of ["frame-ancestors 'none'", "object-src 'none'", "base-uri 'none'", "form-action 'self'"]) assert.ok(prod.includes(d), d);
  assert.ok(!/script-src[^;]*https:/.test(prod), "no script from another site");
  assert.ok(prod.includes("http://[::1]:*") && !/connect-src[^;]* http: /.test(prod), "plain http only to this computer (Ollama), IPv6 too");
  assert.ok(!prod.includes("vercel.live"), "no preview toolbar in production");
  assert.ok(contentSecurityPolicy({ dev: true }).includes("'unsafe-eval'"), "development's tools need eval");
  assert.ok(contentSecurityPolicy({ dev: false, preview: true }).includes("frame-src https://vercel.live"), "a preview shows Vercel's comments toolbar");
  const names = securityHeaders({ dev: false }).map((h) => h.key);
  for (const n of ["Content-Security-Policy", "X-Frame-Options", "X-Content-Type-Options", "Referrer-Policy", "Permissions-Policy", "Strict-Transport-Security"]) assert.ok(names.includes(n), n);
});
