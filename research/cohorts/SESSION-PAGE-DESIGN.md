# Planning one session: the session page, redesigned

Ben, December 14, 2026, of `/session/?c=nosilos-minerva-university&s=1`:
"This is a bizarre/broken interface for planning a cohort session". Written
by the designer; nothing is built. Read with PAGES.md, JOURNEYS.md (L5, S1),
DESIGN-KIT.md, SESSION-DESIGN.md, PLAN-DESIGN.md, and GOOGLE-COHORT-DESIGN.md
Part B. SESSION-DESIGN.md is amended first (step 0), then the page.

## What is wrong, and why (measured)

1. **The giant white panel is a regression, not a design.** The design audit
   of December 8 (commit `5d285405d`, "one system underneath every page")
   merged three `.plan-board` rules into one in `assets/site.css` (line
   2963). One was the session page's list of parts (`show-builder.js` line
   49, `el('ol', 'plan-board')`); the other two were /plan/'s Draw together
   frame (`plan.js` line 995, a white 16:10 whiteboard). Since then the
   session's list is a white, 16:10, fixed-height box with `overflow: hidden`.
   Rendered offline from the real stylesheet in dark theme at 1280 wide, it
   is exactly what Ben saw: a 1100 by 690 white box, and the "Add a part"
   card's `color: var(--ink)` (pale in dark theme) on white, about 1.1 to 1.
   A plan with more than six parts is also cut off at the box's edge.
2. **A custom cohort's empty plan has no first step.** `drawBoard` offers
   "Start from the course's plan" and "Start from the five parts" only when
   `cohort.schedule !== 'custom'`, and "Copy session N's run of show" only
   when an earlier session has parts. Session 1 of a custom cohort gets
   nothing but the dashed card.
3. **The header holds three unrelated controls in three places.** "Change"
   is inserted after the `h1` by `drawEdits`; the poll is a button glued to
   the status text in `[data-when]`; "Add a survey" is in `[data-actions]`
   beside Join the call. "Planned" and "No date" say the same thing twice.
4. **"Before the next session" is mislabeled.** It saves `sessions.scope`,
   which is this session's one-line challenge: the `lead` under this
   session's title and the line This week shows (`cohort.js` 894). The
   label, the place (under the plan), and the meaning disagree.
5. **"Run it in any call / Save to my Drive" hides what it does.** It turns
   the scenes into a `.humanshaped` file (`SessionPlan.fromScenes`) and
   writes a new file every press (the returned id is thrown away). Meet does
   not need it: the add-on opens a cohort's session by itself in that
   session's own call (`addon.js` 350, by `meet_url`) and in any other call
   through Run another session (`call_runs`). Zoom and Live presentation
   read only Drive files, so for them the copy is the only way.

## The page, leader's view

```
Leading > #NoSilos > Sessions
Session 1: What does it mean to ensure #NoSilos?          [Change this session]
(o) Not decided yet    [Poll for a time]
Why silos form, and what we can do about them this month.
(1) (2) (3) (4)

Plan   Before   After
-----------------------------------------------------------------------
Run of show                                             35 of 60 min
[======|====|==========|=====|.................]
 0:00  [#] Welcome and why we are here       Slides       6 min  :: ...
 0:06  [?] Where do silos show up for you?   Question     5 min  :: ...
 0:11  [&] Map one handoff                   In groups   15 min  :: ...
 0:26  [/] What will you try?                Writing      9 min  :: ...
[ + Add a part ]

Run it
[Meet]  Google Meet           Opens in the session's call   [Join the call]
[Zoom]  Zoom, Live presentation   From a copy in your Drive [Make a Drive copy]
```

Empty, the Plan view is "No parts yet" and one filled button, Add the
first part, above Run it, and nothing else.

### 1. The header

Kit order (DESIGN-KIT.md, Page header): crumbs, `h1`, one status line,
the challenge, actions, the session row.

- **One title.** The `h1` is `CohortLib.sessionTitle`. Nothing is inserted
  after it.
- **One date status component**, `UI.status`, then at most one action:

| State | Status (icon, words) | Leader's action | Learner's action |
|---|---|---|---|
| No date, no poll | circle-dashed, Not decided yet | Poll for a time | none |
| Poll open, no answers | circle-dashed, Poll open | Open the poll | Answer the poll (if not answered) |
| Poll open, answers | circle-dashed, Poll open, then `UI.count(n, 'answer')` | Choose a time | Answer the poll, or nothing once answered |
| Dated, before | the session status (Planned or Ready), then the date on the reader's clock | none | none |
| Live, finished, on your own | Live now, Finished, On your own, then the date | none | none |

  "No date" and the duplicate "Planned" go. A count is never zero (kit: absent
  instead). Actions are `btn-secondary small`, except a learner's Answer the
  poll, which is the learner's one filled button while the poll waits on them.
