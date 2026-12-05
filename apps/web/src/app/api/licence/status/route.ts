import { clientIp, rateLimiter } from "@/lib/server/guard";
import { licenceServer } from "@/lib/server/licence";

/*
 * The refund check (Offline licence): asked now and then by a phone that happens to be
 * online. It sends only the licence id and hears only whether that licence was refunded.
 */

const allowed = rateLimiter(30, 10 * 60_000);
const ID = /^[A-Za-z0-9_-]{16,64}$/;

export async function GET(req: Request) {
  if (!allowed(clientIp(req))) return Response.json({ problem: "slow-down" }, { status: 429 });
  const id = new URL(req.url).searchParams.get("id") ?? "";
  if (!ID.test(id)) return Response.json({ problem: "id" }, { status: 400 });
  const server = licenceServer();
  if (!server) return Response.json({ problem: "not-set-up" }, { status: 503 });
  const { data, error } = await server.db.rpc("uchi_licence_refunded", { p_licence: id });
  if (error) return Response.json({ problem: "later" }, { status: 503 });
  return Response.json({ refunded: data === true }, { headers: { "Cache-Control": "no-store" } });
}
