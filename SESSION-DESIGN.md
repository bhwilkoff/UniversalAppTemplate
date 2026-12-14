# The session page's design

Binding for `/session/`, like DESIGN-KIT.md and ADDON-DESIGN.md. Fix this file first, then the page.

Ben, November 6, 2026: "Ideally, I'd like it to be easy to navigate, well designed with strong design language and interface elements, and I'd like it to be visual. Right now the slides are being edited as plain text, but they should render and be editable as a WYSIWYG experience."

The page prepares a session and holds what came of it. A session is run only in the add-on (DECISIONS.md), so nothing here is a live control.

## The shape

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

| View | Holds |
|---|---|
| Before | A learner: what the session practices, the questions to answer, the session's workbooks, its words and readings, the exchange to reply to, and what to bring. A leader: who has answered, each answer, and the questions themselves, which they add, change, and remove here. |
| Plan | The hour as a bar, then every part as a picture of its main stage, in order. |
| A part | Its own address. Slides fill the page; any other kind shows its stage and its few fields. |
| Recording | The recording. Appears once there is one. |
| After | What the session asks of people afterward (sessions.after), which its leaders write here and everyone reads. What happened: how the session moved and what was kept, by person, which is never a list of who attended (a learner sees only what was kept about them). Boards: each part's board, by the part's name, once the session has started, for everyone in the cohort (Ben, December 5, 2026: "Each part its own board"; ADDON-DESIGN.md, Board templates, rule 5); a board nothing was saved on is left out. A leader also finds answers, what they heard, the recording's link, and Rooms (The rooms afterward). |

There is no Details view (Ben, November 6, 2026: "It seems like all of that is left over from previous iterations"). A leader renames a session on its title, and writes what comes before the next session under the plan. Before also shows the session's individual workbooks, each person answering their own as they go and a leader reading everyone's (group workbooks are answered by each breakout room in the add-on), and the session's own words before it and its readings and materials, for everyone, when it has them (sessions.before and sessions.readings, which a course brought from Course Builder fills). In a cohort with sessions you set (cohorts.schedule = custom), the title's Change also sets the session's date and time, in the cohort's time zone, and holds Remove this session, which the database refuses once anyone's answers, posts, or recording are in it.

The page opens where the person is needed: a leader on Plan, a learner on Before, and anyone on Recording once it exists.

## The default hour

A session with no plan of its own, and the plan that **Start from the five parts** adds on Plan, is the five-part hour the site teaches on /meet/#show and in the leader's guide (Ben, December 8, 2026; DECISIONS.md, "The default session is the five-part hour"). Built for 60 minutes and scaled to the cohort's own length, with no break:

| Part | Minutes in 60 | Kind |
|---|---|---|
| Your plans from last week | 6 | Talk |
| One lesson from the method | 8 | Talk |
| Try each app | 30 | Showing work, the whole call with the queue |
| Plan your next week | 10 | Writing |
| Your questions | 6 | Question |

The course's plan for a week (Start from the course's plan) fills the same five parts with that week's words: what each builder shows in Try each app and what the leader watches for, and the week's first question in Your questions. A leader with groups of three makes Try each app In groups; nothing else changes.

## The slide studio

A part's slides are edited on the slide itself. Redesigned November 30, 2026 (Ben: "It should look like a highly polished presentation editor and text, icons, and other elements should be well chosen and not just there because we need the functionality"), after Keynote, Google Slides, Pitch, Beautiful.ai, Gamma, iA Presenter, and Notion, and measured in a real call: Meet's stage beside one video tile is about 765 by 430.

```
+--------------------------------------------------------------+
| < 2 of 13 >  [+ New slide] copy trash | undo redo  Slide|Text  > Done |
+------+-----------------------------------+-------------------+
| film | the slide, drawn as it will show  | How it moves      |
| (a   | (a kinetic slide moving)          |  [picture] Change |
| page |-----------------------------------| The two sides     |
| only)| Step [==][==][  ][  ]       All   | Points       3 of 8|
|      | Spoken words (only leaders)       |  :: 1 words  [pic] ...|
|      |                                   |  + Add a point    |
+------+-----------------------------------+-------------------+
```