- **The header's action group** (right at 1280, under the status at 390):
  Join the call, Last session, and for leaders **Change this session**
  (pencil-simple icon, secondary). Join the call is filled only from 15
  minutes before the start to the end (status Ready or Live now); before
  that it is secondary, so the plan's own filled button is the only one in
  view while a leader plans (SESSION-DESIGN.md rule 4).
- **Change this session** opens a native `<dialog>` named "Change this
  session" holding what the inline form holds today, in this order: Title;
  **In a sentence** (`sessions.scope`, moved here from the Plan view, with
  the `cohort` visibility marker beside the label); When (Not decided yet /
  On this date); the No call switch; Save and Cancel; and Delete this
  session as the dialog's last row, `btn-danger`, through `DeleteFlow` as
  now. `?edit=1` opens the dialog. The hint "A new title is emailed to
  everyone invited" stays: it is a fact a leader cannot discover by looking.
- **Add a survey leaves the header** for After (section 4). It is feedback on
  a session that happened, and an optional one (DECISIONS.md, December 14).

### 2. The plan: a readable run of show

The list becomes rows, the same shape as /plan/'s run of show (`plan.js`
`drawRail`, `row`), drawn by `ShowBuilder` with the cohort's scenes. Each row:

- the start time (`ShowLib.startTimes`), the kind's icon in its family color,
  the part's name (wraps, never cut), the kind's name, and its minutes;
- at 600 wide and up, a small picture of its stage (the existing
  `preview(s)`, 96 by 60) between the icon and the name, so SESSION-DESIGN
  rule 3 ("show the thing") still holds without a wall of cards;
- for leaders, a drag grip (`dots-six-vertical`) and a menu
  (`dots-three`, 44 by 44) with Move up, Move down, and Delete this part.
  Drag, Alt with an arrow, and the menu all call the existing `move()` and
  `remove()`. Touch has no HTML drag, so the menu is the touch path.
- the whole row (but the grip and menu) is the link to the part's own page,
  `?t=plan&part=<id>`, as today. The part page, its form, and the slide
  studio are unchanged (`drawPart`, `form`, `SlideStudio.mount`).

Above the rows: the heading **Run of show** with `ShowLib.fitText` at its
right ("35 of 60 min", red family when over), then the hour bar
(`.plan-hour`, unchanged). Below the rows: **Add a part**, a full-width
`btn-secondary` with the plus icon, 48 tall.

**Add a part opens a picker**, the /plan/ menu's component (`.plan-menu`,
`.plan-menu-item`: icon, name, and one line of what happens), listing the
eight kinds a cohort session stores (`ShowLib.KINDS`), named as the panel
and the lexicon name them:

| Kind key | Name in the picker and on rows | Icon | Line (from ShowLib.KINDS `what`) |
|---|---|---|---|
| talk | Slides | squares-four | You present, and everyone sees your slides. |
| question | Question | chats-circle | Everyone answers, and you show the answers when you choose. |
| design | Draw together | pencil-simple-line | The shared board on the main stage, blank or from a template. |
| rooms | In groups | users-three | Everyone goes to a group's room for a set time. |
| presenter | Showing work | presentation | Each person in turn shows their work. |
| reflection | Writing | pencil-simple | One closing question each person writes to. |
| video | Video | play | Everyone watches one video together. |
| break | Break | clock | A pause, with the clock on the main stage. |

Under a rule at the menu's end, the starters that exist today, as menu items
with the `copy` icon: **Copy session N's plan** (when `ShowLib.copySource`
finds one), and for a course cohort **Start from the course's plan** and
**Start from the five parts**. Choosing a kind runs the existing `addPart`,
which opens the new part's own page.

**The empty state** is `UI.empty('No parts yet', button)` with one filled
button, **Add the first part**, which opens the same picker. No box, no
stage, no dashed card. While loading, the kit's skeleton; on a load error,
`U.empty` is not used (kit), the error line and Try again are.

### 3. How a plan reaches Meet, Zoom, and a room

One section under the run of show, **Run it** (`h2`), as two `UI.row`s.
Every caption below is a fact a leader cannot discover by looking.

