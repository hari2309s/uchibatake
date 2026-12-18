import "server-only";

/*
 * A heartbeat for a job nobody watches: after each good run, one bare GET to a check URL (a
 * healthchecks.io check, or any service like it). The service writes to the owner when the pings stop,
 * which also catches a job that stopped being called at all, something no log line can show.
 * Nothing about anyone goes with it. Without the URL, nothing is sent.
 */

/**
 * Whether a run went well enough to say so: every database write worked, and not every push failed.
 * A single family's push service failing on every run for an hour holds the pings back too: worth hearing about.
 */
export const ranWell = (r: { sent: number; failed: number; dbError: string | null }) => !r.dbError && !(r.failed > 0 && r.sent === 0);

/** Pings the check URL (https only); true if it answered. Never throws, and never logs the URL (it acts as a key). */
export async function heartbeat(raw: string | undefined, f: typeof fetch = fetch): Promise<boolean> {
  const url = raw?.trim();
  if (!url) return false;
  if (!url.startsWith("https://")) {
    console.warn("[push/tick] PUSH_HEARTBEAT_URL is set but isn't an https address; no heartbeat sent");
    return false;
  }
  try {
    const res = await f(url, { signal: AbortSignal.timeout(5_000), cache: "no-store" });
    if (!res.ok) console.warn(`[push/tick] heartbeat check answered ${res.status}; is PUSH_HEARTBEAT_URL right?`);
    return res.ok;
  } catch {
    console.warn("[push/tick] heartbeat check didn't answer");
    return false;
  }
}
