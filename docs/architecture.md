# Architecture

For anyone reading the code or sending a patch.

---

## Stack

| Layer | Choice |
|---|---|
| Framework | Next.js 16, App Router, `output: "standalone"` |
| UI | React 19, Tailwind CSS v4, Framer Motion |
| Database | PostgreSQL via TypeORM (`EntitySchema`, not decorators) |
| Auth | Auth.js (next-auth v5 beta), JWT sessions, one credentials provider; bearer tokens for the phone app |
| Phone app | `mobile/`: Expo SDK 58 (React Native), Expo Router — a client of the same API |
| Storage | `@aws-sdk/client-s3`, lazily imported |
| Images | `sharp` for fingerprinting |

> **Next.js 16 has breaking changes** from earlier versions. Read
> `node_modules/next/dist/docs/` before writing code against it rather than
> relying on memory. Notably: route `params` is a `Promise`, and the middleware
> file is `proxy.ts`.

---

## Layout

```
app/
  (app)/            authenticated pages — shares a sidebar layout
    page.tsx        grid: search, type/tag/collection filters, colour strip
    bookmark/[id]/  detail, edit, visually-similar
    review/         the pruning ritual
    wall/           ambient display
    collections/ tags/ stats/ discover/ settings/
    settings/capture/ the « + Muninn » bookmarklet and where the extension lives
  (auth)/login/     unauthenticated
  capture/          the bookmarklet's popup window (no sidebar)
  api/              route handlers
  uploads/[...path] serves local-disk images (fallback mode only)
components/         client components
lib/
  db.ts             TypeORM DataSource, cached on globalThis
  entities/         EntitySchema definitions
  fetch-meta.ts     URL → metadata + persisted image
  storage.ts        S3 / local-disk image persistence
  image-analysis.ts dominant colour + dHash + displayed size
  image-dimensions.ts background fill of image sizes (started by instrumentation.ts)
  thumbs.ts         grid thumbnails (app/api/thumb)
  nsfw.ts           server-side NSFW exclusion
  settings.ts       key/value settings store
  nsfw-context.tsx  client-side NSFW state
  mobile-token.ts   bearer tokens for the phone app, shared credential check
  capture.ts        /api/capture: who may call it (CORS for extensions), payload checks
  capture-image.ts  image bytes sent by a browser: decoded, cleaned, stored
  capture-incoming.ts what the /capture window accepts from the bookmarklet
  bookmarklet.ts    the bookmarklet's source
  plan.ts           plans: who may add plumes (the one place), beta, billing start
  stripe.ts         Stripe client, prices by lookup key, reading a customer's subscription
  billing.ts        what /api/billing answers, shared by the billing routes
  netscape.ts       the browser bookmark file (.html): tolerant reader, escaping writer
  bookmark-import.ts a bookmark file into an account: preview, then import
  import-queue.ts   the pages of imported plumes, read in the background (started by instrumentation.ts)
proxy.ts            auth middleware
scripts/            seed + one-shot maintenance, extension-zip.mjs
mobile/             the Android app (own package.json, own tooling)
extension/          the browser extension (plain JS, Chrome + Firefox; README inside)
```

---

## Data model

The tables below, plus two junction tables (`bookmark_tags`, `bookmark_collections`).

**`bookmarks`** — the core record, plus:

- *visual*: `dominantColor`, `colorHue`, `colorSat`, `colorLight`, `phash`
- *provenance*: `sourceBookmarkId` (self-referencing, nullable)
- *attention*: `openCount`, `lastOpenedAt`, `reviewSnoozedUntil`

Indexed on `colorHue`, `sourceBookmarkId`, `createdAt`.

**`tags`** — `name` (unique), `color`, `nsfw`.

**`collections`** — `name`, `icon`.

**`snapshots`** — one row per capture: `bookmarkId`, `imageUrl`, `phash`,
`distanceFromPrevious`, `changed`, `capturedAt`. Cascades on bookmark delete.

**`lenses`** — named viewing contexts: `includeTags` / `excludeTags` /
`includeCollections` / `excludeCollections` (jsonb arrays), an optional
`startHour` / `endHour` / `days` window, `nsfwOverride`, `sort`, `theme`,
`position`.

**`lists`** — checklists: `name`, `icon`, `doneLabel` (what done is called in
this list: Acheté, Cuisiné…), `position`. Four are created by their migration.

**`list_items`** — a bookmark in a list: `listId`, `bookmarkId` (unique
together), `done`, `doneAt`. Cascades on list delete and on bookmark delete.

