import "fake-indexeddb/auto";
import { assert, test } from "./t.mts";
import { FieldDB } from "../src/lib/data/db.ts";
import { seedDemo } from "../src/lib/demo/seed.ts";
import { exportField } from "../src/lib/export.ts";
import { unzip } from "../src/lib/unzip.ts";
import { forgetOwnKey, getOwnKey, OWN_KEY, saveOwnKey } from "../src/lib/own-key.ts";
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
      assert.equal(await saveOwnKey(db, KEY), "wrong-key");
      assert.equal(calls[0].url, "https://openrouter.ai/api/v1/key");
      assert.equal(new Headers(calls[0].init?.headers).get("authorization"), `Bearer ${KEY}`);
      assert.equal(await saveOwnKey(db, "short"), "wrong-key", "not even sent");
      assert.equal(calls.length, 1);
    }
  );
  assert.equal(await getOwnKey(db), null);
  await withFetch(
    () => {
      throw new TypeError("Failed to fetch");
    },
    async () => assert.equal(await saveOwnKey(db, KEY), "not-now")
  );
  await withFetch(
    () => Response.json({ data: {} }),
    async () => assert.equal(await saveOwnKey(db, `  ${KEY}\n`), "saved")
  );
  assert.deepEqual(await getOwnKey(db), { provider: "openrouter", key: KEY });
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
  const own = { provider: "openrouter" as const, key: KEY };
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
