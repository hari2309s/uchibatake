/**
 * TEST ONLY: the two signing pairs for the browser tests (docs/adr/0004: licence keys and
 * activations are signed by different pairs). CI builds the app with these public keys
 * (.github/workflows/ci.yml) so the licence screens can be tested end to end; the tests sign
 * licence keys and activations with the secrets. They are never the real pairs (pnpm
 * licence:keygen makes those, kept out of the repo), so nothing signed with them works in the
 * real app.
 */
export const TEST_LICENCE_KEYS = {
  publicKey: "f5w3Au68RdjRZUI2Ij7LpL4E_AgAu8mveNPHgxh1_9U",
  secretKey: "T265w9JJuVZzmRYtnHI0SuIeaZkWAn6e0WTVkXN9UVU",
};

export const TEST_ACTIVATION_KEYS = {
  publicKey: "JkouKRveG3pegxEqN2vK8hStR7PYQo_dLK25kbIwql0",
  secretKey: "Do6NdAXvHuTMm-G7FTXQP0OiQ2KyslMPGFXx8NtpygQ",
};
