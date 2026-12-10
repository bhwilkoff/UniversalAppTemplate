# Z14: Request to Share, drafted for Ben

December 10, 2026. Ben chose "Start Request to Share now" on Z6. This file
holds everything Zoom's Request to Share asks for, a draft answer to each,
the paragraphs the privacy page would need before Zoom reads it, and the
security evidence and how it is gathered. Nothing here has been filed or
uploaded, and nothing in section 4 has been applied to the site.

**Revised the same day, after Ben's correction of the first draft.** Ben:
"We have multiple people who are using the platform and who have tested it
thoroughly. We have an entire methodology for human-shaped app development
that specifically centers the human within the process. None of what you
are describing is accurate for how we have developed this app. We should
use the full context of how human shaped is built. We have had privacy and
security in mind from the very beginning, and we have documented it
thoroughly." The first draft described a one-person, AI-written project
meeting privacy for the first time, and that was wrong. Every statement
below about how Human Shaped is built now comes from the documented record
and names its source: a file, a `DECISIONS.md` entry with its date, or a
commit on the `site` branch. Where the record does not show a practice,
the item is listed as open for Ben at the end, and nothing is filled in.

**Ben's answers of December 10, 2026** (`research/zoom/README.md`): the
company is **Learning is Change, Inc.**; **CodeQL** runs on the `site`
branch from `.github/workflows/codeql.yml`; and **Dependabot alerts** are on
for the repository.

Zoom's pages in section 1 were read on December 10, 2026. Where they
disagree with each other, both are named.

---

## 1. What Zoom asks for

### Where the request lives

In the app's build flow, under **Production**, the **Beta Test** page has a
**Share App** section, and **Request to Share** sits there. Zoom reviews
each request case by case. Before the button does anything, the
**Technical Design** section has to be complete.
https://developers.zoom.us/docs/distribute/sharing-private-and-beta-apps/
https://developers.zoom.us/docs/build-flow/prep-app-for-prod/

### Every field and document

| # | What Zoom asks for | Required? | Source |
|---|---|---|---|
| T1 | **Technology stack**: languages and frameworks; third-party libraries, SDKs, and dependencies, with versions where possible; the external and internal APIs the app uses or exposes; and the infrastructure (cloud services, databases, hosting) | Yes ("We require this information") | https://developers.zoom.us/docs/build-flow/technical-design/ |
| T2 | **Architecture diagram**, with extra flow diagrams where they help, showing every service and component that touches Zoom, plus the databases, servers, and third-party apps the app needs | Yes ("This information is required") | same |
| T3 | **Application Development questions**: yes/no attestations. Any "Yes" needs supporting evidence (screenshots, PDFs, diagrams, or documents), which Zoom treats as confidential | Yes, but the questions themselves are not on any public page; they are only in the dashboard | https://developers.zoom.us/docs/distribute/app-submission/authorization-url-faq/ and https://developers.zoom.us/docs/distribute/security-requirements/ |
| D1 | **SSDLC documentation** (upload) | Yes | https://developers.zoom.us/docs/build-flow/technical-design/ |
| D2 | **SAST scan results** (upload): screenshots or official scanner output; "Custom-written summaries are not accepted as scan evidence" | Yes | same |
| D3 | **DAST scan results** (upload), on the same terms as SAST | Yes | same |
| D4 | **The app's privacy policy** (upload) | Yes | same |
| A1-A5 | **Any three of five** security artifacts: (A1) executive summary of a penetration test, (A2) security policy, (A3) incident management and response policy, (A4) vulnerability management procedures, (A5) infrastructure and dependency management policy | Three of the five | same, and https://developers.zoom.us/docs/distribute/sharing-private-and-beta-apps/ |
| R1 | **TLS 1.2 or higher** | Yes | same |
| L1-L4 | **Links & Support**: Support URL, Documentation URL (adding, using, and removing the app, including how user data is handled after removal), Terms of Use URL, Privacy Policy URL. Terms and privacy appear on the authorization page a person sees when they add the app | "Required for all apps"; whether the build flow demands them before Request to Share is **unconfirmed** | https://developers.zoom.us/docs/build-flow/app-listing/links/ |

One Zoom page reads differently: a search summary of Zoom's docs said a
publishable or beta URL needs a penetration test report too. The current
Technical Design page, the sharing page, and the security requirements page
all say "any three of five," with the pen test only one choice, so this
draft follows them.

### What the privacy policy has to say

Zoom checks the policy against these rules:

- It "must comprehensively disclose how your app accesses, collects, uses,
  maintains, and shares Personal User Data," and explain data retention.
  https://developers.zoom.us/docs/distribute/app-review-guidelines/
- It must "describe how a user can fulfill their Personal User Data access
  requests, including accessing or deleting the user's Personal User Data,"
  and tell people their data subject rights and how to use them. (same, and
  https://developers.zoom.us/docs/build-flow/app-listing/links/)
- Any third party that receives Personal User Data must give "the same or
  equal protection." https://developers.zoom.us/docs/distribute/app-review-guidelines/
- The company name in the policy and the terms must match the app's company
  name, and both must be on a domain the company owns (no Google Drive or
  Dropbox). https://developers.zoom.us/docs/build-flow/app-listing/links/
  and https://developers.zoom.us/docs/distribute/app-submission/privacy-review.md
- Sensitive data (health, biometrics, beliefs, and the like) must be
  explained and consented to. We read none.
  https://developers.zoom.us/docs/distribute/app-submission/privacy-review.md
- Apps "must not be primarily intended for users under the age of 16."
  https://developers.zoom.us/docs/distribute/app-review-guidelines/

### What Zoom's security requirements expect behind the documents

From https://developers.zoom.us/docs/distribute/security-requirements/:
a secure SDLC aligned with an industry standard (NIST SSDF and OWASP are
named, not mandated); SAST, DAST, and open source component analysis before
new features deploy; regular penetration testing; encryption in transit
(TLS 1.2+) and at rest; regular rotation of keys, secrets, and passwords;
input validation and least privilege; logging of who accessed what and
when, with a SIEM suggested; and keeping libraries patched.

### Limits and conditions

- Zoom answers within 72 hours of everything being complete (the FAQ), or
  "no longer than 3-4 business days" (the sharing page), longer if they ask
  questions. An approved URL shows **Approved** and Zoom sends an email.
- The URL works for **4 weeks** for new installs, then two **4-week
  extensions** through **Request Extension**, so about 90 days in all.
  People who added the app keep it after the URL expires.
- Caps: **10** adds for an account-level app, **100** for a user-level app.
  Ours was made user-managed (tick 6), so 100. More can be asked of
  marketplace.security@zoom.us, with a reason.
- While shared, the app's information can't be made public, and Zoom's name
  and marks can't be used to represent it, so no page on humanshaped.org
  may announce "Human Shaped for Zoom" until it is published.
- Publishing the app later voids these URLs.
- Questions go to integration.testers@zoom.us.
- **Unconfirmed:** whether a free Basic account may file a request at all.
  No page says.

https://developers.zoom.us/docs/distribute/sharing-private-and-beta-apps/
https://developers.zoom.us/docs/distribute/app-submission/authorization-url-faq/

---

## 2. The record these answers rest on

This is a short map of what the repository already documents about how
Human Shaped is built, tested, and kept private. The draft answers in
section 3 quote from it. Paths are in the `site` branch of
`bhwilkoff/UniversalAppTemplate` (checked out as `humanshaped-site`) unless
they say "template", which means the `main` branch of the same repository.

### The method: the human stays at the center

- Human Shaped is built with the Human-Shaped method, which lives in the
  template. Its first section, "Why we build," says every feature is
  "built in service of human learning and growth, not to replace thinking,
  but to deepen it," and that "if a feature makes a person more passive,
  reconsider it" (template `AGENTS.md`; the human-facing version is
  template `docs/path/00-why-we-build.md`).
