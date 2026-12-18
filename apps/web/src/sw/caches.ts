/*
 * The service worker's cache rules, apart from its events so they can be tested
 * (test/sw-caches.test.mts). Each deploy is a build with its own caches: its pages and its fixed
 * files. When a build takes over, the one before it keeps its fixed files (tabs still open on it
 * may load code they haven't used yet); anything older goes.
 */

/** The slice of CacheStorage these need. */
export interface CacheStore {
  keys(): Promise<string[]>;
  open(name: string): Promise<{ match(req: Request, opts?: { ignoreSearch?: boolean }): Promise<Response | undefined> }>;
}

export const staticCache = (build: string) => `uchibatake-static-${build}`;
export const pagesCache = (build: string) => `uchibatake-pages-${build}`;

/** The builds whose fixed files stay: the one before this, and this one. `known` is what was kept, if anything. */
export function keptBuilds(known: unknown, build: string): string[] {
  const before = Array.isArray(known) ? known.filter((b): b is string => typeof b === "string" && b !== build) : [];
  return [...before, build].slice(-2);
}

/** The app's caches to delete when `build` takes over: every one of ours not kept. */
export function cachesToDrop(names: string[], build: string, builds: string[], stateCache: string): string[] {
  const keep = new Set([pagesCache(build), stateCache, ...builds.map(staticCache)]);
  return names.filter((n) => n.startsWith("uchibatake-") && !keep.has(n));
}

/**
 * A fixed file an earlier build kept: tabs still open on that build ask for its code, which this
 * build's cache doesn't have and the server may no longer serve.
 */
export async function keptByEarlierBuild(caches: CacheStore, build: string, req: Request): Promise<Response | undefined> {
  for (const name of await caches.keys()) {
    if (!name.startsWith("uchibatake-static-") || name === staticCache(build)) continue;
    const hit = await (await caches.open(name)).match(req, { ignoreSearch: true });
    if (hit) return hit;
  }
  return undefined;
}
