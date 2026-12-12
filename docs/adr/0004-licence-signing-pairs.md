# ADR-0004: Two signing pairs for the Offline licence

**Status:** Accepted · **Date:** 2026-12-12

## Context

The Offline licence (`packages/licence`) has two kinds of signed note:

- the **licence key** a buyer gets (which licence, how many phones);
- a phone's **activation**, signed by `/api/licence/activate` once a seat is free.

Both were signed with one Ed25519 pair, so its secret had to be on Vercel to sign activations.
Anyone who got that secret from the server could mint licence keys and activations for any
phone, without the database knowing. The public key is built into every installed copy of the
app, so the only fix would have been a new pair, which makes every key sold so far unreadable.

## Decision

Two pairs, with different jobs:

| Pair | Signs | Secret lives | Public key | Replaceable |
|---|---|---|---|---|
| **Licence** | licence keys (`pnpm licence:issue`) | the seller's machine and a password manager, **never a server** | `NEXT_PUBLIC_LICENCE_PUBLIC_KEY` | No: every key sold depends on it |
| **Activation** | activations (`/api/licence/activate`) | Vercel, server-only (`LICENCE_ACTIVATION_SECRET_KEY`) | `NEXT_PUBLIC_LICENCE_ACTIVATION_PUBLIC_KEY` | Yes, any time |

- **The app** checks licence keys with the licence public key and activations with the
  activation public key. It treats licences as not set up unless both keys are there and differ.
  Offline mode (no services of ours) follows the phone's stored activation alone, so a build
  with a key missing never turns services back on for a phone that paid for none.
- **The server** (`lib/server/licence.ts`) refuses to sign, and the routes say "not set up", when:
  - the activation secret doesn't go with the activation public key the app ships;
  - the two pairs are the same;
  - `LICENCE_SECRET_KEY` is present on a deployment (`VERCEL` set).
- **Renewing:** a phone whose own activation (this licence, this phone's seat) stops checking
  out asks for a new one by itself: online, at most once a day. It does this when the app opens
  and when the phone comes back online (`renewActivation`). The server finds the seat already
  counted and takes no new one. An activation copied from another phone never takes a seat by
  itself; pasting the key does, as before.

## Options considered

| | One pair (before) | **Two pairs** | Activations checked online |
|---|---|---|---|
| A server leak gives away | Licence keys and activations | Activations only (seat limits, for someone who has a real key) | Nothing offline-checkable |
| Recovery after a leak | A new pair: every sold key breaks | A new activation pair: phones renew the next time they're online | — |
| Works with no connection | Yes | Yes | No: breaks the Offline promise |

## Consequences

- **Easier:** the secret that matters most never touches a server; a leaked activation secret is
  undone by a new activation pair and a deploy.
- **Harder:** one more pair to make and keep. A phone that stays offline through a change of
  activation pair shows "doesn't check out" until it's next online (or the key is pasted again).
  Its services stay off meanwhile.
- **Moving from one pair:** keep the licence pair as it is, so sold keys still read. Add an
  activation pair on Vercel and remove `LICENCE_SECRET_KEY` from Vercel. Phones activated under
  the old setup renew by themselves.
