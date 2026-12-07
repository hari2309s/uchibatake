import { exportField } from "../export";
import { applyField, readFieldZip, type ImportResult } from "../field-import";
import { lock, unlock } from "./keys";
import { confirmPairing, getPairing, getPending, LAST_FAMILY_SYNC, phoneName } from "./pairing";
import { setMeta, type FieldDB } from "../data/db";

/*
 * The family field file (ADR-0003): this phone's field, locked with the household key, sent by
 * the share sheet (AirDrop, Nearby Share, Messages, email) and opened on another family phone,
 * where it merges (newest wins). Deletions travel; photos only if asked. A file that reaches
 * the wrong person can't be read.
 */

const MAGIC = new TextEncoder().encode("UCHIFAM1");

export async function makeFieldFile(db: FieldDB, opts: { photos: boolean }): Promise<File> {
  const p = await getPairing(db);
  if (!p) throw new Error("not paired");
  const zip = new Uint8Array(await (await exportField(db, { photos: opts.photos, deletions: true, forFamily: true })).arrayBuffer());
  const locked = await lock(p.key, zip);
  const name = phoneName().replace(/[^\p{L}\p{N} '’-]/gu, "").trim() || "a family phone";
  return new File([MAGIC, locked] as BlobPart[], `Field from ${name}.uchibatake`, { type: "application/octet-stream" });
}

export type OpenProblem = "not-paired" | "not-a-family-file" | "wrong-family";

/**
 * Opens a family field file on this phone: merged into the field, newest wins. A phone that
 * scanned a pairing code but hasn't got the family's field yet takes it whole from the file,
 * and the pairing is then its own.
 */
export async function openFieldFile(db: FieldDB, file: Blob): Promise<ImportResult | { ok: false; problem: OpenProblem }> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (bytes.length < MAGIC.length || !MAGIC.every((b, i) => bytes[i] === b)) return { ok: false, problem: "not-a-family-file" };
  const paired = await getPairing(db);
  const pending = await getPending(db);
  if (!paired && !pending) return { ok: false, problem: "not-paired" };
  for (const p of [paired, pending]) {
    if (!p) continue;
    const zip = await unlock(p.key, bytes.subarray(MAGIC.length));
    if (!zip) continue;
    const read = await readFieldZip(new Blob([zip as BlobPart]));
    if (typeof read === "string") return { ok: false, problem: read };
    const r = await applyField(db, read.data, read.files);
    if (r.ok) {
      if (p === pending) await confirmPairing(db, p);
      else await setMeta(db, LAST_FAMILY_SYNC, Date.now());
    }
    return r;
  }
  return { ok: false, problem: "wrong-family" };
}

/** Sends a file with the share sheet where there is one (phones), else saves it (computers). */
export async function shareFile(file: File): Promise<"shared" | "saved" | "cancelled"> {
  const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean };
  if (nav.share && nav.canShare?.({ files: [file] })) {
    try {
      await nav.share({ files: [file], title: file.name });
      return "shared";
    } catch (e) {
      if ((e as Error).name === "AbortError") return "cancelled";
    }
  }
  const url = URL.createObjectURL(file);
  const a = document.createElement("a");
  a.href = url;
  a.download = file.name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
  return "saved";
}