| Row | Meta line | Action |
|---|---|---|
| Google Meet logo, **Google Meet** | Opens in the session's call. With no call yet: No call until a time is chosen. | Join the call, when the session has one (secondary here; the header's copy follows its own rule). |
| Zoom and audience icons, **Zoom, Live presentation** | From a copy in your Drive. | **Make a Drive copy**; once made, **Open the copy** and **Update the copy**, with `UI.status('file', 'saved')` and the time it was made. |

- **Make a Drive copy** does what Save to my Drive does today (fromScenes,
  deck pictures, `MyDrive.put`) and keeps the returned file id in this
  browser (`localStorage['hs-session-copy:' + session.id] = { id, at }`),
  so the next press is **Update the copy**, which calls `MyDrive.put` with
  that id instead of making another file. $0, no migration.
- **Open the copy** opens `/plan/?file=<id>` in a new tab, where Run in
  Google Meet, Run in Zoom, and Live presentation already live. The
  session page grows no second set of run buttons (PAGES.md rule 3).
- The copy is one way. The row says so only through its name ("a copy")
  and Update the copy; no paragraph. Edits made in /plan/ stay in the file,
  and Update the copy replaces them (Drive keeps the old version in its
  history).
- In any other Meet call, a leader opens Human Shaped and chooses this
  session from Run another session. That is the panel's own path and is not
  repeated here.

### 4. Before and After

