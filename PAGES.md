# The pages of humanshaped.org

This is binding (DECISIONS.md, "Each kind of content has its own page" and
"Every page says what it is, whose view it is, and what it is for"). Before
adding a page, a section, or a form, find its row here. If no row fits,
change this file first, then the page.

Ben, October 21, 2026: "I want every function you do within humanshaped.org
to feel natural and to not conflict with any other function you might
attempt. If this is going to be a robust platform for learning, it needs to
act like one as you attempt to navigate it. You should never question what
your role is, what the content is that you are looking at, or what
functionality is possible from the page you are on."

## The rules

1. **One page, one kind of thing.** A list page lists, and each thing in it
   opens at its own address. Nothing unfolds under a list.
2. **Making or changing something is its own page**, and saving lands on
   the thing made. A form never appears on a page that is about something
   else.
3. **One home for each thing.** Other pages show a row that links there,
   never a second copy of the thing or of its tools.
4. **The heading names the thing** (the cohort's name, the poll's title),
   and a crumb leads back to the list it belongs to.
5. **The interface shows whose view it is, not a sentence.** Where a
   leader and a learner could both open the same thing, the row of links
   holds both views and marks the one you are on. Tools for a role you do
   not hold are not shown.
6. **Actions sit on the page of the thing they act on.** A queue page
   answers what is in it; the overview only counts it and links there.
7. **Moved pages keep their old addresses**, which forward to the new ones.

## Sessions in Google Meet (`/meet/`, December 4, 2026)

Ben, December 4, 2026: "Using your own call is the right call to action at
the end of a session. It should link to either the plan page or a newly
developed marketing page for the add-on. and session building on the
human-shaped site." And: "If we need to consolidate multiple pages, so that it
feels cohesive on the site, please do so. But only if you are actually
designing the page and not just smashing the different pages together."

- **Route: `/meet/`, not a new address.** The add-on already had one page
  about it, and rule 3 (one home for each thing) rules out a second page
  about the same add-on for a different reader. `/meet/` is the address the
  stage's and the room page's Use it in your own call already pointed to,
  that the site's own setup steps and the leader's guide link to
  (`/meet/#add`), and that reads plainly in a shared link.
- **Title: Sessions in Google Meet.** It names the thing the reader came for
  in the site's own unit, the session (Build a session, Run in Meet, the run
  of show), and the place it happens. Plain words, no slogan, no third
  metaphor, and no "add-on" in the title, since the page is as much about
  building a session as installing anything.
