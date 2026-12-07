/** base64url without padding, for codes that go in QR codes and links (no btoa/atob: core has no browser). */
const A = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
const REV = new Map([...A].map((c, i) => [c, i]));

export function toB64url(bytes: Uint8Array): string {
  let out = "";
  for (let i = 0; i < bytes.length; i += 3) {
    const n = (bytes[i] << 16) | ((bytes[i + 1] ?? 0) << 8) | (bytes[i + 2] ?? 0);
    out += A[(n >> 18) & 63] + A[(n >> 12) & 63];
    if (i + 1 < bytes.length) out += A[(n >> 6) & 63];
    if (i + 2 < bytes.length) out += A[n & 63];
  }
  return out;
}

export function fromB64url(text: string): Uint8Array | null {
  if (text.length % 4 === 1) return null;
  const out: number[] = [];
  for (let i = 0; i < text.length; i += 4) {
    const v = [0, 1, 2, 3].map((k) => (i + k < text.length ? REV.get(text[i + k]) : 0));
    if (v.some((x) => x === undefined)) return null;
    const n = (v[0]! << 18) | (v[1]! << 12) | (v[2]! << 6) | v[3]!;
    out.push((n >> 16) & 255);
    if (i + 2 < text.length) out.push((n >> 8) & 255);
    if (i + 3 < text.length) out.push(n & 255);
  }
  return Uint8Array.from(out);
}

const utf8 = (s: string) => new TextEncoder().encode(s);
const fromUtf8 = (b: Uint8Array) => new TextDecoder().decode(b);
export const textToB64url = (s: string) => toB64url(utf8(s));
export const b64urlToText = (s: string) => {
  const b = fromB64url(s);
  return b ? fromUtf8(b) : null;
};
