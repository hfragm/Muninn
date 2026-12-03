# Coolify

[Coolify](https://coolify.io) deploys applications on your own server from a
Git repository, with its proxy (Traefik or Caddy) and certificates in front.

> Coolify's interface changes between versions, so menu names may differ
> slightly from the ones below. The settings Muninn needs do not change.

---

## Option A: the repository's compose file (simplest)

1. **+ New → Resource → Public Repository** (or *Private Repository* with
   the GitHub App for a fork): `https://github.com/hfragm/Muninn`, branch
   `main`.
2. **Build Pack**: *Docker Compose*, compose file `/docker-compose.yml`.
   Coolify reads the file and lists its services and variables.
3. **Environment Variables**: Coolify shows every `${…}` of the compose
   file; the required ones are marked. Fill in at least:

   ```bash
   POSTGRES_PASSWORD=<openssl rand -hex 24>
   AUTH_SECRET=<openssl rand -base64 32>
   MUNINN_EMAIL=you@example.com
   MUNINN_PASSWORD=<first password>
   AUTH_URL=https://muninn.example.com
   MUNINN_BIND=127.0.0.1
   ```

   `MUNINN_BIND=127.0.0.1` keeps port 3000 off the public interface: the
   proxy reaches the container over Docker's network.
4. **Domains**: on the `muninn` service, enter
   `https://muninn.example.com:3000`. The `:3000` tells Coolify's proxy which
   container port to use; the public address stays on 443.
5. **Deploy.**

The four named volumes of the compose file become persistent volumes; they
are listed under the resource's **Persistent Storage**.

## Option B: Dockerfile and a Coolify database

1. **+ New → Database → PostgreSQL 16**. Note its internal URL
   (`postgres://…@<id>:5432/postgres`).
2. **+ New → Public Repository** with the same URL, **Build Pack**:
   *Dockerfile*. Port exposed: `3000`.
3. Variables: `DATABASE_URL` (the internal URL), `AUTH_SECRET`,
   `MUNINN_EMAIL`, `MUNINN_PASSWORD`, `AUTH_URL`. For a fork, add
   `NEXT_PUBLIC_SOURCE_URL` and tick *Build Variable* on it.
4. **Persistent Storage**: add volumes mounted at `/app/public/uploads`,
   `/data/media` and `/app/.next/cache/thumbs`.
5. **Domains**: `https://muninn.example.com`. Deploy.

Coolify's database page can schedule backups of the PostgreSQL database
(option B); the volumes need [their own backup](../self-hosting.md#backups).

## Health check

The image's health check calls `/api/health`, which answers 200 only when
the database answers. If you enable Coolify's own health check, use path
`/api/health` and port `3000`.

## Updating

Enable automatic deployment on push (webhook or GitHub App), or press
**Redeploy** after a release. Migrations run at start.
