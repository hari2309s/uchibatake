import path from "node:path";
import { loadEnvConfig } from "@next/env";
import type { NextConfig } from "next";
import { nextRewrites } from "./src/routes";
import { securityHeaders } from "./src/security-headers";

// The monorepo keeps one .env.local at the repo root; Next only looks in the app folder.
// forceReload: Next has already loaded (and cached) the app folder's env by now.
loadEnvConfig(path.resolve(process.cwd(), "../.."), process.env.NODE_ENV !== "production", undefined, true);

const nextConfig: NextConfig = {
  // The field lives on the phone (IndexedDB): screens fill in in the browser once the session is known, so the
  // server has nothing to render for them and the dev "instant navigation" check reports every page. Only check
  // pages that opt in. Screens show the ink-drop while they load, and an ink line while a page opens.
  experimental: { instantInsights: { validationLevel: "manual-warning" } },
  // Each build gets its own service worker (and caches): see src/sw/sw.ts.
  env: { NEXT_PUBLIC_BUILD: process.env.VERCEL_GIT_COMMIT_SHA?.slice(0, 12) || String(Date.now()) },
  /* config options here */
  cacheComponents: true,
  // The workspace packages ship TypeScript source.
  transpilePackages: ["@uchibatake/content", "@uchibatake/core", "@uchibatake/licence", "@uchibatake/plans"],
  partialPrefetching: true,
  async rewrites() {
    return {
      // Screens for one plant, space, page, crop or recipe: one static page each, for every id
      // ("/plants/<id>" is served "/plants/item"). The table is src/routes.ts, shared with the service worker.
      beforeFiles: nextRewrites(),
      afterFiles: [
        // PostHog (EU), through our own address so its requests aren't mistaken for ad trackers (lib/analytics.ts).
        { source: "/ingest/static/:path*", destination: "https://eu-assets.i.posthog.com/static/:path*" },
        { source: "/ingest/:path*", destination: "https://eu.i.posthog.com/:path*" },
      ],
      fallback: [],
    };
  },
  // What a page may load and who may frame it: src/security-headers.ts.
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders({ dev: process.env.NODE_ENV === "development", preview: process.env.VERCEL_ENV === "preview" }) }];
  },
  // PostHog's API paths end in a slash; don't redirect them.
  skipTrailingSlashRedirect: true,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
