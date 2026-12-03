# Self-hosting

Muninn needs two things: a PostgreSQL database and somewhere to run Node. Object
storage is optional but strongly recommended for any deployment you care about.

---

## 1. Environment

Copy the template and fill it in:

```bash
cp .env.example .env.local
```

### Required

| Variable | What it is |
|---|---|
| `DATABASE_URL` | PostgreSQL connection string |
| `MUNINN_EMAIL` | The single login email |
| `MUNINN_PASSWORD` | The single login password |
| `NEXTAUTH_SECRET` | Session signing key — `openssl rand -base64 32` |

> **Muninn is single-user.** Credentials are compared against these environment
> variables directly; there is no user table and no registration. Anyone holding
> them has your whole collection.

### Required — object storage

> **You must provide your own S3-compatible bucket.** None is bundled and none is
> hosted for you. Muninn downloads every preview image and favicon and stores the
> bytes itself; that is what makes the collection survive the source sites going
> away. Without a bucket those files are written to `public/uploads` inside the
> container and **destroyed on every rebuild**, leaving broken images everywhere.
>
> The local-disk path exists so `npm run dev` works out of the box. It is not a
> deployment option.

#### Which provider

Any S3-compatible service works. Verified against **MinIO**; Garage, Ceph RGW,
Backblaze B2 and AWS S3 all speak the same API.

**Cloudflare R2 is the easiest good answer**, and the reason isn't really the free
tier. Muninn serves every image straight from the bucket to the browser, so this
is a read-heavy, egress-heavy workload — exactly the axis most providers bill on.
R2 charges **nothing for egress**. A wall display left running all day costs you
the same as one that isn't.

The free tier at time of writing is 10 GB of storage, 1M writes and 10M reads a
month, which for a personal collection of preview images is a long runway. Check
current pricing before relying on it.

```bash
S3_ENDPOINT=https://<ACCOUNT_ID>.r2.cloudflarestorage.com
S3_REGION=auto
S3_BUCKET=muninn
S3_ACCESS_KEY_ID=<R2 access key>
S3_SECRET_ACCESS_KEY=<R2 secret>
S3_PUBLIC_BASE_URL=https://cdn.your-domain.com
S3_PREFIX=muninn
S3_FORCE_PATH_STYLE=true
```

Serve the bucket through a **Cloudflare custom domain**, not the `r2.dev`
subdomain. `r2.dev` is rate-limited and Cloudflare says outright it isn't for
production — Muninn will load fine at first and then start dropping images.

---

There are **two ways** to configure the credentials, and you only need one.

#### Option A — environment (recommended for real deployments)

| Variable | Notes |
|---|---|
| `S3_ENDPOINT` | API base URL. Include the port for MinIO. |
| `S3_BUCKET` | Bucket name |
| `S3_ACCESS_KEY_ID` | |
| `S3_SECRET_ACCESS_KEY` | |
| `S3_REGION` | Defaults to `us-east-1`. MinIO ignores it but the SDK requires one. |
| `S3_PUBLIC_BASE_URL` | Public URL images are served from. Must already include the bucket name if your proxy exposes it that way. Defaults to `<S3_ENDPOINT>/<S3_BUCKET>`. |
| `S3_PREFIX` | Key prefix inside the bucket. Optional. |
| `S3_FORCE_PATH_STYLE` | `true` for MinIO and most self-hosted gateways, `false` for AWS S3. |

All four of endpoint, bucket, access key and secret must be present, or the block
is ignored entirely and Muninn falls back to local disk.

#### Option B — in the app

Leave the `S3_*` variables unset and go to **Settings → Stockage**. Fill in the
same fields, hit **Tester la connexion**, then **Enregistrer**. The config is
stored in the `settings` table.

The test button writes, re-reads and deletes a small object, so it proves the
credentials, the bucket, and write permission before you commit to them. Note it
cannot verify that your *public* URL is reachable from a browser — that depends
on your reverse proxy and bucket policy, not on the S3 API.

The secret is never sent back to the browser: the form shows a placeholder and
submitting it blank keeps the stored value.

