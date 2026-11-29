"use client";

import { useEffect, useState } from "react";

/** The time now, refreshed every half minute, so "4 min ago" and "quiet" stay true while a screen is open. */
export function useNow(every = 30_000): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), every);
    return () => clearInterval(t);
  }, [every]);
  return now;
}
