# Zoom submission: what Ben must decide or confirm

Written December 11, 2026. Nothing here is filed. Each item is something the
repository does not show, so nothing was invented.

## Support page (answered December 11, 2026)

- Answered: support is on weekdays, with a first reply within 2 business days
  at meet@humanshaped.org. Security reports keep the 72-hour notice and the
  2, 7, and 30 day fix windows on the privacy page. `support/index.html` now
  says this and tells Zoom users to use the same address.

## Facts marked "Ben to confirm" in the security drafts

Each appears in `research/zoom/security/` with the same words.

1. Two-factor sign-in on every administrator account (GitHub, Cloudflare,
   Supabase, Google Cloud, Zoom). The record does not say.
2. Who else, if anyone, holds administrator access besides Ben.
3. Whether Cloudflare Workers keep request logs you can read, and for how
   long (A2, A3).
4. Supabase backup and point-in-time recovery: the plan in use and the
   retention it gives (A4).
5. Whether Dependabot reads the `site` branch. The record says it reads the
   default branch, `main`, so the site's own dependencies are covered by
   `npm audit` and `osv-scanner`, run by hand (A4).
6. How often `npm audit` and `osv-scanner` will be re-run after the first
   submission (A5). The drafts say "before each release"; confirm.
7. A rotation interval for keys and tokens. The record shows rotation after
   exposure, not on a schedule (A2, A4).
8. A named backup person to act on an incident if you are unreachable (A3).
9. Whether you have emailed or will email Zoom (a security contact address)
   on an incident that involves Zoom users' data. Z14 says the address is
   still to look up.

## Choices for the submission itself

- Answered December 12, 2026: the docs page is no longer on humanshaped.org.
  The Zoom Worker serves it at
  `https://humanshaped-zoom.benwilkoff.workers.dev/zoom/docs/` (noindex), so
  that is the Documentation URL to give Zoom (Z14 open item 8 closed).
- Answered December 11, 2026: file A2, A3, and A4 (vulnerability management
  procedures), not A5. A5 stays in the repository as a spare. No A1 (penetration
  test summary) exists.
- Answered December 12, 2026: both Z14b migrations are applied to the live
  project (read from its migration list as teachers_read_and_guest_exchanges
  and anon_reads_cohorts_columns); A4's mark can go.
- Answered December 12, 2026: Request to Share goes first. Production items
  (guest mode, allow-list reasons, listing text, screenshots, demo video)
  approved as drafted in the checklist; nothing is filed until Ben says go.
- Free Basic account (checked December 12, 2026, read-only, against Zoom's
  Authorization URL FAQ): the page states no account-plan requirement. The
  requirements are the Technical Design part of the build flow and, for any
  "Yes" in the Application Development questions, supporting evidence. Review
  takes 72 hours; an authorization URL lasts 4 weeks with two 4-week
  extensions (90 days); 10 test installs for an account-level beta app (more
  on request to marketplace.security@zoom.us). Not proven until the dashboard
  accepts the filing.
