# A Human Shaped Session as its own kind of file in Google Drive

Ben, December 2, 2026: "Success would look like the ability to press the
"New" button in Google Drive and have a "Human Shaped Session" show up as
one of the content types. If you selected that option, it would open a
brand new session window and allow you to add content and build out a
full session that could then be launched from Google Drive directly or
loaded from a Google Meet session. It should also allow for leveraging
the sharing options from Google Drive which would allow for multiple
people to edit the session (synchronously, if possible) and also launch
it from their own Google Meet meetings if they have the session shared
with them in Google Drive." Constraints in his words: "a $0
implementation", "without the need to have anything hosted on
HumanShaped.org" (the session lives in Drive, not in our database).

This folder is the loop's plan and log. Every tick reads it, does the
next unchecked item, and writes what it found.

## What we start from

- `assets/my-drive.js`: sessions are JSON files (`kind:
  human-shaped-session`, `version: 1`, `parts`) in a "Human Shaped
  sessions" folder, MIME `application/json`, found by `appProperties`,
  scope `drive.file` only, Google Identity Services token client.
- `/plan/` builds a whole session and saves it to Drive; the Meet
  add-on's open room lists and runs Drive sessions (seen live, November
  28).
- One Cloud project and OAuth client (`HUB.googleClientId`), the Meet
  add-on already approved on the Marketplace.

## Plan

- [x] R1. Drive UI integration: New menu, Open with, MIME type and
  extension, install path, verification cost (research-drive-ui.md)
- [x] R2. Co-editing at $0: what Drive offers, how draw.io does it, a
  relay that stores nothing (research-realtime.md)
- [x] R3. From the file to a call: launching into Meet, shared files
  under `drive.file`, Picker in the panel (research-meet-launch.md)
- [x] P1. Written plan: the file format, the editor's address and
  shape, the install path, co-editing design, the Meet path, and every
  decision only Ben can make, as questions
- [x] B1. Prototype the editor at its Open/New address, reading Drive's
  `state` parameter (create in a folder, open by id)
- [ ] B2. Register Drive UI integration in the Cloud console (after Ben
  answers the install question)
- [ ] V1. Verify in real Chrome: New > Human Shaped Session makes a file
  in the folder, double-click reopens it, a shared person opens it
- [x] B3. Safe saves (merge). - [x] V2. two people editing one file at once (two accounts, December 2)
- [x] B4. Run in Meet from the editor, add-on labels (Ready to run, Shared with you). - [x] V3. in a real call (December 2). - [x] Find a session shared with you (built, not yet seen)

## Questions for Ben

Q1 to Q4 answered December 2 (end of PLAN.md): `/plan/` is the editor;
start the listing's Drive app review now; `.humanshaped`; build the relay.

## Log

- **December 2, tick 1.** Read `my-drive.js`, `/plan/`, and the add-on's
  Drive notes; started three research passes (R1 to R3).
- **December 2, tick 2.** Read `/plan/`: it already has the whole
  editor (title, parts list, slide studio, model picker, question,
  Save to my Drive updating the same file) built from shared assets
  (`session-plan.js`, `slide-studio.js`, `my-drive.js`, `plan.js`). So
  the Drive editor is likely `/plan/` taught to read Drive's `state`
  parameter, not a second editor. Research still running.
- **December 2, R3 done** (`research-meet-launch.md`). Doc-confirmed: no
  link, URL parameter, or Meet REST field opens a call with an add-on
  already running; the only outside-Meet hand-off is screen-share
  promotion (`exposeToMeetWhenScreensharing`, Chrome 102+, origin in
  `addOnOrigins`, `additionalData` under 4,096 characters). `drive.file`
  covers files "you open with an app or that the user shares with an
  app while using the Google Picker", so a file Alice shares does not
  reach Bob's add-on until Bob opens it from Drive or picks it once;
  Picker can filter to our MIME type, show Shared with me, and open on
  given file ids (`setFileIds`), but its dialog is at least 566px wide,
  wider than Meet's side panel. Inferred, untested: "Run in Meet" marks
  the file as the one to run and opens `meet.google.com/new`; the
  add-on puts it first. The open room already hands its content to
  everyone, so participants need no Drive access.
- **December 2, R1 done** (`research-drive-ui.md`). Doc-confirmed: Drive
  UI integration (Cloud console, Drive API) takes an Open URL, a New URL
  ("Creating files"), MIME types and extensions; both URLs need a domain
  verified in Search Console (humanshaped.org should already be, as an
  authorized domain). Drive redirects with `?state=` (create:
  `folderId`, `folderResourceKey`, `userId`; open: `ids`,
  `resourceKeys`, `userId`), read entirely in the browser as draw.io and
  StackEdit do, so a static page works and an Apps Script URL does not.
  `drive.install` (what puts the app in New and Open with) and
  `drive.file` are both non-sensitive: basic verification, no security
  assessment, no fee. A Drive app can join the Meet add-on's existing
  listing; admins who installed it re-approve the new scope. Drive's
  phone apps do none of this (computer only). A real file of our own
  MIME type gets Drive's generic icon (only shortcut files wear the
  app's icon), so each save should upload a thumbnail; search text goes
  in `indexableText`. Inferred: the item sits under New > More; asking
  for `drive.install` from the site may show it before the listing
  update is approved. Check on a real account.
- **December 2, R2 done** (`research-realtime.md`). Google's Realtime
  API shut in January 2019 with no Drive successor; Drive v3 has
  `version` and `headRevisionId` but documents no conditional write,
  while draw.io sends `If-Match` to the v2 upload and treats 412 as a
  conflict (to measure). draw.io's live editing runs through its own
  relay plus a three-way merge on conflict. A Durable Object relay with
  hibernation, no storage and no alarms fits Cloudflare's free plan;
  the existing rooms worker's `storage.put` and `setAlarm` are not to
  be copied.
- **December 2, P1 done.** PLAN.md: the file type, the editor at
  `/plan/` reading Drive's `state`, two install routes, safe saves then
  a relay for live editing (fields, not Yjs), Run in Meet through a mark
  on the file, Shared with you through Google's picker in a window, and
  Q1 to Q4 for Ben. Next: B1.
