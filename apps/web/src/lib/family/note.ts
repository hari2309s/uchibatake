import { fromB64url, toB64url } from "@uchibatake/core/base64url";

/*
 * A WebRTC connection note (a session description), small enough for a QR code: deflated, then
 * base64url. Only what a home-Wi-Fi connection needs is in it: no STUN or TURN server addresses.
 */

async function squeeze(text: string): Promise<Uint8Array> {
  const stream = new Blob([text]).stream().pipeThrough(new CompressionStream("deflate-raw"));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

async function unsqueeze(bytes: Uint8Array): Promise<string> {
  const stream = new Blob([bytes as BlobPart]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
  return new Response(stream).text();
}

export async function packNote(d: RTCSessionDescriptionInit): Promise<string> {
  return toB64url(await squeeze(JSON.stringify({ t: d.type, s: d.sdp })));
}

export async function unpackNote(note: string): Promise<RTCSessionDescriptionInit | null> {
  const bytes = fromB64url(note);
  if (!bytes) return null;
  try {
    const { t, s } = JSON.parse(await unsqueeze(bytes)) as { t?: string; s?: string };
    return (t === "offer" || t === "answer") && typeof s === "string" ? { type: t, sdp: s } : null;
  } catch {
    return null;
  }
}
