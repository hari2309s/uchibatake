import "server-only";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { clientIp, rateLimiter, refuse } from "./guard";

/*
 * A limit shared by every server instance (migration 20261212300000_uchi_rate.sql), for routes
 * that spend something real, like the free AI quota behind the photo check. The per-instance
 * limit (guard.ts) runs first, for free; then the shared count in Supabase decides.
 *
 * - The address is never stored: only a keyed hash of it (HMAC-SHA256 with the server's secret
 *   key, so it can't be reversed or matched without that secret), in windows deleted once an
 *   hour old.
 * - Without Supabase (a fresh clone), or when it doesn't answer, the per-instance limit alone
 *   decides: the route keeps working rather than shutting everyone out.
 */

let db: SupabaseClient | null | undefined;
function admin(): SupabaseClient | null {
  if (db !== undefined) return db;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SECRET_KEY;
  db = url && key ? createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } }) : null;
  return db;
}

/** A keyed hash of an address: the same address gives the same hash only with the same secret. */
export async function whoOf(ip: string, secret: string): Promise<string> {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(`uchibatake-rate:${ip}`)));
  return Array.from(sig.subarray(0, 16), (b) => b.toString(16).padStart(2, "0")).join("");
}

export interface SharedLimit {
  bucket: string;
  perWindow: number;
  windowMs: number;
}

/**
 * Who may call, `perWindow` times per window per address, counted across every instance. A
 * refusal ({ problem: "slow-down" }, 429) to send back, or null to go on.
 */
export function sharedLimiter(limit: SharedLimit, deps: { db?: () => SupabaseClient | null; secret?: () => string | undefined } = {}) {
  const local = rateLimiter(limit.perWindow, limit.windowMs);
  const getDb = deps.db ?? admin;
  const getSecret = deps.secret ?? (() => process.env.SUPABASE_SECRET_KEY);
  return async (req: Request): Promise<Response | null> => {
    const ip = clientIp(req);
    if (!local(ip)) return refuse("slow-down", 429);
    const sb = getDb();
    const secret = getSecret();
    if (!sb || !secret) return null;
    try {
      const { data, error } = await sb.rpc("uchi_rate_hit", { p_bucket: limit.bucket, p_who: await whoOf(ip, secret), p_window_s: Math.round(limit.windowMs / 1000), p_limit: limit.perWindow });
      if (error) return null; // not set up yet, or a hiccup: the per-instance limit has already counted this call
      return data === false ? refuse("slow-down", 429) : null;
    } catch {
      return null;
    }
  };
}
