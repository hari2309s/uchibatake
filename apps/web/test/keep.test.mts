import { assert, test } from "./t.mts";

/*
 * Asking the browser to keep the field (lib/keep.ts), with the browser's storage stood in for.
 * Each case puts its own stand-ins in place and puts back what was there (other test files
 * stand in for localStorage too, and every file's cases run in one process).
 */

const { askToKeep, isKept, ASK_EVERY_MS } = await import("../src/lib/keep.ts");

type Browser = { persisted: boolean; grants: boolean; asks: number; fails?: boolean };

const g = globalThis as Record<string, unknown>;
/** A case with this file's stand-ins, and whatever was there before put back after. */
function kase(name: string, fn: () => Promise<void>) {
  test(name, async () => {
    const before = { localStorage: g.localStorage, storage: Object.getOwnPropertyDescriptor(globalThis.navigator, "storage") };
    try {
      await fn();
    } finally {
      g.localStorage = before.localStorage;
      if (before.storage) Object.defineProperty(globalThis.navigator, "storage", before.storage);
      else delete (globalThis.navigator as unknown as Record<string, unknown>).storage;
    }
  });
}

function browser(b: Partial<Browser> = {}, opts: { api?: boolean } = {}): Browser {
  const state: Browser = { persisted: false, grants: false, asks: 0, ...b };
  const store = new Map<string, string>();
  g.localStorage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
    removeItem: (k: string) => void store.delete(k),
  };
  const storage =
    opts.api === false
      ? undefined
      : {
          persisted: async () => {
            if (state.fails) throw new Error("no");
            return state.persisted;
          },
          persist: async () => {
            state.asks++;
            state.persisted = state.grants;
            return state.grants;
          },
        };
  Object.defineProperty(globalThis.navigator, "storage", { value: storage, configurable: true });
  return state;
}

kase("keep: a browser that already keeps the field isn't asked", async () => {
  const b = browser({ persisted: true });
  assert.equal(await askToKeep(), "kept");
  assert.equal(b.asks, 0);
  assert.equal(await isKept(), "kept");
});

kase("keep: asked the first time; a yes is kept", async () => {
  const b = browser({ grants: true });
  assert.equal(await isKept(), "not-kept", "checking never asks");
  assert.equal(b.asks, 0);
  assert.equal(await askToKeep(), "kept");
  assert.equal(b.asks, 1);
});

kase("keep: after a no, asked again only after a week, or when it matters (installed)", async () => {
  const b = browser({ grants: false });
  const t0 = 1_000_000_000_000;
  assert.equal(await askToKeep({ now: t0 }), "not-kept");
  assert.equal(await askToKeep({ now: t0 + 2 * 24 * 3_600_000 }), "not-kept");
  assert.equal(b.asks, 1, "not again within the week");
  assert.equal(await askToKeep({ now: t0 + 2 * 24 * 3_600_000, force: true }), "not-kept");
  assert.equal(b.asks, 2, "installing asks again");
  b.grants = true;
  assert.equal(await askToKeep({ now: t0 + 2 * 24 * 3_600_000 + ASK_EVERY_MS }), "kept");
  assert.equal(b.asks, 3, "a week later");
});

kase("keep: a browser that can't say is left alone, and nothing throws", async () => {
  browser({}, { api: false });
  assert.equal(await askToKeep(), "unknown");
  assert.equal(await isKept(), "unknown");
  const b = browser({ fails: true });
  assert.equal(await askToKeep(), "unknown");
  assert.equal(await isKept(), "unknown");
  assert.equal(b.asks, 0);
});
