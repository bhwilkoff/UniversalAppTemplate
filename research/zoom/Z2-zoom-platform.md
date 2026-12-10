# Z2: Zoom's developer platform for an in-meeting teaching tool

Researched 2026-12-10 from Zoom's official pages. Every claim names its
source. "Unconfirmed" means no official page said it plainly; it may
still be true. Where a page looks old, that is noted.

Reference version: the Zoom Apps SDK reference was at
`@zoom/appssdk` **v0.16.44** when read
(https://appssdk.zoom.us/classes/ZoomSdk.ZoomSdk.html). Role and version
details below come from that reference unless another URL is given.

---

## 0. The short answer

- A Zoom App is the closest match to our Meet add-on: a web page Zoom
  loads in its own embedded browser, with a JavaScript SDK into the
  meeting. It runs in the **desktop client** (and partly on mobile), not
  in the browser-based Zoom Web App.
- Zoom lets an app **drive Zoom's own breakout rooms** (create, assign,
  open, close, broadcast voice). Meet cannot. This is the largest gain.
- Zoom has **Collaborate mode** (everyone opens the same app; state is
  ours to sync) and **Layers / Immersive mode** (the app becomes the
  meeting canvas, with participants' video drawn into it). Together they
  are the nearest thing to Meet's main stage, and Layers goes further.
- Most control APIs need **host or co-host**. A free Basic account has
  **no co-host role**, so on Basic only the leader-as-host can use them.
- A free Basic host is held to **40 minutes per meeting**, **100
  participants**, **local recording only**, and **no polls**. Recordings,
  transcripts, participant reports, polls, and AI summaries through the
  REST API all need **Pro or higher**.
- Home URL responses must carry four **OWASP headers**. GitHub Pages
  cannot set response headers, so a header-adding proxy (a free
  Cloudflare Worker) is needed.
- Sharing an unpublished app outside our own Zoom account needs a
  security-reviewed "Request to Share" (4 weeks, two extensions); wide
  use needs Marketplace review. No listing fee was found.

---

## 1. Zoom Apps (in-client apps)

### What they are and where they run

- Zoom Apps "integrate third-party apps into the Zoom client." Supported
  OSes listed: Windows, macOS, iOS, Android.
  https://developers.zoom.us/docs/zoom-apps/
- The desktop OS supplies the browser engine (on Windows, Edge WebView2
  or CEF). https://developers.zoom.us/docs/zoom-apps/architecture/
- In the build flow, **Desktop is the default** client; Mobile and Zoom
  Rooms are opt-in. https://developers.zoom.us/docs/build-flow/quick-start-guide/
- Client-support manifest options: mobile (iOS, iPadOS, Android; Apple
  needs an Apple Developer Team ID), Zoom Rooms, and a PWA client
  "currently available only for Zoom Contact Center."
  https://developers.zoom.us/docs/build-flow/manifests/schema/zoom-client-support/
- **Web client: not supported.** Zoom's feature-by-platform table marks
  Zoom Apps enabled on Windows, macOS, Linux, and VDI, and disabled in
  the desktop-browser and mobile-browser Web App.
  https://support.zoom.com/hc/en/article?id=zm_kb&sysparm_article=KB0065520
  Consequence: learners who join from a browser (Chromebook, a locked
  laptop) see none of our tool. This is the reverse of Meet, which is
  browser-only.
- **Mobile:** apps cannot be installed from the mobile app, but apps
  already added can be opened there. Breakout-room app use is listed for
  Windows, macOS, and VDI only; webinars for Windows and macOS only.
  https://support.zoom.com/hc/en/article?id=zm_kb&sysparm_article=KB0059804
- Many newer SDK methods (`sendMessage`, `onMessage`, `onEmojiReaction`,
  `broadcastVoiceToBreakoutRooms`) are marked desktop only in the SDK
  reference.

### Who has to install it

- "To collaborate on an app, invited participants must install and
  authorize it," unless the developer enables **Guest Mode**.
  https://support.zoom.com/hc/en/article?id=zm_kb&sysparm_article=KB0059804
- **Guest Mode** (client 5.10.6+, Zoom Chat surface selected): a signed-in
  user who added the app invites others, who can use it without signing
  in or adding it. Guests cannot discover or start apps, cannot send
  invitations, cannot call REST APIs, and the context header has no
  `uid`. Some APIs show a device prompt. `promptAuthorize` asks a guest to
  sign in or add the app. Each test device needs a local flag
  (`enableGuestModeTesting`). Webinar attendees are always guests.
  https://developers.zoom.us/docs/zoom-apps/guides/guest-mode/
- Some apps work only while the **meeting owner** is present; the host
  can suspend all Zoom Apps from security controls.
  https://support.zoom.com/hc/en/article?id=zm_kb&sysparm_article=KB0059804

### Running contexts

`getRunningContext` (all roles, guest OK) reports where the app was
launched. Values seen in the reference: `inMainClient`, `inMeeting`,
`inWebinar`, `inImmersive`, `inCollaborate`, `inCamera`, `inChat`,
`inMeetingChat`. The page does not print the full enum in one place;
treat the list as possibly incomplete.
https://appssdk.zoom.us/classes/ZoomSdk.ZoomSdk.html

### SDK capability list (roles and minimum desktop client)

Meeting and participants

| Method | Roles | Min client | Notes |
|---|---|---|---|
| `getMeetingContext` | Host, Co-Host | 5.6.7 | Basic meeting info, in meeting only |
| `getMeetingUUID` | All roles | 5.6.7 | In breakouts returns room `meetingUUID` plus `parentUUID`; use `parentUUID` for REST |
| `getMeetingJoinUrl` | Host, Co-Host | 5.6.7 | |
| `getMeetingParticipants` | Host, Co-Host | 5.6.7 | No guest mode; in a breakout returns only that room |
| `onParticipantChange`, `onActiveSpeakerChange` | Host, Co-Host | | |
| `getMeetingParticipantsEmail` | Host, Co-Host, Participant | 5.16.10 | Participants must consent |
| `getUserContext` | All roles | 5.6.7 | Own role, name, auth status |
| `setScreenName` / `setParticipantScreenName` | All / Host, Co-Host | 5.14.5 | |

Invitations

| Method | Roles | Min client | Notes |
|---|---|---|---|
| `sendAppInvitation` | Host, Co-Host | 5.6.7 (iOS 5.10.6, Android 5.14.0) | Up to 10 people per call; not for guests |
| `sendAppInvitationToAllParticipants` | Host, Co-Host, Participant | 5.7.6 | In a breakout, reaches only that room; depends on host's chat setting |
| `sendAppInvitationToMeetingOwner`, `showAppInvitationDialog` | (not shown) | | Names only in the reference |

Collaborate mode

| Method | Roles | Min client | Notes |
|---|---|---|---|
| `startCollaborate` | Host, Co-Host, Participant (Participant since 5.12.6) | 5.10.0 | Optional `shareScreen` flag; **not in webinars or breakout rooms**; not for guests |
| `joinCollaborate` | Host, Co-Host, Participant, Panelist | 5.10.0 | Only for those invited |
| `endCollaborate`, `leaveCollaborate`, `onCollaborateChange` | | | |

How Collaborate works: Zoom hands every instance a Collaborate UUID
(via `onCollaborateChange` and the context header); **the app fetches and
syncs shared state from its own backend**. Zoom does not sync state.
People who cannot join fall back to a screen share of the starter's app.
Enabling Collaborate is a Features toggle that requires resubmitting the
app for review.
https://developers.zoom.us/docs/zoom-apps/guides/collaborate-mode/

Messaging between instances

| Method | Roles | Notes |
|---|---|---|
| `connect` / `postMessage` | Host, Co-Host, Participant, Panelist | Between the **same user's** meeting instance and main-client instance (or sidebar and Layers instance). Payload under 512 KB |
| `sendMessage` (5.15.5+) | All roles incl. Attendee | "Broadcast of JSON message data to instances of the same app for all participants." **Under 1 KB**, delivery and order not guaranteed, only those present receive it. Desktop only |
| `onMessage` | | Receives both |

Sources: https://appssdk.zoom.us/classes/ZoomSdk.ZoomSdk.html and
https://developers.zoom.us/docs/zoom-apps/guides/in-client-experience/
Consequence: `sendMessage` can carry small "go to slide 4" pings; real
shared state (answers, board) still needs our own realtime backend, as
in Meet.

Layers (Immersive and Camera)

| Method | Roles | Min client | Notes |
|---|---|---|---|
| `runRenderingContext` | All roles | 5.9.0 | **Only the host can start immersive**; one app instance at a time holds it |
| `drawParticipant` | Host, Co-Host | 5.9.0 | Place a participant's video at position/size, in camera or immersive context |
| `drawWebView` | All roles | 5.10.6 | Draw the app webview at size/position/zIndex |
| `drawImage`, `clearImage`, `setVirtualBackground`, `setVideoFilter` | | | `setVirtualBackground` prompts the user |

- Immersive **Team mode**: the app becomes the meeting canvas and gets
  participant cutouts; **Presentation mode**: full-width video including
  backgrounds. Immersive "affects the experience for all participants."
  Other participants are moved in via `sendAppInvitationToAllParticipants`.
  https://developers.zoom.us/docs/zoom-apps/guides/layers-api/ and
  https://developers.zoom.us/docs/zoom-apps/guides/layers-using-api/
- **Camera mode** (client 5.13.1+, SDK 0.16.11+): a virtual camera in
  the client; only changes your own video feed; no driver install.
  Camera mode and Presentation mode can run together.
  https://developers.zoom.us/docs/zoom-apps/guides/layers-api/
- Unconfirmed: whether a participant without the app sees the immersive
  canvas, the max number of participants drawn, and whether immersive
  scenes appear in recordings. The Layers pages do not say.

Sharing and screen

| Method | Roles | Min client | Notes |
|---|---|---|---|
| `shareApp` | Host, Co-Host, Participant, Panelist | 5.6.7 (iOS 5.10.6, Android 5.14.0) | Screen-shares the app view, optionally with sound; guests OK |
| `promptShareScreen`, `stopShareScreen`, `shareComputerAudio` | (not shown) | | |

Breakout rooms (Zoom's own rooms, from the app)

| Method | Roles | Min client | Notes |
|---|---|---|---|
| `createBreakoutRooms` | Host, Co-Host | 5.8.6 | Deletes existing rooms and creates new ones |
| `configureBreakoutRooms` | (not shown) | | |
| `addBreakoutRoom`, `deleteBreakoutRoom`, `renameBreakoutRoom` | (not shown) | | |
| `assignParticipantToBreakoutRoom` | Host, Co-Host | 5.9.0 | One non-host participant per call |
| `openBreakoutRooms` | Host, Co-Host | 5.8.6 | Fails if already open |
| `closeBreakoutRooms` | Host, Co-Host | 5.8.6 (iOS 5.10.6, Android 5.14.5) | |
| `changeBreakoutRoom` | Host, Co-Host, Participant | 5.8.6 | Move yourself; needs "allow participants to choose room" |
| `broadcastVoiceToBreakoutRooms` | Host, Co-Host | 5.14.0 | Voice to all rooms; desktop only |
| `getBreakoutRoomList`, `onBreakoutRoomChange` | | | |

- The app is **not reloaded** when a person moves rooms; by default each
  room is treated as a separate meeting; each room has its own
  `meetingUUID`, all share `parentUUID` (header fields `mid` and `pid`);
  participant IDs change on room moves. **Breakout rooms do not support
  Collaborate or Layers.** Apps must work without the owner in the room.
  https://developers.zoom.us/docs/zoom-apps/guides/breakout-rooms/
- No text-broadcast-to-rooms SDK method was found, only voice. A
  `sendMessage` from the main room reaching rooms is unconfirmed.

Recording

| Method | Roles | Min client | Notes |
|---|---|---|---|
| `cloudRecording` | Host, Co-Host | 5.6.7 | Start/stop/pause; errors if no privilege or local recording active |
| `getRecordingContext`, `allowParticipantToRecord`, `onCloudRecording` | (not shown) | | |

Cloud recording itself needs a paid plan (section 5), so on Basic this
API has nothing to drive.

Reactions and feedback

| Method | Roles | Notes |
|---|---|---|
| `onEmojiReaction` (5.14.5) | All roles | Fires when anyone reacts; desktop only |
| `setFeedbackReaction`, `onFeedbackReaction` (5.12.6 / 5.13.5) | All roles | Non-verbal feedback (yes/no, slower); not in webinars |
| `setEmojiReaction`, `onReaction`, `getEmojiConfiguration` | (not shown) | |

**Raised hand:** no raise-hand method or event was found in the SDK
reference (unconfirmed absence). The nearest are feedback reactions.

Other

- `openUrl`: all roles; the domain must be on the Marketplace allow list
  (error 10015).
- `launchAppInMeeting`, `getAppContext`, `getSupportedJsApis`, `config`.

### Sign-in and consent

- **In-client OAuth with PKCE**: enable In-client OAuth, add the Home URL
  to the OAuth allow list, call `authorize({codeChallenge, state})`
  (only the `plain` challenge method), listen for `onAuthorized`, and
  **exchange the code on our server**. No consent screen if scopes are
  already granted.
  https://developers.zoom.us/docs/zoom-apps/authentication/
- `authorize`: Host, Co-Host, Participant, Panelist (not guests), desktop
  5.10.0. `promptAuthorize`: all roles, prompts sign-in or app add.
  https://appssdk.zoom.us/classes/ZoomSdk.ZoomSdk.html
- **Third-party sign-in (e.g., GitHub)**: open the provider in the system
  browser with `openUrl`, return to the app with a `zoommtg://` deep link
  generated by our backend, verify a state nonce server-side.
  https://developers.zoom.us/docs/zoom-apps/authentication/
- **X-Zoom-App-Context header**: sent to the Home URL; AES-256-GCM
  encrypted JSON (key = SHA-256 of the client secret) with `typ`, `uid`,
  meeting IDs. Decrypting needs the client secret, so it needs a server
  (a Worker can do it).
  https://developers.zoom.us/docs/zoom-apps/zoom-app-context/
- Zoom's security reviewers can reject scopes they judge unnecessary.
  https://developers.zoom.us/docs/build-flow/quick-start-guide/

---

## 2. Hosting the Home URL

- The home URL's `text/html` responses (status 200) must include
  **Strict-Transport-Security, X-Content-Type-Options,
  Content-Security-Policy, Referrer-Policy**. Missing any one blocks
  rendering, with a console line "Missing OWASP Secure Headers:". The
  page says HTML responses without them are not parsed, so put them on
  **every HTML page**, not only the home URL. Zoom does not prescribe
  values; it points to OWASP.
  https://developers.zoom.us/docs/zoom-apps/security/owasp/
- **Domain allow list**: separately from CSP, every domain the app loads
  from must be on the app's allow list, or the embedded browser blocks it
  ("Content blocker prevented frame..."). Errors look like CSP errors but
  are not. https://developers.zoom.us/docs/zoom-apps/security/owasp/
- `openUrl` targets must also be allow-listed.
  https://appssdk.zoom.us/classes/ZoomSdk.ZoomSdk.html
- **GitHub Pages**: Pages has no way to set custom response headers, and
  Zoom checks response headers (a `<meta>` CSP would not satisfy
  "headers"). Inference, not stated by Zoom: GitHub Pages alone will not
  work.
- **Free proxy**: a Cloudflare Worker in front of Pages (or serving the
  files itself) can add the four headers. Workers Free plan: 100,000
  requests a day, 10 ms CPU per request; static-asset requests free and
  unlimited. https://developers.cloudflare.com/workers/platform/pricing/
  (non-Zoom source). The same Worker can decrypt `X-Zoom-App-Context`
  and do the OAuth code exchange, so one Worker covers all server needs.
- Allow-listing every embedded domain matters for us: frames of learner
  apps on the stage, Excalidraw assets, video hosts, and Supabase would
  each need an entry. Learner apps on arbitrary domains cannot be
  framed unless listed (inference from the allow-list rule).

---

## 3. Development vs publishing

- To build: be the account owner, an admin, or hold the **Zoom for
  developers** role (an admin grants it under User Management > Roles).
  Build a **General app** in Marketplace > Created Apps, choose
  admin-managed or user-managed, set OAuth, the Zoom Apps surface (Home
  URL, allow list, clients), and scopes.
  https://developers.zoom.us/docs/build-flow/quick-start-guide/ and
  https://developers.zoom.us/docs/build-flow/before-you-build/
- **Free Basic account as developer**: no official page says Basic
  accounts can or cannot build. A Basic account's owner is its owner, so
  the role rule above suggests yes. **Unconfirmed.**
- **Local test**: "Add App Now" installs the development version on your
  own account. https://developers.zoom.us/docs/build-flow/quick-start-guide/
- **Beta / private**: beta apps are limited to members of the developer's
  Zoom account; private apps are for users within your account and skip
  Marketplace review.
  https://developers.zoom.us/docs/distribute/
- **Sharing outside your account** ("Request to Share"): an authorization
  URL valid 4 weeks for new installs, plus two 4-week extensions (12 weeks
  total); existing installs keep working after expiry. Requires a
  completed Technical Design section, **SSDLC documentation, SAST and
  DAST scanner output, a privacy policy, three of five security artifacts
  (e.g., pentest summary, security policy)**, and TLS 1.2+. Reviewed case
  by case in about 3-4 business days. Caps: 10 adds for a private
  account-level app, 100 for a user-level app.
  https://developers.zoom.us/docs/distribute/sharing-private-and-beta-apps/
  This is a heavy bar for a single developer; free scanners (e.g., OWASP
  ZAP for DAST) could meet the scanner part (inference).
- **Marketplace review**: completeness and branding; functionality,
  usability, compliance; security review (OWASP Top 10, scope least
  privilege, scanning, manual testing); remediation; ongoing monitoring.
  No fixed timeline. Private and beta apps do not need review.
  https://developers.zoom.us/docs/distribute/app-review-process/
  Publishing also requires Terms of Use, Privacy Policy, docs, and a
  Support URL. https://developers.zoom.us/docs/distribute/
- **Cost to publish**: no listing or review fee appears on the
  distribution, review, or monetization pages; Zoom takes 15% only of
  paid-app sales. **No fee found; "free to publish" is unconfirmed.**
  https://developers.zoom.us/docs/distribute/monetization/pricing-fees-faq/
- **Managed accounts (a university)**: if a user sees "Request
  pre-approve" instead of Add, the account owner or admin must approve
  the app; if Zoom Apps are missing in the client, an admin must enable
  the feature.
  https://support.zoom.com/hc/en/article?id=zm_kb&sysparm_article=KB0059804
  Admins can also lock breakout-room settings at account or group level.
  https://support.zoom.com/hc/en/article?id=zm_kb&sysparm_article=KB0061583
  Guest Mode lets learners from a managed school account use the app
  without their admin approving it, as long as the inviting leader could
  add it (inference from the Guest Mode page).

---

## 4. Other surfaces and their cost

### Meeting SDK (embed a Zoom meeting in our page)

- Embeds the meeting/webinar experience in our app or site; Web has a
  client view and a component view; each join needs an SDK JWT.
  https://developers.zoom.us/docs/meeting-sdk/
- Since **March 2, 2026**, joining meetings **outside the app owner's
  account** needs an OBF token from a user who authorized the app and is
  already in the meeting (or a ZAK); error 4011 says cross-account joins
  need a **published** app.
  https://developers.zoom.us/docs/meeting-sdk/obf-faq/ (details read from
  search snippets of this page; confirm before relying on them)
- Meeting SDK pricing is not stated on its page or on the developer
  pricing page. **Unconfirmed.**
- Zoom Apps inside a Meeting SDK embed: no current statement found;
  **unconfirmed** (a 2022 forum answer said no, likely stale).

### Video SDK (our own video sessions, not Zoom meetings)

- Separate from Zoom meetings: "cannot be connected to via the Zoom
  Clients or Zoom Meetings." Billed per minute.
  https://zoom.us/pricing/developer
- **10,000 free session minutes a month**, then pay as you go (about
  $0.0035 per participant-minute in an older fact sheet). Minutes are
  per participant: 5 people for 10 minutes = 50 minutes.
  https://developers.zoom.us/blog/video-sdk-fact-sheet/ (over two years
  old; current rate unconfirmed). Newer developer pricing shows Build
  Platform credits; how the free minutes and credits combine is
  **unconfirmed**. https://zoom.us/pricing/developer
