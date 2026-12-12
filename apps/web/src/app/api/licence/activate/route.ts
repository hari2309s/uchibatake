import { issueActivation, readLicence } from "@uchibatake/licence";
import { gate, rateLimiter, readJson, refuse } from "@/lib/server/guard";
import { licenceServer, SEAT } from "@/lib/server/licence";

/*
 * Activating the Offline licence on a phone (once, online). The phone sends its key and
 * its seat (a hash of its random id and the licence id: never the id itself). If the key
 * is ours and a seat is free (or this phone already has one), the reply is a signed
 * activation the phone checks offline from then on. Asking again from the same phone takes no
 * new seat: that's how phones renew an activation after the activation pair changes. Signed
 * with the activation pair, never the licence pair (docs/adr/0004). Nothing is logged here.
 */

const allowed = rateLimiter(10, 10 * 60_000);

export type ActivateProblem = "not-set-up" | "key" | "full" | "refunded" | "unknown" | "slow-down" | "later";
const fail = (problem: ActivateProblem, status: number) => refuse(problem, status);

export async function POST(req: Request) {
  const refused = gate(req, { origin: true, limit: allowed });
  if (refused) return refused;
  const server = await licenceServer();
  if (!server) return fail("not-set-up", 503);
  const body = await readJson(req, 4_000);
  if (typeof body?.key !== "string" || body.key.length > 2000 || typeof body.seat !== "string" || !SEAT.test(body.seat)) return fail("key", 400);
  const licence = await readLicence(body.key, server.licencePublicKey);
  if (!licence) return fail("key", 400);
  const { data, error } = await server.db.rpc("uchi_licence_activate", { p_licence: licence.id, p_seat: body.seat });
  if (error) return fail("later", 503);
  if (data !== "ok") return fail(data === "full" || data === "refunded" ? data : "unknown", 409);
  const activation = await issueActivation({ lic: licence.id, seat: body.seat, at: new Date().toISOString().slice(0, 10) }, server.activationSecretKey);
  return Response.json({ activation });
}
