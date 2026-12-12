import { getPublicKeyAsync, signAsync, utils, verifyAsync } from "@noble/ed25519";

/*
 * The Offline licence (a one-time purchase, no account).
 *
 * - A licence key is a small signed note: which licence, which product, how many
 *   phones, when it was issued. Nothing about the buyer. Signed by us (Ed25519)
 *   with the licence pair; the app checks it with the public key it ships with,
 *   so a key can be checked with no connection.
 * - "Up to N phones": a phone activates once, online. The server counts phones
 *   per licence and signs an activation for that phone, which the phone checks
 *   offline from then on. The server only ever sees a hash of a random phone id
 *   mixed with the licence id (a different hash for every licence).
 * - Updates are included forever: nothing here expires.
 *
 * Two signing pairs (docs/adr/0004-licence-signing-pairs.md):
 * - the licence pair signs licence keys. Its secret never goes on a server: only
 *   `pnpm licence:issue` uses it, from the seller's own machine;
 * - the activation pair signs activations, on the server. If that secret ever
 *   leaked, a new pair would undo the harm without touching a key sold: phones
 *   activate again by themselves the next time they're online.
 * The app ships both public keys, and they must differ.
 *
 * Every signature covers a label as well as the note ("uchibatake-licence:",
 * "uchibatake-activation:"), so one kind can never be passed off as the other.
 */

export const LICENCE_PREFIX = "UCHI1";

export type Product = "offline";

export interface Licence {
  v: 1;
  /** Random, 16 bytes in base64url: the licence's only identity. */
  id: string;
  product: Product;
  /** How many phones may activate it. */
  seats: number;
  /** "YYYY-MM-DD". */
  issued: string;
}

export interface Activation {
  v: 1;
  /** The licence it activates. */
  lic: string;
  /** seatHash(this phone's id, the licence id). */
  seat: string;
  /** "YYYY-MM-DD". */
  at: string;
}

const LICENCE_LABEL = "uchibatake-licence:";
const ACTIVATION_LABEL = "uchibatake-activation:";

// ── base64url ─────────────────────────────────────────────────────────────

export function toB64url(bytes: Uint8Array): string {
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export function fromB64url(text: string): Uint8Array | null {
  if (!/^[A-Za-z0-9_-]*$/.test(text)) return null;
  try {
    const s = atob(text.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - (text.length % 4)) % 4));
    return Uint8Array.from(s, (c) => c.charCodeAt(0));
  } catch {
    return null;
  }
}

const utf8 = (s: string) => new TextEncoder().encode(s);
const json = (bytes: Uint8Array): unknown => {
  try {
    return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
  } catch {
    return null;
  }
};

// ── keys ──────────────────────────────────────────────────────────────────

/** A new signing pair (base64url): the secret stays on the server; the public one ships in the app. */
export async function newKeyPair(): Promise<{ secretKey: string; publicKey: string }> {
  const secret = utils.randomSecretKey();
  return { secretKey: toB64url(secret), publicKey: toB64url(await getPublicKeyAsync(secret)) };
}

/** The public key that goes with a secret key; null if it isn't one. */
export async function publicKeyOf(secretKey: string): Promise<string | null> {
  const secret = keyBytes(secretKey);
  return secret ? toB64url(await getPublicKeyAsync(secret)) : null;
}

function keyBytes(key: string | Uint8Array, length = 32): Uint8Array | null {
  const bytes = typeof key === "string" ? fromB64url(key.trim()) : key;
  return bytes && bytes.length === length ? bytes : null;
}

/** A random licence id (16 bytes). */
export function newLicenceId(): string {
  return toB64url(crypto.getRandomValues(new Uint8Array(16)));
}

// ── signed notes ──────────────────────────────────────────────────────────

async function seal(label: string, body: object, secretKey: string | Uint8Array): Promise<string> {
  const secret = keyBytes(secretKey);
  if (!secret) throw new Error("bad secret key");
  const payload = toB64url(utf8(JSON.stringify(body)));
  const sig = await signAsync(utf8(label + payload), secret);
  return `${payload}.${toB64url(sig)}`;
}

