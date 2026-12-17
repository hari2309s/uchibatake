import type { FieldDB } from "./data/db";
import { create } from "./data/repo";
import type { Photo } from "@uchibatake/core/types";

/*
 * Family photos: shrunk on the phone (longest side 1600 px, JPEG), kept in
 * this phone's own database, never uploaded (sharing leaves photos out).
 * "Export my field" includes them.
 */

export interface NewPhoto {
  blob: Blob;
  thumb?: Blob;
  width: number;
  height: number;
}

const MAX_SIDE = 1600;
/** Thumbnails show at 72 px: 240 covers a 3× screen. */
const THUMB_SIDE = 240;

/** The image drawn at most `side` on its longest side, as a JPEG. */
async function shrink(bmp: ImageBitmap, side: number, quality: number): Promise<{ blob: Blob; width: number; height: number }> {
  const scale = Math.min(1, side / Math.max(bmp.width, bmp.height));
  const width = Math.round(bmp.width * scale);
  const height = Math.round(bmp.height * scale);
  const c = document.createElement("canvas");
  c.width = width;
  c.height = height;
  c.getContext("2d")!.drawImage(bmp, 0, 0, width, height);
  const blob = await new Promise<Blob>((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error("no image"))), "image/jpeg", quality));
  return { blob, width, height };
}

/** A picked image, made phone-sized, with its thumbnail. Throws when the browser can't read it (some HEIC files on desktop). */
export async function preparePhoto(file: File): Promise<NewPhoto> {
  const bmp = await createImageBitmap(file);
  try {
    const big = await shrink(bmp, MAX_SIDE, 0.85);
    const thumb = await shrink(bmp, THUMB_SIDE, 0.8).then((t) => t.blob, () => undefined);
    return { ...big, thumb };
  } finally {
    bmp.close();
  }
}

/** A thumbnail for a photo saved without one (from an older version, a field file or another phone). */
export async function makeThumb(blob: Blob): Promise<Blob> {
  const bmp = await createImageBitmap(blob);
  try {
    return (await shrink(bmp, THUMB_SIDE, 0.8)).blob;
  } finally {
    bmp.close();
  }
}

/** A photo's row without its image bytes or this phone's thumbnail: what goes in a file or to another phone. */
export function photoMeta(p: Photo): Omit<Photo, "blob" | "thumb"> {
  const { blob: _blob, thumb: _thumb, ...rest } = p;
  void _blob;
  void _thumb;
  return rest;
}

/** Saves photos for something (a journal page, a harvest), in order. Returns their ids. */
export async function savePhotos(db: FieldDB, householdId: string, photos: NewPhoto[], owner: { table: Photo["owner_table"]; id: string }): Promise<string[]> {
  const ids: string[] = [];
  for (const p of photos) {
    const row = await create(db.photos, { blob: p.blob, ...(p.thumb ? { thumb: p.thumb } : {}), mime: "image/jpeg", width: p.width, height: p.height, owner_table: owner.table, owner_id: owner.id }, householdId);
    ids.push(row.id);
  }
  return ids;
}

/** Removes photos for good (they're only on this phone, so nothing to keep for sharing). */
export async function deletePhotos(db: FieldDB, ids: string[]): Promise<void> {
  if (ids.length) await db.photos.bulkDelete(ids);
}
