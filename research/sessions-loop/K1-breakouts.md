# K1. What breakout systems do, and what we can build

Research for Track 3 of the sessions loop (README.md, K1), December 3, 2026.
Public pages only; sources are listed at the end.

## The short version

Every major breakout system does the same core job: it splits a call into
smaller calls, keeps a clock on them, lets the host talk to all of them at
once, lets a group ask for the host, and brings everyone back. Zoom, Teams,
and Webex can also move people automatically, let people choose their own
room, pre-assign rooms before the meeting, and (Teams) produce a per-room
attendance report. Google Meet's own breakouts do the core job well but are
a paid feature, cannot be recorded, and are exposed to developers nowhere:
not in the Meet REST API, not in the Calendar API's conference data, and not
in the Meet Add-ons SDK. Our measured SDK surface (1.2.0: `startActivity`,
`endActivity`, `setActivityStartingState`, `getActivityStartingState`,
`notifyMainStage`, `getMeetingInfo` on the panel; `notifySidePanel`,
`loadSidePanel`, `unloadSidePanel` on the stage) has no call that moves a
person, ends a call for someone, or reads who is in it.

So the one thing we can never do from inside Meet is move a person's video
from one call to another. Everything else breakout systems offer is a
matter of state, and state is what our panels and our databases already
carry. Each of our rooms is its own Meet call; the panel tells each person
where to go, when time is up, what the leader said, and who is where. That
means nearly every capability on the list is buildable, most of them as
small additions to `assets/breakouts.js`, `assets/signals.js`, and the
`launch_breakouts` family of database functions.

What we have today is already more than a minimal system for cohorts:
random or manual rooms, the cohort's named groups, same rooms as last time,
a clock with a two-minute warning and a thirty-second finish, call back,
add five minutes, a message to every room, Ask your leader to come, visit
links, who has arrived (by panel), each room's workbook progress, per-room
documents and workbooks, every room on the main stage, rooms kept for the
debrief, and a practice mode with pretend learners that no other platform
has. Most of it has been tested only once, with one guest in one room.

The largest gaps, in the order a leader would feel them:

1. **The whole loop is unproven with real people**: two rooms at once,
   several people in a room, and the trip back have never run in a call.
2. **People who arrive late, and people in the wrong room**, have no path:
   a latecomer is told to wait, and nobody can be moved once rooms launch.
3. **Open rooms' breakouts stop at the door.** The relay keeps one room per
   Meet call, so once people leave for their breakout calls, the main room's
   Bring everyone back, clock, and messages never reach them. It is a
   dealing tool, not a breakout system, yet.
4. **No choosing, no names, no mixing.** People cannot choose a room by
   topic, rooms cannot be named at launch, and nothing helps a leader mix
   partners week to week.
5. **Nothing afterward.** We keep time in each room, the room's work, and
   help requests, but no page shows a leader who was where and what each
   room made.

One route is worth measuring before building on it: the **Meet REST API**
can create meeting spaces on demand (`spaces.create`, sensitive scope
`meetings.space.created`), and the **Workspace Events API** can push
`participant.v2.joined` and `participant.v2.left` events for spaces the
user owns, through Pub/Sub (free tier) to a Worker. Together they would
replace the fixed pool of eight links and let a leader see who is actually
in each call, not only whose panel is open. Neither is documented for
personal Gmail accounts, and the new scope would trigger OAuth verification
and Marketplace re-review, so it comes after the panel-only work.

## The capability table

Columns:

- **What platforms do**: Zoom (Z), Teams (T), Meet's own (M), Webex (W),
  and the classroom and spatial platforms where they differ.
- **Ours today**: cohort sessions (C) and open rooms (O). *Have* means
  built; *tested once* or *untested* is said where it matters.
- **Buildable**: yes, partly, or no, within Meet's limits with our add-on,
  our Supabase signals, and the rooms relay.
- **How**: the build, in the files it touches.
- **Proof**: what a real call must show (the test plan below says how).

