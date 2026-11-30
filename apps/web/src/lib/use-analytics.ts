"use client";

import { useSyncExternalStore } from "react";
import { flagEnabled, readConsent, subscribeConsent, subscribeFlags, type Consent } from "./analytics";

/** The family's analytics answer on this device (null until they've said). */
export function useConsent(): Consent | undefined {
  return useSyncExternalStore(subscribeConsent, readConsent, () => undefined);
}

/**
 * A PostHog feature flag. Undefined until it's known (and always without a
 * key), so callers choose a safe default: `useFlag("x") === true` to show
 * something new, `useFlag("x") !== false` to hide something old.
 */
export function useFlag(key: string): boolean | undefined {
  return useSyncExternalStore(subscribeFlags, () => flagEnabled(key), () => undefined);
}
