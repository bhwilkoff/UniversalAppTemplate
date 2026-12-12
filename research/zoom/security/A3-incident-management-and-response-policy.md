# Human Shaped incident management and response policy

Draft for Zoom's security artifact A3, December 11, 2026. Not yet reviewed by
Ben. Offered by Learning is Change, Inc. Anything marked "Ben to confirm" is
listed in `research/zoom/SUBMISSION-OPEN-QUESTIONS.md`.

## What counts as an incident

Anything that exposes, changes, or loses someone's information, or lets someone
do what the rules say they cannot, including a leaked key or token, a database
rule that is too open, a service that is down, and a page that carries harmful
code.

## Who responds

Ben Wilkoff, who makes Human Shaped, leads every response. Human Shaped has one administrator, so the plan
for a day he cannot be reached is automation, not a second person. A weekly
watch (`supabase/functions/watch`) scans the site's dependencies and opens an
issue in a private repository when it finds something or fails, which GitHub
emails to him, and the same run saves a dated export of the database in a
private bucket, the newest eight kept, so that a bad day can be recovered
from. The 72-hour notice below still applies; it starts when he sees the
issue.

## How we find out

- Reports to meet@humanshaped.org or in the discussions on GitHub, from anyone.
- Alerts from GitHub secret scanning, push protection, Dependabot, and CodeQL.
- The weekly watch, which opens an issue when a dependency has a known
  vulnerability or when the scan or the database export fails.
- Our own testing, which runs on the live site in labeled test cohorts and in
  real calls.
- Supabase's security advisor, run on our database (first triaged December 11, 2026). It is run again before each release.

## The steps

1. **Notice and record.** Write down when and how it was found.
2. **Contain.** Revoke any exposed token or key. Take the affected Worker,
   function, or page offline, or roll it back to the last good commit. Keep a
   repository off the stage with the rooms Worker's block list. Turn the
   feature off.
3. **Understand.** Find what was exposed, to whom, and for how long, from the
   public commit history, the database, and the logs Cloudflare, Supabase, and
   GitHub keep. Measure before settling on a cause.
4. **Fix and verify.** Ship the fix and see it work in the real product, in a
   real call where that matters, before calling it fixed. Add a test that
   fails without the fix.
5. **Tell people.** If information Human Shaped keeps about someone is seen or
   taken by someone who should not have it, we tell the people affected within
   72 hours of finding out, saying what happened, what it touched, and what we
   are doing about it. If Zoom users' data is involved, we also tell Zoom; we write to
   marketplace.security@zoom.us and to meet@humanshaped.org. If Google user data is
   involved, we tell Google.
6. **Learn.** Record the cause and the rule that prevents it in `DECISIONS.md`,
   in public, without anyone's personal information.

## Fix windows

A security flaw reported to us is fixed within 2 days if it is the most
serious, 7 days if serious, and 30 days for any other, and the reporter is told
when it is fixed. These are the numbers on the privacy page.

## Examples from the record

These happened and were handled this way (all in `DECISIONS.md`): a browser key
flagged by secret scanning was reviewed and closed with its reason written down
(October 12, 2026); two pages echoing each other through the session relay were
found in a two-account test, contained, and prevented by a rate rule (December
2); account deletion refused by database guards was found by testing and fixed
with a rule every later guard must follow (November 24); and Supabase's advisor
found two over-open database rules, which were closed with a migration the same
day and proved with role-simulated queries (December 11, 2026).

## Practice

The steps are rehearsed by the ordinary work of running real cohorts, not by a
separate drill. A tabletop exercise before the first public release: Ben to
confirm.
