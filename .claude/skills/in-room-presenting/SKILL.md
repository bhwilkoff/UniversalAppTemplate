---
name: in-room-presenting
description: "Use when building, testing, or running a presentation, class, or workshop in a physical room where the audience uses their own phones (a projector page, phones joined by QR and a short code, a leader device), or when making any audience page used on a touch screen. Carries the decisions and the mistakes of the first build: a four-character code with no vowels or look-alikes, the host key in the URL fragment and a one-time token to pair a second leader device, one socket per phone, a projector that is never counted as a person, names anonymous to the room and visible to the leader, the rule that the attendee screen shows only the current moment, the room-only moves (answer-talk-answer-again, Look up, Turn to your neighbor, table groups, a page built on the phone with no email, a photo only the leader sees), the touch rules (44 and 48 point targets, 16 px fields, 8 px gaps, safe areas, dvh, visualViewport, touch-action, no sticky hover), a Durable Object per room at $0 with the limits to recheck, and how to test on a real phone, with the bugs a Meet-era frame, an incomplete change signature, a covered main action, a ten-minute page cache, and a room that only went live when the controls opened. Pairs with live-learning-sessions, mobile-first-density-design, and universal-feature-states."
---

# In-room presenting

The owner of a live-session platform asked that it also work "as a standalone
platform for doing presentations in real life": the audience on their own
devices, with the moves that only people in one room can make. One web build
serves it, as it serves Meet and Zoom (`docs/platforms/in-room.md` is the page;
this skill is the method). Every rule below was paid for in a real room or on a
real phone.

## Decide first

1. **Should the phone be doing this?** A person looking at a phone is not
   looking at the people in the room. Prefer a move that sends people to each
   other (talk, turn, look up) over one that holds them to the screen
   (`learning-orientation-design`, question 3: what will people stop doing).
2. **Is the room the right size?** Decide a number you will measure (about 150
   was the first target), not the largest the vendor allows.
3. **What does the leader carry?** The leader often mirrors a laptop or an iPad
   to the projector and wants the controls on a phone. Two pages, never one.

## The attendee screen shows only the current moment

One thing at a time, full screen: the wait, a question or activity, Look up, the
neighbor clock, a table's mark, a workbook, a drawing, the end. Nothing else.
The owner's words: "There is no reason to add additional things that are outside
of the presentation you are attending right now." A slim brand mark at the top
may stay, and a quiet reconnecting word only while the room cannot be reached.

Never on this page: a title bar, tabs, a way to see the stage, a link away, a
name form on the live screen, a way to start your own session or open storage,
or words from another product ("in the call"). The name is one skippable first
moment, kept for the leader alone. Reactions and stances appear only when the
leader turns them on (off by default in a room), then as one control, never two
stacked rows. "Your page from today" appears only in the end moment. A shared
drawing is its own moment: the surface fills the screen, never a corner button.

Check it with a test that renders the real page as an attendee in each state
(waiting, name, running, question, reactions, drawing, end) and fails on a
persistent header, a name field outside the first moment, a start or storage
control, or a stray product word, with a negative control, and that every added
rule is scoped to the room's class so Meet and Zoom are untouched.

## Joining and roles

- Four characters, alphabet B C D F G H J K M N P R S T V W X Z and 2 to 9;
  case, spaces, and hyphens ignored; shown in two pairs. A QR code is the main
  way in; the code is the fallback. Refuse misses per address (about twenty a
  minute).
- **One socket per phone.** Identify people by a secret kept on the phone, so a
  reconnect after a lock is the same person and answers survive.
- **The projector is a role, never a person.** Count only attendees and
  leaders; a projector that raised "1 open" was a bug waiting to be believed.
- **The host key lives in the URL fragment**; the server keeps its hash. A
  second leader device is paired by a one-time token (random, about 90 seconds,
  single use, stored hashed) minted by the leader, never by an attendee. The
  paired phone should offer the controls directly, not a "take over" detour.
- Names: anonymous to the room, visible to the leader. A nickname game mode is
  opt-in per session and never the default.

## Moves only a room allows

Answer, talk, answer again (both rounds shown side by side); Look up (every
phone calms to one quiet screen); Turn to your neighbor (a timed pair task with
a calm clock and a way to leave); table groups (a mark and notes per table);
Your page from today (built on the phone, saved by the share sheet or a
download, no email asked); Photo to the board (to the leader only, who chooses
what reaches the projector).

## Touch rules

Full list with reasons: `mobile-first-density-design/touch-first.md`. In short:
targets 44 points (48 during the session), 8 px apart; fields 16 px so iOS does
not zoom; all four safe-area insets via `max()`; `100dvh`; send in the flow
under its field, `visualViewport` only to fold secondary controls; hover only in
`(hover: hover)`, an `:active` look on every control; `touch-action:
manipulation`; every drag has a tap alternative and takes scroll only while
drawing; several choices shown by a square mark, one by a round mark.

## Backend at $0

One Cloudflare Durable Object per room on the Workers Free plan, with socket
hibernation; state erased when the room ends; a daily limit that stops rooms
and costs nothing (`zero-cost-hosted-backend`). Recheck the vendor's current
limits (requests a day, how incoming socket messages are counted, sockets per
object, CPU and duration for a broadcast) before promising a size, and
load-test on a test Worker. Keep a connection-capped database out of the room's
path. Slim broadcasts: send counts, not every name, to people who do not need
them.

