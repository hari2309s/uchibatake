# ADR-0001: The rules live in `packages/core`

**Status:** Accepted · **Date:** 2026-12-06

## Context

Uchibatake's rules (what can start where and when, how a plant is doing, what the forecast means
for the field, microclimates, sensors in words, today's jobs) were pure TypeScript, but lived in
`apps/web/src/lib` beside React hooks, Dexie and fetching. Nothing stopped a rule from importing
the database or the browser, and bundle leaks we fixed by hand came from exactly that.

Three things coming next need the same rules outside the screens:

- the service worker's closed-app note, which today repeats them in plain JS;
- phone-to-phone sharing (the merge runs beside a peer connection, not a screen);
- the Offline licence and plans, checked in the app, the worker and the server.

## Decision

A workspace package, `@uchibatake/core`, holds the rules as plain functions:

- **What's in it:** `types`, `dates`, `words`, `memo`, `space-words`, `companions`, `fit`, `plan`,
  `growth`, `microclimate`, `place-of`, `place`, `push-time`, `queries`, `forecast` (the shape
  and its words), `climate` (the summary and words), `weather` (the rules), `sensor-words`, `hub`
  (Home Assistant states in the app's terms).
- **What stays in the app:** anything that fetches (forecast, climate, places, the hub's REST API),
  stores (Dexie, the repo, sync, `apply-forecast`), or renders (hooks, components).
- **Imported by subpath:** `@uchibatake/core/plan`, so names never clash and pages include only
  what they use (page sizes were unchanged by the move).
- **Enforced:**
  - `src/` compiles with the ES2023 library only: no DOM, no Node types. `window`, `document`,
    `localStorage`, `fetch` and IndexedDB don't exist there.
  - `runtime.d.ts` names the only two web standards allowed: `URL`, and `Blob` as a type.
  - The package depends only on `@uchibatake/content`, so pnpm refuses an import of React,
    Dexie or Next.
- **Tested on its own:** `packages/core/test`. Tests that need the database stay in the app.

## Options considered

| | Status quo + lint rules | **`packages/core`** | Several packages |
|---|---|---|---|
| Complexity | Low | Medium (move ~20 files, rewrite imports) | High |
| Boundary | Advisory (lint) | Enforced by the compiler and the package graph | Same, finer |
| Reuse by the worker and peer sync | No | Yes | Yes |

## Consequences

- **Easier:**
  - the worker (ADR-0002, to come) and phone-to-phone sharing can import the same rules;
  - rules are tested without the app;
  - a native app later wouldn't start from zero.
- **Harder:** two places to look for logic while it's new. The rule is: if it touches the
  browser, the database or the network, it's in the app; otherwise it's in core.
- **Revisit:** split core further only if it passes about 5k lines.