**Environment wins.** If the `S3_*` block is present, the UI form is read-only —
otherwise a stale database row could silently redirect an ops-managed deployment.

#### Either way

**The bucket must serve objects publicly** at `S3_PUBLIC_BASE_URL`, because the
browser loads images straight from it. Muninn does not proxy them and does not
sign URLs (only the grid's small thumbnails are made and served by the server,
see below). If your collection is private, put the bucket behind a domain you
control rather than making it world-readable, and be aware that image URLs are
unguessable but not authenticated.

---


### Required — a volume for videos

Videos taken with the phone app are **not** sent to the bucket: they are large,
and for now they are kept on the server's own disk, in `MUNINN_MEDIA_DIR`
(`/data/media` in the Docker image, `./data/media` with `npm run dev`). Mount a
volume there, or every video is lost on the next rebuild:

```yaml
services:
  muninn:
    volumes:
      - /srv/muninn/media:/data/media
```

A single video can be up to 2 GB. They are served back from `/media/<hash>.<ext>`
with byte ranges, so players can seek. Like the images, the names are sha256
hashes of the content and are not behind the login — anyone who has the exact
link can play the file.

### Optional — a volume for grid thumbnails

The home grid does not download originals: each card asks `/api/thumb` for a
webp at the width it draws (320 to 1280 px). Thumbnails are made on first
request with sharp, from the file on disk or from the bucket **through the S3
API** (so a MinIO on a private address works, and nothing outside your storage
is ever fetched), then kept on disk in `MUNINN_THUMBS_DIR` — `.next/cache/thumbs`
by default, `/app/.next/cache/thumbs` in the Docker image, a folder the
entrypoint already hands to the unprivileged user.

It is a cache: delete it whenever you like and thumbnails are made again as the
grid asks for them (a few hundred milliseconds each, two at a time). Without a
volume they are simply remade after each rebuild. To keep them, mount one:

```yaml
services:
  muninn:
    volumes:
      - /srv/muninn/thumbs:/app/.next/cache/thumbs
```

Count roughly 20–150 KB per image and per width actually requested (a desktop
asks for one width, a phone usually another). Nothing prunes it by size; a
thumbnail whose original is gone is never served and is removed when asked
for, and `deleteUnreferencedFiles` (account deletion) removes those of the
files it deletes. `/api/thumb` answers signed-in requests only, and only for
files this server stored.

### Payment — hosted service only (off by default)

A server you install yourself **never asks anyone to pay and never limits
anything**. Billing exists for the hosted service (Muninn Cloud) and stays off
on every server where `STRIPE_SECRET_KEY` is not set: no limit, no
subscription page, no mention of payment in the site or the app. There is
nothing to do to keep it off.

The rule is the presence of the key, nothing else: a self-hosted install has
no reason to hold a Stripe secret key, so it cannot switch billing on by
accident, and an operator who does want to sell accounts says so by setting
it. `BETA_MODE` still wins: while it is on, nothing is limited and nothing is
charged, even with Stripe configured (the subscription page can be tried with
a test key).

What it does once on (`STRIPE_SECRET_KEY` set, `BETA_MODE` off):

- **Free plan**: up to 100 plumes per account. Past that, without a
  subscription, the account can still read, search, edit, file, export and
  delete everything; only creating plumes is refused (HTTP 402, on
  `POST /api/bookmarks`, `/api/capture`, keeping a shared plume, and the
  uploads that only serve a new plume: `/api/upload/video`,
  `/api/fetch-meta/video`). Nothing is ever deleted.
- **Muninn Cloud**: 2,99 € a month or 29,99 € a year, tax included, through
  Stripe Checkout; the Stripe customer portal handles the card, switching
  between monthly and yearly, cancelling (at the end of the paid period) and
  invoices. A subscription counts while Stripe says `active`, `trialing` or
  `past_due` (Stripe is retrying a failed payment, on the schedule set under
  *Billing → Revenue recovery*); `unpaid`, `canceled`, `incomplete`… do not.
- **Administrators** (role `admin`) are never limited.
- **Accounts from before**: the first time the server runs with billing on and
  the beta off, every account that already exists gets 30 days without limit
  (`users.graceUntil`) and a notification. The start date is stored once in
  the settings table (`billingStartedAt`), so restarting, or running several
  replicas, changes nothing. Accounts created afterwards have no such period.
