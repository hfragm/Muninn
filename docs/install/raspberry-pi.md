# Raspberry Pi and other ARM64 boards

Muninn runs on 64-bit ARM (`linux/arm64`): Raspberry Pi 4 and 5, Pi 400,
Compute Module 4/5, and other boards running a 64-bit Linux.

**32-bit systems are not supported.** On a Raspberry Pi, check with
`uname -m`: it must print `aarch64`. If it prints `armv7l`, install the
64-bit Raspberry Pi OS (or Ubuntu Server for ARM64). The native modules the
image needs have no 32-bit Alpine builds.

---

## Will it build?

The image is `node:22-alpine` (multi-architecture). Its native dependencies
all ship prebuilt `linux-arm64-musl` binaries, listed in `package-lock.json`:

| Package | Used for | arm64 musl build |
|---|---|---|
| `sharp` (`@img/sharp-linuxmusl-arm64`, libvips included) | image analysis, thumbnails | yes |
| `@next/swc-linux-arm64-musl` | the Next.js compiler (build only) | yes |
| `lightningcss-linux-arm64-musl`, `@tailwindcss/oxide-linux-arm64-musl` | CSS (build only) | yes |

There is no other native module (the database driver `pg` is pure
JavaScript), so nothing is compiled from source. `postgres:16-alpine`,
`caddy:2-alpine` and `traefik` are published for arm64 too.

The binaries above are checked by name; a full build on Pi hardware has not
been run by the maintainers yet. If you do, a note in an issue saying how it
went is welcome.

## Memory

Building needs about 2 GB of memory. On a 2 GB Pi, or if the build is killed
(`exit code: 137`), add swap first:

```bash
sudo dphys-swapfile swapoff
sudo sed -i 's/^CONF_SWAPSIZE=.*/CONF_SWAPSIZE=2048/' /etc/dphys-swapfile
sudo dphys-swapfile setup && sudo dphys-swapfile swapon
```

(On Ubuntu, create a swap file with `fallocate`/`mkswap`/`swapon`.) Running
Muninn and PostgreSQL afterwards takes a few hundred MB.

Expect the first build to take 10 to 20 minutes on a Pi 4, less on a Pi 5.

## Storage

Put the data on an SSD (USB 3 or NVMe) rather than the SD card: PostgreSQL
writes constantly and SD cards wear out. The simplest way is to move
Docker's data directory: stop Docker, copy `/var/lib/docker` to the SSD, and
set `"data-root"` in `/etc/docker/daemon.json`. Or boot the Pi from the SSD
altogether.

## Install

Then follow the [Linux guide](docker-linux.md) unchanged: install Docker,
clone, configure `.env`, `docker compose up -d --build`, and add HTTPS with
Caddy if the Pi is reachable from the internet.

## Building on another machine

To spare the Pi the build, build the arm64 image on a faster computer and
copy it over. On that computer (Docker Desktop, or Linux with QEMU
emulation installed):

```bash
docker buildx build --platform linux/arm64 -t muninn:local --load .
docker save muninn:local | gzip > muninn-arm64.tar.gz
scp muninn-arm64.tar.gz pi@raspberrypi.local:
```

On the Pi, in the checkout:

```bash
gunzip -c ~/muninn-arm64.tar.gz | docker load
docker compose up -d --no-build
```

`--no-build` uses the loaded `muninn:local` image instead of building. Do
the same at each update.
