# The leader's controls in a Live presentation: a clear path through the session

December 13, 2026. A design for the builder: read it top to bottom, build in the order of section 9, run the checks in section 10. Nothing here touches a Meet or Zoom panel; every change is gated by `room.inperson` and the host (`isHost()`), and the Meet and Zoom frames draw exactly what they draw today.

Ben, December 13, 2026, looking at the controls on his phone at 390 wide: "I have no idea what is going on here on the leader controls. We have got to do a design pass and fix this so that the leader has a clear path through the content and the ability to work through the session easily."

**What his screenshot shows** (Timer part, 2 of 24, Session tab): the title, "2 of 24 · Projector: a card", the card's words, then fourteen controls of the same size and weight in one stack: Take it down, Stop the clock, Turn on reactions, Turn on Agree and Disagree, Look up, an unlabeled "4" beside Make table groups, Nicknames Off, How sure? Off, an unlabeled "Turn to your neighbor and", an unlabeled "2", Turn to your neighbor, "What to photograph" with its button cut off, Recap, and End, then the run of show, with "Next / Plain slides" fixed at the foot. Nothing says what the phones show, what Next will do, which of these matter now, or which are settings.

**Why it happened.** `hostNow` draws the part card and then calls `inRoomMoves(pane)` on every part (open-room.js 2422), and `inRoomMoves` (1033) appends every room-only move, every switch, the quiz settings (`QuizView.settings`), `tablesControls`, `photoControls`, Recap, and `endLive`, each one more `outline` button. Each was added by a builder for one feature, in the one place the leader was sure to see it. Placeholders stood in for labels (`field()` sets the placeholder as the only visible name, line 23).

**The design in one sentence.** The Session tab answers three questions in order, where am I, what is happening on the projector and the phones, and what do I do now, with one filled button in the thumb's reach; everything the leader starts on purpose lives in Tools, and comes back to Session only while it runs.

---

## 1. Rules (each becomes a line in DESIGN-KIT.md, "The leader's first run and the end of a Live presentation", before any code)

- **L1. The path is the session's parts, with a first step and a last step.** Before you start, part 1 to part N, then Wrap up. The header always says which step this is in plain words: "24 parts · Not started", "Part 7 of 24 · Question", "After part 24 of 24". *Check:* `in-room-leader-design.test.mjs`, header words at every step of the fixture.
- **L2. One filled button, in the bar, and it is the next thing to do.** It reads the move with its exact words (Start, Next, Close the question, Lock answers, Show the answer, Wrap up, End Live presentation) and a second line with what it leads to or the count that tells the leader whether to press it now ("Slides: Plain slides", "12 of 18 answered"). No other filled button on the Session tab. *Check:* one `.ctl-primary` per view, at every step.
- **L3. The Now card says what the projector and the phones show**, as two facts, and the answer count as a meter when there is one. Tapping the projector fact opens What everyone sees (as today's stage line does). *Check:* the facts at every step of the fixture.
- **L4. Start in Tools, run in Session.** Turn to your neighbor, table groups, photo to the board, reactions, Agree and Disagree, the trace, nicknames, the nickname board, How sure?, scoring by table, and every unplanned tool are started from Tools. While one runs (or is on), it appears in the Now card as a running row with its state and its one stop action, and nowhere else on Session. *Check:* the Session tab of a fresh room draws none of them; turning each on draws its running row with no reload.
- **L5. Ten things at most.** On the Session tab of any step, a first-time leader sees at most ten controls above the run of show, and at most three actions in the Now card (one tonal, two outline). Rare actions for the part go under "More for this part", a closed disclosure. *Check:* counted in the test at every step.
- **L6. Every field has a visible label above it**, units in the label ("Minutes", "People per group"), numbers with a stepper, never a bare number field. A placeholder is an example, never the name. *Check:* every `input`, `textarea`, and `select` drawn for an in-person host has a `<label for>` with text; negative control: today's neighbor form fails.
- **L7. Touch first on the leader's own phone.** Every control at least 48 CSS px tall, 8 px apart, fields at 16 px text, no hover-only state, the bar and the code button reachable without scrolling. *Check:* `touch-targets.test.mjs` extended to the `.is-live-lead` block.
- **L8. Show the code is always one press away**, at the end of the header's second line, on every tab and every step. *Check:* present at every step; label flips with no reload.

---

## 2. Information architecture

### The frame (all three tabs share it)

```
+--------------------------------------+
| Part title (wraps)   [- 1:42 +]  ⋮   |  title row: part title; clock pill only while a clock runs; menu
| Part 7 of 24 · Question  [Show the code] |  step line, then the code button (48 tall)
| Session      Tools        People     |  tabs (a dot on Session when something starts running)
+--------------------------------------+
|  ... the tab ...                     |
+--------------------------------------+
| (‹)  [   Close the question   →  ]   |  the bar: Back (icon, 56 round), the one filled button (56 tall)
|      [   12 of 18 answered        ]  |
+--------------------------------------+
```

- **Title row:** the part's title (`plan.parts[at].title`); before the start, the session's title; on Wrap up, "Wrap up". The clock pill (existing, with its minus and plus) shows only while a clock runs.
- **Step line:** see L1. Replaces "2 of 24 · Projector: a card": the projector's words move into the Now card, where they are a fact with a label.
- **Show the code:** a tonal button with the QR icon, "Show the code"; pressed, it reads "Hide the code" with `aria-pressed="true"` and an outline ring. Section 4.
- **The ⋮ menu** (`F.menu`, existing): What everyone sees, Recap so far, the session file's items (today's `fileMenu()`), and End early (goes to the Wrap up step, never ends in one press).