- Before any feature is built, the `learning-orientation-design` skill asks
  whether it should exist, who it touches "including people outside the
  screen," and what people will learn or stop learning (template
  `.claude/skills/learning-orientation-design/`; required by
  `research/sessions-loop/README.md`: "Before any feature:
  `learning-orientation-design`").
- The roles are written down. The method "takes the mechanical work off
  people's hands and leaves them the learning"; for the owner, "deciding,
  judging and using stay theirs," and the agent proposes rather than
  decides. Every round is **write** (values, features, and feedback are
  recorded), **play** (the owner uses and probes what was built on real
  devices; "you are never the tester"), and **publish** (it goes out to
  other people, "and their feedback drives the next round") (template
  `AGENTS.md`). The site's support page says it openly: "Ben Wilkoff built
  humanshaped.org with an AI agent, Claude" (`support/index.html`).
- "Verified" has one meaning: "seen working in real Chrome and, for
  anything in Meet, a real call with the test profiles ... 'Tests pass' is
  not verified" (`research/sessions-loop/README.md`). The template's prime
  rule is that "the agent is never the tester" and a change ships only on
  "external observation" (template `docs/AUTONOMOUS-LOOPS.md`, section 1),
  and its thirteen engineering disciplines include "a test is not a test
  until you have seen it fail" and "verify on the glass, in the
  environment that ships" (template `docs/ENGINEERING-PROCESS.md`).
- Every decision is written as a rule with its **Why** and **How to
  apply**, starting October 2, 2026 with Ben's launch answers
  (`DECISIONS.md`, about 180 KB of entries). Binding design documents
  govern the surfaces: `ADDON-DESIGN.md`, `SESSION-DESIGN.md`,
  `COHORT-DESIGN.md`, `PAGES.md`, and `JOURNEYS.md`, which was written on
  October 23 "from an audit of the code and the live data ... not from
  what earlier notes say the site does."

### Privacy from the first day

- The data rule was set on October 2, 2026, before any feature was built:
  "Students own their data, on GitHub. The hub owns only what students
  choose to share while in a cohort. After someone leaves, the hub owns
  nothing of theirs, and never owns their software. Storage is in the US"
  (`DECISIONS.md`, "Data").
- The privacy page has existed since October 3, 2026, and has been changed
  in 303 commits since, each time in step with the feature it describes
  (`git log -- privacy/index.html`). The rule is "Change the public
  promise in the same commit as the practice" (`DECISIONS.md`, "A session
  keeps what happened," November 6, 2026). The page lists every item kept,
  who can see it, and when it goes away, and says the site has "no website
  analytics, no tracking pixels, and no advertising cookies" and that
  nothing is "used to train an AI model" (`privacy/index.html`).
- Least privilege toward Google is documented scope by scope: `drive.file`
  only, never the rest of a person's Drive (`DECISIONS.md`, "Exchanges,"
  October 11); calendar free/busy read in the browser, "revokes the
  permission once read, and saves nothing" (`DECISIONS.md`, "Finding a
  weekly time," October 9); a Drive token is passed to the Meet panel only
  if "every permission is `drive.file`, `drive.install`,
  `meetings.space.created`, or `calendar.events.owned`," and "never goes
  through the relay or Supabase" (`DECISIONS.md`, A7, December 9). An
  internal script with broad scopes was moved out of the public app's
  Cloud project so that "requested scopes match the app" (`DECISIONS.md`,
  "The cohort script lives outside the public app's project," December 3).
- Consent is designed in. A session is recorded only after the leader
  says so aloud and in the chat, everyone sees that it is recording, and a
  breakout room is recorded "only when its leader asks and nobody in it
  declines" (`DECISIONS.md`, December 4; `privacy/index.html`). Software
  reads talk time from Meet's speaking border rather than by telling
  voices apart, "keep no voiceprints," and transcripts are written by an
  open speech model on the job's own computer "so no outside service hears
  them" (`DECISIONS.md`, "A session keeps what happened," November 6–7).
  The leader's panel says "Not recording" until the recorder runs
  (`ADDON-DESIGN.md`, "Say when the session is not recording," December 9).
- Deletion is real and tested. Deleting an account deletes what it holds;
  names leave shared boards; a leader's deletion keeps the cohort for its
  learners. When testing showed that some guards refused deletion, the
  rule `private.only_forgets` was made "the first line of every guard"
  (`DECISIONS.md`, "Names stay on notes, and leave with the account" and
  "A leader can delete their account, and the cohort stays," November 24).
- Confidentiality is built into tools that collect answers: a time poll's
  link carries "122 random bits that no server log or referrer carries"
  (October 9); the end-of-cohort survey shows answers without names, "and
  only once at least three people have answered" (`DECISIONS.md`, G2,
  December 9); the site says "only what the site knows" about learners
  and never describes them by what was not recorded (`DECISIONS.md`,
  November 6); images in imported workbooks "have anyone identifiable
  blurred before they come in" (`privacy/index.html`).
