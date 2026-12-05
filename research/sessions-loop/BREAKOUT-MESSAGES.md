# Scope: what travels between the main call and the rooms

Written December 5, 2026, for the next full session. Nothing here is built
yet. It comes from Ben's review of the breakouts demo video:

> "there are two questions that are asked of the breakouts and in no
> iteration do the breakouts actually see those questions or have the
> ability to respond to them. The message back from a breakout (not the
> board, but the message that is being sent) shows up unadorned/undesigned
> on the control panel without any context for what the message, who it
> came from, or what it means."

## What travels today (read from the code, December 5)

**Down to the rooms:**

- **The room's name and prompt.** These are set at launch (`launch_breakouts`
  `prompts`, or the open room's `groups` message). The learner sees the
  prompt in one place only: their panel in the main call, before they join
  (`open-room.js` around line 625, `signal-prompt`). Once they are in the
  room's own Meet call, the room card, the room's stage, and the room board
  don't carry it. That is why the video's two questions never reach anyone
  in a room.
- **The leader's message.** This is a 200-character plain sentence sent to
  every room or to one room (`breakouts.js` `noteForm`, rows of `kind:
  'note'`). It arrives as bare text, with no sender, no time, and no way to
  answer it.
- **The clock, the two-minute and thirty-second words, and Call everyone
  back.**
- **Nothing from the session itself.** A question part, a slide, a website,
  or a model the leader has on the main stage stays in the main call. The
  room board starts blank, or from a board template.

**Up from the rooms:**

- **Ask your leader to come.** This is designed: a row with an icon, the
  person's name, and "Asks you to come to Room N", plus Go to the room and
  Done.
- **The mark** (`roomsMark`). These are up to 400 characters, "Your room's
  answer, or a link to what you made". This is the message Ben saw on the
  leader's panel. The panel prints only the text, without the room, who
  wrote it, what it answers, or that it is meant for the debrief.
- **Presence, workbook answer counts, and board activity.** Each appears as
  a line in the room's row.

## The problems, in Ben's terms

1. **A room can't see what it was asked.** The prompt is left behind in the
   main call.
2. **A room can't answer what it was asked.** The only way back up is the
   mark. It's a single free-text box, labeled for the debrief, not for the
   question.
3. **What comes back has no context.** There's no room name, author, time,
   or question, and nothing says what the leader can do with it.
4. **Messages run one way.** The leader's message can't be answered, and a
   room can't send anything up except a help request or its mark.
5. **Session content doesn't go to the rooms.** A leader can't send a
   question, slide, website, or model from the plan into the rooms.

## Proposed scope (design rules first, then build, then real-call tests)

Each item gets a rule in `ADDON-DESIGN.md` (The rooms, and Open rooms)
before any code is written, per binding-design-doc-discipline. Each item
also passes the learning-orientation four questions. In particular, a room
should answer in its own words. No item summarizes a room's talk for it.

### M1. The room's question travels with the room

- The prompt appears at the top of the room card in the room's own call,
  and as the first note on the room board. `SessionPlan.layMessages`
  already lays a board prompt for the open room, so the cohort room board
  should get the same treatment.
- When the rooms launch from a Breakout part of the plan, the part's
  question becomes every room's prompt by default. The leader can still
  change it room by room.
- Check in a real call: a learner who never saw the main-call panel (joined
  the room late, or a call guest) can read the question in the room.

### M2. A room answers the question it was asked

- Rename the mark to the room's answer, and show the question right above
  the box: "Room 2's answer to: <prompt>".
- When the question is a session question (choice, scale, words, rank,
  sort, dot, or mark), the room answers it as a group with the same
  `QuestionView` the main call uses. The answers then appear together in
  the debrief beside the class's, the way "Their sort beside the class's"
  already works.
- The answer stays editable until the call back, as the mark is today.

### M3. What comes up is designed, with context

Every item a room sends up becomes a row built from the shared `PC.row`
component, the same one the help request uses. Each row has:

- an icon for its kind (answer, message, or help);
- the room's name;
- who sent it, from the person's name or "Someone in Room 2" for a call
  guest with no name;
- the time ("2 min ago");
- the question it answers, in small type;
- the text itself, with a website shown as a site card rather than a raw
  address;
- what the leader can do with it, which is one primary action: Show on
  the stage, or for a message, Reply.

