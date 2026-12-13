# In the room: code audit

A read-only audit of `humanshaped-site` (branch `site`) for running Human
Shaped in person: a projector shows the main stage, and everyone uses their
own phone, with no video-call tool at all. Written by Claude on December 12,
2026, 7:12 PM, from the code as it stood at commit time. Nothing was edited
or run against production. Line numbers are from that state. "Unverified"
marks anything not measured.

## The short answer

Most of this already exists. It is the **open room**, not the cohort add-on.
An open room is a Cloudflare Durable Object per code (`tools/rooms/worker.js`)
with no accounts, no database, and no dependency on Meet or Zoom. Its stage
(`/addon/stage/?room=<code>`) already runs unframed in any browser, and its
panel (`/room/?<code>`) already runs every question kind, Propose and vote,
workbooks, reactions, and stances on a phone. A `.humanshaped` session from
`/plan/` already reaches a room through `POST /room/<code>/ready`. The
in-person work is about six seams: a projector role, a protected host, a
short code, one socket per phone, breakouts with no calls, and a projector
reading pass.

---

## 1. How the main stage renders today

### Two stages in one file

`assets/addon-stage.js` (1,555 lines) is two stages that share their views:

- **Cohort stage** (Meet or Zoom, signed-in cohort). It "reads nothing from
  the database and needs no sign-in" (lines 1 to 6). The leader's own side
  panel tells it what to show through Meet's frame messaging
  (`AddonLib.stageView` sent with `notifyMainStage`). It boots with
  `meet.addon.createAddonSession(...).createMainStageClient()` (lines
  1454 to 1458) and listens on `frameToFrameMessage` (lines 1496 to 1532).
  It asks its panel for state with `notifySidePanel(A.HELLO)` every 3 seconds
  until it hears, then every 15 (lines 1544 to 1551). **It cannot run without
  a panel that pushes views to it**, and Meet delivers a panel's messages only
  to the same person's stage.
- **Open-room stage** (`?room=<code>`). `roomPage` is true when the page has
  a room code and is either unframed or framed by this site (lines 44 to 51).
  It then calls `useRoom()` (lines 1083 to 1130), which opens its own
  `RoomClient.connect({ code, role: 'stage' })` (line 1093) and draws from the
  room's broadcasts. **No Meet or Zoom call is involved.** Opened directly in
  a browser at full screen, it is already a projector view. The guard on line
  58 sends it to "Open this in Google Meet" only when neither a room nor a
  panel stage applies.

A third path, `?inpanel=1` (lines 52 to 57, 1446 to 1453), lets a panel in
the same page stand in for Meet's messages by `postMessage`. Zoom uses it.

### What draws each view

- `addon/stage/index.html` holds every view as a hidden section: `part`,
  `welcome`, `check` (questions: choices, dots, sort, words, write form, lines
  76 to 84), `roomwelcome` (with the phone QR, line 96), `roomboard` (Propose
  and vote, lines 99 to 103), `page`, `video`, `roomdraw`, `roomend`, `scene`,
  `slides` (line 130), `card`, `path`, `rooms`, `blank`, `studio`, `app`, and
  the code overlay. `draw()` shows one by `view.mode` (addon-stage.js line 111).
- `fit()` (lines 75 to 98) scales any view down to fit, never below 0.4, and
  never scales a board or an iframe view. Type is in `vmin`
  (`assets/site.css` 1356 to 1361: titles `clamp(2rem, 7vmin, 5.5rem)`,
  choices `clamp(1.1rem, 3.2vmin, 2.25rem)`).
- Slides are Tiny Little Office text decks (`assets/slides-lib.js`, a slide
  between `---` lines, `>` lines are speaker notes) drawn by
  `assets/vendor/deck-kit.js`. `assets/kinetic-kit.js` redraws kinetic slides
  in 3D with vendored three.js, falling back to the still slide without
  WebGL 2 (lines 1 to 12).
- `assets/video-stage.js`: each stage plays its own copy (own `<video>` or
  the YouTube iframe API, lines 21 and 64 to 95) and steers toward the room's
  state with timed pings.
