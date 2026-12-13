# In the room: plan (December 12, 2026, 7:30 PM)

Ben, December 12, 2026: "human shaped should also work as a standalone platform for doing presentations in real life as well... interact on their own devices in all of the ways that they can in Meet and Zoom, but with additional capabilities for interaction and backchanneling that can only be accomplished with humans all in the same room."

Sources: RESEARCH.md (tools, pedagogy, room-only moves, 22 components) and CODE-AUDIT.md (the open room already exists: one Durable Object per code, `/addon/stage/?room=` unframed, `/room/?<code>` phone page with nine question kinds, Propose and vote, workbooks).

## Milestone 1: a room you can run today, safely
Build slices 1 to 6 of CODE-AUDIT.md section 7: measure today's path; `/stage/?<code>` projector page with a projector role; one socket per phone; protected host key; six-digit code plus QR; "Live presentation" from /plan/.

## Milestone 2: the moves only a room allows
Answer, talk, answer again; Turn to your neighbor; Table groups; Look up; Photo to the board; Your page from today.

## Milestone 3: scale and reading
Slim broadcast and a 300-socket load test on a test Worker; projector reading pass; phone controller.

## Tick log
See README.md.

## Ben's decisions (December 12, 2026, 7:37 PM)
1. Names: anonymous to the room, named to the leader. A competitive game mode (Kahoot-style) may let participants show a name or nickname; reference his Tidbits Trivia app for that code. Game mode is optional and opt-in per session, never the default (learning-orientation test applies).
2. Size: build for about 150 now; slim broadcast and load test later (milestone 3).
3. Photos to the board: the leader's own Drive.
4. Follow-up: people download or save their own content at the end; no email collection at all.

## Queue (newest first; the loop reads this before its own list)

### 1. Controls on a second device (Ben, December 12, 2026, 8:15 PM)
Ben: "since you'd likely be presenting by mirroring your screen from a computer or iPad, I'd like to be able to control the session from a second device (I.e., the sidebar controls are on my phone while the presentation is being displayed from my computer). If we need to write a native app to do that, I'm okay to go down that route."

Design (no native app needed; web page plus Screen Wake Lock):
- The computer or iPad shows only `/stage/` full screen (what is mirrored). It never shows the controls or the host key.
- The phone is a second leader device. Pairing: from the leader's controls (or from the first device that holds the key), "Pair a phone" asks the Worker for a one-time pairing token (random, valid 90 seconds, single use, stored hashed); the phone opens `/room/?<code>&in=room#pair=<token>`. The Worker, on a socket carrying a valid token, marks that device's pid as a leader (the pid is derived from a secret kept on the phone, so reconnects after the phone locks keep the role). The token is useless after one use, so a photo of it on a mirrored screen is harmless after 90 seconds or one use.
- Alternative start: the phone starts the room itself (opens the session from Drive in /plan/ on the phone, Live presentation, and then only the computer opens `/stage/?<code>` by typing the short code; no key ever on the computer).
- The phone controller at 375px: Next, Back, Reveal, Ask again, Look up, the clock, Remove; Wake Lock; reconnect on unlock.
- Why not native: a web page already gets sockets, Wake Lock (iOS 16.4 and later), and reconnect. A native app earns its place only for hardware clicker keys, background audio-grade persistence, or lock-screen controls; revisit after a real phone test.
- Tests: the second device is refused without a valid token; a token works once; a token expires; an attendee cannot mint one; the paired phone can start, claim, and hand but a plain attendee cannot (negative controls).

### 2. A shorter room code
See ROOM-CODE.md: four characters, no vowels, no look-alikes; refuse misses per address.

### 3. First room-only moves (builder running): answer-talk-answer-again, turn to your neighbor, look up, your page from today.

