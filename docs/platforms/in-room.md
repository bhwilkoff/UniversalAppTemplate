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
  code. It shows only the current moment (`in-room-presenting`).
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
- **A second leader device is paired, not given the key.** From the controls,
  Pair a phone asks the server for a one-time token (random, valid about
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
and never shown to other attendees. A competitive game mode may show a chosen
nickname, only when the leader turns it on for that session, never by default
(`learning-orientation-design`).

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

A script opened 150 phones against a separate test Worker (it refuses to run
against production, with a negative control in its test) and ran three rounds
of ask, answer, react from a home connection: 150 of 150 joined in about 3.8
seconds, 0 failures, 0 missed questions, ask-to-phone latency p50 238 ms and
p95 about 0.3 seconds (450 samples). Not measured: 300 phones, a venue's own
Wi-Fi, and the vendor dashboard's request and duration counts afterward.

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

## Parity

An "In the room" family in `PARITY.md`. A verb that needs a room's physical
presence (Look up, Turn to your neighbor, Photo to the board) is `n/a` in Meet
and Zoom with that reason; Meet's and Zoom's verbs that need a call (native
breakouts, a Marketplace listing) are `n/a` here.

## Naming the launch

The planning tool's button that starts a presentation in a room is named
"Live presentation" ("Live" where space is tight). "Run in the room" names
nothing a person knows and is not used. Beside it, the Google Meet and Zoom
launches are icon-only (a camera glyph in each brand's color as a plain mark,
never a copy of a logo), 44 by 44 px, each with an accessible name and a
tooltip: Run in Google Meet, Run in Zoom, Live presentation. Live is the
rightmost, at the top right.
