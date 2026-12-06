/*
 * Uchibatake's service worker: the whole app opens offline once installed.
 * - Install: every page of the app (one page per kind of screen: /plants/<id> is served
 *   /plants/item, see next.config.ts) and the code, styles and fonts they use are kept
 *   for this build. So a plant, space or page never opened before still opens offline.
 * - Pages: the network first; offline, the kept page for that kind of screen.
 * - The app's fixed files (/_next/static): from the kept copy first (they never change
 *   under the same name); code loaded later (the demo, sign-in) is kept when first used.
 * - Page data for in-app moves (?_rsc=…) isn't kept: offline, the move falls back to
 *   opening the page, which is kept. (Its address changes on every request, so keeping
 *   it only filled the cache.)
 * - Nothing else is cached: not the weather (kept on the device by the app), not
 *   sign-in, not plant diagnosis, not other sites.
 * Each deploy registers a new worker (?build=…); the last build's caches go once it takes over.
 */
const BUILD = new URL(self.location.href).searchParams.get("build") || "dev";
const PAGES = `uchibatake-pages-${BUILD}`;
const STATIC = `uchibatake-static-${BUILD}`;

/** Every page of the app, as served (kept in step with the app folder: test/offline.test.mts checks). */
const APP_PAGES = [
  "/", "/welcome", "/privacy", "/licence", "/sign-in", "/sign-in/sent", "/join",
  "/start/where", "/start/sun", "/start/location", "/start/family", "/start/experience", "/start/plan",
  "/add", "/family", "/grow", "/grow/setup", "/journal", "/journal/new", "/journal/seeds", "/journal/year",
  "/profile", "/recipes", "/reminders", "/sensors", "/sensors/new", "/settings", "/spaces", "/spaces/new", "/week", "/year",
  "/add/item/start", "/add/item/steps", "/add/item/where", "/crops/item", "/crops/item/how-to/item",
  "/journal/item", "/journal/item/edit", "/kid/item", "/notice/item",
  "/plants/item", "/plants/item/check", "/plants/item/edit", "/plants/item/end", "/plants/item/lost", "/plants/item/timeline",
  "/recipes/item", "/spaces/item", "/spaces/item/feed", "/spaces/item/grow", "/spaces/item/sheltered", "/spaces/item/winter-salads",
  "/today/item",
];

/** The same rewrites as next.config.ts: which kept page serves an address. */
const ITEM_ROUTES = [
  [/^\/add\/[^/]+\/(start|steps|where)$/, (m) => `/add/item/${m[1]}`],
  [/^\/crops\/[^/]+\/how-to\/[^/]+$/, () => "/crops/item/how-to/item"],
  [/^\/crops\/[^/]+$/, () => "/crops/item"],
  [/^\/journal\/(?!new$|seeds$|year$)[^/]+\/edit$/, () => "/journal/item/edit"],
  [/^\/journal\/(?!new$|seeds$|year$)[^/]+$/, () => "/journal/item"],
  [/^\/kid\/[^/]+$/, () => "/kid/item"],
  [/^\/notice\/[^/]+$/, () => "/notice/item"],
  [/^\/plants\/[^/]+\/(check|edit|end|lost|timeline)$/, (m) => `/plants/item/${m[1]}`],
  [/^\/plants\/[^/]+$/, () => "/plants/item"],
  [/^\/recipes\/[^/]+$/, () => "/recipes/item"],
  [/^\/spaces\/(?!new$)[^/]+\/(feed|grow|sheltered|winter-salads)$/, (m) => `/spaces/item/${m[1]}`],
  [/^\/spaces\/(?!new$)[^/]+$/, () => "/spaces/item"],
  [/^\/today\/[^/]+$/, () => "/today/item"],
];

/** The kept page for an address: its own, or the one page for its kind of screen. */
function pageFor(pathname) {
  const path = pathname.length > 1 ? pathname.replace(/\/+$/, "") : pathname;
  if (APP_PAGES.includes(path)) return path;
  for (const [re, to] of ITEM_ROUTES) {
    const m = path.match(re);
    if (m) return to(m);
  }
  return null;
}

/** The fixed files a page uses: its scripts and styles, and the fonts it preloads (Link header). */
function assetsOf(html, linkHeader) {
  const found = new Set();
  for (const m of html.matchAll(/\/_next\/static\/[^"'\s)<>]+/g)) found.add(m[0].replace(/&amp;/g, "&"));
  for (const m of (linkHeader || "").matchAll(/<(\/_next\/static\/[^>]+)>/g)) found.add(m[1]);
  return [...found];
}

/** Offline, for a page that isn't kept on this phone yet: a calm note, never a loop. */
function notKept() {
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
      const assets = new Set(["/icons/icon-192.png", "/icons/icon-512.png"]);
      // One page at a time is plenty: this runs in the background on first visit. A page that
      // doesn't come is asked for once more; any still missing are kept when next opened online.
      const keep = async (path) => {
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
      const missed = [];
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
      const state = await caches.open("uchibatake-state");
      const known = await state.match("/__sw-builds").then((r) => (r ? r.json() : [])).catch(() => []);
      const builds = [...known.filter((b) => b !== BUILD), BUILD].slice(-2);
      await state.put("/__sw-builds", new Response(JSON.stringify(builds)));
      const keep = [PAGES, "uchibatake-state", ...builds.map((b) => `uchibatake-static-${b}`)];
      // (Also the shared file cache of earlier versions of this worker, which was never cleared.)
      for (const k of await caches.keys()) if (k.startsWith("uchibatake-") && !keep.includes(k)) await caches.delete(k);
      await self.clients.claim();
    })()
  );
});

