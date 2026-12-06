"use client";

import { useSyncExternalStore } from "react";
import { isoDate } from "@uchibatake/core/dates";

/*
 * Checked once a minute and when the app comes back into view; screens re-render only when
 * the date has actually changed (the snapshot is the date string), so an app left open
 * overnight moves to the new day's jobs and season.
 */
function subscribe(onChange: () => void): () => void {
  const t = setInterval(onChange, 60_000);
  const vis = () => document.visibilityState === "visible" && onChange();
  document.addEventListener("visibilitychange", vis);
  return () => {
    clearInterval(t);
    document.removeEventListener("visibilitychange", vis);
  };
}

/** Today's local date ("YYYY-MM-DD"), or null during server render and hydration (pages are prerendered). */
export function useToday(): string | null {
  return useSyncExternalStore(subscribe, () => isoDate(), () => null);
}
