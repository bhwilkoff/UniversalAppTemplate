# Zoom Production submission: what is left, in order

**December 14, 2026, later: the list to work from today is `SUBMIT-TODAY.md`.**
Since this file was written: Zoom approved Request to Share (mail of December
14: 100 installs, expires January 11, 2027); Zoom's published limits were read
(icon 160 by 160, short description 150 characters, gallery 2 or 3 images at
1200 by 780, video optional, no test credentials when no account is needed);
items 5, 6, 7, 21 and the open-room label are done in git; item 17 needs no
test account. Items 7 and the docs wording go live when the Zoom Worker is
deployed. Item 8 (a DAST re-run) can follow the deploy if Zoom asks.

Draft by Claude, awaiting Ben's review; nothing filed.

Written December 14, 2026, from SUBMISSION-CHECKLIST.md, SUBMISSION-OPEN-QUESTIONS.md, D3-DAST-RESULTS.md, and the README tick log.

## Update, December 16, 2026

The coordinator opened the Production side of the Zoom app "Human Shaped Sessions" in Ben's Chrome. Its status reads "Ready for beta test". None of its settings pages have been read yet, so every Production setting below is **unconfirmed until read**: Basic information, Features with Access, Surface (Guest Mode, SDK APIs, domain allow list, Home URL), Embed, Connect (OAuth redirect), Scopes, Actions and triggers, and App listing. Items 2 through 6, 13, 14, 18, 19, and 20 depend on those pages. Reading them is the next step, and it is read-only.

## Where things stand

- Request to Share was sent on December 12, 2026 at about 10:20 AM (the button sent at once). The dashboard said "Request in Review", with an answer by email in about 72 hours. Nothing in the repository records an answer, so check the mailbox you used for Zoom, and the Beta Test page. If it is approved, the authorization URL lasts 4 weeks with two extensions.
- The listing, links, domain reasons, and Technical Design (T1 and the two evidence sets) were filled in on December 12. This list is the rest of the Production (publish) submission.
- Zoom's rule: while the app is shared or in beta, nothing on humanshaped.org may announce it. Nothing does today. Keep it that way until it is published.

Owner key: Ben means a dashboard action or a decision only you can take. Claude means I can do it in a later session.

## The list

