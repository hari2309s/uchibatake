// Builds the service worker (ADR-0002): src/sw/sw.ts → public/sw.js, with the app's page list
// built in. Runs before `next dev` and `next build` (package.json). public/sw.js is a build
// output: never edit it, and it isn't in git.
import { build } from "esbuild";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { appPages } from "./app-pages.mjs";

const web = join(dirname(fileURLToPath(import.meta.url)), "..");
const pages = appPages(join(web, "src/app"));

await build({
  entryPoints: [join(web, "src/sw/sw.ts")],
  outfile: join(web, "public/sw.js"),
  bundle: true,
  format: "iife",
  target: "es2022",
  platform: "browser",
  minify: false,
  legalComments: "none",
  define: { __APP_PAGES__: JSON.stringify(pages) },
  banner: { js: "// Built from src/sw/sw.ts by scripts/build-sw.mjs. Don't edit: changes here are overwritten." },
  logLevel: "warning",
});
console.log(`service worker built: ${pages.length} pages kept`);
