/**
 * TEST ONLY: a licence signing pair for the browser tests. CI builds the app with this public key
 * (.github/workflows/ci.yml) so the licence screens can be tested end to end; the tests sign
 * activations with the secret. It is never the real pair (pnpm licence:keygen makes that, kept
 * out of the repo), so nothing signed with it works in the real app.
 */
export const TEST_LICENCE_KEYS = {
  publicKey: "f5w3Au68RdjRZUI2Ij7LpL4E_AgAu8mveNPHgxh1_9U",
  secretKey: "T265w9JJuVZzmRYtnHI0SuIeaZkWAn6e0WTVkXN9UVU",
};
