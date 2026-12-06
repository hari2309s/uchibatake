// Every page of the app, as served: read from the app folder (route groups dropped, the
// onboarding steps listed). The service worker keeps these at install (scripts/build-sw.mjs);
// test/offline.test.mts checks the list. Not kept: an invite (/join/<code>) and the sign-in
// return (/auth/callback), which need the network anyway; the dev pages and API routes.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

export function appPages(appDir) {
  const out = [];
  const walk = (dir, route) => {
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
  walk(appDir, []);
  // The onboarding steps are prerendered from their list (src/components/onboarding/draft.ts).
  const draft = readFileSync(join(appDir, "../components/onboarding/draft.ts"), "utf8");
  const steps = JSON.parse(draft.match(/export const STEPS = (\[[^\]]*\])/)[1].replace(/'/g, '"'));
  return out
    .flatMap((r) => (r === "/start/[step]" ? steps.map((s) => `/start/${s}`) : r === "/join/[code]" || r === "/auth/callback" ? [] : [r]))
    .map((r) => (r === "/" ? r : r.replace(/\/$/, "")))
    .sort();
}
