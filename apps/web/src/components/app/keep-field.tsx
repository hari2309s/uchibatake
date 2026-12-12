"use client";

import { useEffect } from "react";
import { askToKeep } from "@/lib/keep";
import { useData } from "@/lib/data/provider";

/**
 * Asks the browser to keep this phone's field (lib/keep.ts): when a set-up field opens (the
 * frame only shows one that's set up, so the first time is the end of onboarding), and when
 * the app is installed. Not for the demo.
 */
export function KeepField() {
  const { session } = useData();
  const demo = session.kind === "demo";
  useEffect(() => {
    if (demo) return;
    void askToKeep();
    const installed = () => void askToKeep({ force: true });
    window.addEventListener("appinstalled", installed);
    return () => window.removeEventListener("appinstalled", installed);
  }, [demo]);
  return null;
}
