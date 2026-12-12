# Shipping a Zoom app: the Zoom App Marketplace

Read with `zoom-apps` and `store-submission-playbook`. Everything here was
done in December 2026 on a free Basic account for a live-session app, from the
dashboard and Zoom's own documentation. Zoom's pages change: re-read the
on-screen requirements before filing.

## The path

1. **Develop** the app in Development mode (a free Basic account can own it).
2. **Request to Share** (a beta authorization link outside your account) from
   the Production tab's Beta Test page. It needs the Technical Design section
   complete, security evidence, and policy URLs. Review takes about 72 hours;
   the link lasts 4 weeks plus two 4-week extensions (about 90 days); an
   account-level beta app gets 10 test installs (100 for a user-level app;
   more through marketplace.security@zoom.us). A shared app's information
   cannot be made public.
3. **Publish** to the Marketplace from the Publish page: the listing, EU
   fields, and a Marketplace review.

**The Request to Share button submits at once.** There is no confirmation
dialog: the page says "Request Sent" and then "Request in Review". Never press
it to see what it asks. Get the owner's yes at the button, and never press any
submit control to look.

## Technical Design

Overview (five items) and Security (three) must both be complete.

- **Technology stack:** a rich-text field capped at 2,000 characters. Lead with
  the founding privacy rule, then the stack, the SDK APIs used, the scope, the
  hosting, and pinned library versions.
- **Architecture diagram:** one PNG, PDF, JPG, JPEG, DOCX, or MOV. A boxes and
  arrows picture of every service that touches Zoom.
- **Application Development questions:** an SSDLC (yes, with a document), SAST
  or DAST (yes, with tool output), and third-party penetration testing (answer
  honestly; "No" is allowed). Any Yes needs evidence.
- **Additional documents:** the policies below. A multi-file input keeps only
  the first file, so upload one file per call, and check the list afterward.
- **Security tab:** TLS 1.2 or above (yes, measure it); webhooks (answer for
  what the app does; an app with none answers No); and "does the application
  collect, store, log, or retain Zoom user data" with a protection answer. An
  app that holds a display name and a room code for the life of a room says Yes
  and says how long, where, and how protected. Never a cold guess: write it from
  the documented record.
- Edits made after submission still saved. Zoom does not say which fields a
  section's "required (N)" count means: open each tab and read it.

## The evidence Zoom accepted as tool output

Zoom: "Custom-written summaries are not accepted as scan evidence."

- **SAST:** CodeQL (a workflow on the branch that ships). Triage every alert,
  dismiss each with a reason and a written triage note, and screenshot the Code
  scanning page showing 0 open. A weekly `schedule:` on a non-default branch
  never fires; rely on push plus another scheduler (`ci-fleet-engineering`).
- **DAST:** OWASP ZAP passive baseline, run with an automation plan
  (`zap.sh -cmd -autorun plan.yaml`: spider one minute per page, passive scan,
  `traditional-html` report) against the host Zoom loads, plus a triage note
  per finding (fixed, intentional, or accepted with the reason). Install it with
  Homebrew's `zap` cask. A spider submitted a GET form and put an email in a
  URL: every form is `method="post"`, with a test.
- **Components:** `npm audit`, OSV-scanner, and the database advisor's output.
- **Policies (any three of five):** security policy, incident management and
  response, vulnerability management; a penetration-test summary and an
  infrastructure policy are the other two. Describe only what exists: a claim
  that a weekly scan runs must be true the day you file. Say "passkeys" for
  administrator sign-in, not "two-factor". For a one-person project, name the
  automation that stands in for a second person.
- **Evidence stays out of git:** the repository is public; keep reports in a
  private folder, and never put an owner's address, phone, or email in the repo.
- **PDFs:** with no LaTeX, convert Markdown to HTML with pandoc and print with
  headless Chrome (`--print-to-pdf`). Give each PDF a clean header: no "draft",
  no "to confirm", no repo paths.

## The domain allow list

Two layers block a resource in Zoom, and it must pass both: the Marketplace
**Domain Allow List** (a per-mode list; each new domain asks for a one-line
reason) and your Worker's own Content-Security-Policy. Add a test that every
outside script, style, and font host a Zoom page loads is in the Worker's
policy.

The Production review flags hosts that "permit serving user-generated content"
(public CDNs and raw-file hosts such as `cdn.jsdelivr.net`, `unpkg.com`,
`cdnjs.cloudflare.com`, `raw.githubusercontent.com`) and "invalid SSL", with no
reason box. The fix is to **self-host the pinned library files** on your Worker
as static assets, rewrite the CDN URLs to them for Zoom only (HTML and a listed
set of scripts), and degrade a feature that would proxy a stranger's repository
through your origin with a plain sentence (that would run their code
same-origin with your app). Learners' own `*.github.io` sites passed.

**Workers Free numbers** (Cloudflare docs, read December 12, 2026): 100,000
dynamic requests a day for the whole account, shared by all Workers; 10 ms CPU;
25 MiB per static asset; 20,000 static assets per Worker; requests for static
assets are free and unlimited unless `run_worker_first` matches the path.

## The listing

- Name, company, short description (150 characters), long description (2,000),
  links (privacy, terms, support, documentation). The documentation URL must be
  a Zoom-specific page on adding, using, and removing the app; serve it only
  from the Worker host if the app is shared, so no public page announces it.
- **Marketplace category:** pick from Zoom's list (Learning & Development fits
  live teaching). **Industry vertical:** Zoom's own note says Education brings
  extra review and to leave the vertical blank for adult and professional
  learning.
- **Other marketplaces?** Answer honestly; a Yes names the other store.
- **Sizes:** gallery images exactly 1200 by 780 (up to six; one video of 40 MB
  or less counts as one, leaving five images), cover 1824 by 176 with limited
  text, icons 160 by 160 or larger and under 1 MB. The gallery input keeps one
  file per upload: upload each image on its own and look at the tiles. The
  cover opens a crop dialog and saves only after you press **Done**.
- **Gallery content:** real, warm, uncontroversial teaching content, never test
  or filler text. Nothing may mention another platform: read every frame and run
  `tesseract` over it for forbidden words.
- Renaming the app renames it in Zoom's Apps list immediately.

## EU and discoverability

"Available in the EU" defaults on and needs a business name, address, email,
phone, and a self-certification declaration. For a **trader** (an app that
charges) it also wants a bank name, the last four digits of an account, a trade
register number, and an identification document. Zoom's document says a
non-trader emails integration.testers@zoom.us to have the trader fields
removed, and that turning the toggle off clears every field. An agent never
enters financial or identity details; the owner decides between the toggle, the
email, or entering them. Production publish stays blocked until every counted
field is satisfied.

## Privacy answers

Lead with what a person keeps of their own data, worded from the live privacy
page, claiming nothing the page does not say. A first draft that said answers
live in the person's own Drive was wrong for cohorts and was replaced before it
mattered.