| # | Capability | What platforms do | Ours today | Buildable | How | Proof in a real call |
|---|---|---|---|---|---|---|
| 1 | Random assignment | Z, T, M, W all split evenly at random. Z can include co-hosts. | C: dealt in roster order unless the part says random (then a seeded shuffle, so the preview is what launches). O: shuffled at deal. | Yes | Add **Shuffle** beside the room count in `breakouts.js` setup, reusing `BreakoutsLib.shuffle` with a fresh seed; keep the seed so preview equals launch. | Leader presses Shuffle twice, sees two different previews, launches the second, and each learner's panel names the room the preview showed. |
| 2 | Manual assignment | Z, T, M, W: drag or pick each person; Z adds Exchange and Move to. | C: a room picker per person in setup (have). O: none. | Yes | O: the host's panel shows the dealt rooms with a picker per person, sent as a `groups` message with explicit members (room-logic `groups` takes `members`, not only links). | O: host moves one person before sending; that learner's panel says the new room. |
| 3 | Participants choose a room | Z, T: "let participants choose"; W webinars; Gather, Remo, Kumospace: walk to a table. M: not offered. | C: no. O: a latecomer sees "Choose a room" and every link, but the choice is not recorded. | Yes | Leader names rooms by topic and turns on **Let people choose** (with a most-per-room). Each learner's panel lists rooms with names and counts; Choose calls a `choose_breakout(group)` function that adds a `group_members` row if the room has space. O: a `choose` message in room-logic. | Two learners choose the same room, a third finds it full at the cap, and the leader's list shows all three where they chose. |
| 4 | Pre-assigned before the session | Z: on scheduling, CSV of room name and email, up to 100 rooms, 10 saved sets for recurring meetings. T: create and assign before the meeting. M: in Calendar's video call options (UI only). W: before start. | C: the cohort's standing groups (cohort page) and `cohorts.groups`, launched in one press; a Course Builder part sets group size and sorting. No per-session assignment. O: none. | Yes | A breakout part on the Plan page holds its rooms: names, members, or "the cohort's groups", or "mix partners" (row 6). The panel's preset reads them; launch keeps them. CSV in and out on the Plan page for leaders who keep rosters in sheets (universal format, no Microsoft files). | Leader prepares rooms on the Plan page, opens the call, presses Launch, and the rooms match the plan with no changes in the panel. |
| 5 | Same rooms as before | Z: recover pre-assigned rooms; saved sets. Forum: Restart Breakout, Section Groups. | C: Same rooms as last time (this session only, kept in the leader's browser) and the cohort's groups. | Yes | Read the last launch from the kept, ended `groups` rows (breakout rows are kept for the debrief), so any leader on any device can relaunch them, and offer **Rooms from Week N**. | A second leader, on another profile, relaunches the first leader's rooms. |
| 6 | Balanced by attribute | Z, T, M, W: none. Classroom tools (Engageli, Class) balance by roster or tables; teachers do it by hand. | No. | Yes | Pure functions in `breakouts-lib.js`: **New partners** (fewest repeat pairs, from kept breakout rows and cohort groups), **Mix by** what the site knows (shipped an app or not, guest or member, time zone), and **Keep apart** pairs. Shown to the leader as the preview, never hidden. | Unit tests over past rooms; in a call, the preview puts no pair together who shared a room last week, and the leader sees why. |
| 7 | Room names | Z, T: rename before or during. M: numbered. W: named sessions. | C: names from the cohort's groups, otherwise Room 1, 2, 3 (`launch_breakouts` takes names). O: Room 1, 2. | Yes | A name field per room in setup (and on the Plan page), passed as `names`. Names are topics when people choose (row 3). | Learner panel and leader list show the typed names; the debrief lists them. |
| 8 | Timer and countdown | Z: auto-close after N minutes, countdown before return. T: time limit. M: timer at the top of each screen, editable. W: auto-end, countdown. | C: have: minutes, a clock in every panel and on the stage, a two-minute warning, a thirty-second finish, Add 5 minutes. O: no clock reaches the rooms. | Yes (C has it; O needs row 22) | C: add **−1 min** and a per-room extension if leaders ask. O: the clock lives in the parent room and rooms read it (row 22). | Learner in a room watches the clock reach two minutes (warning), then zero (come back), with the leader's Add 5 minutes arriving mid-way. |
| 9 | Auto-close and recall | Z: Close All Rooms, 60-second countdown, optional auto-move. T: closing returns people automatically. M: 30 seconds, then moved. W: return prompt. | C: have: clock zero or Call everyone back gives thirty seconds, then each panel says Come back with a link. Learners leave the room call by hand. O: Bring everyone back clears the main room's list and reaches nobody in a room. | Partly | Nothing can move a person or end their call. The panel's recall is as strong as it can be: the call back fills the panel, the link opens the main call, and the leader sees each person's return (presence). An optional Chrome extension could close the room tab and open the main call (Ben is open to it; not built). O: row 22. | Leader calls back; each learner's panel says Come back; the leader's list counts people returning to zero; nobody is left in a room. |
| 10 | Broadcast to every room | Z: text, microphone audio, and a screen or video to all rooms. T: an IMPORTANT announcement in each room's chat. M: none documented. Kumospace: megaphone per floor. Remo: broadcast video to every table. | C: have: Message every room (200 characters, in each room's panel). O: none. | Partly | Text, a link, a card with a clock, a slide, or a question can reach every room's panel (and the room's stage, if someone in the room starts an activity). Audio and screen into other calls: no, the frames cannot capture and we cannot inject media into a Meet call. Add **Send a card / a question / the next prompt to every room** beside the message. | Leader sends a message and a question; both appear in every room's panel within seconds; a learner answers from the room and the leader sees it. |
| 11 | Host visits rooms | Z, T, M, W: the host joins any room. Engageli: one click to a table, can listen in. Class: a bird's-eye view of every room's chat and screens. | C: Visit opens the room's call in a new tab, so the leader is in two calls at once (echo unless muted) and nothing tells the room. | Partly | Keep visiting visible, never silent (DECISIONS: no listening in, no bot): **Visit** marks the leader as in that room, each room's panel says "Ben is visiting", and the leader's panel offers Back to the main room and mutes nothing it cannot. Silent listening: no (no API, and against our rule). | Leader visits Room 2; Room 2's panels say so; the leader's list shows them there; they return and the mark clears. |
| 12 | Ask for help | Z: Ask for Help, the host is prompted to join (co-hosts are not told). M: Ask for help, a banner on the room, cancellable. W: Ask for help. Engageli: a staff table to go to. | C: have, untested in a full call: Ask your leader to come, one request per room, Take it back; the leader's room list and Now show it with Go to the room. O: none. | Yes | Add **On my way** (the room's panel shows it), an order across rooms (oldest first), and claiming by one leader when there are several (row 17). O: a `help` message in room-logic. | A learner asks; the leader's panel lights that room; the leader presses On my way; the room sees it; the leader visits and marks it done. |
| 13 | Move a person between rooms | Z, T, M: move during rooms; the person gets a prompt (M: they press Join). | No. | Partly | A `move_to_breakout(user, group)` function changes `group_members`; that person's panel says "Your leader moved you to Room 3" with Join room 3 and, beneath it, leave this call. The person still changes calls by hand, as in Meet's own (a prompt and a press). | Leader moves a learner; the learner's panel changes within seconds; they join the new room; both rooms' counts update. |
| 14 | Late joiners | Z: unassigned list, assign during. T: assign during. M: host adds them. Engageli: adds tables as seats run out. | C: told "You are not in a group yet, so stay in the main room". The leader is not told. | Yes | When someone opens the panel during breakouts with no room, the leader's breakout view lists them with **Put in the smallest room** and a picker (one press). Optional: place latecomers in the smallest room on their own, chosen in setup. | A learner joins five minutes after launch; the leader places them in one press; their panel shows Join your room. |
| 15 | Return to the main room on your own | Z, W: a setting allows it. M: "Return to main call" is always there. T: when the time limit ends, if set. | C: the main room's link appears only after a call back. | Yes | **Back to the main room** in every room's panel at all times (a setting can hide it), and the leader's list marks who came back early. | A learner leaves early; the leader sees them back in the main room before the clock ends. |
| 16 | Per-room content, prompts, and artifacts | Z, T, M, W: chat per room (M deletes it at close). Forum: a document per breakout, featured on the stage after. Class: chat to one room. Engageli: a shared document per table. | C: have: a part's documents and group workbooks dealt to rooms, the room board's turns, a prompt, a board link per group, and each room's work on the stage for the debrief. | Yes (mostly built) | Add a different prompt per room, typed at launch or on the Plan page, and a message to one room from the leader's list. | Two rooms see two different prompts; one room gets a message the other does not. |
| 17 | Co-hosts | Z: co-hosts manage rooms but miss help requests. T: breakout room managers, one at a time. M: up to 25 co-hosts. | C: any leader of the cohort can launch and call back (`private.teaches`), but what is being set up lives in one leader's browser. O: one host, handed off, not shared. | Yes | Two leaders see the same rooms (already, from the database), help requests claimed by one ("Ana is going"), and setup kept in the session, not the browser. O: co-hosts in room-logic. | Two leader profiles: one launches, the other sees it, a help request is claimed by one and disappears for the other. |
| 18 | Recording per room | Z: only local recording, by permission, one room per recorder. M: rooms cannot be recorded. T: not covered. | No. Rooms have no talk time, by decision. | Partly, and Ben decides | Our /record/ window can record a room call if someone in the room starts it, with the recording line every room panel already shows. Meet's own auto-recording (REST `artifactConfig`) needs a paid edition. Recommend: not by default; offer it only for rooms that choose it. | Only if Ben chooses it: a learner records their room; every person in that room sees the recording line; the file arrives in the session. |
| 19 | Reports afterward | T: per-room attendance (who joined which room, in and out times), CSV. Forum: breakout minutes per class and breakout talk time per student. Z: not on the breakout page. | C: kept but not shown: a `session_events` row each minute names the room, help requests are rows, rooms and their work are kept. | Yes | A **Rooms** section on the session page for leaders: each room's people, minutes each was there (from `session_events`), help asked and answered, and what the room made (workbook, document, board), with CSV out. A learner sees their own room. | After the test call, the session page shows each test learner's room and minutes matching what happened. |
| 20 | Rejoin after a disconnect | Z: a rejoiner may not return to a pre-assigned room. M, T: the host reassigns. | C: the panel finds its room by the call's code and reads the signals again on load, so it should recover; untested. O: answers keyed to a secret on the device. | Yes (to prove) | Nothing to build until a test fails. | A learner closes their room tab mid-breakout, rejoins from the link, reopens the add-on, and sees their room, clock, and saved answers. |
| 21 | What each room is doing, at a glance | Z: activity status (audio, video, sharing). Class: bird's-eye view of every room's chat and screens. Engageli: every table visible. | C: arrived (by panel), workbook answers and last save, the room board's step, every room on the main stage. | Partly | Add the last thing each room did (saved, asked, turned), and flag a room with nothing for several minutes. Audio and video status: no (no participant API in an add-on; the REST route below only gives join and leave). | Leader sees a quiet room flagged after a set time, and the flag clears when the room saves. |
| 22 | Open rooms' breakouts reach the rooms | n/a (ours) | O: a host pastes links and everyone is dealt; nothing follows them into their calls. | Yes | The relay links each breakout call's room to its parent: when the host sends `groups`, the parent Durable Object tells each child (by `idFromName(code)`) its parent; a panel that opens in a child call subscribes to both and shows the parent's clock, message, help, and Bring everyone back. Then rows 8 to 15 follow for open rooms. | An open-room host sends people to two rooms; a learner in Room 1 sees the host's clock and message and the call back. |
| 23 | Rooms on demand, not from a pool | Z, T, M, W: rooms are made when needed. | C: a pool of 8 meet@ links leased for four hours; more must be made by hand. O: the host makes links with meet.new and pastes them. | Partly (measure first) | Meet REST `spaces.create` (scope `meetings.space.created`, sensitive) makes a space per room, `accessType: OPEN` so guests need not knock. Needs a new OAuth scope (verification and Marketplace re-review) and is undocumented for personal accounts. | Launch makes fresh calls; guests and members join without knocking; the leader's account owns them. |
| 24 | Who is really in each call | T: attendance per room. Z: participant list per room. | C: presence means an open panel, not a person in the call. | Partly (measure first) | Workspace Events API `participant.v2.joined` and `left` for spaces our app created (subscribed by the space owner), pushed through Pub/Sub's free tier to a Worker, matched to members by Google account. Fallback: `conferenceRecords.participants` after the call for the report. Never a bot in the call. | A learner joins a room without opening the add-on, and the leader's list still counts them. |
| 25 | Moving people automatically | Z, T, M: the platform moves or prompts. | No. | No (in Meet) | No API moves anyone or ends their call. An optional Chrome extension could navigate a learner's tab to their room and back; learners would install it, so it can only ever be an option. | Not planned. |
| 26 | Lock a room, cap its size | Remo: lock a table, lock movement. Gather: lock a private area. | No. Pool links are open to anyone holding them. | Partly | A cap on choosing (row 3) is ours to enforce; locking a Meet call is the call's own host setting, which a space created by the REST API could set (`accessType`). | Only with row 23. |
| 27 | Practice alone | None of the platforms. | C: have: Practice with pretend learners. | Have | Keep it in step with each new capability (late joiner, move, On my way). | Leader rehearses each new move in practice before the real call. |

