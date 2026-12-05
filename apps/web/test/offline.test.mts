import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";
import { assert, test } from "./t.mts";
import nextConfig from "../next.config.ts";

const web = fileURLToPath(new URL("..", import.meta.url));

/** The worker's own page list and address mapping, run as the worker would. */
function worker(): { APP_PAGES: string[]; pageFor: (p: string) => string | null } {
  const src = readFileSync(join(web, "public/sw.js"), "utf8");
  const self = { location: { href: "https://u.app/sw.js?build=test" }, addEventListener() {} };
  return vm.runInNewContext(`${src}\n;({ APP_PAGES, pageFor })`, { self, URL, caches: {}, fetch() {} });
}

/** Every page in the app folder, as an address (route groups dropped; the onboarding steps listed). */
function appPages(): string[] {
  const out: string[] = [];
  const walk = (dir: string, route: string[]) => {
    for (const name of readdirSync(dir)) {
      const p = join(dir, name);
      if (!statSync(p).isDirectory()) {
        if (name === "page.tsx") out.push("/" + route.join("/"));
        continue;
      }
      if (name.startsWith("_") || name === "api" || name === "dev" || name === "fonts") continue;
      walk(p, /^\(.*\)$/.test(name) ? route : [...route, name]);
    }
  };
  walk(join(web, "src/app"), []);
  const steps = ["where", "sun", "location", "family", "experience", "plan"];
  // Not kept: an invite (/join/<code>) and the sign-in return (/auth/callback) need the network anyway.
  return out.flatMap((r) => (r === "/start/[step]" ? steps.map((s) => `/start/${s}`) : r === "/join/[code]" || r === "/auth/callback" ? [] : [r])).sort();
}

test("offline: the worker keeps every page of the app (and only those)", () => {
  assert.deepEqual([...worker().APP_PAGES].sort(), appPages());
});

test("offline: the worker serves the same page for an address as the server's rewrites", async () => {
  const { pageFor } = worker();
  // Imported from a .mts file, the config arrives wrapped in its module's default.
  const config = ((nextConfig as unknown as { default?: typeof nextConfig }).default ?? nextConfig) as typeof nextConfig;
  const rewrites = (await (config.rewrites as () => Promise<{ beforeFiles: { source: string; destination: string }[] }>)()).beforeFiles;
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
    ["/kid/demo-noor", "/kid/item"],
    ["/settings/", "/settings"],
    ["/join/abc", null],
    ["/nowhere", null],
  ];
  for (const [address, page] of cases) {
    assert.equal(pageFor(address), page, address);
    // The server rewrites the same addresses to the same pages (or serves the page itself).
    const rule = rewrites.find((r) => toRegex(r.source).test(address.replace(/\/$/, "")));
    if (page && page !== address.replace(/\/$/, "")) assert.ok(rule, `no rewrite for ${address}`);
    if (rule && page) assert.equal(fill(rule, address), page, `rewrite for ${address}`);
  }
});

/** A small reading of next.config's path patterns (":name", ":name(a|b)", ":name((?!x$)[^/]+)"). */
function toRegex(source: string): RegExp {
  const body = source.replace(/:(\w+)(\((?:[^()]|\([^()]*\))*\))?/g, (_m, _n, group) => (group ? group : "([^/]+)"));
  return new RegExp(`^${body}$`);
}
function fill(rule: { source: string; destination: string }, address: string): string {
  const names = [...rule.source.matchAll(/:(\w+)/g)].map((m) => m[1]);
  const values = address.replace(/\/$/, "").match(toRegex(rule.source))!.slice(1);
  return rule.destination.replace(/:(\w+)/g, (_m, n) => values[names.indexOf(n)] ?? "");
}
