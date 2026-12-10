# Z12: breakouts with Zoom's own rooms

December 10, 2026. Ben chose Zoom's own breakout rooms for Zoom (README,
"Answered … on Z6"). This is the plan. The rules go into ADDON-DESIGN.md
"In Zoom" before any code.

## What Zoom gives (live SDK reference, appssdk.zoom.us, December 10, 2026)

- `createBreakoutRooms({ names, numberOfRooms, assign })`, where `assign` is
  `automatically`, `manually`, or `participantsChoose`. Up to 50 rooms.
  Host or co-host only.
- `configureBreakoutRooms({ closeAfter, countDown,
  automaticallyMoveParticipantsIntoRooms,
  allowParticipantsReturnToMainSession, allowParticipantsChooseRoom })`.
- `assignParticipantToBreakoutRoom({ uuid, participantUUID })`.
- `openBreakoutRooms()` and `closeBreakoutRooms()`, then
  `getBreakoutRoomList()`, which returns rooms with `breakoutRoomId`,
  `name`, and participants, plus `state`.
- `onBreakoutRoomChange { action: join | leave, breakoutRoomUUID }`, fired in
  each person's app as they move. Zoom documents that the app stays loaded
  across rooms.
- `changeBreakoutRoom` lets a participant pick a room when choosing is
  allowed.

## How it fits what we have

Today **Send to breakouts** produces one call link per room. The room server
keeps each room's code (`room.breakout.rooms[i].code`, `breakoutCodes()`)
and links each room's own Human Shaped room to the main one, so a room's
question, board, clock, messages, and **Call everyone back** all work. In
Meet those codes come from the separate Meet calls.

In Zoom, nothing else changes: **each Zoom breakout room gets its own room
code**, made from Zoom's `breakoutRoomId` the same way a meeting's number
makes the main room's code (`HSPlatform.zoomBreakoutCode`, always starting
"zz", so it never meets a meeting's code). Then:

1. **Send to breakouts, in Zoom, as host:** create the rooms with the part's
   group names (or Room 1…N for about four people each, as in Meet), assign
   them, set Zoom's close-after to the part's minutes with a 60-second
   countdown, and open them. Then send the room server the same `groups`
   message as in Meet, with the rooms' codes in place of call links.
2. **Assignment, the same as Meet:** planned groups when the plan names
   them, matched by each person's name in the room to Zoom's participant
   list (`manually` plus `assignParticipantToBreakoutRoom`). Otherwise Zoom
   assigns `automatically`. Letting learners pick a room
   (`participantsChoose`) is a Zoom-only choice offered later under More
   options. It's learner agency, so it gets its own design rule when built.
3. **Each person's app follows them:** on `onBreakoutRoomChange` join, the
   room page opens the breakout's code (`/room/?<zz-code>&in=zoom`). On
   leave, it opens the meeting's code again. A panel in a breakout room
   already joins the main room as a breakout, with no new server logic.
4. **Call everyone back, in Zoom:** `closeBreakoutRooms()`, with Zoom's own
   countdown, and the room server's `groups` closed as in Meet.
5. **What doesn't change:** the room's question and board, the leader
   sending into every room, what travels back, and the rooms report. All of
   it rides the codes.

## Limits to state, not hide

- Host or co-host only, and a free host has no co-host, so only the host can
  send people to rooms.
- Browser guests (no Zoom App) are moved by Zoom between rooms, but their
  Human Shaped tab doesn't follow. Their tab stays on the main room's page.
  The leader's rooms view shows them as not seen in a room, which is true.
- Collaborate mode and immersive scenes don't run in breakout rooms (Z2).

## Order

1. `zoomBreakoutCode` with its test, and the room page following
   `onBreakoutRoomChange`. This is checkable alone: the host joins a room
   from Zoom's own breakout controls and the app opens that room's page.
2. Send to breakouts and Call everyone back through the SDK, in Zoom, as
   host.
3. Planned-group assignment by name.
4. Real-meeting check with a second person in Zoom (the iPad, once its UI
   automation passcode is in).
