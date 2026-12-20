import { fileURLToPath } from "node:url";
import { join } from "node:path";
import { assert, test } from "./t.mts";
import nextConfig from "../next.config.ts";
import { nextRewrites, pageFor } from "../src/routes.ts";
import { appPages } from "../scripts/app-pages.mjs";

const web = fileURLToPath(new URL("..", import.meta.url));
const pages: string[] = appPages(join(web, "src/app"));

test("offline: the worker keeps every page of the app, the item pages included", () => {
  for (const p of ["/", "/welcome", "/privacy", "/licence", "/journal/seeds", "/start/where", "/plants/item", "/plants/item/timeline", "/spaces/item/winter-salads", "/crops/item/how-to/item", "/add/item/where"]) assert.ok(pages.includes(p), p);
  for (const p of ["/join/[code]", "/auth/callback", "/dev/kit", "/start/[step]"]) assert.ok(!pages.includes(p), `not ${p}`);
  assert.deepEqual(pages, [...new Set(pages)].sort(), "each once, sorted");
});

test("offline: next.config's rewrites are the routes table's (one source)", async () => {
  // Imported from a .mts file, the config arrives wrapped in its module's default.
  const config = ((nextConfig as unknown as { default?: typeof nextConfig }).default ?? nextConfig) as typeof nextConfig;
  const rewrites = (await (config.rewrites as () => Promise<{ beforeFiles: unknown }>)()).beforeFiles;
  assert.deepEqual(rewrites, nextRewrites());
});

test("offline: each address finds the page kept for its kind of screen", () => {
  const cases: [string, string | null][] = [
    ["/plants/3f2a9c1e-1111-4222-8333-444455556666", "/plants/item"],
    ["/plants/demo-kale/timeline", "/plants/item/timeline"],
    ["/spaces/demo-garden", "/spaces/item"],
    ["/spaces/guest-1%3Aspace%3Abalcony/sheltered", "/spaces/item/sheltered"],
    ["/spaces/new", "/spaces/new"],
    ["/journal/seeds", "/journal/seeds"],
    ["/journal/abc", "/journal/item"],
    ["/journal/abc/edit", "/journal/item/edit"],
    ["/crops/kale", "/crops/item"],
    ["/crops/kale/how-to/plant-cloves", "/crops/item/how-to/item"],
    ["/add/garlic/where", "/add/item/where"],
    ["/recipes/boerenkool-stamppot", "/recipes/item"],
    ["/today/demo-task-fleece", "/today/item"],
    ["/notice/weather:frost:2026-11-23", "/notice/item"],
    ["/kid/demo-fleur", "/kid/item"],
    ["/settings/", "/settings"],
    ["/join/abc", null],
    ["/nowhere", null],
    ["/plants/demo-kale/nope", null],
  ];
  for (const [address, page] of cases) assert.equal(pageFor(address, pages), page, address);
});

test("offline: every rewrite destination is a page the worker keeps", () => {
  for (const r of nextRewrites()) {
    const views = r.destination.match(/:(\w+)/);
    const dest = views ? r.destination.replace(`:${views[1]}`, r.source.match(new RegExp(`:${views[1]}\\(([^)]*)\\)`))![1].split("|")[0]) : r.destination;
    assert.ok(pages.includes(dest), `${r.source} → ${dest}`);
  }
});
