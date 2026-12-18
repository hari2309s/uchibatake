import { track } from "../analytics";
import { AUTH_CONFIGURED, supabase } from "../supabase";
import { offlineMode } from "../offline-mode";
import { getMeta, rowTable, setMeta, type FieldDB } from "./db";
import { createInvite, deleteAccount, joinWith, myField, revokeInvites, share, type Membership } from "./remote";
import { supabaseRemote } from "./remote";
import { live, update } from "./repo";
import type { Session } from "./session";
import { LAST_SHARED_KEY, RemoteError, SHARED_TABLES, SHARING_KEY, type Remote, type Sharing } from "./share";
import { forgetSharing, SyncEngine } from "./sync";
import { adoptKey, dropFamilyKey, getPairing, isHouseholdKey } from "../family/pairing";
import type { Role } from "@uchibatake/core/types";

/*
 * Sharing, as the app uses it: on and off, a new phone finding its field,
 * joining with an invite, and the one engine per field database.
 */

const engines = new Map<string, SyncEngine>();

/** The sync engine for this database, or null where sharing can't exist (no Supabase). */
export function engineFor(db: FieldDB): SyncEngine | null {
  if (!AUTH_CONFIGURED || typeof window === "undefined" || offlineMode()) return null;
  let e = engines.get(db.name);
  if (!e) {
    // The client loads on the first sync, not with the page.
    const remote: Remote = {
      push: async (household, rows) => supabaseRemote(await client()).push(household, rows),
      pull: async (household, after, limit) => supabaseRemote(await client()).pull(household, after, limit),
    };
    e = new SyncEngine(db, remote, () => getMeta<Sharing>(db, SHARING_KEY), async (s) => {
      const m = await myField(await client());
      // Removed from the field (or it was deleted): stop sharing here; the field stays on this phone.
      if (!m || m.household !== s.household) {
        await forgetSharing(db);
        throw new RemoteError("not in this field", "gone");
      }
      if (m.role !== s.role) await setMeta(db, SHARING_KEY, { household: m.household, role: m.role } satisfies Sharing);
      return { household: m.household, role: m.role };
    }, {
      // The kitchen list goes to the server sealed with the family's key, which never goes there itself.
      key: async (s) => {
        const p = await getPairing(db);
        return p && p.field === s.household ? p.key : undefined;
      },
      onKeyClash: () => dropFamilyKey(db),
    });
    engines.set(db.name, e);
  }
  return e;
}

const client = async () => {
  const sb = await supabase();
  if (!sb) throw new Error("Sharing needs Supabase");
  return sb;
};

/** Every shared row counts as changed, so the next sync sends the whole field. */
async function markAllDirty(db: FieldDB) {
  await db.transaction("rw", SHARED_TABLES.map((t) => db[t]), async () => {
    for (const t of SHARED_TABLES) await rowTable(db, t).toCollection().modify({ dirty: 1 });
  });
}

/** Empties the field on this phone (before another field replaces it). */
async function clearField(db: FieldDB) {
  await db.transaction("rw", [...SHARED_TABLES.map((t) => db[t]), db.photos, db.meta], async () => {
    for (const t of SHARED_TABLES) await db[t].clear();
    await db.photos.clear();
    await forgetSharing(db);
    await db.meta.bulkDelete(["forecastAppliedAt", "notesSent"]);
  });
}

type ShareResult = { ok: true } | { other: Membership };

/**
 * "Share between phones": registers this field and sends it. If this account
 * already shares a different field, nothing changes and that one is returned.
 */
export async function turnOnSharing(db: FieldDB, session: Extract<Session, { kind: "account" }>, householdId: string): Promise<ShareResult> {
  const sb = await client();
  const m = await share(sb, householdId);
  if (m.household !== householdId) return { other: m };
  // Same id, but this phone has never shared and the share already has rows: another phone of this
  // account shared its own field first. Ask, rather than mixing the two.
  if ((await getMeta<number>(db, LAST_SHARED_KEY)) === undefined && (await hasRows(sb, m.household))) return { other: m };
  // The owner is this account on every phone.
  const owner = (await live(db.members)).find((x) => x.role === "owner" && !x.user_id);
  if (owner) await update(db.members, owner.id, { user_id: session.id });
  await markAllDirty(db);
  await setMeta(db, SHARING_KEY, { household: m.household, role: m.role } satisfies Sharing);
  await engineFor(db)?.sync();
  track("sharing_turned_on");
  return { ok: true };
}

/** Runs a sync and says whether it worked (the engine itself never throws; it sets a status). */
async function syncedOk(db: FieldDB): Promise<boolean> {
  const e = engineFor(db);
  if (!e) return false;
  await e.sync();
  return e.getStatus().state === "idle";
}

