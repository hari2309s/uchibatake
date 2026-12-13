import "fake-indexeddb/auto";
import { assert, test } from "./t.mts";
import { FieldDB } from "../src/lib/data/db.ts";
import { seedDemo } from "../src/lib/demo/seed.ts";
import { exportField } from "../src/lib/export.ts";
import { unzip } from "../src/lib/unzip.ts";
import { askWithOwnKey, chooseModel, forgetOwnKey, getOwnKey, OWN_KEY, saveOwnKey, setOwnModel } from "../src/lib/own-key.ts";
import { diagnose } from "../src/lib/diagnose.ts";
import { cropById } from "@uchibatake/content";

const KEY = "sk-or-v1-test-key-0123456789";
let n = 0;
async function demo() {
  const db = new FieldDB(`own-key-${++n}`);
  await seedDemo(db, new Date(2026, 10, 23, 9, 0));
  return db;
}

/** Runs with a stand-in fetch that records every call, then puts the real one back. */
async function withFetch(answer: (url: string, init?: RequestInit) => Response | Promise<Response>, body: (calls: { url: string; init?: RequestInit }[]) => Promise<void>) {
  const real = globalThis.fetch;
  const calls: { url: string; init?: RequestInit }[] = [];
  globalThis.fetch = (async (url: string, init?: RequestInit) => {
    calls.push({ url: String(url), init });
    return answer(String(url), init);
  }) as typeof fetch;
  try {
    await body(calls);
  } finally {
    globalThis.fetch = real;
  }
}

test("own key: a key OpenRouter doesn't know isn't kept; a real one is, and can be removed", async () => {
  const db = await demo();
  await withFetch(
    () => new Response("{}", { status: 401 }),
    async (calls) => {
      assert.equal(await saveOwnKey(db, "openrouter", KEY), "wrong-key");
      assert.equal(calls[0].url, "https://openrouter.ai/api/v1/key");
      assert.equal(new Headers(calls[0].init?.headers).get("authorization"), `Bearer ${KEY}`);
      assert.equal(await saveOwnKey(db, "openrouter", "short"), "wrong-key", "not even sent");
      assert.equal(calls.length, 1);
    }
  );
  assert.equal(await getOwnKey(db), null);
  await withFetch(
    () => {
      throw new TypeError("Failed to fetch");
    },
    async () => assert.equal(await saveOwnKey(db, "openrouter", KEY), "not-now")
  );
  // OpenRouter's list says which models take images; only those are offered.
  const list = { data: [{ id: "text/only", architecture: { input_modalities: ["text"] } }, { id: "google/gemma-3-27b-it:free", architecture: { input_modalities: ["text", "image"] } }, { id: "other/vision", architecture: { input_modalities: ["image", "text"] } }] };
  await withFetch(
    (url) => (url.endsWith("/models") ? Response.json(list) : Response.json({ data: {} })),
    async () => assert.equal(await saveOwnKey(db, "openrouter", `  ${KEY}\n`), "saved")
  );
  assert.deepEqual(await getOwnKey(db), { provider: "openrouter", key: KEY, model: "google/gemma-3-27b-it:free" });
  await setOwnModel(db, "other/vision");
  assert.equal((await getOwnKey(db))!.model, "other/vision");
  await forgetOwnKey(db);
  assert.equal(await getOwnKey(db), null);
});

test("own key: never in Export my field (nor a family file)", async () => {
  const db = await demo();
  await db.meta.put({ key: OWN_KEY, value: { provider: "openrouter", key: KEY } });
  for (const forFamily of [false, true]) {
    const files = await unzip(await exportField(db, { forFamily }));
    for (const [name, bytes] of files!) assert.ok(!new TextDecoder().decode(bytes).includes(KEY), `${name} (forFamily: ${forFamily})`);
  }
});

test("own key: the photo goes straight to OpenRouter with the family's key, never to our server (there is none for it)", async () => {
  const kale = cropById("kale")!;
  const [first, second] = kale.problems!;
  const own = { provider: "openrouter" as const, key: KEY, model: "google/gemma-3-27b-it:free" };
  await withFetch(
    () => Response.json({ choices: [{ message: { content: JSON.stringify({ likely: first.id, also: [second.id, "made-up"], seen: "x" }) } }] }),
    async (calls) => {
      const d = await diagnose("kale", ["holes"], "data:image/jpeg;base64,AAAA", own);
      assert.equal(calls.length, 1);
      assert.equal(calls[0].url, "https://openrouter.ai/api/v1/chat/completions");
      assert.equal(new Headers(calls[0].init?.headers).get("authorization"), `Bearer ${KEY}`);
      assert.equal(d.by, "photo");
      assert.equal(d.likely?.id, first.id);
      assert.deepEqual(d.also.map((p) => p.id), [second.id]);
      assert.equal(d.seen, null, "the model's own words aren't shown");
    }
  );
  // OpenRouter says no (a spent key): the rules answer, and our server still isn't asked.
  await withFetch(
    () => new Response("{}", { status: 402 }),
    async (calls) => {
      const d = await diagnose("kale", ["holes"], "data:image/jpeg;base64,AAAA", own);
      assert.equal(d.by, "symptoms");
      assert.deepEqual(calls.map((c) => c.url), ["https://openrouter.ai/api/v1/chat/completions"]);
    }
  );
  // Without a key: the rules, on the phone. Nothing is asked of anyone (we run no AI).
  await withFetch(
    () => Response.json({ likely: first.id, also: [], seen: null }),
    async (calls) => {
      const d = await diagnose("kale", ["holes"], "data:image/jpeg;base64,AAAA", null);
      assert.equal(d.by, "symptoms");
      assert.equal(calls.length, 0);
    }
  );
});

