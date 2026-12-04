# D5. The learner's panel: what a learner does, and what the panel puts in front of them

December 4, 2026. Track 2 of the sessions loop ("designed, simplified leader and learner panels"). Ben, December 3, 2026: "Each element/button/interface design should be intentional and it should be cohesive and intuitive for what the actions are that a leader would take in their sidebar and what a learner would do within theirs."

How it was seen: the real `/addon/` page in headless Chrome at 320 wide, 500 and 653 high, with its network swapped for stub data (the panel harness, now with learner states: before the session, with and without a name, a talk part, a question open and answered, rooms launched and in a room, a board part after rooms, the Show your work part with no app, an app, and an app that refuses framing, a classmate's app, a model, a video, Propose and vote, the last part, each with and without a main stage open, and an open room's guest). Every state was rendered to PNG and read, and its words saved beside it. Tall renders (1,300 to 1,500 pixels) showed what sits below the fold.

## What a learner does in a session

1. **Follow** the part: its title, what the leader says, the stage.
2. **Answer** a question, or propose and vote.
3. **Go to a room and come back**, and ask the leader to come.
4. **Show their work** (their app to everyone, or their screen), and try a classmate's app on their own stage.
5. **Ask the leader** a question.
6. **Bookmark** a moment (the header's icon, which on a video part also keeps the video's seconds).

Each of these happens at a particular moment, except asking and bookmarking, which can happen at any time.

## What the panel put in front of them (before this pass)