- People who use the add-on with no account are kept apart from cohort
  data: open rooms run on Cloudflare, "the only database call a stranger
  makes is `is_cohort_call`, which answers yes or no," and rooms are
  "erased when it ends" (`DECISIONS.md`, "Open rooms stand apart from
  cohorts," November 7).

### Access control and secrets

- Who may read or change each row is enforced by Postgres row-level
  security, "because the site talks to the database straight from the
  browser" (`supabase/README.md`). There are 138 numbered migrations, 54 of
  which enable row-level security, with 325 `create policy` statements
  (`supabase/migrations/`).
- The policy suite, `supabase/tests/test_policies.py`, runs every migration
  against a throwaway local Postgres and "acts as different people and
  checks what each can see and do." It holds 1,578 `check(...)` assertions,
  allowing and refusing, has been updated in 124 commits since October 2,
  most recently December 9, and "was seen to fail when a rule was
  deliberately opened" (`supabase/README.md`).
- Hub-wide rights are four named rights changed on `/admin/` through one
  function that "logs each change to `role_changes`"; you cannot remove
  your own admin right, the hub always keeps one admin, and "agents cannot
  call any of it" (`DECISIONS.md`, October 21, migration 20261021020000).
  A person's own AI agent, if they connect one, "can only read" and "sees
  only what you can see" (`privacy/index.html`).
- The secret service key "never goes in this repository"
  (`supabase/README.md`). Workers deploy with one scoped Cloudflare API
  token held in the macOS Keychain, which "moves only through pipes: never
  echoed, on a command line, or in a file" (`DECISIONS.md`, "Workers deploy
  with one Keychain Cloudflare token," November 30; `tools/cf.sh`). The
  template's hard rule is "Secrets never in git, and never in cleartext on
  disk" (template `AGENTS.md`; `secrets-without-bookkeeping` skill). A
  browser key flagged by GitHub's secret scanning was reviewed and closed
  as public by design, with the reason recorded: limited to one API and to
  `https://humanshaped.org/*`, in a project with no billing account
  (`DECISIONS.md`, "Exchanges," October 12, alert 2).
- Abuse limits are designed and measured: the session relay closes "a
  relay connection that sends more than 100 messages in 10 seconds"
  (`DECISIONS.md`, December 2), and a page reaches the shared stage "only
  after the frame check" (`DECISIONS.md`, December 3).

### Outside review and real use

- **Google Workspace Marketplace:** Google approved the Meet add-on's public
  listing on October 29, 2026 (`tools/meet-addon/README.md`, "Who can use
  it, as of October 29, 2026"; commit "Give the approved Meet add-on its own
  page," October 29). An update was submitted November 30
  (`tools/meet-addon/LISTING.md`), and Google's re-review of the version
  with the Drive app completed December 3; the public listing reads
  "Listing updated: December 2, 2026" (`research/drive-content-type/README.md`).
- **Google OAuth verification:** Google approved the `human-shaped`
  project's verification for the sensitive scopes `calendar.events.owned`
  and `meetings.space.created` on December 8, 2026 (`DECISIONS.md`, "Google
  verified the Calendar and Meet permissions"). The privacy page was
  rewritten for it "permission by permission" (commit, December 3), and
  the reviewers' demo video follows a written process (`DECISIONS.md`,
  "Review videos follow one process," December 3). The rule since then:
  "don't add a sensitive scope or edit the consent screen ... without
  planning a new review."
- **Real cohorts and testers:** Ben opened the first real cohort, with
  Minerva, on October 23 (`JOURNEYS.md`), and it ran through Week 5,
  "Finishing Touches for 1.0," on December 9. What its learners said
  worked and what got in the way is recorded without names, from the
  sessions' recordings, and turned into the next round of work
  (`research/sessions-loop/F-cohort-feedback.md`). Features are tested
  end to end on the live site in labeled test cohorts ("(delete me)") with
  two test learner accounts and in real Meet calls with separate host and
  learner profiles (`JOURNEYS.md`; `BUILDER-LOOP.md`;
  `research/sessions-loop/README.md`). The site has 1,443 commits since
  October 1, 2026, and 148 Node test files in `tools/test/`.
- **Continuous scanning:** GitHub secret scanning and push protection are
  enabled (GitHub API, read December 10); Dependabot alerts are on; CodeQL
  analyzes the site's JavaScript and TypeScript on every push to `site` and
  every Monday (`.github/workflows/codeql.yml`), first run December 10,
  2026, 11:35 UTC, successful.

---

## 3. Draft answers

### T1. Technology stack

> Human Shaped is a static website with no build step: hand-written HTML,
> CSS, and vanilla JavaScript, served from GitHub Pages at humanshaped.org.
> Zoom loads it through a Cloudflare Worker, `humanshaped-zoom`, which
> fetches each page from humanshaped.org and adds the four response headers
> Zoom requires (Strict-Transport-Security, X-Content-Type-Options,
> Content-Security-Policy, and Referrer-Policy). The Worker accepts only GET
> and HEAD requests and stores nothing.
>
> Inside Zoom the app uses the Zoom Apps SDK (`@zoom/appssdk`, loaded from
> appssdk.zoom.us, configured at version 0.16) with these APIs:
> getSupportedJsApis, getRunningContext, getMeetingContext, getUserContext,
> getMeetingUUID, getMeetingParticipants, and onMyUserContextChange. The app
> does not call Zoom's REST API, does not exchange the OAuth authorization
> code for a token, and keeps no Zoom token.
>
> Live session state (slides, a question and its answers, the shared board,
> breakout groups) is held by a second Cloudflare Worker, `humanshaped-rooms`,
> with one Durable Object per meeting, reached over a WebSocket that accepts
> only humanshaped.org and our Zoom host as origins. Accounts, cohorts, and
> what members choose to share are kept in Supabase (Postgres, with every
> table's access decided by row-level security and tested by a policy suite,
> plus Edge Functions in TypeScript and JavaScript), in the United States.
> Sign-in is with GitHub or Google OAuth. Members' own files stay in their
> own GitHub repositories and Google Drive, which the browser reads directly
> with the person's permission.
>
> Third-party code the pages load, each pinned to an exact version:
> supabase-js 2.117.2, marked 18.0.14, DOMPurify 3.4.16, and
> qrcode-generator 1.4.4 from cdnjs and jsDelivr; Google Identity Services
> and the Google Meet Add-ons SDK 1.2.0 from Google; pdf.js 3.11.174 for
> importing slides; jsonld 9.0.0 for checking credentials; Pyodide and webR
> 0.6.0 for interactive models; and Excalidraw 0.18.1 with React 19.2.5,
> bundled with esbuild 0.25.12 and served from our own site. Fonts come
> from Google Fonts (Commissioner). Our Workers and Edge Functions have no
> runtime dependencies beyond their platforms.

Grounding: `tools/zoom-host/worker.js` and its `wrangler.toml`;
`zoom/index.html`; `tools/rooms/worker.js` and `tools/rooms/wrangler.toml`
(`ORIGINS`); `assets/hub-config.js`; `assets/addon-config.js`;
`tools/board/package.json`; `supabase/migrations/` and
`supabase/tests/test_policies.py`; `supabase/functions/`; and the privacy
page's "services" section. The library list comes from a `grep` of every
external `<script src>` and CDN address across the site's HTML and
JavaScript on December 10 (`assets/code-runner.js` and
`assets/ideas-at-play/` for Pyodide and webR, `assets/pptx-import.js` and
`assets/board-pages.js` for pdf.js, `assets/credential-lib.js` for jsonld).
82 of the 118 CDN `<script>` tags across the site's pages carry
Subresource Integrity hashes; the other 36 do not yet (section 5).

### T2. Architecture diagram

Zoom wants a picture. This is the content of it, to be drawn as an image
(a board or slide export, PNG) before filing.

```
 Zoom desktop client (host or participant)
 └─ Zoom App frame ──GET──> humanshaped-zoom Worker (Cloudflare)
      │                       └─GET──> humanshaped.org (GitHub Pages)
      │                                adds 4 headers, stores nothing
      │
      ├─ Zoom Apps SDK (appssdk.zoom.us): meeting number, my role,
      │  screen name, participant UUID, people in the meeting
      │  (read in the frame; today only the meeting number leaves it)
      │
      ├─ WebSocket ──> humanshaped-rooms Worker, one Durable Object per
      │                meeting code: slides, question, answers, board,
      │                typed names; erased when the host ends the room
      │                or a day after its last change
      │
      ├─ HTTPS ──> Supabase (US): "is this meeting code a cohort's?";
      │            for signed-in members, cohort rows under row-level
      │            security
      │
      └─ (optional, by the person) GitHub and Google sign-in; the
         person's own Drive and repositories, read from the browser
```

Flow to draw beside it, **opening the app in a meeting**: Zoom loads
`/zoom/` through the Worker; the page calls `zoomSdk.config`, then
`getMeetingContext`; it turns the meeting number into a room code shaped
like a Meet code (`z..-....-...`, `assets/platform.js`); it opens
`/room/?<code>&in=zoom`, which joins that room's WebSocket. Everyone in the
same meeting lands in the same room. This flow was verified on December 10
with a leader in the Zoom App and a learner in a browser sharing one
session (commit 556d1619e).

One note for the picture: the room code is made from the meeting number by
a fixed formula, so anyone holding the code could work out the number. It
is a label for the room, not a secret, which matches how open rooms are
described on the privacy page.

The split in the picture is itself a documented decision: strangers' rooms
"must never share the cohorts' project," so open rooms run on Cloudflare
and cohort data stays in Supabase (`DECISIONS.md`, "Open rooms stand apart
from cohorts," November 7, 2026).

### T3. Application Development questions

The questions are visible only in the dashboard, under Production,
Technical Design. **Next step (agent, signed in as benwilkoff@gmail.com,
read only):** copy each question into this file, then draft each answer
from sections 2 and 3. I have not guessed them here.

### D1. SSDLC documentation

A draft, to be exported as a PDF from a page on humanshaped.org or from
this file. Each paragraph rests on the record in section 2; the bracketed
sources are for Ben and come out of the exported copy.

> **How Human Shaped is built and kept safe**
>
> Human Shaped is offered by Learning is Change, Inc. and built in the open,
> in a public repository on GitHub, with the Human-Shaped method: a written
> development method whose first rule is that software should serve human
> learning and keep people, not tools, in charge of the decisions that
> matter. In that method an AI coding agent does the mechanical work, and
> the owner decides what is built, judges it, and tests it on real devices
> and in real calls, while the people who use it give the feedback that
> drives the next round. The whole history of the site, more than 1,400
> commits since October 1, 2026, is public, along with the decisions and
> design documents behind it. [template `AGENTS.md`; `support/index.html`]
>
> **1. Decide, in writing, before building.** Every feature begins with
> three questions (should it exist, who does it touch, including people
> who never see the screen, and what will people learn or stop learning)
> and a four-part test of whether it deepens understanding, invites
> participation, supports human agency, and stays clear. Each decision is
> recorded in `DECISIONS.md` as a rule with why it holds and how to apply
> it, and each surface has a binding design document that a change must
> quote or amend first. [`learning-orientation-design`;
> `binding-design-doc-discipline`; `DECISIONS.md`; `ADDON-DESIGN.md`,
> `SESSION-DESIGN.md`, `COHORT-DESIGN.md`, `PAGES.md`, `JOURNEYS.md`]
>
> **2. Privacy by design, with the promise and the practice kept together.**
> The founding rule, set before any code, is that people own their data:
> Human Shaped keeps only what a cohort needs in order to run, reads
> people's work from their own GitHub and Google accounts rather than
> copying it, stores what it keeps in the United States, and keeps nothing
> of someone's after they leave. A change that affects what is kept changes
> the public privacy page in the same commit, so the page has been revised
> more than 300 times since it was published on October 3, 2026. Each
> Google permission is the narrowest that does the job, asked for only when
> the feature that needs it is used, and its token stays in the browser.
> Recording needs the leader to announce it and everyone to see it, and a
> breakout room can decline. Deleting an account deletes what it holds.
> [`DECISIONS.md`, "Data," October 2; "A session keeps what happened,"
> November 6; October 9, October 11, November 24, December 4, December 9;
> `privacy/index.html`]
>
> **3. Access is enforced by the database and proven by tests.** Because
> pages talk to the database from the browser, every rule about who may
> read or change a row is Postgres row-level security, written in numbered
> migrations kept in the repository. A policy suite applies every migration
> to a throwaway Postgres and acts as leaders, learners, guests, and
> outsiders, with more than 1,500 checks of what each is allowed and
> refused; it is updated alongside the migrations and was seen to fail when
> a rule was deliberately opened. Administrative rights are named, changed
> only through one function, and logged, and AI agents cannot call it.
> [`supabase/README.md`; `supabase/tests/test_policies.py`;
> `supabase/migrations/`; `DECISIONS.md`, October 21]
>
> **4. Code that is small, readable, and pinned.** The site is plain HTML,
> CSS, and JavaScript with no build step, so what ships is what was
> written. Third-party libraries are pinned to exact versions, and most
> external script tags carry integrity hashes. Logic lives in small libraries with Node
> tests (148 test files), and a test counts only once it has been seen to
> fail. [`tools/test/`; template `docs/ENGINEERING-PROCESS.md`, discipline 3]
>
> **5. Verified in real use, not only by tests.** A change counts as done
> only when it has been seen working in the real product: in real Chrome,
> and for anything in a meeting, in a real call with separate host and
> learner accounts, in labeled test cohorts on the live site. The agent is
> never the tester. The first full cohort, which ran from October to
> December 9, 2026, was itself a test: its sessions' feedback is recorded,
> without names, and drives the work that follows.
> [`research/sessions-loop/README.md`; template `docs/AUTONOMOUS-LOOPS.md`;
> `JOURNEYS.md`; `research/sessions-loop/F-cohort-feedback.md`]
>
> **6. Outside review.** Google reviewed and approved the Meet add-on for
> the Google Workspace Marketplace on October 29, 2026, and re-reviewed it
> with its Drive integration in December, and Google verified the app's
> use of the sensitive Calendar and Meet permissions on December 8, 2026.
> No new sensitive permission is added without a new review.
> [`tools/meet-addon/README.md`; `research/drive-content-type/README.md`;
> `DECISIONS.md`, December 8]
>
> **7. Secrets and automated security checks.** Secrets never go in the
> repository. GitHub secret scanning and push protection are on, and a
> flagged key is reviewed and either revoked or recorded with the reason
> it is safe. Deploy credentials are scoped and held in the operating
> system's keychain, passed to tools only through pipes. GitHub CodeQL
> analyzes the code on every push and weekly, and Dependabot alerts watch
> dependencies. [`DECISIONS.md`, October 12 and November 30;
> `.github/workflows/codeql.yml`; `supabase/README.md`]
>
> **8. Deploy and record.** The site deploys from the repository's `site`
> branch to GitHub Pages; Workers deploy with the scoped token; database
> changes are numbered migrations. When something fails in real use, the
> cause and the rule that prevents it are written into `DECISIONS.md`, so
> the lesson outlives the fix. [`DECISIONS.md`, "Workers deploy with one
> Keychain Cloudflare token"; template `AGENTS.md`, "Capture the ratchet"]

Every sentence above is true per the record. Point 7's keychain sentence
became true on December 10, 2026: Ben chose to move the Supabase access
token, the credential signing key, and the two remaining keys from files in
`~/.humanshaped/` into the login Keychain (`tools/hs-key.sh`; each checked
byte for byte before its file left; `DECISIONS.md`, "Operator keys live in
the Keychain").

### D2 and D3. SAST and DAST results

**SAST:** CodeQL's first run on the `site` branch finished successfully on
December 10, 2026 at 11:35 UTC and reported 29 open alerts: 27 rated high
(rules including `js/xss-through-dom`, `js/reflected-xss`,
`js/incomplete-sanitization`, `js/double-escaping`,
`js/insecure-randomness`, and `js/unvalidated-dynamic-method-call`) and 2
medium (`js/overly-large-range`). They have not been triaged yet. Zoom wants
the tool's own output, so the upload is a screenshot of the Code scanning
page and the SARIF from the run, after each alert is fixed or dismissed
with its reason. Section 5 adds the open source component analysis Zoom
names.

**DAST:** not produced yet. Section 5 is the plan.

### D4. Privacy policy

Upload a PDF of https://humanshaped.org/privacy/ after the section 4
paragraphs are added. The page already does most of what Zoom checks for:
it says what is collected and why, who can see each item, how long each is
kept, and how to delete it, permission by permission, and it was rewritten
to that standard for Google's verification, which passed on December 8. It
covers the site, the Meet add-on, Google data, open rooms, recordings,
deletion, and the services used. What it lacks for Zoom is narrow: it does
not mention Zoom, does not name Learning is Change, Inc. (the terms and
support pages do), says nothing yet about diagnostics, and has no line on
access requests or age.

### A1-A5. Three security artifacts

Recommended: **A2 security policy, A3 incident management and response
policy, and A4 vulnerability management procedures.** The record shows no
penetration test, so A1 is not available. A5 overlaps with A4 and is a
fallback if Zoom questions one of the three.

**A2. Security policy (draft)**

> **Human Shaped security policy.** Human Shaped is offered by Learning is
> Change, Inc. Ben Wilkoff, who makes Human Shaped, is responsible for its
> security. [`terms/index.html`; `support/index.html`; `privacy/index.html`]
>
> **We keep as little as we can.** People's work stays in their own GitHub
> and Google accounts and is read live, never copied. Human Shaped keeps
> only what a cohort needs in order to run, stores it in the United States,
> and deletes it when the person leaves the cohort or deletes their
> account. Open rooms keep no accounts and are erased when the host ends
> them or a day after their last change. The Zoom app keeps no Zoom token.
> [`DECISIONS.md`, "Data," October 2; "Open rooms stand apart from cohorts,"
> November 7; `privacy/index.html`]
>
> **Each permission is the narrowest that works.** Google permissions are
> asked for only when a feature needs them, their tokens stay in the
> browser, and none is stored on our servers. Sensitive Google permissions
> are used only as Google verified them on December 8, 2026, and none is
> added without a new review. [`privacy/index.html`; `DECISIONS.md`,
> October 9, October 11, December 8, December 9]
>
> **Everything travels encrypted.** Every page and service is served over
> HTTPS with TLS 1.2 or higher, with HTTP Strict Transport Security on the
> pages Zoom loads. Data at rest is encrypted by the services that hold
> it: Supabase encrypts its database, backups, and storage with AES-256
> (https://supabase.com/security), and Cloudflare encrypts Durable Object
> storage (https://developers.cloudflare.com/durable-objects/reference/data-security/).
>
> **Access is enforced by the database.** Who may read or change each row
> is decided by Postgres row-level security and proven by a policy suite of
> more than 1,500 checks. Administrative rights are named, changed in one
> place, and logged, and AI agents cannot change them. A person's own AI
> agent, if they connect one, can only read what that person can see.
> [`supabase/README.md`; `supabase/tests/test_policies.py`; `DECISIONS.md`,
> October 21; `privacy/index.html`]
>
> **Secrets never enter the repository.** GitHub secret scanning and push
> protection are on. Deploy credentials are scoped tokens, kept off the
> repository and passed to tools only through pipes, and a token is revoked
> if it is ever exposed. [`supabase/README.md`; `DECISIONS.md`, November 30;
> template `AGENTS.md` and `secrets-without-bookkeeping`]
>
> **Consent before capture.** Nothing records a session unless its leader
> starts it after saying so, everyone sees that it is recording, a
> breakout room can decline, no voiceprint is kept, and transcripts are
> made without sending audio to an outside service. [`DECISIONS.md`,
> November 6–7 and December 4; `ADDON-DESIGN.md`, December 9]
>
> **Third parties get only what they need.** GitHub, Google, Supabase,
> Cloudflare, and Zoom receive only what the privacy page describes, under
> their own security terms. [`privacy/index.html`, "The services this site
> uses"]

Two sentences need Ben before filing: the account security of the
administrator accounts (open item 3), which the record does not state, and
"a token is revoked if it is ever exposed," which matches the template's
rule and the October 12 review but has never had to be exercised.

**A3. Incident management and response policy (draft)**

The steps below are the practice the record shows each time something has
gone wrong in real use. Examples, all in `DECISIONS.md`: a key flagged by
secret scanning, reviewed and closed with its reason (October 12); two
pages echoing at each other through the session relay, 196,098 requests in
under a minute, found in a two-account test, contained, and prevented by a
rate rule (December 2); account deletion refused by database guards, found
by testing and fixed with a rule every future guard must follow
(November 24); and a session whose recording missed its first half, which
led to the "Not recording" warning (`ADDON-DESIGN.md`, December 9).

> **When something goes wrong.** An incident is anything that exposes,
> changes, or loses someone's information, or lets someone do what the
> rules say they cannot.
>
> 1. **Notice.** Reports arrive at meet@humanshaped.org, in the discussions
>    on GitHub, from cohort leaders and learners, through GitHub's secret
>    scanning, Dependabot, and CodeQL alerts, and from our own testing in
>    real calls. [`support/index.html`]
> 2. **Contain.** Revoke any exposed token or key; take the affected
>    Worker, function, or page offline or roll it back to the last good
>    commit; keep a repository off the stage through the rooms Worker's
>    block list; or turn the feature off. [`DECISIONS.md`, November 7
>    (`BLOCKED_REPOS`)]
> 3. **Understand.** Find what was exposed, to whom, and for how long, from
>    the public history, the database, and the logs Cloudflare, Supabase,
>    and GitHub keep. Measure before deciding on a cause. [template
>    `docs/ENGINEERING-PROCESS.md`, discipline 5]
> 4. **Fix and verify.** Ship the fix and see it working in the real
>    product, in a real call where it matters, before calling it fixed.
>    [`research/sessions-loop/README.md`]
> 5. **Tell people.** Write to everyone affected, plainly, with what
>    happened and what they can do. Tell Zoom when Zoom users' data is
>    involved, and Google when Google user data is.
> 6. **Learn.** Record the cause and the rule that prevents it in
>    `DECISIONS.md`, in public, without anyone's personal information.

Step 5's window is **72 hours** from finding out (set by Ben December 10, 2026, and published on the privacy page, "If something goes wrong"). Zoom's contact
address for its own notice is still to look up when filing.

**A4. Vulnerability management procedures (draft)**

> **Finding and fixing weaknesses.** GitHub CodeQL analyzes the site's
> JavaScript and TypeScript on every push to the `site` branch and every
> Monday. Dependabot alerts watch the repository's dependencies, and GitHub
> secret scanning with push protection guards against committed secrets.
> Third-party libraries are pinned to exact versions, so an upgrade is
> always a deliberate change, and most external script tags carry
> integrity hashes. Access rules are tested by the policy suite whenever they
> change. [`.github/workflows/codeql.yml`; `supabase/tests/test_policies.py`]
>
> Each finding is fixed, or dismissed with its reason written down, such as
> a vendored file we do not run in a way that exposes the weakness. A fix
> is verified in the real product before it is called done.
>
> Anyone can report a weakness to meet@humanshaped.org.

> The most serious flaws are fixed within **2 days** of learning of them,
> serious ones within **7 days**, and every other within **30 days**, and the
> reporter is told when it is fixed (set by Ben December 10, 2026, and published on the privacy page, "If something goes wrong").

The report's first answer comes with the fix-time window. The 29
CodeQL alerts from the first run (D2) are the first use of this procedure.

### R1. TLS 1.2 or higher

Measured December 10, 2026, against our own Worker
(`humanshaped-zoom.benwilkoff.workers.dev`) with `openssl s_client`: TLS 1.2
and TLS 1.3 both negotiate. TLS 1.1 could not be tested because this Mac's
OpenSSL refuses to offer it. `curl -I` on `/zoom/` returned 200 with all
four headers. Draft answer:

> Yes. Every host the app uses (humanshaped.org on GitHub Pages, our
> Cloudflare Workers, and Supabase) serves HTTPS with TLS 1.2 and 1.3, and
> the app's own pages send Strict-Transport-Security with a one-year
> max-age.

### L1-L4. Links & Support

| Field | What exists | Ready? |
|---|---|---|
| Support URL | https://humanshaped.org/support/ (where to ask, meet@humanshaped.org, what you can do yourself) | Mostly. Zoom wants support hours and a first-response time, which the page doesn't give, and it speaks only of Meet |
| Documentation URL | Nothing for Zoom | **No.** Needs a page on adding, using, and removing the app, including what happens to data after removal. Since a shared app's information can't be made public, it should be unlisted (`noindex`, linked from nowhere) until the app is published. Whether an unlisted page satisfies "not public" is open item 8 |
| Terms of Use URL | https://humanshaped.org/terms/ | Mostly. Already names Learning is Change, Inc. (`DECISIONS.md`, October 4, 2026); it speaks only of Meet, so one sentence on Zoom's own terms applying would close it |
| Privacy Policy URL | https://humanshaped.org/privacy/ | **No** until section 4 is added; otherwise it already meets Zoom's checks (D4) |

---

## 4. What the privacy page must add to cover Zoom

The privacy page is not starting from nothing. It has been kept since
October 3, 2026, revised in step with each feature (303 commits), and
rewritten permission by permission for Google's verification, which passed
on December 8 (section 2). What follows only extends it to Zoom and closes
three gaps Zoom's rules name. These are proposed paragraphs, not applied.
They describe what the code does today, and the paragraphs marked **for
later** describe what build steps Z9 to Z13 plan to do; by the rule in
`DECISIONS.md` ("Change the public promise in the same commit as the
practice," November 6, 2026), those go in only with the code that does it.

### What the Zoom app reads today (from the code)

- `zoom/index.html` asks Zoom for seven APIs, but in normal use it calls
  only `getMeetingContext`, which returns the meeting number and topic. It
  turns the number into a room code (`assets/platform.js`) and sends only
  that code onward. The topic is never used or sent.
- With `?diag` in the address, the page shows the person's own user
  context (participant ID, participant UUID, role, screen name), the
  meeting UUID, and the people in the meeting, on their own screen only.
  Nothing is sent.
- The room page then works as any open room does: the code goes to the
  rooms Worker on Cloudflare, and to Supabase only to learn whether the call
  is a cohort's.
- The OAuth redirect lands on `/zoom/?code=…`. The page never exchanges the
  code, so no Zoom token exists. The code does pass through our Worker and
  GitHub Pages as part of the address.
- Not on the privacy page at all, for any platform: **diagnostics**
  (`assets/diag.js`, `Diag` in `tools/rooms/worker.js`). Off by default;
  when the key holder switches one call on, for at most two hours, that
  call's frames send their console logs, errors, failed requests, and on
  request a snapshot of what they show, to the rooms Worker, which erases
  them an hour after the window ends. Snapshots can contain names. It needs
  a paragraph whether or not Zoom comes.

### Gap 1. The scope sentence names only Meet

Replace, in "What this site wants with your information":

> It covers humanshaped.org (sign-in, cohorts, and live sessions) and the
> Human Shaped add-on for Google Meet.

with:

> It covers humanshaped.org (sign-in, cohorts, and live sessions), the
> Human Shaped add-on for Google Meet, and the Human Shaped app for Zoom.
> Human Shaped is offered by Learning is Change, Inc.

(Ben confirmed the company on December 10. The terms and support pages
already say "offered by Learning is Change, Inc." (`DECISIONS.md`, "The
vocabulary, and who offers the site," October 4, 2026), and the company
name on the Zoom app must match it.)

### Gap 2. A section for Zoom (today)

Add after "Google Meet, and the add-on":

> **Zoom, and the Human Shaped app for Zoom**
>
> You can also open Human Shaped as an app inside a Zoom meeting. Zoom's own
> privacy policy covers the meeting. When the app opens, it asks Zoom for
> the meeting's number and turns it into a room code, so that everyone in
> the same meeting comes to the same room. That code is made from the
> meeting number by a fixed formula, so it is a label, not a secret. The
> code goes to our rooms service on Cloudflare, and to our database only to
> learn whether the meeting belongs to a cohort. Nothing else Zoom knows
> about you or the meeting leaves the app.
>
> Without an account, a Zoom meeting works as an open room, described under
> open rooms below: it holds only what people put in it while the session
> runs, and it is erased when its host ends it or a day after anything in it
> last changed.
>
> Human Shaped asks Zoom for no access to your Zoom account. When you add
> the app, Zoom sends back a one-time code that the app never uses, so
> Human Shaped holds no Zoom token and can't call Zoom on your behalf. It
> does not read your contacts, chat, recordings, or transcripts, and it does
> not join the meeting as a participant.
>
> To remove the app, open the Zoom App Marketplace, choose Manage, then
> Added Apps, and remove Human Shaped. Because Human Shaped keeps nothing
> from your Zoom account, there is nothing of Zoom's to delete when you do.
> What you put in a room is erased on the room's own schedule, and anything
> kept with your Human Shaped account stays until you delete it, as this
> page describes.

(Zoom's removal path, "Manage, Added Apps," is the one Zoom's support
pages describe; check it against the Marketplace on our own app before
this goes in.)

### Gap 3. For later: role, screen name, participant UUID, and who is here

Add to the Zoom section when the room page starts using them (Z9 to Z13):

> Zoom also tells the app your role in the meeting (host, co-host, or
> participant), your name in the meeting, an identifier Zoom gives you for
> that meeting, and who else is in it. Your role is used in your own
> browser to decide whether you see a leader's controls, and it is not
> kept. Your name in the meeting fills in your name in the room, which you
> can change, and it is kept with the room only as long as the room is.
> Zoom's identifier tells the room you are the same person from one moment
> to the next, and it is erased with the room.
>
> In a cohort's meeting, when a leader is signed in, Human Shaped keeps who
> was in the meeting and when, by name, as it does for the add-on in Meet,
> so a session can be understood afterward. The cohort's leaders can read
> it, you can read what is kept about you on the session's page, and it is
> deleted with your account. A guest's name is kept only until a leader
> matches it to a member or the cohort finishes.

(These sentences follow rules already decided for Meet: what a session
keeps and who reads it (`DECISIONS.md`, "A session keeps what happened,"
November 6, 2026), and how guests are tied to members ("Whoever has the
call's link is part of the cohort"). Each is still a design choice for the
Zoom steps, so it is open item 5. The guest-name retention in the last
sentence has no rule yet; "until the cohort is marked finished" would
match the live-session data that already goes then.)

### Gap 4. The services list leaves out Zoom and the Worker in front of it

Replace, in "The services this site uses":

> The site itself is served by GitHub Pages, Human Shaped runs on Supabase,
> sign-in and conversations use GitHub, sessions use Google Meet, and open
> rooms run on Cloudflare.

with:

> The site itself is served by GitHub Pages, and inside Zoom it is served
> through a Cloudflare Worker that adds the security headers Zoom requires
> and keeps nothing. Human Shaped runs on Supabase, sign-in and
> conversations use GitHub, sessions use Google Meet or Zoom, and open rooms
> run on Cloudflare.

And add after that paragraph's last sentence:

> Each of these services protects what it receives under its own security
> and privacy terms, which we chose them for, and Human Shaped shares
> nothing with any of them beyond what this page describes. Supabase and
> Cloudflare encrypt what they store.

### Gap 5. Diagnostics (every platform)

Add as its own section, before "The services this site uses":

> **When we look inside a call to fix something**
>
> Meet and Zoom run Human Shaped in frames that no outside tool can see
> into, so when something breaks, Ben can switch on diagnostics for one
> call, for at most two hours. While it is on, a small dot in the corner of
> the panel says so, and the panel and stage send their error messages,
> failed requests, and, when asked, a snapshot of what they show, which can
> include the names on screen, to our rooms service on Cloudflare. Only Ben
> can read them, they are used only to find and fix the problem, and they
> are erased an hour after diagnostics end. It is off for every call unless
> it is switched on.

(Reading needs the DIAG key that `tools/diag.sh` sets and keeps, through
`tools/cf.sh`; the agent reads them on Ben's behalf, which the sentence
should say if Ben prefers. This applies to Meet today, so it is open item
6 whether or not Zoom comes.)

### Gap 6. Access requests, rights, and age

Replace, in "Questions, and changes to this page":

> If you have a question, or you want something removed that you cannot
> remove yourself, write to meet@humanshaped.org or ask in the discussions
> on GitHub.

with:

> You can see what Human Shaped keeps about you on your account page and
> on each session's page, and you can delete your account there, which
> deletes everything it holds about you. To ask for a copy of anything
> else, to correct it, or to have something removed that you cannot remove
> yourself, write to meet@humanshaped.org, and we will answer within 30
> days. You can do this wherever you live, whatever rights your own
> country's law gives you. Human Shaped is meant for adults and is not
> meant for anyone under 16.

(The age line rests on the record: the site is for "adult creators who
have never built an app," with "no minors' flows at launch" (`DECISIONS.md`,
"Who it is for," October 2, 2026), and the terms say "these tools are meant
for adults," so 16 is a floor that agrees with both. The **30-day** answer
window is on the privacy page (set by Ben December 10, 2026, and published on the privacy page, "If something goes wrong"). "A copy of anything else"
promises an export done by hand, which is honest at this size but is a
commitment.)

### Gap 7. The header

Change "Last changed December 4, 2026." to the day the paragraphs go in.

---

## 5. The security evidence at $0

Every scan points only at code in our repository or at hosts we run
(`humanshaped.org` and our own `*.benwilkoff.workers.dev` Workers), never at
appssdk.zoom.us, Google, GitHub's own services, Supabase's shared API hosts,
or any learner's app.

### Already in place (read December 10, 2026)

- The repository (`bhwilkoff/UniversalAppTemplate`, `site` branch) is
  public. Secret scanning and push protection are **on**. Dependabot
  **alerts are on** (Ben, December 10); Dependabot reads the default branch,
  `main`, the template, where it reported 41 alerts that are not the
  site's (`research/zoom/README.md`). Dependabot **security updates** are
  off (GitHub API).
- **CodeQL** runs on the `site` branch from `.github/workflows/codeql.yml`,
  on every push and every Monday, with `assets/vendor` (Excalidraw's
  bundle) left out. First run: December 10, 11:35 UTC, successful, 29 open
  alerts (D2).
- TLS 1.2 and 1.3 and the four Zoom headers on our Worker (section 3, R1).
- The policy suite (`supabase/tests/test_policies.py`, 1,578 checks) and
  148 Node test files (`tools/test/`, including
  `platform-zoom-code.test.mjs`).
- Outside reviews by Google: Marketplace approval (October 29, 2026,
  re-reviewed December 3) and OAuth verification of the sensitive scopes
  (December 8, 2026), section 2. These are not Zoom's artifacts, but they
  can be named in the SSDLC document and in any Application Development
  answer that asks about prior reviews.

### SAST and component analysis, all free

1. **CodeQL** (done; triage left). Fix or dismiss each of the 29 alerts with
   its reason, then upload a screenshot of the Code scanning page with the
   run's date and counts, and the run's SARIF.
2. **Semgrep Community Edition**, run on Ben's Mac against our own files:
   `semgrep scan --config p/javascript --config p/secrets --sarif`, with
   `assets/vendor/` scanned separately (Excalidraw's bundle, whose findings
   belong to its maintainers). Optional beside CodeQL; useful because it
   also reads the Edge Functions' TypeScript with different rules.
3. **Open source component analysis**, which Zoom names: `npm audit --json`
   in `tools/board` and `tools/credential`, and Google's `osv-scanner` over
   the `site` branch, which also reads the pinned Excalidraw and React
   versions. This matters because Dependabot reads only `main`. Evidence:
   their own output.
4. **Supabase's security advisor** (`get_advisors`, security) on our own
   project, read only. Evidence: its output.

### DAST, free, and passive

**OWASP ZAP baseline scan** (`zap-baseline.py`, in ZAP's official Docker
image, or the ZAP desktop app) against our own Worker:

- Target: `https://humanshaped-zoom.benwilkoff.workers.dev/zoom/` and
  `/room/`, the two pages Zoom loads. Baseline mode spiders for one minute
  and only reads responses (passive rules), so it sends ordinary page
  requests and no attacks.
- Scope: a context limited to that one host, so ZAP doesn't follow links
  to Zoom, Google, GitHub, jsDelivr, or anyone else. GitHub Pages sits
  behind the Worker and sees only the same page requests a visitor makes.
- Not scanned: Supabase's API and the rooms Worker's WebSocket. An active
  scan of Supabase is not ours to run on a shared host without reading
  their testing policy first (open item 7).
- Evidence: ZAP's HTML report, unedited, plus a screenshot.

Findings to expect and decide on before filing: the
Content-Security-Policy allows `'unsafe-inline'` scripts and styles and any
`https:` image, frame, and connection source (needed today for inline
scripts, the board, and learners' apps on the stage, which run in their own
sandboxed frame per `DECISIONS.md`, November 7); the pages set no
Permissions-Policy; and 36 CDN script tags have no integrity hash.
Tightening the CSP to hashes for the few inline scripts on `/zoom/` and
`/room/` would be the strongest single fix, and it is a code change for
its own tick.

### Where the evidence lives

Reports can show weaknesses before they are fixed, and this repository is
public, so the reports stay out of git, in `~/.humanshaped/zoom-rts/`,
dated. The CodeQL alerts are visible only to people with security access
to the repository. Only the SSDLC, policy, and privacy documents, which
are meant to be read, live on the site or here.

### Order

1. ~~Ben says yes to CodeQL and Dependabot.~~ Done December 10.
2. Triage the 29 CodeQL alerts; run npm audit, osv-scanner, and the
   Supabase advisor; fix or record each finding.
3. Run the ZAP baseline on our Worker; fix or record each finding.
4. Add the section 4 paragraphs to the privacy page, a sentence on Zoom to
   the terms, and an unlisted Zoom help page (adding, using, removing).
5. Draw the architecture diagram; copy and answer the dashboard's
   Application Development questions.
6. Export SSDLC, A2, A3, and A4 as PDFs, with the bracketed sources taken
   out.
7. Ben reads everything, then says yes or no to filing.

---

## Open for Ben

Only what the record does not show. Everything else in this file is drawn
from it.

1. **The final yes to file.** Nothing is filed without it.
2. ~~Where operator keys live.~~ Done December 10, 2026: every operator
   key is in the login Keychain (`tools/hs-key.sh`). The template's
   `tools/test_no_secrets.py` still doesn't run on the `site` branch;
   adding it would put a check behind the rule.
3. **Account security for the administrator accounts** (GitHub, Cloudflare,
   Supabase, Google Cloud, and Zoom): the record does not say whether each
   has two-factor sign-in, which A2 would state.
4. ~~The numbers.~~ Set December 10, 2026: 72 hours to tell people of an
   incident; fixes in 2, 7, and 30 days by severity; requests answered
   within 30 days. All on the privacy page.
5. **The Zoom data rules (Gap 2, and Gap 3's role and name):** published on
   the privacy page December 10, 2026, as today's code behaves (the code goes
   only to the rooms service; the name stays on the device and with the
   room; the role isn't kept). Gap 3's attendance paragraph waits for Z13.
   Earlier note: role not kept; screen name and
   Zoom's identifier kept with the room; attendance in a cohort's meeting
   kept as it is for Meet; and how long a guest's name is kept.
6. **The diagnostics paragraph (Gap 5)**, which applies to Meet today, and
   whether it says the agent reads diagnostics on Ben's behalf.
7. **Leaving Supabase's API out of the DAST scan**, or reading Supabase's
   testing policy and adding a passive scan of our own Edge Function URLs.
8. **Whether an unlisted Zoom documentation page counts as "not public"**
   while the app is shared.
9. **Dependabot security updates** (automatic pull requests), which are off;
   alerts alone meet what Zoom asks.

## Noticed in passing (not part of Z14)

The first draft noted that the rooms Worker accepted sockets only from
`https://humanshaped.org`. That is resolved: `tools/rooms/wrangler.toml` and
`tools/session-relay/wrangler.toml` now list
`https://humanshaped-zoom.benwilkoff.workers.dev` in `ORIGINS` (commit
556d1619e, "Workers allow the Zoom origin").
