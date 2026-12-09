# A4. The leader's words in the Meet panel, judged by what pressing them does

December 9, 2026. Ben, after a real call: "Within the meeting (on Google Meet), there were some very odd language in the leader panel. For example, "Put away the session" doesn't mean anything and seemed to have no effect."

## How it was done

What a leader does in a call, in their own terms: start the session, move to the next part or slide, go back, put something on the stage or take it down, ask a question and read the answers, send everyone to breakout rooms and bring them back, see who is ready to show and show their work, answer a learner who asks, keep or save what the room made, switch to another session, end the session.

Every string literal that reads as words was pulled from the leader's panel code: `open-room.js` (Drive sessions and open rooms), `addon.js`, `addon-lib.js` (cohort sessions), `breakouts.js`, `breakouts-lib.js`, `signals.js`, `signals-lib.js` (the leader's cue sections), `part-card.js`, `part-card-lib.js` (the Now card and run of show), `panel-frame.js` (header and bottom bar), `panel-words.js`, `video-part.js`, `model-modes.js`, `cohort-room.js`, and `addon/index.html`. That came to **about 1,130 candidate strings**. About **330 are seen by a leader** (the rest are learner-only, error codes, or keys). Each of the 330 was read against the question: could a teacher tell what happens before pressing it? Every control the table names was traced in the code to the message it sends or the state it changes.

