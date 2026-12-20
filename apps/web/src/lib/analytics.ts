import type { PostHog } from "posthog-js";
import { offlineMode } from "./offline-mode";

/*
 * Analytics and feature flags (PostHog, EU cloud, through our own /ingest
 * path). Chosen with the owner: ask first, named events only.
 *
 * - Until the family says yes, nothing is recorded and nothing is kept on the
 *   device for analytics: capturing is off and PostHog's memory is in-page
 *   only. Feature flags still load (they decide which features show), with a
 *   random id that isn't kept.
 * - After yes: page views and page leaves (how long a page was open, how far
 *   down it was read) and the short list of named events in this app
 *   (EVENTS), with kinds and counts only: never names, notes, photos, places,
 *   readings or account details. Something going wrong is one of them
 *   (app_error: a screen, the whole app, or something in the background; the
 *   error's type, never its message or stack).
 *   No autocapture, no session replay, no surveys, no heatmaps. The family is
 *   never identified.
 * - Roughly where (PostHog's GeoIP: the country and nearest city of the
 *   connection, for where Uchibatake is used) only after a yes to a question
 *   that says so (SCOPE). A yes from before the question said it keeps its
 *   events place-free ($geoip_disable), and is asked once more.
 * - Addresses are cleaned before sending: no query strings or fragments
 *   (invite codes, sign-in links), and ids in paths become ":id".
 * - Without NEXT_PUBLIC_POSTHOG_KEY, all of this is off and nothing is asked.
 *
 * Offline-first: posthog-js isn't part of the app's pages. It's fetched only
 * once it's needed (after a yes, or when a screen reads a flag), so a phone
 * that said no, or is offline, never loads it. Flag values (only the values,
 * no id) are kept on the device, so flags still apply with no connection.
 */

const ANALYTICS_KEY = process.env.NEXT_PUBLIC_POSTHOG_KEY ?? "";
export const ANALYTICS_ON = !!ANALYTICS_KEY;

export type Consent = "yes" | "no" | null;
const CONSENT_KEY = "uchibatake-analytics";
/**
 * What a yes was given to. Kept beside it when the question named the country and nearest city
 * (ConsentNote, Settings); a yes without it was given before, when the answer was "never your places".
 */
const SCOPE_KEY = "uchibatake-analytics-scope";
const SCOPE = "with-rough-place";

/** The named events (and their only properties). */
interface Events {
  space_added: { type: string };
  plant_added: { start_method: string; own_plant: boolean };
  job_done: { source: string };
  harvest_logged: { unit: string };
  journal_written: { kind: string; with_photos: boolean };
  reading_added: { source: string };
  sensor_added: { kind: string; via: string };
  shelter_saved: { protections: number; indoors: boolean };
  onboarding_finished: Record<string, never>;
  sharing_turned_on: Record<string, never>;
  field_exported: Record<string, never>;
  demo_opened: { from: "landing" | "app" };
  landing_cta: { cta: string };
  pricing_changed: { region: string; billing: string };
  faq_opened: { question: number };
  /** Something went wrong: the kind of error only (never its message or where in the code), the server's id for it, and whether a screen, the whole app or something in the background failed. */
  app_error: { error: string; digest: string | null; where: ErrorWhere };
}

/** A screen couldn't be shown (app/error.tsx), nor the whole app (global-error.tsx), or something failed with no screen to catch it (a sync run, a promise nobody waited for). */
export type ErrorWhere = "screen" | "whole_app" | "background";

/** Error types worth telling apart; any other name (a library may set one from anything) is sent as "Error". */
const KNOWN_ERRORS = new Set([
  "TypeError", "RangeError", "ReferenceError", "SyntaxError", "URIError", "EvalError", "AggregateError",
  "ChunkLoadError", "AbortError", "TimeoutError", "NetworkError", "NotFoundError", "SecurityError", "InvalidStateError",
  "QuotaExceededError", "DataError", "DataCloneError", "UnknownError", "VersionError", "ConstraintError",
  "DatabaseClosedError", "OpenFailedError", "MissingAPIError", "UpgradeError", "BulkError", "ModifyError",
]);

