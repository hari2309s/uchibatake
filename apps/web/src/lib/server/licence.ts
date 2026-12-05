import { createClient, type SupabaseClient } from "@supabase/supabase-js";

/*
 * The licence routes' set-up: the public key the app ships with, the secret key that
 * signs activations (server-only), and the database (service key). Null when any is
 * missing: the routes then say the licence service isn't set up.
 */
export function licenceServer(): { publicKey: string; secretKey: string; db: SupabaseClient } | null {
  const publicKey = process.env.NEXT_PUBLIC_LICENCE_PUBLIC_KEY;
  const secretKey = process.env.LICENCE_SECRET_KEY;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SECRET_KEY;
  if (!publicKey || !secretKey || !url || !key) return null;
  return { publicKey, secretKey, db: createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } }) };
}

export const SEAT = /^[A-Za-z0-9_-]{16,64}$/;
