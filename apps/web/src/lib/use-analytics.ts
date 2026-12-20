"use client";

import { useSyncExternalStore } from "react";
import { flagEnabled, readAsk, readConsent, subscribeConsent, subscribeFlags, type Consent } from "./analytics";

/** The family's analytics answer on this device (null until they've said). */
export function useConsent(): Consent | undefined {
  return useSyncExternalStore(subscribeConsent, readConsent, () => undefined);
}

/** Whether to ask (ConsentNote): never answered, or a yes from before the question named the rough place. */
export function useAsk(): boolean {
  return useSyncExternalStore(subscribeConsent, readAsk, () => false);
}

/**
 * A PostHog feature flag. Undefined until it's known (and always without a
 * key), so callers choose a safe default: `useFlag("x") === true` to show
 * something new, `useFlag("x") !== false` to hide something old.
 */
export function useFlag(key: string): boolean | undefined {
  return useSyncExternalStore(subscribeFlags, () => flagEnabled(key), () => undefined);
}
