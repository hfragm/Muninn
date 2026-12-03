## What and why

<!-- What this changes and the reason. Link the issue: "Fixes #123". -->

## How it was checked

<!-- What you ran and what you looked at. For interface changes: the pages
you opened in a browser (light and dark, phone width), and a screenshot. -->

## Checklist

- [ ] One cause per commit, messages in English that say why (see CONTRIBUTING.md).
- [ ] `npx tsc --noEmit` passes, and `npm run build` succeeds.
- [ ] No new `eslint` error.
- [ ] `mobile/`: `npx tsc --noEmit` and `npx expo lint` pass (if touched).
- [ ] Interface changes were looked at in a browser, not only built.
- [ ] A schema change comes with a migration listed in `lib/migrations/index.ts`.
- [ ] Documentation (`docs/`, `docs/configuration.md` for a new variable) is up to date.
- [ ] No secret, `.env` file or personal data in the diff.
