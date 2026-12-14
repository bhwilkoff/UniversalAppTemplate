# Presenting in a physical room (optional)

Read this before building or running a presentation where the audience sits
in one room: a projector, the audience's own phones, and a device in the
leader's hand. It is the third shell of the same web build that serves the
video-call family (`DECISIONS.md`, Decision 057; Meet and Zoom are Decision
056). The verbs are the ones a call has (ask, answer, show results, rooms);
the room adds moves a call cannot make, because everyone can see each other.

## Which skill

- `in-room-presenting` first: the decision rules, the one-moment rule for the
  audience's screen, the touch rules, how to test on real devices, and the
  mistakes the first build made.
- `live-learning-sessions` for the session model (questions, rooms, replay).
- `mobile-first-density-design` and its `touch-first.md` for sizes and safe
  areas; `universal-feature-states` for waiting, empty, error, and offline.
- `zero-cost-hosted-backend` for the free relay; `cross-platform-determinism`
  if a value (a table group, a daily pick) must match on every device.

## Shape

Three kinds of device, one room.

- **Projector page.** A full-screen page with no controls and no host key.
  It shows the current moment large (read from the back of the room), the
  join QR code, and the four-character code. It is a role of its own: it is
  never counted as a person, never answers, and never appears in a roster.
- **Phone page (the audience).** Joined by scanning the QR code or typing the
  code. It shows only the current moment (`in-room-presenting`): a table group
  moment replaces the question rather than stacking above it, and the screen
  works at any size and orientation with the touch rules in
  `mobile-first-density-design/touch-first.md`.
- **Leader device.** The controls: next, back, reveal, ask again, look up,
  a clock, remove, who is here. The leader may present from a laptop or an
  iPad mirrored to the projector and drive from a phone, so the controls and
  the projector page are two pages, never one.

## Joining

- **QR first, a code as the fallback.** The code is four characters from an
  alphabet of 26: the consonants B C D F G H J K M N P R S T V W X Z and the
  digits 2 to 9. No vowels, so it never spells a word on a projector; no L, Q,
  Y, 0, 1, so nothing is mistaken for anything else. Case, spaces, and hyphens
  are ignored; show it as two pairs, large. Four characters is about 457,000
  codes; a code lives at most a day.
- **Guessing is made pointless, not impossible.** The join lookup counts
  misses per network address per minute and refuses after about twenty; a room
  sends its answers only to people in it. A code is a way in, never a secret.
- **One socket per phone.** A page that opens a second socket (a stage frame
  and a panel, as in a call) halves the room's capacity and doubles its
  traffic. Count people by a secret kept on the phone, not by sockets, so a
  locked phone that reconnects is the same person.
- **No account, no email.** A person joins with nothing and leaves with
  nothing taken. People save their own work at the end.

## The leader

- **The host key lives in the URL fragment**, which a browser never sends to a
  server, and the server stores only its hash. Without the key a room cannot
  be started, claimed, or handed on. The projector page never needs it.
- **A second leader device is paired, not given the key.** From the launching
  page's Live menu (never the controls, which is already the phone), Pair a phone asks the server for a one-time token (random, valid about
  ninety seconds, single use, stored hashed); the phone opens the room with the
  token in the fragment, and the server marks that phone's person as a leader.
  A photo of the token on a mirrored screen is harmless after one use. An
  audience member cannot mint one.
- **The leader's device holds the screen awake** with the Screen Wake Lock
  and reconnects when the phone unlocks. Answers survive because they are kept
  by person, not by socket.
- **A room goes live when the controls open**, not when the audience arrives.
  The waiting screen must say so in the room's own words ("Waiting for the
  presenter"), not in a call's.

## Who sees whose name

Names are anonymous to the room and visible to the leader. A name is one
skippable first moment (one field, Continue, Skip), kept for the leader alone,
and never shown to other attendees. A chosen nickname exists only in quiz mode
and only when the leader turns it on for that session, never by default (see
"Quiz mode"). A second skippable moment is allowed only for that switch, and
the one-skippable-moment rule in the design kit is amended to say so.

## Moves only a room allows

Each one sends people to each other, not into their screens.

- **Answer, talk, answer again.** Ask once; the phones answer; the leader asks
  the same question again after a talk; the projector shows both rounds side by
  side, so people see their own thinking move.
- **Look up.** The leader calms every phone to one quiet screen with no
  content, so heads rise. It must be clearable from the controls (see the
  redraw rule in the skill).
- **Turn to your neighbor.** A timed pair task; the phone shows a calm clock
  and a way to leave, nothing to read.
- **Table groups.** People are dealt into groups; the phone shows its table's
  mark and notes, and a group answers as a group.
- **Your page from today.** Built on the phone from what the person did, saved
  to their own device through the share sheet or a download, offered only at
  the end moment. No email collection.
