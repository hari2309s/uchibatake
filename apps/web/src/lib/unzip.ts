/*
 * Reads a ZIP into its files: entries stored as they are (what "Export my field" writes) or
 * deflated (a ZIP made again elsewhere). The browser's own DecompressionStream; no library.
 */

const u16 = (v: DataView, o: number) => v.getUint16(o, true);
const u32 = (v: DataView, o: number) => v.getUint32(o, true);

async function inflate(data: Uint8Array): Promise<Uint8Array> {
  const stream = new Blob([data as BlobPart]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
  return new Uint8Array(await new Response(stream).arrayBuffer());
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
  let at = u32(view, end + 16);
  const files = new Map<string, Uint8Array>();
  const dec = new TextDecoder();
  for (let n = 0; n < count; n++) {
    if (at + 46 > buf.length || u32(view, at) !== 0x02014b50) return null;
    const method = u16(view, at + 10);
    const size = u32(view, at + 20);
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
    if (method === 0) files.set(name, data);
    else if (method === 8) files.set(name, await inflate(data));
    else return null;
  }
  return files;
}