Each field a leader writes has its label and, beside it, the visibility
marker (kit, Field: "who will see the answer is a visibility marker beside
the label"), drawn as a `.ui-field-head` row: the label at the start, the
marker at the end. No marker sits inside a hint any more.

**Before** (what the cohort reads and does ahead of this session):

| Field | Store | Marker |
|---|---|---|
| Before this session | `sessions.before` | Your cohort |
| Readings and materials (edit rows) | `sessions.readings` | Your cohort |
| What it practices (checks) | `sessions.outcomes` | Your cohort |
| Questions before it (as today) | `sessions.prep_questions` | Your cohort |
| Workbooks (as today) | `workbooks` | Your cohort |

Order on the view: the leader's own words and readings, then the questions
and who has answered, then workbooks. One Save for the text form (kit).

**After** (what came of it, and what it asks of people next):

1. **After this session**, `sessions.after`, marker Your cohort. This is
   the one place a leader writes what to do before the next session; the
   old "Before the next session" form on Plan is gone (its field was
   `scope`, now In a sentence in the Change dialog).
2. **Survey** (leaders), one row: no survey, Add a survey (secondary);
   a draft, `UI.status('survey', 'draft')` and Open the survey; open or
   closed, its status and Read the answers. Marker on the row:
   Leaders, without your name (the survey's own rule).
3. What happened, Boards, Rooms, Moments, as today.
4. **Answers and what I heard** (leaders): the section heading carries the
   Only leaders marker (replacing the bare `ui-meta-line`), the What I heard
   field carries Your cohort, and its hint stays ("Shown as people arrive
   next session").
5. Recording link, folded, as today.

### 5. Themes, contrast, size

- No light surface inside a dark page. Rows, the picker, and the empty
  state use page tokens (`--surface`, `--ink`, `--muted`, `--edge`). Only a
  stage picture keeps the stage's own colors, small and framed
  (SESSION-DESIGN.md rule 11).
- Text and icons at least 4.5 to 1 against their own background in both
  themes; the family color is a 4px bar at the row's start, never the text.
- Every control at least 44 by 44: row (min-height 56), grip, menu, Add a
  part (48), picker items (56), the dialog's buttons.
- 390 wide: the header's actions wrap under the status line; a row is
  icon, then the name over a meta line ("0:06 · Slides · 6 min"), then the
  menu; no stage picture, no grip (the menu moves parts).

### 6. The learner's view of the same page

- Header: the title, the date status (with Answer the poll when it waits on
  them), the challenge line, Join the call (filled only in its window),
  Last session. No Change, no poll management, no survey button.
- Tabs: Before, Plan, After, as today (Before first). **Plan is hidden for
  a learner while it has no parts**, so a learner never meets an empty
  planning surface.
- Plan: the same rows, read-only: no grip, no menu, no Add a part, no Run
  it section. A row opens its part's own page, slides drawn with no tools
  and no notes (as today).
- After: After this session, and Answer the survey as a row with its
  status when a survey for this session is open to them.

## Changes, by file and function

**Docs first (step 0).**
- `SESSION-DESIGN.md`: replace The shape's diagram with the one above; rule
  3 becomes "a part is a row with a picture of its stage where there is
  room"; add "Run it" and "The header" sections from this file; add rule
  13, "Join the call is filled only from 15 minutes before to the end".
- `PAGES.md`, `/session/` row: "a leader adds a survey on After".
- `DESIGN-KIT.md`: lexicon row for the cohort plan's kind names (Slides,
  Draw together, Writing, Showing work, In groups, Break, Video, Question);
  Status registry rows for `date`.
- `DECISIONS.md`: "A cohort session runs in Meet by itself; Zoom and a Live
  presentation run a Drive copy" (Why: Ben's words; How: section 3).

**`assets/site.css`**
- Split the merged rule: `.plan-board` goes back to the list it was before
  December 8 (grid, gap, no height, no background), then is replaced in
  step 3 by `.run-rows`. /plan/'s frame becomes `.plan-drawing` with the
  white, 16:10, fixed-height declarations.
- New: `.run-rows`, `.run-row` (and `-time`, `-icon`, `-pic`, `-text`,
  `-meta`, `-grip`, `-menu`), `.run-add`, `.ui-field-head`, `.session-run`.
- Remove: `.part-new-open`, `.part-new-menu`, `.session-rename-open`.

**`assets/plan.js`**: `el('div', 'plan-board')` at line 995 becomes
`'plan-drawing'`. Nothing else.

**`assets/show-lib.js`**: `KINDS` gains `icon` and `fam`, and `name` becomes
the picker's names (Slides, Draw together, Writing, Showing work). Its
`what` lines are shortened to the table's.

**`assets/show-builder.js`**
- `PLAIN` is removed; `plain(k)` reads `ShowLib.kind(k).name`.
- `drawBoard`: the `Run of show` heading with `fitText`, the hour bar, then
  `rows()`; empty and editable, `UI.empty('No parts yet', addFirst)`; the
  starters move into the picker.
- `card(s, i, at)` becomes `runRow(s, i, at)` (section 2); `preview(s)` is
  reused for the 96 by 60 picture.
- `adder()` becomes `addButton()` plus `openPicker(anchor)`, a port of
  `plan.js` `openAdd` (same classes, Escape and outside-click close).
- `rowMenu(s, i)`: Move up, Move down, Delete this part, calling `move`
  and `remove`. `drawPart`, `form`, `addPart`, `move`, `remove`,
  `startPlan`, `startDefault`, and `copyFrom` are unchanged.

**`assets/ui.js`**: `STATUS.date = { undecided: ['waiting', 'Not decided
yet'], polling: ['waiting', 'Poll open'] }`; `UI.fieldHead(label, audience,
forId)`.

**`assets/cohort-lib.js`**: `whenState(session, cohort, poll, now, leading,
answered)` returns `{ status: [thing, state], text, action: { label, href,
filled } | null }`, the table in section 1, so it is tested without a page.

**`session/index.html`**
- Header: `[data-when]` holds only the status and its action;
  `[data-actions]` holds Join the call, Last session, and Change this
  session; a `<dialog data-change>` holds the moved `[data-title-form]`
  with the new In a sentence field.
- Plan view: `[data-plan-drive]` becomes `<section class="session-run"
  data-run>` with `h2` Run it and two rows; `[data-next-form]` is deleted.
- Before and After: each field's `<label>` with `span.hint > data-vis`
  becomes a `.ui-field-head`; After gains `<div data-survey-row>`.

**`assets/session.js`**
- `draw`: date line from `CohortLib.whenState`; the survey block moves out;
  Join the call's class from the state.
- `drawEdits`: no button after the `h1`; Change this session opens the
  dialog; `scope` saves from the dialog; the `next` form handler is gone.
- `drawPlanDrive` becomes `drawRun(cohort, session, leading)`: the two
  rows, the remembered copy id, and Make, Update, and Open the copy.
- New `drawSurveyRow(session, leading)` on After (the query moved from
  `draw`), for leaders and learners.
- `drawViews`: Plan is not added for a learner when the session has no
  scenes (count from the scenes query `bringReady` already runs).

## Build order (each step ships and is looked at alone)

0. The doc changes above.
1. **The regression**: split `.plan-board` into the list and `.plan-drawing`
   (site.css, plan.js 995). Look at the session page and /plan/'s Draw
   together part, both themes. This alone removes the white box.
2. **Kind names and icons** in `ShowLib.KINDS`; `plain()` reads them.
3. **Add a part**: `addButton`, `openPicker`, the starters in the picker,
   and the empty state with Add the first part.
4. **Rows**: `runRow`, `rowMenu`, the Run of show heading. Drag, Alt arrows,
   and the menu all move parts.
5. **Header**: `whenState`, the date status and its action, Change this
   session in a dialog, In a sentence, Join the call's filled window.
6. **Run it**: `drawRun`, the remembered copy, Open the copy into /plan/.
7. **After**: the survey row; Before and After field heads.
8. **Learner view**: Plan hidden while empty; Answer the poll and Answer
   the survey.

## Tests

**Library** (`node --test`):
- `tools/test/session-when.test.mjs`: every row of section 1's table, for
  a leader and a learner, including a count of zero (absent), a poll the
  learner answered, a session on your own, and Join the call filled exactly
  from 15 minutes before to the end.
- `tools/test/show-lib.test.mjs` (extend): every `KINDS` entry has a name,
  icon, family, and a `what` of one sentence; names match the lexicon row.
- `tools/test/session-plan.test.mjs` (extend): `fromScenes` output for a
  plan with every kind is unchanged by the renames.

**Markup** (`tools/test/session-page-markup.test.mjs`, new):
- `session/index.html` has no `Save to my Drive`, no `data-next-form`, no
  `Before the next session`, and one `dialog[data-change]`.
- No `<label>` on the page puts `data-vis` inside `.hint`.
- `site.css` has exactly one rule for `.plan-board`-like list selectors and
  none with `background: var(--white)` outside `.plan-drawing` and stage
  pictures (the class-collision guard, with a negative control: the test
  fails on the merged rule from `5d285405d`).
- `session.js` inserts nothing after `[data-title]`.

**Pictures** (`tools/test/fixtures/session-render.mjs`, new, headless
Chrome with `fixtures/fake-hub.js` extended by a custom cohort): a leader
and a learner, each on Session 1 with no date, an open poll with 0 and with
3 answers, and with 0 and 5 parts; at 390 and 1280 wide; light and dark.
Thirty-two PNGs, each opened and looked at before a step is called done.
The script also fails when, inside `.session-page`:
- any element's computed background is lighter than the page background
  by more than 40 percent luminance in dark theme (stage pictures excepted);
- any text's contrast against its background is under 4.5 to 1;
- any button, link styled as a button, or `summary` is under 44 by 44;
- more than one `.btn-primary` is visible in the viewport;
- the document is wider than the window (no sideways scroll at 390).

## Questions for Ben

1. **Where does a session's survey get added?**
   A. On After, as a row with its status (recommended: it asks about a
   session that happened, and the header keeps only the date and the call).
   B. In the header, as now, beside Join the call.
   C. Only inside Change this session.
2. **How does a cohort session reach Zoom and a Live presentation?**
   A. Make a Drive copy, then Open the copy in Build a session, where Run
   in Zoom and Live presentation already are; Meet needs no copy
   (recommended: one way, no second set of run buttons).
   B. Keep "Save to my Drive", with a sentence saying what it is for.
   C. Put Run in Zoom and Live presentation on the session page itself,
   which means porting both launches from /plan/.
3. **Which parts can a cohort session have?**
   A. The eight it stores today, named as the panel names them (Slides,
   Question, Draw together, In groups, Showing work, Writing, Video, Break)
   (recommended: no migration, every one already runs in the add-on).
   B. All eleven of Build a session's, adding Website, Interactive model,
   Propose and vote, Instructions, and Workbook as cohort scene kinds,
   which needs a migration and the cohort panel's support for each.
   C. The eight now, and B as its own later piece of work.

## Decisions by Ben, December 14, 2026

1. A session survey is added from the After tab.
2. Zoom and Live presentation reach a cohort session through a Drive copy made once, then updated and opened (Meet needs no copy).
3. PARITY OF PARTS, overriding the design's recommendation: a cohort session offers every part kind a Drive session offers, and building it is no worse an experience. Ben: "I don't know why we would have different components available for Drive sessions vs. Cohort sessions. They may be saved in different places (Drive vs. GitHub), but there should be no fewer parts that you have access to or a worse experience for building the sessions if you are using the sessions from your cohort or from drive." The storage of cohort sessions (scenes rows) must therefore be extended (a migration, to be reviewed by the coordinator and applied by hand) so every kind /plan/ can make is stored, read by the Meet add-on, Zoom app, and Live presentation, and edited with the same part editors.
Ben also asked (separately, already built): a member joining by the invitation link lands on the open poll, and your own course shows no required checklist.
