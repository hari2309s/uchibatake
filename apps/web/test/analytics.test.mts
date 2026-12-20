import { assert, test } from "./t.mts";
import { cleanUrl, errorKind, fromThisApp, isOwnError, prepareEvent } from "../src/lib/analytics.ts";

test("app_error: the error's type and the server's id, never its message", () => {
  const e = Object.assign(new TypeError("Cannot read 'Rosie's tomato notes'"), { digest: "2915487365" });
  assert.deepEqual(errorKind(e, "screen"), { error: "TypeError", digest: "2915487365", where: "screen" });
  assert.equal(JSON.stringify(errorKind(e, "whole_app")).includes("tomato"), false);
  // A made-up name or id that could carry words is replaced.
  assert.deepEqual(errorKind({ name: "Error: Ida's balcony at Ferdinand Bolstraat", digest: "a b" }, "whole_app"), { error: "Error", digest: null, where: "whole_app" });
  assert.deepEqual(errorKind({ name: "Rosie" }, "screen").error, "Error", "a one-word name that isn't a known type");
  assert.deepEqual(errorKind({}, "background"), { error: "Error", digest: null, where: "background" });
  // Anything may be thrown.
  for (const thrown of [null, undefined, "a string", 42]) assert.deepEqual(errorKind(thrown, "screen"), { error: "Error", digest: null, where: "screen" });
});

test("app_error in the background: faults in the app only, not aborts, failed connections or scripts from elsewhere", () => {
  assert.equal(isOwnError(new TypeError("Cannot read properties of undefined (reading 'area')")), true);
  assert.equal(isOwnError(Object.assign(new Error("x"), { name: "DatabaseClosedError" })), true);
  assert.equal(isOwnError(new DOMException("stopped", "AbortError")), false, "a fetch stopped on purpose");
  assert.equal(isOwnError(new DOMException("timed out", "TimeoutError")), false, "AbortSignal.timeout");
  // Offline or a bad network, as each browser says it.
  for (const m of ["Failed to fetch", "Load failed", "NetworkError when attempting to fetch resource.", "Network request failed", "The network connection was lost."]) assert.equal(isOwnError(new TypeError(m)), false, m);
  // An ErrorEvent from another site's script ("Script error.") or ResizeObserver has no error; a rejection may carry anything.
  for (const other of [null, undefined, "a string", { name: "TypeError" }]) assert.equal(isOwnError(other), false);
  const origin = "https://uchibatake.app";
  assert.equal(fromThisApp("https://uchibatake.app/_next/static/chunks/app.js", origin), true);
  assert.equal(fromThisApp("", origin), true, "the page's own inline script");
  assert.equal(fromThisApp("chrome-extension://abc/content.js", origin), false);
  assert.equal(fromThisApp("https://uchibatake.app.evil.example/x.js", origin), false);
});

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

test("every event: addresses cleaned, and no place worked out from the connection unless the yes covers it", () => {
  const e = prepareEvent({ properties: { $current_url: "https://u.app/join/abcdef0123456789abcdef0123456789?x=1", kind: "pot" }, $set: { $initial_referrer: "https://u.app/plants/3f2a9c1e-1111-4222-8333-444455556666" } })!;
  assert.equal(e.properties.$current_url, "https://u.app/join/:id");
  assert.equal((e.properties as Record<string, unknown>).$geoip_disable, true, "by default: no place");
  assert.equal(e.properties.kind, "pot");
  assert.equal((e.$set as Record<string, unknown>).$initial_referrer, "https://u.app/plants/:id");
  assert.equal(prepareEvent(null), null);
  // A yes to the question that names the country and city: PostHog may work it out (the map).
  const placed = prepareEvent({ properties: { $current_url: "https://u.app/plants/demo-kale", $geoip_disable: true } }, true)!;
  assert.equal("$geoip_disable" in placed.properties, false, "nothing (not even a leftover) stops it");
  assert.equal(placed.properties.$current_url, "https://u.app/plants/:id");
});

test("a page leave: its addresses cleaned like a page view's, the rest as PostHog made it", () => {
  const e = prepareEvent({ event: "$pageleave", properties: { $current_url: "https://u.app/spaces/3f2a9c1e-1111-4222-8333-444455556666?tab=1", $prev_pageview_pathname: "/plants/demo-kale", $prev_pageview_duration: 12.5, $prev_pageview_max_scroll_percentage: 0.8 } }, true)!;
  assert.deepEqual(e.properties, { $current_url: "https://u.app/spaces/:id", $prev_pageview_pathname: "/plants/:id", $prev_pageview_duration: 12.5, $prev_pageview_max_scroll_percentage: 0.8 });
});
