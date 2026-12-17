import { assert, test } from "./t.mts";
import { cleanUrl, prepareEvent } from "../src/lib/analytics.ts";

test("analytics: addresses lose their query and fragment", () => {
  assert.equal(cleanUrl("https://uchibatake.app/welcome?utm_source=x&secret=abc#frag"), "https://uchibatake.app/welcome");
  assert.equal(cleanUrl("/welcome?x=1"), "/welcome");
});

test("analytics: ids and invite codes become :id", () => {
  assert.equal(cleanUrl("https://u.app/plants/3f2a9c1e-1111-4222-8333-444455556666"), "https://u.app/plants/:id");
  assert.equal(cleanUrl("https://u.app/spaces/demo-space-balcony/sheltered"), "https://u.app/spaces/:id/sheltered");
  assert.equal(cleanUrl("https://u.app/today/rule:water:balcony:2026-11-25"), "https://u.app/today/:id");
  assert.equal(cleanUrl("https://u.app/join/SECRETCODE123"), "https://u.app/join/:id");
  assert.equal(cleanUrl("https://u.app/join/abc/def"), "https://u.app/join/:id/:id", "everything after /join/");
  assert.equal(cleanUrl("https://u.app/x/0123456789abcdef0123"), "https://u.app/x/:id", "long hex");
});

test("analytics: ordinary pages and non-addresses stay as they are", () => {
  assert.equal(cleanUrl("https://u.app/journal/seeds"), "https://u.app/journal/seeds");
  assert.equal(cleanUrl("$direct"), "$direct");
  assert.equal(cleanUrl(""), "");
  assert.equal(cleanUrl(42), 42);
  assert.equal(cleanUrl(null), null);
});

test("every event: addresses cleaned, and no place worked out from the connection", () => {
  const e = prepareEvent({ properties: { $current_url: "https://u.app/join/abcdef0123456789abcdef0123456789?x=1", kind: "pot" }, $set: { $initial_referrer: "https://u.app/plants/3f2a9c1e-1111-4222-8333-444455556666" } })!;
  assert.equal(e.properties.$current_url, "https://u.app/join/:id");
  assert.equal((e.properties as Record<string, unknown>).$geoip_disable, true);
  assert.equal(e.properties.kind, "pot");
  assert.equal((e.$set as Record<string, unknown>).$initial_referrer, "https://u.app/plants/:id");
  assert.equal(prepareEvent(null), null);
});