### 0. Touch first, any screen size (Ben, December 12, 2026, 8:20 PM) - top priority after the current batch
Ben: "Let's make sure that the design of the audience 'on phone' experience does a great job adapting to any screen size. And that it meets the needs of a touch interface rather than what we have been building, which is pretty exclusively a mouse and keyboard experience."
Opus design audit running -> TOUCH-DESIGN.md and touch-measure.js. Then a Sonnet builder implements the ranked fixes (must fix first), adds the rules to DESIGN-KIT.md and a test that fails on a target under 44 CSS pixels, then I measure with touch-measure.js at 320, 375, 390, 430, 768, and 1024 widths (iframes) and look at screenshots on the Mac, the PC, and a real iPhone or iPad if Ben says one is free.

### 0b. The attendee phone shows only the current moment (Ben, December 12, 2026, 8:30 PM)
Ben: "We need to make the attendee experience on the phone extremely simple. There is no reason to add additional things that are outside of the presentation you are attending right now."
Binding. The in-person attendee page shows one moment at a time and nothing else: waiting, a question or activity, Look up, the neighbor clock, a table-group mark, a workbook, a drawing, the end. No persistent header, no name form on the live screen (one skippable first moment, then never), reactions and stances only when the leader turns them on, "Your page from today" only in the end moment, no start-your-own or Drive controls, no "See the stage here". Sent to the touch builder; becomes a DESIGN-KIT rule with a test.

### 0c. Reactions become a live pulse (Ben, December 12, 2026, 8:55 PM) - NEXT BUILD after the photo and projector batch
Ben: "I think having reactions during the session is actually cool. The ability for a live session to know how people are reacting to each slide and the session as a whole is very cool. It feels a little like the reactions that debates use to know about whether or not a point is hitting with voters or not."
Decisions (his answers): (1) Feature gate: the leader decides per presentation whether attendees can react at all (a session setting, in the plan file and as a switch in the leader's controls). When it is enabled, each attendee phone shows a well-designed ICON button (not a word button) that opens or closes their reaction control; the button is quiet when closed. (2) Who sees the live trace: the leader live; the projector only on a leader toggle (a debate-style trace of the room's reactions over time, with the current slide marked). (3) Afterward: each attendee's own reactions per slide on "Your page from today" (their reactions next to each slide title); nothing about others there. The leader's run record (Drive) gets the room's per-slide and whole-session summary, as counts with no names.
Design notes for the builder: reactions are anonymous to the room and the leader may see names only if names are on elsewhere (default: counts only); aggregate per moment (slide, question, activity) and per time bucket (for example 5 seconds) in the room's memory; the live trace is a smoothed net of Agree/Disagree plus emoji counts, with no per-person data; the control stays one compact icon; keep it 44 to 48 points; never block the main action; ignore reactions when the feature is off (server-side); a test per rule, including that Meet and Zoom behave as before. Learning-orientation: the trace is for the leader to adapt and for people to reflect later, never a score; no ranking of people; no gamification.

## Vision completion (Ben, December 13, 2026, 7:50 AM)
Ben: "Do as many rounds of the loop as you need in order to fully implement the vision of this third type of presentation." (The first two are Google Meet and Zoom; this is Live presentation.)

Definition of done, each with a check that can fail and a real-device look:
1. Every Part and Slide runs as a Live presentation start to finish (all 24 parts), leader on the Mac (and a leader on a phone), attendees on the iPhone, the PC, and Chrome windows, projector on the Mac. Nothing in the Meet or Zoom run path changes.
2. Collaborate: a board per table group (one shared board each, the projector shows one at a time), group notes and debrief seen on devices.
   Built December 13, 2026 (not yet seen on a phone or projector): Group boards in the table controls; own simple canvas (assets/group-board-lib.js), strokes by slot (color plus shape) with no names, saved one key a group (gb:<n>) so a sleeping room wakes with its boards (room.gb), capped at 150 strokes, 300 points, 60 KB a group, 600 KB a room; projector shows the one group chosen by Debrief A, B, with Previous group and Next group; the leader saves a group's PNG through MyDrive.photos or downloads it. Check: tools/test/in-room-group-boards.test.mjs.
