# Dokploy

[Dokploy](https://dokploy.com) builds and runs applications on your own
server, with Traefik and Let's Encrypt in front. Two ways to run Muninn
there; the first fits Dokploy best.

> Dokploy's interface changes between versions, so menu names may differ
> slightly from the ones below. The settings Muninn needs do not change.

---

## Option A: an application and a Dokploy database (recommended)

### 1. The database

In your project: **Create Service → Database → PostgreSQL**. Version 16
(image `postgres:16`), name `muninn-db`, database `muninn`, user `muninn`,
and a password of letters and digits. Deploy it.

Its page shows an **Internal Connection URL** like
`postgresql://muninn:<password>@muninn-db-xxxx:5432/muninn`: copy it.

### 2. The application

**Create Service → Application**, name `muninn`.

- **Provider**: GitHub (or *Git* with `https://github.com/hfragm/Muninn.git`),
  branch `main`.
- **Build Type**: *Dockerfile*, Dockerfile path `Dockerfile`, context `.`.

**Environment** tab:

```bash
DATABASE_URL=postgresql://muninn:<password>@muninn-db-xxxx:5432/muninn
AUTH_SECRET=<openssl rand -base64 32>
MUNINN_EMAIL=you@example.com
MUNINN_PASSWORD=<first password>
MUNINN_MODE=single
AUTH_URL=https://muninn.example.com
```

To change the sidebar's source link of a fork, also add
`NEXT_PUBLIC_SOURCE_URL` under **Build-time Arguments**.

**Advanced → Volumes / Mounts**: add three *Volume* mounts:

| Volume name | Mount path |
|---|---|
| `muninn-uploads` | `/app/public/uploads` |
| `muninn-media` | `/data/media` |
| `muninn-thumbs` | `/app/.next/cache/thumbs` |

Without the first two, every image and video is lost at the next deploy.

**Domains** tab: add `muninn.example.com`, **container port `3000`**, HTTPS
on, certificate *Let's Encrypt*. Point the domain's DNS at the server.

**Deploy.** The build log shows the image being built; then open the
domain and sign in.

Health: the image declares its own health check on `/api/health`; Dokploy's
*Advanced → Swarm settings* can use the same path if you enable zero-downtime
deploys.

### Updating

Enable **Auto Deploy** (a webhook on push) or press **Deploy** after each
release. Migrations run at start.

## Option B: the repository's compose file

**Create Service → Compose**, provider GitHub or Git as above, compose path
`./docker-compose.yml`. In its **Environment** tab, paste the content of
`.env.docker.example` with your values; Dokploy writes it to the `.env` the
compose file reads.

Two adjustments:

- Dokploy's own interface listens on port 3000: set `MUNINN_PORT=3300` (or
  any free port) and `MUNINN_BIND=127.0.0.1`, since Traefik reaches the
  container over Docker's network anyway.
- In **Domains**, choose the service `muninn`, port `3000`.

Dokploy's backup feature covers its own databases (option A), not the
PostgreSQL inside a compose stack: back that one up as described in
[backups](../self-hosting.md#backups).

---

## Backups

With option A, Dokploy's database page has **Backups** (to an S3
destination, on a schedule). The three volumes are not included: back them
up as shown in [backups](../self-hosting.md#backups), or use an
[S3 bucket](../self-hosting.md#object-storage-s3) for images so that only the
videos stay on disk.