/** What an app_error says: the error's type ("TypeError", "ChunkLoadError"), never its message, which can hold the family's own words. Anything may be thrown, null included. */
export function errorKind(e: unknown, where: ErrorWhere): Events["app_error"] {
  const o = e && typeof e === "object" ? (e as { name?: unknown; digest?: unknown }) : {};
  const name = typeof o.name === "string" && KNOWN_ERRORS.has(o.name) ? o.name : "Error";
  // The server's id for an error on its side: an opaque number, to find it in the server's own log.
  const digest = typeof o.digest === "string" && /^[A-Za-z0-9]{1,32}$/.test(o.digest) ? o.digest : null;
  return { error: name, digest, where };
}

const reported = new Set<string>();
/**
 * Each kind of error once per visit, wherever it shows (a retry that fails again, or one error reaching
 * both a screen and the window, is counted once); only after a yes, and an error from before the yes
 * doesn't hold its kind back.
 */
export function reportError(e: unknown, where: ErrorWhere): void {
  if (!on() || readConsent() !== "yes") return;
  const kind = errorKind(e, where);
  const key = `${kind.error}:${kind.digest}`;
  if (reported.has(key)) return;
  reported.add(key);
  track("app_error", kind);
}

/** A connection that failed (offline, a slow network): normal for an app that works offline, not a fault in it. */
const NO_CONNECTION = /failed to fetch|load failed|networkerror|network request failed|network connection was lost/i;

/**
 * Whether an error no screen caught is a fault in the app: a real Error, and not an abort (a fetch the
 * app stopped on purpose), a timeout or a failed connection. An ErrorEvent with no error ("Script
 * error." from another site's script, the browser's ResizeObserver note) isn't one.
 */
export function isOwnError(e: unknown): boolean {
  if (!(e instanceof Error)) return false;
  if (e.name === "AbortError" || e.name === "TimeoutError" || e.name === "NetworkError") return false;
  return !(e.name === "TypeError" && NO_CONNECTION.test(e.message));
}

/** A script error from the app's own files (or the page itself), not from an extension's (chrome-extension://…) or another site's. */
export const fromThisApp = (filename: string | undefined, origin: string): boolean => !filename || filename.startsWith(origin + "/");

/** From instrumentation-client: errors that reach the window with no screen to catch them, while online. Off again with the returned function. */
export function watchBackgroundErrors(): () => void {
  const onError = (ev: ErrorEvent) => {
    if (navigator.onLine && fromThisApp(ev.filename, location.origin) && isOwnError(ev.error)) reportError(ev.error, "background");
  };
  const onRejection = (ev: PromiseRejectionEvent) => {
    if (navigator.onLine && isOwnError(ev.reason)) reportError(ev.reason, "background");
  };
  window.addEventListener("error", onError);
  window.addEventListener("unhandledrejection", onRejection);
  return () => {
    window.removeEventListener("error", onError);
    window.removeEventListener("unhandledrejection", onRejection);
  };
}

const listeners = new Set<() => void>();

export function readConsent(): Consent {
  try {
    const v = localStorage.getItem(CONSENT_KEY);
    return v === "yes" || v === "no" ? v : null;
  } catch {
    return null;
  }
}

/** The yes covers the rough place too: given to the question that said so. */
const scoped = (): boolean => {
  try {
    return localStorage.getItem(SCOPE_KEY) === SCOPE;
  } catch {
    return false;
  }
};

/** Roughly where may be worked out (PostHog's GeoIP): only with a yes to the question that said so. */
export const placeAllowed = (): boolean => readConsent() === "yes" && scoped();

/** Whether to ask: never answered, or a yes given before the question named the rough place (asked once more). */
export function readAsk(): boolean {
  const c = readConsent();
  return c === null || (c === "yes" && !scoped());
}

export function subscribeConsent(l: () => void): () => void {
  listeners.add(l);
  // An answer given in another tab (or the installed app) applies here too.
  const onStorage = (e: StorageEvent) => {
    if (e.key !== CONSENT_KEY && e.key !== SCOPE_KEY) return;
    const c = readConsent();
    if (c) applyConsent(c);
    l();
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(l);
    window.removeEventListener("storage", onStorage);
  };
}

