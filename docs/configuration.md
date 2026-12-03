# Configuration reference

Every environment variable Muninn reads, taken from the code
(`git grep process.env`). Where a variable is read is given so you can check
the behaviour yourself.

- **With Docker Compose**, put them in `.env` next to `docker-compose.yml`
  (template: [`.env.docker.example`](../.env.docker.example)). The compose file
  builds `DATABASE_URL` and the two secret names for you, and passes the
  variables to the published image.
- **Without Docker**, put them in `.env.local` (template:
  [`.env.example`](../.env.example)) or in the service's environment. `next
  start`, `npm run dev` and the maintenance scripts read `.env.local`, then
  `.env`.

A value that is set but empty counts as unset everywhere, except for the two
secrets (see below).

---

## Required

| Variable | Role | Example |
|---|---|---|
| `DATABASE_URL` | PostgreSQL connection string (`lib/db.ts`). The database must exist and the user must be allowed to create tables and the `uuid-ossp` extension (owning the database is enough on PostgreSQL 13+). Set by `docker-compose.yml` from `POSTGRES_*`. | `postgres://muninn:secret@localhost:5432/muninn` |
| `AUTH_SECRET` | Signs and encrypts the session cookie and the phone/extension tokens (`auth.ts`, `lib/mobile-token.ts`, `proxy.ts`). Generate with `openssl rand -base64 32`. Changing it signs everyone out. | *(32 random bytes, base64)* |
| `NEXTAUTH_SECRET` | Older name of the same secret, still accepted. Set **one** of the two, never one of them to an empty string: an empty `AUTH_SECRET` hides `NEXTAUTH_SECRET`. The compose file sets both from `AUTH_SECRET`. | |
| `MUNINN_EMAIL` | E-mail of the administrator account created on first start (`lib/accounts.ts`, migration `Accounts`). | `you@example.com` |
| `MUNINN_PASSWORD` | Its initial password. Only used to create the account; afterwards the hash in the database is what counts, so a password changed in **Réglages → Mot de passe** survives restarts with this variable still set. See [the administrator account](self-hosting.md#the-administrator-account). | |

## Server and accounts

| Variable | Role | Default | Example |
|---|---|---|---|
| `AUTH_URL` | Public address of the site, no trailing slash. Sign-in redirects and links in moderation alerts are built from it; without it, from the `Host` / `X-Forwarded-*` headers. Set it once Muninn is behind HTTPS. | unset | `https://muninn.example.com` |
| `NEXTAUTH_URL` | Older name of `AUTH_URL`, still accepted. | unset | |
| `MUNINN_MODE` | `single`: only the administrator, no sign-up. `multi`: anyone who reaches the server can create an account at `/register` (`lib/accounts.ts`). | `single` | `multi` |
| `PORT` | Port the server listens on (`next start`, the standalone `server.js`). | `3000` | `8080` |
| `HOSTNAME` | Interface the standalone server binds to. The Docker image sets `0.0.0.0`. | `localhost` *(standalone)* | `0.0.0.0` |
| `NEXT_PUBLIC_SOURCE_URL` | Your repository, shown as the source code link of the sidebar and the showcase page (`components/Sidebar.tsx`). **Read at build time**: it only counts when you build the image yourself (Docker build argument of the same name, see the `build:` lines of `docker-compose.yml`); the published image links to the upstream repository. | the upstream repository | `https://github.com/you/muninn` |

## Files on disk

| Variable | Role | Default |
|---|---|---|
| `MUNINN_MEDIA_DIR` | Where videos sent from the phone app are kept (`lib/media.ts`). Must be persistent. | `./data/media`; `/data/media` in the Docker image |
| `MUNINN_THUMBS_DIR` | Cache of the grid's thumbnails (`lib/thumbs.ts`). Safe to delete. | `./.next/cache/thumbs`; `/app/.next/cache/thumbs` in the image |

Images and favicons go to the S3 bucket when one is configured, otherwise to
`public/uploads` under the app's directory (`/app/public/uploads` in the
image). Neither path is configurable; mount a volume there.

## Object storage (S3-compatible, optional)