- **Prices** are shown on the website only (showcase page, Réglages →
  Abonnement), never in the phone app, which says the limit is reached and
  opens the website.

To switch it on:

1. In the Stripe dashboard, take a secret key (or a restricted key with write
   access to Customers, Checkout Sessions, Customer portal, Products, Prices
   and Subscriptions, read access to Tax settings and Invoices). Start in test
   mode.
2. Set `STRIPE_SECRET_KEY` and run `npm run stripe:setup` once (with the same
   key in `.env.local` or the environment). It creates, or finds again by
   lookup key, the product « Muninn Cloud », its two EUR prices (lookup keys
   `muninn_cloud_monthly` and `muninn_cloud_yearly`, tax inclusive) and a
   customer portal configuration. Run it again whenever you like: it creates
   only what is missing. `SITE_URL` (default `https://muninn.asgard-ht.eu`)
   gives the portal its links to the terms and the privacy policy. Nothing to
   copy back: the app finds the prices by lookup key.
3. Add a webhook endpoint in Stripe (*Developers → Webhooks*) pointing at
   `https://<your host>/api/stripe/webhook`, with these events:
   `checkout.session.completed`, `checkout.session.async_payment_succeeded`,
   `checkout.session.async_payment_failed`, `customer.subscription.created`,
   `customer.subscription.updated`, `customer.subscription.deleted`,
   `customer.subscription.paused`, `customer.subscription.resumed`,
   `invoice.paid`, `invoice.payment_failed`, `customer.deleted`. Put its
   signing secret (`whsec_…`) in `STRIPE_WEBHOOK_SECRET`.
4. Turn `BETA_MODE` off when you are ready to charge. That moment starts the
   30 days of the accounts that already exist.

| Variable | What it is |
|---|---|
| `STRIPE_SECRET_KEY` | Turns billing on. Unset (the default): no billing at all. |
| `STRIPE_WEBHOOK_SECRET` | Signing secret of the webhook endpoint. Without it the webhook answers 404; the app still reads the subscription from Stripe when a person comes back from Checkout or the portal, but cancellations and renewals would only be seen late. |
| `STRIPE_AUTOMATIC_TAX` | Optional. `off` never asks Stripe to compute VAT. By default Checkout uses Stripe Tax only when the account has it set up (`tax/settings` status `active`), so a session is never refused for a missing tax setup. |

The webhook is checked against its signature on the raw body (anything else
is 400), each event is handled once (`stripe_events`), and it only tells the
app which customer to look at: the subscription is then read from Stripe's
API, so events arriving out of order cannot leave a wrong state.

Serve the site over **HTTPS only** (HSTS at the reverse proxy, which
terminates TLS): Stripe sends live-mode webhooks to HTTPS endpoints only, and
the session cookie must never travel in clear. Your reverse proxy must pass
`/api/stripe/webhook` through untouched (no body rewriting: the signature is
checked on the raw bytes). Set `AUTH_URL` to the public address
(`https://muninn.example.org`): Stripe's return links are built from it
(without it, from `X-Forwarded-Host` / `X-Forwarded-Proto`), never from
anything the browser sends.

Security, in short:

- No card data ever reaches the server: payment happens on Stripe's own pages
  (Checkout, customer portal). Muninn stores the customer and subscription
  ids, the status and the dates, nothing else.
- Coming back from Checkout grants nothing by itself: the subscription is
  read from Stripe's API, server side, for the signed-in account's own
  customer, or set by a signed webhook.
- The webhook refuses (400) any body whose `Stripe-Signature` does not match
  `STRIPE_WEBHOOK_SECRET`, or is older than five minutes (replay); an event
  id is handled once; an event is tied to an account by the Stripe customer
  id stored on it (or the Checkout session's `client_reference_id`, only for
  a customer created for that same account), never by e-mail.
- Checkout and portal sessions are always opened for the signed-in account's
  own customer, from the same origin only, ten per ten minutes at most.
