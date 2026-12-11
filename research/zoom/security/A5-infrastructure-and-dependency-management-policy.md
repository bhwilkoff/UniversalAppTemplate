# Human Shaped infrastructure and dependency management policy

Draft for Zoom's security artifact A5, December 11, 2026. Not yet reviewed by
Ben. Offered by Learning is Change, Inc. Anything marked "Ben to confirm" is
listed in `research/zoom/SUBMISSION-OPEN-QUESTIONS.md`.

## Infrastructure

| Piece | What it is | Where it is managed |
|---|---|---|
| Site | Static pages from the `site` branch on GitHub Pages, at humanshaped.org | GitHub; changes are commits |
| Zoom host | A Cloudflare Worker that serves the site to Zoom's in-meeting browser and adds Zoom's four required security headers (`tools/zoom-host/`) | Cloudflare Workers, deployed with `tools/cf.sh` |
| Rooms, session relay, video, model list | Cloudflare Workers, one with Durable Objects for each room (`tools/rooms/`, `tools/session-relay/`, and others) | Cloudflare Workers, deployed with `tools/cf.sh` |
| Database and functions | Supabase Postgres with row-level security, Edge Functions, and Storage (`supabase/`) | Supabase; every change is a numbered migration in the repository |
| Sign-in and files | GitHub and Google, under permissions each person grants | The person's own accounts |

No server is run by hand, and there is no machine to patch. Operating system,
runtime, and platform updates for Workers, Pages, and Supabase are done by those
providers.

## Changes to infrastructure

- Database changes are migrations kept in the repository, and the policy suite
  runs all of them against a throwaway Postgres before a rule is trusted.
- A Worker is deployed only with a scoped Cloudflare token kept in the macOS
  login Keychain and passed to the deploy tool through a pipe. The token is
  never on a command line or in a file.
- A deploy of the Zoom host is followed by a check of the live response and its
  security headers.
- Providers' security pages are the record of their own controls: Supabase
  (https://supabase.com/security), Cloudflare, GitHub, and Google.

## Dependencies

- Third-party libraries are pinned to exact versions, so an upgrade is always a
  deliberate change. Vendored bundles, such as the drawing board, carry
  `overrides` that pin patched versions of their own dependencies.
- **GitHub Dependabot alerts** are on for the repository. Dependabot reads the
  default branch, `main`, so it does not cover the site's own manifests. Ben to
  confirm whether that is acceptable or whether to point it at `site`.
- **`npm audit` and Google's `osv-scanner`** are run by hand over the site's
  lockfiles (`tools/board`, `tools/credential`). On December 11, 2026, `npm
  audit` reported 0 vulnerabilities and `osv-scanner` reported "No issues
  found" for both lockfiles. They are re-run before each release; how often
  after that: Ben to confirm.
- **GitHub CodeQL** analyzes the site's JavaScript and TypeScript on every push
  to `site` and every Monday (`.github/workflows/codeql.yml`), with third-party
  and generated paths excluded.
- **GitHub secret scanning and push protection** are on.
- Some script tags for CDN libraries do not carry integrity hashes yet; adding
  them is planned work.

## When a dependency has a flaw

The fix windows on the privacy page apply: 2 days for the most serious, 7 for
serious, 30 for any other. The fix is an exact-version bump or an override,
checked by the test suite and, where the code runs in a call, in a real call.
An alert that does not apply is dismissed with its reason written down.

## Keys and access

Keys and tokens are held in the login Keychain, scoped to what each tool needs,
and revoked and replaced after any exposure. A schedule for routine rotation,
and two-factor sign-in on every provider account: Ben to confirm.

## Backups and recovery

The site and Workers are rebuilt from the repository, which is public and
mirrored by every clone. Supabase keeps backups of the database; the plan and
the retention it gives: Ben to confirm.
