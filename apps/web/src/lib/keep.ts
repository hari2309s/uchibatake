"use client";

import { useEffect, useState } from "react";

/*
 * Asking the browser to keep the field (the Storage API's persistent storage).
 *
 * The field lives only on this phone for a guest, an Offline licence, and an account that
 * doesn't share (and a sharing phone's latest changes wait here until they're sent). Unless a
 * site's storage is persistent, the browser may clear it to free up space; Safari may also
 * clear a site's storage after days without a visit, unless the app is on the Home Screen.
 * So the app asks. Settings says so, with "export it", only where the field is on this phone alone.
 *
 * - Chrome, Edge and Safari answer by themselves, with no question shown (an installed app,
 *   a bookmarked or often-used site); Firefox asks the person.
 * - When: the first time a set-up field opens, when the app is installed (browsers keep
 *   installed apps more readily), and otherwise at most once a week while the answer is no,
 *   so Firefox never asks often.
 * - Persistence is for the whole site, not one field, so the demo never asks: it's a copy.
 */

const ASKED_KEY = "uchibatake-keep-asked";
export const ASK_EVERY_MS = 7 * 24 * 3_600_000;

/** "kept": the browser promised to keep it. "unknown": this browser can't say (or said nothing). */
export type Kept = "kept" | "not-kept" | "unknown";

type Storage = Pick<StorageManager, "persist" | "persisted">;
const storage = (): Storage | null => {
  const s = typeof navigator === "undefined" ? undefined : (navigator.storage as Partial<Storage> | undefined);
  return s && typeof s.persist === "function" && typeof s.persisted === "function" ? (s as Storage) : null;
};

const listeners = new Set<(k: Kept) => void>();

/** Whether the browser has promised to keep what's stored here. Never asks. */
export async function isKept(): Promise<Kept> {
  const s = storage();
  if (!s) return "unknown";
  try {
    return (await s.persisted()) ? "kept" : "not-kept";
  } catch {
    return "unknown";
  }
}

/**
 * Asks the browser to keep the field, unless it already does or was asked in the last week
 * (`force`: ask anyway, for a moment that changes the browser's answer, like installing).
 * Never throws.
 */
export async function askToKeep(opts: { force?: boolean; now?: number } = {}): Promise<Kept> {
  const s = storage();
  if (!s) return "unknown";
  try {
    if (await s.persisted()) return "kept";
    const now = opts.now ?? Date.now();
    const last = Number(read(ASKED_KEY)) || 0;
    if (!opts.force && last && now - last >= 0 && now - last < ASK_EVERY_MS) return "not-kept";
    write(ASKED_KEY, String(now));
    const kept: Kept = (await s.persist()) ? "kept" : "not-kept";
    listeners.forEach((l) => l(kept));
    return kept;
  } catch {
    return "unknown";
  }
}

/** For screens: undefined while checking, then the browser's answer (it updates after an ask). */
export function useKept(): Kept | undefined {
  const [kept, setKept] = useState<Kept | undefined>(undefined);
  useEffect(() => {
    let live = true;
    // An answer from asking is newer than a check that started before it: the check can't overwrite it.
    let answered = false;
    void isKept().then((k) => live && !answered && setKept(k));
    const l = (k: Kept) => {
      answered = true;
      if (live) setKept(k);
    };
    listeners.add(l);
    return () => {
      live = false;
      listeners.delete(l);
    };
  }, []);
  return kept;
}

function read(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function write(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
  } catch {
    // Storage blocked: then there's nothing to keep, and asking again is harmless.
  }
}