| State | From the top |
|---|---|
| Before the session | Title, "Not started yet, 6 parts", the panel's stage, "First: Welcome back", **Your name, as the class sees it** (an empty box and Save, when the profile has no name), **Show your work** (Your app's address, a filled **Save**, Share my screen and its line), **Ask your leader** (a box and a filled **Send**), the footer |
| A talk part | The part's line, then the same Show your work and Ask your leader, whatever the part |
| A question open | "Answer the question" and the question (its Send my answer is an outlined button), then Show your work with its filled Save, then Ask your leader with its filled Send: three forms, two filled buttons, neither of them the answer |
| Rooms launched | The room card (Join your room, filled), Show your work, Ask your leader, the footer, and **under the footer** a second card ("Room 1, Go to your group's room", the members) and a third ("Your group, Room 1 ... Join your group's room" filled, Start the first turn, We would like the leader) |
| In a room | The room card (Ask your leader to come, Back to the main room), Show your work, Ask your leader with **"You asked your leader to come to Room 1 / Answered"**, then under the footer the room cards again |
| The board part, after rooms | Show your work, Ask your leader still showing the room's help request as Answered, the footer, then under it **"The cohort's board for this session ... Open the board"** (filled) |
| Show your work part | The section leads, as designed; under the footer, **"No one is waiting yet."** (the leader's line for the queue) |
| A video | "Watch the video together", a word box and Mark this moment, then the same Show your work and Ask your leader |
| Open room, guest | The question, then **an empty Your name box and Save** at all times under it |

## What fails "intentional, cohesive, intuitive", ranked

1. **Sections under the footer.** The run of show places a part's slots (the rooms list, the old group-rooms card, the board link, Waiting to show work) by appending them to the panel after the footer was drawn, so they land below The session's page and Sign out. A learner in breakouts had three Join buttons for one room, two of them below the footer; a learner on the presenter part read the leader's "No one is waiting yet." *Fixed:* one order (`AddonLib.learnerOrder`), kept by `arrangeLearner` whenever any of the panel's several drawers inserts something; the footer is always last. While rooms run, the room card leads, and the duplicate rooms list and notes stay out of the main room's panel; Waiting to show work stays out of every learner's panel.
2. **Forms that matter once, open at every moment.** Show your work (an address box with a filled Save, two buttons, two lines) sat open on every part, between the question and Ask your leader; before an app was saved it was the largest thing in the panel. *Fixed:* folded to one line, "Show your work" with the app's address under it, until its part (presenter), until the learner is waiting to show or being shown, or until the learner opens it. A new part folds it again. Nothing in it was removed.
3. **Two filled buttons that were never the thing to do now.** Save (the app address) and Send (Ask your leader) were filled on every part, while Send my answer was outlined. *Fixed:* Save and Send are never filled; Show my app to everyone (or Share my screen, when the app refuses) is filled only on its part. The one filled button is the moment's: Join your room, Propose, Open the board, or Show my app.
4. **Stale requests.** Ask your leader listed the learner's last three requests forever, so "You asked your leader to come to Room 1 / Answered" stayed parts after the room closed. *Fixed:* it lists only questions still waiting (with Take it back) and those answered since this part began (`AddonLib.myAsks`). A help request is the room card's, which already says "Your leader has been asked to come to your room."
5. **The name box.** A learner without a profile name saw an empty box and Save in the middle of every part. *Fixed:* before the session, the box comes first (getting ready is the thing to do); during it, one line above the footer, "The class sees you as adal." with Add your name. In an open room, where there is no account page, a set name reads as the name with Change instead of an always-open box (`AddonLib.nameAsk`). *Resolved December 4, 2026:* once a name is set, a cohort's panel shows nothing about it. Ben: "No, the account page changes it, and only essential words go on screen." The open room keeps its line with Change.
6. **Two names for bookmarking.** A video part shows Mark this moment with a word box, while the header's icon is Bookmark this moment. Same verb, two names, two places. *Resolved December 4, 2026.* Ben: "The header's Bookmark icon also saves the video's seconds on a video part, and Mark this moment leaves the part's card." `drawMark` adds `video_src` and `video_at` from `VideoPart.markAt` while the video is on the stage; the card's form, and the open room guest's (which kept marks only in that browser), are gone.
7. **In a room call, two ways to ask the leader to come.** The room card's Ask your leader to come (a request) and the old group-rooms card's We would like the leader (the room's help flag) both show. They feed different lists on the leader's side, so one can't simply go. *Resolved December 4, 2026.* Ben: "Keep only the room card's Ask your leader to come, and have the leader's room list read both signals." The group card no longer offers We would like the leader (`assets/rooms.js`); `BreakoutsLib.helpAsks` reads a help request or a room's `help_at`, and the leader's room list, the card's Asking for help count, and Waiting for you all use it, with Done clearing a room's flag.
8. **The presenter part says "Show your work" twice** (the part's title, and the section's heading under it). Small; left.
9. **An open room's guest keeps reactions in the panel's bar**, which the cohort rule (reactions live on the stage) took out of a cohort learner's panel. An open room can run without a stage, so they stay; noted, not changed.

## The rule

ADDON-DESIGN.md, "The learner's panel is the class in order, one thing open at a time (December 4, 2026)", nine rules with a sketch (rules 8 and 9 added December 4, 2026, from Ben's answers).

## Built

- `assets/addon-lib.js`: `learnerOrder`, `learnerWork`, `nameAsk`, `myAsks`.
- `assets/addon.js`: the learner's sections placed by `learnerOrder` (`arrangeLearner`, run after each frame draw and whenever a section is inserted); Show your work as a fold (`details`) with the address on its line; `drawMyName` on its own; Ask your leader through `myAsks`; Save and Send outlined; the duplicate rooms list, notes, and Waiting to show work kept out of a learner's panel where the room card or Show your work already says it.
- `assets/open-room.js`: the guest's name through `nameAsk` (box until set, then the name with Change).
- `assets/site.css`: the fold's line, and the name line.
- *Check:* `tools/test/learner-panel.test.mjs`, each rule seen failing with it broken.
- December 4, 2026, from Ben's answers: `assets/video-part.js` `markAt` (the video and its seconds while it is on the stage) in place of the card's Mark this moment; `assets/addon.js` `drawMark` saving them; `assets/open-room.js` without the guest's mark; `assets/rooms.js` without We would like the leader, and `clearHelp`; `assets/breakouts-lib.js` `helpAsks`, read by `assets/breakouts.js` and the leader's Waiting for you and room count in `assets/addon.js`.

## What needs a real call

- The fold in Meet's panel frame at 320 by 500 and at 1044 by 653: it opens with one press and stays open through the panel's redraws until the part changes.
- Breakouts: in the main room, only the room card; in the room call, the room card and the group card without We would like the leader (finding 7). A panel loaded before the change pressing We would like the leader shows on the leader's room list as "The room asks you to come" and in Waiting for you, and Done clears it.
- A question answered by the leader in the same part shows "Answered"; an older one is gone after Next.
- An open room's guest: the name line in Meet, Change, and saving a new name.
- On a video part, the header's Bookmark this moment in a real call: the row in `session_marks` carries `video_src` and a `video_at` near the stage's position, and the panel says "Bookmarked at 3:12 in the video."
