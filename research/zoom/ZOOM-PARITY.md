# Zoom parity matrix

One row per thing a Human Shaped Session does today in Google Meet (Z1,
December 10, 2026). The Zoom column was filled in Z4 (December 10, 2026)
from `Z2-zoom-platform.md` (documented, with sources) and
`Z3-free-basic-audit.md` (measured on a free Basic account). Nothing in it
is verified in a real Zoom meeting yet; that starts at Z8.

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
| 1.1 | Panel in the call | Leader and learner each get the side panel inside the call | SDK side panel | **partial**: Zoom App in-meeting panel (Win, Mac, Linux); mobile opens apps already added but can't install them; each learner adds the app unless Guest Mode |
| 1.2 | Roles | Leader view vs learner view, from the cohort's roles or the session file's editors | Ours + Google sign-in | **same**: our cohort roles; `getUserContext` gives each person's own Zoom role (all roles). Control calls need the leader to be host (no co-host on Basic) |
| 1.3 | Start the stage for everyone | The leader opens the main stage; everyone in the call sees it without installing anything | SDK `startActivity` (joiners get it without install) | **partial**: `startCollaborate` + `sendAppInvitationToAllParticipants`; joiners must add the app or come as Guest Mode guests (joining as guest unconfirmed); others see a screen share |
| 1.4 | Which call this is | The panel knows the meeting, so a session ties to its call | SDK `getMeetingInfo` | **same**: `getMeetingUUID` (all roles; `parentUUID` in breakouts); `getMeetingContext` is host only |
| 1.5 | Sign-in in the call | GitHub or Google account joined to the person in the call; guests by link | Ours (GIS token, one-time code) | **partial**: GitHub via `openUrl` in the system browser + `zoommtg://` deep link back, nonce checked in our Worker; Google's in-page popup unconfirmed; guests carry no `uid` |
| 1.6 | No-account open rooms | Anyone runs a session with no humanshaped.org account | Ours (room codes, `rooms` Worker) | **same**: room codes and `rooms` Worker are ours; learners still need the app added or Guest Mode |
| 1.7 | Phones | `/room/` page holds stage + panel for Meet's phone apps, which have no add-ons | Ours | **partial, measured December 10, 2026** (iPad, Zoom 7.2.6): the invitation arrives as a chat card with View; the app opens only with Marketplace Mobile support on and the app installed on the learner's own account (a guest gets "not supported on mobile device"); 8 APIs on mobile (`getSupportedJsApis`, `getRunningContext`, `getUserContext`, `getMeetingUUID`, `sendAppInvitationToAllParticipants`, `onBreakoutRoomChange`, `changeBreakoutRoom`, `getBreakoutRoomList`); `getMeetingContext` and `getMeetingParticipants` refused to an attendee (80012). Room code moved to the meeting UUID so mobile learners match. Until the app is published, `/room/` in a phone browser is the route |
| 1.8 | First-time tour and hints | Shows a leader and learner around the panel | Ours | **same**: ours |
| 1.9 | Session's own call | Each session knows its call link, wherever the session is | Cal / REST `spaces` | **partial**: REST create meeting replaces Meet `spaces` (plan for the API unconfirmed); a Basic host's meeting ends at 40 minutes |

## 2. The main stage

