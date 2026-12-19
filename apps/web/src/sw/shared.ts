/*
 * What the app and its service worker must agree on, written once. The worker can't
 * import the app's Dexie code; these are the plain names both sides use.
 */

/** The cache where the app tells the worker which field this phone uses: { db: "<database name>" } at STATE_URL. */
export const STATE_CACHE = "uchibatake-state";
export const STATE_URL = "/__sw-state";

/** The field's key-value store, and the keys the closed-app note reads and writes. */
export const META_STORE = "meta";
export const SETTINGS_KEY = "settings";
/** Which notes were sent which day ({ daily: "YYYY-MM-DD", frost: …, "rem:<id>": … }). */
export const NOTES_SENT_KEY = "notesSent";
/** The last forecast, kept on the phone (lib/forecast.ts), for what reads it outside a screen. */
export const FORECAST_KEY = "forecast";

/** The field's stores the closed-app note reads (Dexie table names in lib/data/db.ts). */
export const TASKS_STORE = "tasks";
export const NOTICES_STORE = "notices";
export const HOUSEHOLDS_STORE = "households";
export const PLANTINGS_STORE = "plantings";
/** The tasks index of open jobs by the day they're due (a later snooze wins); done, skipped and deleted jobs aren't in it. */
export const OPEN_DUE_INDEX = "open_due";