## Test on real devices

The agent is never the tester of touch (`docs/AUTONOMOUS-LOOPS.md`).

1. A desktop window first, with touch emulation, at 320, 375, 390, 430, 768, and
   1024 px, each in an iframe (headless browsers have a width floor), running the
   target measurer; fix what it finds.
2. A real phone, as the audience, by scanning the projector's QR code or typing
   the code. Drive it with a UI test server installed over the developer
   tooling; the first run on each device needs the owner to enter the device
   passcode once for "Enable UI Automation", and the run times out with "Timed
   out while enabling automation mode" until they do. Push a notification to ask
   for it; do not retry blindly.
3. Safari's address bar and Go key are not reachable by the usual key-press
   command; tap their screen points, and note them for that device. A payload
   URL does not navigate an already open tab. A phone's floating toolbar (newer
   iOS) sits over the foot of the page; look for it.
4. Capture a window, never a display, and never the owner's open tabs: a
   display recording showed another person's data once. Work in windows you
   opened yourself.
5. Run a real room end to end: a projector window, a controls window, a phone.
   Ask a question from the controls, answer on the phone, reveal, Look up,
   neighbor, end. Write each item as verified or not.

What only a real device shows: the keyboard moving the page, a field under 16
px zooming, safe areas in landscape, a drag taking the page's scroll, the
floating toolbar, where a saved file lands, the Wake Lock refused, a locked
phone dropping its socket.

## Mistakes the first build made

- **A frame from the video-call build leaked into the in-person page**: "See the
  stage here", a "Start one myself" button, and "when someone in the call starts
  it" on the waiting screen. Reusing a page means auditing every string and
  control for the old context; the one-moment test above catches it.
- **Controls that did not redraw when a state changed.** The leader's Look up
  label stayed until a reload, so the leader could not clear it. The panel
  redrew only when a change signature changed, and the signature omitted the
  new fields. When you add a field to the state, add it to the signature, and
  test the redraw with a state flip and no reload.
- **A bottom bar covered the main action.** A fixed reactions bar half hid the
  Send button on a phone, and small reaction buttons sat tight above the
  browser's floating toolbar. Keep the main action in the flow and fold
  secondary bars while a field has focus.
- **The ten-minute page cache hid a fix.** Static hosting caches HTML for about
  ten minutes, so a phone showed the previous build after the push. Check the
  version the page reports, not the page, before judging a fix; wait or add a
  cache-bust to the test address.
- **A room only went live when the leader's controls opened.** A phone that
  joined first saw a call-worded wait and nothing else. Say plainly that the
  room waits for the presenter, and make the controls available from the start,
  not only once a question is live.
- Targets measured at 34 to 36 points (reactions, stances, Save, choices) were
  under the floor on a real phone though readable on a desktop.
- **A changed asset without a new `?v=` stamp hid a fix in cached browsers.**
  Pages and browsers keep a script or stylesheet by its address, so an edit
  that keeps the same stamp never reaches a phone that has seen it. Keep a
  stamp guard: a record of each asset's content hash and stamp, a check that
  fails when bytes changed and the stamp did not (run by the commit hook), and
  a command that restamps and rewrites every page. When the hook runs a test
  that builds a temporary tree, the hook's environment leaks `GIT_DIR` and
  `GIT_INDEX_FILE` into it and git reads the wrong repository; clear those
  variables for any git call the test makes.
- **A message dropped by the client layer never reached the panel.** The
  pulse's message was ignored by the room client's own switch, and a check of
  the source passed. Test every new message end to end on a device (send from
  a phone, see it on the leader and the projector), not only in the source.
- **A phone UI test runner ended on its first call.** The first command before
  the app is attached ended the runner. Attach first (`hsd app <bundle-id>`),
  then drive.
- **Drawing needs a slow press-and-drag.** A tap or a swipe draws nothing; use
  `hsd drag X1 Y1 X2 Y2 [hold-seconds]` (hold, then move slowly). Make the
  Draw button's state unmistakable, or the first drag is spent finding out
  whether it is armed.
- **Pages' ten-minute HTML cache made a fresh deploy look broken on a phone.**
  Static pages are cached by HTML address even when assets are stamped. Read
  the version the page reports, hard reload the projector window, or wait,
  before judging a fix; do not "fix" a working build.
- Reactions are a count-only pulse the leader turns on, never a score and
  never a ranking of people; see `docs/platforms/in-room.md`.
- A projector page is read from the back row: light high-contrast theme, 28 px
  body at 1920 wide, shape plus color plus label, caps on long lists.
- A photo to the board goes only to the leader, downscaled on the phone,
  capped, saved to the leader's own Drive or a zip; a phone's broadcast is
  slim (no other person's name).
- A size claim needs a load test on a separate test Worker that refuses
  production (150 of 150 joined, p95 ask latency about 0.3 seconds).

## Name the launch "Live presentation"

Never "Run in the room". The launch button is "Live presentation" (an audience
glyph, icon-only, rightmost at the top right, with an accessible name and a
tooltip), after the icon-only Google Meet and Zoom launches. Details:
`docs/platforms/in-room.md`, "Naming the launch".

## See also

`live-learning-sessions`, `google-meet-addon`, `zoom-apps`,
`mobile-first-density-design`, `universal-feature-states`,
`zero-cost-hosted-backend`, `learning-orientation-design`,
`device-observation-harness`.