- **December 2, B1 done and seen live** (adc1108e). `/plan/` reads
  Drive's `state` (create in `folderId`, open `ids[0]`) and then carries
  `?file=`; a file opened that way saves itself 3 seconds after a change,
  unfinished parts included (readers keep only runnable parts), and
  skips a save when nothing changed. `MyDrive.save` makes every session
  `application/vnd.humanshaped.session+json`, `<title>.humanshaped`,
  with `indexableText` and a drawn picture; old `.json` files convert on
  their next save; the list finds both. **Measured on
  benwilkoff@gmail.com** with a hand-made `state` aimed at the Human
  Shaped sessions folder: "Untitled session.humanshaped" appeared there
  with the new type; typing a name and a card renamed the file and saved
  ("Saved in your Drive"); a reload of `?file=` reopened the name and
  the card's words; the token's scopes include `drive.install`; Drive
  reports `hasThumbnail: true`; `modifiedTime` stayed put while the page
  sat open (no save loop). 768 unit tests, the four new ones fail on the
  old code. Test file left: "Drive type test (delete me).humanshaped"
  (Ben deletes it; the connector cannot). Found: Google's account
  window opens with a "Claude started debugging" banner that disappears
  and moves the list up about 60 pixels, so close the banner before
  choosing an account. Next: B2, Drive UI integration in the console.
