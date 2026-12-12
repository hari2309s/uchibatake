import "server-only";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { publicKeyOf } from "@uchibatake/licence";

/*
 * The licence routes' set-up (docs/adr/0004-licence-signing-pairs.md):
 * - the licence public key, to check the key a phone sends (the app ships it too);
 * - the activation secret key, which signs activations. The licence secret key, which signs
 *   licence keys, is never read here and must not be on the server at all;
 * - the database (service key).
 *
 * Null, and the routes say the licence service isn't set up, when anything is missing or
 * the set-up is unsafe or can't work:
 * - the activation secret doesn't go with the activation public key the app ships (no phone
 *   could check what it signs);
 * - the activation pair is the licence pair (a server leak would then let anyone make keys);
 * - the licence secret key is on the deployed server.
 */

export interface LicenceServer {
  licencePublicKey: string;
  activationSecretKey: string;
  db: SupabaseClient;
}

/** Why the set-up isn't usable, or null when it is (exported for the tests). */
export async function licenceSetupProblem(env: Record<string, string | undefined>): Promise<string | null> {
  const { NEXT_PUBLIC_LICENCE_PUBLIC_KEY: licencePub, NEXT_PUBLIC_LICENCE_ACTIVATION_PUBLIC_KEY: activationPub, LICENCE_ACTIVATION_SECRET_KEY: activationSecret } = env;
  if (!licencePub || !activationPub || !activationSecret || !env.NEXT_PUBLIC_SUPABASE_URL || !env.SUPABASE_SECRET_KEY) return "missing";
  // On a deployment (Vercel sets VERCEL). Locally, .env.local holds it for `pnpm licence:issue`.
  if (env.VERCEL && env.LICENCE_SECRET_KEY) return "licence-secret-on-server";
  if ((await publicKeyOf(activationSecret)) !== activationPub) return "activation-pair-mismatch";
  if (activationPub === licencePub) return "same-pair";
  return null;
}

let checked: Promise<boolean> | null = null;

export async function licenceServer(): Promise<LicenceServer | null> {
  const env = process.env;
  // The environment doesn't change while a server instance runs: check it once.
  checked ??= licenceSetupProblem(env).then((p) => p === null);
  if (!(await checked)) return null;
  return {
    licencePublicKey: env.NEXT_PUBLIC_LICENCE_PUBLIC_KEY!,
    activationSecretKey: env.LICENCE_ACTIVATION_SECRET_KEY!,
    db: createClient(env.NEXT_PUBLIC_SUPABASE_URL!, env.SUPABASE_SECRET_KEY!, { auth: { persistSession: false, autoRefreshToken: false } }),
  };
}

export const SEAT = /^[A-Za-z0-9_-]{16,64}$/;
