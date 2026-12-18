import { assert, test } from "./t.mts";
import { revokeInvites } from "../src/lib/data/remote.ts";
import { RemoteError } from "../src/lib/data/share.ts";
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

test("the server refusing a phone's clock: says so, with the server's time", async () => {
  const { supabaseRemote } = await import("../src/lib/data/remote.ts");
  const sb = { from: () => ({ upsert: async () => ({ error: { code: "P0001", message: "uchi_clock_ahead:1765540000000" } }) }) } as unknown as SupabaseClient;
  await assert.rejects(
    () => supabaseRemote(sb).push("h", []),
    (e: unknown) => e instanceof RemoteError && e.kind === "clock" && e.serverNow === 1765540000000
  );
});

test("the server refusing a write to a full field: says so (full), not a vague failure", async () => {
  const { supabaseRemote } = await import("../src/lib/data/remote.ts");
  const sb = { from: () => ({ upsert: async () => ({ error: { code: "P0001", message: "uchi_field_full" } }) }) } as unknown as SupabaseClient;
  await assert.rejects(() => supabaseRemote(sb).push("h", []), (e: unknown) => e instanceof RemoteError && e.kind === "full");
});

test("pulling the next page: bounded by the cursor's time, so the index can start there", async () => {
  const { supabaseRemote } = await import("../src/lib/data/remote.ts");
  const calls: string[] = [];
  const q: Record<string, unknown> = {};
  for (const m of ["select", "eq", "order", "limit", "gte", "gt", "or"])
    q[m] = (...a: unknown[]) => (calls.push(`${m}(${a.map((x) => JSON.stringify(x)).join(",")})`), q);
  q.then = (ok: (v: unknown) => void) => ok({ data: [], error: null });
  const sb = { from: () => q } as unknown as SupabaseClient;
  await supabaseRemote(sb).pull("h", { ts: "2026-12-17T10:00:00Z", id: "a" }, 100);
  assert.ok(calls.includes('gte("server_updated_at","2026-12-17T10:00:00Z")'), calls.join(" "));
  assert.ok(calls.some((c) => c.startsWith("or(")), "ties on the time still go by id");
  calls.length = 0;
  await supabaseRemote(sb).pull("h", { ts: "2026-12-17T10:00:00Z", id: "" }, 100);
  assert.ok(calls.includes('gt("server_updated_at","2026-12-17T10:00:00Z")'));
});
