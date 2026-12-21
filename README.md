<div align="center">

<img src="apps/web/src/app/icon.png" width="100" height="100" alt="Uchibatake icon: an open ensō with the 畑 seal">

# Uchibatake · うちばたけ

### Our family's field.

Grow a little food for the people you love — on a balcony, a windowsill, a rack in the hallway, a backyard or a
greenhouse. A calm, local-first PWA for beginners. Your field lives
on your phone; nothing needs an account to work. We run no AI: the plant photo check uses your own key.

[![Deploy with Vercel](https://vercel.com/button)](https://vercel.com/new/clone?repository-url=https://github.com/hari2309s/uchibatake&root-directory=apps/web)

![Next.js](https://img.shields.io/badge/Next.js-16-black?logo=next.js&logoColor=white)
![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black)
![TypeScript](https://img.shields.io/badge/TypeScript-7-3178C6?logo=typescript&logoColor=white)
![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-4-06B6D4?logo=tailwindcss&logoColor=white)
![View Transitions](https://img.shields.io/badge/View_Transitions-React_19-1F1C19?logo=react&logoColor=white)

![Local-first](https://img.shields.io/badge/Local--first-IndexedDB-B83A26)
![Dexie](https://img.shields.io/badge/Dexie-live_queries-1F1C19)
![Supabase](https://img.shields.io/badge/Supabase-Auth_(Google_%2B_email)-3ECF8E?logo=supabase&logoColor=white)
![Open-Meteo](https://img.shields.io/badge/Open--Meteo-forecast_%2B_climate-FF8800)
![OpenStreetMap](https://img.shields.io/badge/OpenStreetMap-place_names-7EBC6F?logo=openstreetmap&logoColor=white)
![PWA](https://img.shields.io/badge/PWA-installable_%2B_offline-5A0FC8?logo=pwa&logoColor=white)
![Web Push](https://img.shields.io/badge/Web_Push-daily_note-1F1C19)
![BYOK](https://img.shields.io/badge/AI-bring_your_own_key-F55036)

![Curated content](https://img.shields.io/badge/Crops-RHS_·_UNH_·_Johnny's-5A544C)
![Freezing tips](https://img.shields.io/badge/Freezing-NCHFP-5A544C)
![Regions](https://img.shields.io/badge/For-EU_·_UK_·_Japan_·_USA-1F1C19)
![72 microseasons](https://img.shields.io/badge/七十二候-72_microseasons-1F1C19)

![pnpm](https://img.shields.io/badge/pnpm-workspaces-F69220?logo=pnpm&logoColor=white)
![tsx](https://img.shields.io/badge/tsx-unit_tests-3178C6?logo=typescript&logoColor=white)
![Playwright](https://img.shields.io/badge/Playwright-e2e_tests-2EAD33?logo=playwright&logoColor=white)
![Vercel](https://img.shields.io/badge/Vercel-deployment-000000?logo=vercel&logoColor=white)

</div>

---

## What works today

- **Sign in or explore** — Google or an email link (Supabase), or explore without an account: start your own
  field on this phone, or look around a demo family's field (Sam & Rosie in De Pijp, Amsterdam, with a cold
  frame on the balcony, fleece in the garden and Ida's thermometer readings). A guest's field moves into their
  account when they sign in.
- **Onboarding** — where you'll grow, how much sun, where you are (town search or "use my location", named
  from your rough area, with the weather now and your climate from 30 years of history), who you grow for, how
  experienced you are, and a first-season plan of gentle plants that can start now.
- **Home** — the local season ("Late autumn · first frosts") with Japan's microseason beneath, the weather and
  what it means today, frost / heat / rain notices, today's small jobs, your spaces, what's ready soon,
  something to pick every month, and a recipe for what's ready. The top bar has your place (long names
  scroll), the date, the weather, a theme button (phone / light / dark) and your mark.
- **Spaces** — a balcony, windowsill, rack, backyard or greenhouse (ensō compass, three-times sun check, size);
  what grows there and what it's good for now, spring and summer; rack tank and feeding, grow-light hours,
  greenhouse vents and the outside temperature. A pond or a tub of water for fish, too (below).
- **Plants for where you live** — 47 crops, from kale and courgettes to shiso, daikon and komatsuna. In
  mild maritime places (UK, Netherlands, Pacific Northwest) dates are the RHS's. In Japan, 29 crops follow Sakata
  Seed's calendars for the place's seed-packet zone (cold, general or warm, from its mean yearly temperature,
  with Hokkaido's own rows where Sakata gives them). Everywhere else they're worked
  out from your own frost dates and 30-year temperatures (UNH, Purdue and Colorado State frost weeks,
  Illinois Extension for garlic, strawberries and rhubarb, Virginia Tech for edamame, Purdue minimum
  temperatures, Johnny's heat limits): 42 of the 47 crops. Crops popular in your region (Europe and the UK, Japan, or the US) come first. Where
  no source covers your climate, the app says so instead of guessing.
- **Plants** — search, grow guides (facts in everyday words, the month strip for your place, neighbours as
  gardeners' tradition), how-to steps, start / where and when / first three steps, edit, timeline, log a
  harvest (the 収 stamp), end of season, and when a plant doesn't make it.
- **Something looks wrong?** — a photo and what you see. Fixes gentlest first. Without a key, symptom rules
  narrow each crop's curated problems on the phone.
- **Plant photo check, bring your own AI** — the family adds their own key from OpenRouter, OpenAI, Anthropic,
  Google Gemini or Groq, or points it at Ollama on their own computer (Settings › Plant photo check), and picks
  the model from the provider's own list. The key is checked with the provider, then kept on that phone only
  (never synced, exported or sent phone to phone). A photo goes from the phone straight to the provider (or the
  family's computer); the model may only pick from the crop's curated
  problems, and only our curated names and fixes are shown. Uchibatake runs no AI and holds no AI keys, so the
  check is in every plan, Offline too. The question and the answer check live in `packages/core/src/photo-check.ts`.
- **Grow all year** — shelter for a space (cold frame, cloche, fleece, polytunnel…), each with its sourced effect
  (RHS: cloches about 3–4 weeks longer at each end; fleece about 2 weeks earlier and 2° of frost; winter salads
  under cover where winters are UK-mild) or an honest "we don't know yet"; typed min/max readings ("about 4°
  warmer than outside"); your year outside and sheltered; what you could eat each month; winter-salad sowings
  every three weeks; frost notices and daily jobs for the shelter (air it, close it, read the thermometer).
- **For the table** — 30 family recipes (Dutch, British, Japanese, Korean and more), so nearly every crop
  reaches the table: what's ready now, what's ready soon, dishes from where you live first, what children can
  help with, and notes for vegetarian, vegan and gluten-free families.
- **Kitchen list** — one shopping list for the family, typed in plain words or added from a recipe (with undo).
  What's ready at home moves to "From your field this week", to pick instead of buy (or keep buying it this
  week). Give an item to a child as today's picking job, drawn for those too young to read, with a second job to
  carry the colander to whoever asked; their 済 takes it off the list, and undoing that 済 on any screen or
  phone puts it back. "We have lots of these" (from a plant's page, or asked when the harvest log shows a big
  week) takes a crop off the shop list for the week, with a count for crops picked one by one, "with more
  coming" where its sources say picking brings more, recipes, and a sourced freezing tip (NCHFP). Something
  bought again and again may come back as "Something you could grow": where in your spaces it would do well
  (its sun and pot size against that spot's light) and when it can start. Answers like "Not this week" and
  "Not for us" count for every family phone. The list is locked with the family's key before it's shared.
- **Journal** — pages with photos and seals (済 収 種 芽), the seed box, and "Our year in the field" with a share
  card drawn on the phone.
- **Photos** — on journal pages and harvests, in matted frames on the page and the plant; shrunk and kept on
  the phone only (never uploaded, even when sharing), and in "Export my field".
- **Family** — add grown-ups and children (a leaf, bean or sprout mark), names, parts and roles, take someone
  out; small jobs, who helped this week, and a kid view where children stamp their own 済.
- **Weather & seasons** — a seven-day forecast, "This week's sky", and the growing-year ring (local seasons
  outside, the 72 microseasons within), drawn in with a brush.
- **Reminders** — add your own (once or every day), tick them off; with a time, a note comes then while the
  app is open.
- **Notes** — a daily note (or one a week, on the day you choose) and frost warnings, only after you allow them,
  never in quiet hours. Signed in, the note also comes while the app is closed (an empty Web Push wakes the phone, which writes the note from
  its own field).
- **Share between phones** (opt-in, signed in) — your field on your other phones and your family's; invites by
  link ("Send a link" → join), helpers or editors; the newest change wins. Photos and your street address stay
  on the phone.
- **Install and offline** — add it to your home screen; once it has loaded, every screen opens offline (any plant, space or page, even ones not opened before); a quiet "new version" strip.
- **Landing page** (`/welcome`, for marketing) — its own page; every way in leads to the app at `/`. Plans and
  prices for the EU, the UK and Japan; buying stays disabled until payments are integrated.
- **Family phones** (no account, or Offline) — pair once by QR code; catch up on the same Wi-Fi by scanning each
  other's codes (WebRTC, phone to phone, no server), or send a field file locked with the household key. One merge
  rule everywhere: newest wins, deletions travel (`@uchibatake/core/merge`).
- **Import a field** — bring a field from Export my field: a new phone takes it whole, the same field merges.
- **Settings** — units, season lead, notes, privacy, "Export my field" (a ZIP of field.json and photos) and delete.

- **Sensors** (optional, Settings › Sensors) — temperature and humidity, soil moisture, light, and a rack's tank
  (level, pH, EC), from your own Home Assistant (address and key stay on the phone; makers like SwitchBot join
  through it) or a standard Bluetooth sensor nearby (Android/Chrome). Readings show in words on the space's page
  with the last 24 hours, fill in "How cold does it get?", and add notices for damp air, heat, drying soil, a low
  tank and sour water. A sensor that goes quiet falls back to the forecast. Nothing is ever switched by the app.

- **Fish, alongside the plants** (optional) — first just looking: what it involves, whether it's allowed where
  you live (EU invasive-species list, England and Wales' licence rules, Japan's KHV rules), fish that suit
  your place (common carp, rainbow trout, Nile tilapia), and winter. Then a pond or a tub (plants on top if you
  like): getting the water ready, checking it, bringing the fish home, feeding by the water's temperature (a
  child's job where there is one), looking after them, frost and heat jobs for the pond, harvest (RSPCA's humane
  method) and when things end. Every number is sourced (`docs/fish/phase0-sources.md`: FAO 589, RHS, RSPCA…),
  and honest about the amount: a tub gives a few meals a year.

Not yet: a maker's cloud (SwitchBot's API is for personal use only; asking them first), and switching a grow
light on a smart plug.

## Run it

Needs Node 22+ and pnpm 10.

```sh
pnpm install
pnpm dev            # http://localhost:3000
```

Without any keys the app works fully as a guest or the demo. To turn on sign-in, add a `.env.local` at the
**repo root** (see `.env.example`; it's loaded for the web app by `next.config.ts`):

```sh
NEXT_PUBLIC_SUPABASE_URL=https://<project-ref>.supabase.co
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=<publishable or anon key>
```

Supabase (Authentication › URL Configuration): set the **Site URL** to your deployed address and add
`<your address>/auth/callback` (and `http://localhost:3000/auth/callback`) to **Redirect URLs**, or sign-in falls
back to localhost. Turn on the **Google** provider with an OAuth client whose redirect URI is
`https://<project-ref>.supabase.co/auth/v1/callback`.

For sharing between phones, run these once each, in order, in the SQL editor (or `supabase db push`). Once
`20261218000000_uchi_migrations.sql` has run, the database keeps a ledger of what has run and refuses a file a
second time, changing nothing (before it, nothing stops a second run). `pnpm db:status` prints a query for the
SQL editor that lists what this database hasn't run yet; no rows means it's up to date. New migrations start
with `select public.uchi_migration_once('<version>');`. The check is each file's first statement, so the run
must stop at the first error: the SQL editor does; with psql, use `psql -1 -v ON_ERROR_STOP=1 -f <file>`.

- `supabase/migrations/20261126000000_uchi_sharing.sql` — the shared field, invites, account deletion
- `20261128000000_uchi_family.sql` — the owner changes roles and takes someone out
- `20261129000000_uchi_readings.sql` — thermometer readings shared with the field
- `20261130000000_uchi_sensors.sql` — sensors and their hourly readings shared with the field
- `20261207000000_uchi_invite_fixes.sql` — invites can't outlive their sender's place in the field, or be used to
  look in after leaving; the owner can cancel open invites (security review fixes)
- `20261212000000_uchi_fish.sql` — fish and water checks shared with the field
- `20261212200000_uchi_rows_clock.sql` — a phone whose clock runs ahead can't win every edit
- `20261212300000_uchi_rate.sql` then `20261213000000_uchi_rate_drop.sql` — the photo check's old limit per
  address, added and then dropped when the check moved to the family's own key (run both, in order)
- `20261213100000_uchi_compact.sql` — sensor hours past 90 days are cleared once a day (pg_cron), as phones do;
  each night's coldest and warmest stay in the readings
- `20261217000000_uchi_sensor_hub_local.sql` — a sensor's home hub address never stays on the server
- `20261217100000_uchi_field_size.sql` — each shared field has a size limit (250,000 rows, 200 MB; change it in
  `uchi_field_limits`); joining a full field still works
- `20261217200000_uchi_push_claim_keys.sql` — a browser's daily note moves to another account only with that
  browser's own push keys (run after the push migrations below)
- `20261217300000_uchi_compact_index.sql` — the nightly clean-up finds old sensor hours by index; built
  concurrently, so run it on its own (it can't check the ledger; `pnpm db:status` looks for the index instead,
  and running it again does nothing)
- `20261217400000_uchi_rls_once.sql` — reading a field checks membership once per query
- `20261217500000_uchi_push_tz.sql` — the daily note's time zones are checked when saved
- `20261218000000_uchi_migrations.sql` — the ledger of migrations run (it records the ones above as run;
  the weekly note only if its column is there)

Without them, everything works on one phone.

For analytics and feature flags (optional): PostHog, EU cloud. Set `NEXT_PUBLIC_POSTHOG_KEY` (the project's
public key, `phc_…`). Requests go through `/ingest` on our own domain. Nothing is recorded until someone says
yes (asked once; Settings › Help improve Uchibatake), only named events with kinds and counts, no autocapture
or replays, addresses are sent without query strings and with ids blanked, and every event asks PostHog not to
work out a location from the address (`$geoip_disable`). Flags: `useFlag("key")`
(lib/use-analytics.ts) is the last known value (kept on the phone, so it works offline), `undefined` if never
known, so pick a safe default; never use flags for what someone has paid for. posthog-js loads only after a yes
or when a screen reads a flag. In PostHog, also turn on
Project settings › "Discard client IP data". Without the key, nothing is asked and nothing is sent.

For the daily note while the app is closed (optional):

1. Pushes are checked every 15 minutes. `npx web-push generate-vapid-keys`; set `NEXT_PUBLIC_VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`,
   `SUPABASE_SECRET_KEY` and `UCHI_CRON_SECRET` in Vercel (see `.env.example`).
2. Run `supabase/migrations/20261127000000_uchi_push.sql`; turn on the `pg_cron` and `pg_net` extensions first.
   Then `20261205000000_uchi_push_due.sql`, so each run reads only the browsers that are due (without it the
   tick still works, reading every row), and `20261211000000_uchi_push_weekly.sql` (the note once a week).
3. In the SQL editor, once:
   `select vault.create_secret('https://<your site>/api/push/tick', 'uchi_push_tick_url');`
   `select vault.create_secret('<UCHI_CRON_SECRET>', 'uchi_cron_secret');`

Without these, notes still arrive while the app is open.

### The Offline licence (optional)

Paid once, no account. A key is a signed note (licence id, product, how many phones, issue date: nothing about
the buyer), checked on the phone with the public key the app ships with. A phone activates once, online: the
server counts phones per licence (only a hash of a random phone id mixed with the licence id) and signs an
activation the phone checks offline from then on. A phone that's online now and then asks whether its licence
was refunded (the licence id only).

1. Two signing pairs ([ADR-0004](docs/adr/0004-licence-signing-pairs.md)):
   - `pnpm licence:keygen licence`, once, ever: it signs licence keys. Put both lines in `.env.local` and only
     `NEXT_PUBLIC_LICENCE_PUBLIC_KEY` on Vercel. `LICENCE_SECRET_KEY` stays on your machine and in a password
     manager, never on Vercel (the server refuses to sign activations if it finds it there): a new licence pair
     makes every key sold so far unreadable.
   - `pnpm licence:keygen activation`: it signs activations on the server. Both lines in `.env.local` and Vercel
     (`LICENCE_ACTIVATION_SECRET_KEY` server-only). It can be replaced at any time: phones activate again by
     themselves the next time they're online, on the same seat.
2. Run `supabase/migrations/20261206000000_uchi_licences.sql`.
3. Until payments are integrated: `pnpm licence:issue --seats 5` signs a licence, records it, and prints the key
   and its activation link (`--dry-run` to only print).
4. Phones: "Take it off this phone" frees its place when online. For a phone that can't (lost, reset),
   `pnpm licence:seats <key or id>` lists a licence's phones, and `--free <seat>` or `--free-all` frees them
   (needs `SUPABASE_SECRET_KEY` in `.env.local`; run `supabase/migrations/20261212100000_uchi_licence_release.sql`).

Vercel: set the root directory to `apps/web`, add the two `NEXT_PUBLIC_SUPABASE_*` variables, and
`ENABLE_EXPERIMENTAL_COREPACK=1` so the pinned pnpm is used.

## Scripts

| Script | What it does |
|---|---|
| `pnpm dev` | The web app in development |
| `pnpm build` / `pnpm start` | Production build and server |
| `pnpm lint` · `pnpm typecheck` | ESLint · TypeScript, across the workspace |
| `pnpm check` | Lint, typecheck and build in one go |
| `pnpm test` | Unit tests (every package and web) |
| `pnpm test:db` | Every migration on a fresh Postgres, then the server's rules (`supabase/tests/rules.sql`); set `DATABASE_URL` to a Postgres 15+ it may create a database in |
| `pnpm --filter @uchibatake/web welcome:shots` | Retake the welcome page's app screenshots (`public/welcome/`) from the demo field, light and dark; needs `pnpm start --port 3125` running on a fresh build |
| `pnpm --filter @uchibatake/web sw` | Build the service worker alone (`src/sw/sw.ts` → `public/sw.js`; `dev` and `build` do it first) |
| `pnpm licence:keygen licence\|activation` · `pnpm licence:issue` · `pnpm licence:seats` | One of the Offline licence's two signing pairs · issue one licence · list or free a licence's phones |
| `pnpm e2e:install` · `pnpm test:e2e` | Install Playwright's browser · browser tests (phone and desktop, light and dark; build first: they refuse a build older than the code) |

## Where your data goes

- Your field lives **on your device** (IndexedDB), one database per person. Signing in doesn't upload it. Only
  if you turn on sharing (or invite someone) is it copied to Supabase, readable only by your family (row level
  security); photos and the street address are never uploaded. Deleting your account removes the shared copy
  when no one else is in it.
- The kitchen list goes further: each row is locked on the phone with the family's key before it's shared, and
  the server refuses any row that isn't, so we can't read it. The key travels after the `#` of an invite link
  (never sent to a server) or from one family phone's screen to another's camera. A child's picking job names
  only the catalogue crop, a count and where it grows, never what the family typed.
- Your location is rounded to about a kilometre before it's used: to name your neighbourhood (OpenStreetMap),
  fetch the weather and your climate history (Open-Meteo). It isn't stored on any server unless you share your
  field (then the rough area goes with it, for the family's weather).
- We run no AI. A plant photo is read only with an AI you choose: it goes from your phone straight to that provider (or Ollama on your computer)
  when you ask about it, never through our server. The key stays on your phone.
- The daily note while closed: our server keeps the browser's push address and keys, linked to the account, with
  the time, time zone and last day sent; the push carries nothing from your field.
- Thermometer and sensor readings are kept with your field: on the phone, and shared only if you share your field.
  A sensor's hourly readings are kept for 90 days; old deletions shrink to a small note after 30 days.
  A home hub's address and key stay on the phone that reads it.
- The share card is drawn on your phone; nothing is uploaded. Export gives you everything as a ZIP.

## Layout

```
apps/web/              Next.js app (App Router)
  src/app/             routes: (app)/ screens, sign-in, start/ onboarding, auth/callback, api/ (licence, push
                       tick), dev/kit and dev/data
  src/components/ui/   Washi & Sumi primitives (ensō, seals, notices, sheet, step view…)
  src/components/      screens, onboarding, auth; grow/ (microclimates), sensors/, fish/, kitchen/ (the
                       kitchen list), family/ (phone to phone), landing/ (copy.ts: prices, FAQ)
  src/sw/              the service worker (TypeScript; built into public/sw.js) and what it shares with the app
  src/security-headers.ts  the content security policy and other headers (next.config.ts)
  src/routes.ts        the address table: which page serves /plants/<id>, for next.config and the worker
  src/lib/             the app's side: data layer (Dexie repo, hooks, provider, sync), fetching (weather,
                       climate, places), sensors' connections, licence, analytics
packages/content/      curated, sourced content: crops (RHS, UNH, Johnny's, Sakata) and their timing engine,
                       shelter (RHS), fish (FAO, RHS, RSPCA), recipes, freezing tips (NCHFP), the 72
                       microseasons, local seasons
packages/core/        the rules as plain functions (no React, database, network or browser): planting
                       windows, growth, microclimates, weather rules, sensors in words, fish care, the kitchen
                       list, today's jobs, dates
packages/licence/      the Offline licence: signed keys and phone activations (Ed25519), checked with no server
packages/plans/        what each plan (trial, Field, Field+, Offline) includes, and what it may reach online
supabase/migrations/   sharing between phones (tables, row level security, invites, family roles, account
                       deletion, readings, sensors, fish), the closed-app note and the Offline licence
supabase/tests/        the rules tested as each kind of person, on plain Postgres (shim.sql stands in for Supabase)
```

Growing advice comes only from curated data with sources (each crop cites its pages); when we don't know, the
app says less. Companion pairs are marked as gardeners' tradition.

## Design

The Washi & Sumi designs live in `design_export/washi-sumi/`, and the microclimate and sensor designs
(MC01–MC14, SN01–SN08) in `design_export/microclimate-2026-11-28/` (both kept locally, never committed). `CLAUDE.md` has
the design system, the season rules and the project rules; `/dev/kit` shows every primitive in light and dark.
