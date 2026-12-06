# ADR-0002: The service worker is TypeScript, built from shared sources

**Status:** Accepted · **Date:** 2026-12-06

## Context

`public/sw.js` was a hand-written, untyped file that repeated the app's logic:

- the address table (which page serves `/plants/<id>`), kept in step with `next.config.ts` only by
  a test;
- the list of every page, kept by hand;
- the closed-app note: today's open jobs and the note's words, copied from the in-app notifier;
- the names both sides agree on (the state cache, the field's meta keys).

A change in the app could quietly disagree with the note while the app is closed. Licences and
phone-to-phone sharing will add more logic the worker needs.

## Decision

- **The worker is TypeScript:** `apps/web/src/sw/sw.ts`, typechecked against the worker's own
  APIs (`tsconfig.sw.json`: `ES2023` + `WebWorker`, so `document` and `window` don't exist
  there).
- **Built, not kept:** `scripts/build-sw.mjs` bundles it with esbuild into `public/sw.js` before
  `next dev` and `next build`. `public/sw.js` is a build output, ignored by git.
- **One source for each thing:**

  | What | Source | Used by |
  |---|---|---|
  | Address table | `src/routes.ts` | `next.config.ts` (rewrites), the worker (offline pages), tests |
  | Page list | the app folder, read at build time (`scripts/app-pages.mjs`) | the worker, tests |
  | Note words and rules | `@uchibatake/core/notes` | the in-app notifier, the worker |
  | Shared names | `src/sw/shared.ts` | `push.ts`, `notify.ts`, the repo, the worker |

## Options considered

| | Keep `sw.js` + more tests | **TypeScript + esbuild, shared sources** | Workbox / Serwist |
|---|---|---|---|
| Drift | Caught late, by tests | Impossible for the shared parts | Same as ours for the shared parts |
| Fit | — | Our caching rules as they are | Their caching model; our offline-page mapping fights it |
| Cost | None | A build step (esbuild, ~14 KB output) | A dependency and a migration |

## Consequences

- **Easier:**
  - the note says exactly what the open app says;
  - a new kind of screen is added in one place;
  - the worker can use core for licences and peer sync later.
- **Harder:**
  - `public/sw.js` only exists after a build (`pnpm --filter @uchibatake/web sw` makes it alone);
  - deploys rely on the package's `build` script running the worker build.
- **Checked:**
  - the generated rewrites were identical to the hand-written ones;
  - the generated page list was identical to the hand-kept one (53 pages);
  - the offline browser tests pass on the built worker.
