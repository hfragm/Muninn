# Security policy

## Reporting a vulnerability

**Please do not report security problems in a public issue, discussion or
pull request.** Report them privately, by either:

- **GitHub**: [*Report a vulnerability*](https://github.com/hfragm/Muninn/security/advisories/new)
  in the repository's **Security** tab (private security advisory), or
- **e-mail**: **support@helptech-info.fr**, with "Muninn security" in the
  subject.

Include what you can of: the affected component (server, Android app,
browser extension), the version or commit, the steps to reproduce, and the
impact you see. A proof of concept helps; please do not access, modify or
delete data that is not yours, and do not test against other people's
servers.

What to expect:

- an acknowledgement within **5 working days**;
- an assessment, and a fix or a mitigation plan, as soon as possible, kept
  private until a fixed version is available;
- credit in the advisory and the changelog if you wish.

Reports in French or English are both fine.

## Supported versions

Muninn is released from the `main` branch. Security fixes go into the latest
release only; there are no maintained older branches.

| Version | Supported |
|---|---|
| Latest release / `main` | yes |
| Anything older | no: update to the latest release |

The Android app and the browser extension follow the same rule: use the
latest published version.

## Scope

In scope: the code in this repository (the server and website, `mobile/`,
`extension/`, the `Dockerfile` and the files in `deploy/`).

Out of scope: vulnerabilities of an individual self-hosted instance caused by
its own configuration (exposed database port, missing HTTPS, weak secrets),
and issues in third-party dependencies that are already public, unless
Muninn uses them in a way that makes them exploitable.

The hosted service at muninn.asgard-ht.eu runs this code; a vulnerability in
it is reported the same way.

## For people running a server

- Serve Muninn over **HTTPS** only, with a strong random `AUTH_SECRET`.
- Do not publish PostgreSQL's port; the compose file does not.
- Keep the server updated: see [updates](docs/self-hosting.md#updates).
- With `MUNINN_MODE=multi`, anyone who reaches the server can create an
  account.
