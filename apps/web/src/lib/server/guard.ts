import "server-only";
/*
 * The app's own server routes all start the same way: who may call (this app's pages only,
 * or the cron with its secret), how often (a few calls per address per window), and what
 * they may send (a JSON object, no bigger than the route needs). A refusal is always the
 * same calm shape, { problem }, with a status: never a stack trace or an error from below.
 *
 * The rate counter is per server instance: a best-effort guard, not a quota system.
 */

export function rateLimiter(perWindow: number, windowMs: number): (ip: string) => boolean {
  const hits = new Map<string, number[]>();
  return (ip) => {
    const now = Date.now();
    const recent = (hits.get(ip) ?? []).filter((t) => now - t < windowMs);
    if (recent.length >= perWindow) return false;
    recent.push(now);
    hits.set(ip, recent);
    if (hits.size > 5000) hits.clear();
    return true;
  };
}

export function sameOrigin(req: Request): boolean {
  const host = req.headers.get("host");
  const from = req.headers.get("origin") ?? req.headers.get("referer");
  if (!host || !from) return false;
  try {
    return new URL(from).host === host;
  } catch {
    return false;
  }
}

export const clientIp = (req: Request) => req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";

/** A refusal: { problem } with its status. */
export const refuse = (problem: string, status: number) => Response.json({ problem }, { status, headers: { "Cache-Control": "no-store" } });

/**
 * Who may call, and how often. A refusal to send back, or null to go on.
 * `origin`: only this app's own pages (a browser sends Origin or Referer with the call).
 */
export function gate(req: Request, opts: { origin?: boolean; limit?: (ip: string) => boolean }): Response | null {
  if (opts.origin && !sameOrigin(req)) return refuse("forbidden", 403);
  if (opts.limit && !opts.limit(clientIp(req))) return refuse("slow-down", 429);
  return null;
}

/**
 * The request's body, if it's a JSON object of at most maxBytes; null for anything else (too
 * big, not JSON, not an object). Stops reading as soon as it's too big. Never throws.
 */
export async function readJson(req: Request, maxBytes: number): Promise<Record<string, unknown> | null> {
  if (Number(req.headers.get("content-length")) > maxBytes || !req.body) return null;
  const reader = req.body.getReader();
  const parts: Uint8Array[] = [];
  let size = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > maxBytes) {
        await reader.cancel();
        return null;
      }
      parts.push(value);
    }
    const bytes = new Uint8Array(size);
    let at = 0;
    for (const p of parts) {
      bytes.set(p, at);
      at += p.byteLength;
    }
    const v: unknown = JSON.parse(new TextDecoder().decode(bytes));
    return v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

/** Compares two secrets in the same time whatever they hold (so timing doesn't give one away). */
export function sameSecret(a: string, b: string): boolean {
  const x = new TextEncoder().encode(a);
  const y = new TextEncoder().encode(b);
  let diff = x.length ^ y.length;
  for (let i = 0; i < Math.max(x.length, y.length); i++) diff |= (x[i] ?? 0) ^ (y[i] ?? 0);
  return diff === 0;
}
