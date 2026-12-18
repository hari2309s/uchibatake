import { b64urlToText, textToB64url } from "./base64url.ts";

/*
 * The codes two family phones show each other (ADR-0003), as text (in a QR code, or copied):
 * - pairing (first time): the field's id, the household key, this phone's name, and its
 *   connection note (so the first sync happens straight away);
 * - sync (later): the field's id, this phone's name, its connection note (no key: both have it);
 * - reply: the other phone's connection note and name;
 * - key: a field shared through an account, and its household key, for a family phone that
 *   hasn't got it yet (the kitchen list is sealed with it). No connection: the server carries the rest.
 * A connection note is a compressed WebRTC description, made and read in the app.
 */

export const PAIR = "UCHI-PAIR1";
export const SYNC = "UCHI-SYNC1";
export const REPLY = "UCHI-REPLY1";
export const KEY = "UCHI-KEY1";

export type Code =
  | { kind: "pair"; field: string; key: string; name: string; note: string }
  | { kind: "sync"; field: string; name: string; note: string }
  | { kind: "reply"; name: string; note: string }
  | { kind: "key"; field: string; key: string; name: string };

const PREFIX = { pair: PAIR, sync: SYNC, reply: REPLY, key: KEY } as const;

export function writeCode(c: Code): string {
  const { kind, ...rest } = c;
  return `${PREFIX[kind]}.${textToB64url(JSON.stringify(rest))}`;
}

const str = (v: unknown, max = 4000) => typeof v === "string" && v.length > 0 && v.length <= max;
const isKey = (v: unknown): v is string => typeof v === "string" && /^[A-Za-z0-9_-]{43}$/.test(v);

/** A code from a scan or a paste (spaces and line breaks dropped); null if it isn't one. */
export function readCode(input: string): Code | null {
  const text = input.replace(/\s+/g, "");
  const m = text.match(/(UCHI-PAIR1|UCHI-SYNC1|UCHI-REPLY1|UCHI-KEY1)\.([A-Za-z0-9_-]+)/);
  if (!m) return null;
  let body: Record<string, unknown>;
  try {
    body = JSON.parse(b64urlToText(m[2]) ?? "null");
  } catch {
    return null;
  }
  if (!body || typeof body !== "object") return null;
  const name = str(body.name, 60) ? (body.name as string) : "A family phone";
  if (m[1] === KEY) {
    if (!str(body.field, 200) || !isKey(body.key)) return null;
    return { kind: "key", field: body.field as string, key: body.key, name };
  }
  if (!str(body.note)) return null;
  const note = body.note as string;
  if (m[1] === REPLY) return { kind: "reply", name, note };
  if (!str(body.field, 200)) return null;
  const field = body.field as string;
  if (m[1] === SYNC) return { kind: "sync", field, name, note };
  if (!isKey(body.key)) return null;
  return { kind: "pair", field, key: body.key, name, note };
}
