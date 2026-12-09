# What can connect the main call and the rooms

Research for the breakout messages scope (BREAKOUT-MESSAGES.md), December 5,
2026. Nothing here is built. Official Google pages were read on December 5,
2026; dates in the text are the dates Google gives. Anything not from an
official source, or not measured in one of our calls, is marked
**unverified**. "Measured" means a finding recorded from a real call in
ADDON-DESIGN.md, DECISIONS.md, or the project memory notes.

## The answer in one paragraph

Google gives us no channel between two Meet calls. The Meet REST API can
make a call, set its access and moderation, end it for everyone
(`spaces.endActiveConference`), and read who joined and left it, but it has
no breakout fields and no method that moves, removes, mutes, or messages a
single person. Native breakout rooms are exposed to no API at all, and they
need a paid edition to host. The Meet Media API, the only route to live
audio, video, and talk signals, was deprecated on October 28, 2026 and turns
off on January 15, 2027; it never allowed consumer use anyway. The Workspace
Events API can push joins, leaves, and artifact events, but only through
Pub/Sub on a project with billing turned on, and it tells us nothing our
twenty-second participant reads do not already tell us. Transcripts,
recordings, smart notes, polls, Q&A, and continuous chat belong to paid
editions and are absent from consumer accounts and Education Fundamentals.
So everything that should travel between the main call and the rooms
(questions, messages, content, answers, voice notes, boards, timers, and
the call back) travels through what we already own: Supabase for cohort
sessions and the Cloudflare rooms relay for open rooms. Google's part is
narrow but real: making each room's call, reading who is in it, and ending
it at the call back. No documented mechanism makes a learner leave the main
call when they go to their room; one cheap measurement could tell us
whether an undocumented browser route works.

## What could transfer, both directions

"Possible today at $0" means for our people: consumer Google accounts and
Workspace for Education, no paid seats, no billing account. "Ours" means
the mechanism is Supabase or the rooms relay, not Google.