- The keys stay in the environment: never sent to the browser, never logged.
  The SDK talks to `api.stripe.com` over HTTPS with certificate checks, with
  a pinned API version.

### Moderation and terms — hosted service

| Variable | What it is |
|---|---|
| `MUNINN_HOSTED` | `1` on the hosted service (muninn.asgard-ht.eu) only. Sign-up then requires accepting the CGU, the CGV and the privacy policy of `lib/legal.ts`, and every account accepts again at its next visit when their version changes. Leave it unset on your own server: those texts are the hosted service's, and Muninn imposes no terms of its own there. |
| `MODERATION_DISCORD_WEBHOOK` | Optional. A Discord webhook address (`https://discord.com/api/webhooks/…`) told of each new report or appeal: the kind of content, the reason and a link to `/moderation`, never the content or anyone's name. Any other address is ignored. The link needs `AUTH_URL` (or `NEXTAUTH_URL`) to be set. |

Reports, blocking and the moderation page (`/moderation`, for the server's
administrators) work on any multi-user server, hosted or not: whoever runs
the server moderates it.

### Snapshots — the page archive

Optional. Off unless you configure it, and the feature stays hidden until you do.

Capturing a page means rendering it: parsing HTML, applying CSS, running
JavaScript, then rasterising. There is no shortcut — `fetch` gives you markup, not
a picture. The only realistic engine is Chromium, and Chromium is roughly **300 MB**
of container image. Bundling it would double Muninn's image for everyone,
including people who never use this.

So the renderer is chosen at runtime:

| `SCREENSHOT_MODE` | What happens |
|---|---|
| `off` *(default)* | No captures. Nothing is rendered and the UI hides the feature. |
| `http` | Muninn POSTs the URL to an external renderer and gets an image back. |
| `playwright` | Muninn launches Chromium in-process. |

#### `http` — recommended

The browser runs in its own container. Muninn's image stays small, a hung or
leaking Chromium can't take the app down with it, and you can restart, memory-cap
or remove it independently.

```yaml
services:
  muninn:
    image: muninn
    environment:
      SCREENSHOT_MODE: http
      SCREENSHOT_ENDPOINT: http://renderer:3000/screenshot
  renderer:
    image: ghcr.io/browserless/chromium
    restart: unless-stopped
```

The request body follows the Browserless `/screenshot` shape, which most
self-hostable renderers implement. `SCREENSHOT_TOKEN` is sent as a `Bearer`
header; if your renderer expects the token as a query parameter instead, just put
it in `SCREENSHOT_ENDPOINT`.

#### `playwright` — one container

```bash
npm i playwright && npx playwright install chromium
SCREENSHOT_MODE=playwright
```

Simpler in shape — no second service, no internal networking. The cost is the
image size and a browser inside your app's process tree. `playwright` is an
**optional** dependency: it is not installed by default, is imported lazily, and
produces a readable error if it's missing.

#### Using it

- **Capture** on any bookmark's page captures that URL now.
- **`npm run snapshot:all`** captures the library. Made for cron.
  `--max-age 30` (default) skips anything captured recently, `--all` ignores that,
  `--limit N` caps the batch. It prints which pages changed at the end.
- A capture **12 or more bits out of 64** from the previous one is flagged: a
  banner on the bookmark, a before/after comparison, and an amber tick on the
  timeline. The threshold isn't zero because ads and rotating hero images move a
  few bits on every load.

Captures go to the same object storage as everything else, and keys are the hash
of the bytes — an unchanged page re-captures to the object that already exists and
costs nothing.

```bash
# every night at 3am
0 3 * * * cd /srv/muninn && npm run snapshot:all >> /var/log/muninn-snapshots.log 2>&1
```

---

## 2. Database

You only need an empty PostgreSQL database:

```bash
createdb muninn
```

Muninn builds and upgrades its own schema with **migrations** (`lib/migrations`).
Pending migrations run automatically when the app first connects, so starting
a new version is the whole upgrade: no extra command, in Docker or not. They
can also be run by hand:

```bash
npm run migration:show     # what is applied, what is pending
npm run migration:run      # apply pending migrations
npm run migration:revert   # undo the last one
```

### Upgrading from a version that used `synchronize`

