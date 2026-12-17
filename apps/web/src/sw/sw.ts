/// <reference lib="webworker" />
/*
 * Uchibatake's service worker (ADR-0002: written in TypeScript, bundled into public/sw.js by
 * scripts/build-sw.mjs; never edit public/sw.js). The whole app opens offline once installed.
 * - Install: every page of the app (one page per kind of screen: /plants/<id> is served
 *   /plants/item, see src/routes.ts) and the code, styles and fonts they use are kept for this
 *   build, following the code's own references to code loaded later. So a plant, space or page
 *   never opened before still opens offline.
 * - Pages: the network first; offline, the kept page for that kind of screen, or a calm note.
 * - The app's fixed files (/_next/static): from the kept copy first (they never change under
 *   the same name).
 * - Page data for in-app moves (?_rsc=…) isn't kept: offline, the move falls back to opening
 *   the page, which is kept.
 * - Nothing else is cached: not the weather (kept on the device by the app), not sign-in, not
 *   plant diagnosis, not other sites.
 * - The daily note while the app is closed: the same words and rules as the open app
 *   (@uchibatake/core/notes), from the phone's own field.
 * Each deploy registers a new worker (?build=…); the last build's caches go once it takes over.
 */
import { addDays, isoDate } from "@uchibatake/core/dates";
import { closedAppNote } from "@uchibatake/core/notes";
import type { Household, Notice, Planting, Settings, Task } from "@uchibatake/core/types";
import { pageFor } from "../routes";
import { HOUSEHOLDS_STORE, META_STORE, NOTES_SENT_KEY, NOTICES_STORE, OPEN_DUE_INDEX, PLANTINGS_STORE, SETTINGS_KEY, STATE_CACHE, STATE_URL, TASKS_STORE } from "./shared";

declare const self: ServiceWorkerGlobalScope;
/** Every page of the app, from the app folder at build time (scripts/build-sw.mjs). */
declare const __APP_PAGES__: string[];

const APP_PAGES: readonly string[] = __APP_PAGES__;
const BUILD = new URL(self.location.href).searchParams.get("build") || "dev";
const PAGES = `uchibatake-pages-${BUILD}`;
const STATIC = `uchibatake-static-${BUILD}`;
const BUILDS_URL = "/__sw-builds";

