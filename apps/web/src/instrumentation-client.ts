import { startAnalytics } from "@/lib/analytics";

// PostHog (analytics after consent, and feature flags): see lib/analytics.ts.
try {
  startAnalytics();
} catch {
  // Analytics never stops the app.
}
