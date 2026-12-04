# K5. Recording breakout rooms

A design note for Ben's question of December 3, 2026: "I'm not sure how a
leader would record all of the rooms because the leader has only shared the
main room with the recorder. Ideally, I'd like to be able to enable
recording of the breakouts as a leader, but I don't know how that would
work given our current recording setup." No code; sources at the end.

## What happens today

The leader presses Open the recorder in the panel, and because Meet's
add-on frame is denied screen and microphone capture, `/record/` opens in
its own window. The leader reads the notice aloud, posts it in the chat,
ticks that they did, and picks the Meet tab with its sound; the page mixes
in the leader's microphone, saves ten-second pieces on that computer, and
on stop puts the file in the leader's Drive, shared with
meet@humanshaped.org and linked from the session page, where the reading
(talk time from Meet's speaking border, the Drive transcript) runs. While
it runs, every panel shows the recording line.

The recorder can only hear and see what the leader's own browser tab
plays, and each breakout room is a separate Meet call from the `meet@`
pool that the leader is not in. There is no call to point it at, so
the notice says rooms are not recorded and the leader stops before the
split. Meet's own breakouts cannot be recorded either, and no Meet API
exposes them (K1, row 18).

## What recording does to a small group

Rooms are where people say the half-formed thing, ask the question they
would not ask in front of thirty people, and get it wrong in company. A
camera in that room changes it: people speak more carefully, the most
confident person speaks for the record, and the tentative idea stays
unsaid. Ben's October rule ("It should feel safe and joyful throughout the
session") and the rule that anything that records is visible and in human
hands both point the same way: if rooms are recorded, the room should know,
be able to say not this time, and see what was kept. A route that asks the
room to make something on purpose, rather than keeping everything, often
teaches more, because summing up what you found is itself the learning.

## The routes

### (a) The leader turns it on; one person in each room starts it

1. In the breakout setup, the leader ticks **Record the rooms** before
   Launch. The launch row keeps that choice.
2. Each room's panel shows a card to everyone in that room: "Your leader
   has asked for this room to be recorded." Members on a computer see
   **Record this room**; everyone sees **Not this time**.
3. The first person who presses Record this room gets `/record/` in its
   own window in room mode (`?c=…&s=…&g=<room>`), with a room notice to
   read aloud and post in that call's chat, the same tick, and the same
   tab picker. The first press needs no extra step: the click that opens
   the window is not the click that starts capture, and `getDisplayMedia`
   needs a fresh press inside the recorder window, as today.
4. Once it starts, every panel in that room shows "This room is being
   recorded by Ana, for your leaders and this room." The leader's room
   list shows each room as Recording, Not recorded, or Declined.
5. On stop (or at Call everyone back, when the panel tells the recorder to
   stop), the file goes to the recorder's own Drive through the site's
   `drive.file` permission, shared with the room's leaders and meet@, and
   appears in a Rooms section on the session page for leaders and that
   room's members.

**Consent.** The room hears the notice from one of its own, sees the line
the whole time, and any member can press Not this time before it starts.
Whether a later objection stops it is Ben's choice (question 1).

**Cost.** $0: the recorder, Drive, and Supabase signals already exist.

**What fails.** Nobody presses it, and the room is simply Not recorded,
with no nagging. The recorder leaves or their laptop sleeps: everything
up to the last ten seconds is on their computer, and another member can
start a second piece. The recorder closes the window before uploading:
the pieces wait on their computer, so the recorder page must offer the
upload on their next visit. Learners on Meet's phone apps cannot run it,
since the recorder captures a browser tab and Chrome on Android has no
`getDisplayMedia`; Safari on iPhone gained it only in iOS 27, and even
then it cannot capture the Meet app. A room of only phone users cannot be
recorded this way. A school account that forbids sharing outside its
domain (a Minerva account, for instance) may refuse the share to meet@,
leaving the file in the learner's Drive alone.

**To build.** A room-scoped `recording` signal (the row carries the
group), a room mode and room notice in `record-lib.js`/`record.js`, the
card and the leader's per-room status in `signals.js` and `breakouts.js`,
a `group_id` on the session's recordings, a Rooms section in `session.js`,
the conditional sentence in the main notice ("Breakout rooms are not
recorded" becomes "Rooms are recorded only if the room agrees"), and a
real-call test with two rooms (K1 Run A, plus one recorder per room).

### (b) Meet's own recording on calls the app creates

With the Meet REST API (scope `meetings.space.created`, in verification),
the site would create a fresh space per room with
`config.artifactConfig.recordingConfig.autoRecordingGeneration: ON`.
Google's reference says such a space "is automatically recorded when
someone with the privilege to record joins the meeting." Meet then shows
its own recording banner to everyone, including phone users, and puts the
file in the organizer's Drive (meet@, if meet@ creates the spaces),
emailed to the organizer, with Drive shortcuts for attendees.

**The catch is the license.** Recording in Meet needs Business Standard
or higher, an Education upgrade, Workspace Individual, or Google One at
2 TB or more; Business Starter is not on Google's list, and DECISIONS
already notes that this edition cannot record. A free Gmail leader cannot
record at all. So this route needs at least one paid seat (around $10 to
$20 a month, depending on the plan), which breaks the $0 rule. It also
needs a person with that privilege to join each room, which a leader in
the main call is not. Nobody presses anything, which is its strength and
its problem: the room cannot decline except by asking the leader.

### (c) Audio only, or a written room summary

**Audio only.** The same flow as (a), keeping only the sound. Chrome
still asks for a video surface to get tab audio, so the page would drop
the video track after the picker. Files are small and faces are never
kept, which some rooms will find easier. It loses the talk-time reading,
which reads Meet's speaking border from the picture, and whether Drive's
free transcript runs on an audio-only file is unconfirmed (a black video
track would keep it a video if not).

**A written summary instead of a recording.** At the two-minute warning,
each room's panel asks the room to write what they found in a few lines,
kept with the room's work, shown to the leader live, and put on the stage
in the debrief (`on_stage()` already shows a room's work). Nothing is
recorded, it works on every phone, and it costs nothing. It keeps only
what the room chose to say, which is the point and the limit.

### (d) A recorded report back from each room

Better than either half of (c) for most sessions: near the end of the
room, one member records a short message (a minute or two) to the whole
cohort, using the exchange recorder that already works in a phone browser
and on a computer, opened from the room's panel in its own window. The
room decides together what to say, the video arrives on the session page
beside the main recording, and the leader can play one in the debrief.
It records only people who chose to speak, needs no tab capture, and
gives the leader the thing a room recording is usually wanted for: what
the room made of the question. Cost $0; to build, a "Record our report"
card in the room panel and a room's report slot on the session page.

## Recommendation

Build (a) as the leader's switch Ben asked for, with Not this time for
every member, and make (d) the default thing a room is asked to make, so
that most sessions keep a room's thinking without keeping its whole
conversation. Leave (b) out while it needs a paid seat, and revisit it
only if the edition changes for another reason. Keep the November rule
that rooms have no talk time unless Ben chooses otherwise below.

## Questions for Ben

1. **Who decides whether a room is recorded?**
   - A. The leader turns it on at launch, and any member of the room can
     choose Not this time before it starts (recommended).
   - B. The leader turns it on, and the room cannot decline.
   - C. Each room decides on its own, and the leader offers nothing.
   - D. Rooms are never recorded; rooms write or record a report back.

2. **Who can watch a room's recording?**
   - A. The cohort's leaders and that room's members (recommended).
   - B. The whole cohort, like the main recording.
   - C. Only the leaders.

3. **What does a room's recording feed?**
   - A. Watching only: no talk time and no reading, as decided in
     November (recommended).
   - B. The same reading as the main session: transcript, talk time, and
     moments.
   - C. The transcript only, with no talk time.

## Not confirmed

- Whether `autoRecordingGeneration` works for a personal Google One
  account, and whether Meet's auto-recording starts in a space whose
  privileged member never joins; Google's reference names no editions.
- Whether Drive's timedtext transcript runs on an audio-only file.
- Whether a learner's `drive.file` grant can write into a folder the
  leader's grant created; route (a) avoids needing it by uploading to the
  recorder's own Drive and sharing.
- Exact prices of the cheapest plan that records.

## Sources

- Google, [Record a video meeting](https://support.google.com/meet/answer/9308681)
  (editions, who can record, notifications, where files go, computer or
  Android only).
- Google, [Meet REST API: spaces](https://developers.google.com/workspace/meet/api/reference/rest/v2/spaces)
  (`artifactConfig`, `recordingConfig.autoRecordingGeneration`).
- MDN, [getDisplayMedia()](https://developer.mozilla.org/en-US/docs/Web/API/MediaDevices/getDisplayMedia)
  ("Transient user activation is required");
  [caniuse](https://caniuse.com/mdn-api_mediadevices_getdisplaymedia)
  (Chrome for Android unsupported, Safari on iOS from 27).
- Ours: `record/index.html`, `assets/record.js`, `assets/record-lib.js`
  (the notice), `assets/signals.js` (the recording line), DECISIONS.md
  ("Sessions are recorded by our own tool, at $0", "A session keeps what
  happened", "Screen recordings from a phone"), and K1 rows 18 and 23.