- One toolbar. Routine actions are icons with their names as tooltips; New slide, Play, and Done keep their words. Where there is no room for the film (Meet's stage), the slides open from "2 of 13" as a grid of thumbnails.
- Click any words and type over them, in place, at their real size. Enter adds the next point; Backspace on an empty line removes it.
- The renderer always draws the slide, a kinetic slide in motion, and the editor only sits on top of it, so what a leader sees is what the stage shows. Under a kinetic slide a bar of its steps shows any moment of it.
- The inspector reads the same on every slide: sections, each a name then its controls. A plain slide has Layout (Kinetic is one of its tiles), Icon, and Add to this slide. A kinetic slide has How it moves (a card that opens every kind as a picture, in two groups, Plain slide first), The two sides where its kind names them, and its points.
- A point is a row: a drag grip, its number, its words (or its two halves), a picture slot where the kind draws pictures, and a menu (move up or down, indent for causes, remove the picture, delete). Rows wrap to show every word. Choosing a row shows its step on the slide. Pressing a point on the stage opens the studio with the cursor in that point's row.
- On a Four corners slide each idea's pin has a handle on the slide itself: drag it to any spot, or focus it and use the arrow keys (1 step; with Shift, 10). Its "across, up" shows while it moves and is written into the idea's row when it lands (Ben, November 30, 2026: "should be able to be dragged around to get a precise spot on the slide").
- Spoken words sit under the slide, apart from what is on it, marked as only leaders see them.
- The deck stays text underneath, in the same format. Slide or Text is always one press away, and nothing a leader can write there is lost here.
- A table's cells and a diagram's labels are typed on the slide too: Tab and Enter move between cells, and Tab past the last cell adds a row.
- Everything saves itself. Undo walks back every change.
- One component on every surface: container queries fit it to Meet's stage and to a page. Look at it with `tools/motion/frame.html` (the stage's size) and `tools/motion/studio.html` (a page) in a real browser before it ships.
- A learner sees the same slides, with no tools and no notes.

## Feedback on a moment

Forum lets an instructor assess contributions after class; the learner-centered version is a leader's own words to one person about one thing they did (research/sessions-loop/R1-forum-parity.md, B4). December 4, 2026.

```
Moments                         [Ada Lovelace v]   Them and leaders
Answer  Who is it for?
        My sister, who swaps seeds every spring
        +------------------------------------------+
        | Shared                                   |
        | You named a person, not a market. Ask    |
        | her to try it before Friday.             |
        | Ada's reply                              |
        | I will, and I will bring what she says.  |
        +------------------------------------------+
        Feedback
Workbook  Why does it matter to her?
          She has no way to find the swaps near her
          Feedback
Build shown  The new list
Saved model  Praise or Yell
```

