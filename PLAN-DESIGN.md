# The session editor's design (`/plan/`)

Binding for `/plan/`, like DESIGN-KIT.md and SESSION-DESIGN.md. Fix this
file first, then the page.

Ben, December 2, 2026, on the first version: "There are terms that will
mean nothing to people who have never seen a Human Shaped Session (what is
a card? what is "put it back"? Almost none of this is intuitive). There
are buttons and text without any design or polish to them. Everything
looks incredible chunky and not like a tool you would use to create
serious content. I also see that the creation/editing page still shows
with the login/content wrapping. If people are launching it from Google
Drive, they won't have a humanshaped.org login."

## Who it is for

Someone who opened a `.humanshaped` file from Google Drive, or pressed New
in Drive, and has never seen Human Shaped. They have a Google account and
no account on humanshaped.org. They are planning an hour they will lead in
a Google Meet call, maybe with a colleague editing beside them. The page
is a tool in the family of Google Slides and Keynote, not a page of the
site: it has no site header, sidebar, footer, or sign-in.

The four questions (learning-orientation-design), answered by the design:
the run of show teaches what a session is (an arc of parts with time, not
a list of widgets); every word on the stage is the author's own (no
generated content); every kind of part names what happens in the room, so
nothing has to be tried to be understood; and it is the same session file
the add-on already runs, shown better, not a second model.

## The frame

```
Desktop (1280)
+------------------------------------------------------------------------------+
| (arch) [Untitled session_______________]  Saved to Drive   (A)(B)  Share  [Run in Meet] |
+-------------------------+----------------------------------------------------+
| RUN OF SHOW   45 of 60 m |  Question                         4 min   ...     |
| [=====|==|=======|====]  |  +----------------------------------------------+ |
|  [i] Before the session |  |  the main stage, as everyone will see it     | |
|  -------------------------|  |  (dark, 16:10)                               | |
|  :: [deck] Opening    5m |  +----------------------------------------------+ |
|  :: [?] What we noticed 4m|  What everyone answers  [____________________] |
|  :: [timer] Try it   10m |  How they answer        (One choice v)          |
|  :: [vote] Next steps 8m |  Choices                [A] [B] [+ Add]         |
|                          |  Your notes   (lock) Only you and co-editors   |
|  [+ Add a part]          |  [______________________________________]      |
+-------------------------+----------------------------------------------------+

Phone (375): the run of show is the page; a part opens full width with a
back arrow (caret-left) to the run of show.
```

- **Top bar.** The arch (opens humanshaped.org in a new tab, labeled
  Human Shaped); the session's title, typed in place (placeholder
  "Untitled session"); the save state as a status (Saving, Saved to Drive,
  Not saved: offline); who else is here as initials in circles, each with
  their name as its label; Share (Drive's own sharing, for the file); Run
  in Meet, the one filled button.
- **Run of show** (left). The session's minutes against its length (30,
  45, 60, or 90, chosen by pressing the total), as the same bar the cohort
  plan uses; Before the session first; then every part as a row: drag grip,
  the kind's icon, its title, its minutes, and the initials of anyone
  editing it. Add a part at the end opens the menu of kinds.
- **The part** (center). Its kind and minutes in a header, the main stage
  drawn as everyone will see it, then the few fields that change it, then
  Your notes. Slides open the slide studio across the whole center.
- **The session's title** is the first and largest field on Before the
  session, under a small "Before the session" label, with the placeholder
  "Name this session", focused when empty, underlined until named, and the
  same field as the header's title (Ben, December 9, 2026: "The title at
  the top of the screen seems almost hidden on the plan page. It should be
  obvious that this is the first thing to do when you are creating a
  session."). The calendar event and the invitation take it; Create a
  calendar event with no title asks for it first.
