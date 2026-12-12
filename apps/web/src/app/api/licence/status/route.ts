import { gate, rateLimiter, refuse } from "@/lib/server/guard";
import { licenceServer } from "@/lib/server/licence";

/*
 * The refund check (Offline licence): asked now and then by a phone that happens to be
 * online. It sends only the licence id and hears only whether that licence was refunded.
 */

const allowed = rateLimiter(30, 10 * 60_000);
const ID = /^[A-Za-z0-9_-]{16,64}$/;

export async function GET(req: Request) {
  const refused = gate(req, { limit: allowed });
  if (refused) return refused;
  const id = new URL(req.url).searchParams.get("id") ?? "";
  if (!ID.test(id)) return refuse("id", 400);
  const server = await licenceServer();
  if (!server) return refuse("not-set-up", 503);
  const { data, error } = await server.db.rpc("uchi_licence_refunded", { p_licence: id });
  if (error) return refuse("later", 503);
  return Response.json({ refunded: data === true }, { headers: { "Cache-Control": "no-store" } });
}
