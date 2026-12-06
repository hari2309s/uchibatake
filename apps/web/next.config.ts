import path from "node:path";
import { loadEnvConfig } from "@next/env";
import type { NextConfig } from "next";

// The monorepo keeps one .env.local at the repo root; Next only looks in the app folder.
// forceReload: Next has already loaded (and cached) the app folder's env by now.
loadEnvConfig(path.resolve(process.cwd(), "../.."), process.env.NODE_ENV !== "production", undefined, true);

const nextConfig: NextConfig = {
  // The field lives on the phone (IndexedDB): screens fill in in the browser once the session is known, so the
  // server has nothing to render for them and the dev "instant navigation" check reports every page. Only check
  // pages that opt in. Screens show the ink-drop while they load, and an ink line while a page opens.
  experimental: { instantInsights: { validationLevel: "manual-warning" } },
  // Each build gets its own service worker (and caches): see public/sw.js.
  env: { NEXT_PUBLIC_BUILD: process.env.VERCEL_GIT_COMMIT_SHA?.slice(0, 12) || String(Date.now()) },
  /* config options here */
  cacheComponents: true,
  // The workspace packages ship TypeScript source.
  transpilePackages: ["@uchibatake/content", "@uchibatake/core", "@uchibatake/licence", "@uchibatake/plans"],
  partialPrefetching: true,
  async rewrites() {
    return {
      // Screens for one plant, space, page, crop or recipe are one static page each, for every id
      // ("/plants/<id>" is served "/plants/item"; the screen reads the id from the address). Nothing to
      // ask the server per id, so they open at once and offline (public/sw.js keeps each page once).
      // Kept in step with ITEM_ROUTES in public/sw.js (a unit test checks both against the app folder).
      beforeFiles: [
        { source: "/add/:crop/:step(start|steps|where)", destination: "/add/item/:step" },
        { source: "/crops/:id/how-to/:slug", destination: "/crops/item/how-to/item" },
        { source: "/crops/:id", destination: "/crops/item" },
        { source: "/journal/:id((?!new$|seeds$|year$)[^/]+)/edit", destination: "/journal/item/edit" },
        { source: "/journal/:id((?!new$|seeds$|year$)[^/]+)", destination: "/journal/item" },
        { source: "/kid/:id", destination: "/kid/item" },
        { source: "/notice/:id", destination: "/notice/item" },
        { source: "/plants/:id/:view(check|edit|end|lost|timeline)", destination: "/plants/item/:view" },
        { source: "/plants/:id", destination: "/plants/item" },
        { source: "/recipes/:id", destination: "/recipes/item" },
        { source: "/spaces/:id((?!new$)[^/]+)/:view(feed|grow|sheltered|winter-salads)", destination: "/spaces/item/:view" },
        { source: "/spaces/:id((?!new$)[^/]+)", destination: "/spaces/item" },
        { source: "/today/:id", destination: "/today/item" },
      ],
      afterFiles: [
        // PostHog (EU), through our own address so its requests aren't mistaken for ad trackers (lib/analytics.ts).
        { source: "/ingest/static/:path*", destination: "https://eu-assets.i.posthog.com/static/:path*" },
        { source: "/ingest/:path*", destination: "https://eu.i.posthog.com/:path*" },
      ],
      fallback: [],
    };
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
