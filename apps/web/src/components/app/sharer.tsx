"use client";

import { useLiveQuery } from "dexie-react-hooks";
import { useEffect } from "react";
import { getMeta } from "@/lib/data/db";
import { useData } from "@/lib/data/provider";
import { engineFor } from "@/lib/data/sharing";
import { keyForWaitingList } from "@/lib/data/list";
import { SHARED_TABLES, SHARING_KEY, type Sharing } from "@/lib/data/share";

const AFTER_EDIT_MS = 2_000;
const EVERY_MS = 60_000;
/** After quiet runs (nothing sent, nothing new), the next waits longer: 2, 4, then 8 minutes. */
const QUIET_MAX_MS = 8 * 60_000;

/** When to look again: every minute while things change, backing off while the field is quiet. */
export function nextWait(quietRuns: number): number {
  return Math.min(QUIET_MAX_MS, EVERY_MS * 2 ** quietRuns);
}

/**
 * While the app is open on a sharing phone: shares changes a moment after
 * they're made, and picks up the family's every minute while things change
 * (less often while the field is quiet), when the app comes back to the
 * front, and when the phone is back online.
 */
export function Sharer() {
  const { db, session } = useData();
  const sharing = useLiveQuery(() => getMeta<Sharing>(db, SHARING_KEY), [db]);
  const on = session.kind === "account" && !!sharing;
  // Only while sharing: otherwise every edit would count 15 tables for nothing.
  const changed = useLiveQuery(async () => {
    if (!on) return 0;
    let n = 0;
    for (const t of SHARED_TABLES) n += await db[t].where("dirty").equals(1).count();
    return n;
  }, [db, on]);

  useEffect(() => {
    if (!on) return;
    const engine = engineFor(db);
    if (!engine) return;
    let quiet = 0;
    let since = Date.now();
    let timer: ReturnType<typeof setTimeout> | null = null;
    let stopped = false;
    const schedule = () => {
      if (timer) clearTimeout(timer);
      if (!stopped) timer = setTimeout(tick, nextWait(quiet));
    };
    const tick = () => {
      if (document.visibilityState !== "visible") return schedule();
      void engine
        .sync()
        .then(() => {
          // Anything sent or taken in since the last look (this run, or one after an edit): back to every minute.
          quiet = engine.lastMovedAt >= since ? 0 : quiet + 1;
          since = Date.now();
          // The kitchen list waiting here for a family key (added offline): it can have one now.
          return keyForWaitingList(db, engine);
        })
        .catch(() => undefined)
        // Look again later whatever happened.
        .finally(schedule);
    };
    // Back to the front, back online: look now, and at the brisk pace again.
    const now = () => {
      quiet = 0;
      tick();
    };
    const vis = () => document.visibilityState === "visible" && now();
    now();
    document.addEventListener("visibilitychange", vis);
    window.addEventListener("online", now);
    return () => {
      stopped = true;
      if (timer) clearTimeout(timer);
      document.removeEventListener("visibilitychange", vis);
      window.removeEventListener("online", now);
    };
  }, [db, on]);

  useEffect(() => {
    if (!on || !changed) return;
    const t = setTimeout(() => void engineFor(db)?.sync(), AFTER_EDIT_MS);
    return () => clearTimeout(t);
  }, [db, on, changed]);

  return null;
}
