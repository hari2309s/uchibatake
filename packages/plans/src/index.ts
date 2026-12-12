/*
 * What each plan includes, in one place: the app asks `can(plan, feature)`, the landing
 * page lists the same table, and a server route can check the same way. Plans decide
 * what's offered; they never decide whether someone's own field can be read (it always
 * can, on their phone).
 *
 * - preview: before payments open. Everything that's built, as today.
 * - trial: 14 days of Field+, no card.
 * - field / field-plus: the subscriptions.
 * - offline: paid once, no account. Everything that runs on the phone (the plant photo
 *   check too: it uses the family's own AI key, from the phone); nothing that needs our
 *   servers (notes while the app is closed, sharing through the server). Family sharing
 *   is phone to phone instead (at home).
 * - lapsed: after a trial or a subscription ends. The field stays readable on the
 *   phone; adding to it needs a plan.
 */

export const PLANS = ["preview", "trial", "field", "field-plus", "offline", "lapsed"] as const;
export type Plan = (typeof PLANS)[number];

export const FEATURES = [
  /** Adding and changing things: spaces, plants, jobs, journal, harvests. */
  "edit",
  /** The AI plant photo check, with the family's own key, from the phone (we run no AI). */
  "photo-check",
  /** The daily note while the app is closed (Web Push, a server cron). */
  "closed-app-notes",
  /** Microclimates: shelter, readings, grow all year. */
  "microclimates",
  /** Sensors: Home Assistant and Bluetooth. */
  "sensors",
  /** Fish in a pond or tub (not built yet). */
  "fish",
  /** Family sharing through the server, between phones anywhere (accounts). */
  "share-server",
  /** Family sharing phone to phone, at home: pairing by QR, live on the same Wi-Fi, or a field file. */
  "share-phone",
] as const;
export type Feature = (typeof FEATURES)[number];

const ALL_BUILT: Feature[] = ["edit", "photo-check", "closed-app-notes", "microclimates", "sensors", "share-server", "share-phone"];
const FIELD: Feature[] = ["edit", "photo-check", "closed-app-notes"];
const FIELD_PLUS: Feature[] = [...FIELD, "microclimates", "sensors", "fish", "share-server"];
const OFFLINE: Feature[] = ["edit", "photo-check", "microclimates", "sensors", "fish", "share-phone"];

export const INCLUDES: Record<Plan, readonly Feature[]> = {
  preview: ALL_BUILT,
  trial: FIELD_PLUS,
  field: FIELD,
  "field-plus": FIELD_PLUS,
  offline: OFFLINE,
  lapsed: [],
};

export function can(plan: Plan, feature: Feature): boolean {
  return INCLUDES[plan].includes(feature);
}

export const PLAN_NAMES: Record<Plan, string> = {
  preview: "Uchibatake",
  trial: "Field+ trial",
  field: "Field",
  "field-plus": "Field+",
  offline: "Offline",
  lapsed: "No plan",
};

/** What Offline leaves out, and why, in words. */
const NOT_OFFLINE: Partial<Record<Feature, string>> = {
  "closed-app-notes": "Notes while the app is closed need our servers, so Offline doesn't include them. Field and Field+ do.",
  "share-server": "Sharing between phones away from home needs an account (Field+). With Offline, phones share at home, phone to phone.",
};

/** The plain reason a feature isn't here, for the place it would be ("Field+ includes sensors."). */
export function whyNot(plan: Plan, feature: Feature): string | null {
  if (can(plan, feature)) return null;
  if (plan === "offline") return NOT_OFFLINE[feature] ?? `Offline doesn't include ${FEATURE_NAMES[feature].toLowerCase()} yet.`;
  if (plan === "lapsed") return feature === "edit" ? "Your field is still here to read. To add to it, choose a plan." : `A plan includes ${FEATURE_NAMES[feature].toLowerCase()}.`;
  if (feature === "share-phone") return "Sharing phone to phone is part of Offline.";
  return `${INCLUDES.field.includes(feature) ? "Field and Field+ include" : "Field+ includes"} ${FEATURE_NAMES[feature].toLowerCase()}.`;
}

export const FEATURE_NAMES: Record<Feature, string> = {
  edit: "Adding to your field",
  "photo-check": "The plant photo check",
  "closed-app-notes": "Notes while the app is closed",
  microclimates: "Growing all year",
  sensors: "Sensors",
  fish: "Fish",
  "share-server": "Sharing between phones, anywhere",
  "share-phone": "Sharing phone to phone, at home",
};

/**
 * What a plan may talk to over the network. Offline means it: no analytics or flags, no
 * account or sync, no push. The weather (Open-Meteo, the rough area only) is fetched when
 * there's a connection, and the licence's refund check (its id only) now and then. The
 * plant photo check, on every plan, goes from the phone straight to the provider of the
 * family's own AI key (apps/web/src/lib/own-key.ts), never to our server.
 */
export interface Network {
  analytics: boolean;
  accounts: boolean;
  push: boolean;
  weather: boolean;
  licenceCheck: boolean;
}

export function networkFor(plan: Plan): Network {
  if (plan === "offline") return { analytics: false, accounts: false, push: false, weather: true, licenceCheck: true };
  return { analytics: true, accounts: true, push: true, weather: true, licenceCheck: false };
}