/** Ids and tokens in a path: UUIDs, long hex (invite codes), the demo's and rules' ids, anything encoded. */
const IDISH = /^[0-9a-f]{8}-[0-9a-f]{4}-|^[0-9a-f]{16,}$|^[A-Za-z0-9_-]{24,}$|^demo-|^rule[:|]|^sensor\||[:|%]/i;
/** "https://x/plants/3f2…?code=…#a" → "https://x/plants/:id"; everything after /join/ goes too. Non-addresses ("$direct") stay. */
export function cleanUrl(raw: unknown): unknown {
  if (typeof raw !== "string" || !raw || !/^(https?:\/\/|\/)/i.test(raw)) return raw;
  try {
    const u = new URL(raw, "https://placeholder.invalid");
    const segs = u.pathname.split("/");
    const join = segs.indexOf("join");
    const path = segs.map((seg, i) => (seg && ((join >= 0 && i > join) || IDISH.test(seg)) ? ":id" : seg)).join("/");
    return raw.startsWith("/") ? path : `${u.origin}${path}`;
  } catch {
    return null;
  }
}

/** Every address-like property PostHog adds ($current_url, $session_entry_url, $initial_referrer…), at any depth. */
const URL_PROP = /(url|referrer|pathname)$/i;
const cleanAll = (o: unknown, depth = 0): void => {
  if (!o || typeof o !== "object" || depth > 6) return;
  const rec = o as Record<string, unknown>;
  for (const k of Object.keys(rec)) {
    if (URL_PROP.test(k) && typeof rec[k] === "string") rec[k] = cleanUrl(rec[k]);
    else cleanAll(rec[k], depth + 1);
  }
};

/**
 * Every event, just before it goes ($pageleave too: only its addresses change, as on every event):
 * addresses cleaned, and roughly where worked out from the connection (PostHog's GeoIP, for the map of
 * where it's used) only when the yes covers it (`place`); otherwise no place at all.
 */
export function prepareEvent<E extends { properties: Record<string, unknown>; $set?: unknown; $set_once?: unknown }>(event: E | null, place = false): E | null {
  if (!event) return event;
  cleanAll(event.properties);
  cleanAll(event.$set_once);
  cleanAll(event.$set);
  const props = { ...event.properties };
  if (place) delete props.$geoip_disable;
  else props.$geoip_disable = true;
  event.properties = props;
  return event;
}

type Mode = "demo" | "guest" | "account" | "site";

/** Analytics and flags at all: a key in this build, and not Offline mode (the one-time licence: no analytics, ever). */
const on = () => ANALYTICS_ON && !offlineMode();

/** Offline mode switched on in this visit: stop at once, and forget this browser's random id. */
export function stopAnalytics(): void {
  if (!ph) return;
  ph.opt_out_capturing();
  ph.set_config({ persistence: "memory" });
  ph.reset();
}
let mode: Mode | null = null;
let loading: Promise<PostHog | null> | null = null;
let ph: PostHog | null = null;

/** Fetches and starts PostHog once, in the mode the family chose. Null without a key, or if it can't load (offline). */
function load(): Promise<PostHog | null> {
  if (!on() || typeof window === "undefined") return Promise.resolve(null);
  loading ??= import("posthog-js")
    .then(({ default: posthog }) => {
      const yes = readConsent() === "yes";
      posthog.init(ANALYTICS_KEY, {
        api_host: "/ingest",
        ui_host: "https://eu.posthog.com",
        // Page views on each move between screens, and page leaves with them (how long a page was open, how
        // far down it was read): PostHog's default for this, named so it isn't turned off by accident.
        capture_pageview: "history_change",
        capture_pageleave: "if_capture_pageview",
        autocapture: false,
        capture_dead_clicks: false,
        capture_exceptions: false,
        // No page-speed or network timings: named events only (and their payloads carry full addresses).
        capture_performance: false,
        disable_session_recording: true,
        disable_surveys: true,
        enable_heatmaps: false,
        person_profiles: "identified_only",
        respect_dnt: true,
        persistence: yes ? "localStorage+cookie" : "memory",
        opt_out_capturing_by_default: !yes,
        // Asked at each event, so a yes given (or taken back) in this visit applies at once.
        before_send: (event) => prepareEvent(event, placeAllowed()),
      });
      if (mode) posthog.register({ mode });
      // Keep each answer about flags on the device, for next time (and offline).
      posthog.onFeatureFlags((_keys, variants, context) => {
        // A failed fetch (offline) says nothing new: keep what's known.
        if (context?.errorsLoading) return;
        saveFlags(variants as Record<string, string | boolean>);
      });
      ph = posthog;
      // Events from while it was loading (or couldn't).
      for (const [name, props] of queue.splice(0)) if (readConsent() === "yes") posthog.capture(name, props);
      return posthog;
    })
    .catch(() => {
      // Offline, or blocked: try again next time something needs it.
      loading = null;
      return null;
    });
  return loading;
}