| # | Item | Owner | Blocked? | What to do |
|---|---|---|---|---|
| 1 | Read this folder: T2, LISTING, REVIEWER-STEPS, and the three bracketed questions in them | Ben | No | Fix anything you disagree with; the privacy page says "meeting number" while the code uses the meeting UUID, so one of them changes. |
| 2 | Turn Guest Mode on in Production, with Surface settings that let a person without the app open it by invitation | Ben | No | Click path as far as the notes know: Marketplace, Manage, the Human Shaped app, switch to the Production credentials, Surface page. The toggle and "Ability to test guest mode" are on that page; their state could not be read from text. Zoom refused a guest PC on December 11 without it. |
| 3 | Confirm Production's Home URL and OAuth redirect match the Zoom Worker host and `/zoom/` | Ben | No | Production client ID `77F_xCB6STGnOGkrPENngA`, App Credentials page. |
| 4 | Confirm the Production app requests no OAuth scopes | Ben | No | Scopes page. The app holds no Zoom token. |
| 5 | Declare the Zoom Apps SDK APIs in Production | Ben, with Claude's list | No | Surface page, Zoom App SDK section. List in SUBMISSION-CHECKLIST.md section 2: getRunningContext, getMeetingContext, getUserContext, getMeetingUUID, getMeetingParticipants, getSupportedJsApis, onMyUserContextChange, runRenderingContext, closeRenderingContext, drawParticipant, clearParticipant, drawWebView, clearWebView, sendAppInvitationToAllParticipants, and the Development app's others. Claude should first diff that list against `zoom/index.html` and `assets/` (not done today). |
| 6 | Re-check the domain allow list in Production against the 24 rows in SUBMISSION-CHECKLIST.md section 3, with a one-line reason each | Ben | No | Surface page, domain allow list. The five flagged domains are already gone. The video Worker's reason in the checklist says "keeps a video playing in step"; its README says it relays Drive-hosted exchange videos. Fix the reason. |
| 7 | Decide on the Zoom host's CSP still naming `cdn.jsdelivr.net` and `unpkg.com` | Ben decides, Claude changes `tools/zoom-host/worker.js` | Yes, needs a Worker deploy and one real-meeting check | D3-DAST-RESULTS.md "To decide". Zoom flags those two CDNs and a reviewer reading the header will see them, although the Worker serves its own copies. Recommend removing them. Claude does the edit and deploy; the real-meeting check needs Ben's yes to run. |
| 8 | Re-run the DAST scan after item 7 and attach the new report instead | Claude | Blocked by 7 | The December 14 report is at `~/.humanshaped/zoom-rts/dast/zap-baseline-2026-12-14.html` and `.json`. It also asks for one re-run to confirm the HSTS "not set" alert was a cached artifact. |
| 9 | Upload A2, A3, and A4 PDFs | Ben | No | PDFs exist at `~/.humanshaped/zoom-rts/pdf/` (A2 security policy, A3 incident management and response, A4 vulnerability management; made December 12 after Ben's read). Already uploaded on December 12 as part of Technical Design, per the tick log; only re-upload if Zoom asks. |
| 10 | SAST report (D2) | Ben | No | CodeQL triage is at `~/.humanshaped/zoom-rts/codeql-triage.md`. Zoom wants a screenshot or scanner output with date and counts, not a custom summary. Take the CodeQL screenshot from GitHub's Security tab, Code scanning, and upload it with the SARIF. Already attached December 12 per the log; replace only if Zoom asks. |
| 11 | Component analysis (done December 11) | Claude | No | `npm audit` 0 vulnerabilities; `osv-scanner` no issues on both lockfiles. Re-run on the day you submit, and attach the output if Zoom asks. |
| 12 | Application Development questions (T3) | Ben answers, Claude supplies evidence | Yes: the questions exist only in the dashboard | Production, Technical Design, Application Development. Read each question to me (paste it into a session) and I draft the answer and name the evidence file. The log says Technical Design was 5/5 and 3/3 with nine evidence files on December 12; confirm no new question appeared. |
| 13 | Listing text | Ben approves | No | Paste from LISTING.md. App listing page, App name, short and long descriptions, category, pricing. |
| 14 | Icons | Ben uploads | No | `icons/human-shaped-512.png`, `-256.png`, `-128.png` (transparent corners; the mark on the dark green tile). Zoom's required sizes are not in the repository; if the dashboard asks for another size, tell me. If it wants a square with no rounded corners, say so and I will re-render. |
| 15 | Screenshots in Zoom's sizes | Claude captures windows only; Ben approves | Sizes unknown | The December 12 gallery exists (six frames at 1200 by 780, from "How Do We Learn What Makes Us Happy?"), in the session scratchpad folder, not in git. Zoom's required size is not in the repository; tell me what the dashboard states. Not captured: the Guest Mode invitation, a multi-learner results spread. |
| 16 | Demo video | Claude records; Ben approves | No | Using the `review-demo-video` skill: adding the app, a leader running a session, a learner answering. No applicant or private data in frame. |
| 17 | Reviewer test account and steps | Ben creates the account; fills REVIEWER-STEPS.md | Yes: needs a new Zoom test account | Create a dedicated free Zoom account for review (never the Minerva account). Fill the double-bracket fields. Put the password only in the dashboard field. |
| 18 | Company name matches on app, terms, and privacy | Ben | No | Marketplace company field must read "Learning is Change, Inc." App information page. |
| 19 | Support URL, docs URL, privacy and terms URLs | Ben | No | Done in Beta; confirm they carried to Production (App listing, Links and support). Docs URL: https://humanshaped-zoom.benwilkoff.workers.dev/zoom/docs/ |
| 20 | Availability: regions and EU fields | Ben | Yes: needs business address and bank details | App listing, Availability. Left at Zoom's default on December 12. |
| 21 | Real-meeting check of the privacy page against the app | Claude | No | Align "meeting number" (privacy page) with UUID (code), and re-read the Zoom section aloud before filing. |
| 22 | A second copy of the weekly export in Drive | Ben | Yes: needs your Google consent once | Open in SUBMISSION-OPEN-QUESTIONS.md; honest in A2, A3, A4. Not required by Zoom. |
| 23 | Say yes to filing | Ben | After 1 through 21 | Zoom has no confirm step on some buttons (Request to Share sent on one click). Do the final Submit yourself. |
| 24 | Submit for Production review, and answer Zoom's questions | Ben, Claude drafts | After 23 | Zoom answers in about 72 hours after everything is complete. Questions come from integration.testers@zoom.us and marketplace.security@zoom.us. |
| 25 | Publish, then, only then, announce on the site | Ben | Blocked on approval | Publishing voids the shared URLs. |

## What I could not determine

- Zoom's character limits for the short and long descriptions, the icon sizes, the screenshot sizes, and the category list. None are in the repository.
- The state of Request to Share. No reply is recorded.
- The Guest Mode toggle's state, and the exact click path to the Surface page; the notes say only that both settings live there.
- The exact label of the open-room start button for REVIEWER-STEPS.md.
