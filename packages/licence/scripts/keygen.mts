/**
 * Makes the licence signing pair, once. The public key goes in NEXT_PUBLIC_LICENCE_PUBLIC_KEY
 * (it ships in the app); the secret key in LICENCE_SECRET_KEY (Vercel, server-only) and a
 * password manager. Never commit either to the repo; a new pair makes every key sold so far
 * unreadable, so keep the secret safe.
 */
import { newKeyPair } from "../src/index.ts";

const { publicKey, secretKey } = await newKeyPair();
console.log(`NEXT_PUBLIC_LICENCE_PUBLIC_KEY=${publicKey}`);
console.log(`LICENCE_SECRET_KEY=${secretKey}`);
