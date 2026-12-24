# The Human Shaped design kit

Binding, like PAGES.md. PAGES.md says which page holds what; this file says
what every page is built from and how it speaks. Before adding a sentence,
a page, or a control, find the part below that does the job. If none fits,
add the part here first, with its research, then build it in `assets/ui.js`.

Ben, October 21, 2026: "You are still building a site that is explaining
everything as text rather than actually building a sustainable platform
that has design elements and a common language that can continue to be
built upon," and "I want this to be fully research based, just as
everything else we do (in the cohorts) needs to be."

**Research:** research/notes/design-kit-research.md (GOV.UK Design
System, GitHub Primer, Shopify Polaris, Material 3, Apple HIG, Nielsen
Norman Group, WCAG 2.2, the ARIA practices guide, and how Slack, Drive,
GitHub, Canvas, and Discourse show who can see something), with the audit
of every surface in research/notes/audit-2026-10-21/ and the navigation
research in research/notes/navigation-and-wayfinding-notes.md. Each rule
below names the section of the research note it comes from (R§).

**Code:** every part is built by `assets/ui.js` (`UI.status`,
`UI.visibility`, `UI.confirm`, …) and styled in `assets/site.css` under
"The hub's shared pieces". No page draws a part by hand.
**Check:** `tools/test/design-kit.test.mjs` fails on the rules a test can
check (R§7). The rest are part of every page review, at 375 and 1280 px,
light and dark.

## How the interface speaks (R§5)

1. **A sentence only for a refusal, a warning, or a fact you cannot see by
   looking**, and then one short sentence. A sentence that explains a
   control, restates what happened, says who can see something, or names
   where an action lives is a missing part.
2. **Sentence case** everywhere; no colon after a label.
3. **Short**: a field label three words at most; a tab or row-of-links
   item one or two words; a status one or two; a result three.
