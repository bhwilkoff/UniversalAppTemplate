# Zoom parity matrix

One row per thing a Human Shaped Session does today in Google Meet (Z1,
December 10, 2026). The Zoom columns are filled in Z4 from Z2's research;
until then they read "to map".

**What Meet itself gives us is small.** A code search of the site
(December 10, 2026) finds the Meet Add-ons SDK used for only these calls:
`createAddonSession`, `createSidePanelClient`, `createMainStageClient`,
`startActivity` / `endActivity`, `loadSidePanel`, `getMeetingInfo`,
`notifyMainStage` / `notifySidePanel`, and `frameToFrameMessage`. Everything
live between people (answers, reveals, the board, video sync, room state)
rides our own channels: Supabase realtime (`broadcast`, `postgres_changes`)
and the Cloudflare Workers `rooms`, `session-relay`, and `video-relay`. The
Meet REST API makes the breakout calls (`spaces`) and reads who came,
recordings, and transcripts (`conferenceRecords`). Google Drive holds the
session file and recordings; Google Calendar holds cohort events.

So the platform seam is narrow: **a panel frame, a stage frame everyone
sees, a message between the two, who is in the call and their role, and
calls the panel can make or read.** Most of each row below is our own code
and should carry to Zoom unchanged if Zoom gives us those five things.

Legend for the Meet column: **SDK** = Meet Add-ons SDK, **REST** = Meet REST
API, **Ours** = our own realtime and Workers (platform-free), **Drive** /
**Cal** = Google Drive / Calendar.

Status values for Zoom (Z4): **same**, **partial** (what is lost), **not
possible** (documented or measured reason), **Zoom-only** (new).

## 1. Getting into the call

| # | Feature | What it does | Meet rests on | Zoom |
|---|---|---|---|---|
| 1.1 | Panel in the call | Leader and learner each get the side panel inside the call | SDK side panel | to map |
| 1.2 | Roles | Leader view vs learner view, from the cohort's roles or the session file's editors | Ours + Google sign-in | to map |
| 1.3 | Start the stage for everyone | The leader opens the main stage; everyone in the call sees it without installing anything | SDK `startActivity` (joiners get it without install) | to map |
| 1.4 | Which call this is | The panel knows the meeting, so a session ties to its call | SDK `getMeetingInfo` | to map |
| 1.5 | Sign-in in the call | GitHub or Google account joined to the person in the call; guests by link | Ours (GIS token, one-time code) | to map |
| 1.6 | No-account open rooms | Anyone runs a session with no humanshaped.org account | Ours (room codes, `rooms` Worker) | to map |
| 1.7 | Phones | `/room/` page holds stage + panel for Meet's phone apps, which have no add-ons | Ours | to map |
| 1.8 | First-time tour and hints | Shows a leader and learner around the panel | Ours | to map |
| 1.9 | Session's own call | Each session knows its call link, wherever the session is | Cal / REST `spaces` | to map |

## 2. The main stage

| # | Feature | What it does | Meet rests on | Zoom |
|---|---|---|---|---|
| 2.1 | Slides | Kinetic slides (24 kinds) from the slide studio, leader moves them, everyone follows | SDK stage + Ours | to map |
| 2.2 | Slide speaker notes | Leader sees the spoken words in the panel | Ours | to map |
| 2.3 | Picture slides and uploads | Imported decks (PowerPoint, PDF pages as pictures, Course Builder) | Ours + Drive | to map |
| 2.4 | Website on the stage | A site fills the stage for everyone; learners can click it | SDK stage iframe | to map |
| 2.5 | Show a learner's app | A learner's app on the stage for everyone; see what each learner sees | SDK stage iframe + Ours | to map |
| 2.6 | Interactive models | Ideas at Play models: leader shows (locked, follows), one shared, or a copy each saved as work | Ours (`model-modes`) | to map |
| 2.7 | Video together | YouTube / archive.org video; play, pause, seek follow the leader; learners mark moments | Ours (`video-relay`) | to map |
| 2.8 | Instructions card | A few words stay on screen while people work | Ours | to map |
| 2.9 | Timer | Countdown on the stage | Ours | to map |
| 2.10 | Every stage fits its screen | Stage drawings scale to the frame | Ours | to map |
| 2.11 | Repository slide | Live GitHub commits on the stage | Ours (`github-read`) | to map |
| 2.12 | The stage flows | Stage becomes an app, a screen, or nothing; passes from person to person | SDK stage + Ours | to map |
| 2.13 | A room shows its screen | A breakout room's screen shown back in the main call | Ours + REST | to map |

## 3. Asking and answering

