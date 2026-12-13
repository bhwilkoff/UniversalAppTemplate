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