| What transfers | Direction | Mechanism | Possible today at $0 | Source |
|---|---|---|---|---|
| A room's question and prompt | Down | Ours: launch row or relay `groups` message, drawn on the room card and board (M1) | Yes | BREAKOUT-MESSAGES.md M1 |
| Leader's message to every room or one ("broadcast") | Down | Ours: `kind: 'note'` rows, relay message. Meet's native "broadcast to breakout rooms" has no API | Yes (ours); no (Meet's own) | [Meet REST API overview](https://developers.google.com/workspace/meet/api/guides/overview) lists no messaging resource |
| Leader's voice note to rooms | Down | Ours: record in a top-level popup on humanshaped.org (the add-on frame cannot capture, measured), upload, play in each room's panel or stage on a tap (stage autoplay is off, measured) | Yes with limits: a tap to play, desktop browsers only | memory: meet-addon-cannot-capture, stage-flows-not-fixed |
| Session content into a room (question, slide, website, model, workbook, board) | Down | Ours: room stage kinds through the room's own panel (M5) | Yes | BREAKOUT-MESSAGES.md M5 |
| Clock, warnings, add time | Down | Ours: rooms signal and `ends_at` | Yes (built) | ADDON-DESIGN.md, The rooms |
| Call everyone back | Down | Ours: call-back signal; plus Google's `spaces.endActiveConference` to end each room's call | Yes; ending a call is documented and our token already holds the scope | [spaces reference](https://developers.google.com/workspace/meet/api/reference/rest/v2/spaces) |
| Move one person to another room | Down | Ours: reassign, then the panel shows the new link. No Google method moves or removes a participant | Yes with limits: the person clicks | [spaces reference](https://developers.google.com/workspace/meet/api/reference/rest/v2/spaces) |
| Lock a room's chat, reactions, or presenting | Down | Google: `spaces.patch` with `moderation` ON and `moderationRestrictions` (`chatRestriction`, `reactionRestriction`, `presentRestriction`, `defaultJoinAsViewerType`), GA April 29, 2025 | Unverified for consumer-made calls; little learning value | [release notes](https://developers.google.com/workspace/meet/release-notes) |
| Who is in each room's call | Up | Google: `conferenceRecords.list` + `participants.list` with the leader's `meetings.space.created` token (built, measured December 4) | Yes, for calls the app made | DECISIONS.md, The rooms live on the main call's stage |
| When each person arrived, left, or dropped | Up | Google: `participants.participantSessions` (start and end of each join); or Workspace Events `participant.v2.joined`/`left` | Yes by polling; Events need Pub/Sub on a billed project | [Events for Meet](https://developers.google.com/workspace/events/guides/events-meet), [create subscription](https://developers.google.com/workspace/events/guides/create-subscription) ("A Google Cloud project with billing enabled") |
| Help request ("Ask your leader to come") | Up | Ours (built) | Yes | BREAKOUT-MESSAGES.md |
| Messages up, unlimited, with replies | Up and down | Ours (M4) | Yes | BREAKOUT-MESSAGES.md M4 |
| The room's answer to the question as asked | Up | Ours: `QuestionView` in the room (M2) | Yes | BREAKOUT-MESSAGES.md M2 |
| A room's voice or video note ("what we decided") | Up | Ours: recorded in a popup by someone in the room, by the room's choice, played at the debrief | Yes with limits: desktop, a tap to play | memory: meet-addon-cannot-capture |
| A room's board, workbook, or a member's app | Up | Ours (built: board, workbook, marked app) | Yes | ADDON-DESIGN.md, The rooms, rules 5 and 6 |
| A room's live screen onto the main stage | Up | Ours: `/share/` window and WebRTC over Supabase broadcast (built for the main call, measured November 18) pointed at the main call's stage | Yes with limits: desktop, one stream at a time, untested across calls | memory: stage-flows-not-fixed |
| Reactions and hand raises | Up | No API reads or sends them; only the moderation switch above | No | [Meet REST API overview](https://developers.google.com/workspace/meet/api/guides/overview) |
| Meet chat messages | Either | No API. Continuous meeting chat (backed by Google Chat spaces) is for Business and Enterprise plans; whether the Chat API can reach those spaces is undocumented | No | [Workspace Updates, Nov 2025](https://workspaceupdates.googleblog.com/2025/11/continue-conversations-google-chat-google-meet.html), [Meet chat help](https://support.google.com/meet/answer/9308979) |
| Native polls and Q&A | Either | No API; ours already cover every question kind | No (Meet's); yes (ours) | [Meet REST API overview](https://developers.google.com/workspace/meet/api/guides/overview) |
| A room's transcript or recording to the leader | Up | Google: `transcripts`, `recordings`, `smartNotes` (smart notes GA April 2, 2026), all on editions that record; Drive's free timedtext transcript of our own recordings (undocumented, measured) | No from Meet on our editions; the Drive route exists but is the wrong thing to build (see below) | [release notes](https://developers.google.com/workspace/meet/release-notes), memory: drive-transcript-api |
| Live audio, video, active speaker, talk time | Up | Meet Media API: Developer Preview, every participant enrolled, restricted scopes, no minors; deprecated October 28, 2026, endpoints off January 15, 2027 | No | [release notes](https://developers.google.com/workspace/meet/release-notes), [Media API get started](https://developers.google.com/workspace/meet/media-api/guides/get-started) |
| Frame-to-frame messages | Inside one person's Meet only | Add-ons SDK `FrameToFrameMessage` (`notifyMainStage`, `notifySidePanel`) between one person's panel and stage | Yes, but never between calls or people | [Add-ons SDK reference](https://developers.google.com/workspace/meet/add-ons/reference/websdk/addon_sdk) |
| Shared state across everyone in a call | Within one call | Add-ons SDK activity starting state (`startActivity`, `setActivityStartingState`); Co-Doing and Co-Watching closed to new signups | Starting state only; never across calls | [MeetAddonClient](https://developers.google.com/workspace/meet/add-ons/reference/websdk/addon_sdk.meetaddonclient), K1-breakouts.md |
| Room members without knocking, co-hosts | Setup | Google: `spaces.members` (GA September 11, 2026), add, remove, update roles; `accessType` OPEN, TRUSTED, RESTRICTED | Yes; removing a member is not documented to drop someone from a live call | [release notes](https://developers.google.com/workspace/meet/release-notes) |

What about Calendar and Apps Script? Calendar's `conferenceData` makes or
attaches a Meet link and has no breakout or in-call fields. Apps Script has
no Meet service beyond calling the same REST API with `UrlFetchApp`, which
`tools/meet-events/Code.gs` already does. Neither adds a channel.

**Two that are possible but should not be built.** A room's transcript or a
summary of its talk sent to the leader fails the learning test: a room is
where people try the half-formed thing, and the decision already on record
says rooms are watched by what they make, never by talk time or reading
(DECISIONS.md, room recordings, December 4, 2026). Talk time from Meet is
gone anyway with the Media API. The room's own voice note, made by the room
when it chooses, is the version that keeps the room's words its own.

## Native breakout rooms and the two-calls problem

### Native breakout rooms

- **Documented:** no API creates, fills, or ends Meet's own breakout rooms,
  moves a participant between them, or brings everyone back. The
  `SpaceConfig` fields are `accessType`, `entryPointAccess`, `moderation`,
  `moderationRestrictions`, `attendanceReportGenerationType`, and
  `artifactConfig`; none concerns breakouts, and the release notes from
  January 2025 to November 30, 2026 mention none.
  ([spaces](https://developers.google.com/workspace/meet/api/reference/rest/v2/spaces),
  [release notes](https://developers.google.com/workspace/meet/release-notes))
- **Documented:** hosting breakouts needs a paid edition (Education Plus,
  Teaching and Learning Upgrade, Business Standard and up, and others);
  Education Fundamentals and personal accounts are not on the list, and
  breakout rooms "must be started by meeting hosts during a meeting on a
  computer." ([Use breakout rooms](https://support.google.com/meet/answer/13054147))
- **Documented:** the broadcast message to every breakout room is a host
  control in Meet's interface; no API sends it.
- **Unverified:** whether our add-on can run inside a native breakout room,
  and whether `getMeetingInfo()` there returns the breakout's own meeting ID
  or the main call's. Google's add-on docs do not say. Testing it needs a
  paid edition we do not have, and it would not help our people, who cannot
  host native breakouts. Not worth measuring.

### Can anything make a learner leave the main call?

- **Documented, no:** no Meet API removes, mutes, or moves one participant.
  `endActivity()` ends the add-on's activity and `closeAddon()` closes the
  add-on; neither touches the call
  ([MeetAddonClient](https://developers.google.com/workspace/meet/add-ons/reference/websdk/addon_sdk.meetaddonclient)).
  Meet has no documented URL parameter that leaves one call or replaces it
  with another.
- **Measured, no:** the add-on's frame is sandboxed with scripts,
  same-origin, forms, popups, and popups-to-escape-sandbox, and no
  top-navigation (memory: meet-addon-cannot-capture, October 28, 2026), so
  the panel cannot send the Meet tab to the room's address.
- **Documented, room side only:** `spaces.endActiveConference` ends a
  room's whole call for everyone in it. At the call back, ending every room
  call after a short countdown guarantees no one is left in a room; it does
  not put anyone back in the main call. Our leader's token
  (`meetings.space.created`) already covers calls the app made.
- **Documented, but every learner must install it:** a Chrome extension can
  replace the call in the same tab (`chrome.tabs.update`). Desktop Chrome
  only. Ben said on November 4 he is open to an extension later
  (memory: breakouts-through-addon).
- **Unverified, cheap to measure:** a window the add-on opens escapes the
  sandbox. Whether that window can navigate the Meet tab through
  `window.opener.top.location` is unknown; browsers limit cross-origin
  navigation of another top-level window, and Meet may send a
  Cross-Origin-Opener-Policy that cuts the opener link. Expect it to fail,
  but one real call settles it in a minute.
- **Unverified:** what Meet does when a person joins a second call while
  still in the first (whether it warns, mutes, or leaves the first).
- **Unverified:** a launcher page of ours that opens the main call in a
  window it owns could later navigate that window to the room and back. It
  only helps people who joined through that page, not from Calendar or a
  pasted link, and Meet's leave prompt may interrupt it.

**Conclusion:** documented today, nothing makes a learner leave the main
call or rejoin it; they press a link, as now. The two things we can add
are ending each room's call at the call back (documented, room side) and
one real-call measurement of the opener route. The extension stays the
only known way to make it one press in one tab.

## Recommendations (ranked), adding to BREAKOUT-MESSAGES.md

1. **End each room's call at the call back.** After Call everyone back,
   each room's panel counts down thirty seconds with one button, Back to
   the main call; then the leader's panel calls
   `spaces.endActiveConference` for every room it made (saved-link rooms
   are skipped). Needs: a rule in The rooms, a call in the leader's panel
   beside `meet-presence.js`, and a setting to keep a room open for a group
   that asks for more time. **Real-call test:** two rooms, three people;
   call back; within forty seconds each room's call reads ended, each
   person can rejoin the main call from the button, and a room given extra
   time is not ended.
2. **Measure the replace-the-call routes once.** In one call with the test
   profiles, from the add-on's popup try `window.opener.top.location`;
   join a room while still in the main call and record what Meet does;
   write both results into memory and this file. Needs: a scratch page, no
   product code. **Real-call test:** the measurement is the test; if the
   opener route works, the main call tab moves to the room and back without
   a second tab.
3. **Voice notes both ways.** The leader records up to thirty seconds for
   every room or one (the spoken broadcast Meet hosts have); a room records
   up to sixty seconds of its own answer, by its own choice, which arrives
   as an M3 row and plays at the debrief. Recorded in a humanshaped.org
   popup (the add-on frame cannot capture), stored with the room's work,
   played on a tap. Needs: M3 and M4 first, a storage path and policies,
   and words in `PanelWords`. **Real-call test:** the leader's note plays in
   two rooms on a tap; a room's note appears in its thread with the room's
   name and plays on the main stage at the debrief; a learner who declines
   is never recorded.
4. **Arrivals and drops from Meet's own list.** Add
   `participantSessions` to the twenty-second reads so the leader's row says
   who arrived late, who dropped out, and who is in the wrong room, and the
   Rooms report keeps each person's time in their room. Context for the
   leader only; no talk time. Needs: a rule beside breakouts rule 16 and the
   URL builders in `rooms-view-lib.js`. **Real-call test:** a member who
   joins two minutes late, and one who leaves and rejoins, read correctly
   on the leader's row within forty seconds.
5. **A room shows its screen to the main stage at the debrief, from its
   own call.** For a room whose builder cannot come back in time, or a
   leader showing every room's app in turn, reuse `/share/` over Supabase
   broadcast so a stream started in a room's call draws on the main call's
   stage. Needs: the room's mark to offer Show our screen live, and a
   real check across two calls. **Real-call test:** a member in a room
   shares one window; the main call's stage shows it within five seconds and
   stops when they stop.

**Not recommended:** the Workspace Events API (billing account, Pub/Sub,
subscriptions that expire in four hours to seven days, and nothing beyond
our reads), the Meet Media API (turning off January 15, 2027), transcripts
and smart notes (paid editions, and against the rooms' own voice), native
breakouts (paid, and no API), and Meet chat (no API).

## Sources (read December 5, 2026)

- Meet REST API, spaces: https://developers.google.com/workspace/meet/api/reference/rest/v2/spaces
- Meet REST API overview: https://developers.google.com/workspace/meet/api/guides/overview
- Meet release notes (REST API, Media API, add-ons): https://developers.google.com/workspace/meet/release-notes
- Meet Media API, get started: https://developers.google.com/workspace/meet/media-api/guides/get-started
- Meet Add-ons SDK reference: https://developers.google.com/workspace/meet/add-ons/reference/websdk/addon_sdk
- MeetAddonClient: https://developers.google.com/workspace/meet/add-ons/reference/websdk/addon_sdk.meetaddonclient
- Meet Add-ons SDK release notes: https://developers.google.com/meet/add-ons/releases
- Workspace Events API overview: https://developers.google.com/workspace/events
- Events for Meet: https://developers.google.com/workspace/events/guides/events-meet
- Create a subscription: https://developers.google.com/workspace/events/guides/create-subscription
- Use breakout rooms in Google Meet: https://support.google.com/meet/answer/13054147
- Chat with Google Meet: https://support.google.com/meet/answer/9308979
- Continuous meeting chat, Workspace Updates, November 2025: https://workspaceupdates.googleblog.com/2025/11/continue-conversations-google-chat-google-meet.html
- Cloudflare Durable Objects pricing (free plan, SQLite, 100,000 requests a day, WebSocket messages billed 20:1): https://developers.cloudflare.com/durable-objects/platform/pricing/
- Supabase Realtime limits (free plan: 200 connections, 100 messages a second, 256 KB payloads): https://supabase.com/docs/guides/realtime/limits
- Ours: research/notes/meet-breakout-rooms-notes.md, K1-breakouts.md, K7-breakout-control-center.md, ADDON-DESIGN.md (The rooms, Open rooms), DECISIONS.md, assets/meet-presence.js, assets/rooms-view-lib.js, and the memory notes named in the text.

## Appendix: what our own channels make possible that Google's do not

- **Supabase (cohort sessions).** Rows with policies, Realtime broadcast,
  and storage give per-room threads, answers, content, and voice notes that
  last past the call and land in the Rooms report, readable only by the
  cohort's leaders and that room. Free plan: 200 concurrent connections,
  so roughly 60 to 90 learners with a panel and a stage each in one
  session. Monthly message allowance is on Supabase's pricing page and was
  not re-checked today (**unverified**).
- **The rooms relay (open rooms, Drive sessions).** A Durable Object per
  Meet call with WebSockets can link the main call's object to its rooms'
  objects, so a call back, a message, or a piece of content fans out at
  once with no database and nothing kept, as open rooms promise. On the
  free plan, 100 incoming WebSocket messages count as five requests against
  100,000 a day.
- **What neither can do:** carry audio or video into a Meet call, move a
  person, or reach someone who has not opened the add-on, `/room/`, or the
  learner's page. Those remain Meet's, and Meet exposes none of them.

## Sources confirmed, December 9, 2026 (C6)

- **Meet Media API: confirmed.** The release notes entry dated October 28, 2026 reads: "we have decided to wind down the Google Meet Media API and permanently turn down its endpoints on January 15, 2027." The Meet REST API and the Add-ons SDK are named as not affected. The Media API overview page now returns 404.
- **SpaceConfig: confirmed.** The six fields are listed on the spaces reference. `attendanceReportGenerationType` accepts `GENERATE_REPORT` ("Attendance report will be generated and sent to drive/email"). The reference does not mark any of these fields as needing a paid edition. The earlier "paid editions only" reading applied to recordings and transcripts, not to these fields.
- **participantSessions.list: accepts `meetings.space.created` alone** ("Requires one of the following OAuth scopes"). The page does not state the limit to spaces the app created; that limit comes from the scope's own description.
- **spaces.create on a personal Google account: confirmed live.** benwilkoff@gmail.com's panel made the breakout room's call hra-snmb-mot (December 9), and Meet opened it with "This call is open to anyone" (`accessType: OPEN`).

## Measured, December 9, 2026 (C2, part 1): joining a second call while in one

- **Setup:** one Google account (benwilkoff@gmail.com) in one Chrome profile. I joined call cyt-tfrf-ngq in one tab, then opened and joined gvz-yhcy-yeu in a second tab.
- **Result:** Meet gave no warning on the second call's join screen and no "switch here" offer. Both calls stayed joined at once, each showing "Your meeting's ready".
- **What it means for C1:** joining the main call does not take anyone out of their room's call, and nothing in Meet moves them. The app can only end the room's call (`spaces.endActiveConference`) at the call back.
- **The best path back,** which shapes C1's design:
  - the learner keeps the main call's tab, so after the room's call ends they are already in the main call;
  - or the room card's "Back to the main call" opens it during the countdown.
- **Still to measure (C2, part 2):** whether a window the add-on opens can send its opener tab to the main call.

## Measured, December 9, 2026 (C2, part 2): a window the add-on opens cannot move Meet's tab

- **Setup:** two profiles. The leader (38101408) launched one room from main call mfe-otcw-tnp. The learner (465d58b6, benhstest1) joined the room's call fdh-hhux-rga in Meet, opened Human Shaped, and pressed "Back to the main room".
- **What it did:** it opened `/back/?to=mfe-otcw-tnp` with the opener kept, and that page tried `window.opener.top.location.href = <main call>`.
- **Result:** `localStorage['hs-back-last']` read `blocked: SecurityError`. The room's tab stayed on fdh-hhux-rga, and the fallback opened the main call in a new tab.
- **Conclusion:** nothing the add-on can do moves a learner's tab from the room call to the main call. The options are the learner's own press (a new tab) and the app ending the room's call at zero. Together with part 1 (two calls at once are allowed), C1's design follows: the countdown's primary is "Back to the main call", and the room's call ends at zero.
