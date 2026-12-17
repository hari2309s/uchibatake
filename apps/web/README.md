# @uchibatake/web

The Uchibatake app: Next.js 16 (App Router), React 19, Tailwind 4, Dexie. Everything about running, setting
up and deploying it is in the [repo's README](../../README.md); the project rules and the design system are
in [CLAUDE.md](../../CLAUDE.md).

This Next.js has breaking changes from older versions: read `node_modules/next/dist/docs/` before using
routing or data APIs (see [AGENTS.md](AGENTS.md)).

From the repo root:

```sh
pnpm install
pnpm dev                                  # http://localhost:3000
pnpm --filter @uchibatake/web test        # this app's unit tests
pnpm --filter @uchibatake/web test:e2e    # browser tests (build first)
```

Where things are:

- `src/app/`: routes (`(app)/` screens, `welcome/` the landing page, `api/` licence and push tick)
- `src/components/`: screens and the Washi & Sumi primitives (`ui/`)
- `src/lib/`: data layer (Dexie, sync), weather and climate, sensors, licence, analytics
- `src/sw/`: the service worker, built into `public/sw.js`
- `test/` (unit) and `e2e/` (Playwright)
