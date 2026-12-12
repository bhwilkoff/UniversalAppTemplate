# Human Shaped Sessions in Zoom: port ledger

*Z16a, December 10, 2026. Seeded from the template's
`docs/templates/PORT-PARITY-LEDGER-template.md`, held to the
`cross-platform-parity-discipline` skill's three levels.*

I want a leader and a learner who move from a Google Meet session to a Zoom
meeting to find the same session: everyone looking at the main stage
together, each with their own panel beside it, the same verbs, finished to
the same standard, in Zoom's idiom.

**Reference:** the Google Meet add-on (`/addon/`, `/addon/stage/`), enumerated
from ADDON-DESIGN.md (The shape, Rules, The main stage is shared, The
learner's panel is the class in order, The learner's panel says what a
learner does, Asking, Questions for everyone, See the answers after
answering, Show your work, Showing a learner's app, Learners see, The rooms,
Open rooms) and the Tools lists in `assets/open-room.js` (`TOOLS`) and
`assets/addon.js` (`TOOL_LABELS`).
**Port:** a Zoom App, one webview per person (side panel or popped out), plus
Zoom's Layers (Immersive) for the meeting's canvas.
**Binding design doc:** ADDON-DESIGN.md, "In Zoom".

Levels: **Reach** (a person can get to it in Zoom), **Works** (seen doing its
job in a real Zoom meeting), **Parity** (the same verb, at its native place,
with the stage as the main screen and the panel beside it, seen from that
side). Tiers: T1 seen on a device in a real meeting; T2 code read, nothing
ran; T3 Ben judged it. Legend: ✅ (T1/T3) · 🔨 built, T2 only · ⏳ not built ·
❌ regressed or broken · 🚫 not possible, with the reason · n/a, with the
reason.

## Where it stands, December 10, 2026, evening

- **The stage is not the main screen anywhere in Zoom yet.** Until tick 37 it
  sat in a strip above each person's panel (the phone room page), which is
  why earlier ✅ cells below are Works at most, never Parity. Tick 37 took the
  stage out of the side panel (Ben: "It shouldn't be in the sidebar at all")
  and gave the host's Main stage control Zoom's Immersive mode, never yet
  seen working. **So today a Zoom learner has no stage at all**: every
  stage-side verb for a learner is ❌ until Z16b settles the surface.
- No Parity cell is ✅. Parity needs the Z16b surface: each person's large,
  interactive stage plus their panel.

## Level 1. Surfaces