### Session tab, top to bottom

1. **Before the start only:** the Before you start card (section 5, state A).
2. **The Now card** (`pc-now`, new in PartCard, drawn only for a live leader):
   - Projector fact: icon `projector-screen`, label "Projector", value (section 6 table). A warning value in the error color when no projector is connected: "Not connected".
   - Phones fact: icon `device-mobile`, label "Phones", value "18 joined, answering" (count, then what the phones show).
   - Answer meter when a question or workbook collects: "12 of 18 answered" with a bar (existing `K.roomLines` meter; the denominator is `room.phones`, not tabs).
   - Running rows (L4), one per running move, each a row: icon, name, state, and its stop action at the end (text weight): "Look up · Phones are calm · Phones back"; "Turn to your neighbor · 1:40 left · End"; "Table groups · 5 groups · End" (with a "Debrief" disclosure holding today's per-group list); "Photos · 3 in · Stop" (with "See photos" holding today's photo list); "Reactions · On" with the leader's live trace drawn small under it (today's `paintPulse` card).
   - The part's content for the leader: speaker notes (slides), the card's words (instructions and timer parts), the question and its bars, the quiz key and live line, the ideas list (vote), the workbook's count.
   - **Actions**, at most three, in priority order: the first tonal, the rest outline (section 6).
3. **Read the answers** (existing disclosure, closed), only for a question with answers.
4. **More for this part** (new disclosure, closed), only when the part has rare actions: Reload it for everyone, Open it in a new tab, the model's mode control, Start a new drawing, Remove every idea, Save everyone's answers to my Drive, Close the workbook now.
5. **Run of show**, windowed on a phone: the part before, this one, the next two, and "All 24 parts" as a fold (today's `o.window` path, turned on for in-person). The next row carries a peek line (the question's prompt, "4 slides", "A card on the projector"). Rows are 52 px. Tapping a row goes there at once, except while a question is open with answers still coming, when the existing confirm asks "12 of 18 answered. Go to Several choices?" with Go and Stay (turn `ask` on for in-person in `planNow`).

### Tools tab, top to bottom (in-person host only; Meet and Zoom keep today's tiles)

1. **Room moves**, each a card with a heading (icon and name), its labeled fields, and one tonal start button:
   - Turn to your neighbor: label "Prompt" over a field whose fixed lead-in "Turn to your neighbor and" is drawn inside it as text before the cursor (not a placeholder; the room already prefixes it, defect 3 fixed); "Minutes" stepper (minus, value, plus; 1 to 30, default 2); button "Start".
   - Table groups: "People per group" stepper (3 to 12, default 4); button "Make groups". While groups run, this card shows "Send to groups" (label "Prompt for every table") and Group boards; the running row on Session holds Debrief and End.
   - Photo to the board: label "What to photograph", example placeholder "Your table's poster"; button "Ask for photos".
