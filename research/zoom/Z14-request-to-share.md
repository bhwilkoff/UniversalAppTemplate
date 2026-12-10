# Z14: Request to Share, drafted for Ben

December 10, 2026. Ben chose "Start Request to Share now" on Z6. This file
holds everything Zoom's Request to Share asks for, a draft answer to each
that rests only on what the code and docs show, the paragraphs the privacy
page would need before Zoom reads it, and a $0 plan for the security
evidence. Nothing here has been filed, uploaded, run against anyone else's
system, or applied to the site. Anything marked **Ben to confirm** is a
fact I could not check from the repository.

Sources were read on December 10, 2026. Where Zoom's pages disagree with
each other, both are named.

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

## 2. Draft answers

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
> with one Durable Object per meeting, reached over a WebSocket. Accounts,
> cohorts, and what members choose to share are kept in Supabase (Postgres
> with row-level security, plus Edge Functions written in TypeScript and
> JavaScript), in the United States. Sign-in is with GitHub or Google OAuth.
> Members' own files stay in their own GitHub repositories and Google Drive,
> which the browser reads directly with the person's permission.
>
> Third-party code the pages load: Excalidraw 0.18.1 with React 19.2.5
> (bundled with esbuild 0.25.12 and served from our own site), Google Fonts
> (the Commissioner typeface), and a few open-source scripts from cdnjs and
> jsDelivr. Our Workers and Edge Functions are written by us with no
> runtime dependencies beyond the platform.

Grounding: `tools/zoom-host/worker.js` and its `wrangler.toml`,
`zoom/index.html`, `tools/rooms/worker.js`, `assets/hub-config.js`,
`assets/addon-config.js`, `tools/board/package.json`, `supabase/functions/`,
and the privacy page's "services" section. **Ben to confirm** the list of
scripts from cdnjs and jsDelivr is complete before filing; a `grep` of
every `<script src>` across the site would settle it.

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
same meeting lands in the same room.

One honest note for the picture: the room code is made from the meeting
number by a fixed formula, so anyone holding the code could work out the
number. It is a label for the room, not a secret.

### T3. Application Development questions

The questions are visible only in the dashboard, under Production,
Technical Design. **Next step (agent, signed in as benwilkoff@gmail.com,
read only):** copy each question into this file, then draft each answer
from sections 2 and 4. I have not guessed them here.

### D1. SSDLC documentation

A draft, to be exported as a PDF from a page on humanshaped.org or from
this file. It describes what the repository actually does, including where
a one-person project falls short of a company's process.

> **How Human Shaped is built and kept safe**
>
> Human Shaped is built by one developer, Ben Wilkoff, working with an AI
> coding agent (Claude Code), in a public repository on GitHub. Every change
> is a commit in that public history, so anyone can read what changed and
> why. This describes each stage of how a change is made.
>
> **Deciding what to build.** Every feature starts from a written reason:
> a design document for the surface it changes (for example
> `ADDON-DESIGN.md` and `SESSION-DESIGN.md`), and an entry in `DECISIONS.md`
> that records the rule, why it holds, and how to apply it. A feature that
> touches people's information changes the public privacy page in the same
> commit as the code, so the promise and the practice never drift apart.
>
> **Designing for least data.** The site keeps only what a cohort needs in
> order to run. Members' work stays in their own GitHub repositories and
> Google Drive. Live rooms keep no accounts and erase themselves. Each
> Google permission is asked for only when the feature that needs it is
> used, and tokens stay in the browser tab. The Zoom app asks Zoom for no
> OAuth token at all.
>
> **Writing the code.** The site is plain HTML, CSS, and JavaScript with no
> build step, which keeps the number of third-party packages small and the
> shipped code readable as written. Every network call from a page goes
> through one shared client. Dependency versions are pinned exactly. Secrets
> are never written in the repository or in cleartext on disk: they live in
> the macOS Keychain and reach tools only through pipes.
>
> **Access control.** Who may read each database row is enforced by the
> database itself, through Postgres row-level security, rather than by the
> pages. A policy test suite (`supabase/tests/test_policies.py`) checks
> those rules, and new rules are added with tests.
>
> **Testing.** Logic lives in small libraries with Node tests
> (`tools/test/`, over a hundred files, including one for the Zoom room
> code). A change counts as done only when it has been seen working in the
> real product: for the Zoom app, in a real Zoom meeting.
>
> **Security checks.** GitHub secret scanning and push protection are on
> for the repository. Before each request to Zoom, and before any release
> that changes the Zoom app, static analysis (GitHub CodeQL, and Semgrep),
> dependency audits (npm audit and Dependabot), and a passive dynamic scan
> (OWASP ZAP baseline) run against our own code and our own hosts. Findings
> are fixed or recorded with the reason they are accepted.
>
> **Deploying.** The website deploys from the repository's `site` branch to
> GitHub Pages. Workers deploy with one scoped Cloudflare API token held in
> the Keychain. Database changes are numbered migrations kept in the
> repository.
>
> **Watching and responding.** Problems reach us through the support page,
> meet@humanshaped.org, and GitHub Discussions. Incidents follow the
> incident response policy below.
>
> **Limits we state plainly.** There is one developer, so a second human
> does not review every change before it ships; the AI agent and the
> public history are the review. There has been no third-party penetration
> test. Logging is what Cloudflare, Supabase, and GitHub provide; there is
> no SIEM.

