/*
 * The calm words for when something didn't work, in one place, so the voice stays the same
 * everywhere (plain, no error codes, nothing alarming). Screens with something more specific to
 * say still say it.
 */

/** Something failed, and trying again is all there is to do. */
export const TRY_AGAIN = "That didn't work just now. Try again.";

/** It failed before changing anything (a save, a share). */
export const NOTHING_CHANGED = "That didn't work just now. Nothing has changed; try again.";

/** Offline, when the thing needs a connection. */
export const OFFLINE_TRY_LATER = "You're offline. Try again when you're connected.";

/** Is the phone offline right now? (False on the server, where there's no navigator.) */
export const isOffline = () => typeof navigator !== "undefined" && !navigator.onLine;