Earlier versions let TypeORM rewrite the schema at every start (`synchronize`),
which could drop a column, with its data, when an entity changed. That is gone.

The first migration is a **baseline**: on a database that already has its
tables it changes nothing and is only recorded as applied. For that to be true,
the database must match the last `synchronize` version, which it does if that
version ran against it at least once, as any normal deployment does.

**Back up before the first start on the new version** (see
[Backups](#5-backups)): it is the one upgrade where the schema handling itself
changes.

### Changing the schema (contributors)

1. Edit the entity in `lib/entities/`.
2. Generate the migration against a database that is up to date:
   ```bash
   npm run migration:generate -- lib/migrations/AddSomething
   ```
3. **Add the new class to `lib/migrations/index.ts`.** The app is bundled by
   Next and only runs the migrations listed there; a generated file that isn't
   listed never runs.
4. Read the generated SQL before committing it. A rename shows up as a drop
   and an add: rewrite it as `ALTER TABLE … RENAME COLUMN` or the data is lost.

Optional demo content:

```bash
npm run seed
```

---

## 3. Run it

### Development

```bash
npm install
npm run dev
```

### Docker

```bash
docker build -t muninn .
docker run -p 3000:3000 --env-file .env.local muninn
```

The image is a multi-stage build producing a Next.js standalone output. It does
not bundle PostgreSQL — point `DATABASE_URL` at your own.

### Behind a reverse proxy

Set `trustHost` is already enabled, so Muninn honours forwarded headers. Make
sure your proxy passes `X-Forwarded-Proto` and `X-Forwarded-Host`, or auth
redirects will send users to the wrong origin.

`/api/capture` refuses (403) a request from another web origin. It recognises
the bookmarklet's popup, on Muninn's own origin, by the browser's
`Sec-Fetch-Site: same-origin`, or else by comparing `Origin` with
`X-Forwarded-Host` / `Host`. If saving from the « + Muninn » window answers
« Origine refusée » in an old browser, check that your proxy passes the
original host.

Two more things for the browser extension and the bookmarklet:

- Let `OPTIONS` requests and the `Authorization` header through to
  `/api/capture` and `/api/mobile/token`, and do not add CORS headers of your
  own there: Muninn answers the extension's preflight itself, for extension
  origins only.
- Allow request bodies of 25 MB on `/api/capture` (nginx:
  `client_max_body_size 25m;`): the extension sends image bytes there.

The bookmarklet carries the server's address as seen when it was installed
(Réglages → Capture): if that address changes, install it again. The
extension is configured with the address in its options; see
`extension/README.md` to load it.

---

## 4. Migrating existing data

If you ran Muninn before object storage was wired up, images are sitting in
`public/uploads` with `/uploads/...` paths in the database.

```bash
npm run migrate:images              # dry run — prints what it would do
npm run migrate:images -- --apply   # upload and rewrite the DB
```

It handles both local files and images still hotlinked to their origin. Safe to
re-run: keys are content-addressed and migrated rows are skipped.

Then fingerprint everything for colour navigation:

```bash
npm run backfill:colors             # dry run
npm run backfill:colors -- --apply
npm run backfill:colors -- --apply --force   # recompute even if already set
```

All scripts read `.env.local` then `.env`.

Colour fingerprinting is also available in the app: the spectrum filter on
**All Bookmarks** shows an "Analyse N images" button whenever anything is
un-analysed. Reaching a shell on a deployed container is a nuisance, and images
without a fingerprint match *no* colour filter — which looks exactly like an empty
collection if nothing says otherwise.

### Image sizes: nothing to run

Each plume records the width and height of its image (`imageWidth`,
`imageHeight`), so a grid card can reserve its box before the picture arrives.
New images are measured when saved. Older plumes are measured by the server
itself, in the background: a first pass about 20 seconds after it starts, then
one every 15 minutes, two images at a time, never holding up the start. An
image that cannot be read is marked 0×0 and not tried again; one that fails for
the moment (a timeout) is retried at the next start. To do it now from a shell
(not available inside the Docker image, which needs none):

```bash
npm run backfill:dimensions   # safe to re-run
```

### Reclaiming space: `gc:storage`

Deleting a bookmark (or a snapshot, or an avatar) does not delete its file.
Files are content-addressed and shared: two bookmarks, or two accounts, that
saved the same picture point at the same bytes, so a file can only go once
*nothing* points at it. The sweep finds those files and removes them.

```bash
npm run gc:storage                  # dry run — lists every file it would delete, with the total in bytes
npm run gc:storage -- --apply       # delete them
```

It sweeps every place Muninn stores files:

- **the S3 bucket**, when one is configured (the `S3_*` block or Settings →
  Stockage, same precedence as the app), and **only under its `S3_PREFIX`**: a
  bucket shared with other applications is safe, provided Muninn has its own
  prefix. With no prefix, every key in the bucket is examined;
- **`public/uploads`**, where images land without S3;
- **the video directory**, `MUNINN_MEDIA_DIR` (`./data/media` when unset), and
  the `.upload-*` temporaries an interrupted video upload leaves behind.

A file is kept when any of these mentions it, for any account:
`bookmarks.image`, `.video`, `.favicon` (and, as a precaution, `.url`,
`.description`, `.notes`, `.icon`), `snapshots.imageUrl`, `users.avatar` and
`.bio`, every value in `settings` (the login wallpaper among them), and the
`icon` of collections, lists and lenses. The list lives in
`lib/storage-refs.ts`; a column that stores a file and is missing from it
would have its files deleted, so add it there with the column. The columns
are read in raw SQL: if one has been renamed or dropped, the sweep stops with
an error instead of deleting.

Safety margins:

- the database is read **before** the storage is listed, and files younger
  than **one hour** are never deleted (a `.upload-*` temporary: 24 hours) — the
  phone app sends a picture before it creates the bookmark;
- only files named the way Muninn names them (`<sha256>.<ext>`) can be
  deleted; anything else (`public/uploads/demo`, another application's keys)
  is counted as "nom non reconnu" and left alone;
- a file whose sha256 appears anywhere in the database, even under another
  address (a public base URL that changed, a different prefix), is kept and
  reported.

Run it with the same environment as the app (`DATABASE_URL`, `S3_*`,
`MUNINN_MEDIA_DIR`) and from the app's directory, since `public/uploads` is
resolved from the working directory. A nightly cron after the snapshot run is
reasonable; always look at a dry run first on a new installation.

---

## 5. Backups

Two things to back up, and they are independent:

1. **The database** — every bookmark, tag, collection, setting and fingerprint.
   `pg_dump` is sufficient.
2. **The object storage bucket** — the image bytes. The database holds only URLs.

Restoring one without the other gives you either a collection of broken images
or an orphaned pile of files.

---

## Troubleshooting

**Images stopped appearing after a redeploy.** You are on local-disk fallback.
Set the `S3_*` block and run `npm run migrate:images -- --apply`.

**Uploads log `S3 upload failed` then fall back to disk.** Credentials, bucket
name, or reachability. The logged error message is the raw S3 response — read it.

**Colours filter returns nothing.** The fingerprints aren't computed. Run
`npm run backfill:colors -- --apply`.

**« Le paiement est indisponible pour le moment. »** Checkout could not start:
the server log says why. Usually the prices are missing (`npm run
stripe:setup` not run with this key, or run in test mode while the server has
a live key).

**The NSFW filter appears to do nothing.** Nothing is marked NSFW yet. Settings →
Filtre NSFW, then click tags and/or whole collections to flag them.

**The NSFW toggle is greyed out with a padlock.** A scheduled lens is forcing it.
Hover for the lens name; edit or delete it under Lentilles.

**"Capturer" is disabled.** `SCREENSHOT_MODE` isn't configured — see
[Snapshots](#snapshots--the-page-archive). The button's tooltip says which part is
missing.

**Images load at first, then start failing on R2.** You're serving through
`r2.dev`, which is rate-limited. Put a Cloudflare custom domain in front and point
`S3_PUBLIC_BASE_URL` at it.

**Login redirects in a loop behind a proxy.** Forwarded headers aren't reaching
the app; check `X-Forwarded-Proto`.