/**
 * Uses the account's shared field on this phone, in place of the one here.
 * If it can't be fetched, the phone is left empty and not sharing (never a
 * half field that would be pushed into the family's), and this throws.
 */
export async function adoptSharedField(db: FieldDB, m: Membership): Promise<void> {
  await clearField(db);
  await setMeta(db, SHARING_KEY, { household: m.household, role: m.role } satisfies Sharing);
  if (!(await syncedOk(db)) || !(await live(db.households)).length) {
    await clearField(db);
    throw new RemoteError("couldn't fetch the shared field", "offline");
  }
}

/** The account's shared field, brought to this phone (after a join that couldn't finish, or a second phone). */
export async function adoptMyField(db: FieldDB, key: string | null = null): Promise<boolean> {
  const m = await myField(await client());
  if (!m) return false;
  // From an invite link that carries the family's key (join.tsx): kept first, as joinFamily does.
  if (key) await adoptKey(db, m.household, key);
  await adoptSharedField(db, m);
  return true;
}

async function hasRows(sb: Awaited<ReturnType<typeof client>>, household: string): Promise<boolean> {
  const { count, error } = await sb.from("uchi_rows").select("id", { count: "exact", head: true }).eq("household_id", household);
  if (error) throw new RemoteError(error.message, "other");
  return (count ?? 0) > 0;
}

/** Stops sharing on this phone. The field stays here; the shared copy stays for the family. */
export async function turnOffSharing(db: FieldDB): Promise<void> {
  await forgetSharing(db);
}

/** A phone signing in with no field yet: if the account shares one, bring it here. */
export async function restoreOnSignIn(db: FieldDB): Promise<boolean> {
  const sb = await supabase();
  if (!sb || (await live(db.households)).length) return false;
  const m = await myField(sb).catch(() => null);
  if (!m) return false;
  try {
    await adoptSharedField(db, m);
    return true;
  } catch {
    return false; // offline: this phone starts on its own; Settings can bring the shared field later
  }
}

/**
 * M13 "Join the field": the family's field replaces the one on this phone. `key`: the family's
 * household key from the invite link, kept first, so the kitchen list opens as it arrives.
 */
export async function joinFamily(db: FieldDB, code: string, key: string | null = null): Promise<void> {
  const m = await joinWith(await client(), code);
  if (key) await adoptKey(db, m.household, key);
  await adoptSharedField(db, m);
}

/**
 * "Send a link": the invite URL for one member of the family. The family's household key rides
 * after the #: browsers never send that part to any server, ours included, so the link opens
 * the sealed kitchen list on the new phone while the server never sees the key.
 */
export async function inviteLink(role: "editor" | "helper", memberId: string, inviterName: string | null, key: string | null = null): Promise<string> {
  const code = await createInvite(await client(), role, memberId, inviterName);
  const url = new URL(`/join/${code}`, location.origin);
  if (key) url.hash = `k=${key}`;
  return url.toString();
}

/** The household key an invite link carries after its # ("#k=…"), if it holds one. */
export function keyFromHash(hash: string): string | null {
  const k = new URLSearchParams(hash.replace(/^#/, "")).get("k");
  return isHouseholdKey(k) ? k : null;
}

/** The owner cancels every open invite link (sent, not used yet). How many there were. */
export async function cancelOpenInvites(): Promise<number> {
  return revokeInvites(await client());
}

/** M17b: removes the account on the server (and the shared field, if no one else is in it). */
export async function deleteAccountEverywhere(): Promise<void> {
  await deleteAccount(await client());
}

export const isSharing = async (db: FieldDB) => !!(await getMeta<Sharing>(db, SHARING_KEY));
export type { Role };

const JOIN_KEY = "uchibatake-join";
const JOIN_FOR_MS = 60 * 60_000;

/** An invite opened before signing in: remembered for an hour (an email link opens in a new tab), with the family's key if the link held one. */
export function rememberJoin(code: string, key: string | null = null) {
  try {
    localStorage.setItem(JOIN_KEY, JSON.stringify({ code, key, at: Date.now() }));
  } catch {
    // Not kept: they can open the link again after signing in.
  }
}

/** The invite opened before signing in, as a path back to it ("/join/<code>#k=<key>"); null if none or too old. */
export function pendingJoin(): string | null {
  try {
    const v = JSON.parse(localStorage.getItem(JOIN_KEY) ?? "null") as { code?: unknown; key?: unknown; at?: unknown } | null;
    localStorage.removeItem(JOIN_KEY);
    if (!v || typeof v.code !== "string" || typeof v.at !== "number" || Date.now() - v.at > JOIN_FOR_MS) return null;
    if (!/^[0-9a-f]{32,80}$/.test(v.code)) return null;
    return `/join/${v.code}${isHouseholdKey(v.key) ? `#k=${v.key}` : ""}`;
  } catch {
    return null;
  }
}
