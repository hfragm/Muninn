# NAS: Synology and Unraid

Muninn is published as a ready-made image, `ghcr.io/hfragm/muninn`, for
x86-64 and ARM64 NAS alike: the NAS downloads it, nothing is built there. All
it needs is the repository's `docker-compose.yml` and a `.env` file.

---

## Synology (DSM 7.2+, Container Manager)

Container Manager is available on x86-64 models and some ARM64 ones (the
Package Center shows it or not). ARM64 models run the arm64 image, as the
[Raspberry Pi](raspberry-pi.md) does.

### 1. Put the two files on the NAS

1. Create a shared folder for containers if you have none, e.g. `docker`,
   and in it a folder `muninn`.
2. Download
   [`docker-compose.yml`](https://raw.githubusercontent.com/hfragm/Muninn/main/docker-compose.yml)
   and
   [`.env.docker.example`](https://raw.githubusercontent.com/hfragm/Muninn/main/.env.docker.example)
   (right click → *Save link as*), and upload both into `docker/muninn` with
   File Station.
3. Rename `.env.docker.example` to `.env`.

(With SSH enabled you can `curl` them into `/volume1/docker/muninn` instead,
as in the [Linux guide](docker-linux.md#2-get-muninn).)

### 2. Write the settings

Fill in `.env` (Text Editor package, or over SSH). Generate the two secrets
on your computer (`openssl rand -hex 24` and `openssl rand -base64 32`; on
Windows see the [desktop guide](desktop.md#windows)).

Ports 80 and 443 belong to DSM, and port 3000 may be taken by another
package: set `MUNINN_PORT=3300` (any free port).

### 3. Create the project

Container Manager → **Project** → **Create**:

- **Project name**: `muninn`
- **Path**: `docker/muninn`
- **Source**: *Use existing docker-compose.yml*

Leave the web portal option off and finish. Container Manager downloads the
images and starts both containers. The project's log tab shows the
progress; `muninn-muninn-1` turns *healthy* when ready.

Open `http://<nas>:3300` and sign in.

### 4. HTTPS with DSM's reverse proxy

Control Panel → **Login Portal** → **Advanced** → **Reverse Proxy** →
**Create**:

- Source: `HTTPS`, hostname `muninn.example.com`, port `443`, HSTS on.
- Destination: `HTTP`, `localhost`, port `3300`.
- **Custom Header** tab → *Create* → *WebSocket* (adds the upgrade headers).

Get a certificate for that name (Control Panel → Security → Certificate →
Add → Let's Encrypt) and assign it to the reverse-proxy entry (*Settings*
button on the same page).

Then add `AUTH_URL=https://muninn.example.com` to `.env` and restart the
project (Project → muninn → Action → Stop, then Start). With `AUTH_URL` set,
sign-in no longer depends on the headers DSM forwards.

Videos sent from the phone (up to 2 GB) go through DSM's nginx: if large
ones fail, its body-size limit is the cause. Images are not affected.

### Volumes and backups

The four named volumes live under `/volume1/@docker/volumes/muninn_*`. Hyper
Backup does not see that folder: back up with the commands in
[backups](../self-hosting.md#backups) (over SSH, or a scheduled task in
Control Panel → Task Scheduler running them as root), writing the archive
into a shared folder that Hyper Backup does cover.

To keep the data in a shared folder directly instead, replace the named
volumes by folders before the first start, e.g. in `docker-compose.yml`:

```yaml
    volumes:
      - /volume1/docker/muninn/data/uploads:/app/public/uploads
      - /volume1/docker/muninn/data/media:/data/media
```

Create the folders first. Muninn's entrypoint gives them to its
unprivileged user (uid 1000) at each start.

### Updating

Container Manager → **Image**: select `ghcr.io/hfragm/muninn` and use
**Update** when it offers one, or stop the project and run **Action** →
**Build** (which pulls the images again), then start it. Over SSH, in the
project folder: `docker compose pull && docker compose up -d`. Migrations
run at start.

To stay on a release rather than follow `latest`, set
`MUNINN_VERSION=0.5.6` in `.env`, and change it when you want to update.

---

## Unraid (6.12+ / 7)

Use the **Docker Compose Manager** plugin (Apps → search "Compose
Manager"), which adds `docker compose` and a Compose section to the Docker
tab: it runs Muninn and its PostgreSQL together, as on any other server.

### 1. Files and settings

Open the terminal (top right, `>_`):

```bash
mkdir -p /mnt/user/appdata/muninn
cd /mnt/user/appdata/muninn
curl -fsSLO https://raw.githubusercontent.com/hfragm/Muninn/main/docker-compose.yml
curl -fsSL -o .env https://raw.githubusercontent.com/hfragm/Muninn/main/.env.docker.example
sed -i "s|^POSTGRES_PASSWORD=.*|POSTGRES_PASSWORD=$(openssl rand -hex 24)|" .env
sed -i "s|^AUTH_SECRET=.*|AUTH_SECRET=$(openssl rand -base64 32)|" .env
nano .env    # MUNINN_EMAIL, MUNINN_PASSWORD; MUNINN_PORT if 3000 is taken
```

### 2. Start

From the same folder:

```bash
docker compose up -d
```

The stack then appears in the Docker tab, and Compose Manager can start and
stop it. To manage it entirely from Compose Manager instead, create a stack
there and point its compose file at `/mnt/user/appdata/muninn/docker-compose.yml`
(the plugin's *Edit Stack* → advanced settings).

Open `http://<unraid>:3000`.

### 3. HTTPS

Use the reverse proxy you already run (Nginx Proxy Manager, SWAG, Traefik):
proxy `muninn.example.com` to `http://<unraid>:3000`, allow large bodies
(NPM: *Advanced* tab, `client_max_body_size 2100m;`), and set `AUTH_URL` in
`.env`, then `docker compose up -d`.

### Volumes and backups

Named volumes live in Docker's `docker.img` (or the Docker directory). Back
them up with the commands in [backups](../self-hosting.md#backups), writing to
a share, or bind them to `/mnt/user/appdata/muninn/data/...` as shown for
Synology so that your appdata backup plugin picks them up. Stop the stack
before copying the database folder itself; a `pg_dump` needs no stop.

### Updating

```bash
cd /mnt/user/appdata/muninn && docker compose pull && docker compose up -d
```

---

## Running a modified version

To run your own build rather than the published image, build it on a
computer with Docker (for an ARM64 NAS, add `--platform linux/arm64`):

```bash
git clone https://github.com/hfragm/Muninn.git muninn && cd muninn
docker build -t ghcr.io/hfragm/muninn:latest .
docker save ghcr.io/hfragm/muninn:latest | gzip > muninn-image.tar.gz
```

Copy `muninn-image.tar.gz` to the NAS, then load it there (Synology:
Container Manager → **Image** → **Import** → *Add from file*; Unraid or SSH:
`gunzip -c muninn-image.tar.gz | docker load`) and start the project
without pulling (`docker compose up -d --pull never`): the compose file then
runs the image you loaded under that name.