3. Make meaning together: answer-talk-answer-again, Look up, Turn to your neighbor, Photo to the board, sort into groups: each seen on the iPhone.
4. Follow up: a Recap for the leader (counts per slide, pulse summary, photos saved by choice) and for each attendee a page they keep (their answers, ideas, workbook, own reactions per slide, revisit questions listed in the file), with no email collection; the end moment; "Your page" seen on a device.
5. Vote: opt-in quiz mode with nicknames (Ben, Dec 12: "if we did any kind of game type experience like Kahoot we might need the ability to let participants show their names or nicknames"; see the Tidbits-Trivia repo), built for learning: correct answers revealed with the room's reasoning, scored as table teams and not for speed, individual nickname boards only if the leader turns them on, never the default.
6. The leader's first run: a Live presentation page on the site that explains it by showing it (PAGES.md row first), a before-you-start checklist in the leader's controls (projector window, test phone, wake lock), the end of a session, and a clear way back when a phone locks or a window closes.
7. Reach: leader controls at phone size on the iPhone (paired), accessibility pass (VoiceOver names, focus, contrast, reduced motion, text zoom), reconnect after a phone locks, a 300-phone run on the test Worker to find the edge.
8. Docs and parity: PARITY.md and PAGES.md rows, the template page and skill, the plugin sync, the research notes.

Ben-gated (ask by multiple choice with a recommendation first when reached): Zoom's icon permission email (draft written), a real projector and venue Wi-Fi run, anything that touches Marketplace listings.

### Quiz mode decision record (December 13, 2026, 8:30 AM)
QUIZ-DESIGN.md (Opus) says build it as an extension of ask, close, reveal, and again: a question becomes a quiz question when the leader marks a correct choice (choice and multi only) and may add a reason up to 280 characters; only the final answer earns points; no time or speed anywhere; table points are round(10 x members right / members at the lock); individuals see right or not only on their own phone with no red and no vibration; the nickname board is off by default (top 5, ties shared, never the bottom); nicknames are asked once, skippable, only when the leader turns them on, with unique 2 to 20 character names and a word filter; the answer key never reaches any device before the reveal. Defaults chosen by the lead (Ben may change): top 5 on the board; table standings OFF until the leader turns them on; "How sure?" OFF. Phases: 1 correct answers, reveal, private results; 2 table points; 3 nicknames and the board (DESIGN-KIT.md's "one skippable first moment" rule must be amended first); 4 "How sure?" and editing correct answers on the plan page.

### Defect queue found by the draft-page builder (December 13, 2026, 8:27 AM), build in the next round
1. With the trace on the projector, the reaction card overlaps the results and the emoji list runs past its card (projector layout).
2. The leader's "Show the trace on the projector" label does not flip to "Hide the trace from the projector" after it is pressed (a redraw-signature miss like the Look up bug: include pulseShow in the change signature).
3. The neighbor prompt shows only the typed words, without "Turn to your neighbor and"; the leader must write a whole sentence (the placeholder promises a lead-in): the stored prompt should be the lead-in plus the typed words.
4. The table group size minimum is 3, and a single-group projector card is tiny (scale a small number of groups up).
Also from the page: copy lines for Ben to review are listed in the builder report (kept in README.md).

### Hibernation audit (December 13, 2026, 9:10 AM) - next builder after the defect queue
Finding by the quiz builder: a Durable Object with hibernating WebSockets is dropped from memory between messages and woken from storage, so any room state left out of `save()` ("memory only") silently resets mid-session. The quiz key was lost this way (leader count froze, Lock sent phones a room without the quiz, Show the answer refused). Audit every in-person state for the same loss and fix each: pulse buckets and per-moment counts, table groups and their notes, group boards (`room.gb`), photos (stored per key already), reactions and stances, calm and neighbor clock, answer rounds (first answers), the leader's checklist counts, aliases, pairing tokens and leaders, quiz. Rule: state that must survive a sleep is saved with caps and erased by deleteAll at the end; state that may be lost (floats, pointers) says so. Add one test that builds a fresh Room on the same storage after each feature's messages and asserts the next message still works (the pattern in tools/test/in-room-quiz.test.mjs), and amend research/inroom docs (QUIZ-DESIGN "memory only" lines, LIMITS.md storage estimates) and the template skill in-room-presenting with the lesson.
