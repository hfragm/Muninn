# Muninn 🪶

**A self-hosted bookmark manager built around memory, not collection.**

Odin had two ravens. Huginn carried thought; Muninn carried *memory*. That is the
whole design brief.

Most bookmark tools are built for discovery (Pinterest) or for storage (Pocket,
Raindrop). Both are optimised to make you accumulate. Muninn assumes you already
have too much saved, holds onto the parts that matter, and helps you throw the
rest away.

<!-- TODO: screenshot of the grid with the colour spectrum strip -->

---

## What makes it different

Nothing here is a reimplementation of a feature you already have elsewhere.

### 🎨 Navigate by colour

Muninn downloads and stores your preview images, so it can actually look at them.
Every image gets a dominant colour and a perceptual hash at fetch time.

Drag the spectrum strip and the grid reflows to that hue. Open any bookmark and
**Visuellement similaire** ranks the rest of your collection by perceptual
distance — implemented as a 64-bit Hamming distance, so there is no model, no
external API, and nothing leaves your server.

### 🕰️ A page archive that tells you what changed

Muninn can capture a full-page image of a bookmarked page and compare each capture
against the last. Scrub the timeline; get told when something moved.

> *"This recipe changed. The tutorial you saved lost step 4. That pricing page went
> up."*

Wayback archives the web impersonally. Nothing archives *your* collection and
tells you what shifted inside it. It stays cheap because storage keys are the hash
of the bytes — an unchanged page costs nothing to re-capture.

Optional, and off until you point it at a renderer.

### 🔭 Lenses, including scheduled ones

Named viewing contexts — work, evening, research — each with its own tags,
collections, sort order and optional theme.

Give one a **daily window** and it activates itself: family photos from 18:00,
work tags 09:00–18:00 weekdays, NSFW forced off during office hours. That last one
is enforced server-side, so it's a rule rather than a suggestion.

### ⛏️ Statistics as a core sample

Your history rendered as sediment: one layer per month, oldest at the bottom,
thickness by volume, and each band tinted with the **actual dominant colours** of
what you saved then. Months with nothing saved stay as thin hiatus lines, because
the gaps are part of the record.

A busy blue autumn looks different from a sparse warm spring at a glance, which is
more than a bar chart ever told you.

### 🧭 Provenance trails

Save a bookmark while another one is open and Muninn records where you came from.
The graph view stops being a tag cloud and becomes a trace of the rabbit hole you
actually fell down, in order.

No other tool in this category has a concept of *sequence*.

### 🌱 A pruning ritual

**Élagage** surfaces five things at a time that you saved over a month ago and
never opened. Keep, snooze 90 days, or delete.

A hosted product is paid by engagement and will never ship this. Self-hosted has
no such incentive.

### 🖼️ An ambient wall

**Mur** is a full-bleed, slowly crossfading view of your collection, with chrome
that fades away when the room goes still. Pin it to one collection so the hallway
screen shows family photos and nothing else. Meant for a spare tablet or a TV on a
shelf — a cloud service can serve you a feed, but it can never be the thing on
your wall.

### 💾 Your images actually survive

When Muninn finds a preview image it downloads the bytes and stores them in your
own S3 bucket (MinIO, Garage, B2, AWS — anything S3-compatible). Favicons too,
rather than hotlinking Google's icon service.

Keys are the SHA-256 of the contents, so re-fetching an unchanged image writes
nothing and the same image saved twice is stored once.

The source site can die, paywall itself, or block hotlinking. Your grid still
renders.

### 🔒 A NSFW filter that actually hides things

Mark any tag — or a whole collection — as NSFW. The setting lives in the database,
not `localStorage`, so it behaves identically on every device and in a fresh
private window.

Filtering happens **in the SQL query**, so hidden bookmarks never reach the
browser and a page of 24 results is 24 visible cards. And it applies *everywhere*:
the grid, the sidebar, stats totals, collection cover art, tag counts, the graph,
the wall, and a direct `/bookmark/<id>` link, which 404s rather than trusting that
you won't have the URL.

A marked collection disappears entirely — name, cover and contents — instead of
sitting there empty.

---

## Also included

Search, tags with auto-balanced colours, collections, a force-directed graph,
statistics, a "discover / on this day" resurfacing view, masonry grid with
infinite scroll, light and dark themes, and a bulk metadata refetch.

---

## Quick start

Requires **Node 20+** and **PostgreSQL**.

