import { isGoneItem, type GoneItem } from "./compact.ts";
import type { SharedTable } from "./merge.ts";
import { isRow, SHARED_TABLES } from "./merge.ts";
import { isRowOf } from "./row-shape.ts";
import type { Row, Settings } from "./types.ts";

/*
 * A field on paper: what "Export my field" writes (field.json, beside photos/ in a ZIP), and
 * what "Import my field" and family field files read back (ADR-0003).
 */

export const FIELD_FORMAT = "uchibatake-field-1";

export interface FieldData {
  format: string;
  exported_at?: string;
  settings?: Partial<Settings>;
  /** Shared tables' rows, by table. */
  tables: Partial<Record<SharedTable, Row[]>>;
  /** Photo rows (their bytes are files in the ZIP, at `file`). */
  photos: (Row & { file: string; mime?: string })[];
  /** Rows deleted long ago on the sending phone, shrunk to notes (core/compact.ts), by table. Family files only. */
  gone: Partial<Record<SharedTable, GoneItem[]>>;
}

/** field.json as written, read back; null if it isn't a field (or is from a newer version). */
export function readFieldJson(json: unknown): FieldData | { newer: true } | null {
  const d = json as Record<string, unknown> | null;
  if (!d || typeof d !== "object" || typeof d.format !== "string" || !d.format.startsWith("uchibatake-field-")) return null;
  if (d.format !== FIELD_FORMAT) return { newer: true };
  const tables: Partial<Record<SharedTable, Row[]>> = {};
  // Each row as this build knows its table (row-shape.ts): anything else is left out, not written.
  for (const t of SHARED_TABLES) if (Array.isArray(d[t])) tables[t] = (d[t] as unknown[]).filter((r): r is Row => isRowOf(t, r));
  const photos = Array.isArray(d.photos) ? (d.photos as unknown[]).filter((p): p is Row & { file: string } => isRow(p) && typeof (p as { file?: unknown }).file === "string") : [];
  const gone: Partial<Record<SharedTable, GoneItem[]>> = {};
  const g = d.gone as Record<string, unknown> | undefined;
  if (g && typeof g === "object") for (const t of SHARED_TABLES) if (Array.isArray(g[t])) gone[t] = (g[t] as unknown[]).filter(isGoneItem);
  return { format: d.format, exported_at: typeof d.exported_at === "string" ? d.exported_at : undefined, settings: (d.settings as Partial<Settings>) ?? undefined, tables, photos, gone };
}

/** The image types a photo may be (the app takes JPEGs; phones may hand over these too). Never SVG, which can carry script. */
const PHOTO_TYPES = ["image/jpeg", "image/png", "image/webp", "image/heic", "image/heif"];

/**
 * A photo's type, from a file or another phone: one of PHOTO_TYPES (lowercased), a JPEG when it
 * doesn't say, or null for anything else (left out).
 */
export function photoMime(v: unknown): string | null {
  if (v === undefined || v === null || v === "") return "image/jpeg";
  if (typeof v !== "string") return null;
  const m = v.toLowerCase();
  return PHOTO_TYPES.includes(m) ? m : null;
}

/** The field a file is of (its household row's id), or null. */
export const fieldIdOf = (data: FieldData): string | null => data.tables.households?.find((h) => !h.deleted_at)?.id ?? null;

export type ImportPlan =
  /** This phone's field is empty: take the file's field whole (its id, its settings). Moving phones. */
  | "adopt"
  /** The same field: merge, newest wins. */
  | "merge"
  /** A different field, and this phone already has one: never mix two families' fields. */
  | "different-field"
  /** This phone shares its field through an account: a file would fight the server's copy. */
  | "sharing-on";

/** What importing a field file into this phone would do. */
export function planImport(here: { fieldId: string; empty: boolean; sharing: boolean }, fileFieldId: string): ImportPlan {
  if (here.sharing) return "sharing-on";
  if (fileFieldId === here.fieldId) return "merge";
  return here.empty ? "adopt" : "different-field";
}