| # | Feature | What it does | Meet rests on | Zoom |
|---|---|---|---|---|
| 2.1 | Slides | Kinetic slides (24 kinds) from the slide studio, leader moves them, everyone follows | SDK stage + Ours | **same**: Collaborate mode + our realtime; `sendMessage` (under 1 KB, desktop) can carry slide pings |
| 2.2 | Slide speaker notes | Leader sees the spoken words in the panel | Ours | **same**: each person's app instance renders by role; `connect`/`postMessage` between one person's own instances |
| 2.3 | Picture slides and uploads | Imported decks (PowerPoint, PDF pages as pictures, Course Builder) | Ours + Drive | **same**: ours + Drive; Drive and image hosts go on the domain allow list |
| 2.4 | Website on the stage | A site fills the stage for everyone; learners can click it | SDK stage iframe | **partial**: framed in our app under Collaborate; every framed domain must be on the app's allow list, so an arbitrary site can't be framed |
| 2.5 | Show a learner's app | A learner's app on the stage for everyone; see what each learner sees | SDK stage iframe + Ours | **partial**: same allow-list rule: a learner's app on its own domain must be listed first; else `shareApp` or the learner's own screen share |
| 2.6 | Interactive models | Ideas at Play models: leader shows (locked, follows), one shared, or a copy each saved as work | Ours (`model-modes`) | **same**: `model-modes` ours, on our domain (allow-listed) |
| 2.7 | Video together | YouTube / archive.org video; play, pause, seek follow the leader; learners mark moments | Ours (`video-relay`) | **same**: `video-relay` ours; YouTube and archive.org go on the allow list (playback in Zoom's webview unconfirmed) |
| 2.8 | Instructions card | A few words stay on screen while people work | Ours | **same**: ours |
| 2.9 | Timer | Countdown on the stage | Ours | **same**: ours (Camera mode could also carry it, see 9.3) |
| 2.10 | Every stage fits its screen | Stage drawings scale to the frame | Ours | **same**: ours; frame sizes in Zoom's panel measured in Z8 |
| 2.11 | Repository slide | Live GitHub commits on the stage | Ours (`github-read`) | **same**: `github-read` ours; GitHub on the allow list |
| 2.12 | The stage flows | Stage becomes an app, a screen, or nothing; passes from person to person | SDK stage + Ours | **partial**: `startCollaborate` (participants since 5.12.6), `shareApp`, `promptShareScreen`; none of Collaborate or Layers in breakout rooms |
| 2.13 | A room shows its screen | A breakout room's screen shown back in the main call | Ours + REST | **partial**: room state rides ours keyed by `parentUUID`; no Collaborate in rooms, so a room's view comes back as our data, not a live stage |

## 3. Asking and answering

| # | Feature | What it does | Meet rests on | Zoom |
|---|---|---|---|---|
| 3.1 | Questions for everyone | Choices, own words, scales; leader chooses when to reveal | Ours | **same**: ours (Zoom polls are Pro and not needed) |
| 3.2 | Propose and vote | Everyone suggests, then votes | Ours | **same**: ours |
| 3.3 | Put a dot on it | Place one to three dots on the slide | Ours | **same**: ours |
| 3.4 | Mark it up | Draw one to three marks on the slide | Ours | **same**: ours |
| 3.5 | Sort into groups | Cards into two to four piles | Ours | **same**: ours |
| 3.6 | See the answers after answering | Results without names once your answer is in | Ours | **same**: ours |
| 3.7 | Pick for discussion | Leader picks answers to talk about, on the stage | Ours | **same**: ours |
| 3.8 | Ask it again | Reopen a closed question | Ours | **same**: ours |
| 3.9 | Ask your leader | Learner sends one question; Take it back clears it | Ours | **same**: ours |
| 3.10 | Reactions | One row of reactions at the foot of the stage, where everyone sees them (ADDON-DESIGN learner rule 3; not in the panel) | Ours | **partial**: ours, but only where a person has a stage (ZOOM-LEDGER.md); `onEmojiReaction` / `onFeedbackReaction` could also read Zoom's own (desktop only) |
| 3.11 | What you heard | Leader's card of what learners asked for | Ours | **same**: ours |
| 3.12 | Feedback on a moment | Replies on a moment, workbook moments | Ours | **same**: ours |

## 4. Working together

| # | Feature | What it does | Meet rests on | Zoom |
|---|---|---|---|---|
| 4.1 | The board | Excalidraw-based whiteboard everyone draws on, on the stage | Ours (`board-room`) | **same**: `board-room` ours; Excalidraw assets on the allow list |
| 4.2 | Board templates | Blank, two columns, timeline, 2×2 map, four parts | Ours | **same**: ours |
| 4.3 | Workbook | Questions and tables each person fills in; leader reads all | Ours | **same**: ours |
| 4.4 | Open during this part | Drive files and links learners open in their own tab | Ours + Drive | **partial**: `openUrl` opens the system browser, only for allow-listed domains; an arbitrary link must be listed first |
| 4.5 | Show your work | A learner shares their work to the class | Ours | **same**: ours |
| 4.6 | Each builder's slice of the time | Time split among builders showing apps | Ours | **same**: ours |

## 5. Breakouts

| # | Feature | What it does | Meet rests on | Zoom |
|---|---|---|---|---|
| 5.1 | Send to breakouts | Rooms as separate Meet calls the leader creates and sends people to | REST `spaces` (Meet's own breakouts are closed to add-ons) | **same**: Zoom's own rooms: `createBreakoutRooms`, `openBreakoutRooms` (host only); one call, no separate calls; Basic includes breakouts |
| 5.2 | Room assignment | Rooms of about four, or planned groups | Ours | **same**: our groups via `assignParticipantToBreakoutRoom` (one per call, host only), IDs from `getMeetingParticipants`; REST pre-assign by email (plan unconfirmed) |
| 5.3 | Call back | Everyone back to the main call at a set time | Ours | **same**: `closeBreakoutRooms` (host only), at our set time |
| 5.4 | Room's question travels | Each room gets the part's prompt and board | Ours | **partial**: app stays loaded across room moves, prompt and board ride ours by room `meetingUUID`; no Collaborate in rooms; app in rooms desktop only |
| 5.5 | Sending content into rooms | Leader pushes a message or item into every room | Ours | **same**: ours; plus `broadcastVoiceToBreakoutRooms` (host only, desktop). A text broadcast from the app was not found |
| 5.6 | What travels back | Rooms' boards and answers come back to the main call | Ours | **same**: ours, rooms tied by `parentUUID` |
| 5.7 | Leader visits a room | Join here too (a second call) | REST `spaces` | **same**: `changeBreakoutRoom` moves the leader in, no second call; needs "allow participants to choose room" |
| 5.8 | Rooms report | Who went where, what each room made | Ours + REST | **partial**: ours + `getBreakoutRoomList` / `onBreakoutRoomChange`; participant IDs change on moves; REST reports (paid: Pro) |
| 5.9 | Room recording (K4, unverified) | A room's call recorded | REST / Drive | **partial**: Basic records locally only; cloud via `cloudRecording` (paid: Pro); per-room recording unconfirmed |

## 6. Records and after the session

| # | Feature | What it does | Meet rests on | Zoom |
|---|---|---|---|---|
| 6.1 | Who came | Attendance from Meet's own records | REST `conferenceRecords.participants` | **partial**: REST participants report (paid: Pro); on Basic, `onParticipantChange` (host only) logged to our DB |
| 6.2 | Recording | Recordings in the leader's Drive shared with meet@ | Meet recording + Drive | **partial**: Basic is local only; `cloudRecording` + REST cloud recordings (paid: Pro), held in Zoom's cloud, not Drive |
| 6.3 | Transcript and captions | Drive's transcript read into `session_captions` | Drive timedtext | **partial**: captions on screen free; app reading them unconfirmed; transcripts via REST (paid: Pro); live via RTMS (paid: credits) |
| 6.4 | Say when not recording | The panel says the session is not recording | Ours + Meet state | **partial**: `getRecordingContext` / `onCloudRecording` (names only in the reference); local recording state unconfirmed |
| 6.5 | Session analytics | Everything from a session saved; leaders see all, learners their own | Ours | **same**: ours |
| 6.6 | Session replay / story | The run told back afterward | Ours | **same**: ours |
| 6.7 | Run a session again | Any session rerun in any call (`call_runs`) | Ours | **same**: `call_runs` ours, keyed by `getMeetingUUID` |
| 6.8 | One call, many sessions | Switch sessions in one call | Ours | **same**: ours |
| 6.9 | Session record in the file | Each run's record inside the `.humanshaped` file | Drive | **same**: Drive, outside the call |

## 7. Planning (outside the call)

| # | Feature | What it does | Meet rests on | Zoom |
|---|---|---|---|---|
| 7.1 | Plan page / Drive session file | Build a session; `.humanshaped` file type in Drive's New menu | Drive app | **same**: outside the call |
| 7.2 | Slide studio | Write and arrange slides | Ours | **same**: ours |
| 7.3 | Pre-work | Items before the session | Ours | **same**: ours |
| 7.4 | Course Builder import | Parts brought from Course Builder | Ours | **same**: ours |
| 7.5 | Calendar events | Session events on leader calendars with the call link | Cal | **partial**: Calendar stays; the Zoom link comes from REST create meeting (plan for the API unconfirmed) or the leader pastes it |
| 7.6 | Cohort reminders | Notices through GitHub | Ours | **same**: ours |
| 7.7 | **Run in Zoom** from the planning page (Ben, December 11, 2026) | After the leader approves a plan, the page's last step starts or picks the call and opens the session in it, as **Run in Meet** does (join the session's call, start a new one, or use one you have) | Plan page (`plan.js`, the Run in Meet menu and guide), Drive file | **built, seen once (tick 82)**: needs the meeting started or chosen, Human Shaped opened in it (Zoom's own deep link, `https://marketplace.zoom.us/zoomapp/CLIENT_ID/context/meeting/target/launch/deeplink`, documented for *published* apps the user has added), and **this session's file already open in the panel** with no second picking |
| 7.8 | **A Drive session, whole, in Zoom** (Ben: most people will never run a cohort session) | Every part kind and tool of a session file runs in Zoom from a leader with no humanshaped.org cohort: slides, questions, models, websites, timed activities, workbooks, breakouts, board, video, recording | Drive session file + open room | **partial**: the open-room panel and stage run (T1, ticks 11, 31, 80-81); opening the leader's file from Drive inside Zoom needs the Drive connect click; each part kind and tool unproven from a Drive file (list in the ledger, "Drive session rows") | **Ticks 85-87:** seen on Mac + PC + iPad: a whole 8-part file; answers in the panel only; workbook answers and words kept in the run record inside the one file with no Save button; the Drive token reaches the sidebar copy; Python and R models load from Ideas at Play's own frame inside a Zoom page (headless check); **Ticks 90-96:** also seen: instructions, timer, website, video, Ask for work, Keep a copy (Mac, PC, iPad), R and Python models, Send to breakouts with the room panel and Share our screen link; guest Keep a copy now shows the copy in the panel because Zoom saves no downloads; slide builds, cohort question and model copies, and a PC guest inside a room with the app open (answer and ask-the-leader seen) are now seen; a room shares with Zoom's own Share; only Make leader for a signed-in member remains unseen.

## 8. Seeing inside

| # | Feature | What it does | Meet rests on | Zoom |
|---|---|---|---|---|
| 8.1 | Diagnostics | `tools/diag.sh` reads the panel and stage per call | Ours | **partial**: our own logs to Supabase carry over; inspecting Zoom's embedded webview the way `diag.sh` reads Meet's frames is unconfirmed |
| 8.2 | Two-profile testing | Leader and learner Chrome profiles in real calls | Meet in Chrome | **partial**: two accounts needed (benwilkoff@gmail.com, Minerva); two clients on one Mac unconfirmed, and the Web App may not run apps |

### Notes on the whole matrix

- **Desktop client, not the browser (not web client?).** Every row that
  needs the panel or the shared stage assumes the Zoom desktop client
  (Windows, macOS, Linux). Z2 read Zoom's platform table as "Zoom Apps off
  in the browser Web App", but a second reading couldn't line the table up,
  so it's unsettled until Z8 joins from the web client. If it holds, a
  learner on a Chromebook or a locked browser gets none of rows 1 to 6.
- **Many newer SDK calls are desktop only** (`sendMessage`, `onMessage`,
  `onEmojiReaction`, `broadcastVoiceToBreakoutRooms`), per the SDK reference.
- **Host only means the leader must be the meeting's host.** A free Basic
  account has no co-host, so a second leader can't run breakouts, read the
  roster, or start immersive scenes.
- **The host's plan sets the clock.** A Basic host's meeting ends at 40
  minutes, so a 60-minute session on free Zoom is two meetings; a school's
  paid account (Minerva's, for one) removes that.
- **Allow list.** Zoom's embedded browser loads only domains on the app's
  allow list, and every HTML page needs four security headers that GitHub
  Pages can't send (a free Cloudflare Worker can). Rows marked "allow list"
  depend on this.
- **Getting the app to people.** An unpublished app runs only inside our
  own Zoom account. Others need Guest Mode (invited by someone who added
  it), a security-reviewed Request to Share (4 weeks, two extensions), or
  Marketplace review. Whether Guest Mode works for an unpublished app is
  unconfirmed.

## Summary

*December 10, 2026, evening: these rows say whether our code can carry a feature over, not whether it works in Zoom. The verb-by-verb truth, for the leader and the learner at three levels, is `ZOOM-LEDGER.md`; nothing there is at parity until each person has the stage as their main screen with their panel beside it.*

**Counts (66 rows):** 46 **same**, 20 **partial**, 0 **not possible**.
Nothing is flatly impossible; what Zoom withholds is plan-gated or
client-gated. On a free Basic host, rows 5.9, 6.1 (the report), 6.2, and
6.3 (transcripts) have no path at all; they need Pro. The 46 same rows are
almost all our own code (Supabase realtime and Workers) and carry over once
the panel and a shared stage run.

**The five biggest losses**

1. **The browser (unsettled).** Meet is all browser; Zoom Apps appear to be
   desktop client only, so learners joining from a browser may see nothing
   of ours (1.1, 1.3, and everything after).
2. **Joining without installing.** Meet's `startActivity` reaches every
   joiner; on Zoom each learner adds the app or comes as a Guest Mode guest,
   and reaching anyone outside our account first needs Request to Share or
   Marketplace review (1.1, 1.3, 1.6).
3. **Free hosts are boxed in.** 40-minute meetings and no co-host, so only
   the host-leader can drive breakouts, the roster, or immersive scenes
   (1.2, 1.9, 5.x).
4. **Records leave Drive and go paid.** Attendance, cloud recordings, and
   transcripts through the REST API need Pro, and land in Zoom's cloud
   rather than the leader's Drive (6.1, 6.2, 6.3, 5.9).
5. **The stage can't frame just anything.** Every framed or opened domain
   must be on the app's allow list, so a learner's app on its own domain or
   an arbitrary site needs listing first, and Collaborate and Layers don't
   run in breakout rooms (2.4, 2.5, 4.4, 2.13, 5.4).

**The five biggest Zoom-only gains** (rows in section 9)

1. **Real breakout rooms from the panel**: create, assign, open, close, and
   let learners choose, all inside one meeting with our app staying loaded
   (9.1). This replaces our separate-call rooms.
2. **Voice into every room** without visiting (9.2).
3. **Immersive scenes**: the app becomes the meeting canvas with people's
   video placed in it, such as a builder beside their app (9.3).
4. **Camera mode**: a learner's own video carries their app's name or
   their question while they present (9.4).
5. **Learners start the shared view**: participants can start Collaborate
   on their own work (since 5.12.6) and invite everyone in (9.5).

## 9. Zoom-only (Z5)

What Zoom offers that Meet does not, each in its learner-centered form.
Every claim traces to `Z2-zoom-platform.md` section 6 and its SDK tables;
"unconfirmed" marks what Z2 couldn't settle.

| # | Feature | What it could do for learners | Zoom API | Cost |
|---|---|---|---|---|
| 9.1 | Zoom's own breakout rooms from the panel | Groups form from what learners said or chose, and learners can pick a room themselves; moving is instant and the room's prompt and board stay with them | `createBreakoutRooms`, `assignParticipantToBreakoutRoom`, `openBreakoutRooms`, `closeBreakoutRooms`, `changeBreakoutRoom`, `onBreakoutRoomChange` | Free (breakouts on Basic, measured); host only; desktop for most calls |
| 9.2 | Voice into every room | The leader gives one time check or a follow-up question to every room at once, so groups keep talking instead of waiting for a visit | `broadcastVoiceToBreakoutRooms` | Free; host only; desktop only |
| 9.3 | Immersive scenes (Layers) | A builder appears beside their running app while they show it, or each group's faces sit next to their board, so the class sees people with their work | `runRenderingContext` (immersive), `drawParticipant`, `drawWebView` | Free (unconfirmed on Basic; Immersive View is on, measured); only the host starts it |
| 9.4 | Camera mode | A learner presenting carries their app's name and the one question they want feedback on in their own video, so every viewer knows what to answer | `runRenderingContext` (camera), `drawWebView`, `drawImage` | Free (unconfirmed on Basic); anyone, own video only |
| 9.5 | Learners start the shared view | A learner starts Collaborate on their own build and invites the class in, so the stage passes to learners without the leader | `startCollaborate` (participants since 5.12.6), `sendAppInvitationToAllParticipants` | Free; not for guests; not in breakout rooms |
| 9.6 | Zoom's own feedback as a pace signal | Yes, no, and "slower" from Zoom's toolbar reach the leader's panel as counts, so the leader adjusts to the room in the moment | `onFeedbackReaction`, `onEmojiReaction` | Free; desktop only; not in webinars |
| 9.7 | Live transcript to our server | A learner's own spoken words saved to their record to reread and revise afterward (never summarized for them) | Realtime Media Streams (RTMS) | Paid: Developer Pack credits; on a Basic host unconfirmed. Out under $0 |

- Tick 101 and 102 (Dec 11): the nine question kinds, workbook, vote, board shape and video from a real iPad learner; every kinetic kind on the Mac stage. See README.