2. **Phones can** (switch rows, each icon, name, and a switch with `role="switch"`): React; Agree and disagree; and, only when one is on, "Show the trace on the projector".
3. **Quiz** (switch rows): Nicknames; Show the nickname board (only when Nicknames is on); How sure?; Score by table.
4. **Put up something unplanned**: today's tiles grid (`TOOLS`), unchanged in content, under this heading.

Look up is the one move that is not in Tools: it is one press with no settings, used in every part, so it is an outline action on the Now card of every in-session step (section 6).

### People tab

Today's list (names visible to the leader, never to the room), then "Nicknames" (moved from `QuizView.settings`: "Merry Seal (Ada Lovelace) · 1 point · Hide"), then the join link and "Copy the link". The leader's own name field stays at the top. Pair a phone stays in the launch menu on /plan/ (the in-room skill: never on the controls page).

---

## 3. The bar, step by step (the one filled button)

A new in-person branch of `RoomLib.nextStep` (room-lib.js 187) decides it; `PartCardLib.nextButton` words it. Back (the round icon) steps back one slide or one part, and on Wrap up returns to the last part.

| Step | Label | Second line | Press does |
|---|---|---|---|
| Before you start | Start | first part, as kind: title | `runPart(0)` |
| Slides, not on the last stop | Next | "Slide 3 of 5" or "Point 2 of 4" | next stop |
| Any part, nothing pending | Next | next part, as kind: title | `runPart(at + 1)` |
| Question open (not a quiz) | Close the question | "12 of 18 answered" | `close` |
| Quiz question open | Lock answers | "12 of 18 answered" | `close` (locks) |
| Quiz locked, answer not shown | whichever `QuizLib.steps` marks primary: Show the answer, or Ask again when 30 to 70 percent are right | "11 of 18 right" | `quizShow` or `again` |
| Last part, nothing pending | Wrap up | "Recap and end" | sets Wrap up (controls only) |
| Wrap up | End Live presentation | "Ends it for everyone" | arms the end |
| Wrap up, armed | End now, or End and erase while photos or workbook answers are unsaved | "Press again to end for everyone" | `end` (disarms after 6 seconds, as today) |

- "kind: title" is the run of show's kind word and the part's title ("Slides: Plain slides", "Question: Several choices"); when the title equals the kind word (case and spaces ignored), the title alone ("Instructions"). The icon before it is the kind's icon (existing).
- The quiz's Lock answers moves from `QuizView.leaderCard` into the bar; the card keeps the non-primary step as a tonal action. Today both the card's filled Lock answers and the bar's Close the question show at once: two filled buttons for one move.
- ADDON-DESIGN rule 5 says a part's own action in the bar has "no second line". In a Live presentation the count is the reason to press it or wait, so it gets the second line; DESIGN-KIT.md says so in the amended section, and Meet and Zoom keep rule 5 as written.
- On the armed End the bar takes the danger color; this is the only time the bar is not the accent.

---

## 4. Show the code

**What it is for.** People arrive late, a phone drops, someone at the back could not read it the first time. The leader presses one button and the projector shows the four-character code and the QR large, over whatever is up; the same button puts it away. The phones do nothing: they keep showing the current moment, and a question stays open under the code.

**In the controls.** The header's second line, at its end (L8), on all three tabs and every step, including before the start (the welcome already shows the code, and the overlay makes it larger for a big room) and Wrap up. Off: tonal, QR icon, "Show the code". On: "Hide the code", `aria-pressed="true"`, a 2 px accent ring, and the Now card's projector fact reads "The code". It is not filled: the bar keeps the one filled button.

