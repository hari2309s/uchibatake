import { fromB64url, toB64url } from "@uchibatake/core/base64url";

/*
 * The household key (ADR-0003): 32 random bytes made when a field is first paired, shown only
 * in the pairing QR code, kept with the field on each paired phone. Two keys are derived from
 * it, one per job, so neither use weakens the other:
 * - "files": AES-GCM, locking field files (a file sent to the wrong person can't be read);
 * - "proof": HMAC, each phone proving to the other that it's family before any rows move.
 */

export const newHouseholdKey = () => toB64url(crypto.getRandomValues(new Uint8Array(32)));

async function derive(key: string, info: string, alg: AesKeyAlgorithm | HmacImportParams, usages: KeyUsage[]): Promise<CryptoKey> {
  const raw = fromB64url(key);
  if (!raw || raw.length !== 32) throw new Error("bad household key");
  const base = await crypto.subtle.importKey("raw", raw as BufferSource, "HKDF", false, ["deriveKey"]);
  return crypto.subtle.deriveKey({ name: "HKDF", hash: "SHA-256", salt: new Uint8Array(0), info: new TextEncoder().encode(info) }, base, alg, false, usages);
}

const fileKey = (key: string) => derive(key, "uchibatake-files", { name: "AES-GCM", length: 256 }, ["encrypt", "decrypt"]);
const rowKey = (key: string) => derive(key, "uchibatake-rows", { name: "AES-GCM", length: 256 }, ["encrypt", "decrypt"]);

/**
 * A shared row's contents, sealed for the server (merge.ts SEALED_TABLES): JSON, locked with a key
 * made from the household key for this one job. `bound` (sync.ts sealedAs: the field, table, id,
 * time and whether it's deleted) is checked on opening, so a sealed copy can't be passed off as
 * another row, or an older one as newer. The server keeps only this text; only family phones open it.
 */
export async function sealRow(key: string, bound: string, data: Record<string, unknown>): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const plain = new TextEncoder().encode(JSON.stringify(data));
  const ad = new TextEncoder().encode(bound);
  const sealed = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv, additionalData: ad }, await rowKey(key), plain as BufferSource));
  const out = new Uint8Array(12 + sealed.length);
  out.set(iv);
  out.set(sealed, 12);
  return toB64url(out);
}

/** Opens what sealRow() made with the same `bound`; null with another key, or if it was changed, moved or replayed. */
export async function openRow(key: string, bound: string, sealed: string): Promise<Record<string, unknown> | null> {
  const bytes = fromB64url(sealed);
  if (!bytes || bytes.length < 28) return null;
  try {
    const ad = new TextEncoder().encode(bound);
    const plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv: bytes.subarray(0, 12) as BufferSource, additionalData: ad }, await rowKey(key), bytes.subarray(12) as BufferSource);
    const data = JSON.parse(new TextDecoder().decode(plain)) as unknown;
    return data && typeof data === "object" && !Array.isArray(data) ? (data as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}
const proofKey = (key: string) => derive(key, "uchibatake-proof", { name: "HMAC", hash: "SHA-256" }, ["sign", "verify"]);

/** Locks bytes with the household key: 12-byte nonce, then the sealed bytes. */
export async function lock(key: string, bytes: Uint8Array): Promise<Uint8Array> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const sealed = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, await fileKey(key), bytes as BufferSource));
  const out = new Uint8Array(12 + sealed.length);
  out.set(iv);
  out.set(sealed, 12);
  return out;
}

/** Opens what lock() made; null if it wasn't locked with this household key (or was changed). */
export async function unlock(key: string, bytes: Uint8Array): Promise<Uint8Array | null> {
  if (bytes.length < 28) return null;
  try {
    return new Uint8Array(await crypto.subtle.decrypt({ name: "AES-GCM", iv: bytes.subarray(0, 12) as BufferSource }, await fileKey(key), bytes.subarray(12) as BufferSource));
  } catch {
    return null;
  }
}

/** Which side of the connection made a proof: so a proof can't be bounced back to the phone that made it. */
export type Side = "offer" | "answer";

const proofText = (field: string, nonce: string, side: Side) => new TextEncoder().encode(`uchibatake-proof:${side}:${field}:${nonce}`);

/** This phone's answer to the other's challenge: proof it holds the household key for this field (from its side). */
export async function prove(key: string, field: string, nonce: string, side: Side): Promise<string> {
  return toB64url(new Uint8Array(await crypto.subtle.sign("HMAC", await proofKey(key), proofText(field, nonce, side) as BufferSource)));
}

/** Checks the other phone's proof: for this field, this phone's challenge, made from the other side. */
export async function checkProof(key: string, field: string, nonce: string, proof: string, side: Side): Promise<boolean> {
  const sig = fromB64url(proof);
  if (!sig) return false;
  return crypto.subtle.verify("HMAC", await proofKey(key), sig as BufferSource, proofText(field, nonce, side) as BufferSource);
}

export const newNonce = () => toB64url(crypto.getRandomValues(new Uint8Array(16)));
