# Contributing to Muninn

Thanks for taking the time. Bug reports, fixes, documentation and ideas are
all welcome. By taking part you agree to follow the
[code of conduct](CODE_OF_CONDUCT.md).

- **A bug or an idea?** Open an [issue](https://github.com/hfragm/Muninn/issues/new/choose)
  with the matching form. For anything larger than a small fix, discuss it in
  an issue before writing the code.
- **A security problem?** Not in a public issue: see [SECURITY.md](SECURITY.md).
- **Your contribution's licence:** Muninn is source-available under the
  PolyForm Shield License 1.0.0 (see [LICENSE](LICENSE)). By submitting a
  contribution, you agree that it is licensed under the same terms, and that
  Helptech Informatique may also use it in the hosted Muninn service and
  distribute it under other terms.

The repository has three parts:

| Folder | What | Stack |
|---|---|---|
| `/` (`app/`, `components/`, `lib/`) | the server and website | Next.js 16, React 19, TypeORM, PostgreSQL |
| `mobile/` | the Android app | Expo SDK 58 (React Native) |
| `extension/` | the browser extension | plain JavaScript, Manifest V3, no build step |

[docs/architecture.md](docs/architecture.md) explains the code layout and the
design decisions; read it before a non-trivial change.

---

## Set up a development environment

### Requirements

- **Node.js 22** and npm.
- **PostgreSQL 13+** (16 recommended), installed locally or in a container:

  ```bash
  docker run -d --name muninn-pg -p 5432:5432 \
    -e POSTGRES_USER=muninn -e POSTGRES_PASSWORD=muninn -e POSTGRES_DB=muninn \
    postgres:16-alpine
  ```

### The server and website

```bash
git clone https://github.com/hfragm/Muninn.git muninn && cd muninn
npm ci
cp .env.example .env.local
```

In `.env.local`, set at least:

```bash
DATABASE_URL=postgres://muninn:muninn@localhost:5432/muninn
AUTH_SECRET=<openssl rand -base64 32>
MUNINN_EMAIL=you@example.com
MUNINN_PASSWORD=<any password>
```

Leave the S3 block empty (images go to `public/uploads`) and leave the
`STRIPE_*` variables empty.

```bash
npm run seed    # optional: demo content
npm run dev     # http://localhost:3000
```

The schema is created by the migrations at the first request. `npm run dev`
and `npm run build` first remove `.next` (`npm run clean`).

Set `MUNINN_MODE=multi` to work on sign-up, sharing or moderation.

> **Next.js 16 differs from older versions**: route `params` is a `Promise`
> and the middleware file is `proxy.ts`. Read the guides shipped in
> `node_modules/next/dist/docs/` rather than relying on older tutorials.

### The Android app

```bash
cd mobile
npm ci
npx expo start --web       # quick preview in a browser
npx expo run:android       # on a device or emulator (Android SDK required)
```

Sign in against your development server: from a phone on the same network,
use your computer's LAN address (`http://192.168.x.y:3000`); `npm run dev`
accepts requests from local network addresses. Building an APK and signing
it are described in [mobile/README.md](mobile/README.md).

### The browser extension

Load the `extension/` folder unpacked (`chrome://extensions` → developer mode
→ *Load unpacked*), then enter `http://localhost:3000` in its options. For
Firefox, `npm run extension:zip` and load `extension/dist/firefox/`. Details
in [extension/README.md](extension/README.md).

---

## Before sending a change

### Checks

The CI runs these on every pull request; run them locally first.

```bash
npx tsc --noEmit     # must pass with no error
npx eslint           # see below
npm run build
```

For a change in `mobile/`:

```bash
cd mobile && npx tsc --noEmit && npx expo lint
```

`eslint` is **not** clean at the root, knowingly: the remaining errors are
mostly `react-hooks/set-state-in-effect` on the fetch-on-mount pattern (see
[architecture.md](docs/architecture.md#contributing)). The CI reports them
without failing. Do not add new ones, and do not fix the existing ones one at
a time in unrelated pull requests.

### Look at it in a browser

`tsc`, `eslint` and `next build` have all passed here while the app rendered
a blank page. For any change to the interface, open the page and check it
renders and works, in light and dark themes and at phone width, before saying
it does. Server HTML alone is not proof.

### Commits

- **One fix per commit.** Split by cause, not by file: a commit that bundles
  unrelated repairs cannot be reverted when one of them turns out wrong.
- Message in English: a short imperative title (`Fix the thumbnail cache
  path`, `Add a Caddy overlay for HTTPS`), then a body that says **why** and
  what was wrong, wrapped around 72 columns.
- No generated files, no secrets, no `.env*` file other than the examples.

### Pull requests

Open them against `main`. Describe what
changed and how you checked it; the template lists what is expected. Keep
pull requests focused: two independent fixes are two pull requests.

---

## Changing the database schema

The schema is changed by migrations only (`lib/migrations`), never by
`synchronize`.

1. Edit the entity in `lib/entities/`.
2. Generate the migration against a database that is up to date:

   ```bash
   npm run migration:generate -- lib/migrations/AddSomething
   ```

3. **Add the new class to `lib/migrations/index.ts`.** The app is bundled by
   Next and only runs the migrations listed there; a generated file that is
   not listed never runs.
4. Read the generated SQL before committing it. A rename shows up as a drop
   and an add: rewrite it as `ALTER TABLE … RENAME COLUMN`, or the data is
   lost.

A new column that stores a file must also be added to `lib/storage-refs.ts`,
or `npm run gc:storage` will consider its files unreferenced.

## Documentation

`docs/` must describe the code as it is. When a change alters a setting,
a command or a behaviour described there, update the document in the same
pull request. Every environment variable belongs in
[docs/configuration.md](docs/configuration.md).