Rows sit in the room's own section of the control center, newest first.
The debrief order (rooms that answered first) stays as it is.

### M4. Messages both ways, briefly

- The leader's message arrives in the room as a designed card with an
  icon, "From <leader name>", and the time. Its words stay at 200
  characters.
- A room can send messages up, as many as it wants (Ben, December 5), such as "We need five more
  minutes" or "Is the second question about X?". It appears as an M3 row
  with Reply. The reply goes to that room alone.
- Each room's messages form a thread in its section of the control center, newest first, with an unread count. The Rooms report keeps every message.

### M5. Sending session content into the rooms

- From a room row, or for Every room, the leader can send a part of the
  plan: a question, a slide, a website ("Show a website", in Ben's words,
  never "share a link"), or a model from Ideas at Play. It goes on the
  room's stage, the same as a leader's main stage.
- The room stage already exists (Put our board on the stage), so this adds
  the other stage kinds to it. It does not build a second stage.
- This is the largest item, and it is in this scope (Ben, December 5). Build it after M1 to M4 pass in a real call.

## Where it lands in the code

- **Cohort rooms:** `assets/breakouts.js` (the control center rows and
  `noteForm`), `assets/rooms-view-lib.js` (words), `assets/rooms.js` (the
  room board prompt), and the learner's room card in the add-on. You will
  likely need a migration for a room's message up and its answer to a
  session question. Copy the current function bodies exactly, and add
  policy checks to `supabase/tests/test_policies.py`.
- **Open rooms (Drive sessions):** `assets/open-room.js` `markBox` and the
  room card, the relay's `room-logic.js` (new message kinds: `roomsAnswer`
  and `roomsSay`), and `tools/rooms` (deploy the Worker before the site).
  Test with the Node harness (`tools/test/fixtures/open-room-harness.mjs`).
- **Both:** words in `PanelWords`, keyed by cohort or open room. Show the
  answers in the Rooms report on the session page and in the Drive run
  record (`RunRecord`).

## Tests that prove it

- Unit tests for each new words function, and for the relay's new message
  kinds, each seen to fail first.
- A real-call test with the test profiles for each item:
  - **Leader:** the leader profile.
  - **Room member:** benhstest1 in a room.
  - **Call guest:** the acr reviewer in a second room.
  - **What to check:**
    - Each room sees its question.
    - Each room answers.
    - The leader reads who answered what.
    - The leader replies.
    - The answers appear in the debrief and the Rooms report.
- Then re-film Parts 2 to 4 of the breakouts demo video with the
  review-demo-video skill, so the video shows a question reaching a room
  and its answer coming back.

## Decided by Ben, December 5, 2026

> "Rooms should be able to send as many messages back as they want. The
> session question should be answered in the way that it has been asked.
> I'd really like to be able to launch any kind of content into a
> breakout, including workbooks, boards, or other question types."

- **M4:** a room can send as many messages up as it wants. Keep every
  message in the room's thread on the leader's panel (newest first, with a
  count of unread), not only the latest. The leader's reply goes to that
  room alone.
- **M2:** a session question is answered the way it was asked. If it was
  asked of each person, each person in the room answers. If it was asked
  of the group, the room gives one answer. The kind (choice, scale, words,
  rank, sort, dot, or mark) and its settings (reveal, see-after) carry
  over unchanged. The room's answers appear beside the class's in the
  debrief.
- **M5 is in this scope:** any kind of content can be launched into a
  breakout, including a workbook, a board (blank or from a template), any
  question type, a slide, a website, or a model. It can go to every room
  or to one room, at launch or while the rooms run, and it appears on the
  room's stage and panel the way it does in the main call.

**What exists today:** a cohort room has its own group workbook and its
own board, which can start from a board template. That is the whole list.
A leader can't send a question, a slide, a website, a model, or a
different workbook into a room, and a Drive session's open rooms get only
the board. M5 is the build that closes that gap. Do it last, after M1 to
M4, because it reuses their room stage, answer rows, and debrief.

## Research, December 5, 2026

What Google lets us carry between calls, the two-calls problem, and five ranked additions to this scope: see `BREAKOUT-CONNECTIONS.md`. Its claims are from official sources unless marked unverified; the two replace-the-call routes and personal-account call creation still need a real test.