Claims to make true before filing (each is a plan in section 4, not yet
done): CodeQL, Semgrep, Dependabot, and ZAP. Everything else in the draft
is already true per the repository. **Ben to confirm** he is comfortable
naming the AI agent and the one-developer limit to Zoom; I recommend
keeping both, since the documents should match the public history.

### D2 and D3. SAST and DAST results

Not produced yet. Section 4 is the plan. Zoom wants the tools' own output
or screenshots, so the upload is the SARIF or HTML report itself, not a
summary of it.

### D4. Privacy policy

Upload a PDF of https://humanshaped.org/privacy/ after the section 3
paragraphs are added. As it stands it covers the site, the Meet add-on,
Google data, open rooms, retention, deletion, and the services used, but
it never mentions Zoom and never names the company, so Zoom would likely
send it back.

### A1-A5. Three security artifacts

Recommended: **A2 security policy, A3 incident management and response
policy, and A4 vulnerability management procedures.** A1 can't be true
without a penetration test, which costs money or a volunteer's time. A5 is
possible too (it overlaps with A4), so it's a fallback if Zoom questions
one of the three.

**A2. Security policy (draft)**

> **Human Shaped security policy.** Human Shaped is offered by Learning is
> Change, Inc. (**Ben to confirm**), and built and run by Ben Wilkoff, who
> is responsible for its security.
>
> We keep as little as we can. Members' work stays in their own GitHub and
> Google accounts. Live rooms keep no accounts and are erased when the host
> ends them or a day after their last change. The Zoom app keeps no Zoom
> token.
>
> Everything travels encrypted. Every page and service is served only over
> HTTPS with TLS 1.2 or higher, with HTTP Strict Transport Security. Data at
> rest is encrypted by the services that hold it: Supabase encrypts its
> database, backups, and storage with AES-256
> (https://supabase.com/security), and Cloudflare encrypts Durable Object
> storage with AES-256 (https://developers.cloudflare.com/durable-objects/reference/data-security/).
>
> Access is as narrow as the work. Database rows are protected by row-level
> security and tested. Only Ben holds administrator access to the GitHub
> organization, the Cloudflare account, the Supabase project, and the Zoom
> developer app, each with two-factor sign-in (**Ben to confirm** 2FA on
> each). The agent uses scoped tokens kept in the macOS Keychain, never in
> files or the repository, and a token is revoked at once if it is ever
> exposed.
>
> Secrets never enter the repository. GitHub secret scanning and push
> protection are on, and a test fails if a secret-shaped string appears in
> tracked files (**Ben to confirm**: that test is in the template repository;
> check whether this repository runs it).
>
> Third parties get only what they need. The services we use (GitHub,
> Google, Supabase, Cloudflare, and Zoom) receive only what the privacy page
> describes, and each protects it under its own published security terms.

**A3. Incident management and response policy (draft)**

> **When something goes wrong.** An incident is anything that exposes,
> changes, or loses someone's information, or lets someone do what the
> rules say they cannot.
>
> 1. **Notice.** Reports arrive at meet@humanshaped.org, in GitHub
>    Discussions, through GitHub's secret scanning and Dependabot alerts, and
>    from our own testing.
> 2. **Contain, the same day.** Revoke any exposed token or key; take the
>    affected Worker, function, or page offline or roll it back to the last
>    good commit; turn off the feature if needed.
> 3. **Understand.** Find what was exposed, to whom, and for how long, from
>    the code's history and the logs Cloudflare, Supabase, and GitHub keep.
> 4. **Fix and verify.** Ship the fix, and see it working in the real
>    product before calling it fixed.
> 5. **Tell people.** Write to everyone affected, plainly, with what
>    happened and what they can do, within 72 hours of knowing (**Ben to
>    confirm** the window). Tell Zoom at the contact it gives developers
>    when Zoom users' data is involved, and Google when Google user data is.
> 6. **Learn.** Record the cause and the rule that prevents it in
>    `DECISIONS.md`, in public, without anyone's personal information.

**A4. Vulnerability management procedures (draft)**

> **Finding and fixing weaknesses.** Dependabot alerts and security updates
> watch every dependency in the repository. GitHub CodeQL scans the code on
> every push. Before each release that changes the Zoom app, and at least
> monthly while it is shared, Semgrep, npm audit, and an OWASP ZAP baseline
> scan of our own hosts run, and their reports are kept privately.
>
> Fix times: critical within 2 days, high within 7 days, medium within 30
> days, and low at the next change to that code (**Ben to confirm** these
> targets). A finding that is accepted rather than fixed is written down
> with the reason, such as a vendored file we do not run in a way that
> exposes the weakness.
>
> Anyone can report a weakness to meet@humanshaped.org. We answer within
> 3 days and credit the reporter if they wish.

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
| Documentation URL | Nothing for Zoom | **No.** Needs a page on adding, using, and removing the app, including what happens to data after removal. Since a shared app's information can't be made public, it should be unlisted (`noindex`, linked from nowhere) until the app is published. **Ben to confirm** that an unlisted page satisfies "not public" |
| Terms of Use URL | https://humanshaped.org/terms/, names Learning is Change, Inc. | Mostly. Speaks only of Meet; one sentence on Zoom's own terms applying would close it |
| Privacy Policy URL | https://humanshaped.org/privacy/ | **No** until section 3 is added |

---

## 3. What the privacy page must add to cover Zoom

These are proposed paragraphs only, not applied. They describe what the
code does today, and the paragraphs marked **for later** describe what
steps 1 to 5 plan to do; by the rule in `DECISIONS.md` ("Change the public
promise in the same commit as the practice"), those go in only with the
code that does it.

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

(**Ben to confirm** the company name, and that the company name on the
Zoom app matches it. The terms and support pages already say "offered by
Learning is Change, Inc.")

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

(**Ben to confirm** Zoom's removal path wording against the Marketplace;
"Manage, Added Apps" is the path Zoom's support pages describe, not
measured on our app.)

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

(Each sentence is a design choice for those steps, so **Ben to confirm**
before building, and adjust to what is built. The last sentence needs a
retention rule that doesn't exist yet: I propose "until the cohort is
marked finished," matching the live-session data that already goes then.)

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

(**Ben to confirm** "only Ben can read them": reading needs the DIAG key
that `tools/diag.sh` keeps, which the agent uses on his behalf.)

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

(**Ben to confirm** the 30-day window and the age line. The terms already
say "these tools are meant for adults," so 16 is a floor that agrees with
it. Note that "a copy of anything else" promises an export done by hand,
which is honest at this size but is a commitment.)

### Gap 7. The header

Change "Last changed December 4, 2026." to the day the paragraphs go in.

---

## 4. SSDLC evidence and scanner results at $0, as a plan

Nothing in this section has been run. Every scan points only at code in our
repository or at hosts we run (`humanshaped.org` and our own
`*.benwilkoff.workers.dev` Workers). Never at appssdk.zoom.us, Google,
GitHub's own services, Supabase's shared API hosts, or any learner's app.

### Already true (measured December 10, 2026)

- The repository (`bhwilkoff/UniversalAppTemplate`, `site` branch) is
  public. Secret scanning and push protection are **on**; Dependabot
  security updates are **off**; CodeQL default setup is **not configured**
  (GitHub API, read only).
- TLS 1.2 and 1.3 and the four Zoom headers on our Worker (section 2, R1).
- Tests exist: `tools/test/*.test.mjs` (including
  `platform-zoom-code.test.mjs`) and `supabase/tests/test_policies.py` for
  row-level security.

### SAST (static), all free

1. **GitHub CodeQL, default setup** for JavaScript and TypeScript. Free on a
   public repository. Turning it on is a repository setting, so **Ben's yes
   first.** Evidence: a screenshot of the Code scanning page with the run's
   date and counts, plus the SARIF file from the run.
2. **Semgrep Community Edition**, run on this Mac against our own files:
   `semgrep scan --config p/javascript --config p/secrets --sarif`, with
   `assets/vendor/` excluded and scanned separately (it is Excalidraw's
   bundle, whose findings belong to its maintainers). Evidence: the SARIF
   or JSON output and a screenshot of the terminal summary.
3. **Open source component analysis** (Zoom asks for it by name): `npm
   audit --json` in `tools/board` and `tools/credential`, and Google's
   `osv-scanner` over the whole repository, which also reads the pinned
   Excalidraw and React versions. Evidence: their own output.
4. **Dependabot alerts and security updates**, also a repository setting,
   **Ben's yes first.** Evidence: a screenshot of the Dependabot page.

Expected findings to be ready for: `innerHTML` uses in page scripts, which
Semgrep flags whether or not the input is ours; and anything in the
vendored bundle. Each gets fixed or written down with a reason.

### DAST (dynamic), free, and passive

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
  scan of Supabase isn't ours to run on a shared host without reading
  their testing policy first. **Ben to confirm** that leaving them out is
  acceptable, or that we read Supabase's policy and add a passive scan of
  our own Edge Function URLs.
- Evidence: ZAP's HTML report, unedited, plus a screenshot.

Expected findings, to decide on before filing rather than after: the
Content-Security-Policy allows `'unsafe-inline'` scripts and styles and
any `https:` image, frame, and connection source (needed today for inline
scripts, the board, and learners' apps on the stage); the pages set no
Permissions-Policy; and cross-origin headers are absent. Tightening the CSP
to hashes for the few inline scripts on `/zoom/` and `/room/` would be the
strongest single fix, and it is a code change for its own tick.

### Supabase's own linter

`get_advisors` (security) on our Supabase project reports row-level
security gaps and exposed functions. It reads our project only. Evidence:
its output.

### Where the evidence lives

Reports can show weaknesses before they're fixed, and this repository is
public, so the reports stay out of git, in `~/.humanshaped/zoom-rts/`,
dated. Only the SSDLC, policy, and privacy documents, which are meant to be
read, live on the site or here.

### Order

1. Ben says yes to CodeQL and Dependabot on the repository.
2. Run Semgrep, npm audit, osv-scanner, and the Supabase advisors; fix or
   record each finding.
3. Run the ZAP baseline on our Worker; fix or record each finding.
4. Add the section 3 paragraphs to the privacy page, a sentence on Zoom to
   the terms, and an unlisted Zoom help page (adding, using, removing).
5. Draw the architecture diagram; copy and answer the dashboard's
   Application Development questions.
6. Export SSDLC, A2, A3, and A4 as PDFs.
7. Ben reads everything, then says yes or no to filing.

---

## Ben to confirm, in one list

1. The company name on the Zoom app and in the privacy page: Learning is
   Change, Inc.? And that humanshaped.org is a domain the company holds.
2. Turning on CodeQL default setup and Dependabot alerts and security
   updates on the public repository.
3. Naming the AI agent and the one-developer, no-pen-test limits in the
   SSDLC document (recommended: yes).
4. Two-factor sign-in on GitHub, Cloudflare, Supabase, and Zoom.
5. The numbers: a 72-hour notice to affected people, fix times (2, 7, and
   30 days), a 30-day answer to access requests, and 16 as the age floor.
6. The planned Zoom data rules in Gap 3 (role not kept; screen name and
   Zoom's identifier kept with the room; attendance in a cohort kept until
   the cohort finishes).
7. Adding the diagnostics paragraph (Gap 5) to the privacy page now, since
   it applies to Meet today.
8. Leaving Supabase's API out of the DAST scan.
9. Whether an unlisted documentation page counts as "not public" while the
   app is shared.
10. The final yes to file. Nothing is filed without it.

## Noticed in passing (not part of Z14)

`tools/rooms/wrangler.toml` lists only `https://humanshaped.org` in
`ORIGINS`, and the rooms Worker refuses a WebSocket from any other origin.
In Zoom the room page is served from
`https://humanshaped-zoom.benwilkoff.workers.dev`, so its socket may be
refused with 403 unless the deployed value differs from the file. Z9
should check this first.