/** The fixed files a page uses: its scripts and styles, and the fonts it preloads (Link header). */
function assetsOf(html: string, linkHeader: string | null): string[] {
  const found = new Set<string>();
  for (const m of html.matchAll(/\/_next\/static\/[^"'\s)<>]+/g)) found.add(m[0].replace(/&amp;/g, "&"));
  for (const m of (linkHeader || "").matchAll(/<(\/_next\/static\/[^>]+)>/g)) found.add(m[1]);
  return [...found];
}

/** Offline, for a page that isn't kept on this phone yet: a calm note, never a loop. */
function notKept(): Response {
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Offline · Uchibatake</title><style>
body{margin:0;min-height:100dvh;display:flex;align-items:center;justify-content:center;background:#F4F0E6;color:#1F1C19;font:17px/1.6 system-ui,sans-serif}
@media (prefers-color-scheme:dark){body{background:#161412;color:#EAE4D6}a{color:#EAE4D6}}
main{max-width:340px;padding:32px}h1{font:400 28px/1.3 serif;margin:0 0 12px}a{color:#1F1C19;display:inline-block;min-height:44px;line-height:44px}
</style></head><body><main><h1>Not on this phone yet</h1>
<p>This page isn't saved here yet. Open Uchibatake once with a connection, and every screen is kept for next time.</p>
<p><a href="/">Back to your field</a></p></main></body></html>`;
  return new Response(html, { status: 503, headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" } });
}

self.addEventListener("install", (event) => {
  event.waitUntil(
    (async () => {
      const pages = await caches.open(PAGES);
      const statics = await caches.open(STATIC);
      const assets = new Set<string>(["/icons/icon-192.png", "/icons/icon-512.png"]);
      // One page at a time is plenty: this runs in the background on first visit. A page that
      // doesn't come is asked for once more; any still missing are kept when next opened online.
      const keep = async (path: string): Promise<boolean> => {
        try {
          const res = await fetch(path, { credentials: "same-origin" });
          // A page that sends you elsewhere would keep the other page's content under this address.
          if (!res.ok || res.redirected) return false;
          const html = await res.clone().text();
          await pages.put(path, res);
          assetsOf(html, res.headers.get("link")).forEach((a) => assets.add(a));
          return true;
        } catch {
          return false;
        }
      };
      const missed: string[] = [];
      for (const path of APP_PAGES) if (!(await keep(path))) missed.push(path);
      for (const path of missed) await keep(path);
      // Code a page loads later (the demo, the sensor reader, sign-in) isn't named in its HTML, only in
      // the code that loads it: follow the code files' references too, so it all opens offline.
      const queue = [...assets];
      const seen = new Set(queue);
      while (queue.length && seen.size < 800) {
        const batch = queue.splice(0, 8);
        await Promise.all(
          batch.map(async (a) => {
            let res = await statics.match(a);
            if (!res) {
              const fresh = await fetch(a).catch(() => null);
              if (!fresh?.ok) return;
              await statics.put(a, fresh.clone());
              res = fresh;
            }
            if (!a.endsWith(".js")) return;
            const text = await res.text().catch(() => "");
            for (const m of text.matchAll(/static\/(?:chunks|media)\/[A-Za-z0-9_.~-]+\.(?:js|css|woff2)/g)) {
              const next = `/_next/${m[0]}`;
              if (!seen.has(next)) {
                seen.add(next);
                queue.push(next);
              }
            }
          })
        );
      }
    })()
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      // Open tabs reload onto this build when it takes over. Until they have, they may still load code
      // they haven't used yet (the demo, sign-in), so the previous build's files stay; older ones go.
      const state = await caches.open(STATE_CACHE);
      const known: string[] = await state
        .match(BUILDS_URL)
        .then((r) => (r ? r.json() : []))
        .catch(() => []);
      const builds = [...known.filter((b) => b !== BUILD), BUILD].slice(-2);
      await state.put(BUILDS_URL, new Response(JSON.stringify(builds)));
      const keep = [PAGES, STATE_CACHE, ...builds.map((b) => `uchibatake-static-${b}`)];
      // (Also the shared file cache of earlier versions of this worker, which was never cleared.)
      for (const k of await caches.keys()) if (k.startsWith("uchibatake-") && !keep.includes(k)) await caches.delete(k);
      await self.clients.claim();
    })()
  );
});

// The page asks the waiting worker to take over (the "update ready" strip).
self.addEventListener("message", (event) => {
  if (event.data === "skip-waiting") void self.skipWaiting();
});

/**
 * A file the previous build kept (activate leaves its cache for tabs still open on it): those tabs
 * ask for that build's code, which this build's cache doesn't have and the server may no longer
 * serve.
 */
async function keptByEarlierBuild(req: Request): Promise<Response | undefined> {
  for (const name of await caches.keys()) {
    if (!name.startsWith("uchibatake-static-") || name === STATIC) continue;
    const hit = await (await caches.open(name)).match(req, { ignoreSearch: true });
    if (hit) return hit;
  }
  return undefined;
}

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith("/api/") || url.pathname.startsWith("/auth/") || url.pathname.startsWith("/ingest/")) return;

  if (url.pathname.startsWith("/_next/static/") || url.pathname.startsWith("/icons/")) {
    event.respondWith(
      caches.open(STATIC).then(async (c) => {
        const hit = await c.match(req, { ignoreSearch: true });
        if (hit) return hit;
        // Code files are named by their content, so one an earlier build kept is the same file: this
        // build keeps its own copy (the earlier cache goes at the next update). Icons aren't, so
        // they always come fresh.
        const earlier = url.pathname.startsWith("/_next/static/") ? await keptByEarlierBuild(req) : undefined;
        if (earlier) {
          void c.put(req, earlier.clone());
          return earlier;
        }
        const res = await fetch(req);
        if (res.ok) void c.put(req, res.clone());
        return res;
      })
    );
    return;
  }

  // Page data for in-app moves: the network only. Offline, Next opens the page instead (below).
  if (url.searchParams.has("_rsc") || req.headers.get("rsc")) return;

  if (req.mode !== "navigate") return;
  const kept = pageFor(url.pathname, APP_PAGES);
  // Pages: the network first (and the fresh copy kept); offline, the kept page for this kind of screen.
  event.respondWith(
    fetch(req)
      .then((res) => {
        if (res.ok && kept && !res.redirected) {
          const copy = res.clone();
          void caches.open(PAGES).then((c) => c.put(kept, copy));
        }
        return res;
      })
      .catch(async () => {
        const c = await caches.open(PAGES);
        // Only the page kept for this kind of screen. (Another page's HTML at this address made Next
        // ask for the right one, fail offline, and reload, round and round.)
        return (kept && (await c.match(kept))) || notKept();
      })
  );
});

/*
 * The daily note while the app is closed. The push carries nothing from the field; this reads
 * the phone's own field (IndexedDB) and writes the note with the same words and rules as the
 * open app: today's small jobs, and a frost line when tonight goes to 0° or below (today's
 * frost notice, or the forecast for the rough area the app already uses, from Open-Meteo).
 * A push must always show a note, so there's a gentle fallback.
 */
function idbOpen(name: string): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(name);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
    // A field that doesn't exist here: don't create it.
    req.onupgradeneeded = () => {
      req.transaction?.abort();
      reject(new Error("no field"));
    };
  });
}

function idbAll<T>(db: IDBDatabase, store: string): Promise<T[]> {
  return new Promise((resolve) => {
    if (!db.objectStoreNames.contains(store)) return resolve([]);
    const req = db.transaction(store).objectStore(store).getAll();
    req.onsuccess = () => resolve((req.result as T[]) || []);
    req.onerror = () => resolve([]);
  });
}

/** Rows whose `index` key is at most `upTo`; every row if the field is older than the index. */
function idbUpTo<T>(db: IDBDatabase, store: string, index: string, upTo: string): Promise<T[]> {
  return new Promise((resolve) => {
    if (!db.objectStoreNames.contains(store)) return resolve([]);
    const os = db.transaction(store).objectStore(store);
    const req = os.indexNames.contains(index) ? os.index(index).getAll(IDBKeyRange.upperBound(upTo)) : os.getAll();
    req.onsuccess = () => resolve((req.result as T[]) || []);
    req.onerror = () => resolve([]);
  });
}

function idbPut(db: IDBDatabase, store: string, value: unknown): Promise<void> {
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(store, "readwrite");
      tx.objectStore(store).put(value);
      tx.oncomplete = tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

type MetaRow = { key: string; value: unknown };

async function dailyNote() {
  const state = (await caches
    .open(STATE_CACHE)
    .then((c) => c.match(STATE_URL))
    .then((r) => (r ? r.json() : null))
    .catch(() => null)) as { db?: string } | null;
  if (!state?.db) return null;
  const db = await idbOpen(state.db).catch(() => null);
  if (!db) return null;
  try {
    const today = isoDate(new Date());
    const [tasks, notices, households, plantings, meta] = await Promise.all([
      // Only open jobs due this coming week: the note never looks further, and done ones don't count.
      idbUpTo<Task>(db, TASKS_STORE, OPEN_DUE_INDEX, addDays(today, 6)),
      idbAll<Notice>(db, NOTICES_STORE),
      idbAll<Household>(db, HOUSEHOLDS_STORE),
      idbAll<Planting>(db, PLANTINGS_STORE),
      idbAll<MetaRow>(db, META_STORE),
    ]);
    const settings = (meta.find((m) => m.key === SETTINGS_KEY)?.value ?? {}) as Partial<Settings>;
    const frostWarnings = settings.frostWarnings !== false;
    // Tonight's low from the forecast, only when it could matter: no frost notice yet, and something growing.
    let lowTonight: number | null = null;
    const hasNotice = notices.some((n) => !n.deleted_at && n.kind === "frost" && n.for_date === today && n.low !== null);
    if (frostWarnings && !hasNotice && plantings.some((p) => !p.deleted_at && p.status === "growing")) {
      const h = households.find((x) => !x.deleted_at);
      if (h?.area) {
        const url = `https://api.open-meteo.com/v1/forecast?latitude=${h.area.lat}&longitude=${h.area.lon}&daily=temperature_2m_min&timezone=auto&forecast_days=2`;
        const f = (await fetch(url)
          .then((r) => (r.ok ? r.json() : null))
          .catch(() => null)) as { daily?: { temperature_2m_min?: number[] } } | null;
        const tonight = f?.daily?.temperature_2m_min?.[1];
        if (typeof tonight === "number") lowTonight = tonight;
      }
    }
    const note = closedAppNote({ tasks, notices, today, units: settings.units === "F" ? "F" : "C", frostWarnings, lowTonight, weekly: typeof settings.noteWeekday === "number" });
    // The app won't send today's daily note again; its evening frost warning (jobs before dark) still comes.
    const sent = (meta.find((m) => m.key === NOTES_SENT_KEY)?.value ?? {}) as Record<string, string>;
    await idbPut(db, META_STORE, { key: NOTES_SENT_KEY, value: { ...sent, daily: today } });
    return note;
  } finally {
    db.close();
  }
}

self.addEventListener("push", (event) => {
  event.waitUntil(
    dailyNote()
      .catch(() => null)
      .then((note) => {
        const n = note || { title: "Uchibatake", body: "A look at today's field.", url: "/" };
        // The same tag as the in-app daily note, so it replaces rather than repeats.
        return self.registration.showNotification(n.title, { body: n.body, tag: "daily", icon: "/icons/icon-192.png", badge: "/icons/icon-192.png", data: { url: n.url } });
      })
  );
});

// A tap on a note opens the app where it points.
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const to: string = (event.notification.data && event.notification.data.url) || "/";
  event.waitUntil(
    self.clients.matchAll({ type: "window" }).then((wins) => {
      const open = wins.find((w) => new URL(w.url).origin === self.location.origin) as WindowClient | undefined;
      if (open) return open.focus().then((w) => w && w.navigate(to));
      return self.clients.openWindow(to);
    })
  );
});
