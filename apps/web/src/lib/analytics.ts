import posthog from "posthog-js";

/*
 * Analytics and feature flags (PostHog, EU cloud, through our own /ingest
 * path). Chosen with the owner: ask first, named events only.
 *
 * - Until the family says yes, nothing is recorded and nothing is kept on the
 *   device for analytics: capturing is off and PostHog's memory is in-page
 *   only. Feature flags still load (they decide which features show), with a
 *   random id that isn't kept.
 * - After yes: page views and the short list of named events in this app
 *   (EVENTS), with kinds and counts only: never names, notes, photos, places,
 *   readings or account details. No autocapture, no session replay, no
 *   surveys, no heatmaps. The family is never identified.
 * - Addresses are cleaned before sending: no query strings or fragments
 *   (invite codes, sign-in links), and ids in paths become ":id".
 * - Without NEXT_PUBLIC_POSTHOG_KEY, all of this is off and nothing is asked.
 */

export const ANALYTICS_KEY = process.env.NEXT_PUBLIC_POSTHOG_KEY ?? "";
export const ANALYTICS_ON = !!ANALYTICS_KEY;

export type Consent = "yes" | "no" | null;
const CONSENT_KEY = "uchibatake-analytics";

/** The named events (and their only properties). */
export interface Events {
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

export function subscribeConsent(l: () => void): () => void {
  listeners.add(l);
  // An answer given in another tab (or the installed app) applies here too.
  const onStorage = (e: StorageEvent) => {
    if (e.key !== CONSENT_KEY) return;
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

/** Every address-like property PostHog adds ($current_url, $session_entry_url, $initial_referrer…). */
const URL_PROP = /(url|referrer|pathname)$/i;
const cleanAll = (o: Record<string, unknown> | undefined) => {
  if (o) for (const k of Object.keys(o)) if (URL_PROP.test(k)) o[k] = cleanUrl(o[k]);
};

let started = false;

/** Starts PostHog (from instrumentation-client), in the mode the family chose. */
export function startAnalytics(): void {
  if (!ANALYTICS_ON || started || typeof window === "undefined") return;
  started = true;
  const yes = readConsent() === "yes";
  posthog.init(ANALYTICS_KEY, {
    api_host: "/ingest",
    ui_host: "https://eu.posthog.com",
    capture_pageview: "history_change",
    capture_pageleave: false,
    autocapture: false,
    capture_dead_clicks: false,
    capture_exceptions: false,
    disable_session_recording: true,
    disable_surveys: true,
    enable_heatmaps: false,
    person_profiles: "identified_only",
    respect_dnt: true,
    persistence: yes ? "localStorage+cookie" : "memory",
    opt_out_capturing_by_default: !yes,
    before_send: (event) => {
      if (!event) return event;
      cleanAll(event.properties);
      cleanAll(event.$set_once);
      cleanAll(event.$set);
      return event;
    },
  });
}

/** The family's answer: yes starts recording (and keeps a random id here); no stops it and forgets the id. */
function applyConsent(c: Exclude<Consent, null>): void {
  if (ANALYTICS_ON && started) {
    if (c === "yes") {
      posthog.set_config({ persistence: "localStorage+cookie" });
      posthog.opt_in_capturing();
    } else {
      posthog.opt_out_capturing();
      posthog.set_config({ persistence: "memory" });
      // Forget the id (and what was registered with it); flags come back for the new random one.
      posthog.reset();
      posthog.reloadFeatureFlags();
    }
    if (mode) posthog.register({ mode });
  }
}

/** Applies the answer here (another tab may have given it) and tells the screens. */
export function setConsent(c: Exclude<Consent, null>): void {
  try {
    localStorage.setItem(CONSENT_KEY, c);
  } catch {
    // Storage blocked: the choice holds for this visit.
  }
  applyConsent(c);
  listeners.forEach((l) => l());
}

/** Records a named event (only after yes; otherwise nothing happens). */
export function track<E extends keyof Events>(name: E, props?: Events[E]): void {
  if (!ANALYTICS_ON || !started || readConsent() !== "yes") return;
  posthog.capture(name, props as Record<string, unknown> | undefined);
}

/** Who is using it, in kind only ("demo", "guest", "account", "site"): sent with every event. */
let mode: "demo" | "guest" | "account" | "site" | null = null;
export function setMode(m: "demo" | "guest" | "account" | "site"): void {
  mode = m;
  if (!ANALYTICS_ON || !started) return;
  posthog.register({ mode: m });
}

/** A feature flag: true / false once PostHog has said, undefined before (and without a key). */
export function flagEnabled(key: string): boolean | undefined {
  if (!ANALYTICS_ON || !started) return undefined;
  // Reading a flag records nothing (no $feature_flag_called event).
  return posthog.isFeatureEnabled(key, { send_event: false });
}

export function subscribeFlags(l: () => void): () => void {
  if (!ANALYTICS_ON || !started) return () => undefined;
  return posthog.onFeatureFlags(() => l());
}
