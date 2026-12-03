# macOS and Windows with Docker Desktop

For trying Muninn, developing it, or keeping a collection on your own
computer. For a server that stays on, prefer a Linux machine or a NAS: the
collection is only reachable while the computer is awake.

**You need:** [Docker Desktop](https://www.docker.com/products/docker-desktop/)
(Apple silicon and Intel Macs, Windows 10/11 with the WSL 2 backend). Muninn
runs from its published image, for Intel and ARM alike: nothing is built.

---

## macOS

```bash
mkdir muninn && cd muninn
curl -fsSLO https://raw.githubusercontent.com/hfragm/Muninn/main/docker-compose.yml
curl -fsSL -o .env https://raw.githubusercontent.com/hfragm/Muninn/main/.env.docker.example
sed -i '' "s|^POSTGRES_PASSWORD=.*|POSTGRES_PASSWORD=$(openssl rand -hex 24)|" .env
sed -i '' "s|^AUTH_SECRET=.*|AUTH_SECRET=$(openssl rand -base64 32)|" .env
open -e .env        # set MUNINN_EMAIL and MUNINN_PASSWORD, save
docker compose up -d
```

Open <http://localhost:3000> and sign in. Apple silicon Macs get the native
ARM64 image; nothing to change.

**External drives formatted exFAT or FAT:** macOS writes a `._name` file
next to every file there. They are ignored by git and by the image build, but
if a clone of the repository lives on such a drive and a tool complains
about a `._…` file, remove them with
`find . -name '._*' -not -path './node_modules/*' -delete` (also
`npm run clean`).

## Windows

Use PowerShell:

```powershell
mkdir muninn; cd muninn
curl.exe -fsSLO https://raw.githubusercontent.com/hfragm/Muninn/main/docker-compose.yml
curl.exe -fsSL -o .env https://raw.githubusercontent.com/hfragm/Muninn/main/.env.docker.example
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
docker compose up -d
```

Open <http://localhost:3000>.

To build the image yourself from a clone instead (a modified version), make
Git keep Linux line endings first (`git config --global core.autocrlf
input`), clone inside a WSL 2 distribution for a faster build, and follow
[building the image yourself](docker-linux.md#building-the-image-yourself).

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
docker compose pull && docker compose up -d   # update
docker compose down -v             # remove containers AND all data
```

Data lives in Docker volumes (`muninn_db`, `muninn_uploads`, `muninn_media`,
`muninn_thumbs`), not in the `muninn` folder. See [backups](../self-hosting.md#backups)
before removing anything.

## Without Docker (development)

To work on the code, run it with Node directly: see
[CONTRIBUTING.md](../../CONTRIBUTING.md#set-up-a-development-environment).
