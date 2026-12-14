# Zoom Marketplace: first Production submission checklist

Written December 11, 2026 from `Z14-request-to-share.md`, `README.md`, and the
code. Who: **Claude** (me), **Ben**, **Zoom**. Status: done, draft (written,
not reviewed or uploaded), open (not started), or blocked. Nothing here has been
filed. Zoom's rules say a shared or beta app's information can't be made
public, so no page on humanshaped.org may announce the app until it is
published.

## 1. Links and support

| Item | Who | Status |
|---|---|---|
| Privacy policy URL: https://humanshaped.org/privacy/ (has a Zoom section; names Learning is Change, Inc.) | Claude | done; Ben to read the Zoom section once more |
| Terms of use URL: https://humanshaped.org/terms/ (now says Zoom's own terms apply in Zoom) | Claude | done |
| Support URL: https://humanshaped.org/support/ (now says Zoom's own terms apply in Zoom) | Claude | done; says weekdays, first reply within 2 business days, and what Zoom users do (Ben decided December 11, 2026) |
| Documentation URL: https://humanshaped-zoom.benwilkoff.workers.dev/zoom/docs/ (adding, using as leader and learner, removing, data after removal; noindex; served only by the Zoom Worker, no longer on humanshaped.org) | Claude | live December 12, 2026; Ben to read |
| Company name matches on app, terms, and privacy: Learning is Change, Inc. | Ben | open: check the Marketplace field |

## 2. App settings

| Item | Who | Status |
|---|---|---|
| Home URL and OAuth redirect on Production credentials (Production client ID `77F_xCB6STGnOGkrPENngA`) | Ben | open: confirm they match the Worker host and `/zoom/` |
| Four security headers on the Zoom host (HSTS, nosniff, CSP, Referrer-Policy) | Claude | done, read back December 10 |
| TLS 1.2 or higher | Claude | done: 1.2 and 1.3 negotiate on the Worker |
| **Guest Mode on** in Production, with Surface settings that let a person without the app open it by invitation | Ben | open: toggle state was not readable from text; Zoom refused the PC guest without it |
| Zoom Apps SDK APIs declared in Production: getRunningContext, getMeetingContext, getUserContext, getMeetingUUID, getMeetingParticipants, getSupportedJsApis, onMyUserContextChange, runRenderingContext, closeRenderingContext, drawParticipant, clearParticipant, drawWebView, clearWebView, plus sendAppInvitationToAllParticipants and the others the Development app lists (check the list matches `zoom/index.html` and `assets/`) | Ben, with Claude's list | open |
| OAuth scopes: none. The app holds no Zoom token and never exchanges the redirect code | Ben | open: confirm the Production app requests no scopes |
| Same Development settings copied to Production, including the two reasons-needed domain fields below | Ben | open |

## 3. Domain allow list for Production

The Development list below is the starting point. Zoom marks each new domain
"requires review" and has an "Add 1-line reason" box, so each needs the reason
shown. Wildcards were saved in Development; whether Zoom honors them is
measured only in part.

| Domain | One-line reason |
|---|---|
| humanshaped-zoom.benwilkoff.workers.dev | Our Worker that serves the app's pages and adds Zoom's required security headers. |
| appssdk.zoom.us | Zoom's own Apps SDK script. |
| bifrieqzkihuxfzttgvd.supabase.co | Our database, to learn whether a meeting belongs to a cohort and to sign people in. |
| humanshaped-rooms.benwilkoff.workers.dev | Our real-time room service that holds a session's shared state while it runs. |
| fonts.googleapis.com | The app's typeface stylesheet. |
| fonts.gstatic.com | The typeface files the stylesheet names. |
| humanshaped.org | The site's pages, scripts, and styles that the Worker fetches and the panel links to. |
| api.github.com | Sign-in with GitHub and reading a cohort's discussions, as the person signed in. |
| oauth2.googleapis.com | Google sign-in, for opening a leader's own session files in Drive. |
| www.googleapis.com | Reads and writes a leader's own Drive session files, with the narrow drive.file permission. |
| drive.google.com | Opens the leader's session file and the recording links a leader chooses to share. |
| docs.google.com | Opens a Google Doc or Slides link a leader shows on the stage. |
| archive.org | Plays public audio and video from the Internet Archive that a leader puts in a session. |
| *.archive.org | The Internet Archive's media and download hosts for the same items. |
| www.youtube.com | The YouTube player embedded when a leader shows a video. |
| *.youtube.com | YouTube's own player and API hosts. |
| *.ytimg.com | YouTube's player script and thumbnails (measured: the player failed to load without it). |
| *.googlevideo.com | Where YouTube streams the video from (measured: playback failed without it). |
| *.github.io | A learner's own published app, which a leader may show on the stage in a sandboxed frame. |
| humanshaped-ideas.benwilkoff.workers.dev | Our Worker that lists the interactive models a leader can give everyone. |
| humanshaped-video.benwilkoff.workers.dev | Our Worker that plays a video a member shared from their own Google Drive, because Drive refuses another site's player. |
| ideasatplay.org | The Ideas at Play models (our sister project) shown on the stage. |
| ideasatplay-sandbox.vercel.app | The sandboxed host that runs Python and R models and the runtimes they need. |
| repo.r-wasm.org | R packages that those R models load. |