- A moment is one of a learner's own answers to a question, one of their own workbook answers, a build they showed, a model they saved, or a second of the recording. Ben, December 4, 2026: "Each workbook answer is a moment." A room's shared workbook answer is no one learner's, so it is not a moment; feedback on it goes to the call or the cohort's conversation. A workbook answer can still change after a note is written, and the note keeps its words. A leader writes feedback on any of them: on After, under Moments, a person at a time, and on Recording, from that moment's row. The page works during a session too, so a leader can write while it runs; the add-on's panel never holds it, since it is for running the part (ADDON-DESIGN.md).
- Feedback is a leader's words, typed by that leader. Nothing writes it for them, and it is never a score, a grade, or a mark against an outcome; naming the outcome it practices is optional.
- It is a draft until the leader shares it, and shared feedback cannot be taken back (DECISIONS.md, "A session can be returned to moment by moment").
- The learner reads it beside the moment it is on: under Your moments on After, and in Feedback for you on Recording, and in their cohort's Your work. No other learner ever sees it. The kit's marker says who can: Them and leaders on a leader's view, You and your leaders on the learner's.
- Ben, December 4, 2026: "A learner's reply reaches the leader beside the note, on What waits for you, and through GitHub." Beside the note on After and Recording; on the home of the leader who wrote the note, one row per reply (their name, what the note is on, and Read it, which opens After at that note) until that leader opens it there; and in that leader's own private reminders repository, as a line that names the session and links to the note, never the reply's words, the way feedback reaches learners. A reply the leader has already opened sends no notice.
- The learner can reply once, in their own words, or not at all. A reply is not changed or taken back, like the feedback it answers (Ben, December 4, 2026: "One reply, fixed once sent"), so the exchange stays a short conversation about the moment and the next step, and longer talk goes to the call or the cohort's conversation.
- Nothing counts notes or replies, ranks people by them, or shows who has none.

## The rooms afterward

K1 row 19 (research/sessions-loop/K1-breakouts.md): Teams gives a per-room attendance report and Forum counts breakout minutes and talk time; ours keeps only what the rooms already left behind. December 4, 2026.

```
Rooms                                  Only leaders
Launched at 1:14 PM
+---------------------------------+ +---------------------------+
| Pricing                Recorded | | Onboarding  Not recorded  |
| Agree on one price for a seat   | | Human Shaped open in this room |
| Human Shaped open in this room  | | Mei                 9 min |
| Ana                      12 min | | Sam                 8 min |
| Kofi                      9 min | +---------------------------+
| Lee                             |
| Visited: Ben 3 min              |
| Kofi asked at 1:20 PM · Ben went · Answered |
| Marked to show  Their board     |
| [Pricing work] [Board]          |
+---------------------------------+
```

