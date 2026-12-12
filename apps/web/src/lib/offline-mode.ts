"use client";

import { useSyncExternalStore } from "react";

/*
 * Offline mode (the one-time Offline licence), as a switch that's cheap to read anywhere:
 * whether this phone holds a licence activation that wasn't refunded. Code that would
 * reach one of our services asks this first; it never loads the licence code itself.
 * Which features the licence opens is decided by the checked licence (lib/licence.ts).
 * A copied record could only switch services off on that phone.
 *
 * Decided by the record alone, never by this build's licence keys: a build that can't check
 * licences (keys missing or misconfigured) must still keep a paying phone away from our
 * services. It only can't say whether the licence checks out (lib/licence.ts LICENCE_ON).
 */

export const LICENCE_STORE = "uchibatake-licence";

export function offlineMode(): boolean {
  if (typeof window === "undefined") return false;
  try {
    const s = JSON.parse(localStorage.getItem(LICENCE_STORE) ?? "null") as { activation?: unknown; refunded?: boolean } | null;
    return typeof s?.activation === "string" && !s.refunded;
  } catch {
    return false;
  }
}

const listeners = new Set<() => void>();
/** Tells screens the licence changed on this phone (lib/licence.ts calls it after writing). */
export function offlineModeChanged(): void {
  listeners.forEach((l) => l());
}

function subscribe(l: () => void): () => void {
  listeners.add(l);
  const onStorage = (e: StorageEvent) => e.key === LICENCE_STORE && l();
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(l);
    window.removeEventListener("storage", onStorage);
  };
}

/** For screens: false while prerendering and hydrating, then this phone's answer. */
export function useOfflineMode(): boolean {
  return useSyncExternalStore(subscribe, offlineMode, () => false);
}
