# Zoom submission: what Ben must decide or confirm

Written December 11, 2026. Nothing here is filed. Each item is something the
repository does not show, so nothing was invented.

## Support page

- TODO (Ben): **support hours.** No file states any. Zoom's Links & Support
  field wants them. Needed: days, hours, and time zone, or "no fixed hours".
- TODO (Ben): **first-response time for support.** The privacy page promises
  an answer within 30 days to privacy questions and removal requests, and
  fix windows of 2, 7, and 30 days for security flaws. It gives no first
  response time for ordinary support. Needed: one number (for example,
  "within 2 business days") that you are willing to keep.
- Until then `support/index.html` says neither. It does now say that Zoom's own
  terms apply in Zoom (also in `terms/index.html`).

## Facts marked "Ben to confirm" in the security drafts

Each appears in `research/zoom/security/` with the same words.

1. Two-factor sign-in on every administrator account (GitHub, Cloudflare,
   Supabase, Google Cloud, Zoom). The record does not say.
2. Who else, if anyone, holds administrator access besides Ben.
3. Whether Cloudflare Workers keep request logs you can read, and for how
   long (A2, A3).
4. Supabase backup and point-in-time recovery: the plan in use and the
   retention it gives (A5).
5. Whether Dependabot reads the `site` branch. The record says it reads the
   default branch, `main`, so the site's own dependencies are covered by
   `npm audit` and `osv-scanner`, run by hand (A5).
6. How often `npm audit` and `osv-scanner` will be re-run after the first
   submission (A5). The drafts say "before each release"; confirm.
7. A rotation interval for keys and tokens. The record shows rotation after
   exposure, not on a schedule (A2, A5).
8. A named backup person to act on an incident if you are unreachable (A3).
9. Whether you have emailed or will email Zoom (a security contact address)
   on an incident that involves Zoom users' data. Z14 says the address is
   still to look up.

## Choices for the submission itself

- Whether an unlisted, noindex page at `/zoom/docs/` counts as "not public"
  while the app is shared (Z14, open item 8). If Zoom objects, the page can
  move behind the Worker host instead.
- Whether to submit A1 (penetration test summary): none exists, so the three
  artifacts chosen are A2, A3, and A5, plus the first draft's A4 if you
  prefer it to A5 (Z14 recommended A4).
- Whether Request to Share (beta URL) or a first Production submission goes
  first. The checklist covers Production; Request to Share needs a subset.
- Whether a free Basic account may file at all (Z14, unconfirmed).
- Production Guest Mode, the Production domain allow list reasons, listing
  text, screenshots, and the demo video are yours to approve (see
  SUBMISSION-CHECKLIST.md).
