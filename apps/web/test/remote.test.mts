import { assert, test } from "./t.mts";
import { revokeInvites } from "../src/lib/data/remote.ts";
import { RemoteError } from "../src/lib/data/sync.ts";
import type { SupabaseClient } from "@supabase/supabase-js";

/** A stand-in Supabase client that answers one RPC. */
const client = (answer: { data?: unknown; error?: { code?: string; message: string } | null }, called: string[] = []) =>
  ({
    rpc: async (fn: string) => {
      called.push(fn);
      return { data: answer.data ?? null, error: answer.error ?? null };
    },
  }) as unknown as SupabaseClient;

test("cancelling open invites: asks the server once, and says how many there were", async () => {
  const called: string[] = [];
  assert.equal(await revokeInvites(client({ data: 3 }, called)), 3);
  assert.deepEqual(called, ["uchi_revoke_invites"]);
  assert.equal(await revokeInvites(client({ data: null })), 0, "no answer counts as none");
});

test("cancelling open invites: a server without the update says so (schema), not a vague failure", async () => {
  await assert.rejects(
    () => revokeInvites(client({ error: { code: "PGRST202", message: "Could not find the function public.uchi_revoke_invites" } })),
    (e: unknown) => e instanceof RemoteError && e.kind === "schema"
  );
  await assert.rejects(
    () => revokeInvites(client({ error: { code: "P0001", message: "not allowed" } })),
    (e: unknown) => e instanceof RemoteError && e.kind === "other"
  );
});
