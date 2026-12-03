# macOS and Windows with Docker Desktop

For trying Muninn, developing it, or keeping a collection on your own
computer. For a server that stays on, prefer a Linux machine or a NAS: the
collection is only reachable while the computer is awake.

**You need:** [Docker Desktop](https://www.docker.com/products/docker-desktop/)
(Apple silicon and Intel Macs, Windows 10/11 with the WSL 2 backend), with at
least 4 GB of memory allotted to it (Settings → Resources), and git.

---

## macOS

```bash
git clone https://github.com/hfragm/Muninn.git muninn
cd muninn
cp .env.docker.example .env
sed -i '' "s|^POSTGRES_PASSWORD=.*|POSTGRES_PASSWORD=$(openssl rand -hex 24)|" .env
sed -i '' "s|^AUTH_SECRET=.*|AUTH_SECRET=$(openssl rand -base64 32)|" .env
open -e .env        # set MUNINN_EMAIL and MUNINN_PASSWORD, save
docker compose up -d --build
```

Open <http://localhost:3000> and sign in. Apple silicon Macs build a native
ARM64 image; nothing to change.

**External drives formatted exFAT or FAT:** macOS writes a `._name` file
next to every file there. They are ignored by git and by the image build, but
if the checkout lives on such a drive and a tool complains about a `._…`
file, remove them with `find . -name '._*' -not -path './node_modules/*' -delete`
(also `npm run clean`).

## Windows

Use PowerShell. First make sure Git keeps Linux line endings for the files
that run in the container (the repository enforces it with
`.gitattributes`, but an older checkout may not have it):

```powershell
git config --global core.autocrlf input
git clone https://github.com/hfragm/Muninn.git muninn
cd muninn
Copy-Item .env.docker.example .env
```

Generate the two secrets with Docker itself (no OpenSSL needed):

```powershell
docker run --rm alpine sh -c "head -c 24 /dev/urandom | od -An -tx1 | tr -d ' \n'; echo"   # POSTGRES_PASSWORD
docker run --rm alpine sh -c "head -c 32 /dev/urandom | base64"                           # AUTH_SECRET
notepad .env
```

Paste them into `POSTGRES_PASSWORD=` and `AUTH_SECRET=`, set `MUNINN_EMAIL`
and `MUNINN_PASSWORD`, save, then:

```powershell
docker compose up -d --build
```

Open <http://localhost:3000>.

Clone into the Windows file system (e.g. `C:\Users\you\muninn`) or, faster
for building, inside a WSL 2 distribution (`\\wsl$\Ubuntu\home\you\muninn`)
and run the commands from that distribution's shell, as on Linux.

## Reaching it from your phone

Your phone can use this Muninn over the local network: find the computer's
address (macOS: System Settings → Network; Windows: `ipconfig`), then use
`http://192.168.x.y:3000` as the server in the app. Allow Docker through the
firewall when asked. For use outside your home, put it behind HTTPS on a
machine that stays on.

## Stopping, updating, removing

```bash
docker compose stop                # stop, keep everything
docker compose start               # start again
git pull && docker compose up -d --build   # update
docker compose down -v             # remove containers AND all data
```

Data lives in Docker volumes (`muninn_db`, `muninn_uploads`, `muninn_media`,
`muninn_thumbs`), not in the checkout folder. See [backups](../self-hosting.md#backups)
before removing anything.

## Without Docker (development)

To work on the code, run it with Node directly: see
[CONTRIBUTING.md](../../CONTRIBUTING.md#set-up-a-development-environment).
