# The add-on's design

Binding for `/addon/` and `/addon/stage/`, like DESIGN-KIT.md. Fix this file first, then the panel. Research: research/notes/addon-redesign-research.md.

Ben, November 6, 2026: "Our goal should be to have an add-on for both the leader and the learner that looks completely at home within the Google Meet interface. It should also function as a well-designed interface in itself rather than a long list of every feature."

## The shape

```
Leader                         Learner
+------------------------+     +------------------------+
| Part title      4:32   |     | Part title             |
| Stage on · Recording   |     |                        |
| Now  Plan  Tools People|     | (one view, no tabs)    |
|                        |     |                        |
| what this moment needs |     | the one thing asked    |
|                        |     |                        |
| [Back] [Next slide   ] |     | reactions, one row     |
+------------------------+     +------------------------+
```

**Always there, for a leader:** the part, its time, what is live in the room, and one button that names the next step. **Always there, for a learner:** the part.

| Tab | Holds |
|---|---|
| Session | Leader: this moment, then the whole plan below it. Before the session, open the stage and start. In a part, what people are asking for, your notes, and what the part needs: the question's answers, who shows next, rooms and their clock. Under it, every part, one line each: go to one, change one. (Now and Plan were two tabs until Ben, November 18, 2026: "I still do not understand the difference between now and plan ... It seems like too many things in the sidebar.") |
| Tools | Tiles for what you do to the room: main stage, a question, apps, breakouts, a card, the board, recording. |
| People | Who is here, who answered, guests and who they are, recognition. |
| Now (learner) | Where to go, then what is being asked. |
| The class (learner, one view) | What the class is doing and the question to answer, your room when there is one, your app (show it to everyone, open a classmate's on your screen), then Ask your leader: one question, seen only by the leader. |

## One panel everywhere (December 3, 2026)

Ben: "I really don't want to have to update interfaces multiple times for different versions of the add-on/app. Can we make it so that updates to design and elements of the add-on and design for the sessions get applied across all surfaces that users will see?"

1. **Every panel in Meet is drawn in the one PanelFrame** (`assets/panel-frame.js`): a cohort's, an open room's, and a session run from Drive alike, with its tabs (Session, Tools, People for whoever leads; one view for everyone else). No panel passes a tab list of its own. *Check: `tools/test/one-panel.test.mjs`.*
2. **Next, one set of parts inside it.** The cohort panel (`addon.js`) and the open room (`open-room.js`) still draw what is inside each tab with their own code. The next step is one module per part (the part on now, the plan, the question, the slides, the people) used by both, so a change to a part reaches every panel the same day. The first is Learners see (`assets/learner-glance.js`, below). Until the rest follow, a change to either is made in both in the same commit.

## The leader's Session tab is the part on now (December 3, 2026)

Ben, December 3, 2026: "We still have a whole bunch of different features that are just thrown into the sidebar without design or an idea for how to best lay them out that is intuitive for the leader ... Each element/button/interface design should be intentional and it should be cohesive and intuitive for what the actions are that a leader would take in their sidebar and what a learner would do within theirs." The audit behind this: `research/sessions-loop/D1-panel-audit.md`.

```
Leader, Session tab
+------------------------+
| Part 3 of 15    4:32   |   the frame: part, its clock
| Who would you build for|
|------------------------|
| ▤ Speaker notes        |   the part's notes, as speaker notes:
|  short lines, scrolls  |   their own box, the box scrolls, not the tab
|  inside its box        |
| ? Question         ⋮   |   the part's kind names its actions; ⋮ is
|  (◉ Reveal answers)    |   Change this part (minutes, timer, what the
|  [× Close]             |   stage shows, the Plan page)
| ⚇ Everyone             |   what the part needs to see:
|  9 of 12 answered      |   answers, who is ready to show, help asked;
|  ✋ Ada  Ready (▣ Show) |   rows, each with its action at its end
| ≡ Run of show          |   one line per part, the current one marked;
|  2 ✓  3 ●  4  5  6 ... |   press a part to go to it (asks before it
|                        |   leaves a part with answers still coming)
| (‹)  [Next: Talk    →] |   the bar: Back is an icon, Next is filled
+------------------------+
```

1. **The Session tab is the part on now.** From the top: what to say (the notes, in the panel's own flow since One card, one button, December 9, 2026), this part's own actions, the room as this part needs it, then the run of show. Nothing else.
2. **A part's actions come from its kind** and appear only on its card: a question part shows Open, Reveal, and Close; a slides part shows the slide and Back and Forward; a board part shows Open the board; a breakout part shows the rooms, their clock, and End breakouts. A leader never looks in Tools for what the plan already says this part does.
3. **The run of show is compact:** one line per part (number, kind, title, minutes), the current one marked, done ones checked. Pressing one asks before going there when the current part still has answers coming.
4. **No authoring in the panel.** Writing slides, questions, and parts happens on the Plan page. In a session the panel offers only **Change this part**, the menu on the part's heading: the part's minutes (a stepper of minus one, plus one, and plus five), its timer, and what the stage shows right now (the part itself, the board, or someone's work, as a segmented control). It was called Adjust until Ben asked, December 4, 2026, "Why are we using words like 'this part' or adjust in the sidebar?" "Edit this part" with the slide Markdown and the slide-type buttons leaves the panel; a link opens the part on the Plan page in a new tab.
5. **Before the session**, the card is "Before you start": the stage (on or off), recording (on or off), and the bar's one button, Start the session. No count of who has the panel open until someone does.
6. **Tools holds only what belongs to no part**, grouped, in this order: *Stage* (open or close the main stage, put up instructions), *Any time* (ask a question now, put up the board now, feature someone; it was *Unplanned*, a word about the plan rather than about what a leader does), *Session* (record). Each tool is a row with its icon, its name, and its state at its end, the way Meet's own Activities panel lists them, rather than a grid of identical cards.
7. **People** is who is here, guests and who they are, and recognition, unchanged.
8. **The learner panel keeps its one column** (below, "The learner's panel says what a learner does", and "The learner's panel is the class in order, one thing open at a time", December 4, 2026): the one thing to do now first, Ask your leader last.

How it was built (December 3, 2026): `assets/part-card-lib.js` decides what the card holds (each kind's actions, the run of show, the room's lines, Before you start, the Plan page link, the Tools groups) and `assets/part-card.js` draws it, for a cohort's panel and an open room's host alike (One panel everywhere, step 2). *Check: `tools/test/part-card-lib.test.mjs`.* What the build settled:

- **Coming next is the run of show's next line**, which says what that part will need (the question it asks, the board going up); it is no longer a block of its own. **Learners see** is in What everyone sees, one press from the frame's stage line (One card, one button, December 9, 2026).
- **Tools' Any time group** holds every tool that belongs to no part beyond the three named in rule 6: Read the answers, Who is ready to show, Show someone's app, Show a website, Give everyone a model, Show a video (any link, played for everyone from the room's one clock; added December 3, 2026 so a leader can show a video no part planned), Start a timer, Propose and vote, Ask where people stand, and Send to breakouts. No tile left Tools, because each has a use outside its part; only Send to breakouts steps out while a breakout part's card carries it.
- **An open room's bar keeps its own next step** (open the stage, then the slides or the next part), since a room starts with Start a session in its lobby; its card shows the stage under Before you start too.

## The Session tab: one card, one button (Ben chose it December 9, 2026)

Ben, December 9, 2026: "there are still a large number of different things going on within the session tab between the notes for the current "part" of the session and the "next part" button … ensure that it is both easy to use and is intelligible to people who are unfamiliar with running a session in human shaped." His choice: "A: One card, one button". Also: "Please look for further simplification of the sidebar with icons and other good design elements. The whole thing should feel cohesive and no feature should distract or be incomprehensible to the leader." And, after the first pass: "The list of parts is not the issue. It is everything in between the part notes at the top and the next part button at the bottom of the scrolling sidebar." The audits behind this: `research/sessions-loop/H-session-tab-audit.md`; the pictures before and after: `research/sessions-loop/H-after/`. This amends the December 3 rule above and the frame rules under it; where they differ, this one holds.

```
Leader, Session tab
+--------------------------------+
| Who would you   (- 2:40 +) [] : |   the title (wraps) and the clock's pill;
| build for?                     |   Bookmark and the panel's menu
| 2 of 6 . Stage: the question  (Record) |   where, the stage, the chips
| Session     Tools      People  |
|--------------------------------|
| the purpose, muted             |
| the notes, larger, in the      |   no box that scrolls on its own
| panel's own flow               |
| ? Question                  :  |   this part's own controls only
|   (Reveal answers) (Close)     |
| Everyone, or "4 of 9 here"     |   opens only when it has something
| Run of show                    |   stays where it is
| (<)  [        Next        ->]  |   always Next, and what it does
|      [    Slide 3 of 3     ]   |
+--------------------------------+
```

1. **The frame is two lines.** Line one is the part's title and the clock's pill, with the stepper inside the pill, then Bookmark and the panel's menu (⋮). The title wraps and is never cut (Rules 12). Line two is where the session is ("2 of 6", or "6 parts" before the start), what the stage holds in a few words ("Stage: slide 2 of 3", "Stage: the question", "Stage: closed" with Open), and the chips at their compact size (Record, Recording, a session run again). While rooms run, the clock is the rooms' time and the stage words say so, so no chip repeats In breakouts or Coming back (H4, December 9, 2026). The words are `PartCardLib.stepWords` and `PartCardLib.stageWords`; "This part's slides" and "Stage, in their panel" are never shown. *Check: `tools/test/one-card-one-button.test.mjs`.*
2. **Between the notes and the run of show, a leader sees only this part's own controls, and Everyone when it has something.** In order: the purpose (muted), the notes (larger type, in the panel's own flow, with no box that scrolls on its own), the part's controls under its kind (slides as thumbnails, a question's Reveal answers and Close, Open the board, the rooms and Send to breakouts, who presents and Put them on stage), Everyone, and the run of show, which stays where it is.
3. **Everyone opens only when it has something to act on:** answers coming, someone ready to show, someone asking for help, or a row of its own (a queue, a request). Otherwise it is one line, "4 of 9 here" (`PartCardLib.everyone`). Its captions for an empty state ("No one is waiting yet.", "There are no groups yet …", "No question is open right now.") stay off the leader's card. *Check: `tools/test/one-card-one-button.test.mjs`.*
4. **One press away, never on every part:** Learners see and the panel's own stage are one view, **What everyone sees**, opened from the frame's stage words, with Back (Rules 4); the "Main stage: …" line lives there too. Pre-class work is in People, as a row that opens in place. The session's name and Run another session are the panel's menu (⋮), with Show me around. An open room's session file keeps its own menu on the session's name (The session file).
5. **One predictable button.** The bar's filled button always reads **Next**, with a small second line that says what the press does: "Slide 2 of 3", "Point 3 of 4", the next part's title, "Open the main stage", "Start the session", or "Last part" (`PartCardLib.nextButton`). Its aria-label is the two together ("Next: Slide 2 of 3"). Back stays an icon. A part's own action that takes the filled role (Close the question in an open room; Send to breakouts before a launch, Rules 12 of Controls in the panel) keeps its exact words and no second line. *Check: `tools/test/one-card-one-button.test.mjs`.*
6. **No duplicates.** Slides step from the bar's Next and the thumbnails, with no Previous and Next slide of their own and no second heading over the thumbnails. A rooms part has one heading, Breakout rooms, in every state: while the rooms run or come back, their state (In breakouts, Coming back, Breakouts are over) is a line under it, never a second heading (H4 found Breakout rooms over In breakouts in a real call). Before the session, Before you start's Main stage row opens the stage, and the frame's line does not offer Open again. The part's own question shows no Put it on the main stage or Take it off the main stage, because the part shows it and its Close ends it; no question's card offers either while the stage is closed. In an open room the bar's filled Close the question is the question's Close (rule 5), so its card shows no Close of its own; once closed, the card offers **Ask it again**, which asks the same question with fresh answers, as a cohort's card does (H7, December 9, 2026: the open card showed Close beside Close the question, and a closed question left the card with no way to ask it again).
7. **Rooms:** the room count and the minutes each keep their word beside the box ("2 rooms", "10 minutes"), so a field never relies on a label it scrolls away from; the room names, their prompts, and Send to breakouts stay in view; Learners can come back early, Record the rooms, the question's choice, other ways to launch, Practice with pretend learners, Send with the rooms, and Keep these rooms as the cohort's groups are one **More options** row (rule 17). The same in an open room's In groups part.
8. **Showing:** who presents comes first (Presenter, From the audience), then Put them on stage, with one short line, "Then pin them for everyone in Meet." Feature someone is a quiet row under it that opens in place, a way to choose the presenter rather than a competing action.
9. **The board part's controls follow the stage**, never only the pin: Take the board down only while the stage shows the board, and Open the board puts the board up even over a part with slides (`PartCardLib.boardOn`). H1 found Take the board down offered while the stage showed the part's slides. While the board covers a part that has slides, the bar's Next reads **Back to the slides** and takes the board down, as an open room's does, rather than stepping slides nobody can see (H5, December 9, 2026: Next read "Slide 2 of 2" over the board in a real call). *Check: `tools/test/one-card-one-button.test.mjs`.*
10. **Both paths, one panel.** A cohort's panel (`addon.js`), an open room's, and a Drive session's draw the same frame, Next, and Everyone from `PanelFrame`, `PartCard`, and `PartCardLib`. A learner's panel keeps its own words ("Part 2 of 6", "On the stage").

How it is checked offline: `tools/test/fixtures/panel-render.mjs` draws the real panels in headless Chrome at 360 by 640, a cohort's against `fixtures/fake-hub.js` and an open room's against the real room logic, with nothing leaving the machine.

## A small window keeps its room for the part (December 3, 2026)

Measured in a real call at 1044 × 653 (sessions loop, tick 20): the frame's fixed rows left the leader about 190 pixels of the part, two Tools tiles before the fold. Nothing a leader can do changes; only where three things sit.

1. **Bookmark this moment is an icon in the title row,** beside "?", with its name as its label, for leaders and learners alike. What it says back ("Bookmarked 8:41 PM.") and the word to find it by appear under the header only after a press. *Check: `tools/test/one-panel.test.mjs`.*
2. **The part's name wraps to as many lines as it needs; it is never cut to an ellipsis** (Ben, December 4, 2026). Since One card, one button (December 9, 2026) the title row also holds the clock's pill and the panel's menu, and the line under it holds where the session is, the stage's words, and the chips. *Check: `tools/test/panel-controls.test.mjs`.*
3. **Each room's work shows while rooms are open, on the rooms part, and on the part right after it,** for the debrief. On later parts it folds to one line a leader opens when they want it.

## The learner's panel is the class in order, one thing open at a time (December 4, 2026)

Ben, December 3, 2026: "Each element/button/interface design should be intentional and it should be cohesive and intuitive for what the actions are that a leader would take in their sidebar and what a learner would do within theirs." The audit behind this: `research/sessions-loop/D5-learner-panel.md`. Rendered at 320 by 500, every part of a session showed the same three open forms (a name box, an app address with a filled Save, and Ask your leader with a filled Send) whatever the class was doing, leftover sections from the old panel under the footer (a second and third Join button for a room, "No one is waiting yet."), and a help request still reading "Answered" two parts after its room closed.

```
Learner, during a part
+------------------------+
| Who would you build for|   the frame: the part, Bookmark, ?
| Part 2 of 6            |
|------------------------|
| Answer the question    |   the one thing now, the only filled
|  ( ) A friend          |   button: a room, a question, a vote,
|  ( ) A classmate       |   or Show your work on its part
|  [Send my answer]      |
| what the stage shows   |   the leader's card, the part's line,
|                        |   the stage when no main stage is open
| > Show your work       |   folded to one line until its part,
|   ada.github.io/pantry |   or until the learner opens it
| Ask your leader        |   always there; only this part's asks
|  [Your question][Send] |
| The class sees you as  |   only while there is no name; a rare
|  adal. Add your name   |   job, so it sits last
| The session's page     |   the footer, always last
+------------------------+
```

1. **One order, the order a class happens,** decided once (`AddonLib.learnerOrder`) and kept however the parts above it are drawn: the heading, Back to the class, the room card, Propose and vote, the open question, Show your work when its part is on, then what the stage and the leader say, the panel's own stage, the part's own section (the board), Show your work folded, Ask your leader, the name, and the footer last. Nothing sits under the footer. *Check: `tools/test/learner-panel.test.mjs`.*
2. **One filled button, for the one thing now.** Joining your room, answering, proposing, and, on a part where people show their work, Show my work, by the route that fits (Showing a learner's app). Save and Send are never filled in a learner's panel, because a form that is always there is never the thing to do now.
3. **Show your work is one line until it is wanted** (`AddonLib.learnerWork`): it leads the panel on a part where people show their work, and while the learner is waiting to show or being shown; otherwise it is folded under its name, with the app's address on the line when there is one, and opens with one press. Nothing in it is removed.
4. **Ask your leader shows only what is live** (`AddonLib.myAsks`): questions still waiting, with Take it back, and those answered since this part began. A request for the leader to come to a room belongs to the room card, which says it, and never shows here.
5. **A name is asked where it costs least** (`AddonLib.nameAsk`). Before the session, with no name, the box comes first, because getting ready is the thing to do. During the session it is one line, "The class sees you as adal", with Add your name, above the footer. Once a name is set, a cohort's panel shows nothing about it. Ben, December 4, 2026: "No, the account page changes it, and only essential words go on screen." An open room's guest has no account page, so the guest's panel keeps the name with Change.
6. **What the panel's room card already offers is not offered twice.** While breakout rooms run, the old group rooms section, whose Join repeats the card's, stays out of a learner's main-room panel, and Waiting to show work stays out of every learner's panel (Show your work says where they stand).
7. **An open room's guest view follows rules 2, 3, and 5,** in the same words: Show your work appears when the host asks for work, as before, and the name box is a line once a name is set.
8. **One bookmark.** Ben, December 4, 2026: "The header's Bookmark icon also saves the video's seconds on a video part, and Mark this moment leaves the part's card." While the call's video is on the stage, the header's Bookmark this moment keeps the video and its seconds with the time ("Bookmarked at 3:12 in the video."), and neither a learner's nor a leader's video card offers a mark of its own. An open room's guest had a Mark this moment that kept marks only in that browser, where nothing showed them again, so it went too. *Check: `tools/test/learner-panel.test.mjs`.*
9. **One way to call the leader to a room.** Ben, December 4, 2026: "Keep only the room card's Ask your leader to come, and have the leader's room list read both signals." In a room's own call the old group card no longer offers We would like the leader. The leader's room list, the card's Asking for help count, and Waiting for you read both a help request and the older room flag (`help_at`), which a panel loaded before this change can still set, so no call for help is lost; Done on a room's flag clears it. *Check: `tools/test/learner-panel.test.mjs`.*

## Rules

1. Design at 320 by 500. It stays fluid from 300 to 480, one column, nothing scrolling sideways.
2. The top frame and the bottom bar never scroll away. Together they stay under 160px.
3. Four tabs for a leader, two for a learner, one row, one word, always labeled.
4. Two levels at most: a tab, and a view with Back. No modals in the panel.
5. One filled button per view. Next is 48px tall; other targets at least 36 (Controls in the panel, below).
6. A person can read the panel in one glance. A live action takes two presses at most.
7. A thing appears when the moment needs it and leaves when it is done. Its place does not change.
8. A control that changes the room says its state, and says so before it reaches the room.
9. Now is defined for each state: before, teaching, question open, in breakouts, coming back, ended; and for loading, empty, error, and offline.
10. The panel wears Meet's colors, type, and shapes, light and dark. Brand color appears only on the main stage.
11. A feature earns the panel only if it is used during a live session. Preparation stays on the session page.
12. A name is never cut to an ellipsis from 300 to 480 pixels: the part's title in the header wraps, and room for it is made by moving controls to the next line, not by shortening it (A small window keeps its room for the part, rule 2). *Check: `tools/test/panel-controls.test.mjs`.*

## Controls in the panel (December 4, 2026)

Ben, December 4, 2026: "Why are we using words like 'this part' or adjust in the sidebar? And I still think that we need better design for all of these buttons that are just text with a round circle around them. Why aren't we leveraging icons with short text or other design patterns for interface design that are literally used by every app in existence?" The audit behind this, control by control: `research/sessions-loop/D7-panel-controls.md`.

Nearly every action in the panel had become the same outlined pill of words, so a rare action looked exactly like the one a leader presses every minute, nothing could be read at a glance, and the panel turned into a wall of words. Meet's own panels (Activities, People, Chat), Google Slides' presenter view, and the sidebars people already know (Figma, Linear, Notion) solve this with a handful of patterns, and the panel now uses the same ones, made in one place, `assets/panel-controls.js`, so a change to how a control looks reaches every panel the same day.

1. **Six weights, and a control is always one of them.** *Primary* is filled, with an icon and words, and there is one per view: the bar's Next for a leader, or the one thing a learner does now (join your room, send your answer, show your work). *Tonal* is a tinted button with an icon and words, for a part's own frequent actions (Reveal answers, Show it, Go to the room, Call everyone back). *Outline* is outlined with an icon and words, for the second choice beside a tonal one (Close, after Reveal answers). *Text* is words in the accent color, with an icon when it helps, for what is rare or trails a row (Not now, Done, Change it, Open in a new tab, Sign out). *Icon* is an icon alone. *Danger* is red words, last in its row or its menu. *Check: `tools/test/panel-controls.test.mjs`.*
2. **An icon and short words is the default; an icon alone is only for what every app shows the same way:** back (‹), close (×), more (⋮), send (the paper plane beside a message box), bookmark, help (?), the slides' previous and next, and Show in order's Previous answer and Next answer, either side of its count, as every pager draws them (Pick for discussion, rule 2). An icon alone always has words for its tooltip and its aria-label, given by the same call that draws it, so it cannot be forgotten. *Check: `tools/test/panel-controls.test.mjs`.*
3. **A verb keeps one icon everywhere.** Take it down is always the crossed eye, Put on stage always the projector screen, Go to the room and Visit always the open door, Send always the paper plane. The table of words to icons lives in `PanelControls.ICONS`, and a button whose words have no icon there is drawn with the class `ctl-noicon` and fails the test until one is chosen. Icons are Phosphor's regular weight, from `assets/icons.svg`.
4. **What is rare goes in a menu.** The part's heading carries a ⋮ menu, Change this part, holding its minutes, its timer, what the stage shows, and Open on the Plan page. A menu is a small card under its icon that closes on a press outside it or on Escape (native `<details>`). When the panel has no room for the card under its icon, it opens above it instead, and when there is room neither way the panel scrolls it into view, so a menu is never cut off at the panel's fold (final real-call recheck, December 4, 2026: a guest's Who is this? opened under the fold, its members out of sight). *Check: `tools/test/panel-controls.test.mjs`.*
5. **Lists are rows:** a leading icon, a title with a line under it, and the row's actions at its end. Who is ready to show (✋ Ada, Ready to show, Show it), who asks (the question under the name, I answered it, Show it to everyone, and × for Not now at the row's top end), each breakout room (its name and what is happening in it, Visit at its end), Before you start (Main stage, Off, Open), the Tools list, and People (a face of initials, the name, Answered or Not yet).
6. **Modes are a segmented control, and time is a stepper.** What the stage shows (the part, the board, someone's work) is one row of choices with the current one tinted; a part's minutes and the rooms' time move by minus one, plus one, and plus five minutes; the header's clock by thirty seconds either way.
7. **Headings name what the leader sees, never the code's own sections.** A part's actions sit under its kind with its icon (Question, Slides, Board, Breakout rooms, Video, Website), never "This part"; the notes are Speaker notes, as in Google Slides; the room's answers and asks are under Everyone; headings are sentence case, never tracked capitals (DESIGN-KIT.md, What it never uses). *Check: `tools/test/panel-controls.test.mjs`.* **The kind is the part on now, never what an earlier part left behind** (real call, December 4, 2026, late: after a Question was asked, answered, and closed, with one answer still up for discussion, Next: In groups headed the card *Question* above *10 minutes in the rooms*). An In groups part, and any running rooms, are headed Breakout rooms whatever the stage holds; a closed question's answer heads the card only in its own part, and in another part that part's kind does, with Read the answers still below it until the next question is asked (Pick for discussion, rule 4) and none of the stage's actions for a kind the stage does not hold (`PartCardLib.nowKind`). *Check: `tools/test/open-room-card-heading.test.mjs`, `tools/test/part-card-lib.test.mjs`.*
8. **Every target is at least 36 pixels tall in the panel**, Next and Back 48. Focus shows as a two-pixel ring in the accent color, offset from the control, only for the keyboard (`:focus-visible`), so a press with a mouse never leaves a box around a tab.
9. **The words are the panel's words.** This changed how controls look and where they sit, not what they say: the panel-words table, "Show a website" for a learner's work in an open room, and the open room's rule against app words all hold.
10. **The part's clock is one control** (Ben, December 4, 2026: the header's "−30 2:24 +30" was bare text). A rounded box holds a minus icon, the timer icon with the time left in tabular figures, and a plus icon, so it reads as the part's clock and its buttons at a glance; it turns red when the part runs over. The minus and plus are icon buttons whose tooltip and aria-label say what they do ("Take 30 seconds off the clock", "Add 30 seconds to the clock"), made by `PanelControls` like every other icon. A learner, or a leader before the session starts, sees the time without the buttons. It fits beside "Part 3 of 7" at 320 pixels. *Check: `tools/test/panel-controls.test.mjs`.*
11. **Everyone is a status, not sentences** (Ben, December 4, 2026: "2 of 3 answered / Ready to show: 1" and "3 of 4 have Human Shaped open" read as a paragraph). Each count is a row: an icon, the count in its words, and a thin bar filled to the share (who has Human Shaped open, then who answered, placed dots, marked, or sorted). Who has not opened it is a line of faces (initials and a name), under the label Not open yet. A call guest with Human Shaped open is counted in the same words, apart from the members, never as if they had not opened it: *1 of 1 members and 1 guest have Human Shaped open* (final real-call recheck, December 4, 2026: the People tab read *1 of 1 have Human Shaped open, 1 answered, 1 guest.* while the guest had it open too). With no member here yet, the guests alone: *1 guest has Human Shaped open*. Who is ready to show and who asks for help are a small badge each, an icon and the number, at the end of the Everyone heading, with the words in its tooltip and aria-label, because each person is already a row below (Show it, Go to the room). Learners see is a preview: a framed miniature with its label, an eye and "Learners see", in the frame's top strip, and where their stage is on one line under it. *Check: `tools/test/part-card-lib.test.mjs`.*

### What the first real call of these controls found (December 4, 2026)

A real Meet call the same afternoon (`~/.humanshaped/realcall-2026-12-04-controls/`, 35 screenshots, dark theme) found the controls still competing: the leader's Session tab drew four strong fills at once (the header's Clear, the video's Play, a room's Visit, Call everyone back), the menu's Timer Stop was one more, a learner's Send my answer stayed outlined with an answer typed, and after Call everyone back now the panel reflowed and put Play under the pointer, so a second press would have played the video for the whole room. Ben, that day: "Why aren't we leveraging icons with short text or other design patterns for interface design that are literally used by every app in existence?" The rules below come from that call.

12. **One filled button per view, and the panel keeps it to one.** The filled button is the next thing the person should do, and it follows the moment. *A leader's Session tab:* the bar's Next; a part's own actions (Play, Reveal answers, Open the question, Put the video up, Call everyone back) are tonal at most. *A leader's Tools or People tab, or a rooms part before its launch:* the open tool's one action (Launch breakouts, Ask everyone, Bring up, Give it), and Next yields, drawn tonal, while that action is in view. An open room's host is the same: Ask everyone, Ask for ideas, and Put it on the stage are their tools' filled buttons, and the bar's Next yields to them (final real-call recheck, December 4, 2026: Ask everyone stayed tonal in a cohort's Tools tab with a question typed, and outlined in an open room under a filled Next: Question). *A learner:* where to be comes first (Join your room, Back to the main call), then the open question's Send my answer, which is outlined until there is an answer to send and filled once there is, then Show my app on its part. Change my answer is filled only while what the form holds differs from the answer sent: undoing a change back to the sent answer outlines it again (real call, December 4, 2026: it stayed filled after the undo). *A room's own call:* Put our board on the stage. The header's Clear is never filled; it is a text button, because clearing the stage is not the next step of anything. Each filled button carries a rank (where to be, then an answer to send, then a tool's action, then Next), and `PanelControls.settle` draws any other filled button in view as tonal, so a moment no one planned for still shows one. *Check: `tools/test/one-primary.test.mjs`.*
13. **Tonal is a tint in both themes.** In the call's dark theme Meet's own tonal blue (#004a77, with light words) read as a filled button, and the real filled one, Meet's light blue, read as the lighter of the two, so a panel with one filled button still looked like it had four. A tonal button is now a tint of the accent laid over the panel in light and in dark, so in either theme the one filled button is the only strong fill. *Check: `tools/test/one-primary.test.mjs`.*
14. **Nothing moves under the pointer.** A press never brings a different control to where the pointer is. The header holds its height: the stage line keeps the room for Clear whether or not Clear shows, and a leader's line of chips (In breakouts, Coming back, Recording, Slide 2 of 6) keeps its height when it is empty. The breakouts list keeps its actions in one place and order, under its heading and above the rooms, so a room's lines growing ("Back in the main call: …") never push them: Call everyone back and the rooms' time while the rooms run; then, coming back, how many are still in a room where Call everyone back was, and End breakouts at the row's other end. A room-wide or destructive action never takes the place of a button just pressed: after breakouts the part's own controls stay folded until the leader opens them; at thirty seconds left, where Call everyone back was becomes the words *Everyone comes back at zero*, the same width, and Call everyone back now comes on a line of its own under the countdown, never in the place of the button just pressed (final real-call recheck, December 4, 2026: Call everyone back became Call everyone back now under the pointer); and any control drawn in answer to a press ignores a click that lands within 0.7 seconds of that press (the double press that a reflow turns into a different action). Read the answers keeps each answer's actions in fixed places: Put on stage or Take it down, then Pick, and, where names can be shown, Show the name on a line of its own that is kept, unseen, while the answer is not up, so putting one answer up never moves the next row. Show in order's row is there, with its height, from the first answer that can be picked, so the first Pick moves nothing under it (Pick for discussion, rule 2). *Check: `tools/test/one-primary.test.mjs`.*
15. **While rooms run, the rooms lead.** The running list comes first in the Session tab; the part's own controls (a video's Play, Back 10 s, Show the video again, Take it down) fold into one row with the part's icon and a chevron under it, and stay folded through the call back until the leader opens them. *Check: `tools/test/one-primary.test.mjs`.*
16. **Time is a stepper that shows the time.** The rooms' stepper has the time left in its middle (7:40), never the word Time, and its buttons are a minus or plus icon with the minutes (− 1, + 1, + 5), each with its words as tooltip and aria-label ("Take 1 minute off", "Add 5 minutes"); a part's minutes in its menu use the same buttons around "5 min". The header's clock shows the rooms' time left while they run, a part with no minutes shows no clock, and a part that runs over counts up in red (+2:15) instead of sitting at a red 0:00 for the rest of the session. *Check: `tools/test/panel-controls.test.mjs`.*
17. **No bare disclosure triangles.** A section that opens in place is a row: a leading icon, its title, and a chevron at its end that turns when it opens (`PanelControls.disclosure`). Change the question, Read the answers, Recognize someone, a learner's Show your work, Each room's work when it is folded, and Keep these rooms as the cohort's groups under Launch breakouts are such rows (final real-call recheck, December 4, 2026: the last was still a bare ▸). Who is here is the People tab's whole subject, so in the panel it is the tab's section heading, an icon and the count, and does not fold. A rare action that needs no form is a menu item instead. *Check: `tools/test/panel-controls.test.mjs`.*
18. **A choice of one is radio rows; a guest is a row.** What your room shows when everyone is back is a list of radio rows, each its icon and words with a radio mark at its start, the chosen one checked (a second press on it still unmarks it). A call guest is a row like a member: a face of initials, the name, Guest under it, and Who is this? as an icon button at its end that opens a menu of the cohort's members. *Check: `tools/test/panel-controls.test.mjs`.*
19. **A mode control always shows the mode.** The menu's The stage shows has one choice selected at every moment: the part (its slide, its open question, or its video), the board, or someone's work.
20. **The header says what is on the stage in a few words that fit.** The stage line names what is up (The question, A card, A video, A model, Ada Lovelace's app) and lets a long name wrap; the question's or card's own words are its tooltip, never cut with an ellipsis. *Check: `tools/test/addon-lib.test.mjs`.*
21. **A tool keeps its own icon:** Ask where people stand is a thumbs-up, Who is ready to show a raised hand, so no two tools in the Tools list share one.

## The main stage is shared

Ben, November 6, 2026: "Build upon what we already have and emphasize full collaboration between leaders and learners on the main stage."

Measured in a real call: each person's stage takes their own clicks and keys, Meet lets it frame a learner's `github.io` app, and it can reach GitHub's API. It does not share the panel's sign-in, so **a stage has no sign-in, and what a person does on it, their own panel does for them** (`AddonLib.actMessage`).

| On the stage | Who | How |
|---|---|---|
| A live app | A learner chooses Show my app to everyone under Show your work; the leader presses Show it in Now, or shows anyone's from Tools | Everyone gets their own working copy, so a class can use it at once. Every route checks the page first, and a page that refuses framing goes up as a card everyone opens in their own tab (Showing a learner's app, below) |
| A question | Learners, on the stage | Choices are buttons, words are typed there, a dot is pressed onto the picture, a mark is drawn on it, and cards are sorted into piles. The panel saves them |
| Reactions | Everyone | A centered strip at the very foot of the stage, with a lane above it where sent reactions float; every view ends above both, so they never cover what is shown (Ben, November 11, 2026) |
| A classmate's app, for one person | A learner, from their classmates' apps | Open it on my screen shows it on that learner's own stage only, never everyone's, until Back to the class; nothing is written to the shared show |
| The board | Everyone | It fills the stage, with every Excalidraw tool but its AI (DECISIONS.md, November 24, 2026). Write a note at the foot; a note is one card that resizes from any side, with its writer and its votes under it and Vote on the card. Anyone can follow a person; a leader can bring everyone to one place, lock it, or clear it. Saving and copying open a small window, because Meet blocks both. A name leaves its notes when that account is deleted. It paints in its theme from the first frame: the stage's box behind it is the stage's paper, never white, and the board page sets its background before any stylesheet or script (filming, December 4, 2026: it loaded white for half a second before going dark, four times; `tools/test/filming-fixes.test.mjs`) |
| GitHub | A leader adds it to a slide | Issues, pull requests, commits, a README, or the repository, drawn on the slide; rows open on GitHub from the stage. A commit's or issue's title is shown whole, never cut mid-word; when titles are long the slide lists fewer commits, newest first, rather than cutting one (H6, December 9, 2026: "never 'your own pho" on a real call's stage) |

## Asking

Ben, November 6, 2026: "a learner should be able to request to do any of the things a leader can do right from the add-on or the main stage itself."

Ben, November 11, 2026: "Any question that I'm asking of the cohort members needs to be done on the main stage or within the add-on sidebar. Any action that I need the cohort members to take, should be able to be completed within the Google Meet." A question a leader asks from Tools goes on everyone's main stage at once, whatever it was showing. A learner without an app address adds it in their app section.

A learner asks from Now, where Ask your leader for always sits, or with Ask on the stage: a question for everyone, a message on the stage, a link, the board, breakouts, or something else in their own words. It arrives in the leader's Now with Do it and Not now. Do it runs the leader's own action. A learner never changes the room directly.

**Return in Ask a question** (December 4, 2026). A real call that day asked a question while the leader was choosing its answer type: Chrome sends a form when Return is pressed on a closed menu, and the leader had typed the start of a type's name and pressed Return to choose it. Return asks only from a line typed into (a scale's ends, its points), where the form is read first and a question missing anything is refused with what it lacks, never sent. Return on a menu (how people answer, the question bank, dots, marks) or on a box to tick only chooses or ticks; the question's own words take Return as a new line; Ask everyone always asks. The same holds wherever a leader writes a question with these fields (QuestionView.fields, the bank, the run of show). *Check: `tools/board/ask-enter-check.mjs`.*

## Questions for everyone (December 3, 2026)

Ask your leader stays private. Questions for everyone is the public version: everyone writes the questions they want answered, everyone votes, and the class takes them in the order the room chose (research/sessions-loop/R3-platforms.md, "Learners write, the class votes": Slido Q&A, built as our Propose and vote).

1. **A preset of Propose and vote, not a new tool.** Propose and vote offers Questions for everyone, behind the button Ask for questions, which opens it with the prompt "What would you like to ask?". Questions are listed unnamed, most votes first, as ideas are.
2. **The leader takes one at a time.** Each question in the host's list has Answer now, which puts it on every stage as a card; Back to the questions returns the list to the stage, and Done takes an answered question off it.
3. **Nothing about who asked.** The stage shows the question's words only, as the list does.

## Pick for discussion (December 3, 2026; every kind and open rooms, December 4, 2026)

A leader often wants the class to look at a few answers in turn, chosen for what they open up rather than for who wrote them (research/sessions-loop/R3-platforms.md, "Snapshots": Desmos's sequenced snapshots, in our existing stage pin). A leader picks answers to start a discussion, never to rank the people who gave them: nothing about a pick is counted, scored, or kept past the call.

1. **Pick in Read the answers, for every kind of answer.** Each answer has Pick beside Put on stage: words, a choice (with the reason typed beside it, when there is one), a point on a scale, several choices, an order, one person's dots, one person's marks, and one person's sort. A dot or mark answer shows its own small picture in the list, with only that person's dots or marks on it, so the leader chooses by what it shows. Picks are the leader's alone, in the order they were picked.
2. **Show in order.** With answers picked, Show in order puts the first on every stage, unnamed; Previous answer and Next answer step through the rest (not Back and Next, which move between parts), and the panel says which one is up ("2 of 3"). Show the name stays a separate press for each answer. The row is a pager with fixed places, there from the first answer that can be picked: Previous answer at its start, Show in order or the count in its middle, and Next answer at its end, each an icon (‹ and ›) with its words as tooltip and aria-label, both always present and disabled where there is nowhere to go, and Show in order disabled until something is picked. So Next answer never becomes Previous answer under the pointer, and the first Pick moves nothing below the row (final real-call recheck, December 4, 2026: after one press of Next answer, Previous answer sat where it had been, and the first Pick pushed the card's buttons down about 36 pixels). Each answer's own actions keep their places too (Controls in the panel, rule 14). *Check: `tools/test/one-primary.test.mjs`.*
3. **One answer alone on the stage.** Each picked answer goes up as the one-answer pin does, so the stage, its privacy rule (no name until shown), and Take it down are unchanged. Words and choices show as words, with a choice's reason under it; a dot or mark answer shows that person's dots or marks alone on the question's picture (its part's picture, the slide, or the plain field, as the question was answered); a sort shows that person's piles, each with its cards. Words or a choice put up while the question is still open sit above it, so everyone else can keep answering; a dot, mark, or sort answer takes the stage alone, since it needs the whole picture or every pile, and the question returns when it is taken down. Every stage keeps what it showed until the answer's own view has been read, and never draws the part's title in between (final real-call recheck, December 4, 2026: for one to four seconds after Show in order every stage showed the part's title, then the answer). *Check: `tools/test/addon-lib.test.mjs`.*
4. **The same in open rooms, from the same code** (One panel everywhere). The host's question card has Read the answers with the same rows, Pick, Put on stage, Show in order, Previous answer, Next answer, and "2 of 3", drawn by `assets/pick-list.js` for both panels. As in a cohort, closing the question does not end the picking: the host's card keeps Read the answers for the question just closed, with its picks, until the next question is asked, so a discussion can start once everyone has answered (December 4, 2026: closing took Read the answers off an open room's card, while a cohort's stayed). A closed question's card offers no Close and no Reveal answers. The relay holds the host's picks and which answer is up only for the call: they go to the host alone, are cleared when the next question is asked, and are erased with the room. Every stage draws the answer that is up from the room, with no name: an open room has no Show the name, because its answers carry no names (Open rooms, rule 5). *Check: `tools/test/pick-anything.test.mjs`.*

## Put a dot on it (December 3, 2026)

Some questions are answered with a place rather than words: where you stand on a slide with two axes, where the bug is in a screenshot, or where a place is on a map (research/sessions-loop/R3-platforms.md, "Place your thinking"). Each learner gives their own judgment, and the class sees its thinking together, never a ranking of people.

1. **The part's picture is the field.** A dot question is answered on its part's own picture, or else on the slide the part is on; in an open room, on the slide the room is on. With neither, it is answered on a plain field.
2. **Each person places their own dots on their own copy.** One dot, or up to three when the leader allows it. A learner presses their own stage to place a dot, and pressing again moves the nearest one, so there is nothing to remove; their panel holds the same picture, smaller, with Send my answer, for anyone whose stage is closed. A dot is kept as where it sits across and down the picture, so it lands in the same place on a phone and on a wide stage.
3. **Nobody sees anyone else's dots until the leader reveals them.** Then every dot appears at once on every stage, one field of dots with no names and in no order. Only the leader sees the field in their panel before then. A dot question has no live results: Show everyone the results as answers come in is not offered for it, and a dot question is never saved with it on (found in the real call, December 3, 2026).
4. **The leader reads counts, not places by name.** The part's card says how many have placed dots, and Read the answers says who placed how many, never where.

## Mark it up (December 3, 2026)

Some questions are answered by marking the source itself: circle what you would cut, underline the claim you doubt, or draw the path a user takes (research/sessions-loop/R3-platforms.md, "Mark the source together", ranked first for annotation). It follows Put a dot on it in every rule, with a short stroke where a dot is a point.

1. **The part's picture is the field,** exactly as for a dot question: the part's own picture, else the slide the part is on, else in an open room the slide the room is on, else a plain field.
2. **Each person draws their own marks on their own copy.** One mark, or up to three when the leader allows it, each a short freehand stroke. A learner draws on their own stage, and each new mark past the limit replaces their oldest; their panel holds the same picture, smaller, with Send my answer and Clear my marks, since someone who wants to redo should not have to draw over themselves. A stroke is kept as points across and down the picture, close points dropped as it is drawn, so it lands in the same place on a phone and on a wide stage and stays small.
3. **Nobody sees anyone else's marks until the leader reveals them.** Then every mark appears at once on every stage, overlaid, with no names and in no order: the strokes are sorted by where each starts, so even the order they came in is gone. A stage shows at most two hundred marks and says how many more there are. Only the leader sees the marks in their panel before then, and like a dot question it has no live results.
4. **The leader reads counts, not marks by name.** The part's card says how many have marked ("2 of 3 marked"), and Read the answers says who drew how many, never what.

## Sort into groups (December 4, 2026)

Some questions are answered by sorting: which of these features would you keep, cut, or not decide yet; which user needs are about trust and which about speed (research/sessions-loop/R3-platforms.md, item 7, Desmos's card sort). The interesting part is never the right answer. It is the cards the class splits on, so the disagreements are the discussion.

1. **The leader gives the piles and the cards.** Two to four piles, each a short name, and two to twelve cards, each a line. A question keeps its piles first and then its cards as its choices, with how many piles there are, so every place that carries a question carries a sort too.
2. **Each person sorts on their own copy.** On their own stage, the cards still to sort sit in a row at the top and each pile is a column under it: a learner taps a card and then a pile, or drags the card there, and taps a sorted card to move it again. Their panel holds the same cards as rows, each with a button for every pile, which is how a phone at 320 pixels sorts. An answer is in only once every card is in a pile; the stage sends it then, and the panel's Send my answer says what is missing until then.
3. **Nobody sees anyone else's sort until the results are shown.** The results are a grid with no names: a row for each card and a column for each pile, each count shaded by its share of that card. The cards people split on most come first, marked at the edge, and the cards everyone agreed on fall to the bottom. A sort can have live results, like a choice, since a count says nothing about a person.
4. **The leader reads counts and, in Read the answers, each person's sort,** as they read each person's choice for a choice question. The part's card says how many have sorted ("2 of 3 sorted").
5. **Their sort beside the class's** (Ben, December 4, 2026). Once a learner's sort is in and the results show on their stage, through "Each person sees the answers after answering" or a reveal while the question is open, their own piles stay on the stage, still movable, labeled Yours, beside the class's grid, labeled Everyone. Moving a card sends their sort again and the grid follows, so they compare where they put each card with where everyone else did. Once the question closes, the stage shows the grid alone, as the reveal shows everyone. The panel is unchanged.

## Weight and touch: Weigh it up (December 24, 2026)

Some choices rest on one reason, and a list hides which. Weigh it up is a way to answer a question, beside One choice and Sort into groups. A leader picks it; no session has it until one does. (Ben, December 24, 2026: "better for users to decide how to use the tool rather than arbitrarily adding it to a session.")

1. **The leader gives the question and the two sides.** The reasons are two to eight lines. They can be written ahead, or left empty in a plan.
2. **The reasons can be the class's own words.** Use what people wrote lists answers to A few words, answers to Ask everyone for reasons, and the ideas from Propose and vote, each once and with no name. Those are the places where people are told, as they write, that their words may be shown. In their own words is planned with "Only your leaders read the answers", so its answers are never offered. The leader ticks the ones to use. It is there for the reasons, a sort's cards, and the choices of a question. A planned balance with no reasons asks nothing: its card offers Ask everyone for reasons, fills with what they send, and waits for Weigh these.
3. **Each person weighs on their own copy.** On their own stage they drag a reason to a side, or choose it and then the side. A press makes it heavier. The arrow keys do both. In the panel, at 320 pixels, each reason has a button for each side, then Light, Medium, and Heavy. A reason left off is an answer too.
4. **Nobody sees anyone else's until the results are shown.** Then every stage holds one balance, a slab for each reason on each side, as tall as the weight everyone gave it. While answers come in, each one falls onto it. The panel lists how many people put each reason on each side.
5. **Take it off is what the balance is for.** The leader takes a reason off, every stage loses it, and the balance swings to where the rest of the reasons leave it. A line says the same: "It leans toward Leave it out. With everything on it, it leaned toward Keep it." Anyone can also take one off on their own stage, which changes nobody else's, and cannot put back what the leader took off. While a question is open, a person's own balance stays under their hand: See everyone's and Change mine turn between the two. The leader showing the answers, or taking a reason off, turns every stage to everyone's, once a hand moving a reason has rested for five seconds. Someone who comes in after that sees everyone's, and Weigh mine if the question is still open. In an open room they weigh first, as with any question there, and then everyone's is a press away.
6. **It never says who is right.** There is no total, no percentage, and no name, and no person's weights are set beside another's. The leader reads each person's in Read the answers, as for any question.
7. **It moves only when weight lands, and then it stops.** With less motion asked for, or on a computer too slow to draw it, the balance is simply where it ends up. It makes no sound, since a panel's sound reaches the call. Someone who joins late, or whose connection drops, gets the balance as it stands.

*Check: `tools/test/weigh-it-up.test.mjs`, and Weigh it up in `supabase/tests/test_policies.py`.*

## Weight and touch: Place your stones (December 24, 2026)

A vote counts who likes a thing. It does not say what anyone would give up for it. Place your stones is a way to answer a question where each person has the same few stones and has to spend them all. A leader picks it, as with Weigh it up.

1. **The leader gives the question, two to six choices, and how many stones each person gets,** three to ten, five to start with. Each choice has its own name.
2. **The choices can be the class's own.** A plan may leave them empty. Then the part asks nothing when it opens: its card offers Ask everyone for choices, fills with what people write, each once and with no name, and waits for Ask with these. The question tells people their words may be shown.
3. **Everyone spends all of them.** An answer is in once every stone is down, never before, so nobody's say is larger than anybody else's. The database and the relay both refuse one that does not add up. A person can move theirs until the question closes, and the last full answer counts until the next one is full.
4. **By hand, by press, or by key.** On their own stage a person drags a stone to a place, or presses the place. With the keyboard, Left and Right move between places, Up puts one on, and Down takes one back. In the panel, at 320 pixels, each choice has a row of stones between a minus and a plus.
5. **Nobody learns where anyone's stones went until the leader shows them.** Until then every stage holds the same pile above a closed gate, which grows as each person finishes, with how many have placed theirs. Then the gate opens and the same stones fall where people put them. A person's own are thistle among the forest green, on their own screen only. Closing the question first keeps the gate shut, and Reveal answers is still there.
6. **Ask it again after talking.** The second time, a dashed line shows how high each place stood the first time, and its number says what it was. No stage says who changed; a cohort's leader reads that alone, as for any question asked again. A cohort has it with Ask it again or a part that asks an earlier question again, and a room in person with Ask again. An open room in a call asks a new question with no line.
7. **It does not pick a winner.** Places stay in the order the leader gave them, with no percentage and no name. The leader reads each person's in Read the answers, as for any question.
8. **It moves only when stones land.** With less motion asked for, or on a slow computer, the piles are simply there. Past nine hundred stones each one drawn stands for several, and the stage says how many. Someone who joins late gets the stage as it stands.

*Check: `tools/test/place-your-stones.test.mjs`, and Place your stones in `supabase/tests/test_policies.py`.*

## Weight and touch: Tie ideas together (December 24, 2026)

Sorting asks people to put ideas in piles somebody else named. Tie ideas together asks which ideas belong together, names no piles, and lets everyone's answers do the moving. A leader picks it, as with the other two.

1. **The leader gives the question and three to twelve ideas,** each written once. As with stones, a plan may leave them empty and take them from what people write in the call, with no names.
2. **An answer is ties.** Each is between two ideas, and a person makes up to twelve. The same two again unties them. One tie is an answer, and none is not. The database and the relay refuse the same malformed ones the page does.
3. **Tied ideas pull toward each other.** A person's own ties move the ideas on their own stage. Once the leader shows everyone's, the same ideas move to where the whole class pulls them: tied by everyone, side by side; by one of many, only a little nearer. A thicker tie is more people.
4. **No idea ever covers another, and every screen shows the same picture.** Where an idea sits comes from the ties alone, in a box of one shape that each screen scales, with no chance in it. The place of an idea on the stage means nothing by itself, only what it is near.
5. **By hand, by press, or by key.** Drag from one idea to another, or press one and then the other. With the keyboard, the arrows move to the nearest idea that way, Enter chooses, and Escape lets go. In the panel, at 320 pixels, the ideas are a list, with each tie below it and Untie beside it.
6. **Press an idea to read it.** Once everyone's are shown, pressing one keeps what it is tied to and fades the rest, and a line says each with how many people. That line, and each idea's own label, are how a screen reader has the whole picture.
7. **Nobody learns what others tied until the leader shows them,** or until they answer when the question says so. The leader's panel has it first: any three or more ideas that at least half the people tied into one, then each tie with its count. Names are only in Read the answers.
8. **It moves only when a tie is made or shown.** With less motion asked for, or on a slow computer, the ideas are simply there.

*Check: `tools/test/tie-ideas.test.mjs`, and Tie ideas together in `supabase/tests/test_policies.py`.*

## See the answers after answering (December 4, 2026)

A learner commits to their own answer first, then compares (research/sessions-loop/R3-platforms.md, item 6, Desmos's "classmates' answers appear after you answer"). It is a setting on a question, not a kind: any question but In their own words can have it.

1. **The setting is "Each person sees the answers after answering",** beside "Show everyone the results as answers come in" when a leader asks a question, on the part in the Plan page and the Drive editor, and in an open room's Ask a question.
2. **Once a person's answer is in, their own panel and their own stage show the results,** exactly as the leader's reveal shows them, with no names: the bars, the words, every dot or mark, or the sort grid, which on their stage sits beside their own sort ("Their sort beside the class's", Ben, December 4, 2026; Sort into groups, rule 5). Before they answer they see nothing of anyone's. Their stage says "Your answer is in. Here is how everyone has answered so far." They can still change their answer until the question closes (rule 7).
3. **It never shows anyone more than a reveal would.** The leader still reveals to everyone when they choose, and a leader who never reveals still has a class that compared. The database gives the results only to someone in the cohort whose own answer is in, and an answer being changed hides them on that person's screens until it is sent (rule 7).
4. **A learner's panel reads the results again every fifteen seconds while such a question is open,** since other people's answers reach it by no change it can hear. In an open room the relay sends the results (counts, words, dots, marks, and the rest) only to the leader's devices, to everyone once they are revealed, and, for this setting, to each person whose own answer is in; everyone else is sent how many have answered and nothing more, so reading the network traffic shows nothing early. *Check: `tools/test/rooms-answer-visibility.test.mjs`.*
5. **The setting is chosen for one question at a time** (a real call, December 4, 2026: the box stayed ticked for the next question). A leader's Ask a question form starts unticked after each question it asks, and a planned question follows only its own plan's setting, never a box left ticked in the panel. An open room's form is drawn fresh for each question, so it already does. *Check: `tools/test/panel-words.test.mjs`.*
6. **The leader's stage line says Answers to only once answers are on everyone's stage.** Counts that only one person sees after answering leave the line at The question, so it never claims answers are showing before a reveal (a real call, December 4, 2026). *Check: `tools/test/addon-lib.test.mjs`.*
7. **Changing an answer hides everyone's again until the change is sent** (December 4, 2026). The first rule held only for a first answer: a learner who had answered saw the class's results while they changed theirs, so they could compare, then commit. Commit first, then compare, every time: as soon as anything in a sent answer is changed and not yet sent (another choice, words typed, a dot moved, a card in another pile, a new order), their panel and their own stage hide everyone's answers, a dot or mark question's other dots and marks included, until they press Change my answer; then the results come back. A change that ends where it started shows them again. There is no Take back my answer: the answer stays in, Change my answer stays the one filled button, and a learner who wants to rethink just starts changing. A reveal is the leader's, for everyone, and never hides. Where a press sends the answer itself (a choice or point on the stage, a dot or mark in an open room's panel), the change is sent as it is made, so nothing is ever unsent there and nothing hides. In an open room the same holds for words, an order, and a sort. *Check: `tools/test/see-after-change.test.mjs`.*
8. **In an open room the screen holds what a person last chose.** On a slow line they can change an answer again before the last one has come back: the next press builds on their last, an earlier answer returning never replaces a newer one, and one the room refuses is taken back off the screen. *Check: `tools/test/rooms-quick-changes.test.mjs`.*

## Board templates (December 4, 2026)

A board starts with the part's prompt and a structure, not an empty field (research/sessions-loop/R3-platforms.md, item 5; the setting is in PLAN-DESIGN.md, "Board templates"). The board itself is unchanged: every tool, notes, votes, follow, lock, and clear.

1. **A small fixed set, each named for the shape it draws:** Blank (the default), Two columns, Timeline, Map (2×2), and Four parts. An On the board part can still start from one of the course's own templates (Read one real prompt, and the others). Nothing else is offered: a structure a leader wants beyond these, they draw on the board.
2. **A template is locked background:** the part's prompt as the heading, then the shape with the words the leader typed (two column labels, a timeline's two ends and its marks, a map's four axis ends, four headings). Notes and drawing go on top and never move it; a leader can unlock a piece from its menu. A note starts in the first column or part, under its label.
3. **It is laid only on a board nothing was ever on.** If the board has anything, even something since erased, it opens as it is; work is never drawn over. Each On the board part has its own board (rule 5), so a later part's template never lands on an earlier part's work.
4. **Whoever first opens the empty board and may draw lays it, once, for everyone.** Its pieces have fixed names, so two people opening it at the same moment make one copy, and it is saved with the board like anything drawn.
5. **Each On the board part is its own board** (Ben, December 5, 2026, asked how a second board part should start: "Each part its own board", in place of keeping one board for the session that a leader clears). Every On the board part opens a fresh board of its own, laid with that part's template, and going back to an earlier part brings that part's board back as it was left. The board's link carries the part (`&p=<part id>`), so a board opened from the panel, the stage, or another board of the session finds the same one, and the database keeps one board per session and part (`boards.part_key`, migration 20261209010000). A board opened with no part (the Board tool on a part that is not On the board, or an old link) is the session's own board, and the boards made before this rule stay as the board of their session's first On the board part, or as the session's own board when it has none. Each room's own board takes its breakout part's template (In groups), headed by what the rooms are for unless the part names its own heading; a room's board is already its own, one per room and launch, so the part only lays its template there. The session page lists each part's board by the part's name. In an open room the relay keeps one drawing per part the same way (rule 7): Draw together on a part puts up that part's drawing, Start a new drawing clears only the drawing that is up, and the relay holds at most eight parts' drawings in a call, each within the one drawing's limits, dropping the one used longest ago past that. *Check: `supabase/tests/test_policies.py` (a board per part), `tools/test/room-logic.test.mjs`, `tools/test/session-plan.test.mjs`.*
6. **It fits Meet's stage beside a tile whole** (about 765 by 430, at 60 percent), so its words and a note's words stay readable, and fills a larger stage up to full size. On a stage the board fits everything on it, the template and any notes, when it opens, when the first thing arrives on a board that opened empty, and each time the stage changes size, until that person moves the view themselves (scrolling, zooming, drawing, or following someone); after that their view is theirs. A real call on December 4, 2026 found why once was not enough: a learner's stage opened while Meet's panel narrowed it, fitted that small size, and stayed at 20 percent when the panel closed and the stage grew to about 885 by 500, the template a strip in its top-left corner. A room's own board on its stage (The rooms, rule 8) fits the same way. *Check: `tools/board/template-check.mjs`.*
7. **In an open room, Draw together lays the same template,** under whatever the host drew ahead in the Drive editor. **An open room's breakout rooms take their In groups part's** (December 4, 2026): the launch carries the part's board setting (its shape, labels, marks, and heading) through the relay to every room's call, and the first press of Put our board on the stage in a room lays it on that call's drawing, headed by the part's heading or else by what that room is for, only if nothing was ever drawn there (rule 3; the relay's `lay`, which takes template pieces alone and refuses a drawing that has anything). The room's stage fits it as rule 6 says: when the first thing arrives on the empty drawing, and each time the stage changes size until that person moves the view (a check at 320 px on December 4, 2026 found the template laid but off the view, with only Scroll back to content showing). The Drive editor's In groups part has Board starts as, as a cohort's does (PLAN-DESIGN.md, Board templates), and a cohort's breakout part keeps its setting when it goes into a file. The Breakout rooms tool, with no part, launches onto blank boards. *Check: `tools/test/open-room-board-template.test.mjs`.*
8. **A note's writer and Vote sit under it at the board's zoom, and leave it when zoomed too far out to read** (December 4, 2026). Below 55 percent the row no longer shrinks with the board, so at 20 percent it sat far larger than its note, the writer's name cut to its first letter ("b." for benhstest1) beside a Vote bigger than the note's words. Under 55 percent a note is only its card; zoom in, or let the stage fit, and its writer and Vote return. *Check: `tools/test/board-lib.test.mjs` (cardScale).*

## A tied guest is that member

Ben, November 6, 2026: "If I have tied that new google account to their account within Human Shaped, it should registar as that user." Once tied, someone is that member here: their name, their app, their place in the queue, their answers, their reactions, and their board notes (`who()` in the panel, `private.claimed_member` in the database).

## Running a session again

Ben, November 10, 2026: "sometimes a cohort member has to miss a session. They could watch the recording, but they obviously won't get as much out of the experience as if I was running the session again for them. I'd love to be able to load up any previously built session if I am logged in correctly to the add-on." Asked where, he chose any call he is signed in to; asked where the work goes, he chose that session.

1. **A leader picks the session, in any call.** In a cohort's call, Plan starts with the session's name and Run another session, a list of the cohort's sessions. In any other call, a signed-in leader's open room offers Run a cohort session before anyone starts. Choosing one makes the call that cohort's, running that session, for three hours or until Back to the schedule. The list holds every cohort the leader leads, drafts and finished ones too, so a course can be run before it is open.
2. **Everyone in the call follows.** Every panel watches which session its call runs and opens again when it changes, once per change. Members come in as themselves, and anyone else as a guest the leader can tie to a member. A call that is another cohort's own, or is running another cohort's session, is refused.
3. **The work goes to that session, beside the first run.** Answers, posts, and what people do are saved with that session, and nothing of the first run changes. A makeup's recording is never put in place of the first run's.
4. **The leader sees it is a rerun.** The top of the panel says the session's name and "again" (Week 2 again, or Session 4 again) while it lasts.
5. **A draft runs for its leaders alone.** A leader can run a draft's session in any call to try it, and nobody else in that call follows it, becomes its guest, or can run another session over it.

## One call, many sessions

Ben, November 30, 2026: "I'd like to be able to start and stop sessions that I've pre-built (i.e., I'd like to be able to do the kinetic slides demo and then launch the Ideasatplay session without having to quit out of the google meet session and relaunch it."

1. **Every session a host made is one list.** An open room's lobby, and the running session's name with Change at the top of Now, list the session files in the host's Drive and, for a leader, each cohort's sessions folded under its name.
2. **Choosing one switches everyone.** In an open room the running session ends for everyone and the chosen one starts from its top. A cohort session makes the call that cohort's (Running a session again). In a call running a cohort session again, Plan lists the Drive's sessions too: the file is read from that click and handed to the open room, which starts it.
3. **The stage comes along.** A stage of the other kind asks its panel who it is, and the panel sends it to the stage this call runs now (RoomLib frame `go`), keeping Meet's own parameters on its address. Nobody restarts Meet's activity, and the panel never asks Meet for a second one.

## Seeing inside the add-on

Ben, November 30, 2026: "please build an unobtrusive way to fully see inside of the Google meet add-on for the purposes of building and testing." Meet runs the add-on in frames no outside tool can read, so the frames report out, on purpose and only when asked.

1. **Off for every call until switched on.** `tools/diag.sh on <code> [minutes]` switches one call on, for at most two hours, with a key kept in the login Keychain. Nothing else can switch it on.
2. **Only a leader's panel, or a signed-in host's, asks.** Learners' frames never contact it. The stage joins when its own panel tells it.
3. **What the frames send while it is on:** their versions, what they log, errors, failed requests (addresses without their queries), and, on `tools/diag.sh snap`, a snapshot: the frame's words, its controls, its state in brief, and the names (not values) of what it stores.
4. **It shows.** A six-pixel dot sits in the corner of each frame while it is on, so no session is ever watched without a sign.
5. **Only the key reads it, and it does not last.** It is erased an hour after it switches off.

## Parts brought from Course Builder

Ben, November 10, 2026: "Quiet student should function based upon any data that we can actually use (someone who hasn't done any reactions is an indicator, someone who hasn't shared anything yet is another indicator)."

1. **A part's document goes on the stage.** A part with a document and no slides shows the document, framed (a Google file in its preview). A part with both shows its slides, and Now offers Show the document and Back to the slides, which every stage follows (show_state stage `doc`).
2. **People are featured by name, one or several at once.** Any part set to feature someone offers in Now how many (up to eight, starting from the part's own number) and whom: at random, someone quiet so far, or someone who chose a given answer to the newest choice question (Course Builder's Voting filters). The picks show with why (no reactions, no answers, nothing shared, not in the queue, no requests), then Feature them or Pick again. Quiet is counted from this session's reactions and stances, answers, posts, the queue, and requests, among the people in the call; anyone featured already goes to the back (RosterLib.toFeatureMany; show_state stage `people`, logged as people:<ids>).
3. **A debrief shows the earlier question's answers.** A part pointing at an earlier question part pins that question's answers, closed or open, with counts for everyone, and nobody answers there. A part can also ask an earlier question again (Course Builder's Repoll), and the stage shows the first time beside the second.
4. **A question asks as it was written.** A part's own setting decides whether people see the counts.
5. **Breakouts start as the part says.** As many rooms as its group size needs (Course Builder's "groups:<flavors>:<most per group>"), never an empty one, with its minutes and random sorting, fill the breakout tool, fixed so the rooms previewed are the rooms launched. Each flavor's document is dealt out to the rooms in turn: the leader sees the list, and each learner in a breakout room sees their own room's. A breakout part's group workbooks are dealt out the same way: each room answers its own copy together in the panel, saved as they go, and the leader reads every room's on the session page.
6. **One written answer can go on every stage.** Ben, November 11, 2026, said yes to the audit's list, including "Put a chosen written answer on the stage." Under Read the answers, a leader presses Put on stage beside one answer; it goes up without its author's name until the leader presses Show the name. Every panel reads it through `on_stage()`, which gives only what a leader put up.
7. **A room's work goes on every stage for its debrief.** Each room's work lists the breakout rooms with Put on stage: the room's people and its workbook answers, read through `on_stage()` (Course Builder's Feature Breakout Groups).
8. **The same rooms can meet again, from any leader's panel** (December 3, 2026; K1 row 5). The breakout tool reads the rooms launched before from the database (an ended breakout room keeps its people and its session, and a launch's rooms end together), never from one browser, so a second leader on another device can launch them. It offers Same rooms as last time (the last launch in this session; Course Builder's Re-run Breakout) and Rooms from Week N (the last launch of the latest earlier session that had rooms). Each room keeps its name and whoever of it is still in the cohort; anyone new is listed under Not in a room yet (rule 9).
9. **Late joiners are placed and anyone can be moved, by the leader** (December 3, 2026; research/sessions-loop/K1-breakouts.md rows 13 and 14). While rooms run, someone here with no room is listed under Not in a room yet with Put in Room N (the room with the fewest people, then the fewest arrived), and one Move row moves anyone to another room (`place_in_breakout`). Their panel shows the new room within fifteen seconds; they change calls themselves, because nothing in Meet can move a person.
10. **A room has a name and may have a prompt of its own** (December 3, 2026; K1 rows 7 and 16). The launch setup shows each room as a box with its name (Room 1, Room 2, and so on, which the leader can change) and an optional prompt, above the people in it; the names and prompts go to `launch_breakouts`. Every room choice in the setup (each person's Room for menu) takes a new name as it is typed (filming, December 4, 2026: room 1 renamed Message still read Pricing there; `BreakoutsLib.relabelRooms`, checked in `tools/test/filming-fixes.test.mjs`). A prompt follows its place in the list, so one typed before Same rooms as last time still goes with that launch. The leader's running list shows each room's name and prompt; a learner's panel names their room, with its prompt, both before they go (Your room: Pricing) and inside the room, where the name is the card's title.
11. **The way back is always there** (December 3, 2026; K1 row 15). Inside a room, a learner's card carries Back to the main call for as long as the rooms run, as Meet's own Return to main call does, not only after a call back. The leader's list marks who came back early (Back in the main call: Ana): someone whose panel was seen in the room this launch and is now open in the main call, and not in the room. Someone who never went is not counted as back. Ben, December 3, 2026: "Always, leader can hide it." The launch setup has one checkbox, Learners can come back early, checked by default and set again for every launch, for activities where leaving early would break the group; with it off, the card shows Back to the main call only once the leader calls everyone back or the time is up, as before. It is kept on each launched room (`groups.back_on_own`), so every panel of that room reads the same answer.
12. **A message can go to one room** (December 3, 2026; K1 row 16). The leader's message has one To picker beside Send: Every room, or one room by name. A room's panel shows the note to it and the note to every room, newest first, each labeled with who it was sent to; the leader's list says what each room sees. A note to one room is a `note` signal naming the room (`live_signals.group_id`), allowed only for an open breakout room of the same cohort.
13. **The leader sees what each room is doing, and which room is quiet** (December 3, 2026; K1 row 21). Each running room shows its last activity in a few words with how long ago (Saved work, Asked for help, Took a turn on the room board, Ana arrived), from what the panel already reads: group workbook answers, help requests, the room board's state, and presence. A room with nothing new for five minutes, or nothing at all five minutes after launch, is flagged (Nothing new for 6 minutes) and the flag clears when the room does something. Never anyone's microphone, camera, or talk time: rooms have no talk time, by decision, even a room that agreed to be recorded (rule 14). Practice with pretend learners shows the same line, with one room that stays quiet (flagged after one minute, since practice lasts three).
14. **A room is recorded only when its leader asks and nobody in it says not this time** (December 4, 2026; research/sessions-loop/K5-breakout-recording.md, route a). Ben chose: "The leader turns it on at launch, and any member can choose 'Not this time' before it starts"; "The cohort's leaders and that room's members" watch it; and it feeds "Watching only, with no talk time or reading." The launch setup has a second checkbox, Record the rooms, beside Learners can come back early, unchecked by default and cleared after every launch, kept on each launched room (`groups.record_asked`); a cohort's standing rooms never offer it. Each room's card then says the leader has asked, for the leaders and this room only, with Not this time for everyone in the room and Record this room for anyone on a computer (a phone cannot capture a Meet tab, so it only declines). Record this room opens the recorder in its own window in room mode (`/record/?c=…&s=…&g=<room>`) with a room notice to read aloud and the same tick and tab picker; the room's row is made only once capture has begun (`start_room_recording`), and a Not this time pressed first refuses it, so that room is Not recorded and its card says someone chose Not this time, never who. Nobody can take a Not this time back, a leader included. While it records, every panel in the room shows the recording line, naming who is recording; Call everyone back stops it. The leader's running list shows each asked room as Recording (by whom), Not recorded, Recording declined, or Recorded, from `room_recordings` and `room_recording_declines`. The file goes to the recorder's own Drive, shared with meet@ and with the cohort's leaders as readers, and its link goes on the room's row only, never on the session's recording, so the session page lists it under Rooms for the leaders and that room's members, and nothing (talk time, Drive's transcript, words) ever reads it. *Check: `supabase/tests/test_policies.py` (recording breakout rooms), `tools/test/room-recordings.test.mjs`, `tools/test/signals-lib.test.mjs`.*
15. **Every breakout room is a fresh Meet call** (December 4, 2026; K1 row 23). Ben, December 4, 2026: "I want new google meet calls to be generated for breakouts whenever breakouts are added to a session either from the plan page or from a human shaped session that is being developed on the fly (with the tools in the add-on)." There is no switch: every launch, from a planned rooms part or from the setup alone, makes one Meet call per room in the leader's own Google account (Meet's `spaces.create`, open to anyone with the link so learners and guests from any account join without knocking) and the rooms launch in those calls. Google is asked at most once per session: a token is kept for the tab while it is valid, and when one is needed its window opens from the Launch press itself (the panel loads Google's sign-in as soon as the launch setup shows), asking without a choice of account when the grant already exists. Google's answer has ninety seconds and making the calls has twenty: in the first real call (December 4, 2026) Google's window opened behind Meet, nobody answered it, and the launch waited with no end, so at the limit the rooms launch anyway and an answer that comes later is ignored; a later run showed that choosing an account the first time, through Google's unverified-app screens, takes longer than twenty seconds, so the token waits longer than the calls. A closed window falls back at once; a blocked one can call nothing back, so while the calls are being made the leader has Use the saved links now (real call, December 4, 2026). Any failure after the sign-in (an error, a quota, the twenty seconds) launches the rooms from the saved links; a sign-in that was closed, refused, or unanswered launches nothing and offers Try again (C1-a, December 9, 2026; The rooms, rule 17). Then the leader's panel says one line and nothing more: The rooms used the saved links. A cohort's standing rooms keep their own links. A cohort's old `details.fresh_rooms` is ignored. Nothing else changes for learners: their room card, its Join button, and the way back are the same either way. Open rooms do the same with no pool behind them (Open rooms' tools, Breakout rooms). *Check: `tools/test/fresh-room-calls.test.mjs`, `supabase/tests/test_policies.py` (fresh calls).*
16. **Each room's line counts who is in its call from Meet's own list** (December 4, 2026; research/sessions-loop/K7-breakout-control-center.md). Ben, December 4, 2026: "As long as it doesn't cost us anything, knowing who is in the call but hasn't opened the add-on yet is valuable information (it shows who is following instructions and participating)." While the rooms run, the leader's panel, and only the leader's panel, reads each room's call with the token it already holds for making the calls (`meetings.space.created`, which reads only calls this app made): the conference going on now (`conferenceRecords.list`, filtered by the call's meeting code and `end_time IS NULL`) and who has not left it (`conferenceRecords.participants.list`, `latest_end_time IS NULL`). That is two free reads per room every twenty seconds, slower after a failure (forty, eighty, then every two minutes), stopped for that launch when Google refuses (401 or 403), and none without a token: no Pub/Sub, no server, nothing paid, and nothing kept. A Meet participant is a member only through a Google account that member tied to Human Shaped (Any Google account merge; `google_people()`, for a cohort's leaders); anyone else shows by the name Meet gives them, and a panel open in the room's call counts as in it even before Meet's list has them. The running list says *2 of 3 in the call*, then *Kofi has not opened Human Shaped*, *Lee is not in the call yet*, *Ben is visiting* (a visit is always seen), and *Also in the call: Guest 7*. Without a reading (no token, a refused or failed read, a cohort's standing rooms, whose calls this app did not make), it falls back without a word to who has Human Shaped open, in the old words (*1 of 3 there*). Never a microphone, a camera, talk time, or words. *Check: `tools/test/rooms-view-lib.test.mjs`, `supabase/tests/test_policies.py` (the rooms on the main call's stage).*
17. **Two leaders run the same rooms** (December 4, 2026; research/sessions-loop/K1-breakouts.md row 17). Every leader of the cohort in the call sees the same rooms, people, clock, messages, and calls for a leader, because all of it is read from the database, and either can call everyone back, add time, move someone, or end the rooms. What is being set up for the next launch lives with the session, not one leader's browser (`breakout_setups`, one row a session, read and written only by the cohort's leaders): the room count, the minutes, who was moved to which room, each room's name and prompt, and the two checkboxes are saved as a leader changes them and reach every other leader's panel within seconds, so a second leader on another device sees the same setup and can launch it, or launch Same rooms as last time. A change from another leader waits while this leader is typing in the setup. After a launch the setup starts fresh as before (prompts, moves, and checkboxes cleared; names, count, and minutes kept). Who has been in which room this launch comes from the minute rows every panel keeps (`session_events`), not one tab, so every leader's list says who is Back in the main call. A room's call for a leader is answered by one: Go to the room says that leader is going (`live_requests.going_by`, on the database's clock), every other leader's panel shows *Ana is going* in place of Go, and the room's own card says *Ana is on the way*. The first press wins, nobody can say someone else is going, and either leader can still mark it Done. Learners never see a setup. A leader is never dealt into a room: the people a launch deals, places, or moves are the cohort's members and the call's guests with Human Shaped open, never any of the cohort's leaders, even a co-leader whose earlier visit as a guest left a `call_guests` row with no member tie (real call, December 4, 2026: the second leader was dealt into Room 2 as a learner). A leader who still has a guest row is listed under Leaders in People, never under Guests. A room that asks for a leader carries Go to the room and Done on its own line in the running list, beside *Kofi asks you to come*, in place of Visit (real call, December 4, 2026: the line said who asked, and its Go to the room sat two screens down); the asks list keeps the same row as well. Both are tonal and text, never filled, since the panel's one filled button is the bar's. *Check: `tools/test/breakouts-cohosts.test.mjs`, `supabase/tests/test_policies.py` (two leaders running the same rooms).*
14. **What a part is for shows with it.** A part's purpose (Course Builder's activity learning goal, or a leader's own) shows at the top of Now for everyone in the call.
15. **Pre-class work starts the debrief.** A leader's Now holds Pre-class work: how many answered each of the session's own workbooks, the counts for each choice, and each written answer with Put on stage, which goes up without its author's name until Show the name (show_state stage `work`).
## Words for the session in the call (December 4, 2026)

Ben, December 4, 2026: "I don't know why we continue to use the language of 'show my app' in non-cohort sessions that likely have nothing to do with app development. We need a sanity check for all of the interface elements to make sure that they make sense for the people who would actually be clicking them." The audit: `research/sessions-loop/D6-panel-words.md`.

1. **Two kinds of session, one panel.** A weekly cohort's session is people building an app with AI, so its learners show their app. Every other call is an open room: any teacher or facilitator, any subject, any group, a session from Drive included, and a cohort of its own shape (a course of any subject) takes the open room's words wherever an app would be named.
2. **An open room never shows app, GitHub, cohort, or repository words,** in the panel, the Learners see card, the tools, or its stage. Its "show" verb is about work: Show your work, then Show a website (the learner's own page, put on everyone's stage the way the leader's Show a website tool does; Ben, December 4, 2026: "you aren't sharing a link... You are sharing a website or embedding a website") or Share my screen, and the leader's tool Ask for work. *Check: `tools/test/panel-words.test.mjs`, seen failing on the words this replaced.*
3. **The words that differ live in one table** (`assets/panel-words.js`, `PanelWords.words(kind)`), keyed `cohort` and `open`, with the same keys in both. The panel, `AddonLib`, and the stage take them from there; no place decides its own words with a conditional.
4. **Leader on screen, never host.** Whoever presses Start leads the session: Take over as leader, Make leader, Your leader chooses what goes on the stage.
5. **A leader's tools say what they do to the room, with the same names in every panel:** Ask a question, Start a timer, Put up instructions, Ask for work, Show a website, Show a video, Give everyone a model, Propose and vote, Draw together, Workbook (the Plan page's part), Breakout rooms, Clear stage.
6. **One name for each way to answer,** the Plan page's, in the panel and the open room alike (`LiveLib.QUESTION_KINDS`): One choice, Several choices, A scale, A few words, In their own words, Put in order, Put a dot on it, Mark it up, Sort into groups. *Check: `tools/test/panel-words.test.mjs`.*
7. **A sort's piles and its cards are named apart** wherever a question is summed up (Learners see: Piles as the buttons, then Cards and how many to sort), never one row mixing them.
8. **An open room keeps no app or repository pitch:** its lobby, a guest's panel, and its closing stage invite people to use the tools in their own call, and nothing else. That invitation, Use it in your own call, goes to `/meet/`, Sessions in Google Meet (PAGES.md), from `PanelWords` `endHref`. Keeping slides is Drive's (Keep them in your Drive); the GitHub keeping and the GitHub username lookup left the open room, and a pasted link to an account or repository still works.
9. **No phone.** The way in for anyone without the add-on says Without the add-on.

## Open during this part (E4, December 9, 2026)

A part from a Drive session that holds items to open (PLAN-DESIGN.md, "What to open during a part") shows them while it is the part on now, and only then, in both panels:

1. **A learner's panel** gets one group under what to do now, **Open during this part**, with each item as a row: its kind's icon and its name, opening it in a new tab. No count, no caption. It goes when the part changes.
2. **The leader's card** shows the same rows inside the part's own section, so the leader can open what learners are opening. No stage action of its own: Show a website stays the way to put a page on everyone's stage.
3. One row component for pre-work and part items, in the editor and both panels (`PreworkLib.row`), so an item looks the same wherever it appears. The host sends the part on now's items to the room (`open` in tools/rooms/room-logic.js, at most 6), and sends none when a part without any comes next.
4. A cohort session's parts (database scenes) do not have this yet; it is a Drive session's part field. Parity with cohort scenes waits until a cohort editor can attach items.

## Open rooms' tools in cohort sessions

Ben, November 11, 2026: "I want you to bring everything in from our work on open rooms. There is no reason to wait until after the session, as I want to test the items we worked on for open rooms within the session."

1. **The call's own room carries them.** A cohort panel also joins the room keyed to the call's Meet code (CohortRoom, over RoomClient), only for these tools; the session itself stays with the cohort. A leader opens the room the first time they use one. Nothing in the room is kept after the call, as in an open room.
2. **Show a website.** A leader's tile takes any link pasted whole and works it out as open rooms do (a GitHub account's or repository's Pages site, or any address checked first and refused plainly if it will not be shown inside another page). Everyone gets their own working copy on their stage.
3. **A clock.** A leader starts one to ten minutes with what it is for; it sits as the part's clock at the top of every stage until it runs out or is stopped.
4. **Propose and vote.** A leader opens it with a prompt. Everyone proposes ideas and votes, in their panel or on their own stage, and the stage shows the ideas with their counts. A leader takes it off the stage or clears it.
5. **Stances.** Agree, Not sure, and Disagree sit beside the reactions on each stage's strip and in a learner's panel, and the stage shows the counts above the strip.
6. **A cohort pin wins.** When a leader puts anything of the cohort's on the stage, the room's website or ideas come down.

## Open rooms

Ben, November 7, 2026: "I'd like for the add-on to be usable by anyone as a set of presentation tools." And: "I want to make it as easy of a pipeline as possible."

Any Meet call that is not a cohort's is an open room. The panel looks up the call before it asks anything of anyone, so a stranger's first screen is Start a session, with no account made and nothing to sign in to.

```
Host                           Everyone else
+------------------------+     +------------------------+
| Title            4:32  |     | Title                  |
| Stage on · 12 tabs open|     |                        |
| Now Slides Tools People|     | Now  Yours             |
|                        |     |                        |
| this slide's notes     |     | the one thing asked    |
|                        |     |                        |
| [Back] [Next slide   ] |     | reactions, one row     |
+------------------------+     +------------------------+
```

The rules above hold here too. What differs:

1. **A room is the call.** Its address is the Meet code. Whoever presses Start is the host; if the host is gone for a minute, anyone can take over. The host can hand it to anyone in the room.
2. **Nothing is kept.** A room lives on Cloudflare, apart from the cohorts' database, and is erased when the host ends it or a day after its last change. The talk stays in the host's own browser until they keep it in a repository. The one exception is the host's own Drive file (rule 16).
3. **Notes never leave the panel.** Only the slides go to the room.
4. **Each stage connects for itself.** Unlike a cohort's stage, an open room's stage needs no panel: it takes what it shows from the room, and what a person does on it goes straight to the room.
5. **Answers carry no names.** The stage counts them. The host reads the words, without names, and can pick any answer to put up alone, still without a name (Pick for discussion, rule 4).
6. **A website runs in its own frame.** Everyone gets their own working copy. A site at its own address keeps its own origin; a repository with no site is shown from its files at one commit, sealed to scripts and forms. The room says when such a repository has a new version, and the host decides when it reaches the stage.
7. **Not everyone installs.** People can use the room's link, `/room/?<code>`, on any device, with no add-on. Meet's phone apps cannot run a web add-on (Android runs only add-ons built as Android apps, iOS none, November 28, 2026), so the room page holds the stage and the panel together, and the welcome on the Meet stage shows the room's address and a code to scan. `/room/` alone asks for the call's code.
8. **Slides are edited on the slide.** Ben, November 9, 2026: "I don't understand why we are back to the plain text slide editor instead of allowing for editing on the stage." The Slides tab shows the deck as pictures (press one to show it) and Edit on your stage, which opens the cohort's slide studio on the host's own stage only. Everyone else keeps seeing what was there until the host presses Done. Text is one press away inside the studio, never the first thing.
9. **Every tool says what it is for, in words that say how it works.** Ben, November 9: "Each link/feature needs to have a purpose and make sense," and "Words we use for features should be descriptive and help users to know what they are for without having to try everything out." Names come from the lexicon in DESIGN-KIT.md, and one word never names two features. **Propose and vote** opens only with the host's prompt: everyone proposes ideas and votes for the ones they would choose. It is not a board, because nothing on it is placed or moved. **Show a website** lists the host's own GitHub Pages sites to choose from, or takes any link pasted whole and works out how to show it: a GitHub account lists its sites, a repository (or a file or folder in one) shows its Pages site or else its page, and any other address is checked first and refused plainly if the site will not be shown inside another page. Nobody types a path inside a repository, and nobody pastes HTML.
10. **Nothing covers what is shown.** The foot of every room's stage holds the buttons for reactions and stances, and above them a lane where sent reactions float up and fade. The stage's views end above both. A running clock is the whole stage when the stage is clear, and a small pill at the top right over anything else, a page and the board included.
11. **Breakout rooms are fresh Meet calls** (December 4, 2026; Ben, in breakouts rule 15: "new google meet calls to be generated for breakouts whenever breakouts are added to a session"). Send everyone to a room, from the Breakout rooms tool or a planned In groups part, makes one Meet call per room in the host's own Google account (open to anyone with the link) and deals everyone here but the host into them, with nothing to paste and no Make a Meet link. The rooms are the part's or the Rooms field's count, or one for every four people here, never fewer than one or more than twenty, and never more than the people here, the cohort's rule; the Rooms field shows the count the room boxes use, so the two always agree. Links kept in an older planned part still win. Google is asked at most once per session, from the press itself, with the same twenty-second limit. An open room has no saved links, so if Google signs the host in and still cannot make the calls in time, the host's card says so (a missed sign-in is rule 22) in one line (Google could not make the calls. Paste a Meet link for each room.) and shows the box for pasted links, which the next press uses: one link for each room launches (links beyond the Rooms count go unused), and too few say how many more without asking Google again (Paste 1 more Meet link, one for each room.). Filming, December 4, 2026: with Rooms set to 1 the list kept two room boxes, and one pasted link answered Google could not make the calls again, because the box needed two links and the press went back to Google. *Check: `tools/test/filming-fixes.test.mjs` (`BreakoutsLib.pastedRooms`, `openRooms`); the rooms Worker takes one link (deploy it before the site).* The setup is the cohort's, in the same words (breakouts rule 10 and 11): Rooms, Minutes (ten to start), a box per room with its name (Room 1, Room 2, and so on) and an optional prompt, and Learners can come back early, checked for every launch. A planned In groups part launches with its own minutes and the same checkbox. Launching puts The rooms on the main stage (The rooms, rule 1).
12. **Breakouts reach the rooms** (December 4, 2026; K1 row 22). Ben, December 4, 2026: "Are we making breakouts only work in cohort sessions and not sessions that are only running out of Google Drive? I'd like breakouts to work for both." Each room's call has a room of its own on the relay, and the main call's room tells it, when the host sends everyone, which call it came from, and lets it go when the rooms end (a link lasts at most six hours). A panel opened in a room's call joins the main call's room as well, naming its own call, and gets only its own room's part. It is not counted among the people in the main call, and it cannot run anything there but its own room's call for help and its mark. Nothing else changes for anyone: the add-on, the room page, and the main stage are the same.
13. **One panel, the cohort's room card** (breakouts rules 10 to 12, The rooms, rule 5). Inside a room's call with no session of its own, the panel is the room card the cohort's panel draws, from the same code: Your room and its name, its prompt, the rooms' clock with the two-minute words and the thirty-second words, the host's message to every room and to this room, newest first, Ask your leader to come (one call a room, taken back only by who asked; *Ben is on the way* once the host says so), What your room shows when everyone is back, and Back to the main call unless the host unchecked it. Put our board on the stage opens that call's stage with the room's drawing for anyone in it (The rooms, rule 8). When the clock reaches zero, or the host calls everyone back at once, it becomes Come back to the main call. A room marks one thing to show as a few words or a link to what it made, in one box (an open room keeps no workbook, board, or app list for a room); the marked one is outlined, a second press unmarks it, and anyone in the room can change it until the call back.
14. **The host's running list is the cohort's** (breakouts rules 10 to 13 and 16). In breakouts lists each room with its name and prompt, *1 of 2 there* from the panels open in its call (or *in the call* from Meet's own list, read with the token that made the calls, a name tied to someone here only by the name they typed: the whole name, or a first name only one person in that room has), who came back early, what it marked, its last activity with how long ago, a room quiet for five minutes, and Visit. Calls for the host come first, oldest first, with Go to the room (which says the host is going) and Done. Above the list: Call everyone back (thirty seconds) and Add 5 minutes; once the thirty seconds start, Call everyone back's place says *Everyone comes back at zero* and Call everyone back now comes on a line of its own under it, never where the pressed button was (Controls in the panel, rule 14). Under the list, Message with Every room or one room. After the call back the list is Coming back, with how many are still in a room and End breakouts.
15. **The debrief** (The rooms, rules 4 and 6). After the call back the main stage's cards are The rooms, back together, each with what its room marked, and the host's Each room's work lists the rooms that marked something first, with Put on stage beside each, and Back to the rooms. Each room is put up only from its own row: a section button for the next room repeated a row's action (real call, December 9, 2026: *Put up Room 1's screen* showed twice). A room put up shows its words on every stage, or its link framed for everyone (checked first, as Show a website does). End breakouts lets the calls go and keeps what the rooms marked for the debrief, folded under Each room's work once the stage moves on, until the next launch or the end of the call. Who is in which room's call shows only on the host's own stage; every other stage draws the rooms' work alone. *Check: `tools/test/room-breakouts.test.mjs`, `tools/test/room-lib-breakouts.test.mjs`.*
16. **A Drive session keeps each run's record in its own file** (December 4, 2026). Ben: "I'd like to be able to have a record within the single .humanshaped file for each time that the session has been run," and "let the user decide about whether or not to save the session data to their human shaped file. If they don't select whether or not to save it, it should default to save." A session opened from a `.humanshaped` file (from the list of Drive sessions, or made ready by Run in Meet) is a Drive session; one started without a file writes nothing and offers nothing.
    - **What a run's record holds:** when it ran and when it ended; the parts in the order they were run; each question with its answers as the room showed them (the counts, the few words, the answers in people's own words, dots and marks, all without names); each Propose and vote board with its ideas, the name typed by whoever proposed each, and its votes; each launch of breakout rooms with each room's name, prompt, the names in it, and what it marked; calls for help; work offered; and who was here, by the name they typed, as the minutes they were present. Names are stored once and referred to by place, and presence is minute ranges, so an hour with thirty people is about 30 KB; past 100 KB the record drops marks, then dots, then shortens long answers (`assets/run-record.js`, `RunRecord`).
    - **What it never holds:** audio, words spoken, or talk time. A room gets no talk time, ever.
    - **The host's choice.** Keep this session's record in the file, a checkbox under the session's name at the top of the host's Now, on unless the host turns it off, there from the moment the session starts and all through it. Off writes nothing and takes the lobby line away from every panel and the main stage's welcome at once (real check, December 4, 2026: a guest's panel kept it, because its redraw never looked at the room's `keeps`); on again carries on.
    - **Ending says what is kept.** End the session asks once more, in words true for the case (`PanelWords` `endKeep`, `endErase`). With the choice on and Drive connected: *The room closes for everyone. This session's record stays in your Drive file.* and Yes, end it and keep the record. With the choice off, Drive not connected, or no file: *The room closes for everyone, and nothing from it is kept.* and Yes, end it and erase everything. Real check, December 4, 2026: the second words showed with the record on, which was false.
    - **The lobby line.** While the choice is on, everyone else reads *The leader keeps this session's answers in their Google Drive.* at the top of their panel and on the main stage's welcome (`PanelWords` `keepsLine`; the room carries `keeps`).
    - **Writing.** Only the host's panel writes, with the `drive.file` token it already holds, through `SessionRuns.write`: about once a minute when something changed, and once at the end with the revision kept forever. Without a token the choice shows Connect Google Drive, and the record waits in the panel.
    - **The near-limit warning.** Drive keeps at most 200 revisions of a file forever, and each run's end keeps one. From 180 kept, the choice says *Drive keeps 200 versions of a file, and this one has kept 182.* and offers Make a copy to keep saving, which copies the file (every run so far comes with it) and moves this run, and the next ones from this panel, to the copy. The copy is named as Drive names its own copies, *Copy of* and the file's name, so the two never look the same in Drive; what the press is doing (Making a copy…, or Drive's refusal) shows right under the button (H8, December 9, 2026: a live test left two files with one name, and the status line sat at the panel's foot). Past 200 a run's end is saved without its restore point.
    - **Reading it.** The plan editor lists Past runs under the run of show: each run's date, length, how many people, and what was asked, in the asker's words (the first one or two, shortened, then how many more), never only a count. A run with no end saved reads Running now while its panel saved it in the last three hours, and No end saved after that. *Check: `tools/test/run-record.test.mjs`.*
17. **A session from a file runs its own parts, and only those** (real call, December 4, 2026: after a Question closed in a Drive session with no slides, the stage showed *What are we building today?* and the panel *Slides 1 of 3*, and on In groups the main button read Start the slides). The starter slides are for a room with no session in hand; a file without slides sends the room none, so closing a question returns the stage to the welcome. With a session in hand the bar's button offers slides only in a part that is slides: in any other part it is Next: and the next part's name, or Last part, not pressable, on the last one (`RoomLib.nextStep`, `planned` and `partKind`). *Check: `tools/test/open-room-relaunch.test.mjs`.*
18. **A launch keeps its state across every redraw** (real call, December 4, 2026: on a second launch, after Google's chooser was closed, the paste box showed with *Google could not make the calls*, and clicking into it made the box and what was typed vanish, the plain Send everyone to a room back in its place; once a second chooser opened with no one asking). The card is drawn again whenever the room changes and every fifteen seconds while the rooms' debrief is up, so the paste box being open, its words, what is typed in it, the cursor in it, and a wait on Google's chooser live outside the card and are drawn back each time. Only a press asks Google, never while it is already asking (the button stays held, with *Making a call for each room…*), and an answer that comes after a redraw reaches the card on screen. A launch that went some other way meanwhile is not sent again. *Check: `tools/test/open-room-relaunch.test.mjs`, driven against a stand-in relay on the real `tools/rooms/room-logic.js`.*
19. **Everyone else's Go to your room card follows the rooms** (real call, December 4, 2026, on `/room/?<main call>`: its *N left* froze at 9:59 while the stage said 9:50, it stayed up with Join your room after the call back and the end, and it said *Then leave this call…* on a page that is not a call). Its clock ticks each second from the rooms' own `ends_at`, the stage's; it goes when the rooms come back, by the call back or by their time running out, and at the end. Its words suit where it is drawn (`PanelWords` `roomGo` in Meet's panel; `roomGoPage`, nothing, on the room's own page, where there is no call to leave). *Check: `tools/test/room-page-go-card.test.mjs`.*
20. **The count says tabs, because tabs are what the relay can count** (real call, December 4, 2026, late: a learner with Meet's panel and `/room/` open made *3 here* with two people, named *Test learner*, typed on `/room/`, and their account name in Meet). The relay knows a browser by the room key in its storage (`RoomClient`), and Chrome keeps a panel inside Meet apart from humanshaped.org's own pages, so one person's Meet tab and their `/room/` tab hold two keys under two names. An open room keeps no accounts, so the relay cannot tell that they are one person, and nothing should guess from names. A Meet tab's panel and stage share one key, and so do `/room/`'s, so each is one. The words say what is counted: *2 tabs open*, *1 of 2 tabs answered*, and the leave guard's *1 of 2 tabs answered. Go to In groups?*, never *3 here*, which reads as three people. Every count is of the learners' tabs, the host's own left out, so the header chip and the answer meter count the same set (real call, December 4, 2026, later: *Open in 2 tabs* beside *1 of 1 tabs answered*), and one is singular (*1 of 1 tab answered*). The chip says nothing until a learner's tab is open. Only the host sees it: to a learner a count of tabs means little, so their header has no chip. A cohort's panels count members by their accounts and keep their words. *Check: `tools/test/open-room-here-words.test.mjs`.*
21. **Countdown, then end room calls, in an open room** (December 9, 2026; The rooms, rule 16). Ben: "Countdown, then end room calls." The room card is the cohort's, so its countdown, its *Back to the main call in 0:30. This room's call ends then.*, and its one filled Back to the main call are the same. The host's panel does the ending: at each room's zero it ends that room's call if this panel made it (Send to breakouts with no links, through Google), with the token it made the calls with, once per room, and says in its status line which calls stay open and why. End breakouts ends them too, at once, whatever time is left (Ben, December 9, 2026: "Yes, end them too"). Calls from the plan's links or the paste box are never ended. The relay keeps only what the panels need: whether the calls were made by the app (the launch's `made`, kept on each room as `appMade`), a room's Ask for more time (`roomsTime`, one a room, taken back only by who asked; the host's Not now is `roomsTimeNo`), and a room's own end once the host presses that room's Add 5 minutes (`roomsMore` with the room). A room on its own clock keeps running past the call back: its card, its stage, its answer, its mark, and its workbook stay open until its own zero, when its call ends, and the stage's The rooms shows it still running, with its own time left (the relay's `ownEnds`). *Check: `tools/test/room-calls-end-relay.test.mjs`, `tools/test/open-room-end-calls.test.mjs`.*
22. **Tell the host when Google is asking, in an open room** (C1-a, December 9, 2026; The rooms, rule 17). The launch's card says *Google is asking which account to use. Its window may be behind this one.* while Google's window is open, and *Making a call for each room…* once there is a token. A sign-in that is closed, blocked, refused, or timed out says the rooms' calls weren't made, with **Try again** (outlined; it asks Google again from that press) and **Paste links instead** (a text button). The paste box opens only when the host chooses it, or when Google signed the host in and still could not make the calls (rule 11). This replaces rule 11's paste box after a closed chooser. Like the rest of the launch's state (rule 18), the words and the choice outlast the card's redraws. *Check: `tools/test/rooms-signin-asking.test.mjs`, `tools/test/open-room-relaunch.test.mjs`.*

The ladder, in order, none of it required by the step before:

| Step | What a person does | Needs |
|---|---|---|
| Use it | Slides, a question, Propose and vote, a website, a clock, reactions | Nothing |
| Keep it | Saves the session to their Drive from Slides (Keep them in your Drive); a session from Drive keeps each run's record in its file (rule 16) | A Google account |
| Build in the room | Shows their site by its address, or `index.html` from their repository, changes it, and shows the new version | The same |
| Join a cohort | Finds the cohorts on humanshaped.org; the open room no longer points there (Words for the session in the call, rule 8) | Sign-in |

Signing in is offered and never required. One Tap rides on top as it does for a guest.

## Tools

Tools is a grid of tiles, and a tile opens one tool, with All tools to go back. Each tile is named for what it does to the room, and says On or Off on its face; Ask where people stand turns on and off from its tile. The top of the panel names the part and where it falls (Part 3 of 7), and says what is on the stage, with Clear. A learner's Now is headed by what to do now, Answer the question or Show your app, with the control under it (Ben, November 11, 2026). Rule 4's two levels, and nothing to scan. The board and Breakouts are tiles of their own from the start of the call: putting the board up opens the main stage first if it is closed, and Breakouts says it is connecting until the call's signals arrive.

## Sign-in in Meet

Meet's frame refuses the Storage Access request, so the panel cannot borrow the site's sign-in. Sign in opens the small window, which hands back at once for anyone signed in on the site.

## What leaves the panel

The panel's chat and code runner (Meet has chat; code belongs on the stage or a page). The path picker, Pushed during class, From the conversation, and the stages list move to the session page.

## The way back

Every cohort gets this panel. `details.panel = 'old'` on a cohort, or `?panel=old` on the address, brings back the previous one. Chat, the code runner, and the class thread do not appear in this panel.

## Decisions Ben made, November 6, 2026

1. **Reactions stay, and get easier.** Ben: "Our reactions are far better than the ones built into Google Meet. They should be easily accessible within our add-on and have keyboard shortcuts for triggering them akin to the ones that are used in the Minerva Active Learning Forum."
2. **Posts.** A person with GitHub connected posts as themselves. Anyone else posts through the app, with their name in the text.
3. **GitHub is required to join a cohort.** A person connects it as they join. A guest by call link still needs nothing.
4. **Reminders stay native.** Ben: "we are trying to leverage Github and Google Calendar's native notification systems rather than creating ones that we have to build and maintain." Requiring GitHub to join is what closes the gap, so nothing new gets built.
5. **Guests stay, with One Tap.** A signed-out person sees the One Tap prompt, can dismiss it, and carries on as a guest.

Where these stand:

- **Keys:** built and tested in a real call. Shift and a number reacts, R goes to reactions, K lists the keys, and A, U, and D say where you stand. They work with focus in the panel or on the main stage. They cannot work with focus on Meet's own page, because Meet's page does not share key presses with an add-on; a Chrome extension is the only way past that.
- **Posts:** not built. With GitHub required to join, the app's fallback would reach only guests, so it waits on whether guests should post at all.
- **GitHub to join:** the database already refused it; the Join button now waits too.
- **Reminders:** nothing to build.
- **One Tap:** it shows inside Meet's panel on the sign-in screen. Over a first-time guest it is built, and not yet seen, because a test profile's panel cannot be returned to a first visit.

## What Week 2 showed, November 11, 2026

Read from the session's recording (Ben's own panel and stage, every 10 seconds), its transcript, and the panel's event log. Ben, at the end of the recording: "It is clear that nobody knows where to click to answer questions ... It should feel like a natural extension of the meeting itself. It should never feel like, oh, I've got to open this back up ... I absolutely have to be able to open and close each one of the tools easily ... I should never have to ask the learners what is on their screen."

What the class managed through the add-on in 53 minutes: two of four learners answered the first question, nobody wrote a next prompt in eleven minutes, two answered the last question, nobody asked the leader for anything, and nobody showed an app from Mine; both demos used Meet's screen sharing, and feedback went into Meet's chat.

Priority 1 stopped people from taking part, priority 2 cost the leader time and confidence, and priority 3 is finish.

### Priority 1

1. **Close the main stage ended the activity, twice** (5:40 and 25:30 into the recording). Each time every learner's panel closed. Their panels came back 7 to 12 minutes later, and one learner's after 25. The leader pressed it to make room for a screen share and to take a card down. **Fix:** nothing in the panel ends the activity except End activity on the last part, which asks in place first. Clearing the stage puts the part's own slide back.
2. **Learners could not tell where to answer.** "For some reason, I can't even reply." A learner pressed Agree believing it answered the question (the log has that stance at the same second). **Fix:** an open question leads the learner's Now with its own answer controls, as well as the stage, and says "Your answer is in" once saved. Stances are hidden while a question is open.
3. **Putting one answer on the stage took the question away from everyone else.** "Once [she] submitted I can no longer type." The stage's answer view replaces the question view. **Fix:** a shown answer sits beside the open question, and the question keeps taking answers until the leader closes it.
4. **Your next prompt** was open eleven minutes with no answers, and **What did you ask your agent to change?** was closed after seven seconds. Same cause as 2: the place to write was not where learners looked.
5. **One learner could not answer the first question at all, and Ask again made a second copy of it,** splitting four answers across two questions. The first cause is not found yet. It needs a learner-side test in a real call. **Fix for the second:** Ask again reopens the same question.
6. **Show my app was not found.** Leader: "Did you just share your screen or did you use the tools inside of the add-on?" "The screen." **Fix:** on a part that asks people to show their app, each learner's Now leads with Show my app, or the address field if they have none yet, and the leader's Now lists who is ready with Show it.

### Priority 2

7. **The leader could not tell what was on the stage.** "If I take that down, does it show?" A card went up over an open question's results. **Fix:** the top frame says what is on the stage in words, with one way to clear it. Every tile says on its face whether it is on, and turns off where it turned on.
8. **Which tab, when.** "It is not intuitive for me as a leader when I'm supposed to be on the Now tab, on the Plan tab, on the Tools tab, on the People tab." **Fix:** Now holds everything the current part plans, its question and its showing apps included. Tools is only for what the plan did not expect.
9. **Stances stuck and overlapped.** "Agree 1" stayed on the stage from the fourth minute to the end, the leader could not clear it ("the Agree, Disagree, Not Sure bar, I cannot get to"), and on a question's results it was drawn through the reactions strip. **Fix:** stances start each part at zero, are a tool the leader turns on and off, and keep their own row above the strip.
10. **People said learners were not here while they sat in the call.** It counts open panels, not people, and after each forced end it showed nearly everyone as not here. **Fix:** it says what it knows: Human Shaped open, or not yet, with how to open it.
11. **The leader cannot see what learners see.** "I should never have to ask the learners what is on their screen." **Fix:** See it as a learner shows the learner's Now for this moment, inside the leader's panel.
12. **Part clocks on the stage.** "Time is up" sat on the stage through most parts, and the leader told a learner to "disregard the two minutes and 30 seconds." **Fix:** a part's clock is the leader's, in the panel. The stage shows a clock only when the leader starts one.
13. **Recording said "The recording has stopped"** while the recording ran.

### Priority 3

14. Last part looks disabled.
15. Feedback in Meet's chat is fine. The add-on builds on Meet, and does not compete with what Meet already does well.

### Where the fixes stand (November 11, 2026, evening)

Tested in a real Meet call with a leader and a learner profile, running Week 3 so Week 2's data stayed untouched.

| # | Fix | State |
|---|---|---|
| 1 | Close the main stage is gone; the top line says what is on the stage, with Clear | Seen in the call. Meet's own End activity asks first. Meet gives learners no prompt to rejoin a restarted activity, only the small icon at the top right, which is why Week 2's learners took minutes to come back |
| 2 | An open question leads the learner's Now, headed Answer the question; the stage says Choose your answer or Write your answer | Seen in the call |
| 2 | Choices stay buttons while counts show; the stage says Your answer is in | Seen in the call for a choice. For a written answer a long question's stage hid the line; fixed and checked offline |
| 2 | The panel's choices were drawn as empty boxes with squeezed words | Fixed; seen in the call |
| 3 | A shown answer sits under the open question, which keeps taking answers | Seen in the call, both sides |
| 5 | Open it again reopens a closed planned question | Built; not yet seen in the call |
| 6 | On a showing part, Show your app leads the learner's Now | Seen in the call |
| 7 | Tiles say On or Off and are named for what they do | Seen in the call |
| 8 | An open question's answers stay in the leader's Now | Seen in the call |
| 9 | Stances: a tile, closed on each new part, hidden until a learner has answered an open question, bar above the strip, chosen stance pressed | Seen in the call; the pressed color was unreadable in Meet's dark theme, fixed and checked offline |
| 10 | People says who has Human Shaped open | Seen in the call |
| 11 | What learners see now, in the leader's Now; since December 3, 2026 the Learners see card (below) | Seen in the call (the card is not yet) |
| 12 | No part clock on the stage | Seen in the call |
| 13 | The recording control says Take the recording notice down | Built |
| 14 | The last part reads as a fact | Built |

### From Ben's words after Week 2 (second round, November 11, 2026)

| Ask | Fix | State |
|---|---|---|
| "What I can do to prep for the next step" | Coming next at the foot of Now: kind, minutes, the question it asks, Show your app, what goes on the stage | Seen in the call |
| "Open and close each one of the tools easily" | A tile that is on carries Take down, Stop, or Close it | Seen in the call (Propose and vote, clock, an app) |
| "Not clear where to go for voting on things, any of the tools" | A learner's Now is headed Propose an idea, and vote, or Try the website on your stage | Seen in the call; a learner proposed from the panel and voted from the stage |
| Show your app from the leader's side | Who is ready leads Now with Show it | Seen in the call |
| "Supposed to be on the plan tab" | Plan offers Edit this part only on the current part | Built |
| "I've got to open this back up" | A closed side panel only hides; the stage keeps working | Seen in the call. Reopening is three presses in Meet's own menus |
| Found in the call | A started clock now has its own corner over every stage view; a website or Propose and vote comes down on a new part | Seen in the call |

## From the class platform study, November 11, 2026

What the add-on gained (DECISIONS.md, "What another class platform taught"):

- **Mark this moment**, under the reactions for leaders and learners: one press keeps the time, with a word if wanted, and the mark appears beside the recording on the session page for that person alone.
- **Hide names** on Read the answers, so a leader reads the idea before the person; the same switch on the session page's answers.
- **−30 sec and +30 sec** beside a running part clock and a running stage clock.
- **Your share of the talking** in the leader's Now, from the last recorded session, for the leader alone.
- **Say it like** beside names in People and under a featured name on the stage, from each person's account page.
- **The cohort's groups**: breakouts can be kept as named groups and launched again in one press.
- **Side by side**: two or three people's apps on the stage at once (stage `apps`), and a part's document beside its open question.

## Every stage fits its screen, November 12, 2026

Ben: "The content should be responsive to screen size." Found running the demo session on a laptop-sized window.

- **A view fits the stage it is on.** Type is sized to the stage with a readable floor; when a view still runs past the space above the strip, the whole view scales down until it fits, again on every resize. Slides end above the strip and scale whole.
- **Choices follow the width they have.** Beside a document, or on a narrow stage, each choice stacks its label over its bar and count, and long choices take one column (a container query on the view, not the window).
- **The strip follows the stage too.** It and its lane shrink on a small stage, so what is shown keeps most of the height.
- **A Writing part keeps its slide beside its question,** so the prompt stems on it stay in view while people write; a part's document still takes that place when it has one. A kinetic slide moves beside the question as it does when it fills the stage. **Each half says what it is** (after Week 4, December 3, 2026, Ben "couldn't figure out what the two screens were"): the slide half is headed This part’s slide, and the question half The question, or, for a learner who can write, Write here or in your panel.
- **A blank to fill in stays a blank.** Three or more underscores on a slide draw as a blank line, never as bold, so "helps ___ to ___" reads as written.
- **Plan's Go is on every part,** finished ones included, so a leader can return to any part in one press.

## What a learner's real call showed, November 12, 2026

Ben: "You should definitely do a learner panel test," then "Can we solve for the 'still rough' stuff and anything else you have documented that needs to be polished (look for both design and the language we are using for each feature)?"

- **A leader's move reaches learners at once.** After every move or pin the leader's panel nudges the call's channel, and each learner's panel reads the show again; the database's change events, seconds slower, stay as the fallback.
- **A board note starts in the template's first frame**, each next one in a free place, unless the person has zoomed in on one frame. Notes are written in Write a note at the foot of the board.
- **One name per feature.** Featuring is Feature someone in Now and in Tools; the board is The board on the stage; the rooms on the main stage are The rooms; a group's own call is its room, never a rehearsal room or a trio.
- **A learner's panel** (one view since 2026-11-12; the word "Mine" is retired because it named nothing) keeps each closed section's disclosure marker, and leaves out who is waiting to show, which Show my app at the top already covers. A guest's link says Sign in as a member of this cohort.
- **Joining late** is the activity icon at the top right of Meet, then Join activity, wherever the panel tells people how.
- **Words on the stage** keep one fact each: where to answer, and that counts show without names. An answer put on the stage is set as a quote. A learner's request reads "asks for a message on the stage: “…”".

## Showing people around (November 12, 2026)

Ben: "we do need to orient folks so that they can get the most out of the
tools." Research and the call that prompted it: research/notes/addon-onboarding-research.md.

1. **The first time a panel opens, it shows its person around, one place at a
   time.** A learner's tour names the stage first (a live class the leader
   moves, which they can click), then reactions and Ask, then their panel, then
   the learner's panel; stage stops wait until their stage is open. A leader's names Now, Next,
   Plan, and Tools. Four stops at most, Next on each, and ? in the header
   replays it.
2. **Each new thing is taught the first time it appears, in one line:** a
   question (answer on the stage or in the panel), a classmate's app (click
   inside), a room (join it here), a turn to show (Show my app), and for a
   leader, Open the main stage and a cue when learners are seeing a hint. Once
   seen on a device, never again.
3. **One callout at a time across panel and stage,** pointing at the real
   control, never over it, unlike the controls in look, announced politely,
   closed with Escape, and never taking focus or blocking the stage.
4. **A stage that has not heard from its panel never says the session has not
   begun.** It says it is joining, then how to bring its panel back.

## The learner's panel says what a learner does (November 12, 2026)

Ben: "What does 'mine' mean to a learner (nothing). What does it matter if it
is happening 'now'? ... the buttons you can press for asking something of your
leader don't make sense either." Every learner-facing word passes only if a
learner can tell which of these it serves without trying it: follow the class,
answer a question, show their app or try a classmate's, ask the leader
something, react, go to a room and back, bookmark a moment.

1. **One view, no tabs,** in the order a class happens: what the class is
   doing and the question, the room, their app, Ask your leader, then Bookmark
   this moment and the footer. No part clock for learners.
2. **A learner asks their leader one thing: a question,** seen only by the
   leader, who answers aloud or puts it to everyone. Polls, stage messages, the
   board, rooms, and links are the leader's to run, so learners are not offered
   them. The stage's Ask sends the same question.
3. **Reactions live on the stage,** where everyone sees them; the panel does
   not repeat them.
4. **Plain words for what happens:** Show my app to everyone; Open it on my
   screen; Back to the class; Bookmark this moment (not "mark", which names
   marking a path stage ready).

## The five-part hour in the panel (December 8, 2026)

Ben, December 8, 2026: "none of the older sessions or plans should stay if they contradict our updates. The goal of the audit was to solve for the whole site." A session with no plan of its own runs on the five-part hour (SESSION-DESIGN.md, The default hour), and the panel finds each part by its key (`CohortLib.PARTS`), or, for a part of a session's own plan, by its kind (`ShowViewLib.partKeyOf`):

1. **Your plans from last week** (`arrive`, the first talk) leads Now with what the leader heard in last week's answers.
2. **One lesson from the method** (`move`, any later talk) is the leader's slides; the panel opens nothing of its own.
3. **Try each app** (`show`) is the whole call by default, a Showing work part: Now holds Who is ready to show, the queue, and no groups' order. When a leader makes it In groups, for groups of three in a cohort of eight or more, Now leads with each group's order, as before (`AddonLib.panelPlan` takes the part's kind).
4. **Plan your next week** (`start`) and **Your questions** (`check`) work as Writing and Question parts; Your questions puts the closing question first.

There is no break and no board in the hour. A leader adds either as a part on the Plan page. *Check: `tools/test/addon-lib.test.mjs`, `tools/test/show-run.test.mjs`.*

## The stage flows from person to person (November 18, 2026)

Ben, after Week 3: "We are actually trying to allow for the activity to continue and to flow from one person to another without having to leave a massive main stage slide on the screen," and "make it so that the stage itself simply converts from a slide to the app that is being demoed or the screen share that someone requests to do."

1. **The stage becomes what is being shown.** An app at its address (Show it, checked first), or a screen: Share my screen (a leader's Share my screen on the stage) opens /share/, which captures in its own window and streams peer to peer to every stage. Meet's stage frame has autoplay off, so a screen is drawn frame by frame on a canvas.
2. **The part's slide stays in a corner** while an app or a screen fills the stage, so the routine's lines stay in front of everyone; each person can hide it.
3. **An activity can have no stage.** Open everyone's panel starts it with only the panel, and Meet's window stays the people's and any screen share's.
4. **The stage lives in each panel** whenever no main stage is open: the same page, fed the same messages through the browser.
5. **Close the main stage** ends the activity after saying so; everyone comes back with one Join activity. Meet refuses a second start while an activity runs, and has no call that closes only the stage (measured in a real call).

## Show your work (December 3, 2026)

Ben, after Week 4: "there's still some very weird things going on with the sharing a screen component ... I think she did the app instead of the button up top ... if there's a better way to draw the learner sidebar so that they understand one is a screen share and one is sharing a URL that opens up for everybody and that there are only some types of things where that works for."

What happened: a learner pressed Ask to show my work, which queued her app's address without checking it. Her site refuses to be shown inside another page, so the leader's stage said it refused to connect, and her browser blocked the screen-sharing window without a word.

1. **One place to show your work, with two choices that say what they do.** A learner's panel holds Show your work once, in their app section; the queue's Ask to show my work form is gone from it. Show my app to everyone puts a page on every stage that everyone can click in, and works only for a site that lets itself be shown inside another page. Share my screen shows anything on the learner's screen, and only they can click. Each choice carries that one line, because neither fact can be seen by looking.
2. **Every route that puts a page on the stage checks it first** (the rooms worker's /frame): the learner's Show my app to everyone, and the leader's Show it, Bring up, and Put it on the main stage, in Now, the queue, and Tools. A learner's saved address is checked as soon as the panel has it. GitHub's links are drawn as words, so they are not checked, and a check that cannot answer lets the page go up, as before.
3. **A site that refuses never reaches the stage.** The learner is told at once, before anything is queued, that their app will not open inside another page, so to share their screen instead, and Share my screen becomes the filled button. A leader who presses Show it on such a site reads why, and nothing goes up.
4. **A blocked window is said, with a way through.** When the browser blocks the sharing window, the panel says so and offers Open the sharing window, a plain link most blockers let through.

Rules 1 and 3 gave way on December 9, 2026 to Showing a learner's app, below: a site that refuses is no longer told to share its screen, because it can open in everyone's own tab.

## Showing a learner's app (Ben chose it December 9, 2026)

Ben chose "Showing a learner's app" on December 9, 2026, after a review of every cohort recording (research/sessions-loop/F-cohort-feedback.md, item 4 and Weeks 0 to 4, item 1). A learner's app failed to show in a different way every week from Week 2 to Week 5: a screen share in place of Show my app; a copy button that failed inside Meet, an extension that needed its own tab, and a Render app that could only be screen-shared; a window that never opened and an Open in a new tab the learner could not see; and, in Week 5, "I added a link, but I don't think it allows me to share it." His Week 4 debrief asked for "a better way to draw the learner sidebar so that they understand one is a screen share and one is sharing a URL that opens up for everybody and that there are only some types of things where that works".

1. **One Show my work, with three routes, and the one that fits is chosen before the learner tries.** The routes are **On everyone's stage** (a website that lets itself be framed: everyone gets their own working copy), **Everyone opens it in their own tab** (a site that refuses framing, needs sign-in, or is an extension, a store listing, or a download), and **Share my screen** (the /share/ window; in an open room, Meet's own Share screen). They are a choice of one, drawn as radio rows (`PanelControls.routes`), with one filled Show my work under them. The learner may choose another route; a route that cannot work (the stage, for a site that refuses) is shown and cannot be chosen. One line says why a link opens in a tab, only when the check found the reason (a refusal, a sign-in, a download, a slow start), because that fact cannot be seen by looking. *Check: `tools/test/show-route.test.mjs`.*
2. **The route is one decision** (`AddonLib.showRoute`), for a cohort's panel, an open room's, and a Drive session's alike, from the link's kind and its check. Known kinds need no check: GitHub's own pages, extension and app stores, Google's and Microsoft's sign-in pages, and downloads open in a tab; an address only this computer can open (localhost), or no address, is the screen. Neither panel keeps a list of its own.
3. **A link is checked when it is added, and the check is kept with it.** The rooms worker's /frame reads the page's own headers (`frameVerdict`, room-logic.js): X-Frame-Options, and CSP frame-ancestors, which outranks it; only "anywhere" passes, because Meet is an ancestor too. It also names a page that ends at a sign-in or is a download. A host known for slow first starts (Render, Heroku, Glitch, Replit, Railway, Fly) is given 45 seconds, because the Week 5 app took 33; a start slower still is "slow", never "not found". The answer, one word (`AddonLib.checkWord`), is kept on the enrollment (`app_check`) or the guest's row, from the panel's add-a-link, the cohort page's app address, and a leader's Change. A new address forgets the old check (migration 20261209080000). Try my app shows the route under its address as soon as it is in.
4. **Everyone opens it in their own tab: the stage frames nothing.** It draws a large card: whose it is, the app's name (or its address's host), its address, a code to scan (the welcome's QR code), and Open with the name. A cohort's queue row is its own kind (`tab`); an open room's offer and page carry `tab`. A leader's Show it, Bring up, or Put it on the main stage on a page the check says will not frame turns it into a card, never a refusal, and a leader's Show a website does the same in an open room.
5. **Whatever is on the stage opens in a tab of one's own, from every panel.** With an app framed or a card up, each panel's On the stage line, learners' included, carries Open in a new tab, or Open with the app's name for a card. The stage's own bar has it as a button. Week 4: the stage's Open in a new tab was small words a learner did not see.
6. **The leader sees the routes before anyone's turn.** The Apps list and the learners' glance name who will show in everyone's own tab, from the kept check.

What Week 5 showed (F-A2), measured December 9, 2026: the learner's Render app sends `X-Frame-Options: DENY` and `frame-ancestors 'none'`, and took 33 seconds to answer from cold. The /frame check gave up at 6 seconds and called it "not found"; warm, it said the site refuses. Either way Show my app to everyone was disabled, and the only way left was a screen share, which the learner did not take. Nothing let her give everyone the link itself. Rules 3 and 4 are that missing route.

## See what each learner sees (Ben chose it December 9, 2026)

Ben chose "See what each learner sees" on December 9, 2026, after a review of every cohort recording (research/sessions-loop/F-cohort-feedback.md, Weeks 0 to 5, item 2; F-A5). His Week 2 debrief: "I should never have to ask the learners what is on their screen." In Week 4, a learner pressed the app rather than the button at the top, and nobody could tell.

1. **Each person's row in the leader's People tab shows two things, as the kit's status pieces, never sentences** (`UI.status`, registry `panel` and `shown`): **where their panel is** (Session, Tools, the name of the breakout room it is in, or Not open), and **what they have chosen to show**: the app's name with its route (On the stage, In their own tab, Their screen), Asking to show, or nothing. The route words are the routes of Showing a learner's app (`AddonLib.showRoute`). *Check: `tools/test/learner-place.test.mjs`.*
2. **Only the learner's own choices, never what is on their screen.** The leader sees no screen, no video, and no typing: which part of the panel is open, and what the learner pressed Show my work for. This passes learning-orientation because the leader helps the person instead of guessing, and the learner keeps the choice of what to show.
3. **The learner's panel sends two small fields, `at` and `showing`, only when they change.** `at` is `session`, `tools`, or `room:<id>`; `showing` is `{ route, name, asking }` or nothing (`AddonLib.panelAt`, `AddonLib.showingOf`, `AddonLib.cleanPlace`). A leader's panel sends nothing.
4. **Only the cohort's leaders read them.** In a cohort session they are one row per person in `panel_places` (migration 20261209090000), which its person writes and only that cohort's leaders read; a nudge on the class channel (`places`) tells the leader's panel to read again. They never ride the class channel's presence, which everyone in the cohort can read. In an open room they go to the room's relay (`place`, room-logic.js), which sends them to the host alone and derives a breakout room from the call the panel is in (`hostPlaces`); they are erased with the room. *Check: `supabase/tests/test_policies.py` (where a learner's panel is), `tools/test/room-logic.test.mjs`.*
5. **Not open comes from who has the panel open now** (presence in a cohort, the room's sockets in an open room), never from an old row, so a row left from an earlier call never says someone is here. Each row's one action stays as it was.

## Each builder's slice of the time (Ben chose it December 9, 2026)

Ben chose "Time per part, demos by attendance" on December 9, 2026. COURSE.md, Try each app: "The 30 minutes are shared by the people who are there that day, so each builder knows their slice before the session starts: five people get six minutes each, and three people get ten. A short session or a full room means fewer demos with more time each, never a demo cut for time at the end."

1. **The slice is the part's minutes shared by the builders who are here** (`AddonLib.showSlices`): the people present who are in the queue or have an app, rounded down to whole minutes, and never under 2. Rounding down keeps the slices inside the part. *Check: `tools/test/show-slices.test.mjs`.*
2. **A builder's slice is fixed when they come up.** The leader's panel keeps the slice each builder was given. Someone who arrives late joins the share of the minutes still left, so the slices change only for the people who have not shown yet.
3. **The leader's queue says it in three words:** "6 min each", over the people ready to show (Now) and over the queue.
4. **Bringing someone up starts their own clock on every stage:** the room's clock, labeled with the builder's name, so the stage's clock reads "Ana 5:12". It starts from Show it, Bring up, or Put it on the main stage, and it stops when the stage is cleared.
5. **When time runs out, the clock says Time is up, and nothing else happens.** Nobody is cut automatically; the leader moves on with Next.
6. **One panel everywhere.** A cohort's Showing work part (Try each app) takes the part's minutes. An open room's Work to show takes the minutes of the session's part on now, when it has them; without minutes there is no slice and no clock.

## Say when the session is not recording (Ben chose it December 9, 2026)

Ben chose "Last session + recording warning" on December 9, 2026 (F-cohort-feedback.md, item 8; F-A11). In Week 1 the recording missed the first half of the call. Meet does not tell an add-on whether Meet itself is recording, but a cohort session's own recorder (`/record/`, RecordLib) sends the recording notice that the panel already reads for its Recording chip.

1. **From the moment the leader starts a cohort session until its recorder is running, the leader's line of chips shows Not recording, in the warning color, with Record as its action.** Record opens the recorder in its own window, the same way Before you start's Recording row does. *Check: `tools/test/learner-place.test.mjs` (`PartCardLib.recordChip`).*
2. **When recording starts, the chip becomes the existing Recording.** When it stops, Not recording comes back.
3. **Never in open rooms or Drive sessions**, which keep no recording, and never in a session whose panel has no recorder.
4. **A status with one action, not a sentence** (rule 11), and the header keeps its height (Controls in the panel, rule 14): Record is drawn inside the chip at the chip's own height, and its pressable area reaches 36 pixels without growing the line (rule 8).

## Learners see (December 3, 2026)

Ben, debrief after Week 4: "it's a little bit harder to know what's on somebody else's screen, right? What's on the learner screen instead of the leader screen." After Week 2: "I should never have to ask the learners what is on their screen." What learners see now had become a closed list of sentences that had fallen behind the learner's panel (it still promised Show my app to everyone at the top after Show your work became two choices).

1. **Whoever leads sees a miniature of everyone else's panel at this moment, one press away.** Since One card, one button (December 9, 2026) it is in What everyone sees, opened from the frame's stage words, rather than on every part: the part's title, the learner's heading, the section that leads their panel drawn small with its own words and buttons (the open question and its choices, or a box to write in; Show your work with Show my app to everyone and Share my screen; Go to your room; Propose an idea), and the sections under it named in one line. Its buttons are pictures of buttons and do nothing. An open room's host sees the same card, headed Everyone else sees.
2. **Where their stage is, in words.** With a main stage open, a line under the card says what it shows and what a learner can do on it (buttons to answer, a box to write in). With none open, the card draws the stage at the top of the miniature, where each learner's panel holds it. A leader editing slides is never what learners see: they keep the part's slide.
3. **The card and the learner's own panel are drawn from one decision** (`AddonLib.learnerHead`, `learnerWhat`, `learnerSees`; for an open room `guestParts`, `guestSees`, and the stage's own `RoomLib.toView`), so a change to what learners see changes the card the same day. *Check: `tools/test/learner-glance.test.mjs`, which also fails if either panel decides it again in its own code.*
4. **Facts about people, by name, only from what is recorded, never ranked or scored:** how many have Human Shaped open and how many answered, who has not opened it, and, on a part where people show their work, who will show in everyone's own tab because their site will not open inside another page (the check kept with their link, or the same /frame check their panel runs) and who is asked for their app's address. Someone already waiting to show is listed with Show it, not here. An open room names who has no stage open; its answers stay without names. In the leader's Session view the counts and who has not opened it sit in Everyone's status above the card (Controls in the panel, rule 11), so the card itself is only the preview.

## Video together (December 3, 2026)

Ben: "This includes watching synced videos together in a Google Meet." Meet gives an add-on no co-watching (the co-doing client is refused to us; research/sessions-loop/R4-synced-video.md), so the call's own room keeps the video in step.

1. **A video is a part, and the stage becomes the video.** The Plan page's Video part takes one address: a video file, an archive.org item, or a YouTube video. A leader can also put one up from the part's card. archive.org and files play in our own player; YouTube plays in YouTube's own player, with nothing of ours in front of it.
2. **The leader moves the room, from the panel.** Play, Pause, and Back 10 seconds sit on the video part's card. The room keeps one state (what is playing, where, and when, by the room's own clock), and every stage plays its own copy and steers toward it: a small gap is closed by playing a little faster or slower, a large one by a jump. The stage has no sign-in, so the leader's own stage follows like everyone else's.
3. **Everyone presses once.** Meet's stage cannot start a video by itself, so each stage shows Join the video until its person presses it. For YouTube the press must land on YouTube's own play button, so the stage says Press play to join the class beside the player. A stage that is refused later says Press to catch up.
4. **Anyone can step away.** Watching on my own stops following on that stage alone, with the player's own controls; Back to the class returns to the room's place. Nobody else's video moves.
5. **The leader sees counts, never names:** in step, catching up, on their own, and not pressed play yet, from each stage's small report (its state and how far off). Nothing is kept after the call.
6. **Marks keep the video's time.** The header's Bookmark this moment, pressed while the video is on the stage, saves the video and its seconds with the optional word, private to that person (December 4, 2026: one bookmark, not a second Mark this moment on the card; "The learner's panel is the class in order", rule 8).
7. **A video's makers stay in view.** archive.org and YouTube videos play from their own homes with their names and links; we never copy or re-host them.

## Interactive models (December 3, 2026)

Ben: "the capabilities of the Interactive Models (i.e., locking the view for learners or allowing it to be used as an individual artifact)." Ideas at Play runs both on its own site, a presenter link where students watch while the teacher drives and a "Learn on your own" copy that saves each person's progress (research/sessions-loop/R2-ideasatplay.md, sections 5 and 9). The three names below are R2's proposal, which Ben has not confirmed, so they live only in `ModelModes.WORDS` (`assets/model-modes.js`) and change there.

1. **A model is used one of three ways, chosen on the part and at the moment of showing.** The Plan page's Interactive model part and Give everyone a model both offer The leader shows it, One model everyone shares, and A copy for each person, as one choice under Who moves it. A model with no copy on this site can only be a copy each, unsaved, and the picker says so when it falls back.
2. **The leader shows it, and everyone else follows.** Only the leader's stage sends the model's state to the call's room, and the room refuses a change from anyone else. Every other stage takes each new state and locks the model the way Ideas at Play's own read-only lock does: its controls are disabled and every click, key, and drag is stopped before the model sees it, while scrolling still works, so a learner can read at their own pace. The credit line under the model starts with The leader is showing this, which is the one sentence the lock needs, because a disabled control does not say why. Each viewer keeps their own text size, and a mark of who is typing never travels.
3. **The leader can let go, and take it back.** While a model is up, the leader's row says how it is used now with one press beside it: Let everyone try it, which turns it into a copy for each person that starts from where the leader stopped (as Ideas at Play's "Continue from a room" does), or Take it back, which locks every stage again on the leader's model. Nothing reloads, so nobody loses their place.
4. **One model everyone shares** is as it was: anyone's change is everyone's, through the room.
5. **A copy for each person is saved as that person's work.** Each stage keeps its own state and saves it at most every two seconds and whenever the stage is hidden: in a cohort, through the learner's own panel into their row in `model_copies` (one per person per model in the cohort); in an open room, in that person's own browser, since there are no accounts. It comes back the next time the same model, at the same version, is up as a copy each, before they change anything. A saved copy is never put into another version, because a newer version may read the same state differently.
6. **Leaders can open a learner's saved copy, like workbook answers.** Ben, December 3, 2026: "Yes, like workbooks." The leader's row reads "5 have their own copy saved" (counted by the call's room) and, under it, each person whose copy of this model at this version is saved, by name, with the leaders-only marker (Everyone’s copies) that workbook answers carry. Pressing a name puts that copy on the leader's own stage only, locked, with whose copy it is in the credit line, until Back to yours; nothing from it is sent to the room or saved, so a leader never changes a learner's copy (the database lets only its owner write it). A learner's own copy carries the same marker their workbook answers do (Your copy: You and your leaders) under the model on their stage; in an open room, where a copy stays in the browser, it says On this device. After the session, the session page lists every saved copy under Saved models, by person, model, and when it was saved, for its leaders (and each learner's own for them); it does not open the model at that state yet. The database's switch is `private.leaders_read_model_copies()`, true from migration 20261203080000.
7. **Every model is credited where it shows.** Its title (linked to its page), author, version, Ideas at Play, and CC BY 4.0 linked to the license, with "changed" on every copy that carries our bridge, which is every model run from this site's copy.
8. **A model is called a model, and shows how it is used** (real call, December 3, 2026). The header's stage line says A model: and its title, never A website. While a model is up, Who moves it shows how it is used now, and before one is up, the leader's last choice, through every redraw. A learner's heading has nothing to try while the leader shows it, Try the model on your screen for a copy each, and Move the model together on your screen for one model everyone shares. A learner's panel tells the call's room again, at most every 20 seconds while their copy is saved, that it is saved, since the room counts each person once and forgets its count when it starts again.

## The rooms (December 4, 2026)

Ben, December 4, 2026, deciding K7 (research/sessions-loop/K7-breakout-control-center.md; README, "Decided by Ben"): the view of every room "lives on the main call's stage, and becomes the debrief"; "each room's card counts who is in its Meet call from Meet's own participant list" (breakouts rule 16); and "at the debrief, each room marks one thing to show and the leader puts it up." The main call is nearly empty while rooms run, so its stage is, in effect, the leader's big screen, with no tab to switch to and nothing new to sign in to; the panel keeps the controls.

```
 The rooms                                     7:40 left
 +----------------------+ +----------------------+
 | Pricing   Asks for…  | | Room 2               |
 | Agree on one price…  | | (Mei) (Sam) [Lee]    |
 | (Ana) (Kofi)  Guest 7| | Free, then a fee…    |
 | Per seat, because…   | |                      |
 | Board: step 3 of 4   | | Board: step 1 of 4   |
 +----------------------+ +----------------------+
 Answered  Q1 2 of 2  Q2 1 of 2      in the call  no Human Shaped  not here yet
```

1. **Launching rooms puts The rooms on the main call's stage** (the show's stage `rooms`). The leader can take it down, and puts it up again from Each room's work (Put up the rooms).
2. **While rooms run, a card per room fills the stage:** its name, its prompt, its people, its newest answers as saved (up to three, the rest counted), the room board's step once the room has taken a turn, and Asks for the leader. A room with no answers yet whose own board has something of theirs on it (not a piece of the part's template, and not something erased) says *Work on their board*, never *Nothing saved yet*, and the leader's running list counts it as the room's last activity (*Worked on their board*), so a room drawing together is never flagged quiet (real call, December 4, 2026: a card read *Nothing saved yet* over a room whose board held a note; `on_stage()` gives each room's `board_at`, migration 20261204100000). A footer counts, for each workbook question, how many of the rooms given that workbook have answered it (Answered Q1 2 of 3), and the rooms' clock sits at the top. Two, four, or eight rooms fit Meet's stage beside a tile (about 765 by 430) and full (1280 by 720), light and dark: the grid's rows share what is left above the reactions' strip, and a small card drops its prompt and its questions before its answers.
3. **Who is where shows only on a leader's own stage,** drawn from that leader's panel (breakouts rule 16): in the call (filled), in the call without Human Shaped open (outlined), not in the call yet (dashed), visiting (italic), and a name Meet gave someone tied to no one here (dotted), with a legend in the footer, because an outline cannot say what it means. A call for the leader shows there too. Every other stage in the main call (someone back early, and everyone at the debrief) draws the rooms' work alone: their answers, the board's step, and what they marked. What rooms think and make is what the class will see at the debrief anyway; who is missing and who asked stays the leader's.
4. **When everyone is called back, the same cards become the debrief** (The rooms, back together). Each card shows what its room marked: that one answer, its workbook, or the name of its board or a member's app. A room that marked nothing is dimmed and still shows its answers; a room already put up says Shown. Presence and calls for the leader leave the cards, since everyone is back.
5. **Each room marks one thing to show.** In a room's own call, the room card holds What your room shows when everyone is back: one press marks any answer the room saved, its whole workbook (once it has two answers), its board, or a member's app, and a second press on the marked one unmarks it. Anyone in the room can change it until the call back; after that the database refuses (`pick_room_show`, `groups.show_pick`). The marked choice is outlined, never filled (Rules, 5). A model copy is not offered yet: a room shares no copy.
6. **The leader puts each up, one at a time.** At the debrief, Each room's work lists the rooms that marked something first, each with what it marked and Put on stage in its own row, never again in a section button (real call, December 9, 2026); Back to the rooms returns the stage to every card. Its place above the rows is kept, unseen, while the stage already shows them, so putting a room up moves no row under the pointer (Controls in the panel, rule 14). Each room's line says, in words, how many are in it and what it shows (*2 people, nothing marked yet*; *3 people, shows their board*), while the rooms run and at the debrief alike, never a bare count (`RoomsViewLib.workLine`; real call, December 4, 2026: the line read only *Room 1 (2)*). A room put up shows its marked thing: a member's app framed for everyone (one that refuses to be framed shows the room's answers instead), its board, its one answer, or its whole workbook; a room that marked nothing shows its people and answers, as before (Parts brought from Course Builder, rule 7).
7. **What it reads.** Every stage's cards come from `on_stage()`, which gives every room of the session's latest launch (the open rooms, or those that ended last) with their people, answers, and marks only while a leader has the rooms up, read again every fifteen seconds; a panel inside a room does not read it while its own room's stage shows, and does once the rooms end and its stage becomes the main call's rooms, because only `on_stage()` can name a call guest to a learner (real call, December 4, 2026: on a learner's room-call stage after End breakouts, a guest's chip read *Someone*). *Check: `tools/test/rooms-view-lib.test.mjs`, `tools/test/addon-lib.test.mjs`, `supabase/tests/test_policies.py` (the rooms on the main call's stage).*
8. **A room's own call gets the room's board on its stage, from the room card, for anyone in the room** (December 4, 2026). Ben, in a real call that day: "I do not see a stage in the breakout room, even though it says that there is a board that will come back for the debrief." In the main call the leader starts Meet's activity; in a room's call nobody did, so learners had only the panel. While the rooms run, the room card carries one button, **Put our board on the stage**, for anyone in that room's call, leaders visiting included. Its press starts Meet's activity itself (Meet starts one only from a person's gesture), with the main stage and the panel, and everyone who joins the activity in that call sees the same stage: the room's own board, the very board its debrief brings back as Our board (the group board, laid with its In groups part's template and heading, Board templates rule 5), filling the stage, with the rooms' clock as the usual pill at the top right. It is offered whatever the room marked to show, a link or a few words included. Only a leader may make a group's board, so the launching leader's panel makes every room's board at the launch, and the first learner to press finds it there. Once this person's stage is open the button gives way to *Our board is on the stage.*; Meet allows one activity a call, so when someone else in the call already opened it (an open room sees this from the stages in its call; a cohort's panel learns it when Meet refuses), the card says *The stage is already open in this call. To see it, press Join activity at the top right of Meet.*, logs Meet's reason, and never starts a second one. After the call back, the room's stage says *Come back to the main call*, as the card does (a cohort's says why under it). In an open room's breakouts, whose rooms keep no board, the stage shows the room's call's own drawing (Draw together, kept on the relay until that room ends): anyone in a call the main call linked may put it up and add to it, nobody there can clear it, and nothing else opens to them. Each person's panel tells their own stage the rooms' clock and the call back, since a room's call keeps no clock of its own; on the room page (`/room/`, Open rooms, rule 7), where there is no Meet to carry the message, the page hands the panel's word to the stage in its frame, and hands it again whenever that stage loads, so a person on a phone sees the same clock and the same Come back to the main call (December 4, 2026; *Check: `tools/test/room-page-clock.test.mjs`*). Anyone in that room's call includes a call guest, someone in the call by its link with no enrollment: the database lets a call guest of the cohort who is in a breakout room see and draw on that room's board, and no other (real call, December 4, 2026: a guest's room stage read *Only people in this cohort can open this*; `private.can_see_board`, migration 20261204090000). *Check: `tools/test/room-stage.test.mjs`, `supabase/tests/test_policies.py` (a room's board is for anyone in that room's call).*
9. **While rooms run or are coming back, the main stage keeps the rooms' views until the leader chooses something else** (real call, December 4, 2026: rooms launched before Start the session, Start put the part's slide over The rooms, and after the call back the stage never became The rooms, back together). Moving to a part (Start the session, Next, Back, a line of the run of show) is not a choice of what the stage shows, so it leaves The rooms, or a room put up, where it is; once the rooms end, moving to a part brings its slide back as before. Anything else the leader put up (an answer, someone's app) follows the part as it always has. *Check: `tools/test/show-run.test.mjs` (`ShowViewLib.keepsStage`, `goChange`).*
10. **Running rooms are always where the leader can reach them, whether or not the session has started** (real call, December 4, 2026: launched from Tools before Start the session, the running list, with Call everyone back, Add 5 minutes, and Visit, went into This part, which is hidden until the start, and appeared nowhere). Before the start the rooms sit in Before you start, right under the stage and recording rows; once the session has begun, under This part, as rule 2 of the Session tab says. A rooms part with no rooms running holds the setup there too; otherwise the tool stays in Tools. *Check: `tools/test/part-card-lib.test.mjs` (`PartCardLib.roomsHome`).*
11. **A panel or stage in a room's call follows the launch now on that call** (real call, December 4, 2026: after End breakouts and a new launch onto the same saved link, the room call's panel kept the old room's card, and its stage the ended room's board, which refused even an enrolled learner, until the activity was ended and reopened). Whenever the panel reads the rooms again, which every launch signal makes it do, it takes the open breakout room whose call is this call as its room (`AddonLib.roomNow`), and redraws its card and its stage. A stage never shows an ended room's board: with no open room on the call it shows nothing of the old one. *Check: `tools/test/room-stage.test.mjs`.*
12. **End breakouts ends everything the rooms put up, whatever the clock did** (real call, December 4, 2026: after the clock reached 0:00 and End breakouts, the rooms ended in the database but their signal stayed up, so seventy seconds later the leader's panel still read In breakouts, Coming back, *No one is in a room*, and End breakouts, and Learners see still said Go to your room). A rooms signal whose clock ran out stays up for ten minutes on its own, and Call everyone back sends a second one, so End breakouts clears every rooms, call-back, and message signal of the session still up (`BreakoutsLib.clearOnEnd`), then ends the rooms. *Check: `tools/test/rooms-end-and-phase.test.mjs`.*
13. **Every panel and stage reads where the rooms are the same way** (real call, December 4, 2026: while rooms ran with 9:30 left on the leader's stage, a guest's main-call stage said *The rooms, back together* with no clock). The rooms are running while their signal is up and its clock has not run out, back once it runs out or everyone is called back, and nowhere otherwise (`BreakoutsLib.phase`), for the cards, the clock, the debrief, and the leader's list alike. A learner's panel sends its stage again whenever that changes, on a new launch as much as on rooms first appearing (`BreakoutsLib.phaseKey`): a relaunch with an earlier launch's rooms still up had left their stage on the old debrief. Where the phase comes from: the session's rooms signal (its `ends_at` and `cleared_at`) and whether a newer call-back signal stands, read by every panel through `SignalsLib.state` and nothing else. The stage draws the phase and clock its panel sends in the view's `rooms` and never works them out itself. A learner's *Your breakout room is open* notice comes separately as `roomsOpen`: when it rode in the same `rooms` field, it replaced the rooms on every learner's and guest's stage while the rooms ran, so their stage kept the last debrief it had drawn, with no clock and no cards (second recheck, December 4, 2026). *Check: `tools/test/rooms-end-and-phase.test.mjs`.*
14. **Each room's work is drawn again whenever the rooms change under it**: a launch, the clock running out, a call back, and End breakouts (real call, December 4, 2026: after End breakouts the line kept *2 people, nothing marked yet* and the heading never folded). At the end the line drops *yet*, since no mark can come, and the list folds under Each room's work unless the part on now is the rooms part or the one right after it. *Check: `tools/test/rooms-end-and-phase.test.mjs`.*
15. **Who is in a room follows the launch now on that call** (real call, December 4, 2026: after a relaunch onto the same saved link, both people were in the room's call with Human Shaped open, and the leader read *0 of 2 there* and *not here yet* for about a minute and a half). When a panel in a room's call takes the new room as its own (rule 11), it says so to the class channel at once, so the leader's count reads the new room, never the ended one. *Check: `tools/test/rooms-end-and-phase.test.mjs`.*
16. **Countdown, then end room calls** (December 9, 2026). Ben, choosing among options after two measurements: "Countdown, then end room calls." Earlier, December 9: "I like the idea of ending them after a countdown, but I want to make sure that no one has trouble getting back to the main room." The measurements (research/sessions-loop/BREAKOUT-CONNECTIONS.md, "Measured, December 9", parts 1 and 2): one account can be in two calls at once, and a window the add-on opens cannot move Meet's tab (SecurityError, with a new tab as the fallback). So the app cannot move anyone, and does two things instead: End breakouts ends them too, at once, whatever time is left (Ben, December 9, 2026: "Yes, end them too").
    - **The countdown.** When the rooms are called back (Call everyone back, or the time running out), the thirty seconds before zero are the countdown, and the room card says *Back to the main call in 0:30. This room's call ends then.*, with the time ticking. The second sentence is there only for a call the app made; a room in a pasted, pool, or standing call reads *Back to the main call in 0:30.* During the countdown the card's one filled button is **Back to the main call** (where to be, rank 3), whether or not learners could come back early; it goes through `/back/?to=<main call's code>` as before. The button is called Back to the main call everywhere, before the countdown (outlined), during it, and after zero.
    - **The end.** At zero the leader's panel ends each room's call that the app made, with Meet's `spaces.endActiveConference` (scope `meetings.space.created`, `MyDrive.endCall(token, code)`, the space addressed by its meeting code). A room's call the leader pasted, a pool link, and a cohort's standing room are never ended: how each call was made is kept at the launch (`groups.app_made`, set by `launch_breakouts` for a fresh call only; migration 20261209050000). The panel uses the Meet token it made the calls with and never asks Google for one at zero; a co-leader's panel without it asks nothing and says nothing. Each room is asked about once: an already ended call (404) or one with no one in it (400) counts as ended, any other answer is kept as the reason in the leader's status line (*Room 2's call is still open: ...*), and nothing is retried.
    - **More time.** In a room's last two minutes the room card offers **Ask for more time**, a request to the leader like Ask your leader to come (`live_requests` kind `time`; one waiting a room, taken back only by who asked). The leader sees *Asks for more time* on that room's line and in Waiting for you, with **Add 5 minutes** (for that room alone) and Not now. Add 5 minutes gives the room its own end (`groups.ends_at`, five minutes past its clock), and the room keeps running on its own clock past the call back; its call is ended at its own zero, not at this call back. The room's line says *More time, until 3:42 PM*. Adding time to every room makes a room's own end the rooms' clock again once the rooms' clock passes it. The room's own stage follows its own end as its card does, and the main call's The rooms shows it as still running, with its own time left, until its own zero, read through `BreakoutsLib.roomClock` (`ownPhase` for the room, `RoomsViewLib.cards` for the main call).
    - **The words.** Room calls are separate Meet calls, so the way back always says the main call: *Come back to the main call* after the countdown, *Back to the main call* as its button, *Back in the main call* on the leader's list (Ben, December 9, 2026: "Countdown, then end room calls").
    *Check: `tools/test/room-calls-end.test.mjs` (which rooms end, and when), `tools/test/room-call-countdown.test.mjs` (the card and the leader's panel), `tools/test/room-own-end-stages.test.mjs` (a room's own end on its stages), `tools/test/main-call-words.test.mjs` (the words), `tools/test/my-drive.test.mjs` (endCall), `supabase/tests/test_policies.py` (app_made, a room's own end, Ask for more time).*
17. **Tell the leader when Google is asking** (C1-a, December 9, 2026). In a real call that day, the first Send to breakouts sat on *Making a call for each room…* while Google's account chooser waited, because the Meet token from the morning had expired. When the chooser timed out, the launch quietly fell back, with no word that Google had been waiting on the leader. So:
    - **While Google asks, the line says so.** The moment Google's window opens (`MyDrive.connect` tells its caller, `opt.asking`, just before it asks), the status line reads *Google is asking which account to use. Its window may be behind this one.* in place of *Making a call for each room…*, which comes back once there is a token. A token already held never shows it.
    - **A sign-in that is closed, blocked, refused, or timed out launches nothing.** The line says what happened and that no calls were made (*Google's sign-in was closed, so the rooms' calls weren't made.*, or *timed out*, *couldn't open*, *didn't sign you in*), with **Try again**, which asks Google again from that press, and **Use the saved links** as a text button, a choice the leader makes. The rooms never fall back to the saved links by themselves after a missed sign-in. Calls that fail after the sign-in worked (an error, a quota, Google's twenty seconds) still launch from the saved links, in one line, as rule 15 of the breakouts says.
    - Use the saved links now stays beside the waiting line, as before.
    *Check: `tools/test/rooms-signin-asking.test.mjs` (`BreakoutsLib.callsFor`, the words, and both panels).*


## An empty deck (December 9, 2026)

A session with no slides opens the slide editor on one slide named for the session ("# <title>", or "Slide 1" with no title). No ready-made slides are ever added to someone's session. Ben, December 9, 2026: "When I clicked \"Edit on your stage\" ... three slides automatically generated: \"what are we building today\", \"one thing we want to be true by the end\", and \"Try it\". There is no reason for that to show." *Check: tools/test/room-lib-breakouts.test.mjs.*

## Names for breakouts and Next (Ben, December 9, 2026)

- **The feature is Breakout Rooms, and the shorthand is Breakouts.** "Rooms" alone is used only where it plainly means breakout rooms. The action that starts them and sends people is **Send to breakouts**, in every panel, on the tool's tile, and on the launch button. Ben: "We should do \"Send to breakouts\" because that describes the full action of what is happening. You are starting the Breakout Rooms and sending learners to them." Also: "Breakout Rooms are the full title of the feature. Breakouts is a shorthand way of referring to them and Send to Breakouts fits far better."
- **The leader's Next names what comes next**, in cohort and Drive sessions alike (Ben chose it, December 9): since One card, one button, the button reads Next and the part's title is its second line, with "Next: <part title>" its aria-label.

## Close only closes (Ben chose it December 9, 2026)

In a real call that day, an open room's bar read *Close the question*, and pressing it closed the question and moved the session on, so the answer on the stage was replaced. Ben's choice: "Close only; Next stays separate."
1. **Close the question only ends answering.** The answers, and whatever the stage shows (the question with its answers, or one answer put up), stay where they are. A cohort's Close keeps the closed question on the stage with its answers.
2. **Then the bar offers Next.** Once the question is closed, the bar's button reads *Next:* and the next part's name, and moving on is that separate press.
*Check: `tools/test/close-only-closes.test.mjs`.*

## The session file (December 9, 2026)

The Session tab holds only what runs the session. The session file's rarer actions sit in one menu on the session's name at the top of the panel, labeled **Session file** (a folder icon). Its card's heading says where the session is kept ("In your Drive as <name>", or "Kept in this browser only"), and its items are:
- **Run another session**, which opens the session list;
- **Edit the plan**, which opens /plan/ on this file in a new tab, or **Plan a whole session** when the session has no file yet;
- **Save to my Drive**.

There is no Drive block at the foot of the Session tab, and no separate Open from my Drive, because Run another session lists the Drive sessions. This follows the pattern of a document's title with its File menu (Google Docs, Slides) and an add-on's overflow menu at the top of its panel. Ben, December 9, 2026: "it doesn't make sense to clutter the main session interface with actions that a typical leader is not going to do very often as they are running a session. We need to research and develop a better solution for these administrative functions that should be present but not front and center or cluttering up the session tab."


## Google Drive in the panel, without connecting again (A7, December 9, 2026)

Ben, December 9, 2026: "If the leader has already connected their Google Drive in order to launch the session from Google Drive, is there any way to avoid having them reconnect their Google Drive once in the session?"

1. **The site's own token first.** Before the panel asks Google, `MyDrive.connect()` asks the browser for humanshaped.org's own storage and takes the token /plan/ kept there (PLAN-DESIGN.md, The file). It is used only while it has at least five minutes left, carries the grants the action needs, and, when the action names a Google account, was asked for that account. `MyDrive.held()` then returns it, so the breakouts' presence reads Meet with it too.
2. **Only when the browser lends it.** The storage is asked for only when the browser lends it without a prompt (already granted to humanshaped.org, or third-party cookies allowed), because a prompt or a refusal can spend the click that Google's window needs. When the panel borrows the site's sign-in at its start, it takes the Drive token from that same storage at once. The clicks that try it are Show my Drive sessions, Connect Google Drive and Meet, and Send to breakouts (any launch that makes the rooms' calls).
3. **Otherwise, Google, quietly.** The panel asks Google with an empty prompt and the account hint it has, so a leader who granted Drive before sees Google's window close itself, as today.
4. **Nothing travels.** The token is never sent through the relay or Supabase, and the panel never writes it to the site's storage. It only takes it, and removes it there when it has expired or a check finds it revoked.

Measured November 6, 2026 (Sign-in in Meet, above): Meet's frame refused the Storage Access request then, so rule 1 may not apply in Meet today, and rule 3 is what a leader sees until a real call shows otherwise.

*Check: `tools/test/drive-shared-token.test.mjs`.*

## The open rooms' count (Ben, December 5, 2026; built December 9)

The leader's count in a Drive session reads "2 open", and its answer meter reads "1 of 2 answered". Each carries the tooltip "Counts browser tabs with this session open, not people." The words no longer say "tabs" (Ben's choice: "2 open", with a tooltip, rather than "2 tabs open"). This amends Open rooms rule 20. *Check: tools/test/open-room-here-words.test.mjs.*


## The room's question travels with the room (B1, December 9, 2026)

A breakout room's prompt appears in three places:
- on the room card in the main call;
- on the room card in the room's own call (already so, in both panels);
- on the room's own stage, as the line under its name, above its board.

A Drive session's room board also lays the prompt in as its first note (`SessionPlan.layMessages`). Ben, December 5, 2026: "there are two questions that are asked of the breakouts and in no iteration do the breakouts actually see those questions or have the ability to respond to them." Answering them is B2. *Check: tools/test/room-stage.test.mjs.*

## What travels between the rooms and the main call (B2 to B4, December 9, 2026)

From BREAKOUT-MESSAGES.md and Ben's December 5 decisions: "Rooms should be able to send as many messages back as they want. The session question should be answered in the way that it has been asked."

1. **A room answers the question it was sent with, the way it was asked (B2).**
   - When the rooms launch from a part that asks a question, each room's card shows that question with the same answer control the main call uses (QuestionView): choice, scale, words, rank, sort, dot, or mark.
   - Asked of each person, everyone in the room answers. Asked of the group, the room gives one answer, and anyone in it can change it until the call back.
   - A room with only a prompt answers in words: "Our answer", up to 400 characters, which replaces the mark.
   - The answers come back to the debrief beside the class's, and to the Rooms report.
2. **What a room sends up is a row, never bare text (B3).**
   - Every message and answer reaching the leader's panel is a `PC.row` built like the help request. It carries:
     - the kind's icon (answer `check-circle`, message `chat-circle-text`, help `hand-waving`);
     - the room's name;
     - who sent it (their name, or "Someone in <room>");
     - how long ago;
     - for an answer, the question it answers, in small type;
     - the words themselves, with a website as a site card;
     - one action: an answer's is Show on the stage, a message's is Reply.
   - Rows sit in the room's own section of the control center, newest first.
3. **Messages go both ways, as many as a room wants (B4).**
   - A room's card has "Message your leader", a short field of up to 200 characters plus Send.
   - Each room's messages form a thread in its section, with an unread count on the room's row. Reply sends to that room alone.
   - The leader's message arrives in a room as a card with an icon, "From <leader>", the time, and its words. The latest message from the leader stays on the card; earlier ones fold into "Earlier messages".
   - Every message is kept in the Rooms report (cohort) and in the run record (Drive sessions).
4. **Nothing summarizes a room for anyone.** The leader reads the room's own words, and the debrief shows them as written.

**Decided by Ben, December 9, 2026 (B2 to B4, multiple choice):**
- each person answers by default, and the leader can switch to "The room answers as one" at launch;
- a message to one room is a reply in that room's thread;
- in cohort rooms, "Our answer" and the debrief pick list both stay.

**A breakout room's own stage, before its board is up** (found live, December 9, 2026): it shows "Your room", the room's name, its prompt, the question it was sent with, and the rooms' clock. It never shows "This session has not started yet". The panel sends name, prompt, and question with the room's phase. *Check: tools/test/room-lib-breakouts.test.mjs.*

## Who came, from Meet's own records (E3 and C4, December 9, 2026)

Ben, December 9, 2026: "we should leverage everything we can from our newfound scopes for Google Drive, Google Calendar, and Google Meet APIs." The verified `meetings.space.created` permission reads Meet's records of calls this app made, and only those: each breakout room's fresh call (`MyDrive.space`) and Start a new call (`MyDrive.newCall`).

1. **What is read.** For a call this app made: the conference (`conferenceRecords`), everyone who joined it (`participants`, with the name Meet shows), and each join's start and end (`participantSessions`). Only a participant whose first join or last leave changed since the last read has its joins read again, so a quiet room costs the same two reads as before (breakouts rule 16). Every read goes through `MyDrive`'s one client, from the leader's panel alone.
2. **Arrivals, drops, and wrong breakouts, in the control center, for the leader only.** While breakouts run, each room's row adds at most these lines under its count:
   - *Ada arrived 2 min ago*: a join that came late (more than two minutes after the launch) or came back after a drop, for ten minutes;
   - *Bo left 1 min ago*: someone placed in this room whose every join here has ended, for as long as they are out;
   - *Cy is here, placed in Room 2*: someone placed in another room who is in this room's call, in place of *is visiting*.
   A name comes from the member it is tied to (a cohort's Google account tie; an open room's typed name, matched whole across every room), else from Meet. Nothing shows on any stage or to learners.
3. **The reads stop.** Reads run only while breakouts run, every twenty seconds, slower after a failure (forty, eighty, then every two minutes). A room whose call ended is read every two minutes until breakouts end; the call back and End breakouts stop every read. A run record's reads (rule 4) run once a minute while the session runs and stop when it ends.
4. **Who came, in a Drive session's run record.** When a Drive session runs in a call this app made, the host's panel reads that call's records and keeps them in the run's entry in the `.humanshaped` file, as `meet`: each person by the name Meet shows and the minutes of each join, counted from the run's start (PLAN-DESIGN.md, The file). The plan editor's Past runs shows them to whoever can open the file.
5. **When Meet will not say.** An account that cannot read, or a call Meet refuses, answers 401, 403, or 404. That is a quiet state: the reads stop for that launch or run, and one line says so where the reading would be: *Meet shares who came only for calls Human Shaped made.* Never a retry loop, never an error banner. A call this app did not make (a calendar event's call, a saved link, a cohort's standing rooms) usually answers with no record at all, which cannot be told from a call nobody has joined yet: a breakout keeps the add-on's own presence, as before, and a run in such a call keeps no `meet`; after ten minutes with no record, a run's reads stop and the same line shows.
6. **What is never read or kept.** No talk time, no microphone or camera state, no words, no Google account IDs in the file, and nothing about a call this app did not make. *Check: `tools/test/meet-attendance-lib.test.mjs`.*

## The session's own call, wherever the session is (E5, December 9, 2026)

A Drive session whose calendar event made a Meet call keeps it in the file as `call` (`{ meet, code, event, link, start }`, A1). It is read only through `MyDrive.open`.

1. **In Show my Drive sessions** (Your sessions, in the add-on), the session's row reads *Your call: Wed, Dec 30, 3:00 PM* in place of where it is, for a call starting no more than six hours ago or later. The panel reads the first twelve listed files for their call.
2. **In that very call, it comes first, marked *This call*.** When the panel's own meeting code is the session's call's code, that row moves to the top of the list and says *This call*, whatever its time.
3. **On the welcome stage of a Drive session,** under its title, the call's time in each viewer's own time zone (*Wed, Dec 30, 3:00 PM*), when the session has one. A session with no call shows nothing there. *Check: `tools/test/session-call.test.mjs`.*

**Connect Google Drive and Meet** (Ben, December 9, 2026, multiple choice): the keep box's one connect button asks for Drive and Meet together (`meetings.space.created`, already verified), so a session run without breakouts still records who came.

## Sending content into the rooms (B5, December 9, 2026)

Ben, December 5, 2026: "I'd really like to be able to launch any kind of content into a breakout, including workbooks, boards, or other question types." (research/sessions-loop/BREAKOUT-MESSAGES.md, M5, and "Decided by Ben".)

1. **Send to breakouts, while they run, to Every room or to one room.** In the leader's control center, under the rooms and the message field, one form sends content into the rooms. It has the kind, the content, and where it goes (Every room, or one room by name). Its button says where: *Send to breakouts* for Every room, *Send to Room 2* for one room. The same form, with the same words, is in a cohort's panel and in a Drive session's. Before the launch, the setup holds the same form as *Send with the rooms*: what it holds shows as a row (with Remove) and goes to every room as they open.
2. **Six kinds, named for the session's parts:**
   - **Question:** any of the session's questions, or a new one written in the question builder. It is any kind (choice, scale, words, rank, sort, dot, or mark), with Each person answers or The room answers as one (B2's rules).
   - **Board:** the room's own board, blank or from a board template. A template is laid only on a board nothing was ever on (Board templates, rule 3), so a room's work is never drawn over.
   - **Workbook:** one of the session's workbooks (a cohort), or a Workbook part of the plan (a Drive session), answered by the room together.
   - **Slide:** one slide from the session's deck.
   - **Website:** any website, checked first as Show a website checks it. It fills the room's stage.
   - **Interactive model:** a model from Ideas at Play, used as One model everyone shares or A copy for each person, as the main call's model tool uses it.
3. **What a room was sent goes on its stage and its card.** The room's own stage shows the newest thing sent, with the rooms' clock. The room card shows it as a row with the kind's icon, its name, and what it is, and one button puts it on the stage (*Put the question on the stage*, *Put the slide on the stage*, and so on). A question is answered on the card, and a workbook is filled in on the card. Nothing else on the card changes.
4. **Each room sees only what was sent to it, or to Every room.** Sending to Every room gives each open room its own copy. A room never sees what another room was sent, and only a leader sends.
5. **What comes back comes back the way the main call's does.** A question's answers are B3 rows in the room's section and sit beside the class's in the debrief. A workbook's answers are the room's group answers. A board's work is the room's board, and a model's copies are each person's saved copies. The leader's row for each room says what it was sent last, by its kind's icon and name.
6. **No second set of tools.** The form uses the main call's own pieces: QuestionView's builder, the board templates, the workbook form, the slide renderer, Show a website's check, and the model picker. Their words stay the same.

*Check: `tools/test/room-sends.test.mjs`, `tools/test/room-logic.test.mjs` (roomsSend), `supabase/tests/test_policies.py` (send_to_rooms, room_sends).*

**A7, Ben's choice (December 9, 2026):** the kept Drive token may also carry Google's basic identity (openid, email, profile, userinfo.email, userinfo.profile), which Google bundles from Google sign-in on the same client. Measured live, every real token carried them, so the strict rule kept none. Nothing else is allowed.

**Amendment: a question sent into the rooms is rooms only** (Ben, December 9, 2026, multiple choice: "Rooms only"). A question sent into breakout rooms shows only in the rooms it was sent to, and never as an open question in the main call: not on the main stage, not in the main call's panels, and not in the main call's list of questions or their answers.

7. **A question written to send is the rooms' alone.** In a cohort, it is kept as a rooms-only question (`live_checks.rooms_only`). Only the rooms it was sent to and the cohort's leaders read it; everyone else in the main call never receives it. The main call's open questions, its stage, and an answer put on its stage leave it out, the leader's panel included. In a Drive session, it lives with the breakout (what the rooms were sent), never as the main call's question.
8. **The leader's control center still shows it, and its answers still come back** as the room's B3 rows and in the debrief, under the room that answered, never beside the class's. A question the session already asked in the main call, sent to the rooms as well, stays the main call's question.

*Check: `supabase/tests/test_policies.py` (rooms-only questions), `tools/test/room-sends.test.mjs` (rooms only), `tools/test/room-sends-relay.test.mjs` (rooms only).*

## A room shows its screen (C5, Ben chose it December 9, 2026)

A breakout room can show what it made on the main stage at the debrief, live, from its own screen.
1. **On the room card:** "Share our screen" opens humanshaped.org/share/ in a window, as the main call's screen share does (`ScreenShare`), because Meet frames the add-on without screen capture. The room's pick, what it shows at the debrief, becomes "Our screen". The window says it is sharing, and has Stop.
2. **At the debrief:** the leader's "Put up Room N's screen", in that room's own row, puts that room's screen on the main stage. The picture travels peer to peer on the screen's own channel (`screen:<id>`). It does not depend on which Meet call anyone is in, so it crosses from the room's call to the main call. Nothing is kept, and the picture never touches a server.
3. **When it stops:** if the sharer closes the window or leaves, the stage says "Room N stopped sharing" and goes back to the room's card. A screen is never put up without the leader's press.
4. **The rooms card says it.** While a room shares, its card on The rooms reads *Sharing its screen*, and at the debrief that counts as something to show, never *Nothing marked to show* (real call, December 9, 2026).
5. **Learning orientation:** the room shows its own work in its own words. This is a stage for what the room made, not a recording.

*Check: `tools/test/room-screen.test.mjs`, `tools/test/room-screen-debrief.test.mjs`, `supabase/tests/test_policies.py` (a room's screen).*

## In Zoom (Z9; the model Ben chose December 10, 2026)

Zoom is not Meet. Its meeting window is **"Single window with tabs"** (Zoom's
Meeting window view setting): tabs for video and for content (a share, a
whiteboard, an app in the **main meeting window**), and **the right panel**,
where the **Zoom Apps panel** runs each person's own copy of an app
(research/zoom/Z18). The right panel is the only place every client runs an
app; the main meeting window, Collaborate, expanding, and popping out are
desktop only. Ben, December 10, 2026: desktop first; phones and tablets
supported where it costs the desktop nothing; Zoom's web client is not
built for; Zoom's app review is expected anyway.

The model, chosen that day: **each person's own Human Shaped copy is their
whole session view, the stage large and interactive with their panel beside
it, kept in step by Collaborate.**

1. **One room per meeting.** A meeting's room code comes from its UUID
   (`HSPlatform.zoomMeetingCode`, "zy…"), which every role reads on every
   client; each breakout room's from its id ("zz…"). The stage and panels
   keep everyone together through our own realtime, as in Meet.
2. **The leader** works in their own copy, in the main meeting window
   (`runRenderingContext`, host only) or expanded (`expandApp`): the stage
   large, and beside it the leader's panel as designed above (Session,
   Tools, People; one filled Next). Starting the session starts
   **Collaborate**, which brings everyone's copy into the same session and
   prompts anyone who joins later.
3. **A desktop learner's** copy opens through Collaborate, expanded: the
   stage large, where they press choices, type, place dots, draw on the
   board, and try a classmate's app on their own stage, and beside it the
   learner's panel, the class in order, one thing open at a time. The
   meeting's video tab stays one click away.
4. **A phone or tablet learner's** copy fills the screen, the stage above
   their panel (measured on an iPad, tick 31 and 39). Zoom's mobile app has
   no Collaborate, so their copy joins the room by its code as it does now;
   on mobile Zoom closes the app when it moves someone between rooms, and
   the room lines say how to reopen it (tick 32).
5. **Anyone who cannot join Collaborate** sees Zoom's own share of the
   leader's view (Collaborate's built-in fallback); the room's link
   (People, Without the add-on) lets them answer in a browser.
6. **Breakout rooms** are Zoom's own (Send to breakouts; rules 10 and 11
   below). Zoom has no Collaborate or Layers there, so each person's copy
   opens their room's page, as measured (tick 27, 31).
7. **What only Zoom needs lives where Meet keeps the same verb**, never as a
   row on top of a panel: Invite everyone in Zoom under People, Bring people
   in; the room's link under People, Without the add-on; the stage's Open or
   Close where Main stage is.
8. **Sign-in and Drive** come through the person's own browser (rule 13).
   Signing in, GitHub signs in there into a session made for Zoom alone, so
   the browser's own sign-in is never shared or touched; the code shows on
   both screens. A cohort's meeting opens the add-on's own panel, any other
   the open room, where the host's Your sessions ends with Sessions I
   lead (the open room never says cohort): the add-on's panel, sign in, pick a session, and the meeting
   becomes the cohort's, as Meet's list of a leader's cohorts does.
9. **What Zoom's frame can't do goes to the person's own browser.** Zoom's
   app frame opens no windows, follows no new-tab links, and frames only the
   domains on the app's allow list. So in Zoom: any window or new-tab link
   opens in the person's browser (Zoom's `openUrl`; this site's pages on
   humanshaped.org); a website or app off the allow list goes up as a link
   each person opens, never a blank frame; Share my screen is Zoom's own
   Share ("Press Share at the bottom of Zoom."); the recorder opens in the
   leader's browser, beside Zoom's own Record. The allow list and
   `assets/zoom-links.js` name the same domains.
10. **To measure before calling it done:** where Collaborate opens each
   person's copy (a tab or the right panel), how an expanded copy sits beside
   the video tab, and what a desktop learner sees, on a second computer.

The rules that follow are the parts built before this model; where one
disagrees with the model above, the model wins until the rule is rewritten.


Ben chose to build Human Shaped Sessions in Zoom (research/zoom/README.md).
A Zoom App gives each person one frame, in Zoom's side panel or popped out,
not Meet's side panel plus a main stage everyone shares.

1. **The side panel is the panel alone, as in Meet** (Ben, December 10,
   2026: "The stage should take up the full screen. It should be the
   largest thing that everyone is looking at. It shouldn't be in the
   sidebar at all."). Each person's Zoom App opens the room page (`/room/`)
   with no stage on it, so the panel keeps the design refined in Meet and
   all of Zoom's side panel for the session. One panel everywhere: no
   Zoom-only panel, and no bar of our own on top of it.
2. **A Zoom meeting is a room** whose code is made from the meeting's UUID
   (`HSPlatform.zoomMeetingCode`; the meeting number, `HSPlatform.zoomCode`,
   only when Zoom gives no UUID), so everyone in the
   meeting shares one room and the stage keeps them together through our own
   realtime, as on phones.
3. **Zoom's page at `/zoom/`** only asks Zoom which meeting this is and opens
   the room. `/zoom/?diag` keeps it as a page that shows what Zoom reports.
4. **Served through the `humanshaped-zoom` Worker**, which adds the four
   headers Zoom requires. GitHub Pages can't send them.
5. **Browser guests have no Zoom Apps** (measured: the Web App's More menu
   has no Apps for a guest), so they use the People tab's own **Without the
   add-on** link, as Meet's phone users do; in Zoom it shows and copies
   `humanshaped.org/room/?<code>&from=zoom` (not the Zoom host's address),
   with the copy that works in Zoom's browser.
6. **No stage strip, no wordmark bar, no top row of buttons in the side
   panel.** A control only Zoom needs goes where Meet keeps the same verb,
   never as a new row above the panel.
7. **The name starts filled in** from Zoom's `screenName`, kept on that
   device only, the same way a typed name is.
8. **Words say where it runs:** in Zoom, the end card's "Run your own"
   reads "These tools are free in a Zoom meeting or any Google Meet call."
   (Ben, December 11, 2026: a learner's panel never carries "Run your own"
   while a session runs; it is for the end card only, on every platform.)
9. **The host invites everyone in** with **Invite everyone in Zoom** under
   Bring people in (People tab, the host's only), which sends Zoom's own invitation
   (`sendAppInvitationToAllParticipants`). People with the Zoom app get it as
   a chat card with View (measured on an iPad); browser joiners still need
   the link (rule 5).
10. **Breakouts are Zoom's own rooms** (Ben's choice). Send to breakouts, in
    Zoom, as host, creates and opens Zoom breakout rooms through the SDK.
    Each Zoom room gets its own room code from Zoom's room id
    (`HSPlatform.zoomBreakoutCode`, "zz…"), and those codes stand where Meet's
    call links stood, so the room's question, board, clock, sends, and Call
    everyone back work unchanged. Each person's app follows them on
    `onBreakoutRoomChange` and opens their room's page, then the meeting's
    again on the way back. Plan: research/zoom/Z12-zoom-breakouts.md.
11. **Rooms are assigned as in Meet:** Zoom makes the rooms assigned by hand
    and not yet open; once this room forms its groups (as it does for Meet),
    the host's panel assigns each member by matching their name in the room
    to Zoom's screen name, then opens the rooms. Anyone Zoom has no one for
    by that name stays where Zoom has them, for the host to place in Zoom.
    Letting learners choose a room is a later choice with a rule of its own.
12. **Limits stay visible:** only the host (or a co-host on a paid plan) can
    send people to rooms. A browser guest is moved by Zoom, but their tab
    stays on the main room's page, and the rooms view says they weren't
    seen in a room.

13. **Drive through the person's own browser** (Z15b): Google's sign-in can't
    open inside Zoom's app frame ("Google could not be reached", measured).
    Connecting Drive there makes a pairing with the Zoom host Worker, opens
    humanshaped.org/zoom/connect/ in the person's browser with Zoom's
    `openUrl`, and shows a six-character code in the panel that the browser
    page shows too. The page connects Drive as the site does (MyDrive) and
    hands over only what `MyDrive.shareable` allows, once; the panel, holding
    the pairing's secret, takes it once. Nothing in the Worker outlives ten
    minutes. Every Drive path (Your sessions, opening a file, saving the
    record) goes through it unchanged, because MyDrive keeps the token as if
    Google had given it in the frame. If `openUrl` fails, the link sits
    selected in the panel to open by hand.
14. **The stage is the meeting's main screen, shared by Zoom to everyone**
    (Ben chose it December 10, 2026, after research/zoom/Z17: "Share app +
    each panel"). Zoom apps converge on two layers: everyone sees the
    presenter's content as video, and each person responds in their own copy
    of the app. So the host's Main stage control (Before you start, and the
    Tools tab) asks Zoom for Immersive (`runRenderingContext`, host only),
    which puts the stage in the host's own meeting window (measured, tick 39);
    that stage then shares itself with Zoom's `shareApp`, which every
    participant sees, on a computer, a phone, or Zoom's web client.
    Take the stage down stops the share and closes Immersive. Learners open
    their own panel from the host's invitation (Invite everyone in Zoom) and
    answer, propose, show their work, and ask there, as the learner's panel
    already holds. What needs a hand on the stage itself (the board, trying a
    classmate's app on one's own stage) opens in the learner's own app,
    expanded on a computer. Collaborate (each desktop person's own synced
    stage) is left for later: desktop only, never in breakout rooms, and it
    needs Zoom's app review.

## One place to answer, and no promotion while people learn (Ben, December 11, 2026)

1. **A learner answers in the panel, once.** A choice, a scale, a set of
   choices, or written words is answered only in the panel (Ben: "Shouldn't
   there be only one place to answer the question?"). The stage shows the
   question large, and after the learner has answered, how everyone has; it
   carries no answer box and no answer buttons for those kinds, and its line
   reads "Answer in your panel". A dot, a mark, and a sort need their picture,
   so they stay answered on the stage; an order stays in the panel.
2. **"Run your own" is on the end card only.** A learner's panel never carries
   it while a session runs ("not a good look"), on every platform.
3. **In Zoom, a leader opens a Drive session from Zoom first.** The lobby offers
   the session this device opened last as one button (Drive connects in the
   browser, the session opens); Show my Drive sessions lists the rest. The
   planning page's Run in Zoom starts the meeting and opens the app; sending a
   session to a meeting already open by typing a code sits under a disclosure.

## A leader ends the session (December 23, 2026)

The session page read Finished only 45 minutes after the last move (JOURNEYS.md, the October loop, recorded as open). A cohort leader can now say it is over.

1. **Where.** *End the session*, outlined, at the foot of the leader's Session card, on the last part, or on any part once the session is past its time. Not before the session, not while breakout rooms run, and never in the bar: the bar's Next reads Last part, and a second press there must not end a class. An open room keeps its own End the session.
2. **Asked once more.** The same place reads *Yes, end it*, with one line under it: *The session page will read Finished. Moving to another part starts it again.*
3. **What it does.** `show_state.ended_at`, set from the database's time. The session page reads Finished and drops Join the call, the cohort page moves on to the next session, the panel's clock stops and reads *Ended*, and a learner's panel says *The session has ended.* It does not close the call, the main stage, or an open question.
4. **Taken back.** *Carry on*, or any move to another part or slide.
5. **A rehearsal does not count.** An end from more than ten minutes before the start is ignored.

*Check: `tools/test/end-session.test.mjs`, `supabase/tests/test_policies.py`.*