**The message.** `{ t: 'code', on: true | false }` from the controls. In `tools/rooms/room-logic.js`: add `'code'` to `HOST_ONLY`; refuse with `IN_PERSON` unless `opts.inperson`; set `room.codeUp = true` or delete it, as `lookup` does with `room.calm` (line 947). `publicRoom` carries `codeUp: true` only to the host and the projector (phones never need it; keep it out of the phone's slim broadcast). It is saved with the room so a hibernating room wakes with it (the hibernation rule), and `end` clears it.

**When it goes away.** The leader presses Hide the code, or presses Next or picks a row in the run of show (`runPart` sends `{ t: 'code', on: false }` when `room.codeUp`), so a forgotten code never sits over the next part. Back does the same. (Question 2 asks Ben to confirm.)

**On the projector** (mockup: section 11). Full screen over the current view, faded in, with the part's view still drawn under it. On the projector's light ground (P2): on the left, the QR on white, its side `min(52vh, 40vw)`; on the right, three lines: the address without its protocol at the projector's heading size ("humanshaped.org/room"), the code in two pairs ("HF SC", `RoomLib.shortShown`) at about 22 vh, weight 680, letter-spaced, and "18 phones joined" at body size (hidden at 0). The 5 percent margin stays bare (P3), the brand mark stays where every projector view has it. A room without a short code shows its full code in the same place. `?dark` reverses it, the QR stays black on white. The QR is drawn by the existing `drawQr` in addon-stage.js; the view is a new mode `code` decided in RoomLib's projector view (room-lib.js near 413, where Look up's calm view is decided) so it wins over every part but loses to nothing.

**On the phones.** Nothing. The phone's `momentKey` and drawn moment ignore `codeUp`. A test proves a phone's DOM is identical with it on and off.

---

## 5. Screens at 390 wide, state by state

Words in quotes are exact. "Look up" means the outline action that reads "Look up" (icon eye) or, while phones are calm, the running row "Look up · Phones are calm · Phones back" in its place.

**A. Before you start** (`plan.at == null`, `room.show === 'welcome'`).
Title: the session's title. Step line: "24 parts · Not started". Code button.
Before you start card, rows (icon, name, state at the end, each 52 px): "Projector" with "Connected" (check-circle, success) or "Not connected" (circle-dashed); "Phones" with "3 joined" or "None yet"; "Screen awake" with "On" or "Not yet"; "Keep a record in Drive" as a switch row (today's `keepBox`, its connect and copy buttons under it only when needed). No caption; nothing here blocks Start.
Run of show: parts 1 to 4 and "All 24 parts"; part 1 marked as next with its peek.
Bar: no Back; "Start" over "Instructions" (title equals kind word).

**B. An instruction part** (part 1, kind card, `room.show === 'card'`).
Title "Instructions". Step "Part 1 of 24 · Instructions".
Now card: Projector "Instructions"; Phones "18 joined, the instructions"; the card's words in the notes style; actions: "Take it down" (tonal, eye-slash), "Look up" (outline).
Bar: "Next" over "Timer".

**C. A question collecting answers** (part 7, one choice, open).
Title "One choice". Step "Part 7 of 24 · Question".
Now card: Projector "The question" (or "The question and answers" once revealed); Phones "18 joined, answering"; meter "12 of 18 answered"; the prompt (body, semibold) and the bars; actions: "Reveal answers" (tonal; "Hide answers" when on), "Look up" (outline). Round two (Ask again, already pressed) shows both rounds' bars as today.
Read the answers (closed, count at its end).
Run of show: 6 done, 7 now, 8 next with its prompt as the peek, "All 24 parts".
Bar: "Close the question" over "12 of 18 answered".

**D. The same, closed** (answers shown).
Projector "Answers" (or "One answer" while one is pinned); Phones "18 joined, answered"; meter stays as the final count; actions: "Ask again" (tonal, choice, several, and scale only, round one only), "Hide answers" or "Reveal answers" (outline), "Look up" (outline).
Read the answers stays, with Pick and Show in order as today.
Bar: "Next" over "Question: Several choices".

**E. A timer part** (part 2, a card and a clock).
Title "Timer", clock pill "1:42" with minus and plus. Step "Part 2 of 24 · Timer".
Now card: Projector "Instructions and the clock"; Phones "18 joined, the instructions"; the card's words; actions: "Stop the clock" (tonal), "Take it down" (outline), "Look up" (outline).
After the clock reaches zero: the pill reads "Time is up" in the error color for 5 seconds, then goes (today's fix); "Stop the clock" leaves the actions.
Bar: "Next" over "Slides: Plain slides".

**F. A quiz question** (a question with a correct answer).
Open: Now card: Projector "The question"; Phones "18 joined, answering"; meter "12 of 18 answered"; the leader-only key line "Correct: The base rate. <reason>" (check-circle; the room never sees it); the live line hidden until Lock (no peeking that steers the leader); actions: "Look up" only. Bar: "Lock answers" over "12 of 18 answered".
Locked: meter becomes "11 of 18 right" with its bar; "3 sure and wrong" when How sure? is on; actions: the non-primary of Ask again and Show the answer (tonal), "Look up". Bar: the primary of the two, over "11 of 18 right".
Shown: table lines ("Table A: 30 points") when scoring by table; actions: "Team standings" (tonal, only with tables), "Look up". Bar: "Next".

**G. A vote or board part** (part 21, propose and vote; part 22, draw together).
Vote: Projector "Propose and vote"; Phones "18 joined, proposing"; a line "9 ideas" then the ideas list with their votes (today's `noteList`, remove per idea as a text action); actions: "Look up". More for this part: "Remove every idea", "Take the board down".
Draw: Projector "Drawing together"; Phones "18 joined, drawing"; actions: "Look up". More for this part: "Start a new drawing".
Bar: "Next" over the next part.

**H. A workbook part** (part 20).
Projector "Answer on your own screen"; Phones "18 joined, the workbook"; meter "7 of 18 answered" (`room.wbCount` over `room.phones`); actions: "Save answers to my Drive" (tonal, only when no Drive record is kept; "Open the answers in Drive" as text once saved), "Look up". More for this part: "Close the workbook now". A workbook left open from an earlier part keeps today's folded "Still open:" row inside More for this part.
Bar: "Next" over "Vote: Propose and vote".

**I. The last part** (part 24, In groups).
Its own card as today (the groups launch and running list sit in the Now card's content). Bar: "Wrap up" over "Recap and end".

**J. Wrap up, then the end.**
Wrap up is a step of the controls only: the projector and phones keep the last part until End. Title "Wrap up". Step "After part 24 of 24".
Now card: Projector and Phones facts as they are; the Recap (today's `recapCard`: Phones, Notes, Photos, Ideas counts, then per question); a warning line only when something would be lost: "4 photos not saved" or "Workbook answers not saved" (warning-circle); actions: "Save photos to my Drive" (tonal, only when unsaved), "Download the recap" (outline), "Download a zip" (outline, only with photos).
Run of show: the last two parts done, then a "Wrap up" row as now.
Bar: "End Live presentation" over "Ends it for everyone"; armed, the danger color, "End and erase" or "End now" over "Press again to end for everyone".
After the end: today's `buildLeaderEnd` ("The session has ended.", the recap, Download the recap, Your sessions), unchanged.

---

## 6. The Now card's words, by what the room shows

Projector value (in-person): welcome "The welcome and the code"; slides "Slide 3 of 5"; card "Instructions"; card with a running clock "Instructions and the clock"; question "The question" (revealed: "The question and answers"); answer "One answer"; board "Propose and vote"; draw "Drawing together"; page "A website" or "A model"; workbook "Answer on your own screen"; video "A video"; tables "Table groups"; blank "Nothing"; calm "Look up"; neighbor "Turn to your neighbor, 1:40"; codeUp "The code" (wins over the rest); no projector "Not connected" (warning).

Phones value: "<n> joined, " then what `A.guestSees` (the same function What everyone sees uses) says a phone shows, in these words: waiting, the instructions, answering, answered, the workbook, proposing, drawing, a website, a video, their table, calm (Look up), talking (neighbor). With 0 phones: "None joined yet". One function, `PartCardLib.liveFacts(room, ctx)`, returns both facts and the meter, so the words have one home and one test.

Actions by kind, in priority order (first tonal, rest outline, at most three):

| Kind | Actions |
|---|---|
| card (instructions) | Take it down, Look up |
| card and clock (timer) | Stop the clock, Take it down, Look up |
| slides | Look up (notes above it; the bar steps the slides) |
| question open | Reveal answers or Hide answers, Look up |
| question closed | Ask again, Reveal or Hide answers, Look up |
| quiz | the non-primary quiz step, Team standings (shown, with tables), Look up |
| vote, draw, website, model, video | Look up (the rest in More for this part; video keeps VideoPart's own controls in the card's content) |
| workbook | Save answers to my Drive, Look up |
| groups | the groups launch or running list, Look up |
| Wrap up | Save photos to my Drive, Download the recap, Download a zip |

---

## 7. What is removed or moved from today's Session tab, and why

| Today | Goes to | Why |
|---|---|---|
| "2 of 24 · Projector: a card" | step line "Part 2 of 24 · Timer"; projector fact in the Now card | the step and the projector are two facts; each gets a label |
| Session bar (Session label, title, file menu) at the top of the tab | title row; file items into the ⋮ menu | the title was said twice; the file is rare |
| `keepBox` on every part | Before you start (switch row) and Wrap up (warning) | a record is decided at the start and checked at the end |
| Turn on reactions, Turn on Agree and Disagree, trace toggle | Tools, Phones can; running row on Session while on | settings, not moves (L4) |
| Look up | stays on Session, as an outline action | one press, every part |
| Nicknames, Show the board, How sure? switches | Tools, Quiz; nickname list to People | settings for the whole session |
| Neighbor form (two unlabeled fields and a button) | Tools, Room moves, labeled with a stepper; running row on Session | it was three unlabeled controls on every part (L6) |
| Table groups (bare "4" and a button) and its whole list | Tools to start; running row with Debrief on Session | started on purpose, used for one moment |
| Photo to the board form and photo list | Tools to start; running row with See photos on Session | same |
| Recap button | Wrap up; also "Recap so far" in the ⋮ menu | the last step of the path |
| End Live presentation | the bar on Wrap up; "End early" in the ⋮ menu goes to Wrap up | the end is a step, not a button in the middle |
| The quiz card's filled Lock answers | the bar | one filled button |

Nothing is deleted outright: every move and setting is still reachable, at most one tab away.

---

## 8. Changes by file (names, not code)

- **DESIGN-KIT.md** (first): amend "The leader's first run and the end of a Live presentation" with L1 to L8, the bar table (section 3), and the second-line exception to ADDON-DESIGN rule 5 for Live presentation only; add Show the code to "The projector" (P6: the code view).
- **assets/open-room.js**
  - `hostNow`: when `room.inperson`, draw the live order (section 2) and stop calling `inRoomMoves`; keep the Meet and Zoom path byte-for-byte.
  - `inRoomMoves`: split into `liveRunning(card)` (running rows, Look up) and `liveTools(pane)` (Room moves, Phones can, Quiz); delete the remainder.
  - `tablesControls`, `photoControls`: start forms move to `liveTools` with `<label>` and `PC.stepper`; running parts render inside the running rows' disclosures.
  - `checklist`, `paintChecklist`: become the Before you start card, with `keepBox` folded in as a switch row.
  - `endLive`, `recapCard`, Recap toggle: move to a new `wrapUp(pane)`; the bar's End arms through the existing `confirmLive`.
  - `drawTop`: in-person step words, the code button (`F.draw({ code })`), no projector words in the stage line.
  - `stepNow`, `next`, `back`: Wrap up flag (`wrapping`, kept in sessionStorage per room code, cleared by Back and `runPart`), quiz steps in the bar.
  - `runPart`: send `{ t: 'code', on: false }` when `room.codeUp`.
  - `planNow`: `window: true` and the leave confirm for in-person.
  - `drawTools`: when in person and host, `liveTools(pane)` above the tiles, under the heading "Put up something unplanned".
  - `drawPeople`: the nickname list (from `QuizView`).
  - `drawNow` and `drawTop` change signatures: add `room.codeUp` and `wrapping` (the redraw lesson in the in-room skill).
  - A key handler on the controls window only: PageDown, Right arrow, and Space press the bar; PageUp and Left arrow press Back; never while a field has focus. Presentation clickers send these keys.
  - Root class `is-live-lead` on the frame's shell while in person and host.
- **assets/part-card-lib.js**: `liveFacts(room, ctx)` (section 6); `liveStepWords(at, count, kind, o)`; `nextButton` with a `live` option for "kind: title" and the counts; `liveActions(kind, st)` (section 6 table); `runOfShow` peek words for the next row.
- **assets/part-card.js**: `mount(box, { live: true })` adds the Now card (`pc-now`: facts, meter, running rows, content box, actions) and the More for this part disclosure; `runOfShow` 52 px rows. The existing sections stay for Meet and Zoom.
- **assets/panel-frame.js**: `draw({ code: { on, go } })` draws the code button at the end of the sub row; absent, nothing changes.
- **assets/panel-controls.js**: ICONS for "Show the code" and "Hide the code" (`qr-code`), "Wrap up" (`chart-bar`), "Make groups" (`squares-four`), "Ask for photos" (`image`), "Start" (`play`), "End Live presentation" (`stop-circle`), "Save answers to my Drive" (`cloud-arrow-up`), "End early" (`stop-circle`); a `switchRow({ icon, label, on, onChange })` with `role="switch"` and `aria-checked`.
- **assets/quiz-view.js**: `settings` draws switch rows for Tools; `leaderCard` no longer draws the primary step (the bar does) and draws the other tonal; `nickList(box, ctx)` for People.
- **assets/room-lib.js**: the in-person branch of `nextStep` (section 3); the projector's `code` view.
- **tools/rooms/room-logic.js**: the `code` message, `HOST_ONLY`, `publicRoom` for host and projector, cleared by `end`; saved with the room.
- **stage/index.html, assets/addon-stage.js, assets/projector.css**: the code view (section 4).
- **assets/icons.svg**: Phosphor's `qr-code`, in the sprite's weight.
- **assets/site.css**: one block under `.p2-panel.is-live-lead`: controls and rows `min-height: 48px`, the bar 56 px with `env(safe-area-inset-bottom)`, fields at 16 px text, 8 px gaps, `:active` looks, hover only under `(hover: hover)`; at 900 px and wider, two columns (the tab on the left, the run of show on the right, full, sticky), the bar under the left column.
- Restamp every changed asset with the stamp tool; the hook fails otherwise.
- **Template** (same session, per PROVENANCE): the in-room-presenting skill, "The leader's first run": the path, the one button, start in Tools and run in Session, Show the code.

---

## 9. Build order (small steps, each committed with its test green)

1. DESIGN-KIT.md amendment (section 8, first bullet).
2. Pure functions and their unit tests: `liveFacts`, `liveStepWords`, `liveActions`, `nextButton` live words, the in-person `nextStep` branch. No UI yet.
3. Show the code on the Worker and projector: message, state, hibernation, projector view, phone unchanged. Screenshot the projector at 1920 by 1080 and 1280 by 720.
4. Frame: step line and code button (`panel-frame.js`, `drawTop`).
5. Session: the Now card, actions, More for this part; stop calling `inRoomMoves`.
6. The bar: quiz steps, Wrap up, End in the bar; `leaderCard` loses its primary.
7. Tools: Room moves with labels and steppers, Phones can, Quiz switch rows; running rows on Session.
8. People: nickname list.
9. Before you start card with the record switch; Wrap up with the recap.
10. Run of show: windowed, peek, leave confirm.
11. CSS block, touch test, wide layout, keyboard.
12. Screenshots, a real run (section 10), then the template skill.

---

## 10. Checks the builder runs

- **New** `tools/test/in-room-leader-design.test.mjs` on `fixtures/open-room-harness.mjs` with `fixtures/all-parts-plan.json` and the rooms Worker harness, pressing the bar from Before you start through Wrap up to the end:
  - the header's words, the bar's label and second line, and the Now card's two facts at every step match sections 3 and 5;
  - exactly one `.ctl-primary` at every step, on each tab;
  - at most ten controls above the run of show and at most three Now actions at every step (L5);
  - every field drawn for a live host on Session and Tools has a visible `<label>` (L6); negative control: a field with a placeholder only fails;
  - a fresh room's Session tab draws none of the Tools moves; turning each on draws its running row and turning it off removes it, with no reload (L4);
  - Show the code: the controls send `code`, the label flips with no reload, the projector's view becomes `code` with the short code and link, a phone's drawn DOM is identical before and after, `runPart` clears it, a fresh Room on the same storage keeps it (hibernation pattern of `in-room-quiz.test.mjs`), `end` clears it; negative controls: an attendee's `code` is refused, a Meet room's `code` is refused.
  - Meet and Zoom unchanged: the same harness without `inperson` draws no Now card, no code button, no `is-live-lead` class, and today's controls.
- **Update** `in-room-run-of-show.test.mjs`: its bar labels (Start, Lock answers, Wrap up, End Live presentation) and that driving the whole fixture still reaches the end with nothing leaked (`LEAK`).
- **Update** `touch-targets.test.mjs`: read the `.is-live-lead` block; fail under 48 px tall, 8 px gap, 16 px field text; negative control: a 36 px button.
- **Keep green:** `in-room*.test.mjs`, `one-card-one-button.test.mjs`, `one-primary.test.mjs`, `panel-controls.test.mjs` (every new label has an icon), `projector-reading.test.mjs`, `test_us_english.py` in the template if copy is upstreamed.
- **Pictures:** add a leader mode to `tools/inroom-parts-shots.mjs` (it already presses the real controls through the 24 parts): the controls at 390 by 844 and 768 by 1024 for states A to J and the Tools tab, plus the projector's code view, written as contact sheets. Open each and look before calling a step done; compare against section 11's mockups.
- **Real devices** (the in-room skill's test list): the iPhone paired as leader at 390, one thumb: Start through Wrap up of the fixture, Show the code twice, a quiz from Lock to Show the answer, Look up and Phones back, a neighbor round from Tools, End with two presses; the Mac controls window at 1280 wide with a clicker or PageDown; the projector window reading the code from across the room; a phone scanning the projector's QR.

---

## 11. Mockups (static, not the site's CSS; rendered in headless Chrome and checked)

- `/private/tmp/claude-501/s/100809360458/scratchpad/design/sheet.png`: five phone screens at 390 by 844: Before you start, Timer part, a question collecting answers, the Tools tab, and Wrap up armed.
- `/private/tmp/claude-501/s/100809360458/scratchpad/design/projector-code.png`: the projector's code view at 1920 by 1080.
- Source: `/private/tmp/claude-501/s/100809360458/scratchpad/design/build.py` (the scratchpad may be cleared; the builder's own screenshots replace these).

What looking at them changed: the run of show's next row must not be filled (it read as a second primary in the first render; it is marked by its number's ring and its peek line only); result bars need a minimum width so a count of 1 stays readable; "Start: Instructions: Instructions" read as a stutter, hence the rule that a title equal to its kind word is said once.

---

## 12. The learning-orientation test

- **Should it exist?** Yes: the leader cannot run the room if they cannot tell what the room is doing. The redesign adds one control (Show the code) and moves the rest.
- **Who does it touch?** The leader, and through them every person in the room: a leader who knows what the phones show stops reading the controls and looks at people.
- **Deepen understanding:** the path says where the session is and what Next will bring, so the leader can pace the room's thinking; the count in the bar asks them to judge whether to wait for answers.
- **Invite participation:** Look up and Turn to your neighbor stay one press or one tab away on every part; the quiz bar puts Ask again first when the room is split, as QUIZ-DESIGN chose.
- **Human agency:** nothing advances by itself; the bar proposes, the leader presses.
- **Clarity over cleverness:** one bar, one card, three tabs that already exist; no new modes except Wrap up, which is a step on the same path.

---

## 13. Questions for Ben

1. **The code on the projector between presses.** (a) Only on the welcome and when the leader presses Show the code (recommended: the projector stays calm, and latecomers are a press away); (b) a small code in a corner of every part; (c) a small corner code for the first ten minutes only.
2. **Show the code and Next.** (a) Next or picking another part puts the code away (recommended: a forgotten code never covers the next part); (b) it stays until Hide the code.
3. **The end of the path.** (a) A Wrap up step after the last part, with the recap and End in the bar (recommended: the end is the last step, and End early in the ⋮ menu reaches it from anywhere); (b) End and Recap as buttons on the Session tab of every part, as today.

## Decisions by Ben, December 13, 2026

1. The projector shows the join code and QR large on the welcome screen and whenever the leader presses Show the code; no small corner code during the session.
2. Pressing Next puts the code away.
3. Recap and End live in a final Wrap up step; End takes two presses.