- On After, for leaders, once a session has had breakout rooms: each launch by when it started, and a card for each of its rooms. Having had rooms is what opens it, never the session's date, so a rerun, a test, or Run it in any call before the session's scheduled time shows its rooms too (real call, December 4, 2026: a session set for later had 27 launches and no Rooms at all).
- Many launches are a long list (universal-feature-states): the newest launch is open, and every earlier one is a folded line, *Launched at 1:14 PM, 3 rooms*, that opens its cards in place. Newest first, so the launch a leader just ran is the one in view. Each folded line is the same designed row as the panel's (ADDON-DESIGN.md, Controls in the panel, rule 17, `PanelControls.disclosure`): a leading icon, its words, and a chevron at its end that turns when it opens, never a bare triangle (final real-call recheck, December 4, 2026). The site page draws it with the panel's own call, so the two never differ.
- A cohort's leader is never one of a room's people, even when an earlier call put them in a room as a guest: their minutes there are a visit.
- A room's people are everyone put in it, and anyone moved out of it after time there; beside each, the minutes their Human Shaped was open in the room's call (a `session_events` row each minute names the room). Someone with no minutes kept shows their name alone, never marked absent, since Human Shaped may simply have been closed (say only what the site knows). The minutes' heading, *Human Shaped open in this room*, shows only on a card where at least one of those rows names that room, so a room nobody opened Human Shaped in never reads as if someone had: only that room's own rows count, never time in the main call (final real-call recheck, December 4, 2026: every card read *Add-on open* although nobody went into a room's call and the add-on was open only in the main call). *Check: `tools/test/rooms-report-lib.test.mjs`.* A leader who came by, or was dealt in, is a visit, apart from the room's people. Meet's own list of who was in the call is read live and never kept, so it is not here. This is who was put where, not a list of who attended.
- Never talk time, words, captions, or anything from a recording: rooms have no talk time, by decision (ADDON-DESIGN.md, breakouts rule 14), even a room that was recorded.
- Each call for a leader, as one line: who asked and when, which leader went, and Answered once a leader marked it done.
- What the room marked to show at the debrief (`groups.show_pick`), in the debrief's words.
- When the leader asked for the rooms to be recorded: Recorded, which opens the room's recording on Recording (only the cohort's leaders and that room's members can watch it), Recording declined, or Not recorded.
- What the room made, as links: each workbook it answered (on Before) and its board.
- A learner's own room, and a CSV, are not here yet.

## Rules

1. One view at a time. A view fits its purpose, and no view holds another's work.
2. Each part has its own address, and Back returns to the plan (one content type, one page).
3. Show the thing, not a description of it: a part is a row with a picture of its stage where there is room.
4. One filled button in view.
5. Role, state, and privacy show through the kit's shared pieces, never a caption.
6. No live controls, ever.
7. Designed at 375px first. The film strip lies across the top, and the side panel follows the slide.
8. Nothing here counts a learner's progress or compares people. A leader sees who answered, as names. Feedback is words to one person, never a score.
9. Every field, select, and button is the site's own (DESIGN-KIT.md), with nothing restyled here. Size comes from the kit's `.small`, color from its button classes.
10. A part saves itself, on purpose: this inverts the kit's rule that text saves with a button, because a slide edited in place has no moment to press Save.
11. Slides are always drawn in the stage's dark colors; the page around them follows light and dark.
12. **A session that has not happened yet links straight to the one before it** (F4d, December 9, 2026). Ben chose "Last session + recording warning" after the first cohort's review: in Week 4, a learner looked for the last session's notes and gave up. Beside Join the call, a secondary link names it: *Last session's recording* when the last one was recorded, otherwise *Last session*. It opens that session's page, which holds its recording, moments, and feedback. This is also the catch-up path for anyone who missed a call.
13. **Join the call is filled only from 15 minutes before the start to the end** (December 14, 2026, DECISIONS.md). Before that it is secondary, so the plan's own filled button is the only one in view while a leader plans.
14. **A cohort session offers every kind of part a Drive session offers** (Ben, December 14, 2026), with the same part editors and no worse a way to build it. Where a session is kept (a database row or a Drive file) never changes what a leader can add.

## The header

Kit order (DESIGN-KIT.md, Page header): crumbs, the title, one status line, the challenge, actions, the session row. The title is `CohortLib.sessionTitle` and nothing is inserted after it. One date status component, then at most one action: Poll for a time, Open the poll, or Choose a time for a leader; Answer the poll for a learner whose answer is wanted. Not decided yet, Poll open (with a count of answers, never a zero), the session's status and its date, Live now, Finished, or On your own. The action group holds Join the call, Last session, and for leaders Change this session, which opens a dialog with the title, In a sentence (what the session asks of people, shown under its title and on This week), When, the No call switch, Save, Cancel, and Delete this session last. A session survey is added on After, never in the header.

## Run it

One section under the run of show, two rows. Google Meet: the add-on opens a cohort's session by itself in that session's own call, and in any other call through Run another session; the row holds Join the call. Zoom, Live presentation: these read a Drive file, so the row holds Make a Drive copy, and once made, Open the copy (the plan page, where Run in Zoom and Live presentation already live) and Update the copy, with the time it was made. The copy is one way, kept by this browser, and the session page grows no second set of run buttons.

## Every kind of part

A cohort session stores each kind of part a Drive session stores (scenes.kind: Slides, Question, Propose and vote, Draw together, Website, Interactive model, Instructions, Timer, Workbook, Video, and In groups, with Showing work, Writing, and Break as the cohort's own), edits it in the same part editors, and runs it in the call: the add-on and the Zoom app put a Website, Interactive model, Instructions, Timer, or Propose and vote on the main stage when the leader arrives at the part, through the same messages a Live presentation sends. Drive-only fields (a drawing made ahead, a part's Open during, a quiz's right answers) are not kept in a cohort session.

