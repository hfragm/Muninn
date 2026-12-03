# Changelog

Notable changes to Muninn: the server and website, the Android app
(`mobile/`) and the browser extension (`extension/`). Versions follow the
Android app's version (`mobile/app.json`).

The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).
Before updating a server, read the entries between your version and the new
one, and [back up](docs/self-hosting.md#backups).

## [Unreleased]

### Added

- `docker-compose.yml` with PostgreSQL 16, named volumes for the database,
  images, videos and thumbnails, health checks, and `.env.docker.example`.
- HTTPS examples in `deploy/`: Caddy and Traefik overlays for the compose
  file, an nginx site, and a systemd unit for running without Docker.
- Install guides for Linux, Dokploy, Coolify, Synology and Unraid,
  Raspberry Pi, macOS and Windows, and without Docker; a complete
  configuration reference (`docs/configuration.md`).
- `README.fr.md`, `CONTRIBUTING.md`, `CODE_OF_CONDUCT.md`, `SECURITY.md`,
  `NOTICE.md`, issue and pull request templates, Dependabot, and a CI
  workflow (type check, lint, build).
- A ready-made image, `ghcr.io/hfragm/muninn`, for `linux/amd64` and
  `linux/arm64`, published from `main` (`latest`) and from each release tag
  (`0.5.6`, `0.5`).
- Passwords: change yours in Réglages → Mot de passe (site) or Compte → Mot
  de passe (app), which signs out every other session, the app and the
  extension; administrators set a temporary password for a forgotten one
  from the moderation page, journaled, and the account chooses its own at
  the next sign-in; « Mot de passe oublié ? » on the sign-in screens says
  whom to ask. Migration `Passwords` adds one column and one table.
  `MUNINN_PASSWORD` still only creates the first account: an existing
  administrator keeps signing in with it until the password is changed.

### Fixed

- Behind an HTTPS reverse proxy, signed-in requests were treated as signed
  out: the request filter now reads the `__Secure-` session cookie.
- The request filter now accepts `AUTH_SECRET`, like the rest of the app.
- `npm ci` failed on an incomplete `package-lock.json`.
- `NEXT_PUBLIC_SOURCE_URL` (the sidebar's source link) can be set when
  building the image; it had no effect at run time.
- Container scripts keep LF line endings in Windows checkouts.

### Changed

- The image installs dependencies with `npm ci`.
- The image build context leaves out documentation, CI files and local
  videos.
- `docker-compose.yml` runs the published image instead of building it:
  installing takes `docker-compose.yml` and `.env`, updating
  `docker compose pull && docker compose up -d`, and `MUNINN_VERSION` pins a
  release. Building from the source stays possible (commented `build:`
  lines). A server installed from a clone gets the new file with `git pull`.
- On a self-hosted server, the public showcase page no longer presents the
  hosted service: no prices, subscription, host or hosted terms there. It
  keeps the features, the app download (the latest GitHub release by
  default), sign-in or sign-up, and the source code link. The hosted offer
  shows only with `MUNINN_HOSTED=1`.

## [0.5.6]

First version published in this repository: the website and server
(Next.js 16, PostgreSQL), the Android app 0.5.6 and the browser extension
0.1.0. Single- and multi-account servers, colour navigation, page archive,
lenses, lists, sharing and moderation, NSFW filter, S3 or local storage,
videos from the phone.

[Unreleased]: https://github.com/hfragm/Muninn/commits/main
[0.5.6]: https://github.com/hfragm/Muninn/releases
