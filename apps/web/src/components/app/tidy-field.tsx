"use client";

import { useEffect } from "react";
import { useData } from "@/lib/data/provider";
import { tidyOncePerDay } from "@/lib/data/compact";

/**
 * Keeps the field small (lib/data/compact.ts): once a day, a little after the app opens, old
 * deletions shrink to notes and sensor hours past 90 days go. Not the demo (it starts fresh).
 */
export function TidyField() {
  const { db, session } = useData();
  const demo = session.kind === "demo";
  useEffect(() => {
    if (demo) return;
    const t = setTimeout(() => void tidyOncePerDay(db).catch(() => {}), 15_000);
    return () => clearTimeout(t);
  }, [db, demo]);
  return null;
}
