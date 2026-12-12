/**
 * Tiny test runner: `pnpm test` runs every test/*.test.mts with tsx.
 * Each file registers cases with `test()`; failures exit non-zero.
 */
import { readdirSync } from "node:fs";
import { createRequire } from "node:module";
import { fileURLToPath, pathToFileURL } from "node:url";
import { dirname, join } from "node:path";
import { results } from "./t.mts";

// lib/server/* starts with `import "server-only"`, which throws outside Next's server build.
// Here (plain Node, like a server) it is an empty module.
const require = createRequire(import.meta.url);
const serverOnly = require.resolve("server-only");
require.cache[serverOnly] = { id: serverOnly, filename: serverOnly, loaded: true, exports: {} } as NodeJS.Module;

const dir = dirname(fileURLToPath(import.meta.url));
for (const f of readdirSync(dir).filter((f) => f.endsWith(".test.mts")).sort()) {
  await import(pathToFileURL(join(dir, f)).href);
}
const { passed, failed } = await results();
console.log(`\n${passed} passed, ${failed} failed`);
if (failed) process.exit(1);
