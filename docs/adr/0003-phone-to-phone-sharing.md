# ADR-0003: Phone-to-phone family sharing (Offline)

**Status:** Accepted · **Date:** 2026-12-07 · **Deciders:** product owner

## Context

Offline (paid once, no account) promises family sharing **phone to phone, at home**: pair once by
scanning a code, then phones catch up when they're together, with a "field file" by AirDrop or
Nearby Share as a fallback. The landing page and the app say "coming".

Constraints:

- **No server of ours in the data path.** Offline means no account and no Supabase. Only the weather
  and the weekly refund check go online (`@uchibatake/plans` `networkFor("offline")`).
- **It's a PWA.**
  - Phones can't open listening sockets or discover each other on the network.
  - Bluetooth to another phone isn't available on the web.
  - An iPhone runs nothing in the background, so both phones must have the app open.
- **The data is small:**
  - a family field is hundreds to a few thousand rows (well under 1 MB as JSON);
  - sensor hours add about 9k rows per sensor per year;
  - photos are the large part, about 300 KB each.
- **What we already have:**
  - rows carry `updated_at` and `deleted_at` (tombstones);
  - server sync's rule is "newest wins per row";
  - "Export my field" writes a ZIP of `field.json` plus photos;
  - "Import my field" doesn't exist yet.

## Decision

Decided on 2026-12-07:

- **Signalling:** QR both ways (no server).
- **Photos:** optional, with smart defaults.
- **Order:** merge, then Import, then the field file, then live sync.

Build it in three stages on one merge engine. Each stage is useful on its own.

### 1. One merge engine, in `@uchibatake/core/merge`

- `merge(local, incoming)` decides per row which version wins:
  - the higher `updated_at` wins;
  - on a tie, a fixed comparison of the row's content decides, so both phones always pick the same
    one (server sync breaks ties by "is it dirty here", which only works with a server in the middle);
  - deletions are rows too (tombstones), so a delete spreads like an edit.
- Only the shared tables take part (`SHARED_TABLES`), never photos' bytes (see 3c) or this phone's
  street address.
- The same engine then serves three things:
  - **Import my field:** move to a new phone, restore from an export;
  - **the field file;**
  - **live sync.**

  Server sync can move onto it later.

### 2. Pairing: the household's shared secret, by QR

- **Shape:** the first phone (the one with the field) shows a QR code: `household id`, a random
  32-byte **household key**, and this phone's name. The second phone scans it and keeps both.
- **What the key does:**
  - encrypts field files (AES-GCM, WebCrypto), so a file AirDropped to the wrong person is
    unreadable;
  - proves the other phone in a live sync is family (an HMAC challenge before any rows move).
- **The licence doesn't travel with pairing:** each phone activates its own seat. This matches
  "up to N phones", and that needs a connection once.
- **Re-pairing:** "Make a new pairing code" rotates the key, for example after a phone is lost.
  Phones with the old key can no longer read new files or sync until they scan again.

### 3a. Field file (first, works everywhere)

- **Sending:** "Send to a family phone" writes the changed rows as an encrypted file and opens the
  share sheet (Web Share API with files), for AirDrop, Nearby Share, Messages or email.
- **Receiving:** opening the file on the other phone, or choosing it in the app, merges it and
  says what came in ("12 changes from Rosie's phone").
- **What counts as changed:** everything newer than the last file that phone sent to this
  household, with a small safety margin. A full file is always allowed; merging is idempotent.

### 3b. Live sync at home (second)

- **Transport:** WebRTC data channel, phone to phone on the home Wi-Fi. Candidates are local only
  (mDNS), with no STUN or TURN server.
- **Signalling with no server:** each live sync needs the two phones to swap a short connection
  note, and without a server that has to be QR:
  1. Phone A shows "Sync with a family phone" as a QR code (its offer, compressed, about 400–800
     bytes).
  2. Phone B scans it and shows its own QR code (the answer).
  3. Phone A scans that.
  4. The channel opens. Each side proves the household key (HMAC), then both send what the
     other hasn't got (newest-wins, as 1), and both say "Caught up".
- **Cost:** two scans per sync, a few seconds.
- **When it fails:** if the router keeps devices apart (client isolation), or one phone is off the
  Wi-Fi, the app offers the field file instead, in the same screen.

### 3c. Photos

- Rows travel always; photo bytes only if the family says so. A switch, "Include photos", is on
  for live sync and off for files by default, because files get big.
- Only photos the other phone doesn't have are sent, by photo id.

## Options considered

| | **QR signalling (chosen)** | Our tiny relay for signalling | Field file only |
|---|---|---|---|
| Server of ours | None | Sees encrypted connection notes, not the field | None |
| Each sync | Two scans | One tap (after pairing) | Share and open a file |
| Offline promise | Kept literally | Bent: "online for a moment to find each other" | Kept |
| Works with router isolation | No (falls back to the file) | No (falls back to the file) | Yes |
| Effort | Medium | Medium + a server route and abuse limits | Low |

Libraries:
- **QR making:** `qrcode-generator`, small with no dependencies.
- **QR reading:** iOS Safari has no `BarcodeDetector`, so a small decoder is needed: `jsQR`
  (~45 KB). It loads only on the scan screen.
- **Everything else** uses the browser's own APIs: WebCrypto for AES-GCM and HMAC,
  `CompressionStream` for deflate.

## Consequences

- **Easier:**
  - "Import my field" (also needed for moving phones and recovering after iOS clears storage)
    comes almost for free;
  - one merge rule everywhere;
  - the Offline promise is kept literally.
- **Harder:**
  - live sync needs both apps open in the same room and two scans;
  - iPhone users may need to allow the camera once;
  - some home routers block it, but the file always works.
- **Not solved (stated plainly in the app):**
  - no syncing in the background;
  - no syncing away from home (that's Field+);
  - a phone that was lost still has the field until it's re-paired: re-pairing stops future
    sharing, it doesn't wipe the lost phone.

## Plan

| Step | What | Rough size |
|---|---|---|
| 1 | `core/merge` + unit tests (ties, deletions, idempotence, shared tables only) | S |
| 2 | **Import my field** (from an export ZIP), on the merge engine | S |
| 3 | Pairing: household key, QR show and scan, re-pair; stored with the field | M |
| 4 | **Field file:** encrypted, changed rows (+ optional photos), share sheet, open to merge | M |
| 5 | **Live sync:** WebRTC with QR signalling, HMAC check, catch-up both ways, fallback to the file | L |
| 6 | Wording and truth: landing and plans drop "coming", privacy page rows, FAQ | S |

Tests:
- the merge in core;
- file round-trips (encrypt, merge, idempotent);
- two browser contexts pairing and syncing in Playwright, with the QR step stubbed by passing the
  note directly.