## Build order

Ranked by value to a leader running a class, after the one thing that
comes before all of them. Each item starts with `learning-orientation-design`
and a rule quoted from or written into `ADDON-DESIGN.md`.

0. **Prove what exists (K2 and K4 before K3).** Two rooms at once,
   three or more people per room, the clock's warning and finish, Call
   everyone back, the message, Ask your leader to come, the rejoin, and the
   trip back to the main room, in one real call. Every later item builds on
   this loop, and it has run once with one guest.
1. **Late joiners placed in one press** (row 14). The most common thing
   that goes wrong in a class with breakouts, and today a latecomer is told
   to wait with nothing telling the leader.
2. **Move a person** (row 13). The second most common: a room of one, a
   pair who should not be together, a person who went to the wrong room.
3. **Back to the main room at any time, and who is back** (row 15, and the
   return half of row 9). Leaders need to know the room is empty before
   they start talking; learners need a way out that is not hunting for the
   main call's link.
4. **Help that answers back** (rows 12 and 17): On my way, oldest first,
   and one leader claims it. Help exists; this makes it trustworthy.
5. **Open rooms' breakouts reach the rooms** (row 22). Without it, open
   rooms have no breakouts, only dealing, and the add-on for anyone is
   missing the feature most people expect from a class tool.