- **December 2, B2 registered (874dbe59).** Cloud console, project
  human-shaped, Drive API > Drive UI Integration, as benwilkoff@gmail.com:
  name Human Shaped, short and long descriptions, icons 16 to 256
  (`tools/drive-app/icons/`, the favicon's arch), Open URL and New URL
  `https://humanshaped.org/plan/`, default MIME
  `application/vnd.humanshaped.session+json`, extension `humanshaped`,
  Creating files on, Document Name "Human Shaped Session", mobile
  browser support and shared drives support on; no secondary
  `application/json` (it would put Human Shaped in Open with on every
  JSON file; old sessions convert on their next save from the add-on or
  `/plan/`). Settings still there after a reload. `/plan/` gained "Add
  to Drive's New menu" (asks for `drive.install`). **Not yet seen:** the
  item under New > More. After the integration was saved and the gmail
  account granted `drive.install` again (verified gmail.com), Drive's
  Settings > Manage apps lists "Human Shaped" with no description, so
  Drive has not picked up the new settings yet (its docs: up to 24 hours
  for icons). Recheck each tick.
- **December 2, B3 done and seen live.** `assets/session-merge.js`
  (three-way merge by part `id`, field by field; whoever alone changed a
  value wins, a field both changed keeps mine and is named; their
  reorder kept when I only edited words; 7 tests). `/plan/` checks the
  file's `headRevisionId` before each save and merges with what is in
  Drive when it moved, then says so ("Ana saved too, and their changes
  are in. Where you both changed X, yours was kept."). First run used
  Drive's `version`, which also rises when another window merely opens
  the file, so it cried wolf; `headRevisionId` changes only with the
  contents. **Measured** in two windows of one account (fresh code
  confirmed by script versions): A's two saves both "Saved in your
  Drive"; B, holding the older copy, changed the card's title and got
  "saved in another window too, and those changes are in", Drive holding
  B's title with A's newer words; both changing the words gave B's
  message naming the part, B's words kept. Left as designed until the
  relay: an open window does not update until its own next save. Known
  gap: a save landing between the check and the write is still lost
  (window of about a second; draw.io's `If-Match` on v2 to try).
  Testing note: the browser served a cached `/plan/` page once; add a
  throwaway query (`&r=`) and confirm script versions before measuring.
  Ben asked me to stop pulling focus with Google's window: test tabs
  now share one token through the site's own storage, removed after.
- **December 2, B4 built (032271e5), not yet seen in Meet.** `/plan/`
  opened from Drive has Run in Meet: it opens `meet.google.com/new` from
  the click and writes `appProperties.humanshapedRun` (the time) on the
  file; `MyDrive.list` ranks a session marked in the last six hours first,
  and the add-on's Drive lists (open room, Run another session) label
  rows Ready to run, Shared with you, or In your Drive (unit-tested).
  Drive's New and Open with still do not list Human Shaped (rechecked;
  Manage apps shows it with no description).
- **December 2, B5 built and deployed, not yet seen with two people.**
  `tools/session-relay/` (Worker `humanshaped-sessions`): one Durable
  Object per file, no storage, no alarms, hibernating sockets. Admission
  moved from a hello message to the WebSocket subprotocol `['hs1',
  token]`, checked with Drive before the socket opens, after a first
  version left silent sockets open (its timer fired exactly at the
  cutoff, and a socket closed from another request never reached the
  client). **Probed:** no token 401, a token that cannot open the file
  403 ("This file is not one you can open."), another origin 403, plain
  GET 426. `assets/session-live.js` seals edits (AES-GCM, key in the
  file's `appProperties.humanshapedKey`), reconnects with backoff, stops
  after eight tries. `/plan/` sends the name, a changed part, or the
  part list; applies others' changes in place, keeping the cursor; shows
  Here now and each person's name on the part they are in; only the
  keeper (first to arrive) saves, and tells the others the revision.
  **Still to see:** two editors live, which needs a Google token in each
  window, which means Google's window on Ben's screen; waiting for his
  go-ahead to do those clicks in one short batch.
- **December 2, listing prepared, not submitted.** Marketplace SDK >
  App Configuration (draft saved): Drive app ticked (it was, once the
  Drive SDK was configured), scopes `drive.file` and `drive.install`
  added beside email and profile. Google Auth Platform > Data access
  (saved, still there after a reload): `drive.install` and
  `userinfo.profile` added; all five scopes non-sensitive. The store
  listing shows "This app is published" with a draft, which fits Ben's
  sense that the November 30 update was approved (no email found).
  **Before pressing Submit for review:** see Human Shaped under New in
  Drive on a real account (still not showing), see two editors live
  (B5) and Run in Meet in a real call (V3), add one screenshot of the
  Drive editor, and Ben's words for one line about Drive in the
  detailed description (draft below, his to change).
  - Draft line: "In Google Drive™, New, More, Human Shaped Session makes
    a session as a file in your own Drive that you can share, plan with
    others at the same time, and run in any call."
- **December 2, shared-with-you built, not yet seen.** Google Picker
  API enabled; a browser key "Session picker (humanshaped.org)" limited
  to the Picker API and `https://humanshaped.org/*` (public by design,
  `hub-config.js` `pickerKey`, beside `googleProject`). `MyDrive.pick`
  shows Shared with me (session type) and My Drive (session type and
  old JSON); `/plan/` has Find a session shared with you (opens it in
  the editor); the open room links to `/plan/?pick=1` in its own window
  (the picker is at least 566 pixels wide), which says the session is in
  the person's list now. Seeing it needs a token, so it joins the batch
  waiting for Ben's go-ahead. New menu rechecked: still absent.
- **December 2, about 1 hour after setup:** New and Open with still do
  not list Human Shaped on the gmail account. A hypothesis to weigh (not
  in any doc found): this Cloud project already has a published
  Marketplace listing, and its published configuration has no Drive app
  integration yet (only the draft does), so Drive may be reading the
  published one. If so, nothing shows until the listing update is
  approved. Ways to find out: wait out the 24 hours Google allows, or
  submit the listing (Ben's call).
- **December 2, live checks with Ben's go-ahead.** Shared the test file
  with ben@learningischange.com (writer). **Picker:** opens and draws;
  Shared with me did not yet list a file shared a minute earlier, and
  the custom-type view showed nothing (the picker's search index lags
  new shares, and may not filter custom types); opening the picker on
  the file's id (`DocsView.setFileIds`) showed it at once and choosing
  it gave that account's Human Shaped `canEdit: true`. So the dependable
  way in for a shared session is by its link or id, not search (to
  build: paste a Drive link). **Live editing, first try:** presence
  worked but every who-is-here list made each page resend its part and
  the relay answered each with a new list: an echo, 196,098 Durable
  Object requests in under a minute (rooms kept working; DECISIONS.md
  "The session relay brakes every connection"). Fixed both ends, added
  a 100-messages-in-10-seconds brake (d7d436fc, relay f6f2bca9).
  **Second try, measured:** the second account's consent screen asked
  only for "Connect itself to your Google Drive"; both pages show the
  other under Here now; B's card words appeared in A within 1.5 s with
  B's name on the card's row; A's new name appeared in B while B's card
  stayed open; Drive held both, saved once by the keeper (A), B never
  wrote; a probe heard one message in 20 quiet seconds; relay traffic
  1 to 3 requests a minute. Found: the editor asks for `drive.install`
  on every open from Drive, which makes a newcomer's open from a
  scripted click fail ("could not open here"); fine for real clicks.
- **December 2, V3 seen in a real Meet call.** Run in Meet now opens
  the call in the account that holds the file (`?authuser=`, d7d436fc's
  successor), since a person with several Google accounts otherwise
  lands in their first. **Measured:** the click opened call axf-zznj-fwy
  as benwilkoff@gmail.com and wrote the run mark (4 s old when read);
  `MyDrive.list` ranked the file first, Ready to run; in the call,
  Activities > Add-ons > Human Shaped > Show my Drive sessions (Google's
  window, gmail) listed "Drive type test, two editors (delete me), Ready
  to run" above the other sessions; choosing it loaded the session in
  Now; starting the activity and Next put the card on the main stage:
  "Live from learningischange at 2:21:31 PM", the words the second
  account typed live in the Drive editor and the keeper saved. Activity
  ended, call left, diagnostics off (only warning: two Supabase clients
  in the panel). Notes: `meet.google.com/new` joins at once with the
  camera on (Meet's behavior; turned off within seconds); the editor's
  message now names Show my Drive sessions.
- **Left to build:** open a shared session by pasting its Drive link
  (the picker by file id, which works at once where the picker's search
  lags); the New menu (Drive has not shown it yet); listing submission
  after Ben's go-ahead. Test leftovers for Ben: "Drive type test, two
  editors (delete me).humanshaped" in the gmail Human Shaped sessions
  folder, shared with ben@learningischange.com.
- **December 2, open by Drive link, seen working (b27f4204).** `/plan/`
  has "Or paste a session's Drive link" (`MyDrive.idFromLink`, tested);
  Open asks Google's picker for that one file (`setFileIds`). Measured
  as ben@learningischange.com: pasted the share link, the picker listed
  only that session, Select opened it in the editor (`?file=`) with Run
  in Meet. Seen at 375 pixels (buttons stack, field and Open on one
  line) and at desktop width. The first deploy hit GitHub Pages' 503;
  rerun succeeded.
- **State left:** every part of the plan is built and seen working
  except the item in Drive's New menu, which Drive has not shown yet
  (integration saved, app connected, about 1.5 hours). The listing
  update stays a draft until Ben says go.
- **December 2, Ben's review of the editor.** "it seems as though you
  are simply checking of features and doing no design work or thinking
  about the user experience ... what is a card? what is "put it back"?
  ... Everything looks incredible chunky ... the creation/editing page
  still shows with the login/content wrapping ... I really don't think
  you should keep waiting on the "new menu."" Response:
  - **Redesign (892a64b6, then field styles):** PLAN-DESIGN.md (binding);
    `/plan/` is its own tool with no site chrome or sign-in: a top bar
    (title in place, Saved to Drive, who is here, Share, Run in Meet), a
    run of show (minutes against a 30/45/60/90 length, the cohort plan's
    color families, About this session, every part with what it still
    needs, drag to move, Add a part with each kind's one-line meaning),
    each part drawn as its main stage, Your notes (Only editors) on every
    part, outcomes and before on About. Kinds renamed for newcomers:
    Instructions (was card), Timer (clock), Interactive model; new kinds
    Propose and vote and Draw together run through the add-on's existing
    room messages. Lexicon, kit status (`file`) and visibility
    (`editors`) updated; tests 784.
  - **Same-tab sign-in (a1aeb99c):** Ben: "figure out the right harness
    to allow for any window that is opened from your claude-in-chrome
    session to be accesible". Google's pop-up opened outside the tab
    group; `/plan/` now goes to Google's page in the same tab and comes
    back (`MyDrive.redirect`/`landed`, a one-time value checks the
    return, the token kept for the tab's session), so a file opened from
    Drive needs no extra click, and Reconnect keeps unsaved edits when
    the hour's token ends. Redirect address added to the sign-in client;
    first try: `redirect_uri_mismatch` while Google applies it.
  - **New menu research** (`research-new-menu.md`): a grant made before
    Drive took in the settings can leave a stale install; `apps.get` on
    `drive/v3/apps/1086485459450` with the drive.file token shows what
    Drive has registered. Next: run it, and disconnect and reinstall if
    stale. A local harness with a stand-in Drive was refused by auto
    mode's safety check (not worked around).
  - **Picker key:** Ben chose to test the picker without its key, then
    delete the key if it is not needed.
- **December 2, why New is missing, measured.** With the same-tab
  sign-in working, `GET drive/v3/apps/1086485459450?fields=*` as
  benwilkoff@gmail.com returned `installed: true, authorized: true`, but
  `supportsCreate: false`, empty descriptions, no open or create
  address, and only the default shortcut type
  (`application/vnd.google-apps.drive-sdk.1086485459450`), with
  `productUrl` the Marketplace listing. So Drive's record of the app
  carries none of the Drive UI Integration settings saved three hours
  earlier: it follows the published Marketplace app, which has no Drive
  app integration yet (the research's "can't be previewed and tested as
  a Marketplace draft"). Waiting will not change it. Ways forward (Ben's
  call): submit the listing update with the Drive app; or prove it first
  in a separate Cloud project with no listing.
- **December 2, design pass on the live editor (looked at, element by
  element).** Same-tab sign-in works (Ben confirmed the address took);
  the picker works with no key (file-id and browsing views, measured),
  so the key was removed from the code and deleted from the Cloud
  project (37579736). Fixed from close looks: a site-wide `.icon` rule
  (the principles pages' big icons) gave every icon a 1rem bottom margin
  and the accent color, which threw every icon in the editor off its
  line; reset inside the editor (a site-wide fix is left for later).
  Add a part was carrying the global button class: now a quiet dashed
  row. Family tiles mixed at 26 percent read as gray on dark: now solid
  family colors with dark icons, and Timer's family a light neutral so
  its icon shows. Slides had two notes fields (the studio's spoken words
  and Your notes): one now. Untitled rows no longer read "Slides /
  Slides". About this session opens with its title. On a phone the
  title takes its own line and Share is an icon. Seen at 1280 dark, and
  at 375 dark and light side by side, with live presence showing the
  other frame on its part. Still heavy: the kit's edit rows for
  outcomes (a repeated "Outcome" label in a box); the Add a part menu
  is long inside the narrow rail.
- **December 2, second design pass, and a data-loss bug.** Ben: "I want
  to make sure you are actually paying attention to those designs as
  you are going rather than just skimming over them". Each change was
  zoomed into after it went live. The stage sits beside its fields
  when the editing area has room (container query, the stage sticky),
  its type scales with it and clears its label; an empty choice
  question shows faint choices; a workbook's stage lists its questions;
  to-dos are a quiet ring, not red. **Bug found by looking:** seven
  parts vanished on reload while the page said Saved to Drive: a closed
  test frame was still the keeper, so no one saved. Fixed in the relay
  (a page silent two and a half minutes is gone; a once-a-minute
  check-in) and the editor (every editor saves as a backstop after ten
  seconds; the status says Saving until confirmed); seen: three new
  parts saved by the backstop and there after a reload. DECISIONS.md
  "Every editor of a session file saves, the keeper first". Ben chose
  "Keep polishing first" for the listing.
- **Next design checks (one at a time, zoomed):** Propose and vote, Draw
  together, Website, Interactive model (the model picker inside the side
  column), Timer, a workbook with blocks; light theme at desktop; the
  Add a part menu (long in the narrow rail: a wider popover?); the
  kit's edit rows for outcomes and choices (heavy); the Drive thumbnail
  drawn from the new design; the add-on's Now list with the new names.
- **December 2, a board set up ahead (Ben: "Can we allow for setting
  things up on a whiteboard ahead of time rather than leaving it blank
  until the session?").** Draw together now holds a board drawn in the
  editor: the stage area is the call's own Excalidraw (0.18.1, no
  pictures, as on the room's board); its elements are kept in the part
  (`SessionPlan.drawing`: drawn ones, no images or deleted ones, within
  the room's limits) and run as `draw` (clear) then `strokes` in batches
  of 150 (tested). Seen: text typed on the board was in the Drive file
  after a reload ("Ideas to try"); a scripted rectangle drag did not
  draw (check by hand); open boards take live changes in place. Not
  yet seen: the board starting that way in a real call. Also this pass:
  a website's stage is a live preview when the site allows framing and
  warns in the add-on's words when it does not (the rooms Worker's
  frame check); Propose and vote shows faint ideas.
- **Research started:** importing slides from Google Slides, PowerPoint,
  and Keynote into Human Shaped slides (`research-slide-import.md`).
- **December 2, more per-kind checks.** Website: the framing check said
  eardrama.app "unreachable" (Ben: eardrama.org is his site; .app does
  not exist), and the editor had shown the "refuses" words for every
  answer; now each answer has the add-on's own words, and eardrama.org
  shows live on the stage. Interactive model: two controls set the same
  thing (a toggle of mine and the picker's radios): only the picker's
  now; its search styled; a chosen model's stage is a live preview
  (shared `preview()` with Website), and it names an untitled part.
  Still to check: Timer, a workbook with blocks, light theme at
  desktop, the Add a part menu, the add-on's Now list.
- **December 2, fields and stage size (Ben: unstyled text fields "in a
  few other places", "the preview window is extremely small", "How about
  height?").** One field style now covers every text box, select, and
  text area in the editor (lowest weight, the whiteboard untouched)
  instead of styling fields one by one; outcomes and choices are plain
  lines. The stage is on top at the editing area's full width with no
  cap from the window's height (measured: 772 x 483 in a 1144-wide
  window, 1152 x 720 at 1600), its fields and notes side by side beneath
  when wide; the rail is narrower (17.5rem). The side-by-side
  stage-and-fields layout from earlier was the cause of the small stage.
- **December 2, each kind at its own shape (Ben: "the whiteboard, the
  interactive models, and the other piecees of content that show as
  full width but far too short on height ... make sure that the content
  type matches the design for it. Obviously the "about this session"
  doesn't need an enormous preview.").** Draw together: a tall working
  board (the window's height below the header, at least 32rem). Website
  and Interactive model: a tall live page at 80 percent that can be
  scrolled and tried. Question, Propose and vote, Instructions, Timer:
  title cards at a stage shape, at most 56rem wide. Workbook: not a
  stage; its blocks beside a preview of each person's panel at a Meet
  panel's width, drawn with the add-on's own workbook pieces. About:
  no preview. Found: container queries measure inside the editing
  area's padding (about 750 of 864 pixels), so the 50rem breakpoints
  never applied; now 40rem. Seen at 1144 wide for each kind.
- **Slide import research done** (`research-slide-import.md`): .pptx as
  the one format, read in the browser (zip + DOMParser, nothing
  vendored); Google Slides chosen in Picker exported to .pptx under
  `drive.file`; Keynote exported to PowerPoint or PDF first; PDF as
  picture slides (port of the board's pdf.js path). Phases and Ben's
  questions in the note.
- **December 2, slide import phase 1 built and seen working.**
  `assets/pptx-import-lib.js` (the rules, 10 tests) and
  `assets/pptx-import.js` (the .pptx read in the browser: its own zip
  reader on DecompressionStream, DOMParser, slide order from
  presentation.xml, notes from each notes slide, the largest
  browser-showable picture uploaded to the person's Drive). Add a part
  has Import slides; an import becomes a new Slides part named for the
  file. Rules per Ben: titles word for word; up to four points stay;
  five to eight become a kinetic Blocks stack up slide shown one at a
  time; past eight and sub-points go to spoken words; notes are spoken
  words; hidden slides left out and counted; a kinetic slide's picture
  goes on a picture slide just before it (seen: a kinetic slide drew no
  slide-level picture). **Measured** with a hand-built test deck (cover,
  six points with notes and two pictures, ten points with a sub-point,
  a hidden slide): "4 slides imported; look at slides 3, 4 ... 1 hidden
  slide left out"; cover drawn in the Title layout; six points drawn as
  Blocks stack up with the notes as spoken words; the chart (not the
  tiny logo) uploaded and drawn on its own slide; items 9, 10 and the
  sub-point in spoken words. Keynote files are refused with the export
  instruction. Next: phase 2, Google Slides through Google's picker
  exported to .pptx (then this same reader).
- **December 2, slide import tested on other people's decks** (Ben: "please
  use someone else's rather than one of mine"). 17 public .pptx files from
  Apache POI's test data (conference talks, lectures, a LibreOffice export,
  a Keynote export, Japanese text, SmartArt, tables, grouped shapes), kept
  only in the session scratchpad. Counted what they hold: sub-points 41
  slides, tables 19, two columns 16, charts 11, numbered lists 7, links 3.
  Built (Ben: "If there are things ... we should be able to display (like
  tables) but that we don't currently support, let's build support for
  them!"): tables become table blocks, merged-cell tables close up (a banner
  row becomes the title, empty columns go); charts become chart slides from
  the numbers saved in the file (bars, line, pie; a chart beats a table of
  the same numbers); side-by-side boxes become Two columns; numbered lists
  of five or more become a path; links keep their address in the spoken
  words; a point over 25 words is spoken; a picture description that is
  only a file name is dropped; an older .ppt and a damaged file each say
  what to do. Sub-points stay spoken words, per Ben. **Found and fixed a
  renderer bug that was not about import:** a slide with words that ends on
  its picture (the editor's own Picture example) lost its points and
  swallowed the slide after it in the preview and on the stage;
  `SlidesLib.deck` now puts a notes line after such a picture. **Measured**:
  all 17 read (one is a broken zip and says so; SmartArt and grouped-shape
  files with no words give 0 slides, correctly); the LibreOffice deck
  imported through the real button shows its pie charts with the right
  numbers and its first slide's points beside its picture, preview and
  panel in step. Not yet: links on the slide itself, sub-points kept as
  indents, EMF/WMF pictures (browsers cannot draw them), a status while
  pictures upload (a 4-picture deck sat at "Reading" about 15 seconds).
- **December 2, import progress.** While a deck imports, the status line
  says which picture is going to Drive ("adding picture 2 to your Google
  Drive"). **Measured** with a public 23-slide security talk (3 pictures):
  the line counted 1, 2, 3, then "23 slides imported; look at slides 2, 3,
  4, 5, 9, ..." (14 of 23); its cover drew in the Title layout. Noted, not
  built: a list of 14 slide numbers is a lot to read in one line; marking
  those slides in the slide strip would say it better. Next: Google Slides
  through Google's picker, exported to .pptx and read by the same reader.
- **December 3, phase 2: Import from Google Slides.** Add a part has
  "Import from Google Slides": Google's picker (inside the page, no popup)
  shows Google Slides and PowerPoint files in Drive; choosing one grants
  this page that file (drive.file); Google Slides are exported as .pptx
  (`MyDrive.deckFile`; Drive's 10 MB export limit says to download instead)
  and read by the same importer. **Measured** with a public 2011
  conference deck uploaded to Ben's Drive as Google Slides ("(delete me)
  Import test, public conference deck"): picked in the real picker, "29
  slides imported" (the same count as the .pptx directly), six pictures
  to Drive with progress. Speaker notes survive Google's export (the
  export holds a notes part per slide; the source had 22 with notes).
  Rule found and fixed: a lone lead-in line over sub-points now keeps the
  first-level sub-points on the slide (that slide went from one line with
  ten reasons spoken to four reasons shown one at a time). Next: phase 3,
  PDF as picture slides.
- **December 3, phase 3: PDF as picture slides.** Import slides and the
  Google picker take PDFs; each page (at most 60) becomes a picture-only
  slide, described by the page's own text (cut near 300 letters), never
  words we write. pdf.js 3.11.174 from cdnjs, as the board loads it.
  **Measured** with a public 7 MB conference talk (VisIt, EGPGV 2011,
  Beamer): 53 pages imported through the real button; the title page
  and a figure page drawn sharp and full width, descriptions from the
  page text. One page at a time took about four minutes, so pages now
  render in order while up to four go to Drive at once, and the line says
  "page N of 53": with a stand-in one-second upload, 53 pages in 15
  seconds, at most four at once, in page order. Found, not built: a
  Beamer PDF is one page per build step ("4 / 37" in its footer, 53
  pages), so the part's minutes (one per slide) run high; each step still
  reveals in turn when stepping through.
- **December 3, design checks: light theme and the Drive picture.** Light
  theme at desktop width checked by eye on a question part (fields,
  choice control, notes) and a slides part: readable, the stage preview
  stays dark as the Meet stage is. The file's picture in Drive was a white
  card whose part list ran into its label; it is now drawn like the run of
  show (stage paper, the title at card size, the hour bar colored by kind
  of part, "13 parts, 174 minutes", the label), with minutes counted as the
  rail counts them. **Measured**: after one edit, Drive's own thumbnail
  link serves the new picture with 174 minutes, matching the rail. Seen
  again: a second "BW" presence on the test file, so this tab saved as a
  non-keeper (about 15 seconds to "Saved to Drive"); still unexplained.
  Left: the add-on's Now list with the new names, and a board set up
  ahead starting in a real call (both need a Meet call).
- **December 3, the second "BW", and who saves.** The other presence is a
  live connection named Ben Wilkoff (both of Ben's accounts carry that
  name) parked on "Round 3 title from B"; most likely the two-editor test's
  ben@learningischange.com tab, still open in another window and checking
  in. Not a ghost. It showed a real fault: that background tab was the
  keeper, Chrome slows background timers, so this tab's change waited for
  the 10-second backstop (about 15 seconds to Saved). Also found reading
  the code: a keeper's save notice cleared this tab's pending save even
  when it held a newer change. Now whoever makes a change saves it after
  3 seconds; the keeper's save of others' changes is a 10-second backstop;
  a save notice clears only the changes it covered (an edit counter).
  DECISIONS.md "Whoever changes a session saves it". **Measured** with the
  other tab still present: "Saved to Drive" 6.3 seconds from the start of
  typing (typing about 2 s, wait 3 s, save), and the text read back from
  the Drive file.
- **December 3, slides to look at, marked where they are.** An import no
  longer ends with "look at slides 2, 3, 4, 5, 9 ..." in a passing message:
  the Slides part keeps the list (`look`, slide index to plain words of
  why, saved in the file), the editor opens on the first, a dot marks each
  in the slide strip and in the slide grid (the strip is hidden below 1040
  px, which is the editor at most window sizes, so the grid matters), the
  slide counter carries a dot while any are left ("2 of 10, 5 slides to
  look at"), and a line above the slide says why ("Its smaller points are
  now spoken words."). A mark clears once its slide is opened and left;
  adding or removing slides clears them all. **Measured** with Apache
  POI's public layouts deck: "10 slides imported; 5 are marked to look
  at"; after a reload the marks were back, the grid showed dots on 2, 4,
  5, 7, 8; stepping off slide 2 left "4 slides to look at".
- **December 3, a real call from Run in Meet: two problems.** Run in Meet
  opened meet.google.com/new as benwilkoff@gmail.com and **joined at once
  with the camera and microphone on** (Ben's own room on camera for about
  15 seconds, alone in the call; both turned off, call left). /new skips
  Meet's green room, so the person never chooses camera and microphone
  before joining. Next: research a way into a call that shows the green
  room (a meeting made first, then its own address, which does show it):
  Meet REST spaces.create (check its scope's classification) or a
  Calendar event's Meet link. Second: in the add-on, the session just run
  was not listed first, because that list needs Drive, and Show my Drive
  sessions opens Google's sign-in as a popup that lands outside the
  automation's tabs (possibly left on Ben's screen). The Now list with
  the new names and a board set up ahead in a real call are still not
  checked. Also seen: a tl;dv badge in the call, so Ben's tl;dv may have
  recorded those seconds.
- **December 3, Run in Meet, two ways in (Ben's decision).** Run in Meet
  is now a menu: Start a new call (says the camera and microphone come
  on) or Use a call I already have (paste a link or code; the call's own
  address shows Meet's preview). **Measured**: the menu drawn under the
  button; a pasted `https://meet.google.com/ABC-defg-hij?pli=1` opened
  `https://meet.google.com/abc-defg-hij?authuser=…` and closed the menu;
  "not a link" got "Paste a Meet link, like meet.google.com/abc-defg-hij".
  The right way (Ben: "solve for it the right way (sensitive
  permission)"): create the meeting with the Meet API (`spaces.create`,
  Sensitive scope `meetings.space.created`; Meet API already enabled),
  then open its address. Plan and the verification text are in
  `research-run-in-meet.md`. Next: build that path behind `HUB.meetCreate`
  (off) and test it with Ben's account.
- **December 3, the Meet API path works (behind its switch).** Run in
  Meet, Start a new call, with `hs-meet-create` on in the test Chrome:
  to Google for the one Meet permission (kept with the Drive grant),
  Google's "hasn't verified this app" screen (Ben approved going past it
  for testing on benwilkoff@gmail.com), a consent screen naming only "Create,
  edit, and see information about your Google Meet conferences created by
  the app", back to the file, "Your call is ready." with Join your new
  call (meet.google.com/oho-vvac-fib, made by `spaces.create`). **Measured**:
  that call's address opened Meet's "Ready to join?" preview with
  camera and microphone controls, not a joined call. Not joined; tab
  closed. Notes: the switch stays off for everyone until Google verifies
  the scope (text in `research-run-in-meet.md`); Back to safety on Google's
  warning lands on a Google help page, not back here (testers only); the
  join link opens with noopener, outside the automation's tab group, so a
  preview tab may have been left in Ben's window. Ben can remove the test
  grant at myaccount.google.com/permissions.
- **December 3, Beamer minutes, and where the loop stops.** A PDF's
  minutes count a run of build steps once (a page whose words all appear
  on the next). **Measured** on the public Beamer talk: 53 pages, 42
  minutes (its footer says 37 slides; steps that change words count on
  their own). **Loop stopped here: what is left waits on Ben.**
  1. The New menu: publish the Marketplace listing with the Drive app
     (on hold by Ben's choice until polishing is done).
  2. Google's sensitive-scope verification for `meetings.space.created`
     (text in `research-run-in-meet.md`), then turn `HUB.meetCreate` on.
  3. Checks inside a real Meet call that need Google's sign-in popup
     there: the add-on's Now list with the new names, a board set up
     ahead starting that way, the run session listed first.
  4. Cleanup in Ben's benwilkoff@gmail.com Drive: "Drive type test, two
     editors (delete me)", "Untitled session", "(delete me) Import test,
     public conference deck" (Google Slides), and the imported test
     pictures in the Human Shaped sessions folder (Slide N ..., Page N of
     ccl_talk ...); the test Meet grant at myaccount.google.com/permissions
     if wanted.
  Not built, noted: links on the slide itself, sub-points kept as
  indents, EMF/WMF pictures.
- **December 2 (late), the listing and the Meet scope submitted (Ben:
  "I think you can move forward with all of that, with the possible
  exception of the cleanup.").** Privacy page gained "Sessions in your
  Google Drive" (drive.file, drive.install, the relay, pictures shared by
  link, meetings.space.created) and the Meet paragraph no longer says the
  add-on asks for no permissions. **Listing:** App Configuration draft
  unchanged (Drive app ticked; scopes email, profile, drive.file,
  drive.install; the Meet scope left out on purpose so the listing does
  not wait on sensitive-scope review, since it is asked for only at Run
  in Meet); store listing gained Ben's approved line ("In Google Drive™,
  New, More, Human Shaped Session makes a session as a file ...") and a
  sixth screenshot, `tools/meet-addon/listing/2026-12-02/6-session-in-drive.png`
  (a new sample session "Feedback that helps" in benwilkoff@gmail.com's
  Drive); **Submit for review** pressed, the console reads "The draft is
  in review and can't be edited." **Meet scope:** added on Data Access
  with its justification and the demo video https://youtu.be/ml2ApAz335A
  (unlisted, 2:31; title cards, the editor, Run in Meet, Google's
  unverified screen and consent, "Your call is ready", Meet's preview
  with camera and microphone turned off; the account chooser cut and the
  camera image blacked out; source and build in
  `~/.humanshaped/meet-scope-video/`); Verification Center questionnaire
  all No, both acknowledgements ticked, submitted: "Your app's data
  access is under review." For the video the test grant was revoked
  and granted again on camera, so benwilkoff@gmail.com holds the Meet
  scope again. When Google approves: set `HUB.meetCreate` true.
- **December 2 (late), the in-call checks pass.** In meet.google.com/bsq-fnrk-nxh
  (the call spaces.create made for the video), as benwilkoff@gmail.com,
  camera and microphone off, alone: Run in Meet, Use a call I already
  have, marked "Feedback that helps" as run; Human Shaped from Meet's
  Add-ons; Show my Drive sessions opened Google's account chooser as its
  own window (chosen on screen with cliclick, then it closed itself).
  **Measured:** Your sessions lists "Feedback that helps, Ready to run"
  first (then "Drive type test ...", "Untitled session", "Base Rates and
  Regression"); running it shows the Now list as Slides, Website,
  Question, Draw together with each part's title; the Draw together part
  put on the stage opens the board with the "What we noticed" text set
  up ahead in the editor. Activity stopped, call left, the stray Google
  sign-in window from earlier closed. Seen, not chased: with the last
  part on the stage the panel's main button read "Start the slides".
  **What still waits on Ben:** Google's two reviews (listing; scope),
  then `HUB.meetCreate` on; cleanup of test files (now also "Feedback
  that helps", which the listing screenshot shows, so keep it until the
  listing is approved).
- **December 3, "the add-on got re-reviewed and approved" checked (Ben:
  "Can you see about getting the New Session document working inside of
  Google Drive?").** The 14:22 UTC email from gwm-review ("Re-Review ...
  completed successfully") is the same wording as Dec 1's, and is about
  the version already published: the public listing still reads
  "Listing updated: November 30, 2026" without the Drive line, and the
  Store Listing tab still says "The draft is in review and can't be
  edited." So the Drive app version (Dec 2) is still with Google.
  **Measured anyway:** New > More in benwilkoff@gmail.com's Drive has no
  Human Shaped Session; Drive UI Integration settings intact (Open and
  New URL `https://humanshaped.org/plan/`, MIME
  `application/vnd.humanshaped.session+json`, extension `humanshaped`,
  Creating files on, document name "Human Shaped Session", automatic
  consent screen off); `apps.get` still `supportsCreate: false`, no
  create or open address. Disconnected Human Shaped in Drive's Manage
  apps (hidden app data kept) and granted drive.file + drive.install
  again on a fresh consent screen: `apps.get` unchanged, as expected
  while the listing waits. The disconnect also removed the test grant of
  meetings.space.created (Run in Meet asks again when needed).
  **Fixed (dccad729):** after that disconnect, Connect to Google Drive
  still said "connected" from the token kept for the tab; it now asks
  Google's tokeninfo first and forgets a revoked token (checked live with
  a bad token). **Next, when the Dec 2 draft is approved:** apps.get
  should show `supportsCreate: true`; if it does not within an hour,
  ask for drive.install again with `prompt=consent` (never Disconnect:
  see below), then look at New > More.
  **Lesson, measured the hard way:** Disconnect from Drive in Manage apps
  also takes away every per-file grant drive.file had (files the app made
  or was given). Afterwards Human Shaped saw none of Ben's sessions ("No
  sessions in your Drive yet"), nor its "Human Shaped sessions" folder,
  which would have made a second folder on the next save. Restored by
  choosing the four sessions and the folder in Google's picker
  (multi-select); `files.list` then returned them all again. Any Drive
  user who disconnects loses the app's view of their sessions the same
  way; choosing them in the picker brings them back.
- **December 3, the New menu works.** Correction to the entry above: the
  Dec 3 email WAS the Drive app version; the public listing reads
  "Listing updated: December 2, 2026" with Drive and Meet under Works
  with (the first look hit an older page). The earlier Disconnect had
  also uninstalled Human Shaped for benwilkoff@gmail.com (Meet's Add-ons
  listed only ACR Helper; the listing said Install), so it was installed
  again from the Marketplace ("added to your Drive and Meet sidebar").
  **Seen:** Drive, New, More lists "Human Shaped" with its icon (Drive
  shows the app's name; the Document name field is no longer used);
  choosing it opened `/plan/` on a new, saved session with no extra
  sign-in ("(delete me) New menu test", in Ben's Drive). Then a real call
  (sut-zacf-kue, camera and microphone off, diagnostics on, no errors):
  the add-on listed the Drive sessions, Base Rates and Regression ran
  start to finish with an attendee on humanshaped.org/room (no account):
  The Positive Test as each person's own copy, the question, Praise or
  Yell? shared (attendee's step 2 and Luck's share 90% appeared on the
  host's stage, now at v4 through the new Worker copy), One word with
  results, the workbook in everyone's panel, the closing slides. Found
  and fixed in that run: the panel heading kept a deck's first slide
  title through later parts (318a49eb; fixed, not yet seen in a call).
- **December 3, straight into the session, Before the session, and a
  first-time tour** (Ben: "go directly into the session"; "I'm not sure
  where that information will show up"; "You should be able to create a
  calendar event with the info inside of it"; "an onboarding ... only on
  the first time you build a Human Shaped session"). 9df50639, d0f7488b;
  rooms Worker deployed. **Seen in real Chrome:** Drive New opened the
  editor on the new session with no button page; the five tour callouts
  (run of show, Add a part, Before the session, Share, Run in Meet), then
  never again (`hs-plan-tour-1`), the compass replays them; Before the
  session's invitation updates as you type, and Create a calendar event
  opened Google Calendar's own event page on the Ben Gmail calendar with
  the title, outcomes, what to do before, how to join, and Google Meet
  added by itself (closed without saving). **In a real call**
  (nff-bssx-cag): the welcome showed "In this session, you will be able
  to" with the outcome. Found and fixed there: a session whose parts were
  all dropped started with the previous session's slides (kept in the
  browser); choosing a session now clears them and names the room for it.
  Test files: "(delete me) Invitation test" and "(delete me) New menu test".
- **December 3, Run in Meet that just works** (Ben: "We need to figure out
  an actual pathway to launch the activity directly ... it has to 'just
  work'"). Research again (and Meet's own client code read): no link, API,
  Calendar field, or SDK call opens a call with an add-on running; one
  action in the call is Google's. Built around it (b1f20bd2, aef456cb,
  bf0240e5): Run in Meet opens a small guide window at the right of the
  screen; its button opens Meet in the rest of the screen (each click may
  open one window; a floating Picture-in-Picture guide was tried and sat
  over Meet's own Activities button, and a page cannot move it). With the
  call's code known (pasted, or made through the Meet API once Google
  verifies it), the session waits in that call's room (rooms Worker
  `/room/<code>/ready`, kept until started, at most six hours) and the
  first panel to open there starts it with nothing to choose. The guide
  says Join now, Activities, Add-ons then Human Shaped, and switches to
  "It is running on everyone's main stage." **Seen in real calls
  (syc-ychq-zhw, xra-biob-rwf, xae-zzgz-azf):** Base Rates and Regression
  started by itself the moment Human Shaped opened, welcome on the stage,
  no Drive sign-in in Meet, and the guide said it was running. Until the
  Meet permission is verified, Start a new call uses Meet's own new call,
  whose code we cannot know, so its guide adds Show my Drive sessions.
- **December 3, one panel everywhere** (Ben: "Why does this look so much
  different than when I'm running a cohort session?" and "updates ...
  applied across all surfaces"). The open room (Drive sessions, calls
  without a cohort) now uses PanelFrame's own tabs: Session (this part,
  the plan, the slides), Tools, People; attendees one view. A test fails
  if any panel brings its own tabs (`tools/test/one-panel.test.mjs`,
  negative control run). Found in a call and fixed (035128b8): Session
  drew empty (a helper hidden by each view's own `pane`). Next step, in
  ADDON-DESIGN.md: one set of parts for both panels.
- **December 3, Drive document icon** (Ben: "make sure that the Human
  Shaped logo shows up when you are looking at a human shaped session file
  in Google Drive"). Drive UI Integration's Document Icon set from
  `tools/drive-app/icons` (16 to 256): "Submit success", preview shows it.
  Google: icons can take up to 24 hours to appear.
- **December 9, the document icon, checked six days on** (Ben asked whether the .humanshaped files show the logo in Drive).
  - **Drive's list and grid:** every .humanshaped file still shows Drive's plain blue file icon.
  - **Drive's record of the app** (`apps.get` as benwilkoff@gmail.com) does carry the icons: application, document, and documentShared, 10 to 256. So the submission took.
  - **Drive's file list doesn't use them** for a file type with its own content, which matches the December 2 finding that only shortcut files wear an app's icon.
  - **What does carry the brand:** each save's thumbnail (title, part bars, "Human Shaped session"), seen in grid view. It has no logo mark yet.
- **December 9, the mark on the preview picture** (Ben: "Add the logo the the preview, but I'd also really like you to research how to get the icon to show correctly for each file"). Each save's picture now draws the site's mark (favicon.svg, 44px) beside "Human Shaped session" (`thumbnail-with-mark.png`). Files pick it up on their next save. The per-file icon research is in `research-file-icons.md` (in progress).
- **December 9, why the file icon can't show** (`research-file-icons.md`, checked by hand):
  - **Google's own guide** (enable-sdk, fetched today) says: "Document icons are deprecated. Your application icon appears next to shortcut and third-party shortcut files. A set of standard icons is used for other file types."
  - **Drive's file icon** comes from one table keyed only by file type, at drive-thirdparty.googleusercontent.com/<size>/type/<mime>. Our type's 64px image is byte for byte the same as a made-up type's (MD5 94789c73…). draw.io's type has its own.
  - So nothing we set (installs, the Document Icon, file fields) changes it. Real .humanshaped files keep Drive's standard icon.
  - The preview picture with the mark (every save, `contentHints`) is the branded surface.
  - Left for Ben: whether to ask Google, through its public issue tracker, to use a Marketplace app's icon for its own file type.