| Surface | Meet | Zoom today | Reach | Works | Parity | Evidence |
|---|---|---|---|---|---|---|
| Leader's panel | Meet's side panel | Zoom side panel, the room page's panel (`open-room.js`) | ✅ | ✅ | ⏳ | T1 tick 11, 27, 31 (open room only; the cohort panel, `addon.js`, is not loaded in Zoom: Z15a) |
| Learner's panel | Meet's side panel | Zoom side panel, the room page's panel | ✅ | ✅ | ⏳ | T1 tick 31 (iPad); one view, as a guest of an open room; T1 tick 77: a desktop guest opens the cohort panel through Zoom's invitation popup (stage beside it) |
| Each person's stage, the main screen | Meet's main stage (activity) | Collaborate: the leader's copy becomes a meeting tab ("My Human Shaped Dev") showing the stage alone, full width; the leader's panel is Zoom's sidecar in the right panel; learners outside Collaborate see Zoom's share of that stage | leader ✅, desktop learner (share) ✅, mobile (share) ✅ | leader ✅ (stage tab + sidecar panel, tick 52); learners: the share carries the stage only, seen on the iPad (tick 53) | ⏳ (learners see, but can't act on, the stage) | T1 tick 49, 51, 52, 53; guests can't join Collaborate before publishing; mobile gets the share only |
| A breakout room's page | the room's own Meet call | Zoom's breakout room, the room page with a `zz` code | ✅ | ✅ | ⏳ | T1 tick 27 (desktop), 31 (iPad) |
| Phone and tablet | `/room/` in a browser (no add-on) | Zoom mobile app (installed app only) or `/room/` | ✅ | ✅ | ✅ (iPad) | T1 tick 29, 31; unpublished app installs only on its own account; T1 tick 80: the iPad asked the leader a question from its panel and the host's panel listed it |
| Browser guest | Meet in a browser, add-on | Zoom Web App has no Apps; `/room/` link from People | ✅ | ✅ | n/a | Copy link, T1 tick 11 (old bar); People tab placement 🔨 tick 37 |

## Level 2. Verbs

### The leader

| Verb (ADDON-DESIGN) | Reach | Works | Parity | Tier and note |
|---|---|---|---|---|
| Start a session (open room) | ✅ | ✅ | ⏳ | T1 tick 11, 31 |
| Open a Drive session | ✅ | ⏳ | ⏳ | T1 tick 65: Show my Drive sessions in Zoom showed "Connect Drive in your browser. Code Q2J-AS9" and opened humanshaped.org/zoom/connect/ straight away (no untrusted-site page now that humanshaped.org is allowed); the page showed the same code; Google's account window then waits for a person's choice (outside my tab group), so Works waits on one real click |
| **Run in Zoom from the planning page** (final step after approval) | ✅ (Run in Meet) | ✅ (starts the meeting and opens the app; the code step sits under a disclosure) | ⏳ | Ben, December 11, 2026: leaving Zoom for the page and back is no better than opening Drive from Zoom, so the main path is now in Zoom: **Open <last session>** (T1 tick 83, real Safari: one tap, Google, one account choice the first time, Done, the session opened in the panel). The code path was seen working (tick 82). Needs the Marketplace client ID for Zoom's own open-the-app link, and publication |
| **Drive session rows** (open-room mode, leader with no cohort) | ✅ | seen: welcome and notes, the question part with a guest's answer ("1 of 1 answered"), the part's open-during links, the board part (large, interactive, both sides), reactions and stances, propose and vote, show your work; **ticks 85-87, a real Base Rates and Regression file (8 parts) on Mac + PC (full window) + iPad:** welcome and slides parts, two Ideas at Play model parts on the stage, a multiple-choice question, a one-word question (PC and iPad answered in the panel only; words on the stage), the workbook (answered by PC and iPad in the panel; no Save button: the host panel collects it into the run's `workbooks`, no CSV), the run record kept in the one `.humanshaped` file (names, parts, words, workbook; read back through Drive), the Drive token reaching Zoom's sidebar copy (no Connect button after Collaborate), Open from Zoom with zero clicks in Safari, the iPad joined through Zoom's Join dialog and opened the app from More, Apps; **ticks 90-96 add (Mac host, full-size PC guest, iPad):** Put up instructions, Start a timer (pill on the stage and the panel, Time is up), Show a website (own site refused as designed; a site that refuses framing shows blank with Open it in a new tab), Show a video (YouTube, synced Play and Back 10 s, guests press play), Ask for work (form in the guest's panel), Give everyone a model with an R model and a Python model (R is ready / Python is ready after the Marketplace allow list got the model hosts), guest Keep a copy on Mac, PC, and iPad (the copy appears in the panel, selected), Send to breakouts (Zoom makes the room and invites everyone while the stage is not shared; the panel asks the leader to press Stop when it is), a person inside a room sees the room panel with Share our screen (opens the one-key share page in their browser); a cohort session (tick 97): slide builds stepping point by point, the cohort strip, a cohort question answered by the guest, a model with a copy for each person; **tick 98:** a PC guest with the panel open was moved into Room 1 automatically with the app open; in the room it sent its answer (it appeared on the leader's panel with Show on the stage) and asked the leader to come (a help request with Done); rooms share with Zoom's own Share (Ben's call; the key-based share page is built but off); **tick 99 (every part and slide from one Drive file, Mac host + PC learner, two meetings):** all part kinds and all slide kinds listed in README tick 99 seen on the stage, most on the PC; fixed this tick: point-by-point slides in Drive sessions, scale length and end words, GitHub slides in Drive sessions; open: website part that refuses framing is a blank stage, an unclosed workbook sits above the learner's current question, kinetic versus/spectrum/define and PC answers for dot/mark/rank/multi/short not yet seen; not yet: Make leader for a signed-in member | ⏳ | The most-used path. T1 tick 82 from a real Drive file. Audit (`~/.humanshaped/zoom-rts/drive-session-zoom-audit.md`): 9 gaps, 6 fixed this tick, 3 open (below) |
| Run a cohort's session | ✅ | ✅ | ⏳ | T1 tick 54, 55, 57: Sessions I lead after the browser sign-in; the cohort panel runs in Zoom |
| Open the main stage (Before you start, Main stage) | ✅ | ✅ | ⏳ | T1 tick 39: Zoom said Success; the stage filled the host's meeting window; Main stage reads On. Parity waits on learners seeing it |
| Next, Back, the part's clock | ✅ | ✅ | ⏳ | T1 tick 11 (stage strip) |
| Slides on the stage, Speaker notes | ✅ | ✅ | ⏳ | T1 tick 11 |
| Ask a question; Read the answers; reveal; Pick for discussion; Ask it again | ✅ | ✅ | ⏳ | T1 tick 11 (ask, reveal); tick 57: a cohort question asked in Zoom reached the iPad learner; reading the answers on the host unseen |
| Propose and vote; Questions for everyone | ✅ | ✅ (leader) | ⏳ | T1 tick 66: host opened a round, proposed, saw the idea with Vote, Remove, Answer now; learners' side waits on the iPad |
| Put a dot on it; Mark it up; Sort into groups | ✅ | ⏳ | ⏳ | T2 |
| Draw together (the board) | ✅ | ✅ | ⏳ | T1 tick 11 |
| Show a website; Show someone's app; Feature someone; Who is ready to show | ✅ | ✅ (site as a link) | ⏳ | T1 tick 60: example.com (off the allow list) went up as a card on the iPad's stage ("Open example.com", QR) and a line in its panel ("Open it"); opening it shows Zoom's untrusted-site page first; app framing on the list T2 |
| Give everyone a model | ✅ | ✅ (leader's stage) | ⏳ | T1 tick 67: "A Line That Predicts Earnings" (Ideas at Play, CC BY 4.0) ran interactive on the host's Collaborate stage tab with its attribution; how learners get their own copy waits on the iPad |
| Show a video (Video together) | ✅ | ✅ (YouTube) | ⏳ | T1 tick 64: on the iPad's stage after the Zoom Worker's CSP allowed YouTube's scripts ("Press play to join the class"); playback together T2 |
| Ask for work; Workbook | ✅ | ⏳ | ⏳ | T2 |
| Start a timer; Put up instructions; Clear stage | ✅ | ✅ (instructions, timer) | ⏳ | T1 tick 59: a card shown from the host's Tools appeared on the iPad's stage and panel; timer, Clear T2 |
| Send to breakouts (Zoom's own rooms), rooms' time, Visit, Call everyone back, End breakouts | ✅ | ✅ | ⏳ | T1 tick 25, 27, 31 (open room); tick 58: a cohort's Breakouts made Zoom's rooms ("All participants have been invited to join breakout rooms"), the rooms' clock ran, the learner's own view showed The rooms and Your room; moving by name missed the guest; tick 61: **by participant id, Zoom moved the iPad into Room 1**, and the app reopened there showed the cohort's room card |
| Each room's work, Put on stage | ✅ | ✅ | ⏳ | T1 tick 31 (an answer from the iPad's room) |
| People: who is here, Make leader, answered | ✅ | ✅ (who is here) | ⏳ | T1 tick 66: Who is here lists the cohort's members (Not yet), Leaders, Guests in Zoom; Make leader not tried |
| Bring people in: Invite everyone in Zoom; Copy link for browser guests | 🔨 | ⏳ | ⏳ | Moved to People (tick 37); invite T1 tick 29 from the old bar |
| What everyone sees (Learners see miniature) | ✅ | ⏳ | ⏳ | T2 |
| Record the session; record to Drive | ⏳ | ⏳ | ⏳ | Zoom cloud recording is Pro; local recording T2 research (Z13) |
| Diagnostics (`tools/diag.sh`) | ⏳ | ⏳ | ⏳ | not wired for Zoom frames |

### The learner

| Verb (ADDON-DESIGN) | Reach | Works | Parity | Tier and note |
|---|---|---|---|---|
| Follow the class: the part, what the stage and leader say | ✅ | ✅ | ⏳ | T1 tick 31 (open room); tick 57: the iPad's cohort panel and stage followed the host to part 1 and part 5 |
| See the stage as the main screen | ❌ | ✅ (desktop guest; iPad) | ⏳ | T1 tick 76: a Windows desktop guest saw the leader's stage large and alone on Zoom's share and it followed Next. T1 tick 80: the **iPad** (Zoom mobile, joined by the meeting ID) also saw it, full screen as "Ben Wilkoff's screen", and Apps, Human Shaped Dev opened the app's own page (stage on top, panel below) with the host's share as a floating thumbnail. Earlier "iPad sees only the host's tile" (tick 39) was before the stage was shared. |
| Answer the open question in the panel (choices, words, scale, dot, mark, sort, order); Change my answer | ✅ | ✅ (words; desktop guest too) | ⏳ | T1 tick 57: the iPad sent a words answer; "Your answer is in. You can change it until the question closes."; other kinds T2; T1 tick 77: the PC guest answered an ad hoc question; "You answered" and Change my answer; the leader's Read the answers counted it |
| Answer on the stage (press a choice, type, dot, mark, piles) | ✅ | ✅ (words) | ⏳ | T1 tick 57: the iPad's own stage showed the question and answer box, linked to the panel's |
| See the answers after answering (own panel and own stage) | ✅ | ⏳ | ⏳ | panel T2; stage ❌ |
| Propose an idea, vote; Questions for everyone | ✅ | ✅ (desktop guest) | ⏳ | T2; T1 tick 78: the PC guest proposed an idea in the panel, voted on the stage, and the host saw it with 1 vote, Remove, Answer now. Questions for everyone unseen |
| Show your work: Show my app to everyone; Share my screen; Open it on my screen; Back to the class | ✅ | ✅ (desktop guest, as a link) | ⏳ | T2; Share my screen opens a window, which Zoom's frame may block; T1 tick 79: the PC guest saved an address, pressed Show my work, the leader's panel read "A guest, Ready to show", Show it put it on the stage as a link card with a QR code and Open (the site refuses framing), on both screens; Share my screen not tried |
| Ask your leader; Take it back | ✅ | ✅ | ✅ (desktop guest) | T1 tick 57: the iPad's question appeared in the host's panel; Take it back shown; T1 tick 77: the PC guest's question reached the host's panel with I answered it and Show it to everyone |
| React (on the stage's strip) | ❌ | ✅ open room (PC guest, iPad); cohort ⏳ | ⏳ | T1 tick 81, open room: the PC guest pressed Agree and the iPad pressed Not sure and a heart; both stages and the host's showed "Agree 1, Not sure 1" and the host's panel "2 open". Cohort session: the large stage hid its strip (two CSS rules); fixed and seen in real Chrome (`tools/board/zoom-strip-check.mjs`), not yet seen in a Zoom cohort call |
| Go to your room and back (Zoom moves you) | ✅ | ✅ | ⏳ | T1 tick 31; on mobile Zoom closes the app at each move (tick 31, 32 lines) |
| In the room: Our answer, Send our answer, Put our board on the stage, Ask your leader to come, Message your leader | ✅ | ✅ | ⏳ | T1 tick 31 (open room); tick 61: a cohort's room card in Zoom's Room 1 on the iPad (Your room, the clock, the question, Put our board on the stage, Ask your leader to come, Message your leader, Back to the main call); Ask your leader to come reached the host |
| Bookmark this moment | ✅ | ⏳ | ⏳ | T2 |
| Name: "The class sees you as", Change | ✅ | ✅ | ⏳ | filled from Zoom's screenName, T1 tick 31 |
| Learner in a cohort session | ✅ (guest) | ✅ | ⏳ | desktop guest (PC, tick 69): sees the stage large and alone on Zoom's share, muted; | T1 tick 57: the iPad opened Human Shaped Dev from Apps in the cohort's meeting and came in as a guest of the session (Sign in as a member offered) |

## Level 3. Owner feedback

| # | Ben's words (abridged) | Status | Evidence |
|---|---|---|---|
| F1 | "It really seems like we're just testing Zoom out ... build the functionality we need in order to have a session run directly in Zoom" | open | Z15, Z16 |
| F2 | "The sidebar in Zoom is essentially unusable ... huge amounts of space for buttons. The logo and welcome" | 🔨 | tick 37; unseen in a meeting |
| F3 | "The stage should take up the full screen ... It shouldn't be in the sidebar at all" | open | stage surface Z16b |
| F4 | "The whole point of a session is that we are looking at the main stage together" | open | Z16b |
| F5 | "Most of the question-answering and responses are in the learner sidebar as well" | open | learner rows above |
| F6 | "Make sure that we are building new capabilities for Zoom and not breaking things for Google Meet" | ✅ | tick 34: review, suite, board checks, a real Meet call |

## Superseded assessments

- **ZOOM-PARITY.md's "46 same"** (Z1, December 10, 2026) counted our own code
  carrying over as parity. Nothing in Zoom is at parity until the stage is the
  main screen with the panel beside it; this ledger is the truth.
- **Row 3.10, Reactions,** said "one row of reactions in the learner panel";
  ADDON-DESIGN puts them on the stage (learner rule 3). Fixed in
  ZOOM-PARITY.md the same day.

## Fix log

| # | Date | What was wrong | Fix | Rows it closed |
|---|---|---|---|---|
| 1 | 2026-12-10 | Stage in a strip above each panel; Zoom bar on top | Stage out of the side panel; actions into People (tick 37) | F2 (unseen) |

- Tick 101 (Dec 11, 11:09 PM): the nine question kinds, workbook, propose and vote, board drawing and the video seen from the real iPad learner; two layout fixes (iPad dot and mark picture, sort results header). Still unseen: board text note from a learner, kinetic versus, spectrum, define, Make leader, tour card (S5), twelve-card sort (S6), first-click swallow, stage-reload layout.

- Tick 102 (Dec 11, 11:42 PM): every kinetic kind stepped on the Mac stage; S5, S6, first-click swallow and the stage-reload layout closed with reasons (README); Make leader and a learner's board text note stay unseen.