- A 30-person class for 60 minutes uses 1,800 minutes, so about five such
  classes a month fit in 10,000 free minutes (arithmetic from the above).
- Cloud recording and transcription for Video SDK are billed separately
  (unconfirmed, forum report).

### Realtime Media Streams (RTMS)

- Live audio, video, and transcript from meetings to our server over
  WebSocket (SRT in protocol V2), without a bot. Surfaces: Meetings,
  Video SDK, Phone, Contact Center.
  https://developers.zoom.us/docs/rtms/
- Requires an active **Zoom Developer Pack subscription with credits**;
  default 2,000 concurrent streams. An account admin must turn on "Share
  realtime meeting content with apps" (Account Settings > Zoom Apps);
  hosts can require approval.
  https://developers.zoom.us/docs/rtms/meetings/getting-started/
- Developer Pack is credit-based; the pricing page lists no per-minute
  figure for RTMS. https://zoom.us/pricing/developer
  **RTMS costs money** beyond any trial credits; whether trial credits
  cover RTMS, and whether a Basic host's meeting can be streamed, are
  **unconfirmed**.

### REST API and webhooks

- **Breakout pre-assignment**: create/update meeting accepts
  `settings.breakout_room` with `enable` and `rooms[{name, participants
  [emails]}]`. https://developers.zoom.us/docs/api/meetings/ (read from
  search snippets; plan requirement not seen, unconfirmed). Pre-assignment
  by email only matches signed-in Zoom users (support article:
  https://support.zoom.com/hc/en/article?id=zm_kb&sysparm_article=KB0061353,
  not read in full).