The result: **26 rows need a change** (12 are clear renames, now in the patch; 7 need Ben's choice; 7 are behavior bugs or mismatches). The rest are kept. Kept strings are grouped at the end of each section, not given a row each.

## 1. The table

Verdicts: **keep**, **rename** (clear, in the patch), **decide** (a rename that needs Ben's choice or touches the lexicon), **remove**, **bug** (the effect is invisible or wrong).

### Session bar, lobby, and run of show (Drive session or open room)

| Current | File:line | What it does (read in the code) | Verdict | Proposed (icon) |
|---|---|---|---|---|
| Put the session away | `open-room.js:540` | Sets `plan = null`, clears the stored plan and the run file (`RUNF`), redraws. The stage, the title, and the room stay as they were. The Run of show section at the foot of the card disappears, taking the button with it. The bar's Next stops naming parts and goes to "Start the slides" or "Write your slides". The next start of this session keeps no Drive record. | **bug, remove** | Remove (separate patch, see §2) |
| Change / Close (beside "Session: title") | `open-room.js:445` | Opens and closes the list of your sessions (Drive files, cohorts), from which one press ends this session and starts the chosen one (`begin`). | rename | **Run another session** (arrows-clockwise), the cohort panel's own words for the same act; Close stays |
| Keep this session's record in the file | `open-room.js:219` | A checkbox. Each run's record (answers, picks, rooms) is saved into the session's own .humanshaped file in Drive. | rename | **Keep this session's record in its Drive file**, because "the file" names nothing in the call |
| Show my Drive sessions | `open-room.js:419`, `addon.js:1715` | Connects Drive and lists your session files. | keep | |
| Open from my Drive | `open-room.js:1418` | In the Slides pane, lists Drive files. Choosing one **replaces the plan and slides in place without restarting the room**. That is a third way to switch sessions, and it acts differently from the session bar's. | decide | Fold into Run another session (see §3) |
| Find a session shared with you | `open-room.js:431` | Opens /plan/?pick=1 in a new tab (Google's picker). | keep | |
| Start a session / Start one myself | `open-room.js:358` | Starts the room in this call with your plan. | keep | |
| Go / Stay (after pressing a run-of-show row) | `part-card.js:196-197` | Confirms moving to that part while answers are still coming. | keep | |

Kept: Your sessions, Running now, Session, Your session, Sign in, Your home, Teach this call together., That session has ended., The session has not started yet., Plan a whole session, Save to my Drive, Keep them in your Drive, Make a copy to keep saving, Connect Google Drive, Run of show, Speaker notes, Before you start, Main stage / Open, Everyone, On now.

### Header and bottom bar (both kinds)

| Current | File:line | What it does | Verdict | Proposed (icon) |
|---|---|---|---|---|
| Previous part (tooltip and aria-label of the ‹ button) | `panel-frame.js:102` | Drive session: back one slide or one point, and shown only on slides (`open-room.js:300`, `back()`). Cohort: `S.run.step(-1)`, back one step, a slide or a part. It is never only "part". | rename | **Back** (caret-left). Already in ICONS; pairs with Next |
| Write your slides (the bar's filled Next) | `room-lib.js:132,135` | Opens the Slides pane (`F.show('plan')`). It shows when the session in hand has no slides: after Put the session away, or in a Drive session with no talk part. A live-call primary that sends the leader to an editor. | bug | With a plan: "Last part" (disabled). With no plan: a disabled "No slides yet", so the leader opens a tool instead |
| Start the session (bar, when the welcome is up over a part that has already begun) | `addon.js:1671` | Takes the welcome off the stage (`setPin(null)`). The session is already running. | bug (words) | **Take the welcome down** when `S.run.current()` exists; Start the session only before the first part |
| Next part (cohort) vs Next: *title* (Drive) | `addon.js:1674` vs `room-lib.js:124` | The same act. The Drive bar names the part; the cohort bar does not. | decide | Next: *part title* in both (pattern already in ICONS) |
| Clear (stage line) | `addon.js:4622` | Takes down whatever is pinned over the part, so the part's slide or question comes back. | keep | |
| Closed / Open it (stage line) | `addon.js:4623` | Opens Meet's main stage. | keep | |

Kept: On the stage, Stage on, Stage off, Reconnecting, Time is up, Take 30 seconds off the clock, Add 30 seconds to the clock, Last part, Last slide, Next slide, Next point, Start the slides, Back to the slides, Close the question, Open the main stage, Close the main stage, Close it for everyone, Open everyone's panel, without a main stage, The session's page, Sign out, Show me around.

### The part's card and its menu (cohort)

| Current | File:line | What it does | Verdict | Proposed (icon) |
|---|---|---|---|---|
| The stage shows → Someone's work (a segment) | `addon.js:1991` | Does not change the stage. It opens the Apps tool or the Who is ready to show tool. So a mode control's press leaves the mode as it was and moves the leader to another tab, which breaks rule 19. | bug | Make it a menu item, **Choose whose work to show** (app-window), and keep the segment to The part and Board, the two it actually sets |
| Timer: Stop / Start | `addon.js:1979-1980` | Stops or starts the part's clock. | keep | |
| Put the path on the main stage / Take it off the main stage | `addon.js:947` | Puts "Where everyone is on the path" on the stage. The lexicon bars "path" on cohort surfaces. | decide | **Show everyone's progress** / **Take it down** (Ben to choose the noun) |
| Put it on the main stage / Take it off the main stage (a question's results) | `addon.js:3879` | Pins the question's results to the stage. | decide | **Put on stage** / **Take it down**, the words every other row uses (§3) |
| Open on the Plan page | `addon.js:1994` | Opens the part in /plan/, in a new tab. | keep | |

Kept: Change this part, Minutes, The stage shows, The part, Board, Start this part's clock, Stop the clock, Put the welcome on the main stage, Take the welcome off the main stage, Previous slide, Next slide, Reveal answers, Hide answers, Close, Open the question, Open it again, Take the board down, Open the board.

### The part's card (Drive session or open room)

| Current | File:line | What it does | Verdict | Proposed (icon) |
|---|---|---|---|---|
| Take the board down / heading Board (for a Draw together drawing) | `part-card-lib.js:82`, `open-room.js:1030` (`draw: 'board'`) | Clears the stage. The tool that put it up is named Draw together, and the card calls it Board. | decide | Heading **Drawing**, action **Take the drawing down** for the open room's `draw`. Needs a kind of its own in `KIND_HEAD` |
| Start a new drawing | `open-room.js:1106,1526` | Erases the shared drawing on every stage at once, with no confirmation. | decide | **Erase the drawing for everyone** (eraser), or keep the label and ask first |
| Remove every question / Remove every idea | `open-room.js:1093` | Clears all notes. | keep | |
| Reload it for everyone, Show the new version, Open it in a new tab, Stop the clock | `open-room.js:1099-1135` | Each does what it says. | keep | |

### Tools (Drive session or open room)

| Current | File:line | What it does | Verdict | Proposed (icon) |
|---|---|---|---|---|
| Questions for everyone (button under Propose and vote) | `open-room.js:1699`, `cohort-room.js:159` | Opens Propose and vote with the prompt "What would you like to ask?": everyone posts questions and votes. It reads as a heading, not as the act. | rename | **Ask for questions** (question), beside Ask for ideas. The feature keeps its name in ADDON-DESIGN |
| Its name (workbook field) | `open-room.js:1511` | The workbook's title. | rename | **The workbook's name** |
| Show (each offer under Work to show) | `open-room.js:555` | Checks that the link frames, then puts that person's work on the stage. | rename | **Show it** (projector-screen), the cohort's waiting row's words |
| Bring everyone back (host, rooms dealt without a breakout record) | `open-room.js:645` | Sends `groups open:false`, the same message as End breakouts. The rooms end; nobody is called back first. | rename | **End breakouts** (stop-circle) |
| Copy the link (under Without the add-on) | `open-room.js:1866` | Copies the room page's address. It really is copying a link, so the show-a-website rule does not apply. | keep | |
| Send everyone to a room | `open-room.js:1555` | Makes one Meet call per room and deals everyone into them. | decide | One name for launching rooms in every panel (§3) |
| Answer now | `open-room.js:1306`, `cohort-room.js:131` | Puts one asked question on the stage as a card, to answer aloud. | keep | |

Kept: All tools, Ask a question, Propose and vote, Show a website, Give everyone a model, Show a video, Ask for work, Breakout rooms, Draw together, Workbook, Start a timer, Put up instructions, Clear stage, People answer with, Ask everyone, Ask for ideas, Put it back on the stage, Put the drawing up, The drawing is up, Give everyone this workbook, From this session, Open *title* again, Ask everyone for their work, Stop asking, Put it on the stage, 1 to 10 min, −30 sec, +30 sec, Paste a link, Your sites, Learners can come back early, Show results as answers come in, Each person sees the answers after answering.

### Tools (cohort)

| Current | File:line | What it does | Verdict | Proposed (icon) |
|---|---|---|---|---|
| Take down (a tile's off button) | `addon.js:3562-3581` (7 places) | Takes that tool's thing off the stage without opening the tool. Every other row says Take it down. | rename | **Take it down** (the tile keeps its × icon) |
| Send to breakouts (tile) | `addon.js:3543` | Opens the Breakouts tool. ADDON-DESIGN's Words rule 5 says "Breakout rooms" in every panel; DESIGN-KIT's lexicon line lists "Send to breakouts". | decide | **Breakout rooms**, once the lexicon line is changed to match |
| Who is ready to show (tile) vs Ask for work (open tile) | `addon.js:3544` | The cohort tile shows the queue; the open room's asks for work. Different acts with different names, which is correct. | keep | |
| Main stage (tile) | `addon.js:3560` | Opens the stage controls (open, close, panels only). A noun among verbs. | decide | **Open or close the main stage**, or leave it, since its state is in the tile |
| Do it (on a learner's ask) | `addon.js:3481` | Per ask: question → asks it to everyone and pins it; card → puts it on the stage; board → pins the board; breakouts → opens the Breakouts tool. "Do it" was already removed for questions on November 12 for meaning nothing. | rename | Per kind: **Ask everyone**, **Put it on the stage**, **Put the board on the main stage**, **Set up breakout rooms** (users-three) |

Kept: Recognize someone, Give it, Bookmark this moment, Share my screen on the stage, Open the sharing window, Show them side by side, Take them down, Feature someone, Pick, Pick again, Feature them, Bring up *name*, Thank them, and bring up *name*, Thank them, and clear the stage, I have shown it, They have shown it, Open it, Put the board on the main stage, Take the board down, Open the board, Open the thread on GitHub, Ask the two closing questions, Ask it again, Show everyone the results, Hide the results, Close it, Change the question, Save the change, Ask it now, Read the answers, Show the name, Hide the name, Put on stage, Take it down, Show it, Add one, Change, Who is this?, Run another session, Back to the schedule.

### Breakout rooms

| Current | File:line | What it does | Verdict | Proposed (icon) |
|---|---|---|---|---|
| Five more minutes (cohort cue) | `signals-lib.js:330` | Adds five minutes to the rooms. Breakouts and the open room say Add 5 minutes. | rename | **Add 5 minutes** (plus) |
| Rehearsal rooms (cue heading), Minutes in the rehearsal rooms, if you want a clock | `signals-lib.js:315,318` | The older rooms cue. "Rehearsal room" is on the lexicon's Not list. | rename | **Breakout rooms**; **Minutes in the rooms, if you want a clock** |
| Send everyone to their rooms (cue) / Launch breakouts (cohort tool) / Send everyone to a room (open) | `signals-lib.js`, `breakouts.js:405`, `open-room.js:1555` | One act, three names. | decide | **Send everyone to their rooms** everywhere (§3) |
| Use the saved links now | `breakouts.js:231` | While Google is making calls, uses the plan's pasted links instead. | keep | |

Kept: In breakouts, Coming back, Call everyone back, Call everyone back now, Everyone comes back at zero, Add 5 minutes, End breakouts, Visit, Go to the room, Done, Message, Send to, Every room, Send the message, Launch the cohort's groups, Same rooms as last time, Practice with pretend learners, End practice, Keep these groups, Keep these rooms as the cohort's groups, Move, Who to move, Which room, Each room's work, Put up the rooms, Back to the rooms, Put up *room*, Next: *room*, Put on stage, Take it down, Their link, Their words, Nothing marked, No one is in a room.

### People, ending, and asks

Kept: Who is here, In the room, Your name, Save, Make leader, Take over as leader, Without the add-on, End the session, Yes, end it and keep the record, Yes, end it and erase everything, Save everyone's answers to my Drive, Open the answers in Drive, Answered, Not yet, Human Shaped open, Not open yet, Leaders, Guests, Not a member, I answered it, Show it to everyone, Not now, Go to the room, Asks you to come, Ready to show, Ready to show their screen, Open the recorder, Take the recording notice down, Tell everyone I am counting my talk, It has stopped counting, Save it for this session, Show the card, Take the card down, Save it for next time, Put them on stage, Clear the stage, Keep it, Remove.

"Asks for a question for everyone" (`addon.js:3156` ASKS, read with "Asks for ") is clumsy but clear. Left as is.

### Learner-only strings that are just as odd (not changed)

- **Mark it to show** (`open-room.js:783`, a room's answer to show at the debrief): reads like a highlighter. Better: *Show this when we're back*.
- **Try it / Trying it** (`addon.js:3386`): puts a classmate's app on your own stage only. Better: *Try it on my stage*.
- **Take it back** is used for three different things: withdrawing a request, withdrawing an offer of work, and taking a model copy back. DESIGN-KIT rule 5 reserves Take back for withdrawing your own answer, so the request case fits and the other two stretch it.

## 2. Behavior bugs

1. **Put the session away** (`open-room.js:540`). Effect, in order: the plan is dropped from memory and storage, and `RUNF` is cleared. Nothing is sent to the room, so the stage, the title (`room.title`), and everyone else's view do not change. The Run of show section, where the button sits at the foot of a long card, disappears. The bar's Next changes from "Next: *part*" to "Start the slides", or to "Write your slides" when the last talk part had no slides. "Running now" goes off every row in Your sessions. And because `RUNF` is empty, the next start of this session keeps no record in its Drive file, while the record of the current run carries on under `rk`. To the leader it looks like nothing happened, apart from the foot of the panel jumping.
   - **"Choose another session" does not fit.** With no plan, `drawNow()` → `hostNow()` draws the session bar, the keep box, and the card for whatever is on the stage. The session chooser opens only when `picking` is true, which only the session bar's button sets.
   - **Proposal: remove it** (`research/sessions-loop/A4-put-away-removal.patch`, which also drops its ICONS key). Switching sessions is already the session bar's button, renamed Run another session in the main patch. Using a tool off-plan never needed the plan dropped: tools work over any part, and Next still follows the plan afterward.
   - **If Ben wants a way to drop the plan,** the honest label is *Stop following the run of show*, asked first in place: "Next will step through slides only, and this session's record will not be kept next time." It should also leave `RUNF` alone.
2. **The stage shows → Someone's work** (`addon.js:1991`). A segment whose press does not select it: it opens another tool, and the selected segment stays where it was. Make it a menu item that opens the tool.
3. **Write your slides as the bar's filled button in a live session** (`room-lib.js:132,135`). Pressing it opens the slide editor mid-call. With a plan in hand and no slides, it should be the disabled "Last part"; with no plan, a disabled state.
4. **Start the session, when the session is running and only the welcome is up** (`addon.js:1671`). The press takes the welcome down. Name it so.
5. **The ‹ button is labeled Previous part but steps back a slide** (`panel-frame.js:102`). Renamed Back in the patch.
6. **Bring everyone back ends the rooms outright** (`open-room.js:645`). It sends the same message as End breakouts, with no call back and no countdown. Renamed End breakouts in the patch, so the label tells the truth. Whether this older path should call people back first, as the breakout record's path does, is a separate question.
7. **Open from my Drive replaces the session in place** (`open-room.js:1418-1440`). It swaps the plan and slides and sends the new title without ending the room or the current run record. The session bar's Run another session ends the room and starts fresh. Two presses that look like the same act do different things (§3).

## 3. Duplicates and inconsistencies

| One act | Names it has now | Proposal |
|---|---|---|
| Switch to another session | Change (Drive bar), Run another session (cohort), Open from my Drive (Slides pane, acts differently), Show my Drive sessions (both) | **Run another session** everywhere (done for the Drive bar). Remove Open from my Drive from the Slides pane, or make it go through `begin()` |
| Launch breakout rooms | Launch breakouts (cohort tool), Send everyone to their rooms (cohort cue), Send everyone to a room (open), Send to breakouts (cohort tile) | **Send everyone to their rooms** for the button, **Breakout rooms** for the tile. Ben to confirm; the lexicon line in DESIGN-KIT changes with it, and four tests assert "Send everyone to a room" |
| End the rooms | End breakouts, Bring everyone back (open, older path) | **End breakouts** (done) |
| More time in the rooms | Add 5 minutes, Five more minutes | **Add 5 minutes** (done) |
| Take something off the stage | Take it down, Take down (tile), Take it off the main stage, Take the welcome off the main stage, Take the rooms off the main stage, Take the board down, Take them down, Take the card down | **Take it down** for rows and tiles (tile done). Named variants only where the row does not already say what. ICONS already gives them all the crossed eye |
| Put something on the stage | Put on stage, Show it, Show, Put it on the stage, Put it on the main stage, Put the … on the main stage | **Put on stage** for a row's item, **Show it** for a person's work (open room's Show done). "Main stage" only where there is also a panel stage |
| Next part | Next part (cohort), Next: *title* (Drive) | **Next: *title*** in both |
| The drawing | Draw together (tool), Board (card heading), Take the board down | **Drawing** in the open room's card, so "board" keeps its lexicon meaning |
| Rooms' heading | Breakouts (cohort tool heading), Breakout rooms (open, Words rule 5), Rehearsal rooms (cue, done) | **Breakout rooms** |
| Ready to show | Work to show (open heading), Waiting to show work / Who is ready to show (cohort), Ready to show (badge) | **Ready to show** as the heading in both |

## 4. The patch

`research/sessions-loop/A4-leader-words.patch` holds only the clear renames. The words and the PanelControls ICONS keys move together, and one test and one ADDON-DESIGN line follow. It changes 8 files, 30 lines in and 28 out:

- `open-room.js`: Change → Run another session; Show → Show it; Bring everyone back → End breakouts; Keep this session's record in the file → … in its Drive file; Its name → The workbook's name; Questions for everyone → Ask for questions.
- `cohort-room.js`: Questions for everyone → Ask for questions.
- `addon.js`: tile offLabel Take down → Take it down (7); Do it → per-kind words from a new `DO_ASK` map, with Do it kept only as the fallback.
- `signals-lib.js`: Rehearsal rooms → Breakout rooms; the minutes label; Five more minutes → Add 5 minutes.
- `panel-frame.js`: Previous part → Back.
- `panel-controls.js` ICONS: dropped Bring everyone back, Five more minutes, and Questions for everyone; added Ask for questions and Set up breakout rooms. Previous part stays because `show-builder.js` uses it.
- `tools/test/panel-controls.test.mjs`: the icon-only example now uses Back.
- `ADDON-DESIGN.md`: the breakout part's End breakouts, and Questions for everyone's button.

`research/sessions-loop/A4-put-away-removal.patch` removes Put the session away and its ICONS key. It is separate because it changes behavior, not words.

**Tests:** both patches were applied in a scratch copy, not this working tree (`rsync` of the repo plus `git init`, with `../UniversalAppTemplate` linked for `curriculum-lib`). `node --test tools/test/*.test.mjs`: before, 1238 pass, 0 fail; with the main patch, 1238 pass, 0 fail; with the removal patch, 1238 pass, 0 fail. This working tree, unpatched, has 1239 pass, 0 fail. Both patches pass `git apply --check` here. The working tree was left unpatched, and `plan.js` and `site.css` were not touched.

Not in the patch, because each needs Ben's choice: the launch-rooms name (four tests assert "Send everyone to a room"), the Send to breakouts tile against the DESIGN-KIT lexicon line, "path" on the stage toggle, Drawing as its own card kind, and Next: *title* in cohort sessions.
