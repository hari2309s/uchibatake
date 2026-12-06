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