- **Participants report / past meeting participants**: Pro or higher;
  last 15 months. Report endpoints are Pro+; Dashboard endpoints
  Business+. https://developers.zoom.us/docs/api/meetings/ and
  https://developers.zoom.us/blog/meeting-api-querying-tips-part2/
- **Polls**: poll results need a Pro host and a scheduled meeting.
  https://developers.zoom.us/docs/api/meetings/
- **Cloud recordings and transcripts**: depend on cloud recording, which
  Basic does not have (section 5).
- **Meeting summary (AI Companion)**: host on Pro, Business, or higher,
  with the Meeting Summary setting on; no summaries for E2EE meetings.
  https://developers.zoom.us/docs/api/meetings/
- **Webhooks** for meetings exist (participant joined/left, etc.).
  https://developers.zoom.us/docs/api/meetings/events/ (not read in
  detail).

### Zoom Whiteboard

- REST export: `POST /v2/whiteboards/export` with task status and
  download endpoints, scope `whiteboard:write:export`. Added January 2024.
  https://developers.zoom.us/changelog/whiteboard/january-16-2024/
- Video SDK has its own in-session whiteboard, not persisted by default.
  https://developers.zoom.us/docs/video-sdk/web/whiteboard/
- Basic: 3 editable whiteboards (section 5). Embedding Zoom Whiteboard in
  our app was not found. Our own Excalidraw board remains the better
  fit.

