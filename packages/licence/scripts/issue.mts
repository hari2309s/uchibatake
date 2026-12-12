/**
 * Issues one Offline licence (until payments are integrated, and for testing):
 *   pnpm licence:issue [--seats 5] [--site https://uchibatake.vercel.app] [--dry-run]
 * Signs it with LICENCE_SECRET_KEY, records it in Supabase (so phones can activate it),
 * and prints the key and the activation link. Reads .env.local at the repo root.
 * LICENCE_SECRET_KEY lives only on this machine (and a password manager), never on Vercel:
 * the server signs activations with its own pair (docs/adr/0004-licence-signing-pairs.md).
 */
import { issueLicence, newLicenceId, readLicence } from "../src/index.ts";

const arg = (name: string) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? process.argv[i + 1] : undefined;
};
const seats = Number(arg("seats") ?? 5);
if (!Number.isInteger(seats) || seats < 1 || seats > 100) throw new Error("--seats is a whole number of phones, 1 to 100.");
const site = (arg("site") ?? "https://uchibatake.vercel.app").replace(/\/$/, "");
const dry = process.argv.includes("--dry-run");
const { LICENCE_SECRET_KEY: secret, NEXT_PUBLIC_LICENCE_PUBLIC_KEY: pub, NEXT_PUBLIC_SUPABASE_URL: url, SUPABASE_SECRET_KEY: service } = process.env;
if (!secret || !pub) throw new Error("Set LICENCE_SECRET_KEY and NEXT_PUBLIC_LICENCE_PUBLIC_KEY (pnpm licence:keygen licence makes them).");
if (process.env.NEXT_PUBLIC_LICENCE_ACTIVATION_PUBLIC_KEY === pub || process.env.LICENCE_ACTIVATION_SECRET_KEY === secret)
  throw new Error("The activation pair is the licence pair. Make a separate one: pnpm licence:keygen activation.");

const licence = { id: newLicenceId(), product: "offline" as const, seats, issued: new Date().toISOString().slice(0, 10) };
const key = await issueLicence(licence, secret);
if (!(await readLicence(key, pub))) throw new Error("The public key doesn't match the secret key.");

if (!dry) {
  if (!url || !service) throw new Error("Set NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SECRET_KEY to record it (or pass --dry-run).");
  const res = await fetch(`${url}/rest/v1/uchi_licences`, {
    method: "POST",
    headers: { apikey: service, Authorization: `Bearer ${service}`, "Content-Type": "application/json", Prefer: "return=minimal" },
    body: JSON.stringify({ id: licence.id, product: licence.product, seats: licence.seats, issued: licence.issued }),
  });
  if (!res.ok) throw new Error(`Couldn't record the licence (${res.status}): ${await res.text()}`);
}

console.log(`Licence ${licence.id}: ${seats} phones${dry ? " (not recorded: --dry-run)" : ""}`);
console.log(`\nKey:\n${key}\n\nActivation link:\n${site}/licence#${key}`);
