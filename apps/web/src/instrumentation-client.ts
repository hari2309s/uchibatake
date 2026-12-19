import { startAnalytics, watchBackgroundErrors } from "@/lib/analytics";

// PostHog (analytics after consent, and feature flags): see lib/analytics.ts. Errors no screen catches
// are counted too, only after a yes (reportError checks), with their type alone.
try {
  watchBackgroundErrors();
} catch {
  // Analytics never stops the app.
}
try {
  startAnalytics();
} catch {
  // Analytics never stops the app.
}