async function open(label: string, sealed: string, publicKey: string | Uint8Array): Promise<unknown> {
  const pub = keyBytes(publicKey);
  const [payload, sigText, extra] = sealed.split(".");
  if (!pub || !payload || !sigText || extra !== undefined) return null;
  const sig = fromB64url(sigText);
  const body = fromB64url(payload);
  if (!sig || sig.length !== 64 || !body) return null;
  try {
    if (!(await verifyAsync(sig, utf8(label + payload), pub))) return null;
  } catch {
    return null;
  }
  return json(body);
}

const isDay = (s: unknown) => typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s);
const isId = (s: unknown) => typeof s === "string" && /^[A-Za-z0-9_-]{16,64}$/.test(s);

function asLicence(v: unknown): Licence | null {
  const l = v as Partial<Licence> | null;
  if (!l || l.v !== 1 || !isId(l.id) || l.product !== "offline" || !isDay(l.issued)) return null;
  if (typeof l.seats !== "number" || !Number.isInteger(l.seats) || l.seats < 1 || l.seats > 100) return null;
  return { v: 1, id: l.id!, product: l.product, seats: l.seats, issued: l.issued! };
}

function asActivation(v: unknown): Activation | null {
  const a = v as Partial<Activation> | null;
  if (!a || a.v !== 1 || !isId(a.lic) || !isId(a.seat) || !isDay(a.at)) return null;
  return { v: 1, lic: a.lic!, seat: a.seat!, at: a.at! };
}

// ── licences ──────────────────────────────────────────────────────────────

/** The licence key a buyer gets: "UCHI1-<note>.<signature>". */
export async function issueLicence(licence: Omit<Licence, "v">, secretKey: string | Uint8Array): Promise<string> {
  const body = asLicence({ v: 1, ...licence });
  if (!body) throw new Error("not a valid licence");
  return `${LICENCE_PREFIX}-${await seal(LICENCE_LABEL, body, secretKey)}`;
}

/**
 * The key someone pasted, typed or opened: whitespace and line breaks dropped, and a whole
 * link ("…/licence#UCHI1-…") or "licence=…" reduced to the key. Null if there's no key in it.
 */
export function findKey(input: string): string | null {
  const text = input.replace(/\s+/g, "");
  const m = text.match(new RegExp(`${LICENCE_PREFIX}-[A-Za-z0-9_-]+\\.[A-Za-z0-9_-]+`));
  return m ? m[0] : null;
}

/** The licence in a key, if we signed it; null for anything else (typos, other keys, edits). */
export async function readLicence(input: string, publicKey: string | Uint8Array): Promise<Licence | null> {
  const key = findKey(input);
  if (!key) return null;
  return asLicence(await open(LICENCE_LABEL, key.slice(LICENCE_PREFIX.length + 1), publicKey));
}

// ── activations ───────────────────────────────────────────────────────────

/** A phone's seat for a licence: SHA-256 of its random id and the licence id (so seats can't be linked across licences). */
export async function seatHash(deviceId: string, licenceId: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", utf8(`uchibatake-seat:${licenceId}:${deviceId}`));
  return toB64url(new Uint8Array(digest).slice(0, 18));
}

/** The server's word that this seat may use this licence. */
export async function issueActivation(activation: Omit<Activation, "v">, secretKey: string | Uint8Array): Promise<string> {
  const body = asActivation({ v: 1, ...activation });
  if (!body) throw new Error("not a valid activation");
  return seal(ACTIVATION_LABEL, body, secretKey);
}

/** The activation, if we signed it and it's for this licence and this phone's seat. */
export async function readActivation(sealed: string, publicKey: string | Uint8Array, expect: { licence: string; seat: string }): Promise<Activation | null> {
  const a = asActivation(await open(ACTIVATION_LABEL, sealed.trim(), publicKey));
  return a && a.lic === expect.licence && a.seat === expect.seat ? a : null;
}

/**
 * What an activation says, WITHOUT checking who signed it: only for deciding whether a phone
 * should ask for a fresh one (its own seat, signed by an older activation pair). Never trust it.
 */
export function unverifiedActivation(sealed: string): Activation | null {
  const [payload, sig, extra] = sealed.trim().split(".");
  const body = payload && sig && extra === undefined ? fromB64url(payload) : null;
  return body ? asActivation(json(body)) : null;
}
