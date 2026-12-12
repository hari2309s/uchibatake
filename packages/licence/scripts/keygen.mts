/**
 * Makes one of the Offline licence's two signing pairs (docs/adr/0004-licence-signing-pairs.md):
 *
 *   pnpm licence:keygen activation   the pair that signs activations, on the server
 *   pnpm licence:keygen licence      the pair that signs licence keys, once, ever
 *
 * - activation: NEXT_PUBLIC_LICENCE_ACTIVATION_PUBLIC_KEY (ships in the app) and
 *   LICENCE_ACTIVATION_SECRET_KEY (Vercel, server-only). A new pair can replace it at any time:
 *   phones activate again by themselves the next time they're online.
 * - licence: NEXT_PUBLIC_LICENCE_PUBLIC_KEY (ships in the app) and LICENCE_SECRET_KEY, which
 *   stays in .env.local on your own machine and a password manager, never on Vercel. A new
 *   licence pair makes every key sold so far unreadable.
 *
 * Never commit either secret.
 */
import { newKeyPair } from "../src/index.ts";

const which = process.argv[2];
if (which !== "licence" && which !== "activation") {
  console.error("Say which pair: `pnpm licence:keygen activation` or `pnpm licence:keygen licence`.");
  console.error("A new licence pair makes every key sold so far unreadable; the activation pair can be replaced any time.");
  process.exit(1);
}

const { publicKey, secretKey } = await newKeyPair();
if (which === "licence") {
  console.log("# The licence pair. The secret stays on this machine and in a password manager: never on Vercel.");
  console.log(`NEXT_PUBLIC_LICENCE_PUBLIC_KEY=${publicKey}`);
  console.log(`LICENCE_SECRET_KEY=${secretKey}`);
} else {
  console.log("# The activation pair. Both go on Vercel (the secret server-only), and in .env.local for local runs.");
  console.log(`NEXT_PUBLIC_LICENCE_ACTIVATION_PUBLIC_KEY=${publicKey}`);
  console.log(`LICENCE_ACTIVATION_SECRET_KEY=${secretKey}`);
}