4. **Buttons are verbs naming the thing** ("Make a poll", "Delete this
   draft"); the noun drops when the page is about that thing; Save,
   Cancel, Continue, and Close stand alone.
5. **One verb per kind of action**: **Remove** takes something out and it
   can come back; **Delete** ends it for good (red, confirmed); **Hide**
   and **Show** change who sees it; **Leave** ends your own place in
   something; **Take back** withdraws your own answer. The result reuses
   the verb ("Removed").
6. **One name per thing** (the lexicon below).
7. **Status words are adjectives or past forms**, never verbs.
8. **Errors say what is wrong in the field's own terms**: "Enter a title",
   "Title must be 120 characters or fewer". Never "please", "sorry",
   "oops", "invalid", "something went wrong", or the database's words.
9. **Never** "easy", "quick", "just", "click here", exclamation marks,
   ampersands, or emoji in interface text.
10. **Times on the reader's clock, written out** ("Tue Feb 2, 6:00 PM
    your time"), never an ISO date or 24-hour time.

### The lexicon (one name per thing)

| Say | Not |
|---|---|
| Add GitHub (linking GitHub to the account a person is in; shown once, in Linked accounts) | Sign in with GitHub, Connect GitHub, Use GitHub |
| group | trio, room, rehearsal room (a group's Meet link is its room) |
| the apps page | humanshaped.org/apps/, the app directory |
| live session | main session, main room, session page |
| Live presentation (the plan page's audience button; Live where space is tight) | Run in the room, in-room mode |
| the main call (where everyone is when no one is in a room) | the main room (room calls are separate Meet calls; December 9, 2026) |
| survey (a cohort's end-of-cohort survey; DECISIONS.md, December 9, 2026) | evaluation, feedback form, poll, questionnaire |
| Open (a cohort, a poll, an exchange taking part) | Open for joining, Open for people to join, Taking answers |
| exchange | thread, video thread |
| (no stage on any cohort surface until they are revised; Ben, November 6, 2026) | stage, path, Stage 04 |
| build (what a person shows the cohort that week) | bring-back, submission, demo |
| feedback (from anyone, shown with who gave it) | notes, critique, peer review |
| ask (a card on a cohort's Asks board) | request, ticket, task, card |
| board (only something people post to and move things around on: a cohort's board, the Asks board) | anything where nothing is placed or moved |
| Propose and vote (an open room's tool: the host asks for ideas, everyone proposes them and votes; each one is an idea) | ideas board, board, poll (a poll is a cohort's weekly-time poll), suggestion box |
| Show a website (an open room's tool; a website is any site shown on the main stage) | page, Page tool, embed |
| Ask where people stand (the leader's tool for stances: Agree, Not sure, Disagree) | poll, vote, reactions |
| A leader's tools say what they do to the room: Send to breakouts, Put up instructions, Put up the board, Start a timer, Feature someone, Record the session, Read the answers | Breakouts, A card for everyone, A clock, Who is presenting, Recording, Questions (as tile names) |
| Send to breakouts, Send to <room name>, Send with the rooms (a question, board, workbook, slide, website, or interactive model sent into breakout rooms; ADDON-DESIGN.md, Sending content into the rooms) | share to rooms, push, broadcast, share a link |
| Who came (Meet's own record of who joined a call Human Shaped made, and when; a run's fold in Past runs) | attendance, roll call, participation |
| Your call (a Drive session's call from its calendar event), This call (that call, when the panel is open in it) | meeting, event link, your meeting |
| Files (the cohort's shared files, in its repository) | resources page, library, uploads |
| leader (anyone who leads a cohort), learner (anyone in one, including someone returning) | teacher, co-teacher, student, mentor, instructor, facilitator (Ben, October 22, 2026: "the people inside of the system are either Learners or Leaders") |
| Leading (the area), Leader's guide | Teaching, the teaching page, the teaching guide |
| Human Shaped, humanshaped.org | the hub (a metaphor, not a label; Ben, October 22, 2026) |
| Admin, Roles | Running the hub |
| A cohort session's parts, named as Build a session names them (SESSION-DESIGN.md, Every kind of part): Slides, Question, Propose and vote, Draw together, Website, Interactive model, Instructions, Timer, Workbook, Video, In groups, and the cohort's Showing work, Writing, and Break | Talk, On the board, scene (to a leader), card, clock, model |
| A session's parts (PLAN-DESIGN.md, December 2, 2026): Slides, Question, Propose and vote, Draw together, Website, Interactive model, Instructions, Timer, Workbook; the list of them is the run of show | card (now Instructions), clock (now Timer), model (now Interactive model), scene (in the editor), Put it away |
| Show your work, Show a website, Ask for work (an open room's showing; ADDON-DESIGN.md, Words for the session in the call) | Show my app, Your app, Try my app (app words are a weekly cohort's only) |
| Show my work, and its three routes: On everyone’s stage, Everyone opens it in their own tab, Share my screen (ADDON-DESIGN.md, Showing a learner's app) | Show my app to everyone, Ask to show my work, embed, iframe, share a link |
| leader (whoever runs an open room's session) | host |
| One choice, Several choices (ways to answer, on the Plan page and in the panel) | Choose one, Choose any, Any choices, Sentences |
| In the panel's Session tab: the part's kind as its heading (Question, Slides, Board), Speaker notes, Everyone, Change this part (the heading's menu); Tools' groups Stage, Any time, Session (ADDON-DESIGN.md, Controls in the panel) | This part, Adjust, Say, The room, Unplanned |
| Overview (an area's first page) | desk, dashboard (the site's metaphors are teaching and performance: run of show, scenes, main stage, rehearsal, the showing; Ben, October 21, 2026) |

## The parts

### Tokens
Every value a page's look depends on is a token in `:root` of
`assets/site.css`, so a new rule is consistent by default. A rule that needs
a value no token has adds the token here and in `:root` first; a value kept
for one part's own geometry (a phone screenshot's corner, a 2px bar) says so
in a comment. Ben, December 8, 2026: "We need to ensure all of the design
patterns are both consistent and yield the best user experience."

- **Type**: `--text-xs` 12.8px, `--text-sm` 14px, `--text-md` 15.2px (meta
  lines, rows, small print), `--text-base` 17px (reading, buttons), `--text-lg`
  19.2px, `--text-xl` 21.6px, `--text-2xl` 24.8px; headlines that grow with
  the window: `--text-heading` (h2), `--text-band` (a band's headline),
  `--text-title` (every page's h1). Sizes on the main stage follow the stage
  (`vmin`, `cqi`), not these.
- **Weight**: `--weight-display` 680 (headings, numbers said large, the
  wordmark), `--weight-strong` 600 (labels, anything bold, the current item in
  a row of links), `--weight-body` 400 (reading, and the other items in a row
  of links). No other weight, outside Meet.
- **Space**: steps of 4px, with a half step between the small ones:
  `--space-0-5` 2px, `--space-1` 4px, `--space-1-5` 6px, `--space-2` 8px,
  `--space-2-5` 10px, `--space-3` 12px, `--space-4` 16px, `--space-4-5` 20px,
  `--space-5` 24px, `--space-6` 32px, `--space-6-5` 40px, `--space-7` 48px,
  `--space-8` 64px. A gap that grows with the window is a `clamp()` of plain
  lengths.
- **Corners**: `--radius-sm` 6px (a tag), `--radius-md` 10px (a control, a
  field, a small box), `--radius-lg` 14px (a card; `--radius` is the same, and
  the Meet panel sets its own), `--panel-radius` 28px (an inset panel).
  Round things (avatars, round buttons) are round.
- **Shadows**: `--shadow-control` (a choice pressed in), `--shadow-menu` (a
  menu or popover over the page), `--shadow-stage` (anything over the main
  stage or a video), `--shadow-picture` (a screenshot lifted off the page).
  A ring that marks focus or a selection is a border, not a shadow.
- **Color**: the theme colors (`--paper`, `--surface`, `--card`, `--ink`,
  `--muted`, `--rule`, `--edge`, `--accent`, `--danger`, the band's four) and
  the fixed ones that stay the same in both themes, for things drawn on their
  own ground: `--forest`, `--thistle`, `--white`, `--black`, `--night`,
  `--night-ink`, `--night-muted`, `--paper-muted`, `--paper-rule`, `--note`,
  `--agree`, `--mint`, `--sun`, `--warning`. One red: `--danger`. A tint is a
  `color-mix()` of a token. Printed sheets keep their paper colors.
- **Breakpoints**: 40rem, 48rem, 56rem, and 64rem, each a `min-width`, or a
  `max-width` one hundredth below (39.99rem). The site's menu keeps a row of
  its own below 64rem and joins the wordmark's row from 64rem.

The Meet panel and the parts drawn in Meet (the open room, the slide studio,
the guide over Meet) wear Meet's own type, weights, and shapes
(ADDON-DESIGN.md); the Meet panel also keeps Meet's colors. *Check:
`tools/test/design-kit.test.mjs` refuses a raw color, a fourth weight, or
another breakpoint.*

### Page header (R§6.1)
Crumbs → `h1` naming the thing (its real name, never a slogan, and no
full stop: "Teaching", not "Run a cohort.") → one line with its status and
visibility → facts → actions → the area row or cohort bar. No intro
paragraph on a hub page (a page that has sign-in states). The document
title is most specific first. Ben, October 21, 2026, of the old /teach/
intro: "It still reads to me as overly explainatory and unpolished."

### Paragraph length
On a hub page no paragraph runs past 20 words, and no sentence a script
builds runs past 22, outside a notice or a closed disclosure. Steps in
someone else's app (Meet, a phone's recorder), a session plan's own words,
and queries are content, marked `kit: content` on their line.

### Facts — `UI.facts([[name, value], …])` (R§6.1, R§2.3)
The few facts a person checks most about one thing, as a `<dl>`. Names one
or two words; values short. An empty fact is left out. Never a sentence or
an "A · B · C" string.

### Status label — `UI.status(thing, state)` (R§6.4)
A thing's state as an icon and a word, inline, with no box, fill, or pill.
The word always carries the meaning. Five tones:

| Tone | Icon | Means |
|---|---|---|
| done | check-circle | finished, nothing left to do |
| active | circle (filled, thistle) | open, running, live now |
| waiting | circle-dashed | not started, or waiting on someone |
| off | minus-circle | draft, closed, hidden, not possible yet |
| problem | warning-circle | something is wrong and needs fixing |

The registry is the only source of status words (`UI.STATUS` in ui.js
mirrors it; a test checks they match):

- cohort: Draft (off), Open (active), Running (active), Finished (done)
- session: Planned (waiting), Ready (active), Live now (active), Finished (done), On your own (active)
- poll: Open (active), Closed (off), Answered (done)
- date: Not decided yet (waiting), Poll open (waiting)
- survey: Draft (off), Open (active), Closed (off), Answered (done)
- request to teach: Waiting (waiting), Approved (done), Declined (off)
- credential: Not earned yet (off), Waiting to be signed (waiting), Signed (done), Revoked (problem)
- app: Submitted (done), Not submitted (waiting), Hidden (off)
- invitation: Not joined (off), Invited (waiting), Joined (done), Failed (problem)
- exchange: Open (active), Closed (off)
- task: Done (done), To do (waiting), Optional (waiting), Cannot start yet (off)
- watch: Watching (active)
- connection: Live (active), Checking (waiting), Offline (problem)
- key: Ready (done), Not chosen (waiting)
- work: Ready (done), Not yet (waiting), Confirmed (done)
- showing: Open to guests (active)
- right: Held (done), Not held (off)
- action: Saving (waiting), Signing (waiting), Failed (problem)
- feedback: Draft (waiting), Shared (done), In their repository (done)
- announcement: Scheduled (waiting), Posting (waiting), Posted (done), Not posted (problem)
- file: Saving (waiting), Saved to Drive (done), Not saved (problem)
- learner panel: Session (active), Tools (active), In a room (active), Not open (off)
- learner shows: Asking to show (waiting), On the stage (active), In their own tab (active), Their screen (active)

### Visibility marker — `UI.visibility(audience)` (R§6.5, R§2.15)
Who can see this, as an icon and fixed words, narrow to wide. Each word is
defined once, in a popover on the marker. The narrowest audience that
works is the default and is always shown. Widening to a link or everyone
is a confirm step. When a thing and its file differ, show both, each
labeled ("Exchange" Your cohort, "Video file" Anyone with the link).

| Audience | Words | Icon |
|---|---|---|
| device | On this device | device-mobile |
| me | Only you | lock-simple |
| teachers | You and your leaders | user |
| staff | Only leaders | user |
| unnamed | Leaders, without your name | user |
| approvers | You and approvers | user |
| them | Them and leaders | user |
| cohort | Your cohort | users |
| editors | Only editors | lock-simple |
| members | Human Shaped members | users-three |
| link | Anyone with the link | link |
| public | Everyone | globe-simple |

A public place is a fact, not an audience ("On GitHub").
`editors` is a session file's notes (PLAN-DESIGN.md): the people the file is shared with to edit.

### Count — `UI.count(n, noun)` (R§6.6)
How many things wait, always beside its noun, never zero (absent instead),
never a score, streak, or comparison. No pill.

### Rows — `UI.rows()`, `UI.row({…})` (R§6.7)
One thing per row: its title (the row's only link to its page) → a meta
line of short facts → status and visibility → at most two secondary
actions, danger last. No filled buttons in rows.

### Edit rows — `UI.editRows(mount, { fields, rows, add, most })`

A list a leader types, one row per thing: a cohort's outcomes, a
session's readings. Each row has its fields, Move up, and Remove; one
add button sits below. `.get()` returns the rows, each keeping keys it
has no field for (an id), so an edit never drops what it cannot show.

### Empty state — `UI.empty(text, action)` (R§6.8)
One line of at most eight words saying what is absent ("No polls yet"),
and at most one action, a verb naming the thing ("Make a poll"). Never
while loading, never for errors.

### Checklist (R§6.9)
Setup tasks in any order, each a short imperative naming the thing, with
the task registry's status; a count above ("2 of 5 done"); gone when all
are done. Never for learning progress.

### Field, hint, error (R§6.10)
Label three words at most; "(optional)" written in the label; a hint only
when most people need it, one short sentence, no link; who will see the
answer is a visibility marker beside the label. Errors as in the writing
rules, under the field (`UI.fieldError`, which marks it, scrolls to it, and
focuses it); three or more get a summary at the top. A failure from the
database or the network is said with `UI.problem`, never `error.message`. Save is
never disabled. Toggles save at once; text, checkboxes, and selects save
with a button; never both in one form.

### Disclosure — `UI.disclosure(summary, content)` (R§6.11)
Native `<details>`, closed by default, for detail only some people need.
The summary names what is inside ("Set up Meet by hand"), never "More" or
"Learn more". Two levels deep at most.

### Toolbar — `.ui-toolbar` (R§6.12)
The actions on the page's thing, in one row: one filled button first (the
next step for the thing's state), up to three secondary, danger last; more
go in "More actions". No border or fill around it.

### Confirm — `UI.confirm({title, body, action})` (R§6.13)
A native `<dialog>` before something hard to undo: deleting, removing a
person, leaving, revoking, widening who can see something, giving or
taking admin. Title a question naming the thing ("Delete this poll?");
one sentence of consequence; Cancel, then the action repeating the verb
("Delete poll"), focus starting on Cancel, Esc cancels. Never for what can
be undone; never `window.confirm`, "Click again", or an arming button.

### Inline status — `UI.say(element, text, tone)` (R§6.14)
What just happened, beside the control that did it, in three words at
most ("Saved", "Link copied", "Not saved: <reason>"), in a `role="status"`
element present from the start, kept until the next action. No toasts. A
button's label never flips to carry a result.

### Notice — `.ui-notice` (R§6.15)
The home of the sentences the writing rules allow, one per page: a
warning (icon, bold first line) or a refusal (lock icon). A tinted inset
panel with no stripe: the icon (`UI.icon('warning-circle')` or
`'lock-simple'`) first, then the words, the first line in `<strong>`.
`.notice` is the older name for the same part and draws the same. Live-session
signals are the one exception to one per page.

### Page gate — `UI.gate(kind)` (R§6.15)
The whole page closed or empty, one fixed line and one action each:
- signed out: "Sign in to open this" + Sign in, which comes back to the same page (no provider is named: Google or GitHub is enough)
- not a member: "Only people in this cohort can open this" + Go to your home
- not a leader: "Only leaders can open this" + Ask to lead
- not an admin: "Only admins can open this" + Go to your home
- missing: "Nothing is at this address" + Go to your home
- error: "This could not load" + Try again, the error in "Error details"

### Tabs — `UI.tabs(...)` (R§6.16, R§6.2)
Sections of one thing as a row of links, each with its own address
(`?t=`), the current one marked by weight and an underline; switching does
not reload, and the address always changes, so a section can be shared.
Items that do not fit fold into "More". Never stacked under another row.

### Panel controls — `PanelControls` (ADDON-DESIGN.md, Controls in the panel)
Every control in a panel in Meet, made in `assets/panel-controls.js` and nowhere else: `PanelControls.b(words, weight, onPress)` for a button, `.link` for a link that acts like one, `.submit` for a form's button, `.menu` for a ⋮ menu of rarer actions, `.row` for a list row (a leading icon, a title with a line under it, actions at its end), `.segmented` for modes, and `.stepper` for time (minus one, plus one, plus five). The weight is one of six: primary (filled, one per view), tonal, outline, text, icon, and danger. A button's words choose its icon from one table (`PanelControls.ICONS`), so a verb looks the same in every card, and an icon alone always carries its words as a tooltip and an aria-label. Outside Meet the same controls keep the site's button shapes and gain only their icons. Never a hand-made `btn-` class in a panel's code. *Check: `tools/test/panel-controls.test.mjs`.*

### The attendee screen shows only the current moment
The in-person audience page (`/room/?<code>&in=room`, marked `body.in-room` by
`room-page.js`; Ben, December 12, 2026: "There is no reason to add additional
things that are outside of the presentation you are attending right now"; and
"I don't mind having the human shaped branding at the top") shows one thing at
a time, full screen: the wait (joined, the leader has not opened the room), a
question or activity, Look up, the neighbor clock, a table group's mark and
notes, a workbook, Draw together with its canvas, the end. The only things
that stay: a slim, small Human Shaped mark at the top (the logo, not a link),
and a quiet Reconnecting word only while the room cannot be reached. Never on
this page: a title bar, tabs, See the stage here, Larger stage, a name form on
the live screen, a way to start a session or open Drive, a link away from the
presentation, or the words "in the call". The name is one skippable first
moment (one field, Continue, Skip), never shown again, kept for the leader
alone. **Amended December 13, 2026:** when, and only when, the leader turns
Nicknames on (off by default, per presentation), a phone that has not chosen
one gets a second skippable first moment, "What should we show for you?", one
field with Continue, Skip, and Pick one for me, asked once and never again
(a nickname the leader hides asks once more). *Reason:* Ben asked for a way for
people to "compete" in a quiz (December 12), a nickname is the only way to do
that without showing a real name, and it is still the person's choice and still
one moment, never a persistent field. It is never drawn while Nicknames is off,
and a nickname reaches the room only on a board the leader turns on.
*Check:* `tools/test/in-room-nicknames.test.mjs` (no moment and no stored
nickname while off; the moment, once, with Skip) and the first-moment test in
`in-person-moment.test.mjs`. Reactions and Agree / Not sure / Disagree appear only when the leader
turns them on (both off in person by default, `reactions` and `stances`,
host-only) and then as one control, React, never two stacked rows. Your page
from today appears only in the end moment. Draw together is its own moment:
the stage fills the screen when the leader starts it, never a corner button.
Meet and Zoom keep their frame. *Check:* `tools/test/in-person-moment.test.mjs`
runs the real panel as an attendee in the waiting, name, running, question,
reactions, Draw, and end states and fails on a persistent header, a name field
outside the first moment, the reaction rows while off, Your page before the
end, a start or Drive control, or "in the call"; it has a negative control, and
checks that every added rule is scoped to `.in-room` and that the Meet and Zoom
frame, pages, and add-on script are untouched.

### The leader's first run and the end of a Live presentation
Binding on the leader's controls and the projector in a room in person (`room.inperson`; Meet and Zoom rooms never draw any of it). Before the room's first moment the top of the Session tab is a row of live states, each an icon, a short name, and a done or not-yet mark: Projector, Phones with a count, Screen awake (the Wake Lock), and Pair a phone as an optional button. It never disables anything and is gone once the leader moves to the first moment. End Live presentation is host-only, armed by one press (it turns red and reads End now, or End and erase while photos or workbook answers are unsaved) and ended by a second; it disarms by itself after six seconds, and there is no dialog. The end shows each phone the brand, "The session has ended.", and Your page from today, nothing else; the projector the brand and the title; the leader a Recap of counts (phones, table notes, photos, ideas, answers per choice and per round, net lean and top emoji per moment) with a download that holds no name. Pulse, photos, boards, and answers leave the room's memory, and the codes go. *Check:* `tools/test/in-room-leader-first-run.test.mjs`, `in-room-end-and-return.test.mjs`, `in-room-your-page.test.mjs`.

**The leader's controls in a Live presentation** (`research/inroom/LEADER-DESIGN.md`, December 13, 2026; Ben: "I have no idea what is going on here on the leader controls. We have got to do a design pass and fix this so that the leader has a clear path through the content and the ability to work through the session easily."). Binding in a room in person and its host only; a Meet or Zoom panel draws exactly what it drew before.
- **L1. The path is the session's parts, with a first step and a last step.** The header's second line always says which: "24 parts · Not started", "Part 7 of 24 · Question", "After part 24 of 24".
- **L2. One filled button, in the bar, and it is the next thing to do**, in its exact words (Start, Next, Close the question, Lock answers, Show the answer, Wrap up, End Live presentation) with a second line that says what it leads to or the count that tells the leader whether to press it now ("Slides: Plain slides", "12 of 18 answered"). No other filled button on the Session tab. In a Live presentation only, the bar's part action takes this second line; Meet and Zoom keep ADDON-DESIGN rule 5 as written.
- **L3. The Now card says what the projector and the phones show**, as two labeled facts, and the answer count as a meter when there is one.
- **L4. Start in Tools, run in Session.** Turn to your neighbor, table groups, photo to the board, reactions, Agree and Disagree, the trace, nicknames, the nickname board, How sure?, and scoring by table are started from Tools. While one runs it is a running row in the Now card with its state and its one stop action, and nowhere else on Session.
- **L5. Ten things at most** above the run of show on the Session tab, and at most three actions in the Now card (one tonal, two outline). Rare actions go under "More for this part", a closed disclosure.
- **L6. Every field has a visible label above it**, units in the label, numbers with a stepper. A placeholder is an example, never the name.
- **L7. Touch first on the leader's own phone.** Every control at least 48 CSS px tall, 8 px apart, fields at 16 px text, no hover-only state.
- **L8. Show the code is one press away**, at the end of the header's second line on every tab and step. Pressed, the projector lays the four-character code (two pairs) and the QR large over whatever is up, and the button reads Hide the code. Phones never change. Next, Back, or picking another part puts the code away. The welcome screen shows it without a press. It is the projector's P6 below.
- Wrap up is the last step of the controls only: the bar reads End Live presentation, and a second press ends it for everyone. *Check:* `tools/test/in-room-leader-design.test.mjs`, `touch-targets.test.mjs`.

### Touch and any screen (the audience's own device)
Binding on the in-person audience page (`.in-room`; Meet's and Zoom's panels
keep their sizes). The audit is `research/inroom/TOUCH-DESIGN.md`; the measuring
script, `research/inroom/touch-measure.js`, stays as the second look on a device.
- **T1. A tap target is at least 44 CSS px, and 48 for a control used during the
  session.** Every button, chip, summary, and field. Inline links in a sentence are
  exempt. *Check:* `tools/test/touch-targets.test.mjs` reads the real `.in-room`
  rules and fails on a control under 44 (48 tall for session controls); negative
  control: a 36 px button.
- **T2. Targets are at least 8 px apart.** Rows of small things get bigger or fold
  into one control. *Check:* the same test, on `gap`.
- **T3. A field's text is at least 16 px, on every device**, so iOS does not zoom
  the page. Never `maximum-scale` or `user-scalable=no`. *Check:* the same test.
- **T4. No control lives in a corner.** The stage is never a corner button here;
  Draw together is a moment (the rule above). *Check:* `in-person-moment.test.mjs`.
- **T5. All four safe-area insets apply**, combined with the page's padding by
  `max()`; the height is `100dvh`. *Check:* `touch-targets.test.mjs` reads `env(safe-area-inset-*)`
  on four sides and `100dvh` in the block.
- **T6. Nothing important sits under the keyboard.** Send sits in the flow under
  its field, never in a bar fixed over the keyboard, and the reactions are a
  control in the flow. *Check:* a device (TOUCH-DESIGN.md, section 7).
- **T7. Hover is extra and never sticks.** Hover resets under `(hover: none)`; each
  pressable control has an `:active` look. On every page, not only the audience's: the
  three button classes have an `:active` look, their hover colors apply only under
  `(hover: hover)`, and the press shrinks them unless motion is reduced. *Check:* `touch-targets.test.mjs`.
- **T8. A drag surface takes the page's scroll only while a stroke is drawn, and
  only for the first finger.** Mark it up has a Draw toggle, Undo, and Clear; a
  cancelled touch saves no stroke; a second finger starts none. Put in order drags
  by a handle alone, with a tap on the number to place and two icon buttons. Put a
  dot on it shows a ring where the dot will land and places it when the finger lifts,
  with Undo. *Check:* the device list in TOUCH-DESIGN.md, section 7.
- **T9. A field names itself** (`autocomplete`, `autocapitalize`, `enterkeyhint`).
- **T10. The page scrolls inside itself without reloading** (`overscroll-behavior`).
- **T11. Wider screens get a wider column and larger type, not more margin.**
- **T13. Several choices says so in the interface**: a square mark for several, a
  round one for one, never a sentence. A scale is one row of numbers with its two end
  words under it.
- **T15. No vibration, ever**, in any part of the audience's page.
- **T17. An icon alone carries an `aria-label`, and for touch, never stands alone in
  the audience's view** where words fit.
- Reduced motion turns off the waiting pulse and the pressed shrink. Text at 200 percent
  wraps (`min-height`, never `height`, on text controls).

### The projector (`/stage/`, read from the back row)
Binding on `assets/projector.css`, loaded by the projector page alone; every rule starts with `body[data-projector]`, so the Meet and Zoom stage never changes. `tools/test/projector-reading.test.mjs` checks the sheet.
- **P1. One unit, `--u`**: a share of the width, held down on a screen wider than 16 by 9. Body text is 28px at 1920 by 1080 (`--pj-body`), nothing is smaller, headings are at least twice that, and every size scales with the screen.
- **P2. Weights are 600 and 680.** No thin type. Light ground, near-black ink, text pairs at 7 to 1 or better (`?dark` is the reverse, as readable).
- **P3. A 5 percent margin stays bare**, and nothing moves except by fading.
- **P4. Long lists are capped** (`ProjectorLib.CAPS`): the newest 12 ideas, 6 group notes, 24 words, and a line saying how many more.
- **P6. Show the code**: the leader can lay the join code over any view: the QR on white (its side the smaller of 52vh and 40vw) on the left, and on the right the address without its protocol, the four characters in two pairs at about 22vh, and the count of phones joined. The margin stays bare.
- **P5. Color is never alone.** The first round is blue and hatched, the second orange-red and solid, and each is named; each table group has a shape, a letter, and an Okabe and Ito color.

### Segmented control (R§6.16)
Filters one list in place: two to five noun choices, buttons with
`aria-pressed`, a status line naming the result ("5 apps").

### Loading — `.ui-skeleton` (R§6.17)
Nothing for the first second, then rows shaped like the real ones. No
loading sentences; a hidden status names what loads.

### Role tag — `UI.tag('Leader' | 'Learner')`
A person's role in one cohort, as a plain tag beside their name or the
cohort's name: Leader or Learner, and Returning for a learner who has come
back. Never a sentence saying what the role allows; the sections and
buttons in front of them are what it allows.

### Navigation
PAGES.md, "How you find your way": the signed-in sidebar (each item an
icon and a name; it collapses to its icons from 64rem, each icon naming
itself in a tip on hover and focus), the cohort's one row of sections,
breadcrumbs that end at the parent. Sidebar icons are Phosphor's regular
weight, from `assets/icons.svg`; never emoji.

- **One name per place, in one order**: Principles, Method, Cohorts,
  Sessions, Apps, Events, the same in the menu, the sidebar's quieter group,
  and the footer. The menu's current item carries `aria-current="page"`, and
  the sidebar marks the same place unless one of its own items names the
  page. A button keeps one label per place: Run a session in Google Meet
  (`/meet/`), See how a session runs (`/meet/#show`), Start with Getting set
  up (`/path/setup/`), See the cohorts (`/cohorts/`).
- **Breadcrumbs** are one part on every page, written
  `<nav class="crumbs" aria-label="Breadcrumb"><ol><li><a>…</a></li></ol></nav>`
  (or `CohortNav`'s crumbs), and end at the parent. Never a `p.crumbs`, and
  never a kicker standing in for one.

### Next step (`.page-next`)
A public page ends on its one next step: a row of actions with one filled
button first and at most one secondary, after a rule. A closing band, or a
stage's previous and next links, does the same job. A page never ends on a
picture or a paragraph.

### A link that opens a new tab
Only a link to another site opens a new tab, and it says so: the
`arrow-square-out` icon after its words (`svg.ext-icon`) and
"(opens in a new tab)" in a `.visually-hidden` span.

### Small print (`.small`)
A line of lesser weight beside the thing it is about: smaller and muted, set
by `:where(.small)` so a place's own rule or a small button still wins.

### Slides — `SlideEditor.attach({ input, preview })`

A part's main stage is a deck, written as text in Tiny Little Office's format
and drawn by `assets/vendor/deck-kit.js`. A slide says one thing: a headline of
a few words, and the words a leader will speak go in a `>` note, never on the
slide (Ben, November 4, 2026; research/notes/stage-slides-notes.md). The editor
adds a real example to write over, and says what will not fit. A slide is drawn
only by the deck kit, in the site's own colors, except a kinetic slide: a
`kinetic` fence whose points arrive one step at a time in 3D on the stage
(`assets/kinetic-kit.js`), and are the deck kit's plain points everywhere else.

## What it never uses (R§4)
Tracked capitals, a label above a heading unless it carries information,
colored stripes, pills, rows of identical icon cards, color outside inset
panels, emoji as interface, a toast, a browser dialog.
