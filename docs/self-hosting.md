# Self-hosting

Muninn needs two things: a PostgreSQL database and somewhere to run Node.js.
The repository ships a `docker-compose.yml` that provides both from
ready-made images, and guides for the usual places to run it. The Muninn
image, `ghcr.io/hfragm/muninn`, is published for `linux/amd64` and
`linux/arm64`: installing and updating download it, nothing is compiled.

Running your own server costs nothing and limits nothing: no plan, no quota,
no payment. The billing code exists for the hosted service and stays off
unless you configure Stripe yourself (see [what not to set](#what-not-to-set-on-your-own-server)).

---

## Pick a guide

| Where | Guide | Tested by the maintainers |
|---|---|---|
| Linux server (Debian, Ubuntu…) with Docker Compose, HTTPS with Caddy, nginx or Traefik | [install/docker-linux.md](install/docker-linux.md) | yes: build, start, sign-in over HTTP and HTTPS (Caddy, Traefik, nginx), backup and restore |
| Without Docker: Node.js 22 + PostgreSQL + systemd | [install/manual.md](install/manual.md) | yes: build, standalone server, migrations, sign-in, maintenance scripts |
| Dokploy | [install/dokploy.md](install/dokploy.md) | settings checked against the image; not run on Dokploy |
| Coolify | [install/coolify.md](install/coolify.md) | settings checked against the image; not run on Coolify |
| Synology (Container Manager), Unraid | [install/nas.md](install/nas.md) | not run on a NAS |
| Raspberry Pi and other ARM64 boards | [install/raspberry-pi.md](install/raspberry-pi.md) | ARM64 dependencies checked; the arm64 image not run on Pi hardware |
| macOS and Windows (Docker Desktop) | [install/desktop.md](install/desktop.md) | commands checked on Linux; not run on macOS or Windows |

Every setting is described in the [configuration reference](configuration.md).

### Quick start

```bash
mkdir muninn && cd muninn
curl -fsSLO https://raw.githubusercontent.com/hfragm/Muninn/main/docker-compose.yml
curl -fsSL -o .env https://raw.githubusercontent.com/hfragm/Muninn/main/.env.docker.example
nano .env                        # set POSTGRES_PASSWORD, AUTH_SECRET, MUNINN_EMAIL, MUNINN_PASSWORD
docker compose up -d             # then open http://localhost:3000
```

Update with `docker compose pull && docker compose up -d`. To stay on a
release, set `MUNINN_VERSION=0.5.6` in `.env`. To run a modified version,
build the image from a clone: see
[building the image yourself](install/docker-linux.md#building-the-image-yourself).

### What runs

| Piece | Docker Compose | Without Docker |
|---|---|---|
| Muninn (Next.js standalone server, port 3000) | service `muninn`, image `ghcr.io/hfragm/muninn` (built from the `Dockerfile`), runs as the unprivileged `node` user | `node server.js` under systemd |
| PostgreSQL 16 | service `db`, volume `db` | your PostgreSQL 13+ |
| Images and favicons | volume `uploads` → `/app/public/uploads`, or your S3 bucket | `public/uploads`, or S3 |
| Videos from the phone app | volume `media` → `/data/media` (`MUNINN_MEDIA_DIR`) | `MUNINN_MEDIA_DIR` |
| Grid thumbnails (cache) | volume `thumbs` → `/app/.next/cache/thumbs` | `MUNINN_THUMBS_DIR` |

The image's entrypoint starts as root only long enough to give those three
folders to the `node` user (uid 1000), then drops privileges. Bind-mounted
host folders work too: they are handed over the same way at each start.

---

## Accounts

### One account or several

| `MUNINN_MODE` | Who can sign in |
|---|---|
| `single` *(default)* | The administrator only. There is no sign-up page. |
| `multi` | Anyone who can reach the server creates an account at `/register` (must confirm being an adult). The administrator stays administrator. |

Each account has its own collection. On a multi-account server, people can
befriend each other and share lists and plumes; reports, blocking and the
moderation page (`/moderation`, for administrators) work on any multi-account
server: whoever runs the server moderates it. Opening sign-ups on a server
reachable from the internet makes you the host of what people put there.

You can switch from `single` to `multi` (or back) at any time by changing the
variable and restarting; existing accounts are kept.

### The administrator account

`MUNINN_EMAIL` and `MUNINN_PASSWORD` create the first account, with the
`admin` role:

- at the first start on an empty database, when the migrations run (they
  run at the first request: the container's health check makes one within
  seconds);
- or, if those variables were missing then, at the first sign-in with them,
  as long as no administrator exists.

The password is stored as a scrypt hash in the `users` table. **From then on
the database is what counts**: `MUNINN_PASSWORD` is never read again for an
account that exists, at start or at sign-in. So:

- an install whose administrator was created from the variables keeps
  signing in with that password, as long as nobody changes it;
- a password changed in **Réglages → Mot de passe** survives every restart
  and redeploy, even with the old `MUNINN_PASSWORD` still in the
  environment, which then no longer works;
- changing `MUNINN_PASSWORD` or `MUNINN_EMAIL` later changes nothing.

You can remove `MUNINN_PASSWORD` from the environment once the account
exists (keep `MUNINN_EMAIL`: it costs nothing and the compose file requires
it). The only time the variables count again is a database with no
administrator at all: the first sign-in with them creates one.

Usernames are taken from the part of the e-mail before `@`.

#### Changing a password

Every account changes its own in **Réglages → Mot de passe** on the site,
or **Compte → Mot de passe** in the app: the current password, then the new
one twice (10 characters at least, as at sign-up). Wrong current passwords
count against the same limit as the sign-in form. Once changed, every other
session is signed out: other browsers, the phone app on other devices and
the browser extension must sign in again; the browser or phone that made the
change stays signed in. The account gets a notification « Ton mot de passe a
été changé ».

#### Resetting a forgotten password

Muninn sends no e-mail, so there is no reset link: « Mot de passe oublié ? »
on the sign-in screens tells people to ask their server's administrator
(on the hosted service, the support address).

The administrator, signed in on the site, opens **Modération**, finds the
account under **Mots de passe** (by username or e-mail) and chooses
**Mot de passe temporaire**. The server draws one (shown once: pass it on by
a channel you trust), signs the account out everywhere, and at its next
sign-in, on the site or in the app, the account must choose its own
password before anything else. Each reset is recorded in the journal below
it (who, for whom, when; never the password) and in the server log
(`[accounts] temporary password set for @…`).

An administrator cannot reset their own account that way. Signed in, change
it in the settings.

#### Last resort: the administrator's own password, by SQL

If the administrator itself is locked out, and there is no other
administrator, write a new hash into the database. With Docker Compose:

```bash
HASH=$(docker compose exec -T muninn node -e 'const c=require("crypto"),s=c.randomBytes(16),k=c.scryptSync(process.argv[1].normalize("NFKC"),s,64,{N:16384,r:8,p:1,maxmem:67108864});console.log(["scrypt",16384,s.toString("base64"),k.toString("base64")].join("$"))' 'the new password')
echo "UPDATE users SET \"passwordHash\" = '$HASH' WHERE email = 'you@example.com';" \
  | docker compose exec -T db psql -U muninn -d muninn
```

`UPDATE 1` means done; sign in with the new password. Without Docker, run
the same `node -e …` with your Node and the `UPDATE` with `psql`. Sessions
already open stay open: change the password once more from the settings to
sign them all out. An account locked by too many attempts unlocks by itself
after the wait shown.

### What not to set on your own server

Some variables exist for the hosted service only. Leave them unset:

- `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `STRIPE_AUTOMATIC_TAX`: they
  turn on billing (a 100-plume free plan and a paid subscription). Unset, no
  limit exists and no payment is ever mentioned.
- `MUNINN_HOSTED`: makes every account accept the hosted service's terms of
  use, terms of sale and privacy policy. Those texts describe the hosted
  service and name its operator; they do not apply to your server, and
  Muninn imposes no terms of its own.
- `BETA_MODE`: only meaningful with billing.

The public showcase page that signed-out visitors see at `/` describes the
project, including the hosted offer. Visitors of a `single` server only get
a sign-in button.

---

## Object storage (S3)

**Optional.** Without it, images and favicons are written to `public/uploads`,
which the compose file keeps in the `uploads` volume: that is fine for a
personal server, as long as you back the volume up.

A bucket is worth it when you want the images off the server's disk, served
by a CDN, or shared by several app instances. Muninn downloads every preview
image and favicon and stores the bytes itself; that is what makes the
collection survive the source sites going away.

> Without Docker volumes (a container with no volume on `public/uploads`),
> local images are **destroyed at every update**. Mount the volume or use a
> bucket.

### Which provider

Any S3-compatible service works. Verified against **MinIO**; Garage, Ceph RGW,
Backblaze B2 and AWS S3 all speak the same API.

**Cloudflare R2** is a good hosted choice because it charges **nothing for
egress**: Muninn serves every image straight from the bucket to the browser,
so this is a read-heavy workload. Serve the bucket through a Cloudflare
custom domain, not the `r2.dev` subdomain, which is rate-limited and not for
production.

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

### A self-hosted bucket

Garage, SeaweedFS, Ceph RGW or MinIO can run next to Muninn. Whatever you
pick, Muninn needs:

- an S3 API endpoint it can reach (`S3_ENDPOINT`; a private address such as
  `http://garage:3900` on the compose network is fine);
- a bucket and a key with read and write access to it;
- an address **browsers** can load the objects from without credentials
  (`S3_PUBLIC_BASE_URL`): an anonymous-read bucket policy, or the server's
  static website feature, behind your HTTPS proxy.

Follow the storage server's own documentation for those three steps. Note
that MinIO no longer publishes its community server image on Docker Hub; if
you use MinIO, build or source the image yourself. If you would rather not
run a storage server at all, the `uploads` volume does the same job on a
single machine.

### Two ways to configure it

- **Environment** (recommended): the `S3_*` variables. All four of
  `S3_ENDPOINT`, `S3_BUCKET`, `S3_ACCESS_KEY_ID` and `S3_SECRET_ACCESS_KEY`
  must be present, or the block is ignored.
- **In the app**: leave them unset and go to **Réglages → Stockage**, fill in
  the same fields, **Tester la connexion**, then **Enregistrer**. Stored in
  the `settings` table. The test writes, re-reads and deletes a small object.
  The secret is never sent back to the browser.

**Environment wins.** If the `S3_*` block is complete, the form is read-only.

| Variable | Notes |
|---|---|
| `S3_ENDPOINT` | API base URL. Include the port for MinIO. |
| `S3_BUCKET` | Bucket name |
| `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY` | Credentials |
| `S3_REGION` | Defaults to `us-east-1`. MinIO ignores it but the SDK requires one. |
| `S3_PUBLIC_BASE_URL` | Public URL images are served from, including the bucket name if your proxy exposes it that way. Defaults to `<S3_ENDPOINT>/<S3_BUCKET>`. |
| `S3_PREFIX` | Key prefix inside the bucket. Optional; give one if the bucket is shared. |
| `S3_FORCE_PATH_STYLE` | `true` (default) for MinIO and most self-hosted gateways, `false` for AWS S3. |

**The bucket must serve objects publicly** at `S3_PUBLIC_BASE_URL`: the
browser loads images straight from it. Muninn does not proxy them and does
not sign URLs (only the grid's thumbnails are made and served by the
server). Image URLs are unguessable (sha256 of the content) but not
authenticated.

### Moving existing images to the bucket

Images saved before the bucket was configured stay in `public/uploads` with
`/uploads/...` paths in the database. Move them:

```bash
npm run migrate:images              # dry run — prints what it would do
npm run migrate:images -- --apply   # upload and rewrite the database
```

It also uploads images still hotlinked to their origin. Safe to re-run. With
Docker, run it as shown in [maintenance scripts](#maintenance-scripts).

---

## Videos

Videos taken with the phone app are **not** sent to the bucket: they are
kept on the server's disk, in `MUNINN_MEDIA_DIR` (`/data/media` in the
image, the `media` volume in the compose file, `./data/media` with `npm run
dev`). A single video can be up to 2 GB: your reverse proxy must accept
bodies that large on `/api/upload/video`.

They are served back from `/media/<hash>.<ext>` with byte ranges, so players
can seek. Like the images, the names are sha256 hashes of the content and
are not behind the sign-in: anyone with the exact link can play the file.

## Grid thumbnails

The home grid does not download originals: each card asks `/api/thumb` for a
webp at the width it draws (320 to 1280 px). Thumbnails are made on first
request with sharp, from the file on disk or from the bucket **through the
S3 API** (so a MinIO on a private address works), then kept on disk in
`MUNINN_THUMBS_DIR` (`/app/.next/cache/thumbs` in the image, the `thumbs`
volume in the compose file).

It is a cache: delete it whenever you like and thumbnails are made again as
the grid asks for them. Count roughly 20–150 KB per image and per width
actually requested. `/api/thumb` answers signed-in requests only, and only
for files this server stored.

---

## Snapshots — the page archive

Optional. Off unless you configure it, and the feature stays hidden until you
do.

Capturing a page means rendering it, and the only realistic engine is
Chromium, roughly **300 MB** of container image. Bundling it would double
Muninn's image for everyone, so the renderer is chosen at runtime:

| `SCREENSHOT_MODE` | What happens |
|---|---|
| `off` *(default)* | No captures. The UI hides the feature. |
| `http` | Muninn POSTs the URL to an external renderer and gets an image back. |
| `playwright` | Muninn launches Chromium in-process. |

### `http` — recommended

The browser runs in its own container: a hung or leaking Chromium cannot
take the app down. Add it to `docker-compose.override.yml`:

```yaml
services:
  renderer:
    image: ghcr.io/browserless/chromium
    restart: unless-stopped
```

and to `.env`:

```bash
SCREENSHOT_MODE=http
SCREENSHOT_ENDPOINT=http://renderer:3000/screenshot
```

The request body follows the Browserless `/screenshot` shape, which most
self-hostable renderers implement. `SCREENSHOT_TOKEN` is sent as a `Bearer`
header; if your renderer expects the token as a query parameter, put it in
`SCREENSHOT_ENDPOINT`.

### `playwright` — one process

Without Docker only (the image does not include Chromium):

```bash
npm i playwright && npx playwright install --with-deps chromium
SCREENSHOT_MODE=playwright
```

`playwright` is imported lazily and produces a readable error if it is
missing.

### Using it

- **Capture** on any bookmark's page captures that URL now.
- **`npm run snapshot:all`** captures the library; made for cron.
  `--max-age 30` (default) skips anything captured recently, `--all` ignores
  that, `--limit N` caps the batch. It exits cleanly when snapshots aren't
  configured.
- A capture **12 or more bits out of 64** from the previous one is flagged:
  a banner on the bookmark, a before/after comparison, and an amber tick on
  the timeline.

Captures go to the same storage as everything else, under content-addressed
keys: an unchanged page re-captures to the object that already exists.

---

## Phone app and browser extension

Both are clients of your server: they sign in with an account of your
server and use the same API.

### Android app

1. Install the APK from the
   [latest release](https://github.com/hfragm/Muninn/releases/latest)
   (allow installs from your browser when Android asks).
2. On the sign-in screen, choose your own server and enter its address:
   `https://muninn.example.com`, or `http://192.168.x.y:3000` on your home
   network.
3. Sign in with your account.

Plain `http://` works on a local network; use `https://` for anything
reachable from outside, since the password and the session token travel
with every request. To build the app yourself, see
[mobile/README.md](../mobile/README.md).

To offer the APK on your own server's showcase page, set `MUNINN_APK_URL`
(an `https://` address) and `MUNINN_APK_VERSION`, or put the file in
`public/download/` and set `MUNINN_APK` to its name.

### Browser extension (Chrome, Edge, Brave, Firefox)

Load it from the [`extension/`](../extension/README.md) folder (developer
mode), then in its options enter your server's address and sign in. In
Muninn, **Réglages → Enregistrer depuis le navigateur** shows the exact
address to use. The same page installs the **bookmarklet**, which needs no
extension.

Your reverse proxy must let the extension's requests through: `OPTIONS`
preflights and the `Authorization` header on `/api/capture` and
`/api/mobile/token`, bodies up to 25 MB on `/api/capture`, and no CORS
headers of its own there.

---

## Backups

Three things to back up, and they are independent:

1. **The database**: every bookmark, tag, collection, account, setting and
   fingerprint. `pg_dump` is enough and needs no downtime.
2. **The images**: the `uploads` volume, or your S3 bucket. The database
   holds only their addresses.
3. **The videos**: the `media` volume.

The `thumbs` volume is a cache and needs no backup. Restoring the database
without the files gives broken images; the files without the database are
an orphaned pile.

### Backing up (Docker Compose)

From the folder with `docker-compose.yml` (volume names are prefixed with
the project name, `muninn`):

```bash
mkdir -p backups
docker compose exec -T db sh -c 'pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Fc' > backups/muninn-db.dump
for v in uploads media; do
  docker run --rm -v muninn_$v:/data:ro -v "$PWD/backups":/backup alpine \
    tar czf /backup/muninn-$v.tar.gz -C /data .
done
```

Run it from cron (e.g. nightly), copy `backups/` off the machine, and keep
several generations.

### Restoring (Docker Compose)

Onto a fresh installation (same `.env`, no data yet), with the three files
in `backups/` next to `docker-compose.yml`:

```bash
docker compose create                       # creates the containers and empty volumes
for v in uploads media; do
  docker run --rm -v muninn_$v:/data -v "$PWD/backups":/backup:ro alpine \
    tar xzf /backup/muninn-$v.tar.gz -C /data
done
docker compose up -d --wait db
docker compose exec -T db sh -c 'pg_restore -U "$POSTGRES_USER" -d "$POSTGRES_DB" --clean --if-exists --no-owner' < backups/muninn-db.dump
docker compose up -d
```

Restore the database **before** Muninn's first start on the new install
(`docker compose create` does not start it). The `POSTGRES_PASSWORD` of the
new `.env` is the one that counts: the dump does not carry it.

### Without Docker

```bash
pg_dump -Fc -d "$DATABASE_URL" > muninn-db.dump
tar czf muninn-files.tar.gz -C /var/lib/muninn uploads media
# restore:
pg_restore --clean --if-exists --no-owner -d "$DATABASE_URL" muninn-db.dump
tar xzf muninn-files.tar.gz -C /var/lib/muninn && chown -R muninn:muninn /var/lib/muninn
```

---

## Updates

Muninn builds and upgrades its own schema with **migrations**
(`lib/migrations`). Pending migrations run automatically when the app first
connects to the database after a start, so starting a new version is the
whole upgrade: no extra command, with Docker or without.

1. Read the [CHANGELOG](../CHANGELOG.md) for the versions you skip.
2. Back up (see above).
3. Get the new version: `docker compose pull && docker compose up -d` with
   Docker (with `MUNINN_VERSION` set, change it first; if you build the image
   yourself, `git pull && docker compose up -d --build`);
   [rebuild and reinstall](install/manual.md#updating) without.
4. Check `docker compose ps` (healthy) and sign in.

Migrations can also be inspected or run by hand from a checkout:

```bash
npm run migration:show     # what is applied, what is pending
npm run migration:run      # apply pending migrations
npm run migration:revert   # undo the last one
```

Each migration runs in its own transaction: one that fails rolls back alone
and stops the start, with the error in the logs.

### Upgrading from a version that used `synchronize`

Earlier versions let TypeORM rewrite the schema at every start
(`synchronize`). That is gone. The first migration is a **baseline**: on a
database that already has its tables it changes nothing and is only recorded
as applied. **Back up before the first start on a migration-based version.**

---

## Maintenance scripts

`npm run` scripts in `scripts/`, run from a checkout with the server's
environment. They read `.env.local`, then `.env`, then the environment. All
are dry runs unless given `--apply`, and safe to re-run.

| Command | What it does |
|---|---|
| `npm run gc:storage` | Lists (`-- --apply`: deletes) stored files nothing points at any more: S3 under `S3_PREFIX`, `public/uploads`, the video folder. |
| `npm run migrate:images` | Moves local and hotlinked images into the S3 bucket. |
| `npm run backfill:colors` | Computes colour fingerprints of older images (also offered in the app). |
| `npm run backfill:dimensions` | Measures older images now (the server also does it by itself in the background). |
| `npm run snapshot:all` | Captures pages for the archive; for cron. |
| `npm run migration:show` | Lists applied and pending migrations. |
| `npm run seed` | Demo content, for a development database. |

### With Docker

The image contains only the built server, not these scripts. Run them in a
one-off Node container attached to the stack's network, with the source
checkout and the volumes mounted:

```bash
docker run --rm -it --network muninn_default \
  -v "$PWD":/src -w /src \
  -v muninn_uploads:/src/public/uploads -v muninn_media:/data/media \
  -e MUNINN_MEDIA_DIR=/data/media \
  -e DATABASE_URL="postgres://muninn:$(grep ^POSTGRES_PASSWORD= .env | cut -d= -f2)@db:5432/muninn" \
  node:22-alpine sh -c 'npm ci && npm run gc:storage'
```

Replace `gc:storage` with the script you need (and add `-- --apply` after
looking at the dry run). `npm ci` installs the dependencies into the
checkout's `node_modules` the first time.

### `gc:storage` in detail

### Bookmarks from a browser: Réglages → Importer / exporter

A browser's bookmark file (the `.html` Chrome, Firefox, Safari, Edge,
Pinboard or Raindrop export) is imported from Réglages on the site or Plus in
the app, after a preview; nothing to run. The plumes arrive at once with the
file's titles, dates, tags and folders; their pages (image, description,
icon) are read afterwards by the server, in the background: two pages at a
time for the whole server, one every two seconds per site, so 5,000 links
take about an hour. The queue is a table (`import_queue`): a restart resumes
it. Each account sees the progress and can stop it. The same screens export
the plumes as such a file. Behind a reverse proxy, allow request bodies of
10 MB on `/api/account/import` and `/api/account/import/preview` (nginx:
`client_max_body_size 10m;`).

Deleting a bookmark (or a snapshot, or an avatar) does not delete its file:
files are content-addressed and shared between bookmarks and accounts, so a
file can only go once *nothing* points at it. The sweep finds those files.

A file is kept when any of these mentions it, for any account:
`bookmarks.image`, `.video`, `.favicon` (and, as a precaution, `.url`,
`.description`, `.notes`, `.icon`), `snapshots.imageUrl`, `users.avatar` and
`.bio`, every value in `settings`, and the `icon` of collections, lists and
lenses (the list lives in `lib/storage-refs.ts`). Safety margins: the
database is read **before** the storage is listed, files younger than one
hour are never deleted, only files named the way Muninn names them
(`<sha256>.<ext>`) can be deleted, and a file whose hash appears anywhere in
the database is kept.

### Image sizes: nothing to run

Each plume records the width and height of its image so a grid card can
reserve its box. New images are measured when saved; older plumes are
measured by the server itself in the background (a first pass about 20
seconds after start, then every 15 minutes).

---

## Payment — hosted service only (off by default)

A server you install yourself **never asks anyone to pay and never limits
anything**. Billing exists for the hosted service and stays off on every
server where `STRIPE_SECRET_KEY` is not set: no limit, no subscription page,
no mention of payment in the site or the app. There is nothing to do to keep
it off.

The rest of this section is for an operator who deliberately wants to sell
accounts on their own instance. `BETA_MODE` wins over everything: while it
is on, nothing is limited and nothing is charged, even with Stripe
configured.

What it does once on (`STRIPE_SECRET_KEY` set, `BETA_MODE` off):

- **Free plan**: up to 100 plumes per account. Past that, without a
  subscription, the account can still read, search, edit, file, export and
  delete everything; only creating plumes is refused (HTTP 402). Nothing is
  ever deleted.
- **Subscription**: 2,99 € a month or 29,99 € a year, tax included, through
  Stripe Checkout; the Stripe customer portal handles the card, plan
  changes, cancellation and invoices. A subscription counts while Stripe
  says `active`, `trialing` or `past_due`.
- **Administrators** (role `admin`) are never limited.
- **Accounts from before**: the first time the server runs with billing on
  and the beta off, every existing account gets 30 days without limit.
- **Prices** are shown on the website only, never in the phone app.

To switch it on:

1. In the Stripe dashboard, take a secret key (or a restricted key with
   write access to Customers, Checkout Sessions, Customer portal, Products,
   Prices and Subscriptions, read access to Tax settings and Invoices).
   Start in test mode.
2. Set `STRIPE_SECRET_KEY` and run `npm run stripe:setup` once. It creates,
   or finds again by lookup key, the product, its two EUR prices (lookup keys
   `muninn_cloud_monthly` and `muninn_cloud_yearly`) and a customer portal
   configuration. `SITE_URL` gives the portal its links to your terms and
   privacy policy. Re-running it only creates what is missing.
3. Add a webhook endpoint in Stripe pointing at
   `https://<your host>/api/stripe/webhook`, with these events:
   `checkout.session.completed`, `checkout.session.async_payment_succeeded`,
   `checkout.session.async_payment_failed`, `customer.subscription.created`,
   `customer.subscription.updated`, `customer.subscription.deleted`,
   `customer.subscription.paused`, `customer.subscription.resumed`,
   `invoice.paid`, `invoice.payment_failed`, `customer.deleted`. Put its
   signing secret in `STRIPE_WEBHOOK_SECRET`.
4. Turn `BETA_MODE` off when you are ready to charge.

You then also need terms of your own: the texts in `lib/legal.ts` and the
`MUNINN_HOSTED` switch are written for the hosted service and its operator.

Security, in short: no card data ever reaches the server (payment happens on
Stripe's pages); returning from Checkout grants nothing by itself (the
subscription is read from Stripe's API server side, or set by a signed
webhook); the webhook refuses any body whose signature does not match or is
older than five minutes, and handles each event id once; the keys stay in
the environment and are never logged. Serve the site over HTTPS only and
pass `/api/stripe/webhook` through untouched.

---

## Troubleshooting

### Where the logs are

```bash
docker compose logs -f muninn     # the app
docker compose logs db            # PostgreSQL
docker compose ps                 # health of each service
journalctl -u muninn -f           # without Docker
```

`/api/health` answers `{"ok":true}` (200) when the app runs **and** the
database answers, `{"ok":false}` (503) otherwise. It needs no session.

### Common problems

**`required variable … is missing a value`** when starting Compose. A
required setting is empty in `.env`; the message names it.

**The app never becomes healthy; the log shows `password authentication
failed`.** `POSTGRES_PASSWORD` was changed after the database volume was
created: PostgreSQL reads it only at the first start. Put the old one back,
or change the password inside PostgreSQL (`ALTER USER muninn PASSWORD
'…';`).

**The log shows `MissingSecret`.** No secret is set, or `AUTH_SECRET` is
set to an empty string (which hides `NEXTAUTH_SECRET`).

**`[auth] No account exists and MUNINN_EMAIL / MUNINN_PASSWORD are not set`.**
Nobody can sign in: set both and restart, then sign in with them.

**Sign-in seems to work, then you land on the sign-in page again.** The
address in the browser and the one Muninn sees differ: set `AUTH_URL` to the
exact public address (scheme, host, no trailing slash) and make sure the
proxy passes `X-Forwarded-Proto`. Changing `AUTH_SECRET` also signs everyone
out once.

**The password is right but refused.** `MUNINN_PASSWORD` only creates the
account; once it exists, the stored hash counts, and a password changed in
the settings replaces the variable's for good. See
[resetting a password](#resetting-a-forgotten-password). Several wrong
attempts also lock the account for a while.

**`could not chown /app/public/uploads` at start, then upload errors.** The
container cannot change the owner of a bind-mounted folder (some network
shares, rootless Docker, NFS with root squash). Give the folder to uid 1000
on the host (`sudo chown -R 1000:1000 <folder>`) or use a named volume.

**`docker compose pull` fails with `denied` or `unauthorized`.** The image
is public and needs no account. Old credentials for `ghcr.io` get in the
way: `docker logout ghcr.io`, then pull again.

**`no matching manifest for linux/arm/v7`.** The system is 32-bit: the image
exists for `linux/amd64` and `linux/arm64` only. Install a 64-bit system (see
[the Raspberry Pi guide](install/raspberry-pi.md)).

**When building the image yourself, it stops at `npm ci` or at the fonts.** The build needs
internet access to the npm registry and to Google Fonts (the fonts are
downloaded once and served by Muninn itself). A one-off network error at the
fonts step fails the build: run it again. `exit code: 137` means the build
ran out of memory: give it 2 GB (swap on a small machine).

**`exec /usr/local/bin/docker-entrypoint.sh: no such file or directory`.**
Only with an image built from a Windows checkout: it has Windows line endings. Run `git config core.autocrlf input`,
delete the folder and clone again (see [the desktop guide](install/desktop.md#windows)).

**`Bind for 0.0.0.0:3000 failed: port is already allocated`.** Another
service uses the port: set `MUNINN_PORT` to a free one.

**A file starting with `._` breaks a tool.** macOS writes these on exFAT or
FAT drives. `npm run clean` removes them; they are ignored by git and by the
image build.

**Images stopped appearing after a redeploy.** The images were in a
container without a volume on `/app/public/uploads`. Mount one (the compose
file does), or set up S3. Those already lost can be fetched again
from their pages: Réglages → Infos des plumes → Tout recharger.

**Uploads log `S3 upload failed` then fall back to disk.** Credentials,
bucket name, or reachability. The logged message is the raw S3 response.

**Images load at first, then start failing on R2.** You are serving through
`r2.dev`, which is rate-limited. Put a custom domain in front and point
`S3_PUBLIC_BASE_URL` at it.

**Large videos fail to upload.** The reverse proxy's body-size limit or
timeout: allow 2 GB and long reads on `/api/upload/video`.

**"Origine refusée" when saving from the « + Muninn » window.** The proxy
does not pass the original host: check `X-Forwarded-Host` / `Host`.

**The extension says it cannot reach the server.** Check the address in its
options (scheme included), and that the proxy lets `OPTIONS` and the
`Authorization` header through on `/api/capture` and `/api/mobile/token`.

**The colour filter returns nothing.** The fingerprints aren't computed: use
the "Analyse N images" button in the colour strip, or `npm run
backfill:colors -- --apply`.

**The NSFW filter appears to do nothing.** Nothing is marked NSFW yet.
Réglages → Filtre NSFW, then flag tags or whole collections. Greyed out with
a padlock: a scheduled lens is forcing it.

**"Capturer" is disabled.** `SCREENSHOT_MODE` isn't configured — see
[snapshots](#snapshots--the-page-archive).