- **Before the session** (Ben, December 3, 2026: "the first page ... I'm
  not sure where that information will show up", and "What to do before
  only works if they can see this information somewhere ahead of time").
  What people will be able to do (a short list, one line each), shown on
  every main stage's welcome as people arrive; What to do before; the
  What to open before (Ben, December 9, 2026: "The pre-work section should
  also be upgraded to allow for attachment of Google Drive items or links"):
  rows of Drive items and links, each with its kind's icon (link,
  presentation, table, image, video, folder, or a document), its name
  opening it in a new tab, and Remove; Add from Drive (Google's picker,
  several at once, `drive.file`; a file is shared as its owner left it) and
  a web-address field with Add; at most 12, and listed in the invitation;
  the
  invitation as people will read it, with When (the start, in the host's
  time zone; the end is When plus the session's length), Create a calendar
  event, and Copy the invitation; and Your notes for the whole session.
  Create a calendar event makes the event on the host's own calendar
  through Calendar (`calendar.events.owned`, asked for only then), titled
  with the session's title, with the invitation and a Google Meet call. The
  call is kept in the file as the session's call (`call`), shown under the
  invitation ("On your calendar, <when>, with its call at <link>"), with Open
  in Google Calendar to add guests there. Update the event shows only after
  the title, invitation, When, or length changed since; it keeps the call.
  (Ben, December 9, 2026: "If you create a calendar event and it generates
  a new meeting for the session, that should be the default session that
  should populate when you choose \"Run in Meet.\" You should be able to
  create a separate testing session or a separate one from the calendar
  event, but the default should be to leverage the meeting you just
  created." This replaces the December 3 rule of Calendar's own new-event
  page with nothing kept, which could never know the call.)
- **Run in Meet** lists, in order: Join the session's call (only when the
  session has one, with its time and link), Start a new call ("For a test
  run, or a call apart from the event."), and Use a call I already have.
- **Opened from Drive's New** the editor goes straight into the new
  session; the page with a button shows only when the trip to Google came
  back with a problem.
- **The first time** someone builds a session, five Coach callouts on the
  real controls (run of show, Add a part, Before the session, Share, Run in
  Meet); the compass in the header (Show me around) replays them. Seen
  state is per browser, `hs-plan-tour-1`.

## The kinds of part

Each kind is named for what happens in the room. In the Add a part menu
each shows its icon, its name, and one line saying what happens (a fact a
newcomer cannot see by looking, so it earns its sentence).

| Name | What happens (the menu's line) | Was |
|---|---|---|
| Slides | You present, and everyone sees your slides. | Slides |
| Question | Everyone answers on their own screen, and you choose when to show the answers. | Question |
| Propose and vote | Everyone suggests ideas, then votes on them. | (could not be planned) |
| Draw together | A shared whiteboard on the main stage that anyone can draw on. | (could not be planned) |
| Website | A website fills the main stage for everyone. | Website |
| Interactive model | An Ideas at Play model that you show, everyone shares, or each person keeps as their own. | Model |
| Instructions | A few words stay on everyone's screen while they work. | Card |
| Timer | A countdown on the main stage while people work. | Clock |
| Workbook | Questions and tables each person fills in, and you can read everyone's. | Workbook |
| Video | Everyone watches one video together, and you play and pause it for everyone. | (new, December 3, 2026) |
| In groups | Everyone goes to a small group's own Meet call for a set time, then comes back. | (new, December 3, 2026; Ben: breakouts should be "a content type that you can add to a session … that you can plan breakouts ahead of time") |

**In groups, planned (December 3, 2026; calls December 4, 2026).** The part keeps its minutes, what the rooms are for, and how many rooms (or none, for one room for every four people). It never asks for Meet links and says nothing about where the calls come from. Ben, December 4, 2026: "I want new google meet calls to be generated for breakouts whenever breakouts are added to a session either from the plan page or from a human shaped session that is being developed on the fly (with the tools in the add-on)." So each room is a fresh Meet call made at the moment the host sends everyone (ADDON-DESIGN.md, breakouts rule 15 and open rooms rule 11). Links in an older file still load and still win. Starting the part shows what the rooms are for on every panel. The host's card offers Send everyone to a room: one press makes the calls, deals everyone into the rooms, and starts the rooms' clock. A cohort session's In groups part keeps its minutes, what the rooms are for, and its number of rooms when it becomes a file.

**Interactive model, who moves it (December 3, 2026).** The part keeps
its model and one choice, Who moves it: The leader shows it (only the
leader's stage moves it, and everyone else's follows, locked), One model
everyone shares, or A copy for each person (each keeps their own, saved as
their work and back the next time the model is up). The stage drawing names
the choice. A file made before the choice reads its old together as One
model everyone shares and anything else as A copy for each person. The
names are R2's proposal, kept only in ModelModes (ADDON-DESIGN.md,
"Interactive models").

**Put a dot on it (December 3, 2026).** A question's How they answer
offers Put a dot on it, for a question whose answer is a place: where you
stand on a slide with two axes, where the bug is in a screenshot, or where
a place is on a map. It has no choices; instead Each person places says
one dot, up to two, or up to three. The picture is the slide on the stage
when the question opens, so a plan puts the slide to answer on in the
Slides part just before the question, and the stage drawing says so. A
cohort session's question part can name a picture of its own instead, and
a dot question keeps its count of dots when it becomes a file.

**Mark it up (December 3, 2026).** How they answer also offers Mark it up,
for a question answered by drawing on the slide: circle what you would cut,
underline the claim you doubt, or draw the path a user takes. Like a dot
question it has no choices, and Each person draws says one mark, up to two,
or up to three; the picture is found the same way, and the count goes with
it into a file.

**Sort into groups (December 4, 2026).** How they answer also offers Sort
into groups, for a question answered by putting cards into piles: keep, cut,
or not sure; trust or speed. It keeps two to four Piles and two to twelve
Cards, each a line, and the stage drawing shows the piles over the cards.
Both go with it into a file, and the piles come first in a cohort part's
choices (ADDON-DESIGN.md, "Sort into groups").

**Weigh it up (December 24, 2026).** How they answer also offers Weigh it up,
for a choice with reasons on both sides. It keeps the names of the two sides
and up to eight Reasons. The reasons may be left empty: then the leader
chooses them in the call from what people write, and nothing is asked until
they do. In a cohort part the sides come first in its choices
(ADDON-DESIGN.md, "Weight and touch: Weigh it up").

**Place your stones (December 24, 2026).** How they answer also offers Place
your stones, with Each person gets (three to ten stones). Its choices, two to
six, may be left empty, and are then picked in the call from what people write
(ADDON-DESIGN.md, "Weight and touch: Place your stones").

**Tie ideas together (December 24, 2026).** How they answer also offers Tie
ideas together. Its ideas, three to twelve, may be left empty, and are then
picked in the call from what people write (ADDON-DESIGN.md, "Weight and touch:
Tie ideas together").

**See the answers after answering (December 4, 2026).** Any question but In
their own words can say "Each person sees the answers after answering": each
learner sees the results, with no names, once their own answer is in, before
the leader reveals them or without that. A cohort part keeps it with the
part's other settings for the call, beside "Everyone sees the counts", and a
file keeps it on the question.

**Board templates (December 4, 2026).** Draw together and In groups here,
and On the board and In groups on a cohort's Plan page, have **Board starts as**:
Blank, Two columns, Timeline, Map (2×2), or Four parts (On the board also
lists the course's own templates). Choosing a shape shows only the fields it
needs, each named for what it holds: Left column and Right column; Start, End,
and Marks (two to twelve); Left, Right, Bottom, and Top; or First part through
Fourth part, which start filled with the plan's other four parts when it has
exactly four besides breaks (as it does when one part of the five-part hour
becomes the board), or else empty for the leader to name, since no fixed list
of four stands in for the five-part hour (December 8, 2026). **Heading** is the board's prompt; a breakout part uses what the rooms
are for. The board in the Drive editor, and a small picture on the Plan page,
show it as it will open; what a host draws ahead goes on top of it. The part
keeps it as `board` ({ shape, labels, marks, prompt }), and a cohort's On the
board part with one becomes Draw together when it goes into a file; a
breakout part keeps it as its In groups part's, which every room's board
starts from in an open room (ADDON-DESIGN.md, Board templates, rule 7). How the
board behaves in the call is ADDON-DESIGN.md, "Board templates".

Every part also keeps its **minutes** (how long it should take) and **Your
notes** (only the people who can edit the file see them; they never reach
the stage). Slides keep theirs as each slide's spoken words in the slide studio, so a slides part has no second notes field. Words on screens follow session-content-rules: a title that
states the one point, a few short lines at most.

### What to open during a part (E4, December 9, 2026)

Ben, December 9, 2026: "we should leverage everything we can from our newfound scopes for Google Drive" (E4: Google's picker to attach Drive items to Before the session and to parts). Before the session already has What to open before (A2). Each part now has the same thing for its own minutes, **Open during this part**, under the part's own fields:

- The same rows as What to open before, one component for both: each Drive item or link with its kind's icon (link, presentation, table, image, video, folder, or a document), its name opening it in a new tab, and Remove; then Add from Drive (Google's picker, several at once, `drive.file`; a file is shared as its owner left it) and a web-address field with Add.
- At most 6 a part. Kept in the file as the part's `open: [{ kind, title, url, id?, type? }]`, the same shape as the session's pre-work items (`PreworkLib.clean`; the name is `title`, and `type` picks the icon).
- Nothing is put on anyone's stage by it. A learner opens an item in their own tab when the part asks for it, which keeps the choice theirs; the leader shows something to everyone with Show a website or the part's own kind.
- The invitation does not list these; only What to open before goes out ahead.

## Words

- Field labels are what the field holds, three words at most: Title, What
  everyone sees, What everyone answers, How they answer, Choices, Each
  person places, Each person draws, Piles, Cards, Board starts as, Heading, Marks, Website, Minutes, Your notes.
- Gone: Its name, Its name in the plan, Put it away, Card, Clock, Words on
  every stage, Chosen: (a model), Connect your Drive to add pictures (a
  file opened from Drive is already connected).
- A part with nothing in it yet says so on its row ("Needs a question"),
  in the kit's status label, and the stage draws its empty state. Nothing
  blocks saving: the file keeps unfinished parts, and the add-on runs only
  the finished ones.

## The file

A `.humanshaped` file is plain JSON. The editor owns six top-level keys:
`kind`, `version`, `title`, `length`, `about`, and `parts`. Ben, December 4,
2026: each time a session is run, its record lives "within the single
.humanshaped file", as a `runs` array the add-on's panel writes
(research/sessions-loop/R5-drive-session-records.md).

- **A file may carry keys the editor does not know, and every writer keeps
  them.** The editor, the add-on's Save to my Drive, and any later writer
  take those keys from the file as they last read it (or, when merging, from
  the other writer's copy, never from their own) and write them back
  unchanged. A writer that rebuilds the file from only the keys it knows
  erases the runs.
- **Runs merge by `id`.** Two copies of one run keep the one with the later
  `updatedAt`; a run on only one side is kept.
- **Every key the editor owns merges three ways.** The name, the length,
  and each of the about's fields (the outcomes, what to do before, the
  notes) are picked on their own, like each part's fields: whoever changed
  one wins, and both changing it keeps yours and names it ("Where you both
  changed what to do before, yours was kept."). A copy from before the
  about existed counts as an empty one. Real check, December 4, 2026: a tab
  holding an old copy changed a part's title and erased a co-writer's What
  to do before, with no "saved too". *Check:
  `tools/test/session-merge.test.mjs`.*
- **Someone else saving only keys the editor does not own is not news.**
  The editor says "saved too" only when the other copy's plan changed; a
  new or updated run is taken in quietly.
- **Every writer saves through one save, `MyDrive.save`.** Drive has no way
  to refuse a write made from an old copy, so the save works like this. It
  asks Drive which revision is current and downloads the file only if that
  revision is newer than the one the writer last read or wrote. It merges
  that copy in: the editor merges plans (`SessionMerge.merge`), and a run's
  writer only puts its own run into whatever plan is there. It writes the
  whole file. Then it lists the file's revisions, and if the one just before
  its own is not the one it started from, someone wrote in between: it reads
  that revision, merges it, and writes again. After three tries it stops and
  calls it a conflict. Only the `drive.file` permission is used.
- **What a conflict shows the editor.** The save status reads Not saved and
  one line says "Someone else saved at the same moment, so this did not
  save. Your changes are kept and save again in ten seconds." Nothing is lost: the other copies are already merged into the
  page, the revisions that were not merged into Drive are kept forever in
  Drive's version history, and the editor saves again by itself ten seconds
  later. A co-editor whose plan change is merged in this way is named, as
  with any other merge ("Ada saved too, and their changes are in").
  Measured December 4, 2026: Drive returned an old revision that was not
  kept forever (200, not the refusal R5 expected), so `MyDrive.save`'s
  fallback on a refusal (keep the revision forever, read it, let it go)
  did not run there; it stays, and is harmless.
- **Only a final save keeps a revision forever.** Drive drops ordinary
  revisions after 30 days or 100 newer ones, and the editor and the panel
  save often, so Drive's history is a short undo trail. A run's last save
  (`keep`) asks Drive to keep that revision forever, so each run leaves one
  restore point in the owner's version history; every other save is
  ordinary. When a final save has to try again, only the revision that
  stands stays kept.
- **A run's writer is `SessionRuns.write`.** It puts one run into `runs` by
  `id` with a fresh `updatedAt`, never touches the plan, writes the contents
  alone (not the name or Drive's picture), and is safe to call once a
  minute: an unchanged run makes no call at all, and an unchanged file is
  not downloaded again.
- **What a run holds, and what it never holds** (ADDON-DESIGN.md, Open
  rooms, rule 16). `runs` is a list of records, one per run, each in
  `RunRecord`'s compact shape: `id`, `v`, `title`, `startedAt`, `endedAt`,
  `updatedAt`, `names` (each typed name once), `here` (for each name, the
  minute ranges present), `parts`, `asks` (each question with its answers
  as the room showed them, unnamed), `boards` (ideas with the proposer's
  name, by its place in `names`, and votes), `rooms` (each launch of
  breakout rooms: rooms, names in each, marks, help), and `works`. Never
  audio, words spoken, or talk time. A run stays under about 100 KB.
- **Who came, from Meet, only for a call Human Shaped made** (ADDON-DESIGN.md,
  Who came, from Meet's own records). A run in a call this app made (Start a
  new call) also keeps `meet`: `people`, each `{ name, joins }`, the name
  Meet shows and each join as `[from, to]` in minutes from the run's start
  (`to` is null while still in the call). It holds no Google account IDs and
  no talk time, and a run in a call this app did not make has no `meet`.
  Past runs shows it as a fold, *Who came*, each person with their times
  (*Ada, 3:02 PM to 3:58 PM*).
- **The host decides.** Keep this session's record in the file is on unless
  the host turns it off in the add-on's panel; off writes nothing.
- **Near Drive's limit, a copy.** A run's end keeps one revision forever and
  Drive keeps at most 200; from 180 the panel offers Make a copy to keep
  saving, and the run moves to the copy, which carries every run so far.
- **Past runs.** Under the run of show, once the file has a run: each run's
  date and time, its length, how many people, and what was asked, in the
  asker's words (the first one or two, shortened, and how many more). A
  run with no end saved reads Running now while its panel saved it in the
  last three hours, and No end saved after that, never a length that looks
  finished.
- **The Drive connection is shared with the Meet panel, and nothing else**
  (A7; Ben, December 9, 2026: "If the leader has already connected their
  Google Drive in order to launch the session from Google Drive, is there
  any way to avoid having them reconnect their Google Drive once in the
  session?"). When this page, on humanshaped.org itself and not in a frame,
  gets a token from Google, it keeps it for the tab as before and also in
  this browser's storage for humanshaped.org (`hs-drive-shared`): the
  token, when it expires, the grants it carries (install, Meet, calendar),
  and the Google account it was asked for. It is kept only when every
  permission Google gave is `drive.file`, `drive.install`,
  `meetings.space.created`, or `calendar.events.owned`; a token that
  carries any other is not kept. It lasts until Google's hour ends, and
  is removed when it has expired or when a check finds it revoked. It
  never leaves the browser: not through the relay, not through Supabase.
  What the panel does with it is in ADDON-DESIGN.md, Google Drive in the
  panel. *Check: `tools/test/drive-shared-token.test.mjs`.*

## Rules

1. No site chrome and no humanshaped.org sign-in on this page. The only
   account is the person's Google account, and only Drive's narrow
   permission.
2. One filled button in view: Run in Meet.
3. Every part is drawn as its main stage, in the stage's dark colors,
   whatever the page's theme.
4. The kit's parts and type only (DESIGN-KIT.md), at the kit's sizes;
   designed at 375 first, checked at 375 and 1280, light and dark.
5. It saves itself to the Drive file; there is no Save button when a file
   is open.
6. A kind's name is the same here, in the add-on, and in the lexicon.
7. Every save keeps the file's keys the editor does not own (The file).


## About this session (Ben, December 9, 2026)

The plan's first page, once called Before the session and now **About this session** in the run of show, settles seven things before anything else. The research is in `research/sessions-loop/A2-first-page.md`. In order:
1. **The title** ("Name this session").
2. **Purpose.** The placeholder is "What will we figure out together?", with a cue: "A question you will explore together works well, like 'What makes a problem worth solving?'" Ben: "I like the idea of a question (or essential questions for the session), but "one question" will likely not make any sense to someone who doesn't plan sessions this way. The "purpose" is something everyone will understand, but the help text or other cues should help people to develop those essential questions."
3. **By the end, everyone will**, with up to 5 lines.
4. **Who it's for** (optional).
5. **Before you come**: the text, then the Drive items and links.
6. **Good to know** (optional): cameras, devices, access.
7. **When**, with the length as a select ("for 60 minutes") and "Ends <time>".

Ben: "Let's do the seven fields but make The Who is it for and good to know fields optional. Also, let's make sure the language we use for those fields is dialed in. They should make sense to anyone casually reading them."

The invitation reads, in order:
- the purpose;
- "For:" who it's for;
- "By the end, you will:";
- "Before you come:", with the items;
- "What happens:", one line per part with its minutes, title, and a kind word ("in breakouts", "everyone answers", "everyone votes", "on your own", "drawing together"). Ben chose titles, minutes, and kind words. The leader writes nothing extra;
- "Good to know:";
- the join line.

Your notes stay at the bottom, marked for editors only. The file keeps `about.purpose`, `about.who`, and `about.good` only when written, so older files read as unchanged.

- **Guests** (E1, December 9, 2026): under When, email addresses (each checked, kept once, at most 100) as removable chips, kept in the file. Google Calendar invites them when the event is made, and tells them of every update (`sendUpdates=all`). The button says it: "Create the event and invite 3 people", or "Update the event and tell guests".
- **Repeats** (E1, December 9, 2026: "A series for a session that repeats"): under When, a select (Does not repeat, Every week, Every two weeks) and, once it repeats, "for 5 sessions" (2 to 20) and "Last on <date>", kept in the file as `repeat: { every, count }`. Only what Calendar's own repeat does, nothing new: the event is one event with an RRULE (`RRULE:FREQ=WEEKLY;INTERVAL=1;COUNT=6`), on the host's time zone, made with the same call the app made first through Meet's API and attached by its code, so one call serves every session in the series. Update and Cancel act on the series' own event, so they reach every session; Update sends the RRULE with the patch, and Does not repeat clears it. The buttons name it: "Create a calendar series", "Update the series and tell guests", "Cancel the series" ("Cancel every session and tell guests"). The call kept in the file remembers the repeats Calendar has, so Cancel names what is on the calendar now. The scopes stay `calendar.events.owned` and `meetings.space.created`. A file from before repeats keeps its event's key, so its event is not offered an update.
- **Cancel the event** (E1): a text button beside the invitation's actions while the session has an event. The first press turns it into "Cancel it and tell guests", and the second deletes the event. Google tells the guests, the file forgets the call, and Run in Meet no longer offers it. Cancel then goes away, and the event stays forgotten: a save that meets an older copy of the file never brings it back (real call, December 9, 2026: Cancel the event still showed beside Create a calendar event). *Check: `tools/test/plan-keeps-keys.test.mjs`.*
- **About this session's row** in the run of show names what the first page still needs ("Needs a title", "Needs a purpose", "Needs what everyone will do"). Once those are written, it shows when the session is ("Wed, Dec 30, 3:00 PM"), or "No time set". (December 9, 2026; this replaces "1 outcome, invitation", which said nothing a leader could act on.)
- **The event's call is made by the app** (December 9, 2026, measured live). Create a calendar event first makes a Meet call through Meet's API (`meetings.space.created`, with Meet's attendance report), then makes the event with that call attached by its code. A call that Calendar itself made for the app (`createRequest`) showed "You can't join this video call" to its own organizer, twice. A call made through Meet's API opened normally.
