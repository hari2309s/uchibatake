"use client";

import { useEffect } from "react";
import { offlineMode } from "@/lib/offline-mode";

/**
 * The Offline licence's refund check: when the app opens and when the phone comes back
 * online, at most once a week (lib/licence.ts). Only on a phone with a licence; the
 * licence code loads only then.
 */
export function LicenceCheck() {
  useEffect(() => {
    const run = () => {
      if (offlineMode())
        void import("@/lib/licence")
          .then((m) => m.refundCheck())
          .catch(() => undefined); // offline: the check waits for a connection anyway
    };
    run();
    window.addEventListener("online", run);
    return () => window.removeEventListener("online", run);
  }, []);
  return null;
}