6. **Room names, and people choosing by topic** (rows 7 and 3). Choice is
   the most learner-centered assignment there is: people go where their
   question is.
7. **New partners, and mixing by what the site knows** (row 6). No
   mainstream platform does this; it is how a cohort learns from more than
   three of its people.
8. **Rooms prepared on the Plan page** (rows 4 and 5), with CSV in and out
   and the last launch read from the database, not the browser.
9. **A broadcast that is more than words** (row 10): a card with a clock, a
   question, or the next prompt to every room.
10. **The Rooms report on the session page** (row 19), and the quiet-room
    flag in the panel (row 21).
11. **Visiting, visibly** (row 11): the room sees the leader arrive, and the
    leader's list shows where they are.
12. **Measure the Meet REST and Events route** (rows 23 and 24) on a test
    account: does `spaces.create` work for meet@ and for a personal Gmail
    leader, do the join and leave events arrive, and what does verification
    of `meetings.space.created` require. Build only if all three pass.

Waiting on Ben (to add to README.md's list, with recommendations):

- **Recording in rooms** (row 18). Recommend: off, and offered to a room
  only by its own people, with the recording line they already know.
- **The Chrome extension for moving people** (row 25). Recommend: not now;
  the panel route covers the need, and an install step loses people.
- **A new sensitive Google scope** for rooms on demand (row 23).
  Recommend: measure first (item 12), then decide.

## Test plan

Every capability is proved in a real Meet call, never in two tabs (panel
and stage do not share storage, and a two-tab test cannot fail on what
matters). Rules from memory: the meet@ Chrome profile is the leader,
benhstest1 and the other test profiles in `meet-test-profiles` are
learners, each in its own profile and its own call; only my own windows;
window screenshots only, never a display recording; a labeled test cohort
and a test session dated in the past, never a live session's id; test rows
counted and deleted afterward.

**Setup for each run.** A test cohort with at least three learner profiles
(two rooms of two need four people with the leader; if only two learner
profiles exist, add one test Google account first and note it). Every
learner's microphone and speakers muted in Chrome, since several calls on
one machine echo. The add-on's HTML is cached for ten minutes, so restart
the activity after a deploy.

**What counts as evidence.** For each step: a screenshot of the leader's
panel and of the affected learner's panel, taken within seconds of the
action, and the database rows that prove the state (`groups` and
`group_members` for rooms, `live_signals` for go, note, and together,
`live_requests` for help, `session_events` for minutes in a room). A step
passes only when the screen and the rows agree.

**Run A: the core loop (item 0).**

1. Leader launches two rooms of two with a three-minute clock.
   Pass: each learner's panel says Go to your room with the right room and
   clock; the leader sees each room's people.
2. Learners join their rooms and open the add-on. Pass: the leader's list
   moves from 0 of 2 to 2 of 2 for each room.
3. Leader sends a message. Pass: it shows in all four room panels.
4. One learner asks for help, then takes it back, then asks again.
   Pass: the leader's room lights, clears, and lights again.
5. Leader visits that room and returns. Pass: the visit link opens the
   right call.
6. One learner closes their room tab and rejoins. Pass: their panel shows
   the room, clock, and saved workbook answers.
7. The clock reaches two minutes, then zero. Pass: the warning, then Come
   back, in every room panel; the leader sees Coming back.
8. Learners return. Pass: the leader's count of people still in a room
   reaches zero; End breakouts keeps every room's work (rows still there).

**Runs B onward, one per built item.** Each item's Proof cell above is its
test. Run it after the build, and again inside Run A's sequence once a week
of building has passed, since a later change can break an earlier move.
The negative checks matter as much: a learner cannot launch, move, or call
back (the database refuses it, seen as an error, not only a hidden button);
a full room refuses one more chooser; a guest who is not tied to a member
still gets a room.

**Practice mode in step.** Each new move (late joiner, move, On my way,
choosing) also appears in Practice with pretend learners, and is rehearsed
there before its real call.

**Writing it down.** Each run's result goes in the tick log in README.md:
what was seen, which rows proved it, what failed, and what was fixed, with
verified and merely fixed kept apart.

## Sources

- Zoom: [Managing breakout rooms](https://support.zoom.com/hc/en/article?id=zm_kb&sysparm_article=KB0062540);
  pre-assigning by CSV: [MIT Sloan](https://mitsloanedtech.mit.edu/support/how-to-pre-assign-participants-to-breakout-rooms-in-zoom),
  [USU](https://www.usu.edu/teach/help-topics/zoom/pre-assign-breakout-rooms).
- Microsoft Teams: [Use breakout rooms in Teams meetings](https://support.microsoft.com/en-us/office/use-breakout-rooms-in-microsoft-teams-meetings-7de1f48a-da07-466c-a5ab-4ebace28e461).
- Google Meet: [Use breakout rooms in Google Meet](https://support.google.com/meet/answer/13054147),
  [Set up breakout rooms](https://support.google.com/meet/answer/10099500),
  [Set up breakout rooms ahead in Calendar](https://workspaceupdates.googleblog.com/2021/03/set-up-google-meet-breakout-rooms-ahead.html),
  [Breakout rooms launch](https://workspaceupdates.googleblog.com/2020/11/bringing-breakout-rooms-in-google-meet.html).
- Meet REST API: [spaces](https://developers.google.com/workspace/meet/api/reference/rest/v2/spaces),
  [participants](https://developers.google.com/workspace/meet/api/reference/rest/v2/conferenceRecords.participants),
  [scopes](https://developers.google.com/workspace/meet/api/guides/authenticate-authorize);
  Workspace Events: [Subscribe to Google Meet events](https://developers.google.com/workspace/events/guides/events-meet).
  None mentions breakout rooms.
- Webex: [Breakout sessions](https://help.webex.com/en-us/article/nroo6fs),
  [Change breakout session settings](https://help.webex.com/en-us/article/t45occ).
- Engageli: [Group-based learning](https://www.engageli.com/features/group-based-learning),
  [Tables over breakout rooms](https://www.engageli.com/blog/collaboration-in-online-learning).
- Class: [Enhanced breakout rooms](https://www.class.com/blog/class-adds-enhanced-breakout-rooms-to-zoom),
  [press release](https://prnewswire.com/news-releases/class-technologies-launches-breakout-room-enhancements-for-use-in-education-301375800.html).
- Remo: [Lock tables](https://help.remo.co/en/support/solutions/articles/63000272749),
  [Event management](https://remo.co/features/event-management).
  Kumospace: [Megaphone](https://www.kumospace.com/help/megaphone).
  Gather: [Overview of features](https://support.gather.town/articles/3950877146).
- Minerva Forum: [In-person classes on Forum](https://help.minervaproject.com/en/articles/6653939-in-person-classes-on-forum)
  (public); the rest from our own Forum study notes (private, not quoted
  here): breakouts split into N groups with a time limit and a document,
  Feature a group's resource or people, Restart Breakout, Section Groups,
  and breakout minutes and talk time in section metrics.
- Ours: `assets/breakouts.js`, `assets/breakouts-lib.js`, `assets/signals.js`,
  the breakout parts of `assets/addon.js`, `assets/open-room.js`,
  `tools/rooms/room-logic.js` and `worker.js`,
  `supabase/migrations/20261104060000_breakouts.sql`, `ADDON-DESIGN.md`
  ("Parts brought from Course Builder", "Open rooms"), DECISIONS.md
  ("Breakouts run through the add-on"), and the tests
  `tools/test/breakouts-lib.test.mjs` and `tools/test/room-logic.test.mjs`.
