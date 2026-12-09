// Before the browser tests: is the production build newer than the code? The tests run against
// `next start`, which serves whatever was last built; testing an old build passes or fails for
// the wrong reasons. Exits 1 (saying what changed) when the build is missing or out of date.
// CI always builds just before, so this only ever stops a local run.
import { existsSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const web = fileURLToPath(new URL("..", import.meta.url));
const root = join(web, "../..");
const built = join(web, ".next/BUILD_ID");

if (!existsSync(built)) {
  console.error("No production build yet. Run `pnpm build` first, then the browser tests.");
  process.exit(1);
}
const at = statSync(built).mtimeMs;

// What goes into the build: the app's code, public files, config, and the packages it uses.
const sources = [
  join(web, "src"),
  join(web, "public"),
  join(web, "next.config.ts"),
  ...readdirSync(join(root, "packages")).map((p) => join(root, "packages", p, "src")),
];
const skip = new Set(["node_modules", ".next", "sw.js"]);

function newest(path) {
  if (!existsSync(path)) return null;
  const s = statSync(path);
  if (!s.isDirectory()) return s.mtimeMs > at ? path : null;
  for (const name of readdirSync(path)) {
    if (skip.has(name)) continue;
    const found = newest(join(path, name));
    if (found) return found;
  }
  return null;
}

for (const src of sources) {
  const changed = newest(src);
  if (changed) {
    console.error(`The build is older than ${relative(root, changed)}. Run \`pnpm build\` first, then the browser tests.`);
    process.exit(1);
  }
}