// The page asks the waiting worker to take over (the "update ready" strip).
self.addEventListener("message", (event) => {
  if (event.data === "skip-waiting") self.skipWaiting();
});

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
        const res = await fetch(req);
        if (res.ok) c.put(req, res.clone());
        return res;
      })
    );
    return;
  }

  // Page data for in-app moves: the network only. Offline, Next opens the page instead (below).
  if (url.searchParams.has("_rsc") || req.headers.get("rsc")) return;

  if (req.mode !== "navigate") return;
  const kept = pageFor(url.pathname);
  // Pages: the network first (and the fresh copy kept); offline, the kept page for this kind of screen.
  event.respondWith(
    fetch(req)
      .then((res) => {
        if (res.ok && kept && !res.redirected) {
          const copy = res.clone();
          caches.open(PAGES).then((c) => c.put(kept, copy));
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
 * The daily note while the app is closed. The push carries nothing from the
 * field; this reads the phone's own field (IndexedDB) and writes the note:
 * today's small jobs, and a frost line when tonight goes to 0° or below
 * (today's frost notice, or the forecast for the rough area the app already
 * uses, from Open-Meteo). A push must always show a note, so there's a
 * gentle fallback.
 */
function idbOpen(name) {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(name);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
    // A field that doesn't exist here: don't create it.
    req.onupgradeneeded = () => {
      req.transaction.abort();
      reject(new Error("no field"));
    };
  });
}
function idbAll(db, store) {
  return new Promise((resolve) => {
    if (!db.objectStoreNames.contains(store)) return resolve([]);
    const req = db.transaction(store).objectStore(store).getAll();
    req.onsuccess = () => resolve(req.result || []);
    req.onerror = () => resolve([]);
  });
}
function idbPut(db, store, value) {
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
const pad = (n) => String(n).padStart(2, "0");
const isoDay = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const deg = (c, units) => `${String(Math.round(units === "F" ? (c * 9) / 5 + 32 : c)).replace("-", "\u2212")}°`;

async function dailyNote() {
  const state = await caches.open("uchibatake-state").then((c) => c.match("/__sw-state")).then((r) => (r ? r.json() : null)).catch(() => null);
  if (!state || !state.db) return null;
  const db = await idbOpen(state.db).catch(() => null);
  if (!db) return null;
  try {
    const today = isoDay(new Date());
    const [tasks, notices, households, plantings, meta] = await Promise.all(["tasks", "notices", "households", "plantings", "meta"].map((s) => idbAll(db, s)));
    const settings = (meta.find((m) => m.key === "settings") || {}).value || {};
    const units = settings.units === "F" ? "F" : "C";
    // The same jobs Home shows today (not done, not skipped, due or snoozed to today or before).
    const open = tasks.filter((t) => !t.deleted_at && !t.skipped_at && !t.done_at && ((t.snoozed_until && t.snoozed_until > t.due_on ? t.snoozed_until : t.due_on) <= today));
    // Frost: today's notice, or tonight's forecast low when something is growing.
    let low = null;
    const notice = notices.find((n) => !n.deleted_at && n.kind === "frost" && n.for_date === today);
    const frostOn = settings.frostWarnings !== false;
    if (frostOn && notice && notice.low !== null) low = notice.low;
    else if (frostOn && plantings.some((p) => !p.deleted_at && p.status === "growing")) {
      const h = households.find((x) => !x.deleted_at);
      if (h && h.area) {
        const url = `https://api.open-meteo.com/v1/forecast?latitude=${h.area.lat}&longitude=${h.area.lon}&daily=temperature_2m_min&timezone=auto&forecast_days=2`;
        const f = await fetch(url).then((r) => (r.ok ? r.json() : null)).catch(() => null);
        const tonight = f && f.daily && f.daily.temperature_2m_min ? f.daily.temperature_2m_min[1] : null;
        if (typeof tonight === "number" && tonight <= 0) low = tonight;
      }
    }
    const jobs = open.length === 0 ? "Nothing to do today. The field is resting." : open.length === 1 ? `One small thing: ${open[0].title.charAt(0).toLowerCase()}${open[0].title.slice(1)}.` : `${open.length} small things today. No rush.`;
    const note = low !== null && low <= 0 ? { title: "Frost tonight", body: `Down to ${deg(low, units)}. ${jobs}`, url: notice ? `/notice/${notice.id}` : "/" } : { title: "Today in the field", body: jobs, url: "/" };
    // The app won't send today's daily note again; its evening frost warning (jobs before dark) still comes.
    const sent = (meta.find((m) => m.key === "notesSent") || {}).value || {};
    await idbPut(db, "meta", { key: "notesSent", value: { ...sent, daily: today } });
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
  const to = (event.notification.data && event.notification.data.url) || "/";
  event.waitUntil(
    self.clients.matchAll({ type: "window" }).then((wins) => {
      const open = wins.find((w) => new URL(w.url).origin === self.location.origin);
      if (open) return open.focus().then((w) => w && w.navigate(to));
      return self.clients.openWindow(to);
    })
  );
});
