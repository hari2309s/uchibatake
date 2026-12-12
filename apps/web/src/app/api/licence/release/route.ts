import { readLicence } from "@uchibatake/licence";
import { gate, rateLimiter, readJson, refuse } from "@/lib/server/guard";
import { licenceServer, SEAT } from "@/lib/server/licence";

/*
 * "Take it off this phone", with a connection: frees this phone's seat so another phone can
 * use the licence. The phone sends its key and its seat (the same hash it activated with:
 * knowing it means being that phone). A licence key that isn't ours frees nothing. Nothing
 * is logged here. Phones that can't ask any more are freed by the seller (pnpm licence:seats).
 */

const allowed = rateLimiter(10, 10 * 60_000);

export type ReleaseProblem = "not-set-up" | "key" | "slow-down" | "later";

export async function POST(req: Request) {
  const refused = gate(req, { origin: true, limit: allowed });
  if (refused) return refused;
  const server = await licenceServer();
  if (!server) return refuse("not-set-up" satisfies ReleaseProblem, 503);
  const body = await readJson(req, 4_000);
  if (typeof body?.key !== "string" || body.key.length > 2000 || typeof body.seat !== "string" || !SEAT.test(body.seat)) return refuse("key" satisfies ReleaseProblem, 400);
  const licence = await readLicence(body.key, server.licencePublicKey);
  if (!licence) return refuse("key" satisfies ReleaseProblem, 400);
  const { data, error } = await server.db.rpc("uchi_licence_release", { p_licence: licence.id, p_seat: body.seat });
  if (error) return refuse("later" satisfies ReleaseProblem, 503);
  // "none": this phone's seat wasn't counted (already freed): the same outcome.
  return Response.json({ freed: data === "freed" }, { headers: { "Cache-Control": "no-store" } });
}
