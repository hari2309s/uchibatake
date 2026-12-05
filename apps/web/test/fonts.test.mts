import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { assert, test } from "./t.mts";

const root = fileURLToPath(new URL("../../..", import.meta.url));

function* files(dir: string): Generator<string> {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) yield* files(p);
    else if (/\.(ts|tsx|mts)$/.test(name)) yield p;
  }
}

test("fonts: every Japanese character in the copy is in the subset (else it shows in a system font)", () => {
  const subset = new Set(readFileSync(join(root, "apps/web/src/app/fonts/jp-chars.txt"), "utf8"));
  const missing = new Map<string, string>();
  for (const dir of ["apps/web/src", "packages/content/src"])
    for (const f of files(join(root, dir)))
      for (const ch of readFileSync(f, "utf8")) {
        const c = ch.codePointAt(0)!;
        // Kana are all in the subset already; check kanji (and anything else CJK).
        if (c >= 0x3400 && !(c >= 0xff01 && c <= 0xff5e) && !subset.has(ch)) missing.set(ch, f.slice(root.length));
      }
  assert.deepEqual([...missing].map(([c, f]) => `${c} (${f})`), [], "regenerate the Japanese font files: see apps/web/src/app/fonts/README.md");
});
