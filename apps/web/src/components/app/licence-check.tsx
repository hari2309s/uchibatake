"use client";

import { useEffect } from "react";
import { offlineMode } from "@/lib/offline-mode";

/**
 * The Offline licence's upkeep, when the app opens and when the phone comes back online
 * (lib/licence.ts): a new activation if the activation pair was replaced (at most daily),
 * then the refund check (at most weekly). Only on a phone with a licence; the licence code
 * loads only then.
 */
export function LicenceCheck() {
  useEffect(() => {
    const run = () => {
      if (offlineMode())
        void import("@/lib/licence")
          .then(async (m) => {
            // Each on its own: a renewal that fails never stops the refund check.
            await m.renewActivation().catch(() => undefined);
            await m.refundCheck();
          })
          .catch(() => undefined); // offline: the check waits for a connection anyway
    };
    run();
    window.addEventListener("online", run);
    return () => window.removeEventListener("online", run);
  }, []);
  return null;
}