```bash
git clone https://github.com/hfragm/muninn.git
cd muninn
npm install

cp .env.example .env.local
# Set at minimum: DATABASE_URL, MUNINN_EMAIL, MUNINN_PASSWORD, NEXTAUTH_SECRET
#   NEXTAUTH_SECRET: openssl rand -base64 32

createdb muninn        # schema is created automatically on first connect
npm run seed           # optional demo content
npm run dev
```

Open <http://localhost:3000> and sign in with the credentials you just set.

> Muninn is **single-user by design**. Credentials are compared against
> environment variables; there is no user table and no registration.

### ⚠️ You need your own S3 bucket

**Object storage is required, and you must supply it yourself** — nothing is
hosted for you. Muninn downloads every preview image and stores the bytes in your
bucket; that is what makes a collection outlive the sites it came from.

Any S3-compatible service works: Cloudflare R2, MinIO, Garage, Ceph RGW,
Backblaze B2, AWS S3.

**R2 is the easiest good answer** — not mainly for the free 10 GB, but because it
charges **nothing for egress**. Every image is served straight from the bucket to
the browser, so this is precisely the read-heavy workload other providers bill you
for. Use a Cloudflare custom domain rather than `r2.dev`, which is rate-limited.

Configure it either way:

- **Environment** — set the `S3_*` block in `.env.local`
- **In the app** — leave those unset and use **Settings → Stockage**, which has a
  connection test. The config is stored in the database.

If both are present, the environment wins and the UI form goes read-only.

Without a bucket, images land in `public/uploads` inside the container and are
**destroyed on every rebuild**. That path exists so `npm run dev` works
immediately; it is not a deployment option. See
[docs/self-hosting.md](docs/self-hosting.md#required--object-storage).

### Docker

```bash
docker build -t muninn .
docker run -p 3000:3000 --env-file .env.local muninn
```

---

## Documentation

| | |
|---|---|
| [docs/concepts.md](docs/concepts.md) | **Start here.** What everything means and why it works that way. |
| [docs/self-hosting.md](docs/self-hosting.md) | Environment variables, object storage, Docker, backups, troubleshooting. |
| [docs/architecture.md](docs/architecture.md) | Code layout, data model, design decisions, API reference, known rough edges. |

---

## Maintenance commands

```bash
npm run seed                                 # demo content
npm run migrate:images                       # move existing images to S3 (dry run)
npm run migrate:images -- --apply
npm run backfill:colors                      # fingerprint older images (dry run)
npm run backfill:colors -- --apply
npm run snapshot:all                         # capture pages not seen in 30 days
npm run snapshot:all -- --all --limit 50
```

The migrations are idempotent and dry-run by default. `snapshot:all` is made for
cron and reports which pages changed; it exits cleanly if snapshots aren't
configured, so a cron entry doesn't alarm.

Colour fingerprinting is also available in the app — the spectrum filter offers an
"Analyse N images" button whenever anything is un-analysed, since reaching a shell
on a deployed container is a nuisance.

---

## Stack

Next.js 16 (App Router) · React 19 · TypeORM + PostgreSQL · Auth.js v5 ·
Tailwind CSS v4 · Framer Motion · sharp · AWS SDK v3

> Next.js 16 has breaking changes from earlier releases. Read
> `node_modules/next/dist/docs/` rather than relying on older tutorials — route
> `params` is a `Promise` and the middleware file is `proxy.ts`.

---

## Status and roadmap

Muninn runs a real personal collection daily. It is not a polished product, and
[docs/architecture.md](docs/architecture.md#known-rough-edges) lists the known
rough edges honestly — read it before deploying anything you care about. The
notable ones: search has no index, and credentials are compared in plaintext.

Planned, roughly in order:

- A `pg_trgm` search index, background jobs for bulk refetch and snapshot capture,
  and a refcount sweep so deleting bookmarks can reclaim bucket space.

---

## Contributing

Issues and pull requests welcome.

```bash
npx tsc --noEmit    # must pass clean
npx eslint          # not clean — see architecture.md#contributing for why
npm run build
```

---

## License

**GNU Affero General Public License v3.0** — see [LICENSE](LICENSE).

Copyright © Muninn contributors.

AGPL was chosen deliberately over a permissive licence. Muninn is a self-hosted
tool, and the AGPL closes the gap the plain GPL leaves open: **if you run a
modified version and let other people reach it over a network, you must offer
them its source.** Run it privately and modify it all you like — that obligation
only triggers when you serve others.

If you deploy a fork publicly, keep a visible link to your source. The sidebar
carries one; don't remove it without replacing it with your own.