- `assets/board-room.js` (`/board/room/`): Excalidraw 0.18.1 vendored, framed
  by each stage; strokes go stage to room by `postMessage` and back
  (addon-stage.js `toDraw`, line 1141; worker `toStages`, line 357).
- The QR: `drawQr()` (addon-stage.js 1188 to 1200) with `qrcode-generator`
  from jsDelivr (`addon/stage/index.html` 271). `drawPhoneWay()` (1177 to
  1186) draws the room's address and QR on the welcome, **but only when not
  `roomPage`** (line 1179), so an unframed projector stage hides it today.

### `/room/` (`room/index.html`, `assets/room-page.js`)

The open room's own page: the panel (`OpenRoom.mount`, room-page.js 223)
and the stage in an iframe (`/addon/stage/?room=<code>`, line 237), scaled
from 640 by 360 on narrow screens (lines 245 to 253). With no code it asks
for a Meet-shaped code (lines 12 to 22). In Zoom (`&in=zoom`) it loads
Zoom's SDK (lines 76 to 181); elsewhere it touches no SDK.

### What the stage assumes from Meet or Zoom

| Assumption | Cohort stage | Open-room stage |
|---|---|---|
| Who is the leader | The person whose panel pushes views (only that person's stage hears) | The room's `host` pid, set by whoever sends `start` (room-logic.js 516 to 524) |
| Identity | Supabase session in the panel | A random 32-hex secret in `localStorage` `hs-room-secret` (room-client.js 8 to 17), hashed to an 8-byte pid (worker.js 147 to 150) |
| Which scene or slide | Panel state, sent per change | Room state `show`, `at`, `shown`, broadcast by the Durable Object |
| Frame size | Meet's main stage frame; Zoom's meeting tab | Any; `vmin` type and `fit()` |
| Sync | Meet frame messages, 3 s and 15 s hellos | One WebSocket, flushes batched at 150 ms (worker.js 290 to 297) |

### Every Meet or Zoom touchpoint a standalone version replaces

Meet add-ons SDK:
- `addon-stage.js` 58 (guard), 1454 to 1458 (`createAddonSession`,
  `createMainStageClient`), 108 and 116 (`loadSidePanel`), 854 and 999
  (`notifySidePanel` for acts and frames), 1466 and 1496
  (`frameToFrameMessage`), 1538 and 1547 (key presses and hellos).
- `addon.js` 71 (guard), 308 and 5365 (`getMeetingInfo` gives the call code),
  1221, 5175, 5192 (`startActivity`), 5226 (`endActivity`), 5089, 468, 515,
  5314 (`notifyMainStage`), 5329 to 5330 (`createSidePanelClient`).
- `open-room.js` 178 to 185 and 1072 to 1073 (`startActivity` with the
  room's stage URL), 1903 (`toStage` through `notifyMainStage`).

Meet REST API (Google sign-in, not the SDK):
- `calendar-lib.js` 114 and `my-drive.js` 678 (create Meet spaces, used for
  Run in Meet and for breakout calls), `my-drive.js` 700,
  `meet-attendance-lib.js` 8, and `rooms-view-lib.js` 17 (who is in each
  call).
- `tools/rooms/room-logic.js` 783 to 784: `groups` refuses to launch without
  Meet links (`meetOk`, line 90). **Open-room breakouts are Meet calls.**

Zoom Apps SDK:
- `room-page.js` 76 to 181 (`config`, Collaborate, sidecar, breakout events,
  host check, `is_cohort_call` poll) and 195 to 222 (the `side` adapter).
- `assets/zoom-side.js` 19 to 21 (config list), `assets/zoom-rooms.js`
  (Zoom breakouts), `assets/platform.js` (codes from meeting numbers and
  UUIDs; `zoomCode` 10 to 18, `zoomBreakoutCode` 37, `zoomMeetingCode` 41).
- `tools/zoom-host/worker.js` only adds security headers so Zoom will frame
  the site (lines 1 to 20). Not needed in the room.

**For an in-person open room, none of these are on the path.** The cohort
path needs all of the Meet ones replaced (see section 3).

---

## 2. How state flows between leader and audience

### Open rooms (the in-person engine)

- **Transport:** one WebSocket per tab to `wss://humanshaped-rooms.benwilkoff.workers.dev/room/<code>`
  (`assets/addon-config.js`; `RoomLib.socket`, room-lib.js 29). One Durable
  Object per code (`idFromName`, worker.js 27). Hibernating sockets, with
  `ping`/`pong` answered without waking the object (worker.js 179).
- **Hello:** `{ t: 'hello', secret, name, role, from }` (room-client.js 31).
  Roles: `panel`, `stage`, `watch` (not a person), `breakout` (worker.js 373).
- **Client messages** (room-logic.js `apply`, 504 onward): `start claim hand
  title goals keeps open talk go show ask reveal close answer pick pin note
  vote unnote clear board site muse mcopy mstate page pasted card clock
  clockAdd stance stances works work place feature groups draw lay strokes
  workbook wbAnswer video vreport time wbCollect` and the `rooms*` family for
  breakouts. Host-only set at line 500.
- **Server messages** (room-client.js 41 to 60): `welcome room talk html mine
  words works places strokes pointer wbMine wbAll drawing myWork floats ready
  time breakout rooms ended error`. Host-only extras: `words` (answers in
  people's words, without names), `works`, `places`, `rooms` (worker.js 305
  to 311).
- **Question kinds:** nine, `choice multi scale words short rank dot mark
  sort` (room-logic.js 11).
- **Storage:** the room object in Durable Object storage, saved at most every
  5 seconds (worker.js 313 to 327); erased when the host ends it (440 to 451)
  or a day after its last change (alarm, 329).
- **Making a session ready:** `POST /room/<code>/ready` with `{ session,
  file }` up to 600 KB, kept six hours (worker.js 37 to 49, 197 to 214); the
  first `panel` to say hello gets `{ t: 'ready' }` (`handReady`, 216 to 221),
  and `open-room.js` 112 to 120 starts it.
- **Limits:** `MAX_SOCKETS = 600` per room (worker.js 9, 187); `LIMITS.people
  = 300` names in the public room (room-logic.js 6, 334); rate limit per
  socket of 40 messages per 10 seconds, 200 for the host, 300 for strokes
  (worker.js 337 to 342); origin check only when an `Origin` header is sent
  (worker.js 26).

### Cohort sessions (Supabase)

- **Tables:** `sessions`, `scenes` (`kind` in talk, presenter, question,
  design, rooms, break, reflection, video; `20261004050000_run_of_show.sql`
  17 to 35, widened in `20261203030000_video_scenes.sql` 5 to 7),
  `scene_notes`, `scene_decks`, `live_checks` and `live_answers` (questions
  and answers, `20261003080000_live_session.sql` 56 to 86), `live_queue`
  (shown work), `live_requests`, `live_room_state`, `show_state`,
  `stage_marks`, `boards`, `board_libraries`, `workbooks`,
  `workbook_answers`, `breakout_rooms`, `breakout_setups`, `room_posts`,
  `room_sends`, `call_runs` (`20261110010000_call_runs.sql` 13 to 20),
  `call_guests` (`20261104030000_call_guests.sql` 7 to 14),
  `session_events`, `session_words`, `session_talk`, `session_marks`,
  `session_captions`, `moment_feedback`, `model_copies`.
- **Realtime:** the panel subscribes to `postgres_changes` on `live_queue`,
  `live_checks`, `live_answers`, `live_requests` filtered by cohort, with a
  15-second poll as fallback (addon.js 5247 to 5277). Private broadcast
  channels: `class:<cohort>` for reactions, stances, and presence
  (`assets/class-channel.js` 1 to 15), `board:<id>` (`assets/board.js` 682),
  `room-model:<group>` (addon.js 1282). Several further `setInterval` polls
  (addon.js 701 to 702, 734, 2553 to 2554, 2638).
- **Auth:** GitHub sign-in through Supabase; Google added to the same account
  by a one-time code (`20261112060000_add_google_account.sql`); in a cohort's
  call, anyone without a member account comes in as a Supabase anonymous user
  (`signInAnonymously`, addon.js 5288 to 5295) and `join_call` adds them to
  `call_guests` (`20261110010000_call_runs.sql` 60 onward), which makes them
  `in_cohort` (`20261104030000_call_guests.sql` 19 to 28). A leader can tie a
  guest to a member. `is_cohort_call(code)` is callable by `anon`
  (`20261107020000_is_cohort_call.sql` 17 to 18).

### What a phone with only a short code needs, and what exists

It needs: the page, a room key (made on first visit), a name it types, and
the room's code. **A no-account join path exists today:** `/room/?<code>`
(PAGES.md line 162) opens with a name and lets anyone answer every question
kind, propose and vote, react, use workbooks, and draw. The add-on's open
room ("Any Meet call that is not a cohort's is an open room",
ADDON-DESIGN.md 393 to 398) is the same panel. What is missing for the room:

1. **A short code.** Room codes must match `^[a-z]{3}-[a-z]{4}-[a-z]{3}$`
   (worker.js 8; `call_runs` check in `20261110010000_call_runs.sql` 14;
   `RoomLib.typed` and `codeOfSearch`). Ten letters is a lot to type from a
   projector.
2. **A protected host.** Whoever presses Start is host (ADDON-DESIGN.md rule
   1; room-logic.js 516 to 524), a `ready` session goes to the first panel
   to open (worker.js 216 to 221), and anyone can `claim` after the host's
   sockets have been gone 60 seconds (`TAKE_OVER_MS`, room-logic.js 12, 526
   to 530; the button, open-room.js 1736). In a room of strangers with the
   leader on a phone that locks, all three are open doors.

---

## 3. How a session is authored, and whether it runs unchanged

- **Drive sessions.** `/plan/` writes a `.humanshaped` file (MIME
  `application/vnd.humanshaped.session+json`, `assets/my-drive.js` 51): six
  owned keys (`kind version title length about parts`) and a `runs` array the
  host's panel writes (PLAN-DESIGN.md 225 to 260). Part kinds: Slides,
  Question, Propose and vote, Draw together, Website, Interactive model,
  Instructions, Timer, Workbook, Video, In groups (PLAN-DESIGN.md 117 to
  135). Run in Meet posts `SessionMerge.planOf(file)` to the call's room
  (`assets/plan.js` 1580 to 1585), then opens Meet.
- **Cohort sessions.** `scenes` rows plus `scene_decks` and `workbooks`,
  edited on `/session/?c=&s=` and in the slide studio (SESSION-DESIGN.md).
  They already convert to a Drive file: `SessionPlan.fromScenes`
  (`assets/session-plan.js` 254 onward), used by the session page's Save to
  my Drive (`assets/session.js` 447), which also copies deck pictures out of
  the private `deck-pictures` bucket into Drive (435 to 445).

**Yes, the same session can run as a live presentation with no change to authoring.**
A Drive session needs only a "Live presentation" beside Run in Meet that posts
the same body to a new room code. A cohort session can go the same way
through `fromScenes`, with one loss: what people do lands in the open room
(names typed, no accounts), not in `live_answers`, `session_events`, or each
member's record. Running a cohort session in the room with full cohort
records would need the cohort stage to be fed without Meet (a host-only
`cast` message through the room, or the cohort panel driving an open room
the way the "Open rooms' tools in cohort sessions" bridge already joins one,
ADDON-DESIGN.md 382 to 391). Recommend leaving that out of the first build.

---

## 4. Audience components: plain browser, frame-bound, or projector redesign

| Component | Plain browser page | Depends on Meet or Zoom | Projector redesign |
|---|---|---|---|
| Nine question kinds (panel, `assets/question-view.js`; stage `check` view) | Yes, on `/room/` today | No (open room) | Light: big counts already `vmin`; `words` and `short` lists need a cap and larger minimums for 300 answers |
| Propose and vote (`note`, `vote`, `unnote`) | Yes | No | Hide the stage's own propose form (`addon/stage/index.html` 101 to 103) on a projector; show top ideas only at 300 people; the host already has `unnoteAny` |
| Reactions and stances | Yes | No | Hide the strip's buttons on a projector; keep the floats |
| Workbook and Keep a copy (open-room.js 1491 to 1515, markdown download) | Yes; downloads on a phone (Zoom alone gets the copy-text fallback) | No | Projector shows count answered only (`wbCount`) |
| Board / Draw together (`/board/room/`) | Yes, but only inside a stage frame: strokes go through the stage (addon-stage.js 1131 to 1141) | No | 300 people on one canvas is unworkable (`MAX_ELEMENTS = 150` per send, board-room.js 13; `LIMITS.drawing 4000`); use per group, or the projector watches while a few draw |
| Interactive models (`mstate`, `mcopy`; `model-modes.js`, `model-picker.js`) | Yes | No | Unverified on phones (heavy frames); "together" mode suits a projector |
| Video together | Yes | No | Only the projector should play; phones must not (300 copies with sound). Today each stage plays its own copy (video-stage.js 1 to 11) |
| Show a website | Stage only ("everyone gets their own working copy on their stage") | No | Projector shows it; phones need it only for "use it yourself" |
| Slides | Stage only | No | Already projector-shaped; speaker notes never reach the room (ADDON-DESIGN.md Open rooms rule 3) |
| Breakout rooms UI (room card, debrief) | Yes, but launching needs Meet links or Zoom | Yes (room-logic.js 783 to 784; `zoom-rooms.js`) | Needs rooms with no call: table groups |
| Cohort learner panel (`addon.js` standalone `?c=&s=`) | Partly: learners only; "Leaders run sessions from the add-on in Meet" (addon.js 22 to 27) | Yes for leaders | Out of first scope |
| QR on the welcome | Drawn only when framed by Meet (addon-stage.js 1179) | No | Must show on a projector, large, with the short code beside it |

**One socket per phone matters.** `/room/` opens two sockets per phone, the
panel's and the framed stage's (room-page.js 189 to 239, stage `role:
'stage'`). Three hundred phones make 600, which is `MAX_SOCKETS`; the
projector and the leader would be refused ("This room is full", worker.js
187). An in-person audience page should not frame the stage by default.

**The projector would count as a person.** `here()` counts a `stage`
socket whose pid has no panel (worker.js 278 to 287). A projector on its own
device therefore shows in "N tabs open", in answer meters, and would be dealt
into a breakout group (`groups` deals `who.present`, room-logic.js 787 to
791). It needs a role like `watch` that is never a person.

**Every flush carries every name.** `publicRoom` puts up to 300 names in
`people` and up to 200 notes in every broadcast to every socket (room-logic.js
323 to 343; worker.js 298 to 312), and the panel redraws when `room.people`
changes (open-room.js 719). At 300 phones that is a large message on each
change and a phone redraw on every join. A slim view for non-hosts (counts,
not names) is worth doing before a large room.

---

## 5. Follow-up paths that exist

- **Open rooms, for the host:** a Drive session keeps each run's record in
  its own file (`assets/run-record.js`, `SessionRuns.write`; ADDON-DESIGN.md
  Open rooms rule 16): parts in order, each question's answers as shown, ideas
  with proposers' typed names and votes, breakout rooms, calls for help, and
  who was here as minute ranges. On by default, the host can turn it off, and
  everyone sees the lobby line while it is on. Past runs show in `/plan/`.
- **Open rooms, for each attendee:** Keep a copy of a workbook as markdown
  (open-room.js 1440, 1538, 1491 to 1515); save the drawing as a picture or
  file from the board's menu (PAGES.md row `/board/room/`). Nothing is sent
  to them afterward, and the room is erased at the end. **There is no "my
  record of today"** for an anonymous attendee. Unverified: whether the panel
  keeps past answers after a question closes beyond the current `mine`.
- **Cohorts:** `live_answers`, `workbook_answers`, `session_events`,
  `session_words`, `session_marks`, `moment_feedback` persist; the session
  page's After and each learner's moments (SESSION-DESIGN.md "Feedback on a
  moment", "The rooms afterward"); `followup-lib.js` (the leader's own
  follow-up text, lines 1 to 9); `session-story-lib.js` (what happened, from
  what was kept); reminders and notices through GitHub in private per-person
  repositories (`supabase/functions/reminders`, `notices`); Course Builder
  export (`course-import`). None reach an anonymous in-person attendee.

A $0 way to give people their own record: at the end, the phone offers
"Keep everything from today", a markdown file built in the browser from what
that phone answered, proposed, and wrote (the room already sends `mine`,
`wbMine`, and the closed questions' summaries). Signing in later could
attach it to an account; not needed first.

---

## 6. Test harnesses to reuse

- **Node unit and flow tests** (`tools/test/*.test.mjs`, `node --test`).
  The relay's rules are pure (`tools/rooms/room-logic.js`) and tested directly
  (`room-logic.test.mjs`, `room-stage.test.mjs`, `room-breakouts.test.mjs`,
  `room-calls-end-relay.test.mjs`, and others; 20 files import it).
  `fixtures/open-room-harness.mjs` drives the real `open-room.js` host panel
  in a mini DOM against a stand-in relay built on the real room logic, with a
  hand-moved clock (lines 1 to 30); `open-room-relaunch.test.mjs` is the model
  for an end-to-end in-person flow test (start, question, answer, results).
  New tests needed: projector role excluded from people and dealing; a keyed
  room refuses `start` and `claim` from anyone without the key (with a
  negative control); short-code alias; groups with no links.
- **Headless layout:** `tools/responsive/check.mjs` (widths, sideways scroll,
  screenshots). Projector checks: 1920 by 1080, 1280 by 720, and 1024 by 768
  (old projectors). Phones: a 375px iframe, since headless Chrome has a 500px
  floor (memory note "Headless Chrome 500px floor").
- **Real devices, as the Zoom loop does** (`research/zoom/README.md`,
  `tools/zoom-test/zoom-meeting.sh`):
  - **Mac:** Chrome with test profiles; one window full screen on
    `/stage/?<code>` (the projector), another as the host's controller.
    `tools/mac-ax/axdrive` from UniversalAppTemplate for background clicks.
  - **iPad:** Safari on `/room/?<code>` as an audience phone, opened with
    `xcrun devicectl`, captured with `xcrun devicectl device capture
    screenshot`, and driven with the `hsd` device server (memory note "Drive
    Ben's devices"; the passcode is asked once). In December 2026 Ben said a
    browser test on the iPad was not worth it for Zoom's panel, but here the
    phone browser is the product, so Safari on iPad is the closest real-device
    proxy for a phone. Note: Ben took the iPad back at 7:10 PM on December 11;
    check that it is free before using it.
  - **Windows PC:** `ssh -i ~/.ssh/tidbits_win benwi@10.0.0.85`, with
    `tools/win-window/winwin.py` from UniversalAppTemplate (as
    `zoom-meeting.sh pc` uses it) to open Chrome or Edge on `/stage/?<code>`
    in kiosk mode, as the projector machine, and screenshot it.
  - **Scale:** a Node script opening 300 WebSockets (Node 22 has a global
    `WebSocket`) against a **separate test deployment** of the rooms Worker
    (for example `humanshaped-rooms-test`), never production, answering one
    multiple-choice question in a burst; measure time to the projector's
    counts and the Worker's CPU and request counts in the Cloudflare
    dashboard.

---

## 7. Proposed architecture

### Principle

One session engine, the open room. One channel, the room's Durable Object.
Three views of it: the **projector** (the stage), the **controller** (the
host's panel, on the leader's phone or laptop), and the **audience** (the
panel, on each phone). No Supabase in the room's path, no accounts, no Meet or
Zoom. $0 holds because rooms already run on the Workers Free plan ("reaching a
daily limit stops rooms for the day and costs nothing", `tools/rooms/README.md`).

### Pages (each needs its row in PAGES.md first)

| Page | Status | What it is |
|---|---|---|
| `/stage/?<code>` | **New** (no `/stage/` exists) | The main stage for a projector, full screen, under "Everyone": the open-room stage with `projector=1`. Shows the welcome's QR and short code large, hides the name form, the reaction and stance buttons, and the propose form; plays video and websites; never counted as a person. It can take a clicker's arrow and Page Down keys only when opened with the host key |
| `/room/?<code>` | **Changed row** | The audience page and the controller. An in-person room opens phone-first with the panel alone (one socket); "See the stage here" is a choice, not the default. Its no-code form also takes the short code. Whoever holds the room's host key (`#lead=<key>` in the address, kept in that browser) sees the host's panel: the same page, the role shown by the interface (PAGES.md rule 5) |
| `/plan/` | **Changed row** | Gains Live presentation beside Run in Meet |
| `/session/?c=&s=` | **Changed row, later** | A leader's Live presentation, through `SessionPlan.fromScenes` |

Recommend against a separate `/join/` page: `/room/` already is the join page
(PAGES.md rule 3, one home for each thing). The QR points at
`humanshaped.org/room/?<short>`.

### Joining: short code plus QR

- **Short code:** six digits (a numeric keypad on every phone,
  `inputmode="numeric"`), unique among live rooms, made by the rooms Worker
  when the room is made ready. It maps to a full room code, so nothing that
  checks the Meet-shaped code changes. Storage: one small Durable Object per
  short code (`idFromName('join:' + digits)`), holding `{ code, until }`,
  erased with the room. That needs a new class and a wrangler migration tag
  (`v3`, `new_sqlite_classes = ["Join"]`), or it can reuse the `Room` class
  with a distinct name prefix and no new class (simpler; recommend this).
- **QR:** the projector draws `https://humanshaped.org/room/?<digits>` with
  the existing `drawQr` (addon-stage.js 1188 to 1200), and the six digits in
  type readable from the back.

### The protected host

- Live presentation makes a random host key in the leader's browser and sends
  its SHA-256 with the ready session (`POST /room/<code>/ready`, `keyHash`).
- In a keyed room, `start`, `claim`, and `hand` need the key: the first
  `start` must carry it, and `claim` is refused unless it does (the 60-second
  take-over stays for unkeyed rooms, which keeps Meet's open rooms as they
  are). `handReady` sends the session only to a hello that carries the key.
- The key travels in the URL fragment (never sent to a server by the
  browser) to the controller and, if wanted, the projector. Losing the
  controller phone: open the controller link on any device to take over.
- The controller asks for the Screen Wake Lock (`navigator.wakeLock`) so a
  leader's phone does not lock mid-session; reconnects are already handled
  (room-client.js 62 to 84, `visibilitychange`), and answers are kept by pid.

### What is reused and what is new

Reused unchanged: `tools/rooms/room-logic.js` rules for every question kind,
Propose and vote, workbooks, stances, reactions, clock, video sync, models,
board; `assets/open-room.js`; `assets/room-client.js`; `assets/addon-stage.js`
open-room path; `assets/run-record.js` and the Drive run record; `/plan/`;
`SessionPlan.fromScenes`.

New or changed:
- Worker: `projector` role (excluded from `here()` people, counts, and
  dealing); keyed host; short-code alias; `groups` with `inperson: true`
  making a code per group with no link; a slim `room` broadcast for
  non-hosts (counts in place of the 300 names).
- Stage: a `projector` mode (welcome QR and digits, no controls, light theme
  forced, larger minimums).
- `/room/`: an in-person mode without the stage frame; the short code;
  controller recognition by key; a group card for table groups.
- `/plan/`: Live presentation.

### Migrations

- **Supabase: none** for the room. Open rooms keep nothing in the database.
- **Cloudflare:** none if the short code reuses the `Room` class; one
  `[[migrations]]` tag if it gets its own class. Deploy the Worker before the
  site, as the README says for room changes.

### Risks

1. **Free-tier limits at 300 phones (verify against current Cloudflare docs;
   from memory, not measured).** Durable Objects on the Free plan allow about
   100,000 requests a day, with incoming WebSocket messages counted at 20 to
   1; outgoing messages are not counted. A 300-person hour (a join each, some
   reconnects, a few answers each, and the 50-second ping answered by the
   auto-response, worker.js 179) looks well under that, but CPU and duration
   limits for broadcasts to 300 sockets every 150 ms are untested. Supabase
   Realtime's Free plan allows roughly 200 concurrent connections (from
   memory), one reason to keep Supabase out of the room's path. Measure with
   the load test (slice 8) before promising 300.
2. **Room full.** 300 phones with today's `/room/` make 600 sockets, the cap.
   Fixed by one socket per phone (slice 3).
3. **Host theft.** Today's first-to-start and 60-second take-over rules
   (section 2). Fixed by the key (slice 4).
4. **Abuse of anonymous joins.** Anyone can make new secrets and so new
   people; the origin check passes when no `Origin` is sent (worker.js 26),
   so a script can connect. Per-socket rate limits exist (worker.js 337 to
   342), per-room socket cap exists, but nothing caps sockets per address.
   Mitigations at $0: a per-IP socket count in the room object (`CF-Connecting-IP`),
   the host's existing Remove for ideas (`unnoteAny`), answers never shown
   with names (Open rooms rule 5), and the host choosing what reaches the
   projector (Pick for discussion).
5. **Names on the projector.** Proposers' typed names appear with ideas.
   Strangers can type anything; the host's removal must be one tap from the
   controller.
6. **Every phone receives every name** in `people` (room-logic.js 334). In a
   room of strangers this is more than an attendee needs (slim broadcast).
7. **Phones locking.** iOS closes WebSockets in the background; the client
   waits to reconnect until the page is visible (room-client.js 76 to 84). An
   answer survives (kept by pid); a leader's controller needs the wake lock.
8. **Video and sound.** If phones keep a stage, 300 copies of a video play.
   The phone page must never play the room's video.
9. **Cohort records.** Running a cohort session in the room through
   `fromScenes` loses per-member records; say so on the button.
10. **No RLS involved** in the room path; the rules are the Worker's. Any
    later bridge to cohort tables would go through `join_call` and
    `call_guests` (anonymous Supabase users), with the Supabase connection
    limits above.

### Build plan, smallest useful first

Each slice ends with a check that can fail, and a real-device look.

1. **Measure today's path, no code.** Leader's laptop: `/room/?<new code>`,
   Start a session. Windows PC: Chrome full screen on
   `/addon/stage/?room=<code>` as the projector. iPad Safari and a second Mac
   Chrome profile: `/room/?<code>`. Ask a multiple-choice question, answer on
   both, reveal. Record what the projector shows (expected: works, with the
   name form showing and the projector counted as a tab). This is the minimal
   end to end, already possible.
2. **Projector page.** `/stage/?<code>` (PAGES.md row first), `projector=1`
   mode, `projector` role in the Worker. Tests: room-logic test that a
   projector is not in `people`, counts, or dealing; screenshots at 1920 by
   1080 and 1024 by 768.
3. **One socket per phone.** In-person `/room/` with the panel alone,
   phone-first layout at 375px, "See the stage here" optional. Test: the
   harness counts one socket per audience page.
4. **Protected host.** Keyed `ready`, `start`, `claim`, `hand`; `handReady`
   only to the key. Tests with a negative control (an attendee's `start` and
   `claim` refused; an unkeyed Meet room unchanged).
5. **Short code and QR.** Six digits mapped to the room; `/room/` accepts
   them; the projector's welcome shows the QR and digits. Tests: alias made,
   resolved, erased with the room, refused when stale.
6. **Live presentation from `/plan/`.** Makes the code and key, posts the
   session, opens the projector window and the controller. First full
   in-person run on Mac, PC, and iPad: project, join by code, answer a
   multiple-choice question, see results live.
7. **Controller on a phone.** The host panel at 375px for Next, Reveal,
   Remove, the clock; Wake Lock; clicker keys on a keyed projector.
8. **Scale.** Slim broadcast for non-hosts; a 300-socket load test against a
   test deployment of the rooms Worker; record latency and usage.
9. **Table groups.** `groups` with no links: a code per group, each phone's
   card shows its group, the debrief on the projector. Tests on the stand-in
   relay, as `room-breakouts.test.mjs` does.
10. **Board and workbook on phones.** The board inside the phone page for a
    group (one board per group, the projector shows one at a time); workbook
    Keep a copy on iOS Safari's download path.
11. **Keep everything from today.** A markdown file of the phone's own
    answers, ideas, and workbook answers at the end; the host's Drive record
    unchanged.
12. **Projector reading pass.** Light theme forced on the projector, heavier
    weights, minimum sizes, caps on long answer lists; checked by
    screenshots shrunk to a quarter size as a stand-in for the back row, and
    once on a real projector.

Run of the cohort session in the room with full cohort records is not in
these twelve; it waits on a decision about feeding the cohort stage without
Meet (section 3).
