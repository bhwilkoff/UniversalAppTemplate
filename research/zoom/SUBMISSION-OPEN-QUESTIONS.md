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

- Whether an unlisted, noindex page at `/zoom/docs/` counts as "not public"
  while the app is shared (Z14, open item 8). If Zoom objects, the page can
  move behind the Worker host instead.
- Answered December 11, 2026: file A2, A3, and A4 (vulnerability management
  procedures), not A5. A5 stays in the repository as a spare. No A1 (penetration
  test summary) exists.
- New: whether both Z14b migrations (20261211150000 and 20261211160000) are
  applied to the live project; A4 says Ben to confirm.
- Whether Request to Share (beta URL) or a first Production submission goes
  first. The checklist covers Production; Request to Share needs a subset.
- Whether a free Basic account may file at all (Z14, unconfirmed).
- Production Guest Mode, the Production domain allow list reasons, listing
  text, screenshots, and the demo video are yours to approve (see
  SUBMISSION-CHECKLIST.md).
