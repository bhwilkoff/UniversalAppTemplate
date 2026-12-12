# Zoom submission: what Ben must decide or confirm

Written December 11, 2026. Nothing here is filed. Each item is something the
repository does not show, so nothing was invented.

## Support page (answered December 11, 2026)

- Answered: support is on weekdays, with a first reply within 2 business days
  at meet@humanshaped.org. Security reports keep the 72-hour notice and the
  2, 7, and 30 day fix windows on the privacy page. `support/index.html` now
  says this and tells Zoom users to use the same address.

## Facts marked "Ben to confirm" in the security drafts (all answered December 12, 2026)

Passkeys on every administrator account, and Ben is the only administrator.
No stored Worker request logs. Supabase is on the free plan, so the weekly
watch exports the database (below). Scans weekly; the site's lockfiles are
checked by the watch, and by hand before each release. Rotation on exposure or
a role change, plus a yearly review. No second person: the watch is the
backup. Zoom contact on an incident: marketplace.security@zoom.us and
meet@humanshaped.org. A2, A3, and A4 now say these things.

Still open, and honest in the documents: a second copy of the weekly export in
Drive (needs Ben's Google consent once; today the export lives in a private
Supabase bucket, which protects against bad migrations and deletions but not
against losing the project).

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
