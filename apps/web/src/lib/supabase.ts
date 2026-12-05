import type { SupabaseClient } from "@supabase/supabase-js";
import { offlineMode } from "./offline-mode";

/*
 * Supabase is only used for signing in (and, later, opt-in sync). Everything
 * else lives on the device. The code exchange happens in the browser (PKCE),
 * so a sign-in link works on the phone that asked for it.
 */
const URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
const KEY = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

/** True when this build has Supabase keys. Without them, guest and demo still work fully. */
export const AUTH_CONFIGURED = !!(URL && KEY);

let client: Promise<SupabaseClient> | null = null;

/**
 * The client, loaded the first time it's needed (signing in, sharing, push): the
 * library is large, and most pages (the landing page, guests, the demo) never use it.
 */
export function supabase(): Promise<SupabaseClient | null> {
  // Offline mode (the one-time licence): no account, so never our auth server.
  if (!AUTH_CONFIGURED || typeof window === "undefined" || offlineMode()) return Promise.resolve(null);
  client ??= import("@supabase/supabase-js").then(({ createClient }) =>
    createClient(URL!, KEY!, {
      auth: { flowType: "pkce", persistSession: true, autoRefreshToken: true, detectSessionInUrl: false },
    })
  );
  // A failed load (offline) is tried again next time.
  client.catch(() => (client = null));
  return client;
}
