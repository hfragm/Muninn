# Without Docker: Node.js, PostgreSQL and systemd

Muninn is a Next.js application: it runs anywhere Node.js 22 and
PostgreSQL run. This guide installs it on Debian or Ubuntu as a systemd
service; the steps translate directly to other Linux distributions.

**You need:** Node.js 22, PostgreSQL 13 or newer (16 recommended), git, and
2 GB of memory for the build.

Layout used below (change it if you like, and change the unit file with it):

| Path | What |
|---|---|
| `/opt/muninn/src` | the git checkout, where Muninn is built |
| `/opt/muninn/app` | the built application that runs |
| `/etc/muninn/muninn.env` | the settings (secrets: mode 600) |
| `/var/lib/muninn` | the data: `uploads/` (images), `media/` (videos), `thumbs/` (cache) |

---

## 1. Install Node.js 22 and PostgreSQL

```bash
sudo apt-get update
sudo apt-get install -y git curl ca-certificates postgresql
# Node.js 22 from NodeSource (the distribution's package is often older):
curl -fsSL https://deb.nodesource.com/setup_22.x | sudo bash -
sudo apt-get install -y nodejs
node --version    # v22.x
```

Any other way of installing Node 22 works (nvm, fnm, your distribution if
it ships 22). Note where `node` is (`command -v node`): the unit file
expects `/usr/bin/node`.

## 2. Create the database

```bash
sudo -u postgres createuser --pwprompt muninn   # choose a password
sudo -u postgres createdb --owner muninn muninn
```

The `muninn` user must own the database: the first migration creates the
`uuid-ossp` extension, which PostgreSQL 13+ allows a database owner to do.
Muninn creates and upgrades its tables itself.

## 3. Create the system user and folders

```bash
sudo useradd --system --home /opt/muninn --shell /usr/sbin/nologin muninn
sudo mkdir -p /opt/muninn /etc/muninn /var/lib/muninn/{uploads,media,thumbs}
sudo chown -R muninn:muninn /opt/muninn /var/lib/muninn
```

## 4. Configure

```bash
sudo install -m 600 -o muninn -g muninn /dev/null /etc/muninn/muninn.env
sudo nano /etc/muninn/muninn.env
```

```bash
DATABASE_URL=postgres://muninn:<database password>@127.0.0.1:5432/muninn
AUTH_SECRET=<output of: openssl rand -base64 32>
MUNINN_EMAIL=you@example.com
MUNINN_PASSWORD=<the administrator's first password>
MUNINN_MODE=single

MUNINN_MEDIA_DIR=/var/lib/muninn/media
MUNINN_THUMBS_DIR=/var/lib/muninn/thumbs

# Listen on the loopback only; the reverse proxy faces the network.
HOSTNAME=127.0.0.1
PORT=3000
# Once behind HTTPS:
# AUTH_URL=https://muninn.example.com
```

If the database password contains `@`, `:`, `/` or `#`, percent-encode it
in the URL, or pick one with letters and digits only. All the settings are
in the [configuration reference](../configuration.md).

## 5. Build

```bash
sudo -u muninn git clone https://github.com/hfragm/Muninn.git /opt/muninn/src
cd /opt/muninn/src
sudo -u muninn npm ci
sudo -u muninn npm run build
```

The build downloads the site's fonts from Google Fonts and needs that access
once; the running server never contacts Google.

## 6. Install the built application

`next build` produces a self-contained server in `.next/standalone`. It
needs the static files next to it:

```bash
sudo -u muninn sh -c '
  set -e
  rm -rf /opt/muninn/app.new
  cp -a .next/standalone /opt/muninn/app.new
  cp -a public /opt/muninn/app.new/
  cp -a .next/static /opt/muninn/app.new/.next/
  rm -rf /opt/muninn/app.new/public/uploads
  ln -s /var/lib/muninn/uploads /opt/muninn/app.new/public/uploads
  mkdir -p /opt/muninn/app.new/.next/cache
  rm -rf /opt/muninn/app.old
  if [ -d /opt/muninn/app ]; then mv /opt/muninn/app /opt/muninn/app.old; fi
  mv /opt/muninn/app.new /opt/muninn/app
'
```

Images are written to `public/uploads` (when no S3 bucket is configured);
the symbolic link keeps them in `/var/lib/muninn/uploads`, outside the
folder that is replaced at each update.

## 7. Run it as a service

```bash
sudo cp /opt/muninn/src/deploy/systemd/muninn.service /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now muninn
systemctl status muninn
curl http://127.0.0.1:3000/api/health    # {"ok":true}
journalctl -u muninn -f                  # logs
```

The migrations run at the first request, and the administrator account is
created from `MUNINN_EMAIL` / `MUNINN_PASSWORD`. Sign in.

## 8. HTTPS

Put a reverse proxy in front: Caddy is the shortest.

```bash
sudo apt-get install -y caddy
```

`/etc/caddy/Caddyfile`:

```
muninn.example.com {
	encode zstd gzip
	header Strict-Transport-Security "max-age=31536000"
	reverse_proxy 127.0.0.1:3000
}
```

```bash
sudo systemctl reload caddy
```

Then set `AUTH_URL=https://muninn.example.com` in `/etc/muninn/muninn.env`
and `sudo systemctl restart muninn`. With nginx instead, use
[`deploy/nginx/muninn.conf`](../../deploy/nginx/muninn.conf) (see the
[nginx variant](docker-linux.md#variant-nginx)).

## Updating

```bash
cd /opt/muninn/src
sudo -u muninn git pull
sudo -u muninn npm ci
sudo -u muninn npm run build
# repeat step 6, then:
sudo systemctl restart muninn
```

Migrations run at the first request after the restart. The previous build
stays in `/opt/muninn/app.old` until the next update: to roll back the
code, swap the two folders and restart (a migration that already ran stays
applied; `npm run migration:revert` undoes the last one).

## Maintenance scripts

The `npm run` scripts (`gc:storage`, `migrate:images`, `backfill:colors`,
`snapshot:all`, `migration:show`…) run from the checkout and read
`.env.local`, then `.env`, then the environment. Give them the service's
settings, and run `gc:storage` and `migrate:images` with the same
`public/uploads` as the app:

```bash
cd /opt/muninn/src
sudo -u muninn ln -sfn /var/lib/muninn/uploads public/uploads   # once
sudo -u muninn sh -c 'set -a; . /etc/muninn/muninn.env; set +a; npm run gc:storage'
```

They are described in [maintenance](../self-hosting.md#maintenance-scripts).