**December 12, 2026 (Ben: "Yes, do it now"): the five flagged domains are gone
from Production.** Zoom's policy flags public CDNs and raw GitHub as "permits
serving user-generated content" (jsdelivr.net, unpkg.com, cdnjs.cloudflare.com,
raw.githubusercontent.com) and one as "invalid SSL" (www.youtube-nocookie.com).
Delete all five from the Production list. The libraries Zoom pages need now ship
with the Zoom Worker as static assets (`tools/zoom-host/public/vendor`, free and
unlimited): pdf.js, qrcode-generator, Excalidraw's fonts, Pyodide's core, and
supabase-js. What degrades in Zoom only: a public GitHub repository with no
Pages site cannot be shown on the stage (the leader is told to share their
screen; `*.github.io` sites still show), and a pasted Excalidraw library
address is not fetched. Earlier text on this subject follows.

**Zoom already refused in Development, so do not carry them over without a
decision (settled above):**

- **cdnjs.cloudflare.com.** It is on the Worker's script policy and used only
  by `assets/board-pages.js` and `assets/pptx-import.js`, to load pdf.js for
  picture slides from a PDF or PowerPoint file. Either get a reason accepted
  (a pdf.js import feature), or switch both files to a pinned copy on
  `cdn.jsdelivr.net` or this site and drop cdnjs. Ben decides; the code change
  is Claude's, for a later tick.
- **www.youtube-nocookie.com.** It appears only in a link-handling list
  (`assets/zoom-links.js`) and in `assets/video-sync-lib.js`'s address
  recognizer, never as a host the app loads. Leave it off Production.

Also check before filing that each domain above is still called by the code.
The list is the Development app's, and Zoom's reviewers read the reasons.

## 4. Listing text

| Item | Who | Status |
|---|---|---|
| App name (Human Shaped Sessions), short description, long description, category | Claude drafts, Ben approves | open |
| Company name, support email (meet@humanshaped.org), website | Ben | open |
| Icons and logo in Zoom's sizes (from the Human Shaped mark) | Ben, Claude renders | open |
| Pricing: free, nothing to buy | Ben | open: confirm |
| Languages and regions | Ben | open |

## 5. Screenshots and demo video

| Item | Who | Status |
|---|---|---|
| Screenshots in the sizes Zoom asks for, of the real app in a real meeting: lobby, a question with results on the stage, a workbook, a breakout instruction, and the Guest Mode invitation | Claude captures windows only, Ben approves | open |
| Demo video of adding the app, a leader running a session, and a learner answering, made with the `review-demo-video` skill | Claude records, Ben approves | open; no applicant or private data in frame |
| Test account and steps for Zoom's reviewers (a Zoom account, a meeting to join, what to press, how to open as a guest, no Human Shaped account needed for an open room) | Claude drafts, Ben creates the account | open |

## 6. Technical design and security documents

| Item | Who | Status |
|---|---|---|
| Technology stack (T1) | Claude | draft in Z14 section 3 |
| Architecture diagram (T2) | Claude | open |
| Application Development questions (T3) | Ben answers, Claude supplies evidence | open; questions are only in the dashboard |
| SSDLC document (D1) | Claude | draft in Z14 |
| SAST results (D2): CodeQL screenshot with date and counts, plus SARIF | Claude | CodeQL triaged; report to upload from `~/.humanshaped/zoom-rts/` |
| Component analysis: `npm audit` 0 vulnerabilities and `osv-scanner` "No issues found" on both lockfiles (December 11) | Claude | done |
| DAST results (D3): OWASP ZAP baseline against the Zoom Worker's `/zoom/` and `/room/` | Claude | open |
| A2 security policy | Claude | draft: `security/A2-security-policy.md` |
| A3 incident management and response policy | Claude | draft: `security/A3-incident-management-and-response-policy.md` |
| A4 vulnerability management procedures | Claude | draft: `security/A4-vulnerability-management-procedures.md` |
| A5 infrastructure and dependency management policy | Claude | spare, not filed (Ben chose A2, A3, A4 on December 11, 2026); kept at `security/A5-infrastructure-and-dependency-management-policy.md` |
| Items marked "Ben to confirm" in A2, A3, and A4 | Ben | open: SUBMISSION-OPEN-QUESTIONS.md |
| Export the three artifacts (A2, A3, A4) as PDFs, bracketed sources removed | Claude | open, after Ben's read |

## 7. The submission

| Item | Who | Status |
|---|---|---|
| Ben reads everything and says yes to filing | Ben | open |
| Fill the Production form and submit (Marketplace settings are Ben's to change) | Ben | open |
| Answer Zoom's questions (integration.testers@zoom.us, marketplace.security@zoom.us) | Ben, Claude drafts | open |
| Review; Zoom answers in about 72 hours after everything is complete, longer if it asks questions | Zoom | open |
| Publish and, only then, announce the app on the site | Ben | blocked on approval |
