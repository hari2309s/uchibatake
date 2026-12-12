import { getMeta, setMeta, type FieldDB } from "@/lib/data/db";
import { photoCheckBody, photoCheckMessages, readPhotoAnswer, type CheckProblem, type PhotoAnswer } from "@uchibatake/core/photo-check";

/*
 * The family's own AI key, for the plant photo check (bring your own key). It's kept in this
 * field's meta on this phone: meta never syncs, isn't in "Export my field", and isn't sent
 * phone to phone (only the settings row is, and this isn't in it). With a key here the photo
 * goes from this phone straight to the provider, never through our server, so it works with
 * the Offline licence too. Our own keys stay on the server (app/api/diagnose).
 *
 * Only OpenRouter for now: one key for many vision models, and it takes calls from a browser.
 */

export const OWN_KEY = "ownAiKey";

export interface OwnKey {
  provider: "openrouter";
  key: string;
}

const OPENROUTER = "https://openrouter.ai/api/v1";
/** A small vision model that's free on OpenRouter (the same one our server falls back to). */
export const OWN_MODEL = "google/gemma-3-27b-it:free";

export const getOwnKey = async (db: FieldDB): Promise<OwnKey | null> => {
  const k = await getMeta<OwnKey>(db, OWN_KEY);
  return k && k.provider === "openrouter" && typeof k.key === "string" && k.key ? k : null;
};

export const forgetOwnKey = (db: FieldDB) => db.meta.delete(OWN_KEY);

export type SaveResult = "saved" | "wrong-key" | "offline" | "not-now";

/** Checks the key with OpenRouter (it says only whether the key is real), then keeps it. */
export async function saveOwnKey(db: FieldDB, raw: string): Promise<SaveResult> {
  const key = raw.trim();
  if (!/^[\x21-\x7e]{10,200}$/.test(key)) return "wrong-key";
  if (typeof navigator !== "undefined" && !navigator.onLine) return "offline";
  try {
    const res = await fetch(`${OPENROUTER}/key`, { headers: { authorization: `Bearer ${key}` }, signal: AbortSignal.timeout(15_000) });
    if (res.status === 401 || res.status === 403) return "wrong-key";
    if (!res.ok) return "not-now";
  } catch {
    return "not-now";
  }
  await setMeta(db, OWN_KEY, { provider: "openrouter", key } satisfies OwnKey);
  return "saved";
}

/** One photo check with the family's key, straight to OpenRouter. Null on any failure (the caller uses the rules). */
export async function askWithOwnKey(own: OwnKey, cropName: string, problems: readonly CheckProblem[], symptoms: readonly string[], image: string): Promise<PhotoAnswer | null> {
  try {
    const res = await fetch(`${OPENROUTER}/chat/completions`, {
      method: "POST",
      headers: { authorization: `Bearer ${own.key}`, "content-type": "application/json" },
      body: JSON.stringify(photoCheckBody(OWN_MODEL, photoCheckMessages(cropName, problems, symptoms, image))),
      signal: AbortSignal.timeout(25_000),
    });
    if (!res.ok) return null;
    return readPhotoAnswer(await res.json(), problems);
  } catch {
    return null;
  }
}
