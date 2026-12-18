import { planImport, photoMime, readFieldJson, fieldIdOf, type FieldData } from "@uchibatake/core/field-file";
import { mergeRows, SHARED_TABLES } from "@uchibatake/core/merge";
import type { Photo, Row } from "@uchibatake/core/types";
import { photoMeta } from "./photos";
import { getMeta, rowTable as table, type FieldDB } from "./data/db";
import { applyGone, dropNotes, goneFor } from "./data/compact";
import { householdId, live, setSettings } from "./data/repo";
import { SHARING_KEY } from "./data/share";
import { unzip } from "./unzip";

/*
 * "Import my field" (ADR-0003): a ZIP from "Export my field", from this phone or another.
 * - This phone's field is empty: the file's field comes whole (its id and settings): moving phones.
 * - The same field: merged, newest wins (@uchibatake/core/merge).
 * - A different field, while this phone has one: refused, in words. Two families' fields never mix.
 * Photos come too, the ones this phone doesn't have. Family field files (encrypted) use the same.
 */

export type ImportProblem = "not-a-field" | "newer" | "different-field" | "sharing-on";
export type ImportResult = { ok: true; kind: "adopted" | "merged"; changes: number; photos: number } | { ok: false; problem: ImportProblem };

/** The field in a ZIP: field.json, and its photos' files. */
export async function readFieldZip(blob: Blob): Promise<{ data: FieldData; files: Map<string, Uint8Array> } | ImportProblem> {
  const files = await unzip(blob).catch(() => null);
  const json = files?.get("field.json");
  if (!files || !json) return "not-a-field";
  let parsed: unknown;
  try {
    parsed = JSON.parse(new TextDecoder().decode(json));
  } catch {
    return "not-a-field";
  }
  const data = readFieldJson(parsed);
  if (!data) return "not-a-field";
  if ("newer" in data) return "newer";
  return { data, files };
}

/**
 * Whether this phone's field is still empty: nothing grown, written or measured in it. Only
 * the household itself, the family members onboarding set up, and what the weather or the
 * rules added on their own. Anything else, a sensor's readings too, and it's not given up.
 */
export async function isEmptyField(db: FieldDB): Promise<boolean> {
  for (const t of SHARED_TABLES) {
    if (t === "households" || t === "members") continue;
    const rows = (await live(table(db, t))) as (Row & { source?: string })[];
    const made = t === "tasks" ? rows.filter((r) => r.source === "user") : t === "notices" ? [] : rows;
    if (made.length) return false;
  }
  return (await live(db.photos)).length === 0;
}


/** Brings a field's data into this phone's database. */
export async function applyField(db: FieldDB, data: FieldData, files: Map<string, Uint8Array>): Promise<ImportResult> {
  const fileField = fieldIdOf(data);
  if (!fileField) return { ok: false, problem: "not-a-field" };
  const plan = planImport({ fieldId: await householdId(db), empty: await isEmptyField(db), sharing: !!(await getMeta(db, SHARING_KEY)) }, fileField);
  if (plan === "different-field" || plan === "sharing-on") return { ok: false, problem: plan };
  let changes = 0;
  let photos = 0;
  await db.transaction("rw", [...SHARED_TABLES.map((t) => table(db, t)), db.photos, db.meta, db.gone], async () => {
    if (plan === "adopt") {
      // The empty field here makes way for the one coming in (whatever onboarding had started, and any leftovers).
      for (const t of SHARED_TABLES) await table(db, t).clear();
      await db.photos.clear();
      await db.gone.clear();
    }
    for (const t of SHARED_TABLES) {
      // Only the field's own rows: nothing filed under another household comes in.
      const incoming = (data.tables[t] ?? []).filter((r) => r.household_id === fileField);
      if (!incoming.length) continue;
      const ids = incoming.map((r) => r.id);
      const locals = await table(db, t).bulkGet(ids);
      // Marked to share on, as anything made here is (an account that later shares sends it).
      const r = mergeRows(t, locals, incoming, { dirty: 1, now: Date.now(), gone: await goneFor(db, t, ids) });
      if (r.put.length) await table(db, t).bulkPut(r.put);
      await dropNotes(db, t, r.put);
      changes += r.taken;
    }
    // Deleted long ago on the phone that sent the file: deleted here too.
    for (const t of SHARED_TABLES) changes += await applyGone(db, t, data.gone?.[t] ?? []);
    // Photos: the ones this phone doesn't have yet (a photo never changes once taken).
    for (const p of data.photos) {
      const bytes = files.get(p.file);
      if (!bytes || p.deleted_at || p.household_id !== fileField || (await db.photos.get(p.id))) continue;
      const { file: _file, ...row } = p;
      void _file;
      const meta = row as Row & Partial<Omit<Photo, "blob">>;
      // Only an image: the file says what the bytes are, and anything else is left out.
      const mime = photoMime(meta.mime);
      if (!mime) continue;
      await db.photos.put({ ...photoMeta(meta as Photo), mime, blob: new Blob([bytes as BlobPart], { type: mime }), dirty: 0 });
      photos++;
    }
  });
  if (plan === "adopt" && data.settings) await setSettings(db, data.settings);
  return { ok: true, kind: plan === "adopt" ? "adopted" : "merged", changes, photos };
}

/** "Import my field": a ZIP from "Export my field". */
export async function importField(db: FieldDB, blob: Blob): Promise<ImportResult> {
  const read = await readFieldZip(blob);
  if (typeof read === "string") return { ok: false, problem: read };
  return applyField(db, read.data, read.files);
}