- **Photo to the board.** A person sends a photo of what is on their table; it
  goes only to the leader (the leader's own storage), who chooses what reaches
  the projector.

## The reaction pulse

A live, count-only feedback loop, off until the leader turns it on for a
presentation (one switch per presentation, never a default).

- **On the phone**: one quiet icon-only button, shown only while the switch is
  on; it opens a small grid of emoji plus Agree, Not sure, and Disagree when
  the leader enabled those. No label text, no streaks, no prompts to react.
- **What is counted**: per moment (the question or slide on screen) and per
  5-second bucket, as counts only. The room keeps no list of who reacted.
- **The trace**: a line over time with volume bars and the top emoji, shown on
  the leader's device always and on the projector only when the leader toggles
  it. Label the axes in words (Agree above the line, Disagree below).
- **Your own reactions**: each person sees their own reactions on their own
  page from today, and nowhere else.
- **The run record** keeps counts per moment without names.
- **Guardrails** (`learning-orientation-design`): the pulse is never a score,
  a grade, or a rating of the presenter or of any person; people are never
  ranked by how they reacted; it informs the leader's next move and invites
  people to think, it does not replace asking a real question.

## Photo to the board

A person sends a photo of what is on their table to the leader only. The
phone downsizes it before sending (long edge about 1280 px, JPEG quality
stepped down until it fits about 150 KB), and the room caps the total (about
40 photos, 3 per person, a grid of 9 on screen). The leader's device saves them
to the leader's own Drive or as one zip downloaded through the browser; the
room's Worker never stores a picture past the session. File names are numbers,
never a person's name. The leader chooses what reaches the projector.

## The projector reading pass

The projector is read from the back row, not at arm's length. Rules: a light,
high-contrast theme; body text 28 px at 1920 px wide with the rest scaled from
it; every distinction carried by shape plus color plus a label (never color
alone: a table group shows a color, a shape, a letter, and its size); thick
outlined bars with numerals; caps on long lists (40 notes, about 12 words)
with a count of the rest; footnotes large enough to read. Check by
screenshots at 1920 by 1080 and at quarter size, then in a real window.

## A slim broadcast for 150 phones

Send each phone only what its screen draws. With a fixture of 150 named
attendees, 40 answers, 10 ideas, and a six-choice question, a phone was sent
7,678 bytes per broadcast before and 878 after (89 percent fewer); the leader
still receives the detail (10,588 bytes). Test that a phone's message carries
no other person's name.

## The load test

A script opened phones against a separate test Worker (it refuses to run
against production, with a negative control in its test) and ran three rounds
of ask, answer, react from a home connection. 150 phones: 150 of 150 joined in
about 3.8 seconds, 0 failures, 0 missed questions, ask-to-phone latency p50
238 ms and p95 about 0.3 seconds (450 samples). 300 phones, on the same free
plan: 300 of 300 joined in about 6.9 seconds, 0 failures, p50 181 ms and p95
210 ms (900 samples), about 37 KB and 61 messages per phone. Not measured: a
venue's own Wi-Fi, more than 300, and the vendor dashboard's request and
duration counts afterward.

## Run of show: a room has no stage to open

A multi-part session is stepped through, not opened. In a call the leader's bar
read "Open the main stage"; in a room the projector page is the stage, it is
never counted as one, and the button silently did nothing. Every earlier test
had used a one-part fixture, so nobody saw it until the whole 24-part session
was posted to a room. In a room the bar reads Start: the first part, then Next:
the part (with the kind's icon, and Point or Slide inside a slides part, and
Close the question while one is open); Back leaves a part for the one before;
the run-of-show rows are 44 points, tappable to jump, with a play shape on the
current part and a check on the finished ones; the stage line says what the
projector shows, or that it is not connected. A part left open closes with its
part; a timer chip clears a few seconds after it expires or when the leader
moves on; a page that refuses a frame goes up as a link card each phone opens.

**Rehearse the whole session.** Keep a checked-in full-session fixture (one
part of every kind, with a correct answer on a choice part to prove the key
never leaks) and a rehearsal test that posts it to the real worker with a
projector and two phones and steps every part. Then rehearse the real session
once on real devices. A one-part fixture hides this class of bug.

## Hibernation: state not saved is lost

A Durable Object with hibernating sockets leaves memory between messages and
wakes from storage. Anything kept only in memory silently resets in the middle
of a session: the first quiz build lost its key this way (the leader's count
froze, Lock sent phones no quiz, Show the answer refused), and an audit found
group boards, a lone reaction, strokes, photos, and the notes of what each
device was last sent lost the same way.

- Save what must survive a sleep, with caps; say in a comment or doc which
  state is intentionally not saved (floats, pointers, the leader's own
  counters).
- One storage key per large value, none past about 90 KB (the limit is 128
  KB; stay well under). A field past the limit is split into chunk keys.
- Write only the keys that changed, and debounce: a burst of 150 answers is
  one write, and a change that sets no broadcast (a stroke, a photo) schedules a
  save at most every few seconds.
- On waking, mark what each device needs to be told again, so a table group or
  board taken down right after a wake still reaches phones and the projector.
- The test: drive every in-person state through the real worker, build a fresh
  room object on the same storage and sockets, and check that the next message
  and the next broadcast still work. A source check does not catch this.
- Erase everything at the end (`deleteAll`), and never send a secret (the
  answer key) to any device before the reveal.

## Quiz mode

An extension of ask, close, reveal, and ask again, not a separate game. A
choice or several-choice question becomes a quiz question when the leader marks
a correct answer and may add a reason (a short line). The sequence is the one
peer instruction uses with the answer at the end: answer alone, lock, see the
spread, talk, answer again, then the answer with its reason.

Why it is built this way (`learning-orientation-design`): a quiz that pays for
speed teaches people to be fast and to watch the leaderboard; one that pays for
understanding after talking sends people to each other. So:

- Off by default, per session and per question; the leader gates it.
- Only the final answer is scored; the first answer stays private and unscored.
- No time anywhere: no countdown that scores or locks, no speed bonus, streaks,
  wagers, podium, or sound. The server ignores when an answer arrived.
- Your result is yours: right or not appears only on your own phone and your
  own page, never red, never "Wrong", no vibration. The key is never sent to
  any phone before the reveal.
- Table points, when table groups exist: round(10 x members right on their
  final answer / members at the lock). Correctness, not agreement (agreement
  pays a table for converging on a wrong answer), with individual
  accountability. Divide by members present, not by answers, so a table cannot
  gain by leaving the unsure silent. Standings are a leader switch and off by
  default.
- Nicknames only when the leader turns them on, one skippable moment ("What
  should we show for you?", Continue, Pick one for me, Skip), 2 to 20
  characters, unique ignoring case and spaces, refused when equal to anyone's
  real name or on a word filter (letter swaps and repeats caught). Every
  refusal reads the same neutral words ("Try another"), so the filter is not a
  game to probe. The leader sees "Nickname (Name)" and can hide one: it then
  shows "A guest", the phone is asked again, and the old nickname stays taken.
- The nickname board is off by default, projector only, the top 5 with ties
  sharing a place (up to 8 lines), never zeros, never skippers, never the
  bottom, nickname and points only. An alphabetical full list would expose who
  is missing from it.
- "How sure?" (Guessing, Fairly sure, Sure) after choosing and before the
  lock, off by default, private and never scored; a confident miss earns one
  line on the person's own page. It is a leader switch because it costs one
  more tap per question.
- The recap and the run record keep counts, never names.

## The leader's first run

A leader's first time must not need the documentation. The Session tab opens
with a Before-you-start checklist as pills that mark themselves done:
Projector connected, Phones joined (a count), Screen awake. Pair a phone lives
in the launch menu beside Open the leader controls, not on the controls page.
The two-press rule for the one destructive move: End asks again
("End now"), because ending erases the room. The end is a moment of its own:
phones show a closing line and the single button "Your page from today", and
the projector shows a calm closing view. Before ending, the leader sees a Recap
card with counts only (phones, notes, photos, ideas, the spread of each
question) and a Download the recap button; the Recap and the run record hold no
names. The attendee's own page is built on the phone from what the person did
(their answers, notes, reactions, quiz result, how sure they were) with a
Revisit checklist, saved by the share sheet or a download, and nothing is sent
to anyone.

### The controls are a path, not a toolbox (Decision 060)

A leader who sees fourteen same-sized buttons cannot tell where the session
is. The controls answer three questions in order: where am I, what do the
projector and the phones show, and what do I do now.

- **A header that names the step in plain words**: "24 parts, not started",
  "Part 7 of 24, Question", "After part 24 of 24".
- **One filled button in the bottom bar**, naming the exact move and, on a
  second line, what comes next or the count that says whether to press now
  ("12 of 18 answered"). Start, Next, Close the question, Lock answers, Show
  the answer, Wrap up, End. No other filled button on the page.
- **A Now card** that states what the projector shows and what the phones
  show, as two labeled facts, with at most three actions for the current part.
- **Start in Tools, run in the session view.** Anything the leader starts on
  purpose (neighbor talk, table groups, photos, reactions, nicknames, quiz
  settings) lives on its own tab, every field labeled above it (a placeholder
  is an example, never the name) and every number a stepper. While one runs it
  appears in the Now card as a running row with its one stop action.
- **The checklist is the first step; Recap and End are a final Wrap up step**,
  reached by the bar or an End early menu item. End takes two presses.
- **Show the code.** A tonal button in the header covers the projector with the
  join QR and the four-character code, large, over whatever is up. It is
  host-only (refused from an attendee and outside a room in person), saved with
  the room so a sleeping server keeps it, never shown on phones (a phone's
  screen is identical with it on or off), and put away by Next, Back, or a
  jump in the run of show, so a forgotten code never covers the next part.

Where things launch. Pairing a second phone and the join code both live in
the launching page's menu: the leader controls page is already the phone. The
launch icon only opens a menu, as the other platforms' icons do; a pop-up
opened second in one click is blocked by the browser, so never open two
windows from one press (the menu offers each window as its own press).

A label must be true the first time it is read. A button that said "Again"
before anything had been asked, or "Draw" while drawing was already on, made
leaders doubt the screen; name the move as it is now ("Ask again" only after
an answer, "Done" while drawing is on).

## Backend at $0

One Cloudflare Durable Object per room, on the Workers Free plan, holds the
sockets (with hibernation) and the room's state; nothing else is needed for the
room's path, and a database with a small connection cap (a hosted realtime
channel) stays out of it. A room ends and its state is erased; the daily limit
stops rooms for the day and costs nothing.

**Check the limits again before promising a size; they change.** In December
2026 the numbers were these (from the vendor's documentation, not measured
here): about 100,000 requests a day on the Free plan with incoming socket
messages counted at 20 to 1 and outgoing messages not counted; a cap on sockets
per room object; CPU and duration limits that a broadcast to 300 sockets every
150 ms had not been tested against. Build for the size you have measured (about
150 was the first target), slim the broadcast (send counts, not every name),
and load-test on a test Worker before saying a larger number.

Free-plan estimates, **to be rechecked** before a large event: a 90-minute
session of 150 phones was estimated at about 3.5 percent of the daily request
allowance (incoming messages at 20 to 1); duration and storage stay far under
their limits; the maximum sockets per object is not documented as a number, and
the room's own cap is far below the figure a search summary gave. The
estimates came from reading the vendor's pages, not from the dashboard.

## Build

One web build; the room's pages are gated on the page address (`in=room`) or a
class set from it, never on a user-agent. A change in a file shared with Meet
or Zoom is additive or gated, and their checks run after it (Decision 056).
Nothing on the phone page may name a call product, and nothing in Meet or Zoom
may name the room.

## Test

A projector window, a leader window, and a real phone (never a narrow desktop
window alone). The recipe, the manners, and the mistakes are in the skill
`in-room-presenting`; the harness commands are in `docs/DEVICE-HARNESSES.md`.
What only a real device can show: the keyboard moving the page, a field under
16 px zooming, safe areas in landscape, a drag taking the page's scroll, a
floating browser toolbar over the foot, a locked phone dropping its socket, the
Wake Lock refused, where a saved file lands, and the projector read from the
back row. The agent is never the tester of these.

Lessons from driving phones: a phone UI test runner must attach to the app
(`hsd app <bundle-id>`) before the first call or it ends; drawing needs a slow
press-and-drag (`hsd drag`), not a tap or a swipe, and the Draw button must
show plainly that it is armed; a static host caches HTML for about ten minutes,
so a fresh deploy looks broken (read the version the page reports, hard reload
the projector, or wait); a message dropped by the client layer passes every
source check and fails on a device, so send each new message from a phone and
see it on the leader and the projector; and a test that builds a tree of its
own must clear `GIT_DIR` and `GIT_INDEX_FILE` before any git call.

## Parity

An "In the room" family in `PARITY.md`. A verb that needs a room's physical
presence (Look up, Turn to your neighbor, Photo to the board) is `n/a` in Meet
and Zoom with that reason; Meet's and Zoom's verbs that need a call (native
breakouts, a Marketplace listing) are `n/a` here.

## Naming the launch

The planning tool's button that starts a presentation in a room is named
"Live presentation" ("Live" where space is tight). "Run in the room" names
nothing a person knows and is not used anywhere. Beside it sit the Google Meet
and Zoom launches. The three are icon-only, 44 by 44 px, each with an
accessible name and a tooltip: Run in Google Meet, Run in Zoom, Live
presentation. Live is the rightmost, at the top right.

**Third-party marks.** A company's logo is not ours to redraw.

- Where the company publishes its artwork for exactly this use (Google Meet's
  branding page), use the official file unaltered: no recoloring, no
  stretching, no enlarging past its neighbors, its clear space kept.
- Where the company requires written permission (Zoom), draw a generic glyph
  (a plain camera) in a neutral color and send the permission request; swap in
  the real mark only when the answer is yes, and then unaltered.
- Never a copy that is nearly the logo, and never a third-party mark larger or
  louder than the owner's own.
- The audience glyph for Live presentation is the product's own, drawn in the
  platform's icon style.