### Zoom Docs, Team Chat apps

- Not researched in depth; no official page read. Docs Basic is limited
  to 3 docs a month (https://zoom.us/pricing). Team Chat chatbots exist
  as a surface but were not checked: **unconfirmed** relevance.

---

## 5. Free Basic plan limits that matter for classes

| Item | Basic | Source |
|---|---|---|
| Meeting length | **40 minutes per meeting** | https://zoom.us/pricing ; https://www.zoom.com/en/products/virtual-meetings/features/free-video-conferencing/ |
| Applies to 1:1 too | Yes, since May 2, 2022 (Zoom Community staff post; not an official support page) | https://community.zoom.com/t5/Meetings/Basic-Free-Accounts-New-Limit-for-1-1-Meetings/td-p/57381 |
| Whose plan counts | The **host's**; Pro learners in a Basic host's meeting are still cut at 40 (community answers, unconfirmed officially) | same |
| Participants | 100 | https://zoom.us/pricing |
| Co-host / alternative host | **Not included** | https://www.zoom.com/en/products/virtual-meetings/features/free-video-conferencing/ |
| Breakout rooms | Included (up to 100 rooms per meeting) | https://zoom.us/pricing ; https://support.zoom.com/hc/en/article?id=zm_kb&sysparm_article=KB0061583 |
| Polls | Not on Basic; Pro, Business, Education, Enterprise | https://support.zoom.com/hc/en/article?id=zm_kb&sysparm_article=KB0064628 |
| Recording | **Local only**, not on mobile; cloud recording needs paid | https://www.zoom.com/en/products/virtual-meetings/features/free-video-conferencing/ |
| Captions | Automated captions included; recording transcripts not listed | https://zoom.us/pricing |
| AI Companion | Pricing page: 3 meeting summaries, 20 AI queries, 3 AI notes a month; the free-meetings page lists summaries as paid. **Conflicting** | https://zoom.us/pricing ; https://www.zoom.com/en/products/virtual-meetings/features/free-video-conferencing/ |
| Whiteboard | 3 editable whiteboards | https://zoom.us/pricing |
| Docs | 3 docs a month | https://zoom.us/pricing |
| Reports (usage) | Not included | https://www.zoom.com/en/products/virtual-meetings/features/free-video-conferencing/ |
| Pro price | $16.99/user/month monthly, $14.16 annual | https://zoom.us/pricing |

What this means for a 60-minute session on Basic: it cannot run in one
meeting. Workarounds (two back-to-back meetings, or the leader on Pro)
are outside our control. A leader whose school provides a licensed
account (Education plan) avoids all of this; Meet has no such 40-minute
cap for our current cohort.

---

## 6. Zoom-only capabilities a learning tool could use

1. **Drive native breakout rooms from the app**: create named rooms,
   assign each learner, open, close, broadcast voice, and know when people
   move (`onBreakoutRoomChange`). Our app stays loaded across moves and
   can tie rooms together with `parentUUID`. Meet forces us to make
   separate calls. Host/co-host only; desktop for most calls.
2. **Immersive scenes (Layers)**: the app becomes the meeting canvas with
   learners' video placed in it, for example a panel of presenters next to
   the slide, or each group's members beside their build. Host starts it.
3. **Camera mode**: the presenter's own video carries a slide, caption,
   timer, or overlay, no driver needed. Any participant can use it for
   their own feed.
4. **App invitations**: the host can push the app to everyone
   (`sendAppInvitationToAllParticipants`) or to named people; participants
   can invite too.
5. **Collaborate mode**: one click puts everyone in the same app view,
   with screen-share fallback for those who cannot join.
6. **Emoji and feedback reaction events**: count reactions and
   yes/no/slower feedback live (`onEmojiReaction`, `onFeedbackReaction`).
   A raised-hand event was not found.
7. **Recording control**: start, pause, stop cloud recording from the app
   (paid host).
8. **Participant roster and active speaker events** for attendance and
   talk-time (host/co-host).
9. **RTMS**: live transcript to our server during class (paid).

Gaps relative to our Meet add-on: no browser-client support; no app in
breakout rooms for Collaborate or Layers; the roster and most controls
need host/co-host, and Basic has no co-host; recordings and transcripts
need paid plans rather than coming free into Drive.

---

## Summary table

| Capability | Zoom surface / API | Host only? | Free Basic OK? | Source |
|---|---|---|---|---|
| Side panel app in meeting | Zoom Apps (desktop, mobile partial; not web client) | No | Yes, unconfirmed for developer account | https://support.zoom.com/hc/en/article?id=zm_kb&sysparm_article=KB0065520 |
| Learners use app without adding it | Guest Mode | Inviter must have it | Yes | https://developers.zoom.us/docs/zoom-apps/guides/guest-mode/ |
| Shared stage everyone sees | Collaborate mode (`startCollaborate`) | No (Participant since 5.12.6) | Yes | https://developers.zoom.us/docs/zoom-apps/guides/collaborate-mode/ |
| App as meeting canvas with video | Layers immersive (`runRenderingContext`) | Host starts | Yes (unconfirmed) | https://developers.zoom.us/docs/zoom-apps/guides/layers-api/ |
| Content in own video feed | Layers camera mode | No | Yes (unconfirmed) | https://developers.zoom.us/docs/zoom-apps/guides/layers-api/ |
| Push app to everyone | `sendAppInvitationToAllParticipants` | No | Yes | https://appssdk.zoom.us/classes/ZoomSdk.ZoomSdk.html |
| Small broadcast messages | `sendMessage` (under 1 KB, desktop) | No | Yes | https://appssdk.zoom.us/classes/ZoomSdk.ZoomSdk.html |
| Participant list / roles | `getMeetingParticipants`, `getUserContext` | Host, Co-Host for list | Host only (no co-host on Basic) | https://appssdk.zoom.us/classes/ZoomSdk.ZoomSdk.html |
| Meeting ID | `getMeetingUUID` / `getMeetingContext` | No / Yes | Yes | https://appssdk.zoom.us/classes/ZoomSdk.ZoomSdk.html |
| Create, assign, open, close breakouts | `createBreakoutRooms`, `assignParticipantToBreakoutRoom`, `openBreakoutRooms`, `closeBreakoutRooms` | Host, Co-Host | Yes (breakouts in Basic) | https://appssdk.zoom.us/classes/ZoomSdk.ZoomSdk.html ; https://zoom.us/pricing |
| Voice to all rooms | `broadcastVoiceToBreakoutRooms` | Host, Co-Host | Yes | https://appssdk.zoom.us/classes/ZoomSdk.ZoomSdk.html |
| Pre-assign rooms when scheduling | REST `settings.breakout_room` | Meeting owner (API) | Unconfirmed | https://developers.zoom.us/docs/api/meetings/ |
| Share app to screen | `shareApp` | No | Yes | https://appssdk.zoom.us/classes/ZoomSdk.ZoomSdk.html |
| Start/stop cloud recording | `cloudRecording` | Host, Co-Host | **No** (local only) | https://www.zoom.com/en/products/virtual-meetings/features/free-video-conferencing/ |
| Recordings, transcripts via API | REST cloud recordings | Owner | **No** | same |
| Attendance after class | REST participants report | Owner | **No** (Pro+) | https://developers.zoom.us/docs/api/meetings/ |
| Polls | Zoom polls / REST | Host | **No** (Pro+) | https://support.zoom.com/hc/en/article?id=zm_kb&sysparm_article=KB0064628 |
| AI meeting summary | REST meeting summary | Owner | **No** via API (Pro+) | https://developers.zoom.us/docs/api/meetings/ |
| Live transcript to our server | RTMS | Admin enables | **No** (Developer Pack credits) | https://developers.zoom.us/docs/rtms/meetings/getting-started/ |
| Reactions / feedback events | `onEmojiReaction`, `onFeedbackReaction` | No | Yes | https://appssdk.zoom.us/classes/ZoomSdk.ZoomSdk.html |
| Raised hand event | none found | n/a | n/a | unconfirmed absence |
| Sign-in | In-client OAuth PKCE; `openUrl` + deep link for GitHub | No (not guests) | Yes | https://developers.zoom.us/docs/zoom-apps/authentication/ |
| Home URL headers | OWASP 4 headers + allow list | n/a | Needs proxy (free Worker) | https://developers.zoom.us/docs/zoom-apps/security/owasp/ |
| Share beyond own account before publishing | Request to Share (security docs, 4+4+4 weeks) | n/a | Unconfirmed for Basic | https://developers.zoom.us/docs/distribute/sharing-private-and-beta-apps/ |
| Meeting longer than 40 min | Plan limit | Host's plan | **No** | https://zoom.us/pricing |
| Own video sessions | Video SDK | n/a | 10,000 free min/month | https://developers.zoom.us/blog/video-sdk-fact-sheet/ |


## Spot check (December 10, 2026, main loop)

- **Confirmed** in the live Apps SDK reference
  (https://appssdk.zoom.us/classes/ZoomSdk.ZoomSdk.html, fetched
  December 10, 2026): `createBreakoutRoom`, `configureBreakoutRooms`,
  `assignParticipantToBreakoutRoom`, `openBreakoutRooms`,
  `closeBreakoutRooms`, `changeBreakoutRoom`, `getBreakoutRoomList`,
  `startCollaborate`, `runRenderingContext`, `sendMessage`, `postMessage`,
  `getMeetingParticipants`, `sendAppInvitationToAllParticipants`,
  `cloudRecording`, `shareApp`, `openUrl`, and `showNotification` all
  appear. `startCollaborate`: "Supported roles: Host, Co-Host, Participant;
  Supports Guest Mode: No". `sendMessage`: all roles, Guest Mode yes,
  "Product: desktop".
- **Not settled:** whether Zoom Apps run in the browser Web App. A second
  reading of KB0065520 could not line the row's values up with its columns.
  It's measured in Z8 by joining with the web client.
