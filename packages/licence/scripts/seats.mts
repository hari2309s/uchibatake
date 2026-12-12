/**
 * The phones (seats) using one Offline licence, and freeing them, for when a buyer's phone
 * can't free its own (lost, reset, storage cleared):
 *
 *   pnpm licence:seats <key or licence id>                 list its phones
 *   pnpm licence:seats <key or licence id> --free <seat>   free one (the start of its seat is enough)
 *   pnpm licence:seats <key or licence id> --free-all      free every phone
 *
 * Phones already switched on keep working offline either way: freeing only lets other
 * phones take the places. Reads .env.local at the repo root (NEXT_PUBLIC_SUPABASE_URL,
 * SUPABASE_SECRET_KEY; NEXT_PUBLIC_LICENCE_PUBLIC_KEY to read a key).
 */
import { findKey, readLicence } from "../src/index.ts";

const [input, flag, value] = process.argv.slice(2);
const { NEXT_PUBLIC_SUPABASE_URL: url, SUPABASE_SECRET_KEY: service, NEXT_PUBLIC_LICENCE_PUBLIC_KEY: pub } = process.env;
if (!input) throw new Error("Which licence? pnpm licence:seats <key or licence id> [--free <seat> | --free-all]");
if (!url || !service) throw new Error("Set NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SECRET_KEY in .env.local.");
if (flag && flag !== "--free" && flag !== "--free-all") throw new Error(`Unknown option ${flag}: use --free <seat> or --free-all.`);
if (flag === "--free" && !value) throw new Error("--free needs a seat (or the start of one) from the list.");

let id = input.trim();
if (findKey(input)) {
  if (!pub) throw new Error("Set NEXT_PUBLIC_LICENCE_PUBLIC_KEY to read a key, or pass the licence id.");
  const licence = await readLicence(input, pub);
  if (!licence) throw new Error("That key isn't one of ours.");
  id = licence.id;
}
if (!/^[A-Za-z0-9_-]{16,64}$/.test(id)) throw new Error("That isn't a licence key or id.");

const rest = async (path: string, init?: RequestInit) => {
  const res = await fetch(`${url}/rest/v1/${path}`, { ...init, headers: { apikey: service, Authorization: `Bearer ${service}`, "Content-Type": "application/json", Prefer: "return=representation", ...init?.headers } });
  if (!res.ok) throw new Error(`Supabase said ${res.status}: ${await res.text()}`);
  return res.json() as Promise<Record<string, string | number | null>[]>;
};
const q = encodeURIComponent;

const [licence] = await rest(`uchi_licences?id=eq.${q(id)}&select=seats,issued,refunded_at`);
if (!licence) throw new Error(`No licence ${id} is recorded.`);
const seats = await rest(`uchi_licence_seats?licence_id=eq.${q(id)}&select=seat,activated_at&order=activated_at`);

if (!flag) {
  console.log(`Licence ${id}: ${seats.length} of ${licence.seats} phones in use. Issued ${licence.issued}${licence.refunded_at ? `, refunded ${licence.refunded_at}` : ""}.`);
  for (const s of seats) console.log(`  ${s.seat}  since ${String(s.activated_at).slice(0, 10)}`);
  process.exit(0);
}

const chosen = flag === "--free-all" ? seats : seats.filter((s) => String(s.seat).startsWith(value!));
if (flag === "--free" && chosen.length !== 1) throw new Error(chosen.length ? `"${value}" matches ${chosen.length} phones: give more of the seat.` : `No phone of this licence has a seat starting "${value}".`);
for (const s of chosen) await rest(`uchi_licence_seats?licence_id=eq.${q(id)}&seat=eq.${q(String(s.seat))}`, { method: "DELETE" });
console.log(`Freed ${chosen.length} ${chosen.length === 1 ? "phone" : "phones"}. Licence ${id}: ${seats.length - chosen.length} of ${licence.seats} in use.`);
