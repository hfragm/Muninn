<p align="center">
  <img src="mobile/assets/icon.png" alt="" width="140" height="140">
</p>

<h1 align="center">Muninn</h1>

<p align="center">
  <strong>A self-hosted bookmark manager built around memory, not collection.</strong><br>
  Web, Android app and browser extension, on a server you own.
</p>

<p align="center">
  <a href="README.fr.md">Français</a> ·
  <a href="docs/self-hosting.md">Self-hosting</a> ·
  <a href="docs/concepts.md">Concepts</a> ·
  <a href="https://github.com/hfragm/Muninn/releases/latest">Android app</a> ·
  <a href="LICENSE">PolyForm Shield 1.0.0</a>
</p>

---

Odin had two ravens. Huginn carried thought; Muninn carried *memory*. That is
the whole design brief.

Most bookmark tools are built for discovery or for storage, and both are
optimised to make you accumulate. Muninn assumes you already have too much
saved, holds onto the parts that matter, and helps you throw the rest away.

<p align="center">
  <img src="public/vitrine/02-accueil.png" alt="Home grid with the colour strip" width="200">
  <img src="public/vitrine/03-collections.png" alt="Collections" width="200">
  <img src="public/vitrine/04-plume.png" alt="A saved item" width="200">
  <img src="public/vitrine/07-plus.png" alt="Settings and tools" width="200">
</p>

The interface is in French.

## Features

- **Your images survive.** Preview images and favicons are downloaded and
  stored on your server or your own S3 bucket, content-addressed. The source
  site can die or block hotlinking; your grid still renders.
- **Navigate by colour.** Every image gets a dominant colour and a perceptual
  hash. Drag the spectrum strip to filter by hue, or open an item and see what
  is *visually similar*, with no model and no external API.
- **A page archive that tells you what changed.** Optional full-page captures,
  compared with the previous one: "this recipe changed, that pricing page went
  up".
- **Lenses**, named viewing contexts, which can switch themselves on a
  schedule (work tags 9 to 6, NSFW forced off during office hours, enforced
  server-side).
- **A pruning ritual.** *Élagage* shows five things you saved over a month
  ago and never opened: keep, snooze or delete.
- **Statistics as a core sample**, a layer per month tinted with the colours
  of what you saved; **provenance trails** that record which item led you to
  the next; an **ambient wall** for a spare tablet or TV.
- **A NSFW filter that actually hides things**, in the SQL query, everywhere,
  identical on every device.
- **Lists** (to buy, to cook, to visit…) with their own word for done,
  **tags**, **collections**, search, a graph view, "on this day".
- **One account or many.** A personal server by default; switch to
  multi-account to host family or friends, with sharing, friends, reports and
  moderation.
- **Clients**: an Android app (offline reading, share sheet, home-screen
  widget, panic mode) and a browser extension for Chrome, Edge, Brave and
  Firefox, plus a bookmarklet.

Self-hosted means no plan, no quota and no payment: everything is included.

## Quick start

With Docker and Docker Compose, two files and nothing to compile: Muninn is
published as a ready-made image, `ghcr.io/hfragm/muninn`, for x86-64 and
ARM64 (Raspberry Pi, ARM NAS).

```bash
mkdir muninn && cd muninn
curl -fsSLO https://raw.githubusercontent.com/hfragm/Muninn/main/docker-compose.yml
curl -fsSL -o .env https://raw.githubusercontent.com/hfragm/Muninn/main/.env.docker.example
nano .env                      # set POSTGRES_PASSWORD, AUTH_SECRET, MUNINN_EMAIL, MUNINN_PASSWORD
docker compose up -d
```

Open <http://localhost:3000> and sign in with `MUNINN_EMAIL` and
`MUNINN_PASSWORD`. The database schema is created automatically.

Update with `docker compose pull && docker compose up -d`. To stay on a
release, set `MUNINN_VERSION=0.5.6` in `.env`. To run a modified version,
[build the image yourself](docs/install/docker-linux.md#building-the-image-yourself).

That gives you Muninn and PostgreSQL 16 with persistent volumes. To put it on
the internet with HTTPS, follow a guide:

| Where | Guide |
|---|---|
| Linux server with Docker Compose + HTTPS (Caddy, nginx, Traefik) | [docs/install/docker-linux.md](docs/install/docker-linux.md) |
| Without Docker (Node.js 22, PostgreSQL, systemd) | [docs/install/manual.md](docs/install/manual.md) |
| Dokploy · Coolify | [dokploy.md](docs/install/dokploy.md) · [coolify.md](docs/install/coolify.md) |
| Synology · Unraid | [docs/install/nas.md](docs/install/nas.md) |
| Raspberry Pi and ARM64 | [docs/install/raspberry-pi.md](docs/install/raspberry-pi.md) |
| macOS · Windows (Docker Desktop) | [docs/install/desktop.md](docs/install/desktop.md) |

Then: [backups](docs/self-hosting.md#backups),
[updates](docs/self-hosting.md#updates) and every
[setting](docs/configuration.md).

## Phone app and browser extension

- **Android**: download the APK from the
  [latest release](https://github.com/hfragm/Muninn/releases/latest), then
  enter your server's address on the sign-in screen. Source and build
  instructions: [mobile/](mobile/README.md).
- **Browser extension**: load [`extension/`](extension/README.md) in
  developer mode and enter your server's address in its options.

See [connecting the clients](docs/self-hosting.md#phone-app-and-browser-extension).

## Documentation

| | |
|---|---|
| [docs/concepts.md](docs/concepts.md) | What everything means and why it works that way. |
| [docs/self-hosting.md](docs/self-hosting.md) | Installing, accounts, storage, backups, updates, troubleshooting. |
| [docs/configuration.md](docs/configuration.md) | Every environment variable. |
| [docs/architecture.md](docs/architecture.md) | Code layout, data model, design decisions, API, known rough edges. |
| [CHANGELOG.md](CHANGELOG.md) | What changed in each version. |

## Stack

Next.js 16 (App Router) · React 19 · TypeORM + PostgreSQL · Auth.js v5 ·
Tailwind CSS v4 · sharp · AWS SDK v3 · Expo (React Native) for the app.

## Contributing

Issues and pull requests are welcome. [CONTRIBUTING.md](CONTRIBUTING.md)
explains how to set up a development environment and what a change needs;
please follow the [code of conduct](CODE_OF_CONDUCT.md).

## Security

Please report vulnerabilities privately, not in a public issue: see
[SECURITY.md](SECURITY.md).

## Hosted service

If you would rather not run a server, a hosted instance is operated at
[muninn.asgard-ht.eu](https://muninn.asgard-ht.eu) by Helptech Informatique.
Its terms and its billing apply to that service only, never to an instance
you run yourself.

## License

Muninn is **source-available** under the **[PolyForm Shield License 1.0.0](LICENSE)**.
Third-party components and their licences are listed in [NOTICE.md](NOTICE.md).

In short (the licence text is what counts):

- **You may** use Muninn, self-host it for yourself, your family, your
  association or your company, read and modify its code, and share it with
  the licence attached.
- **You may not** use it to provide a product that **competes** with Muninn or
  with the hosted service built on it: selling Muninn, selling or renting
  Muninn hosting, or offering a substitute service, paid or free.

Versions published earlier under the AGPL-3.0 remain available under that
licence to those who obtained them; this licence applies from 0.5.6 on.
For any other use, contact support@helptech-info.fr.