- **Consolidated, by design.** The old `/meet/` opened on a cohort ("A cohort
  meets once a week") and carried strangers in one section halfway down; a
  teacher arriving from someone else's call met the wrong page first. The new
  page is written from that reader's questions in order (what happens in a
  call, how a session is built, how it runs, breakouts, what it costs, what it
  never does, how to start), and a cohort's learner is one section of it
  (#cohort) with its own next step. The old page's add-and-open steps became
  the closing band (#add, the anchor the setup steps use); its account of
  what is kept in a cohort's session moved into #cohort; its "you don't need a
  cohort" section is the whole page now; and its GitHub talk is gone, since
  open rooms no longer show it (ADDON-DESIGN.md, Words for the session in the
  call, rule 8). `#never` keeps its name; `#session`, `#why`, and `#anyone`
  land at the top of the page.
- **Kept apart, each with its own job:** `/meet/before/` (a learner's
  five-minute check before a first session, linked from #cohort, the setup
  steps, and the calendar invitation), `/meet/built/` (the story of building
  it, shared after demos, linked at the foot), `/plan/` (the tool itself, with
  no site chrome), and `/support/` (help). Folding any of them in would only
  have pasted them.
- **The end words:** Use it in your own call, on an open room's closing stage,
  on a guest's panel once the session has ended, and on `/room/`, goes to
  `/meet/` (`PanelWords` `endHref`). *Check: `tools/test/panel-words.test.mjs`.*

## Live presentation (`/live-presentation/`, December 13, 2026)

Ben, December 13, 2026: "Do as many rounds of the loop as you need in order to fully implement the vision of this third type of presentation." The three types are Google Meet, Zoom, and Live presentation (a room with a projector, phones joined by a QR code and four characters, and a leader who can hold the controls on their own phone).

- **Route: `/live-presentation/`.** `/live/` already forwards to `/session/`, and rule 7 keeps it there. The new name is the one the Plan page's button uses.
- **Status: draft, unlisted.** The page carries `noindex`, is not in the sitemap, and is linked from no page (the navigation, the home page, and `/meet/` included) until the owner has reviewed the copy. Adding a link is a second change, made after his answer.
- **One page, one reader.** A leader deciding whether to try it. It shows the three pieces with pictures of the real pages (`tools/live-presentation-shots.mjs` draws them in headless Chrome against a local copy of the rooms Worker), so no picture is drawn by hand. *Check: `tools/test/live-presentation-page.test.mjs`.*

## The signed-in platform

Ben, October 22, 2026: "Start with the user who is logged in. What do they
need to see? How should it be organized?" and "the people inside of the
system are either Learners or Leaders. They can be both."

From research/notes/navigation-and-wayfinding-notes.md: Google Classroom's
and Canvas's pattern, one structure for everyone, with items added for the
role you hold and the role named on the page, never a switcher.

- **Two roles, named everywhere the same way.** A person is a **learner**
  in a cohort they are in and a **leader** of a cohort they lead, and can
  be both. Admin, approving leaders, and signing credentials are rights on
  top, shown only to those who hold them. The words are in DESIGN-KIT.md's
  lexicon.
- **The sidebar** (`site.js`) is the same for everyone, in this order, each
  item an icon and a name:
  1. **Home**
  2. **Learning**: each cohort you are in
  3. **Leading** (leaders): Overview (`/teach/`: what waits for you and every
     cohort you lead), each cohort you lead, then Feedback, Polls,
     Surveys, Requests to lead (approvers), Signing (signers), and the
     Leader's guide
  4. **Exchanges**, then **Admin** (admins)
  5. Below a rule, quieter, in the menu's order and names: Principles, Method, Cohorts, Sessions, Apps, Events
  From 64rem it collapses to its icons (the choice is the browser's own);
  below 64rem it is a drawer behind Menu. The current item is marked by
  weight and a tint.
- **Home** answers what needs you now: Coming up, Waiting for you, then
  Learning and Leading (everyone sees both, so asking to lead is always in
  view), then Your work. Nothing on it repeats a sidebar place. Waiting for
  you is counts by kind, except a learner's reply to a leader's feedback,
  which is one row per reply (who, on what, and Read it, which opens the
  note on that session's After) until the leader who wrote the note opens it.
  A leader's "Poll for a time" row is only the first undated session of each
  cohort and carries a quiet Set aside, with Undo for a few seconds (Ben,
  December 16, 2026: "There doesn't seem to be a way to delete them"); rows
  that are a duty to another person never do.
- **One cohort, one page, eight sections** (`/cohort/?c=`, `assets/cohort-nav.js`),
  the same for everyone and in the same order: **This week**, **Sessions**,
  **Conversation**, **Try my app**, **Files**, **Exchanges**, **People**, then **Your work** for
  learners or **Settings** for leaders. A leader's tools sit inside the
  shared sections, never in sections of their own (Ben, October 22, 2026:
  "It seems like we can do some simplification on these pages too"):
  - This week: while the cohort is being set up, its setup steps; what is
    waiting for the leader. Until the first session ends, Getting ready for
    a learner and Ready for the first session for a leader (COHORT-DESIGN.md,
    rule 7).
  - Sessions: every session, the prep session and each week's in a weekly
    cohort or Session 1 onward in one with sessions you set, each row opening that
    session's own page (`/session/?c=&s=`), where its plan is read and,
    by its leaders, changed; for leaders, making the sessions, the
    question bank, and each past session's follow-up.
  - Conversation: the cohort repository's Discussions, and Watch on
    GitHub; for leaders, the button that makes the repository, right
    there.
  - Try my app: the cohort's one board (JOURNEYS.md, decision 3). A learner asks
    for their app to be tried on a device they do not have; someone takes
    it and marks it tried with what they saw.
  - Files: what the cohort shares, kept in its repository by folder
    (Resources, then each week, or each session in a cohort with sessions you set), added as the person (Ben, October 22,
    2026: "any shared resource or file should be stored on github within
    the cohort repository").
  - People: everyone in their groups of three, each with their app; for
    leaders, each learner's role on GitHub (Read, Triage, Write, or
    Maintain), adding leaders, making groups, and recording credentials.
    A leader can remove a learner from a row's Remove, after a confirm that
    names the person: they leave the cohort, what they shared there goes,
    their answers stay, and they can join again with the invitation link
    (Ben, December 14, 2026: "I don't see the ability for a leader to
    remove a learner from a cohort nor the ability for a learner to remove
    themselves from a cohort."). A learner's own row, marked You, carries
    Leave this cohort, with the same kind of confirm; the account page's
    Leave does the same thing.
  - Your work: for a learner, Feedback first, one list of everything
    said to them wherever it lives (a leader's note, feedback on what
    they shared or on one of their moments in a session, issues in the cohort's repository that mention them,
    and their app's issues), each saying who can see it.
  - Settings: the cohort's details, status, and calls.
  Under the cohort's name a tag says Leader or Learner. Every section works
  before the cohort has sessions, people, or a conversation: it says what
  is missing and, for a leader, offers the step that fills it.
- **Breadcrumbs** say where a page sits and end at the parent; a page the
  sidebar names has none. A page never has both a breadcrumb and a back
  link. Nothing stacks two rows of links.
- **No role switcher, and no explaining.** What you can do is the set of
  links and buttons in front of you.

## Everyone

| Page | What it is | What you can do there |
|---|---|---|
| `/` (signed out) | What Human Shaped is | Read, go to cohorts, apps, events |
| `/about/`, `/principles/`, `/path/…`, `/stuck/…` | Reading | Read |
| `/cohorts/` | Open cohorts that are listed, and what a week asks; a cohort joined by its leader's invitation link is never here | Choose one to join |
| `/meet/` | Sessions in Google Meet: the add-on and building a session, for anyone who meets it (a guest pressing Use it in your own call at the end of someone's session, a Marketplace visitor, a cohort's learner): what happens in a call, building a session, running it, breakout rooms, what it costs, what it never does, in a cohort (#cohort), and the first session (#add) | Build a session (`/plan/`), Get the add-on (the Marketplace); a learner goes on to `/meet/before/` |
| `/meet/before/` | Trying the add-on in a call of your own before a first session, and the move that brings the stage back | Start a call of your own |
| `/meet/built/` | How the add-on was built with an agent, a Course Builder course running in Meet, and the template and skills to take away (shared after demos) | Open the template |
| `/room/` and `/room/?<code>` | Anyone in the call whose Meet cannot run the add-on (a phone) or who has not installed it; in a room (no call), everyone on their own phone, and the leader's controller | With no code: the call's code, typed or pasted however it comes, or a room's four characters (K7M2) or an old six digits. With a code: the main stage and the open room's panel together, side by side on a wide screen, the stage over the panel on a phone (scaled down whole, growing on its own for drawing or a website, Larger stage by hand); a name first, answering every question kind including an order, workbooks with Keep a copy as a download, breakout links, reactions and stances, drawing together. In a room (`/room/?<short code>`, or `&in=room`): the panel alone, phone-first, one connection, with See the stage here as a choice; a name is seen by the leader only. Whoever holds the room's host key (`#lead=<key>` in the address, kept in that browser) has the host's panel, and so does a phone paired from it (`#pair=<token>`, one use, 90 seconds, taken out of the address bar), the role shown by the interface |
| `/stage/?<code>` | The main stage for a projector or a shared screen in a room, full screen, no call (opened by the leader) | Shows what the leader puts up; the welcome shows the room's four characters in two pairs and a code to scan, large. No name, reactions, stances, or propose form, and it is never counted as a person, an open tab, an answer, or a member of a group. Takes the short code too; never holds the host key or a pairing token |
| `/practice/weigh/` | **Practice, unlisted, for Ben to try** (noindex; linked from no page, left out of the sitemap, and used by no session). One learner weighing one feature: their reasons for it and against it, how heavy each is to them, on a balance they can load by hand or from the list under it. Kept in this browser until they clear it | Add a reason, weigh it, put it on a side, copy the words |
| `/live-presentation/` | **Draft, unlisted, awaiting the owner's review** (noindex; linked from no page and left out of the sitemap until Ben has read the copy). A leader meeting Live presentation, the third way to run a session beside Meet and Zoom: what it is, its three pieces shown as the real projector, phone, and controls pages, what people do, what is kept and by whom, how to start, what it needs | Read; Build a session |
| `/apps/`, `/apps/app/?…` | Apps built this way; one app | Read, open the app |
| `/events/`, `/start/…` | Events; kits for running one | Read, add an event |
| `/showcase/?c=` | One cohort's public showing | Read, come to it |
| `/press/` | Facts for someone writing about Human Shaped: what it is, its facts, screenshots, icon, and Ben's words once he writes them (`tools/press_page.py` builds it from `press/`) | Read; save the icon |
| `/credential/?id=` | One credential | Check it |
| `/times/#<link>` | One poll, for the person answering. A session's poll (dates, not weekdays) opened by someone signed in shows the account chip and the Named badge, takes no name or email, and keeps their one answer by account; signed out, the page is as it always was | Answer, change or take back an answer; join the cohort if invited |
| `/survey/?s=` | One end-of-cohort survey, for the person answering (signed in, a member of its cohort); until they answer or it closes, it is in their Waiting for you and on the cohort's This week | Answer it; change your answers until it closes; choose whether your leader may follow up; once it closes, read What will change |
| `/teach/guide/` | The leader's guide: each step of leading a cohort, named as the platform names it | Read |
| `/teach/guide/course/`, `/teach/guide/weeks/`, `/teach/guide/week-N/` | The course, and each session's guide, from the template | Read |

## A learner

| Page | What it is | What you can do there |
|---|---|---|
| `/` | Your home | Follow a row to the thing |
| `/account/` | Your account, shown by the account chip (picture, name, address, Switch account); the same chip heads the join card, a cohort's pages, and the Meet panel | How you sign in (Google first, GitHub when you want it), add a Google account or GitHub, combine another account with this one (behind Combine with another account), how leaders reach you, your data, sign out, delete; confirm joining one cohort (`?join=`, with `&k=` for an invitation link) |
| `/cohort/?c=` | One cohort: This week, Sessions, Conversation, Try my app, Files, Exchanges, People, and Your work (learners) or Settings (leaders) | Read the week, join a session, bring something back, keep your app; a leader sets it up and runs it from the same sections; its maker (or an admin) deletes it at the foot of Settings; in Settings a leader sets who can join (People with the link, or Anyone, from the cohorts page), copies the invitation link (Copy the invitation link), and may suggest an account (a mark only, nothing blocks) |
| `/session/?c=&s=` | One session: its time, its call, what to bring, its workbooks, readings, words before it, and what it practices, the plan, what comes after, each learner's moments with the feedback on them (SESSION-DESIGN.md), and afterward the recording (JOURNEYS.md, S1); `/live/` forwards here | Join the call and read the plan; a leader changes the plan, adds a survey on After, runs it in the add-on inside Meet (or makes a Drive copy for Zoom and a Live presentation), and writes feedback on a learner's moment, and deletes a session of a cohort of their own shape; a learner replies to it once |
| `/board/save/` | The window the board opens in Meet to save or copy | Save it, copy it |
| `/board/?c=`, `/card/?c=` | A session's board; its card | Draw; show the card |
| `/exchange/#<link>` | One exchange | Watch, add a video |
| `/exchanges/` | Your exchanges | Open one, start one |
| `/exchange/new/` (`?c=` for a cohort) | Starting an exchange | Record the opening video and start it |
| `/apps/mine/` | Your own app, outside a cohort | Add or change it, show it on the apps page, take it off |

**Signing in returns you.** Every page gate and the header's Sign in go to `/account/?next=<path, query, and hash>`, and the sign-in comes back there. `/account/` accepts only a path on this site (one leading `/`); anything else lands on Home. Joining a cohort and Meet's sign-in windows are unchanged.

## A leader

| Page | What it is | What you can do there |
|---|---|---|
| `/teach/` | Leading: what waits for you and every cohort you lead; for anyone else, asking to lead | Follow a row; plan a cohort |
| `/teach/new/` | Planning a new cohort. Your own course is five questions (name, who it is for, how it meets, when the first session is with Not decided yet as the default, who can join with People with the link as the default and an optional Suggested account); the Human Shaped course keeps its eight | Fill it in; Make the cohort saves it open, unlisted unless the leader chose the cohorts page, with Session 1 undated or dated as chosen, and opens its This week |
| `/teach/import/` | Bringing in a course from Course Builder | Paste an export link; when the course arrives, open the draft cohort it made. Bring in the workbooks fills each waiting workbook from the workbooks file |
| `/teach/workbook/?w=<id>` | One workbook, for its leaders | Its title, who answers it (each person or each breakout room), its blocks (words, a question, choices, a table, a link to hand in) with pictures, what people see, and Delete. Started from Add a workbook on a session's Before |
| `/plan/` | Anyone with a Google account, no account here; opened from Google Drive (New, or a .humanshaped file) or directly. Its own tool with no site chrome (PLAN-DESIGN.md) | Start a session or open one (your Drive, a pasted Drive link, one shared with you); build its run of show and About this session; share it in Drive; Run in Meet, Run in Zoom, or Live presentation (a code and host key made in this browser, the projector in its own window to drag to the screen, the leader's controls in another) |
| `/board/room/` | Framed by each person's main stage in an open room, never opened directly | Drawing together: an Excalidraw canvas with no account; strokes go through the call's room and are erased when it ends; save as a picture or file from the menu |
| `/teach/cohort/?c=` | Forwards to the cohort's page, `/cohort/?c=` | |
| `/teach/cohort/edit/?c=` | That cohort's details | Change them; saving returns to the cohort |
| `/teach/feedback/` | What your cohorts are waiting on you for | Answer each |
| `/teach/requests/` | Requests to lead (approvers only) | Approve or decline |
| `/teach/signing/` | Credentials waiting to be signed (signers only) | Sign and attach |
| `/teach/times/` | Your polls | Open one, make one |
| `/teach/times/new/`, `/teach/times/new/?s=` | Making a poll; with `?s=<session id>`, the poll for one session, with its title, zone, and minutes filled in, the next two weeks offered, and the leader's usual parts of the day | Fill it in; saving opens the poll |
| `/teach/times/poll/?p=` | One poll; a session's poll has Use this time on each of its five best times instead of Make it a cohort, and choosing one dates the session and sends its calendar invitation | Share it, mark your times, read the answers, make it a cohort or use a time, delete it |
| `/teach/surveys/` | Your surveys; a closed survey without What will change is a row in `/teach/`'s Waiting for you | Open one, make one |
| `/teach/clean-up/` | Everything you lead that you may delete, things marked (delete me) first; a queue, it holds none of them | Select (or Select all marked (delete me)), then Delete selected; one confirm counts what goes and says it cannot be undone; each row then says Deleted or why not |
| `/teach/surveys/new/?c=`, `/teach/surveys/new/?s=` | Making a survey for a cohort, its own at the end; with `?s=<session id>`, a survey about one session, reached only from that session's page (Add a survey, for its leaders) and never offered or added by itself | Start from the questions for any cohort, write this cohort's own; saving opens the survey |
| `/teach/surveys/survey/?s=` | One survey | Change its questions until it is sent, send it, see how many have answered, read the answers once three have, write what will change, delete it |

## An admin

| Page | What it is | What you can do there |
|---|---|---|
| `/admin/` | Roles: everyone, with the roles and rights they hold, and the latest changes | Find someone, narrow by role, open them |
| `/admin/person/?u=` | One person | Give or take each right (leader, approves leaders, signs credentials, admin), with a note for the log; see their cohorts and the changes to their rights |

`/admin/people/` and `/admin/changes/` forward to `/admin/`. Who leads and
who is in one cohort is changed in that cohort's People.

## Not yet true

Each line is work to do; remove it when the page matches its row.

- Most pages still explain themselves in sentences; the audit in
  research/notes/audit-2026-10-21/ lists each one and the component
  (DESIGN-KIT.md, `assets/ui.js`) that replaces it.
- The MCP server's words still say teacher and student in places.
- `/meet/#breakouts` shows a room's panel where the breakout demo video belongs; put the video there when it is made.