**`bookmark_shares`** — a plume sent to a friend: `bookmarkId` (the original,
a live reference, set to NULL when it is deleted: « Plume indisponible »),
`senderId`, `recipientId`, `message`, `reaction` (`heart` / `thanks`),
`keptBookmarkId` (the recipient's own copy, once kept). One per plume and
recipient. Readable by its two people while they are friends; ending the
friendship deletes the shares between them. What the recipient sees is the
original's public face only (title, link, image, description, type), under
their own NSFW view (`lib/shares.ts`).

**`notifications`** — one row per recipient and event (`type`: `share`,
`share_reaction`, `friend_request`, `friend_accepted`, `list_shared`,
`list_activity`, `billing_grace`, `billing_payment_failed`, `moderation_report`,
`moderation_decision`, `moderation_outcome`), holding references only (`actorId`, `shareId`, `listId`,
`friendshipId`, `reportId`, `moderationId`, each cascading) and `readAt`. The text is written when read
(`lib/notifications.ts`), for the reader's NSFW view at that moment: a
notification about a hidden plume is neither listed nor counted, a veiled one
reads « un contenu voilé ». A friend's activity in a shared list is gathered
into one row per list and friend while it is unread and less than an hour
old.

**`users`** — accounts. Besides login and profile, the hosted service's plan:
`plan` (`free` / `cloud`, a summary), `stripeCustomerId`,
`stripeSubscriptionId`, `subscriptionStatus` (Stripe's word),
`subscriptionInterval`, `subscriptionPeriodEnd`, `subscriptionCancelAt`,
`subscriptionSyncedAt`, all written from Stripe's API only, and `graceUntil`,
the period without limit given to accounts that existed when billing started.
Moderation: `profileModerationId` (the decision hiding the photo, display
name and bio from others), `suspendedUntil`, `bannedAt`, `standingActionId`,
`tokensValidAfter` (sessions signed in before it are refused; also set when
the password changes). Terms: `termsVersion` and `termsAcceptedAt`.
Passwords: `passwordHash` (scrypt, `lib/password.ts`) and
`mustChangePassword`, set by an administrator's temporary password until
the owner chooses one.

**`account_events`** — the journal of passwords: `userId`, `username`
(copied, kept when the account goes), `actorId` (the owner, or the
administrator), `kind` (`password_changed`, `password_reset`). Never the
password nor the client's address.

**`blocks`** — `blockerId`, `blockedId`, unique per pair, cascading with
either account.

**`reports`** — one per reporter, target and `kind` (`report`, or `appeal`
for an author contesting a decision): `targetType` (`share`, `profile`,
`list`, `account`), `targetId`, `targetUserId` (the author), `reason`,
`details`, `status` (`open` / `closed`), `appealOfId`, `decisionId`.

**`moderation_actions`** — the journal: `moderatorId`, `targetType`,
`targetId`, `targetUserId`, `action` (`hide`, `restore`, `warn`, `suspend`,
`ban`, `reinstate`, `dismiss`), `reason` (the written reasons sent to the
author), `until`, `reportCount`, `appealedAt`, `appealMessage`. Kept when
either account goes (their id becomes NULL). `lists.moderationId` and
`bookmark_shares.moderationId` point at the decision that hid them.

**`stripe_events`** — ids of the Stripe webhook events already handled.

**`bookmark_imports`** — one per bookmark file imported: `userId`,
`fileName`, `report` (jsonb: the counts shown after the import), and the
reading of its pages: `enrichTotal`, `enrichDone`, `enrichFailed`,
`stoppedAt`, `finishedAt`. Cascades with the account.

**`import_queue`** — the imported plumes whose page is still to be read:
`bookmarkId` (PK, cascading with the plume), `importId` (cascading),
`position` (file order), `replaceTitle` (the file had no title for it),
`attempts`, `notBefore`, `lockedAt`.

**`settings`** — `key` (PK) / `value` (jsonb). Holds `nsfwEnabled`,
`loginBackground`, `activeLensId`, `wallCollectionId` and the `s3` credential
blob. Muninn is single-user, so there is no owner column.

`tags.nsfw` and `collections.nsfw` drive the gate; tag lists are stored on lenses
**by name**, collections **by id**, because names are what you reason about for
tags and collections get renamed.

The schema is changed by migrations only (`lib/migrations`, listed in
`lib/migrations/index.ts`), run automatically on the app's first connection.
`synchronize` is off: it compared entities to the database at every start and
dropped any column an entity no longer declared. See
[self-hosting.md](self-hosting.md#updates) for upgrading and
[CONTRIBUTING.md](../CONTRIBUTING.md#changing-the-database-schema) for writing
a migration.

---

## Key decisions

### The database is the source of truth for preferences

An earlier version kept the NSFW tag list and the login wallpaper in
`localStorage`. Both broke the same way: nothing persisted across browsers, and
an empty tag list made the NSFW toggle look like a no-op.

Preferences now live in `settings` and `tags.nsfw`. `lib/nsfw-context.tsx` fetches
them once and exposes a `ready` flag; **consumers must gate their data fetches on
`ready`**, because before it flips there is no safe value to filter with.

### `lib/nsfw.ts` is the only gate, and it covers more than lists

`excludeNsfw` adds two `NOT IN` subqueries — one for NSFW tags, one for NSFW
collections — built from TypeORM relation metadata so junction column names stay
correct, and on their own aliases so they never interfere with a caller's
`leftJoinAndSelect("b.tags", "tag")`.

Doing it in SQL keeps pagination honest and stops hidden rows crossing the wire.

**Every read path must go through it.** "Hidden almost everywhere" is the same as
not hidden, and the leaks found in practice were all in the places nobody thinks
to check: aggregate stats, collection cover art, tag counts, and the detail route
serving any bookmark by id. `app/(app)/layout.tsx` is the awkward one — a server
component querying directly, so it applies the gate from the stored setting and
the Sidebar filters again from context for immediacy.

The deliberate exception is the login wallpaper, served pre-auth by
`/api/settings/public`: you chose it explicitly, and choosing it is the consent.
Editors are the other one — they pass `?manage=1` for the unfiltered list, because
a tag that vanishes when you flag it can never be un-flagged.

`resolveNsfwView` decides, per request, between three views: `hide` (left out
in SQL), `veil` (included, but each sensitive plume is redacted on the server by
`veilBookmarks` — title « Contenu voilé », no address, notes, tags or place, and
its image replaced by `/api/veil?id=…`, a 16 px blurred copy) and `show`.
Precedence: not 18+ → hide; an active lens's `nsfwOverride`; `?nsfw=0` (a client
may always ask for less); `?nsfw=veil`; then the stored setting — `?nsfw=1` gets
clear text only when the account's `nsfwEnabled` is on, so the client cannot
open the gate by asking. The lens outranks the parameter on purpose — a
scheduled "hide NSFW during work hours" that the client could opt out of would
be decoration. « Voilé » is chosen per device and needs no unlock, which is why
it must never carry anything legible: the phone keeps what it receives in its
offline cache. A single plume is revealed with
`GET /api/bookmarks/<id>?nsfw=veil&reveal=1`, an explicit act on one element.
`/api/settings` returns the effective value plus `nsfwLockedBy` so the toggle
can disable itself and say which lens is responsible.

### Lenses carry the scheduling, rather than a parallel system

Time-of-day rules could have been their own feature. Folding them into lenses
keeps one place to answer "why am I seeing this". `resolveLens` resolves explicit
`?lens=` → a lens whose daily window contains now → the last hand-picked one, with
the lowest `position` breaking an overlap.

`startHour > endHour` expresses a window crossing midnight, so 22→6 works; a
half-specified window is rejected rather than half-applied.

### Image storage is content-addressed

`lib/storage.ts` keys objects by SHA-256 of the bytes:
`<prefix>/<first-2-hex>/<full-hex>.<ext>`.

This makes refetching idempotent and deduplicates identical images across
bookmarks — which matters most for favicons, where hundreds of sites share the
same default globe.

It also means **you cannot delete an object just because one bookmark is
deleted** — other rows may reference the same bytes. Space is reclaimed by a
refcount sweep instead, `npm run gc:storage` (scripts/gc-storage.ts): it reads
every column listed in `lib/storage-refs.ts`, then lists the bucket prefix,
`public/uploads` and the video directory, and deletes what nothing mentions.

S3 is lazily imported so local-only deployments don't pay for the SDK, and the
client is cached on `globalThis` to survive hot reload.

### Grid thumbnails are made by the app, not by `/_next/image`

Cards draw `/api/thumb?src=<stored image>&w=<width>` with a srcset over
`THUMB_WIDTHS` (lib/thumb-url.ts); lib/thumbs.ts makes a webp with sharp and
keeps it under `MUNINN_THUMBS_DIR`, keyed by the sha256 in the stored name.
`next/image`'s optimizer was the obvious tool and does not fit: its
`remotePatterns` are fixed at build time while the bucket can be set at run
time (Réglages → Stockage, or a prebuilt Docker image), and it refuses private
addresses, where a self-hosted MinIO lives. Reading through the storage layer
(disk or S3 API) avoids both and keeps the endpoint from ever fetching a URL
we did not store. The original's existence is checked on every request, so a
deleted image does not live on as a thumbnail. Veiled cards never ask: they
draw `/api/veil`. `images.unoptimized` stays on for the few `<Image>` uses.

### Storage config resolves env → database, in that order

`resolveS3()` returns the active config plus its `source`. The `S3_*` environment
block wins; otherwise the `settings.s3` row is used. Environment takes precedence
deliberately — a stale database row must not be able to silently redirect an
ops-managed deployment, so when env is present the UI form is read-only.

The result is cached for 30 seconds and invalidated explicitly by writes
(`invalidateS3Cache()`, which also drops the pooled client since the endpoint may
have moved). The TTL is the backstop for multi-process deployments where the write
landed in a different worker.

The secret lives in `settings.s3` alongside the rest, which is why it is stored
under its own key rather than inside `AppSettings` — `AppSettings` is serialised
to the browser wholesale. Every read path that crosses to the client masks it.

Because config can now come from the database, `s3Settings()` and `isStoredImage()`
are **async**. `lib/storage.ts` imports `lib/settings.ts` lazily so maintenance
scripts that never touch the database still work.

### Perceptual similarity without a model

`lib/image-analysis.ts` computes a 64-bit dHash. Comparison is Hamming distance
in JavaScript, not SQL — hashes are 16 bytes, so scanning every row is cheaper
than the exotic bit-manipulation SQL would cost in portability. Threshold is 22
of 64 bits.

Structureless hashes (all-zero, all-f) are rejected: a flat image matches every
other flat image at distance 0, which is technically correct and practically
useless.

### One place decides who may add plumes

`lib/plan.ts` holds every rule of the paid plan, and every route that creates
a plume asks it (`plumeRefusal`) before writing anything: POST
`/api/bookmarks`, `/api/capture`, keeping a shared plume, and the two uploads
that only serve a new plume (a video file, a page's video). A refusal is a 402
with `code: "plume_limit"`, a message without any price (the phone app shows
it as is) and `manageUrl`. Reading, editing, filing, exporting and deleting
never ask. The bookmark file import asks for the room left and adds the
first plumes that fit (see Bookmark files below).

Billing is off unless `STRIPE_SECRET_KEY` is set: a self-hosted server never
limits. `BETA_MODE` overrides everything. The administrator, a subscription
Stripe calls `active`, `trialing` or `past_due`, and the offered period
(`graceUntil`) lift the limit.

The subscription is never taken from a webhook body: the webhook (and the
return from Checkout or the portal) only says which customer to read again
from Stripe's API (`syncCustomer`). Prices are found by lookup key, created
by `npm run stripe:setup`. They are shown on the website only.

### Bookmark files: import and export

Réglages → Importer / exporter on the site, Plus → Importer / exporter in
the app, both on the same routes. The format is the Netscape Bookmark File,
the HTML that every browser and most bookmark services read and write.

**Reading** (`lib/netscape.ts`) is a scan of tags, never a tree: real files
leave `<DT>` and `<p>` unclosed, close `<DL>` too often or not enough, and
carry megabytes of `ICON="data:…"`. A folder is the `<H3>` before a `<DL>`;
a stray tag costs one entry at most. The encoding comes from a BOM or the
declared charset, else UTF-8 if the bytes are valid, else Windows-1252.
Browser roots (bookmarks bar, « Autres favoris », Firefox's toolbar and
unfiled folders) are not folders of their own; nested folders become
« Dossier / Sous-dossier », Muninn's collections being flat.

**The preview and the import read the whole file again**
(`lib/bookmark-import.ts`): nothing is kept on the server between them,
so there is nothing to expire. 10 MB (under the 10 MB the proxy buffers)
and 20,000 links at most. Only http and https addresses that are not
internal are kept, checked without DNS (`checkPublicUrlSyntax` in
`lib/safe-fetch.ts`): thousands of lookups would stall the preview, and the
pages are read through `safeFetch` anyway, every hop. Duplicates are
compared as POST `/api/bookmarks` compares them (exact, trimmed); the same
link twice in the file is one plume filed in both places. The import is
one transaction under a per-account advisory lock: two imports at once
cannot both take the last free places.

**The free plan** (`lib/plan.ts`): an import takes the first plumes of the
file that fit in `plumeQuota().remaining` and says how many it left out,
in the preview first; with no room at all it answers `plumeRefusal`'s 402.
A partial import was preferred to none: the preview gives the exact count
before anything happens, and refusing everything would only make the
person cut the file by hand.

**Sensitive plumes are never weakened.** Existing tags and collections keep
their mark whatever the file says; new ones take the file's (a Muninn
export marks them with `MUNINN_NSFW_TAGS` and `MUNINN_NSFW`); a plume the
file marks sensitive that would arrive without any sensitive tag or
collection gets the tag « nsfw », marked.

**Pages are read in the background** (`lib/import-queue.ts`), because 5,000
favourites cannot become 5,000 requests: two reads in flight for the whole
server, one per site every two seconds, imports taking turns (each claim
takes the next plume of every import before the second of any), one retry
of a passing failure fifteen minutes later. The queue is a table, so a
restart resumes it; a claim is a conditional UPDATE, so two processes do not
read the same page, and one left by a dead process is taken again after ten
minutes. A read fills what « Tout recharger » fills, never a linked video
(`fetchMeta(url, { copyVideo: false })`), and the title only when the file
had none. GET `/api/account/import` gives the progress, DELETE stops it.

**Export** (GET `/api/account/export/bookmarks`): every plume with a web
address, in the folder of its first collection (grid order); its other
collections are named in `MUNINN_COLLECTIONS` rather than repeating the
link in each folder, which a browser would import as duplicates. Muninn's
own import reads it back, so an export imported into an empty account gives
the same links, titles, tags, collections, dates and notes. Plumes without
a web address (notes, photos and videos sent from the phone) have nothing a
browser could open: they are left out and counted; the JSON export
(`/api/account/export`) holds everything. Sensitive plumes: `?sensitive=1`
or `0` when chosen, otherwise the current view, in only when it shows them
in clear (a veiled view cannot survive in a text file), and never before the
18+ notice.

### Moderation, blocking and the terms

`lib/moderation.ts` holds every rule; the routes only ask. A person reports
what they really see (a plume received, a profile, a list opened to them),
checked with the same functions that decide what they see (`shareAccess`,
`canSeeProfile`, `listAccess`); anything else is a 404. Administrators are
told in Muninn and, with `MODERATION_DISCORD_WEBHOOK`, on Discord through
`safeFetch`, without the content or anyone's name. The queue
(`/moderation`, website only) holds sensitive content back until an
administrator asks for it.

A decision always carries written reasons, is journaled
(`moderation_actions`), is notified to the author, who may contest it once
(an appeal reopens the case), and closes the reports, whose authors hear the
outcome without details. Hidden content is a `moderationId` on the list or
the plume share, or `profileModerationId` on the account: `listAccess`,
`shareAccess`, `viewShares` and `publicUser` leave it out for everyone but
its author. A suspension or a ban sets `suspendedUntil` / `bannedAt` and
`tokensValidAfter`: `lib/standing.ts` refuses every session and phone token
of the account, and any signed in before the cut-off for good; the sign-in
answers with the reasons instead (`/api/account/standing` without a
session). A ban cancels the Stripe subscription.

Blocking (`lib/blocks.ts`) ends a friendship as « Retirer » does
(`closeShares`), and `canSeeProfile`, `listAccess`, `notify` and the friend
request refuse either direction afterwards.

The terms: `lib/legal.ts` gives the CGU, the CGV and the privacy policy a
version each, `TERMS_VERSION` being the latest. With `MUNINN_HOSTED=1` (the
hosted service, whose texts they are), sign-up requires accepting that
version and every account accepts again when it moves (`terms` in GET
`/api/account`, a blocking screen on the site and in the app). A
self-hosted server imposes none of it.

### The phone app is a client, not a second backend

`mobile/` holds no data of its own. It signs in once at `/api/mobile/token`
and then calls the same `/api/*` routes as the site with
`Authorization: Bearer <token>`. `auth()` in `auth.ts` accepts that token
next to the session cookie, so no route needed changing, and the phone and the
site share one database by construction.

The token is signed with the same secret as the session cookie but a
different salt, so neither can be replayed as the other. It lasts 180 days.
Rotating `AUTH_SECRET` / `NEXTAUTH_SECRET` revokes it, and signs the web out
too.

A request with an invalid bearer gets a 401 from `proxy.ts` rather than the
redirect to `/login` a browser gets.

Panic mode (phone only) writes `nsfwEnabled: false` through `/api/settings`,
so the site hides NSFW as well. On the phone it also sends `lens=none` until
the owner unlocks, because a lens forcing NSFW on outranks `?nsfw=0`.

### Capture: the browser reads the page, not the server

« Nouvelle plume » sends a link to `/api/fetch-meta`, and the **server** reads
the page. Shops behind Cloudflare (and pages behind a login) answer the
server 403 and the visitor's browser 200. So there is a second way in, where
the browser does the reading and the server only stores:

- **The « + Muninn » bookmarklet** (`lib/bookmarklet.ts`, installed from
  Réglages → Capture) runs in the page, reads the canonical link, title,
  description, og:image / twitter:image and the large images (lazy-loaded
  ones included), the video files (og:video, each `<video>` as played, with
  its poster; blob: sources, HLS/DASH and tiny players left out), and opens the `/capture` popup on Muninn's origin with
  that in the **URL fragment** (`#d=<JSON>`). The fragment never reaches
  the server (a query string would hit Node's 16 KB request-line limit on a
  gallery page, and land in logs), and unlike `postMessage` it does not need
  `window.opener`, which pages sending `Cross-Origin-Opener-Policy` sever. The
  popup treats it as untrusted input (`lib/capture-incoming.ts`) and signs in
  with the ordinary session cookie: the bookmarklet holds no secret.
  `proxy.ts` lets `/capture` through signed out, so the popup can keep the
  data (sessionStorage) across `/login?next=/capture`.
- **The browser extension** (`extension/`) does the same from the toolbar, the
  right-click menu or Alt+Shift+M, signs in with a bearer token from
  `/api/mobile/token`, and can download the images itself and send their
  **bytes** — the only way to keep an image the server is refused.

Both post to `/api/capture`: one plume per chosen image or video (the first
the source of the others). A video goes by its **address**: the server copies
the file as it copies a direct video link (`copyLinkedVideo`), never through
this route's body; its poster comes as bytes the browser read, or as an
address, and `/capture` cuts a frame from our copy when there is none. Images
go as bytes decoded and re-encoded like a phone upload
(`lib/capture-image.ts`), otherwise the address downloaded through
safe-fetch, otherwise kept as a remote address. Internal image addresses are
refused. Collections, tags and lists are checked against the caller's account
and refused, not dropped; a duplicate answers 409 with `bookmarkId`, or files
the existing plume in the lists with `addExistingToLists`. There is no inbox:
what is captured is saved.

CORS is answered on `/api/capture` and `/api/mobile/token` only, and only for
`chrome-extension://` and `moz-extension://` origins, without
`Allow-Credentials`: a call from an extension is authenticated by its bearer
token alone (`bearerUser`), never by a cookie the browser attached. Any other
foreign `Origin` gets 403 and no CORS header. `/api/capture` is left out of the
proxy's matcher so its preflight and its 401s carry those headers; it bounds
its own body (25 MB, 10 MB per image).

### The sidebar drives filters through the URL

`components/Sidebar.tsx` is rendered by a **server** layout, which cannot pass
event handlers. It previously took `onTagSelect` / `onCollectionSelect` props
that were never supplied, so every chip was inert.

Tag and collection entries are now `next/link`s to `/?tag=` and `/?collection=`,
read back with `useSearchParams`. Filters became shareable and survive the back
button as a side effect.

---

## API

All routes require a session (cookie, or bearer token from the phone app)
except where noted.

| Route | Method | Notes |
|---|---|---|
| `/api/bookmarks` | GET | `q`, `tag`, `type`, `collection`, `sort`, `hasImage`, `nsfw`, `hue`, `hueRange`, `minSat`, `similar`, `limit`, `offset` |
| `/api/bookmarks` | POST | Accepts `analysis` and `sourceBookmarkId` |
| `/api/bookmarks/[id]` | GET / PUT / DELETE | |
| `/api/bookmarks/[id]/open` | POST | Atomic `openCount + 1`; fire-and-forget |
| `/api/bookmarks/review` | GET / POST | Pruning queue; POST action is `keep` or `snooze` |
| `/api/bookmarks/discover` | GET | Random + on-this-day |
| `/api/bookmarks/refetch-all` | POST | Concurrency 5. Synchronous — will time out on large collections |
| `/api/fetch-meta` | POST | URL → metadata, persists the image. `candidates`: the page's images (remote, nothing stored); `videos`: its video files `{ url, poster }` (og:video of type video/*, twitter:player:stream, `<video>`/`<source>`, schema.org VideoObject; mp4/m4v/webm/mov/3gp only — no blob:, data:, HLS/DASH or embedded players; at most 10). A link that is itself a video is copied at once (`video`, `notice`). |
| `/api/fetch-meta/image` | POST | `{ url, referer }` → stores one image kept from `candidates` |
| `/api/fetch-meta/video` | POST | `{ url, referer }` → copies one video kept from `videos`, as a direct video link is copied (safe-fetch, 2 GB, 10 min): `{ video, notice: null }`, or `{ video: null, notice }` when it is too large, too slow or not a video — the plume is then saved as a link. 400 for an internal address. |
| `/api/tags`, `/api/tags/[id]` | | `nsfw` is settable on PUT |
| `/api/tags/suggest` | GET | `url`, `title`, `phash`, `exclude`, `nsfw` → up to five existing tags with their `reasons` (`title`, `site`, `image`). Never invents a tag; NSFW tags only when NSFW is shown. |
| `/api/lists` | GET / POST | Checklists in order, with `todo` / `doneCount`; `?bookmark=` adds `contains` / `done` for one bookmark. |
| `/api/lists/[id]` | PUT / DELETE | Name, icon, `doneLabel`, position. Deleting keeps the bookmarks. |
| `/api/lists/[id]/items` | GET / POST / DELETE | Entries (bookmarks + `done`, `doneAt`, `addedAt`); POST `{ bookmarkIds }`, duplicates ignored; DELETE `?done=1` clears what's done. NSFW gate applies. |
| `/api/lists/[id]/items/[bookmarkId]` | PATCH / DELETE | `{ done }` checks or unchecks with the date; DELETE takes it out of the list. |
| `/api/collections`, `/api/collections/[id]` | | |
| `/api/bookmarks/[id]/share` | GET / POST | GET: `sensitive` and who it is already shared with. POST `{ recipientIds, message?, confirmSensitive? }` to accepted friends only; a sensitive plume answers 409 without `confirmSensitive`. |
| `/api/shares` | GET | Received shares, `?box=sent` for sent ones; `nsfw` applies. |
| `/api/shares/[id]` | GET / DELETE | Sender or recipient only (404 otherwise). `reveal=1` in the veiled view answers it in clear. DELETE unsends or dismisses; a kept copy stays. |
| `/api/shares/[id]/keep` | POST | `{ collectionId? }` → the recipient's own copy (409 with `bookmarkId` if the link is already theirs). A sensitive original comes with the recipient's NSFW tag. |
| `/api/shares/[id]/react` | POST | `{ reaction: "heart" \| "thanks" \| null }`, recipient only; notifies the sender once per share. |
| `/api/notifications` | GET / PATCH | GET `{ items, unread }`, `?count=1` for `{ unread }` alone; `nsfw` applies. PATCH `{ ids }` or `{ all: true }` marks read. |
| `/api/reports` | POST | `{ targetType: "share" \| "profile" \| "list", targetId, reason, details? }`. Only what the caller sees (404 otherwise); once per target (200 updates it); 429 past ten new reports or twenty sendings an hour. |
| `/api/blocks` | GET / POST | The accounts I blocked; POST `{ username }` or `{ userId }` blocks (ends a friendship, closes shares). |
| `/api/blocks/[id]` | DELETE | Unblock. |
| `/api/moderation` | GET | Administrators only (403). Open cases grouped by target, sensitive previews veiled; `?view=log` for the journal. |
| `/api/moderation/reveal` | GET | Administrators only. `?targetType=&targetId=` → the preview in clear. |
| `/api/moderation/actions` | POST | Administrators only. `{ targetType, targetId, action: hide \| restore \| warn \| suspend \| ban \| reinstate \| dismiss, reason, days? }`. Written reasons required (10 characters at least). 409 for oneself or the last administrator. |
| `/api/decisions/[id]` | GET | A decision about the caller's content or account (404 otherwise). |
| `/api/decisions/[id]/appeal` | POST | `{ message }`, once per decision; reopens the case. |
| `/api/account/standing` | POST | **Unauthenticated**, behind the sign-in failure counter. `{ email, password, appeal? }` → why a suspended or banned account may not sign in; with `appeal`, contests the decision. |
| `/api/account/password` | POST | `{ currentPassword, newPassword }`. The current password behind the sign-in failure counter (403 wrong, 429 locked); the new one 10 to 200 characters, different. Signs out every session and token (`tokensValidAfter`); a bearer request gets `{ token, expiresAt }` back, the website signs in again itself. Journaled and notified. |
| `/api/admin/accounts` | GET | Administrators only (403). `?q=` (2 characters at least) finds accounts by handle or e-mail, 20 at most; `?view=log` the `account_events` journal. |
| `/api/admin/password-reset` | POST | Administrators only (403). `{ userId }` → `{ username, temporaryPassword }`, shown once (`no-store`). Signs the account out everywhere and sets `mustChangePassword`. 400 for one's own account. Journaled and notified. |
| `/api/account/terms` | POST | `{ version }` accepts the current terms (hosted service only, 404 otherwise; 409 when the version moved). |
| `/api/settings` | GET / PATCH | `nsfwEnabled`, `loginBackground`, `nsfwTags` |
| `/api/bookmarks/[id]/snapshot` | GET / POST | Timeline for one bookmark; POST captures now. Slow by nature — a real browser loads the page. |
| `/api/bookmarks/colors` | GET / POST | Fingerprint coverage; POST backfills a bounded batch and returns what remains. |
| `/api/lenses` | GET / POST / PATCH | PATCH switches the active lens; `{activeLensId: null}` returns to unfiltered. |
| `/api/lenses/[id]` | PUT / DELETE | Deleting the active lens resets `activeLensId`. |
| `/api/settings/storage` | GET / PUT / POST | S3 config. GET masks the secret (`hasSecret` instead). PUT with the secret omitted keeps the stored one. POST tests a candidate config without saving it. PUT returns 409 when the env block is present. |
| `/api/settings/public` | GET | **Unauthenticated.** Returns only `loginBackground`, the server `mode`, `beta`, `legal` (`{ consent, version }`: whether sign-up asks to accept the terms, and in which version) and `support` (the hosted service's support address for a forgotten password, null elsewhere), because `/login` and `/register` must paint before sign-in. Nothing personal here. |
| `/api/stats` | GET | |
| `/api/billing` | GET | The plan: `enabled` (Stripe configured), `beta`, `required`, `exempt` (`beta`, `self-hosted`, `admin`, `subscribed`, `grace` or null), `count`, `limit`, `remaining` (null: no limit), `graceUntil`, `subscription`, `hasCustomer`, `testMode`, `prices` (cents, TTC; the app never shows them). |
| `/api/billing/checkout` | POST | `{ interval: "month" \| "year" }` → `{ url }` of a Stripe Checkout session. 409 when already subscribed, 400 for the administrator, 404 without Stripe. |
| `/api/billing/portal` | POST | → `{ url }` of the Stripe customer portal. 400 without a Stripe customer. |
| `/api/billing/sync` | POST | Reads the subscription from Stripe now (back from Checkout or the portal); answers as GET `/api/billing`. |
| `/api/stripe/webhook` | POST | **Unauthenticated**, checked by the `Stripe-Signature` header on the raw body (400 otherwise). Idempotent by event id. 404 when `STRIPE_WEBHOOK_SECRET` is unset. |
| `/api/upload/image` | POST | Multipart `file` → `{ image, analysis }`, stored and fingerprinted like a fetched image. Raster formats only (SVG refused), 10 MB max. `?store=0` analyses without storing (the app's camera colour filter). |
| `/api/thumb` | GET | `?src=<stored image>&w=<320\|480\|640\|960\|1280>` → webp thumbnail for the grid, made on first request and kept under `MUNINN_THUMBS_DIR`. Signed in; only files this server stored (404 otherwise, the card falls back to the original). |
| `/api/upload/video` | POST | Raw video body (mp4, mov, webm, 3gp — checked from its first bytes) → `{ video }`, a `/media/<sha256>.<ext>` path to send as `video` on a bookmark. Streamed to `MUNINN_MEDIA_DIR`, 2 GB max. Outside the proxy, which would buffer the body; checks auth itself. |
| `/media/<name>` | GET | Serves a stored video with byte ranges. Public, like `/uploads`. |
| `/api/mobile/token` | POST | **Unauthenticated.** `{email, password}` → `{token, expiresAt}`. Same credential check as the login form. CORS for extension origins. A suspended or banned account gets 403 `{ code: "restricted", kind, until, reason, decisionId, appealable }`. |
| `/api/capture` | GET | `?url=` → `{ collections, tags, lists, existing }`: the pickers (lists this account can add to) and the plume already holding the link. |
| `/api/capture` | POST | What a browser read: JSON `{ url, title?, description?, images?, collectionIds?, tagIds?, tags?, listIds?, addExistingToLists? }`, or multipart with that JSON in `payload` and image files referenced as `images: [{ url?, file: "<field>" }]`. 201 `{ bookmarkId, bookmarks, remoteImages, addedToLists }`; 409 `{ bookmarkId }`; 400 for another account's ids or an internal image address. Cookie from Muninn's origin, bearer + CORS from an extension, 403 from any other origin. Outside the proxy. |

`?similar=<id>` changes the response shape: each item gains a `similarity` field
(Hamming distance, lower is closer) and `hue`/pagination are ignored.

---

## Known rough edges

Honest list; patches welcome.

- **Filtering by tag truncates the returned tag list.** `leftJoinAndSelect` plus
  `WHERE tag.name = :tag` means a matched bookmark reports only the matched tag,
  so cards show incomplete chips. Fix is a second join aliased for filtering only.
  (Lens and NSFW filters already avoid this by using their own aliases; the `?tag=`
  parameter is the remaining case.)
- **`/api/bookmarks/discover` loads the whole table** into memory.
  Discover only needs one random row.
- **The app layout is N+1** — a query per sidebar collection, repeated on every
  navigation. `/api/collections` was collapsed into one grouped query; the layout
  wasn't.
- **Search is `ILIKE '%q%'`** on title and description only. No index, ignores
  tags and URLs. Wants `pg_trgm`.
- **`refetch-all` is a synchronous request** with no cancel and no progress. It
  will exceed a proxy timeout on a large library even at concurrency 5. Wants a job
  row and polling.
- **No unique constraint on `bookmarks.url`** — the same link saves twice silently.
- **Orphaned files accumulate until swept.** Content-addressing means you
  can't delete on bookmark delete — other rows may reference the same bytes.
  `npm run gc:storage` reclaims them, but only when someone runs it; nothing
  schedules it. Snapshots make the pile grow faster.
- **`type: "note"`** is filterable but the add form has no type selector, so it
  cannot be created through the UI.
- **Lens schedules use the server's local time**, with no timezone field. Fine for
  a single-user instance on a box you own; wrong if the server runs UTC and you
  don't.
- **Snapshot capture is synchronous** on the request that triggers it, so a slow
  page blocks that request for up to 45s. Batch capture belongs in the cron script.

---

## Contributing

```bash
npm install
npx tsc --noEmit    # must pass clean — no exceptions
npx eslint
npm run build
```

`eslint` is **not** clean, and knowingly so. Every remaining error is
`react-hooks/set-state-in-effect` on the standard fetch-on-mount shape:

```ts
const load = useCallback(async () => { /* fetch, then setState */ }, [deps])
useEffect(() => { load() }, [load])
```

The React 19 rule flags any effect calling a function that transitively sets
state, whether or not the write happens after an `await`. Satisfying it properly
means moving data loading to a different primitive across every page, which is a
refactor rather than a cleanup. Until then: don't fix these one at a time, and
don't add unrelated new warnings.

The repo lives on an external volume during development, so macOS AppleDouble
`._*` files reappear constantly. They are gitignored and eslint-ignored; run
`find . -name '._*' -delete` if a tool trips on them.
