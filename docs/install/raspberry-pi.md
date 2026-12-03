# Raspberry Pi and other ARM64 boards

Muninn runs on 64-bit ARM (`linux/arm64`): Raspberry Pi 4 and 5, Pi 400,
Compute Module 4/5, and other boards running a 64-bit Linux.

**32-bit systems are not supported.** On a Raspberry Pi, check with
`uname -m`: it must print `aarch64`. If it prints `armv7l`, install the
64-bit Raspberry Pi OS (or Ubuntu Server for ARM64). The native modules the
image needs have no 32-bit Alpine builds.

---

## Nothing to build

The published image `ghcr.io/hfragm/muninn` is built for `linux/arm64` as
well as `linux/amd64`: Docker picks the right one by itself, and the Pi only
downloads it. No compiler, no swap, no twenty-minute build.

Its base is `node:22-alpine`, and its native dependencies are the prebuilt
`linux-arm64-musl` binaries listed in `package-lock.json`:

| Package | Used for | arm64 musl build |
|---|---|---|
| `sharp` (`@img/sharp-linuxmusl-arm64`, libvips included) | image analysis, thumbnails | yes |
| `@next/swc-linux-arm64-musl` | the Next.js compiler (build only) | yes |
| `lightningcss-linux-arm64-musl`, `@tailwindcss/oxide-linux-arm64-musl` | CSS (build only) | yes |

There is no other native module (the database driver `pg` is pure
JavaScript). `postgres:16-alpine`, `caddy:2-alpine` and `traefik` are
published for arm64 too.

The arm64 image is built under emulation and has not been run on Pi
hardware by the maintainers yet. If you do, a note in an issue saying how it
went is welcome.

## Memory

Running Muninn and PostgreSQL takes a few hundred MB: a 1 GB Pi is enough,
2 GB is comfortable.

## Storage

Put the data on an SSD (USB 3 or NVMe) rather than the SD card: PostgreSQL
writes constantly and SD cards wear out. The simplest way is to move
Docker's data directory: stop Docker, copy `/var/lib/docker` to the SSD, and
set `"data-root"` in `/etc/docker/daemon.json`. Or boot the Pi from the SSD
altogether.

## Install

Then follow the [Linux guide](docker-linux.md) unchanged: install Docker,
download `docker-compose.yml` and `.env`, configure, `docker compose up -d`,
and add HTTPS with Caddy if the Pi is reachable from the internet. Updates
are `docker compose pull && docker compose up -d`.

## Building it yourself

Only for a modified version: building on the Pi needs about 2 GB of memory
(add swap on a 2 GB Pi, or the build is killed with `exit code: 137`) and 10
to 20 minutes on a Pi 4. It is quicker to build the arm64 image on a faster
computer (Docker Desktop, or Linux with QEMU emulation installed) and copy
it over:

```bash
docker buildx build --platform linux/arm64 -t ghcr.io/hfragm/muninn:latest --load .
docker save ghcr.io/hfragm/muninn:latest | gzip > muninn-arm64.tar.gz
scp muninn-arm64.tar.gz pi@raspberrypi.local:
```

On the Pi, next to `docker-compose.yml`:

```bash
gunzip -c ~/muninn-arm64.tar.gz | docker load
docker compose up -d --pull never
```

`--pull never` runs the loaded image instead of downloading the published
one. Do the same at each update.