test("own AI: a key saved before models could be chosen still works, with OpenRouter's free model", async () => {
  const db = await demo();
  await db.meta.put({ key: OWN_KEY, value: { provider: "openrouter", key: KEY } });
  assert.deepEqual(await getOwnKey(db), { provider: "openrouter", key: KEY, model: "google/gemma-3-27b-it:free" });
  await db.meta.put({ key: OWN_KEY, value: { provider: "not-a-provider", key: KEY } });
  assert.equal(await getOwnKey(db), null);
});

test("own AI: the model to start with is the first preferred one the account has, else its first", () => {
  assert.equal(chooseModel("openai", ["gpt-x", "gpt-4.1-mini", "gpt-4o-mini"]), "gpt-4.1-mini");
  assert.equal(chooseModel("openai", ["gpt-x"]), "gpt-x");
  assert.equal(chooseModel("ollama", ["llama3:8b", "gemma3:12b"]), "gemma3:12b", "Ollama's tags count");
  assert.equal(chooseModel("groq", []), null);
});

test("own AI: Ollama on the family's computer, with no key; a computer that doesn't answer says so", async () => {
  const db = await demo();
  await withFetch(
    () => {
      throw new TypeError("Failed to fetch");
    },
    async () => assert.equal(await saveOwnKey(db, "ollama", "", "http://localhost:11434"), "no-ollama")
  );
  await withFetch(
    (url) => (url === "http://pc.local:11434/api/tags" ? Response.json({ models: [{ name: "llama3:8b" }, { name: "gemma3:4b" }] }) : new Response("", { status: 404 })),
    async () => assert.equal(await saveOwnKey(db, "ollama", "ignored", "http://pc.local:11434/"), "saved")
  );
  const own = (await getOwnKey(db))!;
  assert.deepEqual(own, { provider: "ollama", key: "", model: "gemma3:4b", url: "http://pc.local:11434" });
  const kale = cropById("kale")!;
  await withFetch(
    () => Response.json({ choices: [{ message: { content: JSON.stringify({ likely: kale.problems![0].id, also: [] }) } }] }),
    async (calls) => {
      const a = await askWithOwnKey(own, kale.name, kale.problems!, [], "data:image/jpeg;base64,AAAA");
      assert.equal(a?.likely, kale.problems![0].id);
      assert.equal(calls[0].url, "http://pc.local:11434/v1/chat/completions");
      assert.equal(new Headers(calls[0].init?.headers).get("authorization"), null, "no key goes anywhere");
    }
  );
});

test("own AI: OpenAI's newer models get max_completion_tokens and no temperature", async () => {
  const kale = cropById("kale")!;
  await withFetch(
    () => Response.json({ choices: [{ message: { content: "{}" } }] }),
    async (calls) => {
      await askWithOwnKey({ provider: "openai", key: KEY, model: "gpt-x" }, kale.name, kale.problems!, [], "data:image/jpeg;base64,AAAA");
      const body = JSON.parse(String(calls[0].init?.body));
      assert.equal(calls[0].url, "https://api.openai.com/v1/chat/completions");
      assert.equal(body.temperature, undefined);
      assert.ok(body.max_completion_tokens > 0);
      assert.equal(body.max_tokens, undefined);
    }
  );
});

test("own AI: Anthropic through its SDK, from the phone, with the family's key; a refusal is no answer", async () => {
  const kale = cropById("kale")!;
  const id = kale.problems![0].id;
  const reply = (stop: string, text: string) =>
    Response.json({ id: "msg_1", type: "message", role: "assistant", model: "claude-opus-5-5", content: [{ type: "text", text }], stop_reason: stop, stop_sequence: null, usage: { input_tokens: 1, output_tokens: 1 } });
  await withFetch(
    () => reply("end_turn", JSON.stringify({ likely: id, also: [] })),
    async (calls) => {
      const a = await askWithOwnKey({ provider: "anthropic", key: KEY, model: "claude-opus-5-5" }, kale.name, kale.problems!, ["holes"], "data:image/jpeg;base64,AAAA");
      assert.equal(a?.likely, id);
      assert.equal(calls[0].url, "https://api.anthropic.com/v1/messages");
      const h = new Headers(calls[0].init?.headers);
      assert.equal(h.get("authorization"), `Bearer ${KEY}`);
      assert.equal(h.get("anthropic-dangerous-direct-browser-access"), "true");
      const body = JSON.parse(String(calls[0].init?.body));
      assert.equal(body.messages[0].content[0].source.media_type, "image/jpeg");
      assert.equal(body.messages[0].content[0].source.data, "AAAA");
    }
  );
  await withFetch(
    () => reply("refusal", JSON.stringify({ likely: id, also: [] })),
    async () => assert.equal(await askWithOwnKey({ provider: "anthropic", key: KEY, model: "claude-opus-5-5" }, kale.name, kale.problems!, [], "data:image/jpeg;base64,AAAA"), null)
  );
});
