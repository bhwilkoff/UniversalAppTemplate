# D7. The panel's controls: from a wall of text pills to the patterns every app uses

December 4, 2026. Ben, that day: "Why are we using words like 'this part' or adjust in the sidebar? And I still think that we need better design for all of these buttons that are just text with a round circle around them. Why aren't we leveraging icons with short text or other design patterns for interface design that are literally used by every app in existence?" The rules this produced are ADDON-DESIGN.md, "Controls in the panel"; the component is `assets/panel-controls.js`; the check is `tools/test/panel-controls.test.mjs`.

How it was seen: the real `/addon/` page in headless Chrome at 320 and 360 wide, light and dark, with its network swapped for stub data (the panel harness), for the leader's Session, Tools, and People tabs, a question part, a slides part, the breakouts running list, the learner's panel during a question, a learner's room card, and an open room's host. Each render also counted, from the page itself, every visible filled or outlined button with no icon, every icon-only control with no aria-label, and every heading or button reading "This part" or "Adjust".

## What the count found

| View (320 wide, light) | Text-only pills before | After | Headings named for the code, before |
|---|---|---|---|
| Session tab, a question part | 15 | 0 | This part, Adjust |
| Session tab, a slides part | 10 | 0 | This part, Adjust, This part (the stage's segment) |
| Breakouts running list | 15 or more | 0 | This part, Adjust |
| Tools tab | 4 | 0 | STAGE, UNPLANNED, SESSION (tracked capitals) |
| People tab | 4 | 0 |  |
| Learner, during a question | 4 | 0 |  |
| Learner's room card | 8 or more | 0 |  |
| Open room, the leader | (not counted before) | 0 |  |

No icon-only control was missing its words before or after; the ones that existed (Bookmark, ?, the clock's ±30) had been labeled by hand, one at a time, and now get their aria-label and tooltip from the same call that draws them.

## What a leader and a learner do, and what each control said

The verdict column asks whether a newcomer could tell what a control does, and how often it is used, from its look alone. Before, almost every row answered no: the same outlined pill of words served the action a leader presses every minute and the one they press once a session.

### The frame (every leader tab)

| Control | Before | After | Icon | Why |
|---|---|---|---|---|
| Clock nudges | "−30" and "+30" pills in rings | Stepper buttons beside the time, no ring | (the numbers) | A stepper is how every app moves a number; the tooltip and aria-label say "Take 30 seconds off" and "Add 30 seconds" |
| Bookmark this moment | Icon in a ring | Icon alone, Meet's borderless header icon | bookmark-simple | Familiar; the tooltip keeps the longer explanation |
| Show me around | "?" glyph in a ring | Icon alone | question | Familiar help icon, with its words as tooltip and aria-label |
| On the stage: Closed | "Open it" outlined pill | Tonal "Open it" with the stage icon; "Clear" with an eraser | projector-screen, eraser | The one control in the header that changes the room, so it is tinted |
| Session, Tools, People | Text tabs; a thick box around Session after any press | Text tabs; focus ring only from the keyboard, inset | | Meet's own tabs are words |
| Back | Outlined "Back" pill beside Next | Icon alone, 48 pixels, "Previous part" as tooltip and aria-label | caret-left | Every app's back; frees the width for Next's words |
| Next | Filled pill of words | Filled, its words, an arrow after them | arrow-right | The one filled button in the view |

### The Session tab: the part card

| Control or heading | Before | After | Icon |
|---|---|---|---|
| SAY | Tracked capitals | **Speaker notes**, as Google Slides names them | chat-text |
| THIS PART | Tracked capitals, the same on every part | **The part's kind**: Question, Slides, Board, Breakout rooms, Video, Website, Interactive model, Instructions, Timer, Workbook, Writing, Showing work, Break, Propose and vote (On now when a part has none) | question, presentation, palette, users-three, play, globe-simple, cube, megaphone, timer, book-open-text, pencil-simple, app-window, clock, lightbulb |
| Adjust | A blue disclosure link under the actions | **⋮, Change this part**: an icon-only menu at the end of the part's heading | dots-three-vertical |
| Minutes (in Adjust) | A number box and a Save pill | A stepper: −1, the minutes, +1, +5, saved as it changes | |
| Clock (in Adjust) | "Clock" and a Start pill | "Timer" and a tonal Start or Stop | play, stop |
| Stage (in Adjust) | Three pills: This part, Board, Someone's work | A segmented control named "The stage shows": the part's own kind (Question, Slides ...), Board, Someone's work, the current one tinted | the kind's icon, palette, app-window |
| Open on the Plan page | An underlined link | The menu's last item | arrow-up-right |
| Open the question | Outlined pill | Tonal, first | play |
| Reveal answers / Hide answers | Outlined pill | Tonal, first | eye, eye-slash |
| Close | Outlined pill, same weight as Reveal | Outlined, second | x |
| Open it again | Outlined pill | Tonal | arrow-counter-clockwise |
| Back / Forward (slides) | Two outlined pills | Tonal "Previous slide" and "Next slide", side by side, the arrow after Next | caret-left, caret-right |
| Open the board / Take the board down | Outlined pill | Tonal | palette, eye-slash |
| THE ROOM | Tracked capitals; "room" also meant a breakout room | **Everyone** | users |
| "Alan Kay is ready to show [Show it]" | A sentence and a pill | A row: the hand, the name, "Ready to show", tonal Show it at its end | hand-palm, projector-screen |
| "Mae Jemison asks: ... [I answered it] [Show it to everyone] [Not now]" | A sentence and three stacked pills | A row: the name, the question under it, tonal I answered it, text Show it to everyone, and Not now as the row's close icon | chat-centered-text, check, megaphone, x |
| A call for help: [Go to the room] [Done] | Two pills | Tonal Go to the room, text Done | door-open, check |
| Editing slides on your stage [Done] | A filled Done, a second filled button in the view | A row with a tonal Done | pencil-simple, check |
| On the main stage [Take it down] | A pill | A row with a text Take it down | projector-screen, eye-slash |
| RUN OF SHOW | Tracked capitals; a "✓" character for done parts | **Run of show**; a check icon | list-numbers, check |
| Go / Stay (leaving a part with answers coming) | Two pills | Tonal Go, text Stay | arrow-right |
| Before you start: Main stage, Recording | A bordered box each, "Off", a pill | A row each: its icon, its name, On or Off under it, a tonal Open, Start, or Stop at its end | projector-screen, record |

### The breakouts running list (the card's Breakout rooms, and Before you start)

| Control | Before | After | Icon |
|---|---|---|---|
| Each room | Name and lines, a Visit pill underneath | A row: the room's name and what is happening in it, a tonal Visit at its top end (its aria-label names the room) | door-open |
| Move someone | Two selects and a Move pill | The same selects, Move with its icon | arrows-left-right |
| Put in (a room) | Pill | Outlined, with its icon | arrows-left-right |
| Call everyone back | An outlined accent pill (a filled one, toned down on the card) | Tonal | megaphone |
| Add 5 minutes | Pill | A stepper: −1, Time, +1, +5 | |
| Message: Send | Pill | The send icon beside the room picker, "Send the message" | paper-plane-right |
| End breakouts | Pill | Outlined | stop-circle |
| At the debrief: Put up the rooms / Next: Pricing | Two pills | Outlined Put up the rooms, tonal Next: (the next room) | squares-four, arrow-right |
| Each room's work: Put on stage, Take it down | Underlined words in a cramped three-column line | A row: the room, what it marked under it, the action at its end | projector-screen, eye-slash |
| Launch breakouts (setup) | Filled | Filled, the view's one | users-three |
| Same rooms as last time, the cohort's groups, Practice | Pills | Outlined with icons | arrow-counter-clockwise, users-three, users |

### The Tools tab

| Control | Before | After | Icon |
|---|---|---|---|
| STAGE, UNPLANNED, SESSION | Tracked capitals; "Unplanned" names the plan, not anything a leader does | Stage, **Any time**, Session, in sentence case with a rule between | |
| Each tool | A two-column grid of identical cards (DESIGN-KIT.md lists "rows of identical icon cards" under what it never uses) | A list like Meet's own Activities panel: the tool's icon, its name, and its state at its end | the tool's own icons, unchanged |
| A running tool's Close it | An outlined pill inside the card | Text "× Close it" at the row's end | x |
| All tools (inside a tool) | Outlined pill | The back arrow, "All tools" as tooltip, beside the tool's name | arrow-left |
| Open the main stage / Close the main stage / Open everyone's panel | Pills | Tonal Open, outlined Close (its second press turns red, "Close it for everyone"), outlined Open everyone's panel | projector-screen, x, sidebar-simple |
| Put the welcome on the main stage | Small pill | Outlined small | projector-screen, eye-slash |
| Share my screen on the stage | Pill | Outlined | screencast |
| Ask everyone (Ask a question) | Pill | Tonal | paper-plane-right |
| Ask it again, Show everyone the results, Close it | Pills | Outlined with icons | arrow-counter-clockwise, chart-bar, x |
| Pick, Put on stage, Show the name, Hide the name | Underlined words | Text with icons | push-pin, projector-screen, eye, eye-slash |
| Show in order, Previous answer, Next answer | Pills | Outlined with icons | list-numbers, caret-left, caret-right |
| Bring up (the next person) | Filled | Filled, with its icon | user-focus |
| Open it (a person's work) | Pill | Outlined, opens a new tab | arrow-up-right |
| Show, the minutes presets, −30 sec, +30 sec, Stop the clock | Pills | Outlined with icons | projector-screen, timer, minus, plus, stop |
| Play, Pause, Back 10 s, Put the video up | Pills | With icons (Play and Pause filled in their own view) | play, pause, clock-counter-clockwise |

### The People tab

| Control | Before | After |
|---|---|---|
| Each person | A name and a status chip | A face of initials, the name, the status chip (statuses stay chips; they are not buttons) |
| Give it (recognition) | Filled pill | Filled, with its icon (seal-check) |

### The learner's panel

| Control | Before | After | Icon |
|---|---|---|---|
| Header | Bookmark and "?" in rings | Icons alone, as for a leader | bookmark-simple, question |
| Send my answer / Change my answer | Outlined pill | Outlined, with its icon | paper-plane-right, pencil-simple |
| Ask your leader: Send | A pill beside the box | The send icon at the box's end, "Send to your leader" | paper-plane-right |
| Take it back (an ask, or a place in line) | Pill | Text | arrow-counter-clockwise |
| Show my app to everyone / Show a website | Filled on its part, outlined otherwise | The same weights, with the globe | globe-simple |
| Share my screen | Pill | Same weight rule, with its icon | screencast |
| Change it, Add your name | Underlined words | Text with the pencil | pencil-simple |
| Try it, Open in a new tab | Underlined words | Text with icons | app-window, arrow-up-right |
| Back to the class | Filled small | Filled small, with its icon | arrow-u-up-left |
| The session's page, Sign out | Two pills in the footer | Two quiet text controls | arrow-up-right, sign-out |

### The room card (a learner in a breakout room's call)

| Control | Before | After | Icon |
|---|---|---|---|
| Put our board on the stage | Filled | Filled, the card's one | projector-screen |
| Ask your leader to come | Outlined pill, touching the filled one | Tonal, with room between | hand-waving |
| Take it back | Pill | Text | arrow-counter-clockwise |
| What your room shows when everyone is back | Five full-width outlined pills | A list to choose one from: each choice's icon and words, the chosen one tinted with an accent edge | chat-centered-text, book-open-text, palette, app-window |
| Back to the main room | Outlined pill | Outlined, with its icon | arrow-u-up-left |
| Record this room, Not this time | Pills | Outlined with its icon; text | record, x |
| A group's turns: Start the first turn, Next step, I am here | Pills | Outlined with icons | play, arrow-right, check |

### The open room's panel (the same card and frame)

Everything above that the open room shares (the frame, the part card, the breakouts list, the room card, the help rows) changed with it, because both panels draw them with the same code. Its own: Start a session (filled, play), Change (text, pencil) on the session line, All tools (the back arrow), Call everyone back (tonal), Add 5 minutes (outlined, plus; the open room's worker adds exactly five, so it stays one button rather than a stepper until the worker learns other amounts), End the session (outlined, stop-circle) and its confirmation (Yes, end it and erase everything, trash). Its guest keeps Offer it and Change it (filled or outlined by the same rule, with icons), and the open room's words: Show a website, never an app.

## What did not change

The words. Every label above is the panel-words table's or the part's own, with three exceptions named in ADDON-DESIGN.md because they named the code rather than the room: Say is Speaker notes, This part is the part's kind, and Adjust is Change this part; Unplanned is Any time and The room is Everyone. Show a website stays the learner's stage action in an open room (Ben, December 4, 2026), and no app word entered an open room (`tools/test/panel-words.test.mjs` passes).

## Left for a real call

The renders are headless. In Meet the panel is about 320 to 360 wide beside Meet's own Material controls, and the menu, the tonal tint, and the Tools list need to be seen there, in Safari too, before this is called done.

## After the first real call (December 4, 2026)

A real Meet call that afternoon (`~/.humanshaped/realcall-2026-12-04-controls/`, 35 screenshots, dark theme) found what the headless renders could not: the controls still competed, and the panel moved under the pointer. The rules are ADDON-DESIGN.md, Controls in the panel, rules 12 to 21; the checks are `tools/test/one-primary.test.mjs` (the panel's own drawing code, run in a small DOM, in each moment the call went through) and `tools/test/panel-controls.test.mjs`.

### Why four buttons looked filled

In Meet's dark theme the filled button is Meet's light blue (#a8c7fa, dark words) and the tonal one was Meet's own dark blue (#004a77, light words). The dark blue reads as the stronger fill, so a view with one filled button (Next) looked as though Clear, Play, Visit, and Call everyone back were all filled, and the real filled Launch breakouts looked like the tonal one. Tonal is now a tint of the accent over the panel in both themes (#343b47 in dark, #d3e3fd in light, as before), and the counts below are of the filled buttons a person sees.

| View (320 wide, dark) | Filled before | After |
|---|---|---|
| Session tab, a question asked | Next (and Clear, Play, Visit, Call everyone back drawn as strong fills) | Next |
| Session tab, the ⋮ menu open | Next, and the menu's Timer Stop as a strong fill | Next; Stop is outlined |
| Tools, Breakouts | Launch breakouts and Next | Launch breakouts; Next yields, drawn tonal |
| People | Give it (inside a closed fold, counted by Chrome) and Next | Next; Give it is filled once Recognize someone is open |
| A learner, a question | none, even with an answer typed | Send my answer, once there is an answer to send |
| A learner, the rooms open | Join your room (read as tonal) | Join your room, where to be outranks the rest |
| The room card | Put our board on the stage (read as tonal) beside a stronger-looking Ask your leader to come | Put our board on the stage; Ask your leader to come is a tint |

### Which button is filled, per view

| View | The one filled button | Rank |
|---|---|---|
| Leader, Session tab | the bar's Next (Next part, Open the main stage, Start the session) | 0 |
| Leader, a rooms part before launch, or Tools with a tool open | that tool's action: Launch breakouts, Ask everyone, Bring up, Give it, Put the board on the main stage | 1 |
| Learner, the rooms open or called back | Join your room, Back to the main room, Back to the class | 3 |
| Learner, a question open | Send my answer or Change my answer, once there is one to send | 2 |
| Learner, Show your work on its part | Show my app to everyone (or Share my screen when the site refuses framing) | 1 |
| A room's own call | Put our board on the stage | 1 |

The header's Clear is a text button in every view. `PanelControls.settle` keeps the highest rank in view filled and draws any other as tonal (class `ctl-yield`), watching the panel for what comes into view.

### Nothing moves under the pointer

| Found in the call | Now |
|---|---|
| Clear appearing or leaving moved the tabs 20 to 46 pixels | The stage line is 36 pixels tall either way, Clear's room kept unseen; a leader's line of chips keeps 22 pixels when empty; the clock is 38 pixels with or without its nudges. Measured in the renders: the tabs sit at the same height in every state (146 pixels at 320 wide) |
| After Call everyone back now, Play landed under the pointer | The breakouts actions sit under the heading, above the rooms; coming back, where Call everyone back was is "2 still in a room", with End breakouts at the row's other end; the video's controls are folded into one row while the rooms run and through the call back |
| "Back in the main room: …" pushed End breakouts down | The rooms come after the actions, so a room's lines grow below them |
| A double press turned into a different action | A control drawn after a press ignores a click within 0.7 seconds of that press (`PanelControls.SETTLE_MS`) |

### The old ▸ disclosures, case by case

| Was | Now | Why that pattern |
|---|---|---|
| ▸ Change the question | A row: pencil icon, Change the question, chevron | It opens a form in place, which a menu cannot hold |
| ▸ Read the answers | A row: speech icon, Read the answers, the count under it, chevron | Many answers to read in place; the count says whether it is worth opening |
| ▸ Each room's work | Near the rooms: a section heading with the rooms icon. Folded otherwise: a row with the same icon and a chevron | When it matters it is a section, not a fold; when it does not, it stays out of the way |
| ▸ Who is here (People) | The People tab's heading: the people icon and the count | It is the tab's whole subject, so folding it hid the tab |
| ▸ Recognize someone | A row: seal icon, Recognize someone, chevron | A form, opened rarely |
| ▸ Show your work (learner) | A row: app icon, Show your work, what they would show under it, chevron | Folded unless it is the part's or they open it, as before |

### Smaller

- Ask where people stand is a thumbs-up and Who is ready to show a raised hand; no two tools share an icon (checked).
- A call guest is a row like a member: initials, the name, Guest (or "Is Ada Lovelace") under it, and Who is this? as a trailing icon menu of the cohort's members, with Not a member once tied.
- The menu's The stage shows always has one choice selected; the part's own question or video counts as the part.
- What your room shows when everyone is back is radio rows, the chosen one checked.
- The header's stage words are short ("The question", "A card", "A video"); the full words are the tooltip, and nothing is cut with an ellipsis.
- The rooms' stepper shows the time left ("7:34 left") between minus and plus icons with their minutes; the header's clock shows the rooms' time while they run, and a part over its time counts up in red (+4:06).
- The room-open notice on learners' stages now clears on every call back: the clock running out sends no together signal, so the stage message asks `BreakoutsLib.roomsOpen` (the rooms' clock still running), not whether a rooms signal exists.
