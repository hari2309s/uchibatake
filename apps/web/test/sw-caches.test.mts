import { assert, test } from "./t.mts";
import { cachesToDrop, keptBuilds, keptByEarlierBuild, type CacheStore } from "../src/sw/caches.ts";
import { STATE_CACHE } from "../src/sw/shared.ts";

/** Caches in memory: name → address (without its query) → body. */
function store(caches: Record<string, Record<string, string>>): CacheStore {
  return {
    keys: async () => Object.keys(caches),
    open: async (name) => ({
      match: async (req, opts) => {
        const u = new URL(req.url);
        const key = opts?.ignoreSearch ? u.origin + u.pathname : u.href;
        const body = caches[name]?.[key];
        return body === undefined ? undefined : new Response(body);
      },
    }),
  };
}

test("worker caches: the build before this one keeps its files; older builds go", () => {
  assert.deepEqual(keptBuilds([], "b1"), ["b1"], "the first build");
  assert.deepEqual(keptBuilds(["b1"], "b2"), ["b1", "b2"]);
  assert.deepEqual(keptBuilds(["b1", "b2"], "b3"), ["b2", "b3"], "b1 goes");
  assert.deepEqual(keptBuilds(["b1", "b2"], "b2"), ["b1", "b2"], "the same build again changes nothing");
  assert.deepEqual(keptBuilds("not a list", "b2"), ["b2"], "a spoiled list is ignored, not trusted");
  assert.deepEqual(keptBuilds([1, null, "b1"], "b2"), ["b1", "b2"]);
});

test("worker caches: what goes when a build takes over", () => {
  const names = ["uchibatake-pages-b1", "uchibatake-pages-b2", "uchibatake-static-b0", "uchibatake-static-b1", "uchibatake-static-b2", STATE_CACHE, "uchibatake-files", "someone-elses-cache"];
  assert.deepEqual(cachesToDrop(names, "b2", ["b1", "b2"], STATE_CACHE).sort(), ["uchibatake-files", "uchibatake-pages-b1", "uchibatake-static-b0"].sort());
  assert.ok(!cachesToDrop(names, "b2", ["b1", "b2"], STATE_CACHE).includes("someone-elses-cache"), "only the app's own caches");
});

test("worker caches: a file only the build before kept is found there; this build's own cache isn't searched again", async () => {
  const js = "https://app.example/_next/static/chunks/a1b2.js";
  const caches = store({
    "uchibatake-static-b1": { [js]: "old build's chunk" },
    "uchibatake-static-b2": {},
    "uchibatake-pages-b1": { [js]: "not a fixed-file cache" },
  });
  const hit = await keptByEarlierBuild(caches, "b2", new Request(`${js}?dpl=x`));
  assert.equal(await hit?.text(), "old build's chunk", "found, ignoring the query");
  assert.equal(await keptByEarlierBuild(caches, "b2", new Request("https://app.example/_next/static/chunks/zzz.js")), undefined, "a file nobody kept");
  assert.equal(await keptByEarlierBuild(store({ "uchibatake-static-b2": { [js]: "mine" } }), "b2", new Request(js)), undefined, "not from this build's own cache");
});