All four of `S3_ENDPOINT`, `S3_BUCKET`, `S3_ACCESS_KEY_ID` and
`S3_SECRET_ACCESS_KEY` must be set, or the block is ignored and the settings
saved in the app (Réglages → Stockage) apply, or else local disk
(`lib/storage.ts`). When the block is complete, the form in the app is
read-only. Details: [object storage](self-hosting.md#object-storage-s3).

| Variable | Role | Default | Example |
|---|---|---|---|
| `S3_ENDPOINT` | API base URL, with the port for MinIO. | — | `https://s3.example.com` |
| `S3_BUCKET` | Bucket name. | — | `muninn` |
| `S3_ACCESS_KEY_ID` | Access key. | — | |
| `S3_SECRET_ACCESS_KEY` | Secret key. | — | |
| `S3_REGION` | Region. MinIO ignores it but the SDK needs one. | `us-east-1` | `auto` (Cloudflare R2) |
| `S3_PUBLIC_BASE_URL` | Address browsers load images from. | `<S3_ENDPOINT>/<S3_BUCKET>` | `https://cdn.example.com` |
| `S3_PREFIX` | Key prefix inside the bucket. Give one if the bucket is shared: `gc:storage` only sweeps under it. | none | `muninn` |
| `S3_FORCE_PATH_STYLE` | `false` for AWS-style virtual-hosted buckets; anything else means path style (MinIO, Garage, R2…). | `true` | `false` |

## Page archive (optional)

`lib/screenshot.ts`. Details: [snapshots](self-hosting.md#snapshots--the-page-archive).

| Variable | Role | Default | Example |
|---|---|---|---|
| `SCREENSHOT_MODE` | `off`, `http` (an external renderer) or `playwright` (Chromium in the app's process; needs Playwright installed). `http` without an endpoint counts as `off`. | `off` | `http` |
| `SCREENSHOT_ENDPOINT` | The renderer's `/screenshot` URL (Browserless API). | — | `http://renderer:3000/screenshot` |
| `SCREENSHOT_TOKEN` | Sent as `Authorization: Bearer …` to the renderer. | — | |

## Moderation (optional, multi-account servers)

| Variable | Role | Default |
|---|---|---|
| `MODERATION_DISCORD_WEBHOOK` | A Discord webhook (`https://discord.com/api/webhooks/…`) told of each new report or appeal: kind, reason and a link to `/moderation`, never the content or anyone's name. Any other address is ignored. The link needs `AUTH_URL` (`lib/moderation-webhook.ts`). | unset |

## Hosted service only: leave these unset

These exist for the hosted service (Muninn Cloud). On your own server, **do not
set them**: with them unset nothing is ever limited or charged, and Muninn
imposes no terms of its own.

| Variable | What it does where it is set |
|---|---|
| `STRIPE_SECRET_KEY` | Turns billing on (`lib/plan.ts`): a 100-plume free plan and a paid subscription through Stripe. Unset, there is no billing at all. |
| `STRIPE_WEBHOOK_SECRET` | Signing secret of the Stripe webhook (`app/api/stripe/webhook`). |
| `STRIPE_AUTOMATIC_TAX` | `off` stops asking Stripe to compute VAT. |
| `SITE_URL` | Read by `npm run stripe:setup` only, for the customer portal's links. |
| `BETA_MODE` | While on, nothing is charged even with Stripe set; with `MUNINN_HOSTED`, also shows the hosted plan as free on the public showcase page. No effect on billing without Stripe, nor on the showcase page without `MUNINN_HOSTED`. |
| `MUNINN_HOSTED` | `1` makes every account accept the hosted service's terms of use, terms of sale and privacy policy (`lib/legal.ts`). Those texts name the hosted service's operator: they do not apply to your server. It also turns the public showcase page into the hosted service's offer: prices, subscription, host, links to those terms (see below). Unset, those texts are neither shown nor linked anywhere: no links under the sign-in form, in the sidebar or on the app's *Plus* screen, and `/legal/<slug>` shows a short page saying the server is run by its administrator, with the source code link and its licence (PolyForm Shield 1.0.0, Copyright Helptech Informatique). The app learns which from `legal.consent` in `/api/settings/public`. Read at run time, not at build time. |
| `MUNINN_APK`, `MUNINN_APK_URL`, `MUNINN_APK_VERSION` | Where the public showcase page's APK button points (`app/bienvenue/route.ts`): a file name in `public/download/`, or an `https://` address, with the version to print. Harmless on your server; without them, a self-hosted server's button opens the [latest GitHub release](https://github.com/hfragm/Muninn/releases/latest). Example: `MUNINN_APK_URL=https://github.com/hfragm/Muninn/releases/latest/download/muninn.apk`. |

### The public showcase page

Visitors who are not signed in see a showcase page at `/` (also at
`/bienvenue`, `app/bienvenue/route.ts`). What it shows depends on
`MUNINN_HOSTED`:

- **Unset (your server):** a presentation of Muninn, its features, the
  Android app to download (`MUNINN_APK*` above, else the GitHub releases), a
  *Se connecter* or *Créer un compte* button depending on `MUNINN_MODE`, and
  the source code link (the same as the sidebar's, `NEXT_PUBLIC_SOURCE_URL`).
  No prices, no subscription, no hosting provider, no link to the hosted
  service's terms.
- **`1` (the hosted service only):** the same page with the hosted offer:
  the plans and their prices (free while `BETA_MODE` is on), self-hosting as
  the other option, the publisher and host, and the legal pages.

The billing setup itself is described in
[self-hosting.md](self-hosting.md#payment--hosted-service-only-off-by-default)
for anyone running a paid service of their own.

## Set by the platform

`NODE_ENV`, `NEXT_RUNTIME` and `NEXT_PHASE` are set by Next.js and the image;
do not set them yourself. `NEXT_TELEMETRY_DISABLED=1` is set in the image.

## Compose-only variables

Read by `docker-compose.yml` and the files in `deploy/`, not by Muninn:

| Variable | Role | Default |
|---|---|---|
| `POSTGRES_PASSWORD` | Password of the bundled PostgreSQL. Letters and digits only (it goes into a URL): `openssl rand -hex 24`. Read by PostgreSQL **only when its volume is first created**. | required |
| `POSTGRES_USER`, `POSTGRES_DB` | User and database of the bundled PostgreSQL. | `muninn`, `muninn` |
| `MUNINN_VERSION` | Tag of the published image `ghcr.io/hfragm/muninn` to run. `latest` follows the main branch; a release number (`0.5.6`) stays put until you change it. | `latest` |
| `MUNINN_PORT` | Port published on the host. | `3000` |
| `MUNINN_BIND` | Host interface the port is published on. `127.0.0.1` behind a reverse proxy on the same machine. | `0.0.0.0` |
| `MUNINN_DOMAIN` | Domain Caddy serves and gets a certificate for (`deploy/caddy`). | required with Caddy |
