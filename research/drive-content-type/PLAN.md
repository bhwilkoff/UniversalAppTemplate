# Plan: a Human Shaped Session as its own kind of file in Drive

Written December 2, 2026 from the three research notes in this folder
(`research-drive-ui.md`, `research-realtime.md`,
`research-meet-launch.md`). Facts marked *measured* have been seen on a
real account; everything else is from Google's documents or other apps'
source code and still has to be seen working.

## What a person does

1. In Drive on a computer: **New > More > Human Shaped Session**. A new
   tab opens the session editor with a new, untitled session already
   saved in the folder they were in.
2. They build it: slides, outcomes, notes, questions, models, websites,
   cards, clocks, workbooks (the parts `/plan/` already makes). It saves
   itself to that Drive file as they work.
3. They press **Share** (Drive's own sharing, from the editor or from
   Drive). Anyone with edit access opens the same file from Drive and
   edits with them; each sees who else is in the session and where.
4. **Run in Meet** opens a new Google Meet call; the Human Shaped add-on
   puts that session at the top of its list, and one click runs it for
   everyone in the call.
5. In any call, a person whose colleague shared a session with them
   finds it under **Shared with you** in the add-on and runs it.

## The file

- **Type:** `application/vnd.humanshaped.session+json`, extension
  `.humanshaped` (Ben, Q3). Contents stay today's JSON (`kind:
  human-shaped-session`, `version`, `title`, `parts`), so the add-on,
  `/plan/` and the session page read it unchanged. `application/json`
  is registered as a secondary type so every session already saved
  opens too.
- **What Drive shows:** Drive gives a file of our own type its generic
  icon (only shortcut files wear an app's icon), so every save uploads a
  picture of the first slide as `contentHints.thumbnail` (220 to 1600
  pixels wide) and the session's words as `indexableText`, so it looks
  like itself in the grid and Drive's search finds it.
- **Nothing on humanshaped.org.** The file holds the whole session;
  slide pictures stay in the owner's Drive as today.

## The editor

- **Where it lives:** `https://humanshaped.org/plan/`, the editor that
  already exists, taught to read Drive's `?state=` parameter: `create`
  gives `folderId` (make the file there, then edit it), `open` gives
  `ids` (open that file). It is a static page; the session goes from
  the browser straight to Drive and never through our servers. An Apps
  Script page cannot be the editor: Drive requires an Open URL on a
  domain we verify in Search Console, which `script.google.com` cannot
  be (Q1).
- **Which account:** Drive's `state.userId` goes to Google's sign-in as
  `login_hint`, so the right account is used when someone has several.
