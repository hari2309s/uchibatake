/*
 * Reads a ZIP into its files: entries stored as they are (what "Export my field" writes) or
 * deflated (a ZIP made again elsewhere). The browser's own DecompressionStream; no library.
 * A file someone picks could be anything, so there are limits: at most MAX_FILES entries,
 * MAX_TOTAL bytes once unpacked, and no entry larger unpacked than it says it is (a "ZIP bomb"
 * stops as soon as it passes them, instead of filling the phone's memory).
 */

/** About 50,000 photos: far beyond a family's field. */
export const MAX_FILES = 50_000;
/** 2 GB unpacked, all entries together. */
export const MAX_TOTAL = 2 * 1024 ** 3;

class TooBig extends Error {}

const u16 = (v: DataView, o: number) => v.getUint16(o, true);
const u32 = (v: DataView, o: number) => v.getUint32(o, true);

/** Unpacks a deflated entry, stopping once it passes `max` bytes. */
async function inflate(data: Uint8Array, max: number): Promise<Uint8Array> {
  const reader = new Blob([data as BlobPart]).stream().pipeThrough(new DecompressionStream("deflate-raw")).getReader();
  const parts: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > max) {
      await reader.cancel().catch(() => undefined);
      throw new TooBig();
    }
    parts.push(value);
  }
  const out = new Uint8Array(size);
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.byteLength;
  }
  return out;
}

/** The files in a ZIP, by name; null if it isn't a ZIP this can read. */
export async function unzip(blob: Blob): Promise<Map<string, Uint8Array> | null> {
  const buf = new Uint8Array(await blob.arrayBuffer());
  const view = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  // The end record is in the last 22 bytes (plus a comment of up to 64 KB).
  let end = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 22 - 65535); i--) if (u32(view, i) === 0x06054b50) {
    end = i;
    break;
  }
  if (end < 0) return null;
  const count = u16(view, end + 10);
  if (count > MAX_FILES) return null;
  let at = u32(view, end + 16);
  const files = new Map<string, Uint8Array>();
  const dec = new TextDecoder();
  let total = 0;
  for (let n = 0; n < count; n++) {
    if (at + 46 > buf.length || u32(view, at) !== 0x02014b50) return null;
    const method = u16(view, at + 10);
    const size = u32(view, at + 20);
    const unpacked = u32(view, at + 24);
    const nameLen = u16(view, at + 28);
    const extraLen = u16(view, at + 30);
    const commentLen = u16(view, at + 32);
    const local = u32(view, at + 42);
    const name = dec.decode(buf.subarray(at + 46, at + 46 + nameLen));
    at += 46 + nameLen + extraLen + commentLen;
    if (local + 30 > buf.length || u32(view, local) !== 0x04034b50) return null;
    const start = local + 30 + u16(view, local + 26) + u16(view, local + 28);
    const data = buf.subarray(start, start + size);
    if (name.endsWith("/")) continue;
    // What it says it unpacks to must fit what's left of the limit; it's held to that.
    total += method === 0 ? data.length : unpacked;
    if (total > MAX_TOTAL) return null;
    if (method === 0) files.set(name, data);
    else if (method === 8) {
      try {
        files.set(name, await inflate(data, unpacked));
      } catch (e) {
        if (e instanceof TooBig) return null;
        throw e;
      }
    } else return null;
  }
  return files;
}