| # | Feature | What it does | Meet rests on | Zoom |
|---|---|---|---|---|
| 3.1 | Questions for everyone | Choices, own words, scales; leader chooses when to reveal | Ours | to map |
| 3.2 | Propose and vote | Everyone suggests, then votes | Ours | to map |
| 3.3 | Put a dot on it | Place one to three dots on the slide | Ours | to map |
| 3.4 | Mark it up | Draw one to three marks on the slide | Ours | to map |
| 3.5 | Sort into groups | Cards into two to four piles | Ours | to map |
| 3.6 | See the answers after answering | Results without names once your answer is in | Ours | to map |
| 3.7 | Pick for discussion | Leader picks answers to talk about, on the stage | Ours | to map |
| 3.8 | Ask it again | Reopen a closed question | Ours | to map |
| 3.9 | Ask your leader | Learner sends one question; Take it back clears it | Ours | to map |
| 3.10 | Reactions | One row of reactions in the learner panel | Ours | to map |
| 3.11 | What you heard | Leader's card of what learners asked for | Ours | to map |
| 3.12 | Feedback on a moment | Replies on a moment, workbook moments | Ours | to map |

## 4. Working together

| # | Feature | What it does | Meet rests on | Zoom |
|---|---|---|---|---|
| 4.1 | The board | Excalidraw-based whiteboard everyone draws on, on the stage | Ours (`board-room`) | to map |
| 4.2 | Board templates | Blank, two columns, timeline, 2×2 map, four parts | Ours | to map |
| 4.3 | Workbook | Questions and tables each person fills in; leader reads all | Ours | to map |
| 4.4 | Open during this part | Drive files and links learners open in their own tab | Ours + Drive | to map |
| 4.5 | Show your work | A learner shares their work to the class | Ours | to map |
| 4.6 | Each builder's slice of the time | Time split among builders showing apps | Ours | to map |

## 5. Breakouts

| # | Feature | What it does | Meet rests on | Zoom |
|---|---|---|---|---|
| 5.1 | Send to breakouts | Rooms as separate Meet calls the leader creates and sends people to | REST `spaces` (Meet's own breakouts are closed to add-ons) | to map |
| 5.2 | Room assignment | Rooms of about four, or planned groups | Ours | to map |
| 5.3 | Call back | Everyone back to the main call at a set time | Ours | to map |
| 5.4 | Room's question travels | Each room gets the part's prompt and board | Ours | to map |
| 5.5 | Sending content into rooms | Leader pushes a message or item into every room | Ours | to map |
| 5.6 | What travels back | Rooms' boards and answers come back to the main call | Ours | to map |
| 5.7 | Leader visits a room | Join here too (a second call) | REST `spaces` | to map |
| 5.8 | Rooms report | Who went where, what each room made | Ours + REST | to map |
| 5.9 | Room recording (K4, unverified) | A room's call recorded | REST / Drive | to map |

## 6. Records and after the session

| # | Feature | What it does | Meet rests on | Zoom |
|---|---|---|---|---|
| 6.1 | Who came | Attendance from Meet's own records | REST `conferenceRecords.participants` | to map |
| 6.2 | Recording | Recordings in the leader's Drive shared with meet@ | Meet recording + Drive | to map |
| 6.3 | Transcript and captions | Drive's transcript read into `session_captions` | Drive timedtext | to map |
| 6.4 | Say when not recording | The panel says the session is not recording | Ours + Meet state | to map |
| 6.5 | Session analytics | Everything from a session saved; leaders see all, learners their own | Ours | to map |
| 6.6 | Session replay / story | The run told back afterward | Ours | to map |
| 6.7 | Run a session again | Any session rerun in any call (`call_runs`) | Ours | to map |
| 6.8 | One call, many sessions | Switch sessions in one call | Ours | to map |
| 6.9 | Session record in the file | Each run's record inside the `.humanshaped` file | Drive | to map |

## 7. Planning (outside the call)

| # | Feature | What it does | Meet rests on | Zoom |
|---|---|---|---|---|
| 7.1 | Plan page / Drive session file | Build a session; `.humanshaped` file type in Drive's New menu | Drive app | to map |
| 7.2 | Slide studio | Write and arrange slides | Ours | to map |
| 7.3 | Pre-work | Items before the session | Ours | to map |
| 7.4 | Course Builder import | Parts brought from Course Builder | Ours | to map |
| 7.5 | Calendar events | Session events on leader calendars with the call link | Cal | to map |
| 7.6 | Cohort reminders | Notices through GitHub | Ours | to map |

## 8. Seeing inside

| # | Feature | What it does | Meet rests on | Zoom |
|---|---|---|---|---|
| 8.1 | Diagnostics | `tools/diag.sh` reads the panel and stage per call | Ours | to map |
| 8.2 | Two-profile testing | Leader and learner Chrome profiles in real calls | Meet in Chrome | to map |

## 9. Zoom-only (filled in Z5)

| # | Feature | What it could do for learners | Zoom API | Cost |
|---|---|---|---|---|
| 9.1 | to find | | | |