- **Permissions:** `drive.file` (only files the person creates or opens
  with Human Shaped) plus `drive.install` (what puts Human Shaped in
  Drive's New and Open with menus). Both are non-sensitive: basic
  verification, no security assessment, no fee.
- **Saving:** a quiet save a few seconds after each change, replacing
  the explicit Save button when the page was opened from Drive.
- **Phones:** Drive's phone apps offer no New or Open with for apps
  like this one; making a session is a computer job. Running one in Meet
  is not affected.

## Getting Human Shaped into the New menu

Two routes, not exclusive (Q2):

- **From the site, at once:** a button on `/plan/` ("Add to Drive's New
  menu") asks Google for `drive.install`. Measure whether that alone
  puts the item in New before the listing changes.
- **From the Marketplace listing:** add a Drive app integration to the
  listing the Meet add-on already has (Google allows both in one
  listing). Installing Human Shaped from the Marketplace then gives
  both. It is a listing change that Google reviews, and the November 30
  update is still in review. Schools that installed the add-on for
  everyone approve the new permission in their admin console; until
  then each person is asked. A school that turns off third-party Drive
  apps blocks it unless its admin installs Human Shaped.

## Editing together

Drive has no live editing for other apps' files (Google shut its
Realtime API in 2019), so live editing needs a relay. The design keeps
Drive the only store:

1. **First, safe without a relay.** Each save checks the file's
   `version` (or draw.io's `If-Match` on Drive's v2 upload, to be
   measured); if someone else saved in between, the editor reads their
   version and merges part by part (theirs where only they changed it,
   mine where only I did, and asks when we both changed the same part).
   No edit is ever silently lost. A person editing alone sees nothing
   new.
2. **Then live (Q4).** A small Cloudflare Worker that only passes
   messages between the people who have the file open: no storage, no
   alarms, WebSocket hibernation, on the free plan we already use. It
   admits a person only after asking Drive whether their token can edit
   that file (`capabilities.canEdit`, once per connection), and messages
   are encrypted with a key kept in the Drive file, so the relay cannot
   read sessions. Edits travel as whole fields (a part's title, a
   question's choices, one slide's text); a field someone else is
   typing in shows their name and waits, the way Google Slides holds an
   object someone has selected. One person's editor saves to Drive a few
   seconds after the room goes quiet. If the relay is unreachable or
   the free quota is used up, the editor falls back to step 1.
   - Why fields and not a text-merging library (Yjs): a session is
     short structured fields, not a long document; field-level edits
     need no new dependency, and seeing who is in which part is the
     human-shaped behavior we want anyway. Yjs stays the option if two
     people truly need to type in one slide's text at once.
   - Cost at our size, from Cloudflare's free-plan numbers: five people
     editing for an hour is roughly 1 to 25 percent of one day's free
     Worker requests, depending on how Cloudflare counts incoming
     socket messages; measure after the first real session.

## From the file to a call

- **No link opens Meet with an add-on already running** (no URL
  parameter, no Meet API field). So **Run in Meet** writes a mark on the
  Drive file (`appProperties`, "run next", with the time) and opens
  `meet.google.com/new`; when the person opens Human Shaped in that
  call, the add-on lists their sessions with the marked one first,
  ready to run. The mark lives in Drive because the add-on's frame
  inside Meet cannot read the editor's browser storage.
- **Optional, Chrome only:** if the person presents the editor's tab,
  Meet's screen-share promotion can offer to start Human Shaped with
  that session already chosen (`exposeToMeetWhenScreensharing`).
- **Shared with you:** `drive.file` reaches a file shared with you only
  after you open it with Human Shaped once (from Drive, or by choosing
  it in Google's file picker). The add-on's list therefore has
  "Find a session shared with you", which opens Google's picker,
  filtered to sessions, in its own window (the picker is wider than
  Meet's side panel). Anyone who opened a shared session from Drive to
  edit it already sees it in the list.
- **Everyone else in the call needs no Drive access:** the add-on
  already hands the running session to every participant.

## Order of work

1. B1: `/plan/` reads `?state=` (create in a folder, open by id), saves
   with the new type, thumbnail and search text. Testable before any
   console change with a hand-made `state` link.
2. B2: register Drive UI integration (Open URL, New URL, type,
   extension, icons) in the Cloud console; the site's install button.
   Then V1 in real Chrome: New makes a file in that folder,
   double-click reopens it, a second profile opens a shared one.
3. B3: safe concurrent saves (version check and merge). V2: two profiles
   saving one file.
4. B4: Run in Meet, the add-on's marked-first list, Shared with you.
   V3: in a real call.
5. B5 (after Q4): the live relay. V4: two profiles editing at once.
6. Listing: add the Drive app to the Marketplace listing (after Q2).

## Questions for Ben

- **Q1. The editor's address.** The session never touches our servers,
  but the editor page itself has to live at an address we own:
  `humanshaped.org/plan/`. Is that what you meant by nothing hosted on
  humanshaped.org (the content lives only in Drive)?
- **Q2. The listing.** Add the Drive app to the Marketplace listing now
  (a second review on top of the November 30 update), or first prove it
  with the site's own "Add to Drive's New menu" button and change the
  listing after?
- **Q3. Names.** "Human Shaped Session" in the New menu; what extension
  should files carry (`.hss`, `.session`, `.humanshaped`)?
- **Q4. Live editing.** Approve a new relay Worker (stores nothing,
  cannot read sessions, free plan), or keep editing together to safe
  saves with merging for now?

## Ben's answers (December 2, 2026)

- **Q1:** "Yes, /plan/". The editor is the static `/plan/` page.
- **Q2:** "I'm pretty sure that the re-review just got approved, so I
  think we are good to start setting up a new approval process for this
  newly added set of features." Add the Drive app to the listing now
  (check the November 30 review's outcome first).
- **Q3:** `.humanshaped`.
- **Q4:** "Build the relay". Safe merged saves first, then the relay.