/** From instrumentation-client: loads PostHog at start only for someone who already said yes. */
export function startAnalytics(): void {
  if (readConsent() === "yes") void load();
}

/** The family's answer: yes starts recording (and keeps a random id here); no stops it and forgets the id. */
function applyConsent(c: Exclude<Consent, null>): void {
  if (c === "yes") {
    void load().then((p) => {
      // The answer may have changed to no while it loaded.
      if (!p || readConsent() !== "yes") return;
      p.set_config({ persistence: "localStorage+cookie" });
      p.opt_in_capturing();
      if (mode) p.register({ mode });
    });
  } else if (!ph && loading) {
    // Still loading: apply the no once it's there.
    void loading.then((p) => p && readConsent() === "no" && applyConsent("no"));
  } else if (ph) {
    ph.opt_out_capturing();
    ph.set_config({ persistence: "memory" });
    // Forget the id (and what was registered with it); flags come back for the new random one.
    ph.reset();
    ph.reloadFeatureFlags();
    if (mode) ph.register({ mode });
  }
}

/** Applies the answer here (another tab may have given it) and tells the screens. */
export function setConsent(c: Exclude<Consent, null>): void {
  try {
    localStorage.setItem(CONSENT_KEY, c);
    // Every place that asks now names the rough place, so a yes covers it; a no takes it back too.
    if (c === "yes") localStorage.setItem(SCOPE_KEY, SCOPE);
    else localStorage.removeItem(SCOPE_KEY);
  } catch {
    // Storage blocked: the choice holds for this visit.
  }
  applyConsent(c);
  listeners.forEach((l) => l());
}

/** Events waiting for PostHog to load (offline, or the first moments); a few, in memory only. */
const queue: [string, Record<string, unknown> | undefined][] = [];

/** Records a named event (only after yes; otherwise nothing is loaded or sent). */
export function track<E extends keyof Events>(name: E, props?: Events[E]): void {
  if (!on() || readConsent() !== "yes") return;
  if (ph) return void ph.capture(name, props as Record<string, unknown> | undefined);
  if (queue.length < 50) queue.push([name, props as Record<string, unknown> | undefined]);
  void load();
}

/** Who is using it, in kind only ("demo", "guest", "account", "site"): sent with every event. */
export function setMode(m: Mode): void {
  mode = m;
  ph?.register({ mode: m });
}

// ── Feature flags ───────────────────────────────────────────────────────────

const FLAGS_KEY = "uchibatake-flags";
const flagListeners = new Set<() => void>();
let flags: Record<string, string | boolean> | null = null;

function cachedFlags(): Record<string, string | boolean> {
  if (flags) return flags;
  try {
    flags = JSON.parse(localStorage.getItem(FLAGS_KEY) ?? "{}") ?? {};
  } catch {
    flags = {};
  }
  return flags!;
}

function saveFlags(next: Record<string, string | boolean>) {
  // A flag known before and missing now was turned off (or removed): known false, not unknown.
  const off = Object.fromEntries(Object.keys(cachedFlags()).filter((k) => !(k in next)).map((k) => [k, false]));
  flags = { ...off, ...next };
  try {
    localStorage.setItem(FLAGS_KEY, JSON.stringify(flags));
  } catch {
    // Storage blocked: they hold for this visit.
  }
  flagListeners.forEach((l) => l());
}

/** A feature flag: its last known value (kept on the device, so offline too), or undefined if never known. */
export function flagEnabled(key: string): boolean | undefined {
  // Offline mode: never asked, so every flag is at its built-in default.
  if (!on()) return undefined;
  const v = cachedFlags()[key];
  return v === undefined ? undefined : !!v;
}

/** Subscribing (a screen reading a flag) fetches PostHog if needed, so the flags get refreshed. */
export function subscribeFlags(l: () => void): () => void {
  if (!on()) return () => undefined;
  flagListeners.add(l);
  // Another tab (or the installed app) fetched newer values.
  const onStorage = (e: StorageEvent) => {
    if (e.key !== FLAGS_KEY) return;
    flags = null;
    l();
  };
  window.addEventListener("storage", onStorage);
  void load();
  return () => {
    flagListeners.delete(l);
    window.removeEventListener("storage", onStorage);
  };
}
