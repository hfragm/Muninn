# Linux server with Docker Compose

The reference installation: a Debian or Ubuntu server, Docker Compose, and
HTTPS through Caddy. Other distributions work the same once Docker is
installed.

Muninn runs from its published image, `ghcr.io/hfragm/muninn`, built for
x86-64 (`amd64`) and ARM64: nothing is compiled on your server.

**You need:** a 64-bit server (x86-64 or ARM64) with 1 GB of memory or more
(Muninn itself runs in about 200 MB, PostgreSQL in a little more), 3 GB of
free disk plus room for your images and videos, and a domain name pointing
at the server if you want HTTPS.

---

## 1. Install Docker

Use Docker's own packages, not the distribution's `docker.io`, so that
Compose is recent enough (2.24 or newer is needed for the HTTPS overlays).

```bash
curl -fsSL https://get.docker.com | sudo sh
sudo usermod -aG docker "$USER"    # then log out and back in
docker compose version             # Docker Compose version v2.24 or newer
```

The script is Docker's official installer for Debian, Ubuntu, Raspberry Pi
OS, Fedora and CentOS. If you prefer to add the repository by hand, follow
[docs.docker.com/engine/install](https://docs.docker.com/engine/install/).

## 2. Get Muninn

Two files are enough: the compose file and the settings template.

```bash
mkdir muninn && cd muninn
curl -fsSLO https://raw.githubusercontent.com/hfragm/Muninn/main/docker-compose.yml
curl -fsSL -o .env https://raw.githubusercontent.com/hfragm/Muninn/main/.env.docker.example
chmod 600 .env
```

A clone of the repository works the same (`git clone
https://github.com/hfragm/Muninn.git muninn && cd muninn && cp
.env.docker.example .env`), and is what you need to
[build the image yourself](#building-the-image-yourself).

## 3. Configure

Fill in the required values in `.env`. You can generate the secrets in place:

```bash
sed -i "s|^POSTGRES_PASSWORD=.*|POSTGRES_PASSWORD=$(openssl rand -hex 24)|" .env
sed -i "s|^AUTH_SECRET=.*|AUTH_SECRET=$(openssl rand -base64 32)|" .env
nano .env    # set MUNINN_EMAIL and MUNINN_PASSWORD
```

- `MUNINN_EMAIL` / `MUNINN_PASSWORD`: the administrator account, created at
  the first start. See [the administrator account](../self-hosting.md#the-administrator-account).
- `MUNINN_MODE`: leave `single` for a personal server; `multi` lets anyone
  who reaches it create an account. See [accounts](../self-hosting.md#one-account-or-several).
- `MUNINN_VERSION` (optional): the image to run. Unset, `latest`, which
  follows the main branch; set a release number (`MUNINN_VERSION=0.5.6`) to
  change version only when you decide to.

Every other setting is optional and listed in the
[configuration reference](../configuration.md). Do **not** set the `STRIPE_*`
variables or `MUNINN_HOSTED`: they belong to the hosted service.

## 4. Start

```bash
docker compose up -d
```

Docker downloads the images (Muninn and PostgreSQL), then starts them. Then:

```bash
docker compose ps                        # both services "healthy"
curl http://localhost:3000/api/health    # {"ok":true}
```

Open `http://<server>:3000` and sign in with `MUNINN_EMAIL` and
`MUNINN_PASSWORD`. The database schema is created at the first start; there
is nothing else to run.

This is plain HTTP: fine on your own network, not on the internet. Add HTTPS
before exposing it.

## 5. HTTPS with Caddy

Caddy gets and renews a Let's Encrypt certificate by itself.

1. Point a DNS record (`A`, and `AAAA` if the server has IPv6) for your
   domain at the server.
2. Open ports 80 and 443 in the firewall (`sudo ufw allow 80,443/tcp` with
   ufw, plus `443/udp` for HTTP/3).
3. Add to `.env`:

   ```bash
   MUNINN_DOMAIN=muninn.example.com
   AUTH_URL=https://muninn.example.com
   ```

4. Without a clone, download the overlay and its Caddyfile next to
   `docker-compose.yml` (a clone already has them):

   ```bash
   mkdir -p deploy/caddy
   curl -fsSL -o deploy/caddy/docker-compose.yml https://raw.githubusercontent.com/hfragm/Muninn/main/deploy/caddy/docker-compose.yml
   curl -fsSL -o deploy/caddy/Caddyfile https://raw.githubusercontent.com/hfragm/Muninn/main/deploy/caddy/Caddyfile
   ```

5. Start with the Caddy overlay:

   ```bash
   docker compose -f docker-compose.yml -f deploy/caddy/docker-compose.yml up -d
   ```

Caddy now answers on 80 and 443, and Muninn is no longer published on port
3000. The certificate arrives within a minute; `docker compose -f
docker-compose.yml -f deploy/caddy/docker-compose.yml logs caddy` shows the
exchange if it does not.

To avoid repeating both `-f` options, add this to `.env`:

```bash
COMPOSE_FILE=docker-compose.yml:deploy/caddy/docker-compose.yml
```

and every `docker compose …` command in this folder uses both files.

### Variant: nginx

If nginx already runs on the host and serves other sites:

1. In `.env`, set `MUNINN_BIND=127.0.0.1` (so port 3000 is only reachable
   from the host) and `AUTH_URL=https://muninn.example.com`, then
   `docker compose up -d`.
2. Install the site from [`deploy/nginx/muninn.conf`](../../deploy/nginx/muninn.conf)
   and get a certificate with certbot:

   ```bash
   sudo curl -fsSL -o /etc/nginx/sites-available/muninn https://raw.githubusercontent.com/hfragm/Muninn/main/deploy/nginx/muninn.conf
   sudo sed -i 's/muninn.example.com/your.domain/' /etc/nginx/sites-available/muninn
   sudo ln -s /etc/nginx/sites-available/muninn /etc/nginx/sites-enabled/
   sudo apt-get install -y certbot python3-certbot-nginx
   sudo certbot --nginx -d your.domain
   sudo nginx -t && sudo systemctl reload nginx
   ```

The file sets what Muninn needs from a proxy: `Host` and `X-Forwarded-*`
headers, a 2 GB body limit for videos, and no request buffering.

### Variant: Traefik

[`deploy/traefik/docker-compose.yml`](../../deploy/traefik/docker-compose.yml)
adds Traefik with a Let's Encrypt resolver. Set `MUNINN_DOMAIN`,
`ACME_EMAIL` and `AUTH_URL` in `.env`, then (without a clone, download the
overlay first):

```bash
mkdir -p deploy/traefik
curl -fsSL -o deploy/traefik/docker-compose.yml https://raw.githubusercontent.com/hfragm/Muninn/main/deploy/traefik/docker-compose.yml
docker compose -f docker-compose.yml -f deploy/traefik/docker-compose.yml up -d
```

If you already run Traefik, copy only the `labels` of the `muninn` service
into your setup and attach Muninn to Traefik's network.

### What any proxy must do

- Pass `Host`, `X-Forwarded-Host` and `X-Forwarded-Proto` (Caddy and Traefik
  do by default). Setting `AUTH_URL` to the public address makes sign-in
  independent of them, but `/api/capture` still compares the browser's
  `Origin` with the forwarded host.
- Allow large request bodies: videos up to 2 GB on `/api/upload/video`,
  images up to 25 MB on `/api/capture`.
- Let `OPTIONS` requests and the `Authorization` header through to
  `/api/capture` and `/api/mobile/token`, and add no CORS headers of its own
  there: Muninn answers the browser extension itself.
- Add HSTS (the Caddy file does). Muninn sets its other security headers
  itself.

## 6. Next steps

- [Back up](../self-hosting.md#backups) the database and the volumes, and test
  a restore once.
- [Connect the phone app and the browser extension](../self-hosting.md#phone-app-and-browser-extension).
- Optionally, [S3 storage](../self-hosting.md#object-storage-s3) and the
  [page archive](../self-hosting.md#snapshots--the-page-archive).

## Updating

```bash
cd muninn
docker compose pull              # the new image (add the -f options if you use an overlay)
docker compose up -d             # restart on it
docker image prune -f            # remove the previous image
```

With `MUNINN_VERSION` set, change it in `.env` first: `pull` fetches that
version. Database migrations run by themselves when the new version starts.
Read the [CHANGELOG](../../CHANGELOG.md) first and take a backup before a
major update. A release may also change `docker-compose.yml` or
`.env.docker.example`: the CHANGELOG says so, and you download them again as
in step 2 (keep your `.env`). More in [updates](../self-hosting.md#updates).

## Building the image yourself

To run a modified version, build from a clone instead of downloading the
image. In `docker-compose.yml`, uncomment the `build:` lines of the `muninn`
service (and set `NEXT_PUBLIC_SOURCE_URL` in `.env` to your repository, for
the source code link), then:

```bash
docker compose up -d --build
```

The build takes a few minutes and about 2 GB of memory. To update, `git
pull` and run the same command.

## Everyday commands

```bash
docker compose logs -f muninn          # follow the logs
docker compose restart muninn          # restart the app only
docker compose down                    # stop (data is kept)
docker compose exec db psql -U muninn  # SQL shell
```

`docker compose down -v` **deletes the volumes**, which means the database,
the images and the videos. Never use `-v` unless you mean it.
