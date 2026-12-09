import { execFileSync } from "node:child_process";
import { dirname, join } from "node:path";
import type { FullConfig } from "@playwright/test";

/** Stops before any test when the production build is older than the code (scripts/fresh-build.mjs). */
export default function freshBuild(config: FullConfig) {
  try {
    execFileSync(process.execPath, [join(dirname(config.configFile!), "scripts/fresh-build.mjs")], { stdio: "inherit" });
  } catch {
    process.exit(1); // the script has said why
  }
}
