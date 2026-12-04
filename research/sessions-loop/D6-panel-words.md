# D6. The panel's words, judged by meaning for whoever clicks them

December 4, 2026. Ben: "I don't know why we continue to use the language of 'show my app' in non-cohort sessions that likely have nothing to do with app development. We need a sanity check for all of the interface elements to make sure that they make sense for the people who would actually be clicking them." A real-call test the same day added four findings (rows marked *call*).

## How it was done

Every string literal that reads as words (a capital letter first, a lowercase letter in it) was pulled from the panel's and the stage's sources: `addon.js`, `addon-lib.js`, `open-room.js`, `room-lib.js`, `signals.js`, `breakouts.js`, `addon-stage.js`, `question-view.js`, `part-card-lib.js`, `part-card.js`, `learner-glance.js`, `panel-frame.js`, `rooms.js`, `signals-lib.js`, `breakouts-lib.js`, `rooms-view-lib.js`, `coach-lib.js`, `coach.js`, `cohort-room.js`, `video-part.js`, `model-modes.js`, `show-lib.js`, `show-view-lib.js`, plus the text in `addon/index.html` and `addon/stage/index.html`. That is **1,517 candidate strings** (428 in `addon.js`, 309 in `open-room.js`, 113 in `addon-lib.js`, the rest under 85 a file); some are not on screen (keys, error codes). Each was read against who sees it and in which kind of session:

- **Weekly cohort:** learners building an app with AI. App words fit; they were still read for sense.
- **Cohort of its own shape** (`schedule: 'custom'`, a course of any subject, such as an imported Course Builder course): the panel already hid the app section and the Show someone's app tile; the leader's Learners see card still said "Show my app to everyone". It now takes the open room's words wherever an app would be named.
- **Open room or Drive session:** any teacher, any subject, no accounts. No app, GitHub, cohort, repository, or build words.

The two kinds' differing words now live in one table, `assets/panel-words.js` (`PanelWords.words('cohort' | 'open')`), same keys in both.

Rendered at 320 wide in headless Chrome, before and after, through the stubbed panel harness: a weekly cohort's learner on Show your work, a custom cohort's leader and learner, and an open room's lobby, leader (Session, Tools, People, Show a website), leader with offers in, and a guest while work is asked for; and the open room's stage welcome and end at 960 by 540.

## Changed (51 strings)

| String (before) | Where | Who sees it | Sessions | Verdict | Now |
|---|---|---|---|---|---|
| Show my app to everyone (choice heading) | `open-room.js` offerWork | learner | open | change for open rooms | Show a website |
| Everyone gets their own copy to click in, when your site lets itself be shown inside another page. | `open-room.js` | learner | open | change for open rooms | Everyone gets their own copy to click in. |
| Its address (field) | `open-room.js` | learner | open | change for open rooms | The website’s address |
| Your app will not open inside another page, so share your screen instead. | `open-room.js` | learner | open | change for open rooms | That link will not open inside another page, so share your screen instead. |
| Offered. The host chooses what goes on the stage. | `open-room.js` | learner | open | change (one word for the role) | Offered. Your leader chooses what goes on the stage. |
| Show my app to everyone (Everyone else sees) | `addon-lib.js` guestSees | leader | open | change for open rooms | Show a website |
| Show my app to everyone (Learners see) | `addon-lib.js` learnerSees | leader | custom cohort | change for courses | Show a website |
| Asked for their app’s address | `addon-lib.js` workVariants | leader | custom cohort | change for courses | Asked for a link to their work |
| Their app will not open inside another page… / address says not found | `addon-lib.js` siteWords | leader, learner | custom cohort | change for courses | That link… / X’s link… |
| Show your work (tool tile) | `open-room.js` TOOLS | leader | open | change: it was the learner's verb | Ask for work |
| Question (tile) | `open-room.js` | leader | open | change: one name per tool, the cohort's | Ask a question |
| Timer (tile) | `open-room.js` | leader | open | change: one name per tool | Start a timer |
| Instructions (tile) | `open-room.js` | leader | open | change: one name per tool | Put up instructions |
| Ask everyone for their work | `open-room.js` | leader | open | keep, from the table | (same) |
| Slides, questions, a vote on ideas, and websites you build, for everyone here. | `open-room.js` lobby | anyone | open | change for open rooms | Slides, questions, votes, websites, videos, and breakout rooms, for everyone here. |
| Free, with no account. The room is erased when the call ends. | lobby | anyone | open | change: plainer | Free, with no account. Nothing is kept after the call. |
| Learn to build this way (link) | lobby, People, guest view | anyone | open | remove | (gone) |
| Your cohorts (link) | same | member | open | change for open rooms | Your home |
| Learn to build / Our free cohorts teach people to build their own app. | guest view, always | learner | open | remove | (gone) |
| Or keep them in GitHub, Load talk.md, Copy as text, Copied. Paste them into talk.md on GitHub., Edit talk.md on GitHub, Use a different repository, Make my repository, yourname/repository, Connect, Write it as yourname/repository., That repository has no talk.md., Until then, they stay in this browser. | `open-room.js` Slides | leader | open | remove (Drive keeps slides) | Until you keep them in your Drive, they stay in this browser. |
| Your GitHub username, Find, Change, Someone else’s sites, Write just the username., Looking on GitHub… | Show a website | leader | open | remove (a pasted link still works) | Looking… |
| No GitHub Pages sites yet. | Show a website | leader | open | change | No sites yet. |
| Sites by X / Your sites | Show a website | leader | open | keep, shown only with a known account | Your sites (own), Sites by X (pasted) |
| GitHub cannot find that (repository). It needs to be public. | `open-room.js` ×2 | leader | open | change for open rooms | That link cannot be found. It needs to be public. |
| GitHub did not answer. Try again in a minute. | `open-room.js` ×2 | leader | open | change for open rooms | That site did not answer. Try again in a minute. |
| That repository has no website yet: no GitHub Pages site and no index.html. / That repository has no X. | `open-room.js` | leader | open | change for open rooms | That link has no website yet. / That link has no X. |
| Take over as host | guest view | learner | open | change (lexicon: leader) | Take over as leader |
| Make host | People | leader | open | change | Make leader |
| On a phone, or without the add-on | People | leader | open | change (no "phone") | Without the add-on |
| Yes, end it and erase the room | People | leader | open | change: say what is lost | Yes, end it and erase everything |
| On a phone, open … | stage welcome | everyone | open | change (no "phone") | Without the add-on, open … |
| These tools are free in any Google Meet call, and our free cohorts teach people to build their own app. | stage end | everyone | open | change | These tools are free in any Google Meet call. |
| Learn to build this way (stage link) | stage end | everyone | open | remove | (gone) |
| A page from the host (frame title) | stage | everyone | open | change | A page from the leader |
| This page could not be loaded from its repository. | stage | everyone | open | change | This page could not be loaded. |
| Card (run of show kind) | `part-card-lib.js` | leader | both | change (lexicon: Instructions) | Instructions |
| Tools put things on the stage: a question, someone’s app, the board, or rooms. | `coach-lib.js` tour | leader | cohorts | change everywhere (a custom cohort has no app tile) | …a question, a website, the board, or rooms. |
| Checking your app… | `addon.js` | learner | cohorts | change everywhere | Checking that it can be shown… |
| Choose one / Choose any (*call*) | `live-lib.js` QUESTION_KINDS | leader | both | change: one name per answer type, the Plan page's | One choice / Several choices |
| Any choices, Sentences | `open-room.js` Ask a question | leader | open | change: same names | Several choices, In their own words (from LiveLib) |
| Keep, Cut, Not sure, Sign in, +5 more (*call*) | Learners see, a sort | leader | both | change: piles and cards named apart | Piles: Keep, Cut, Not sure. Cards: 5 to sort: Sign in, … |
| On the stage: Answers to “Which…” as soon as anyone answers (*call*) | `addon-lib.js` stageSays | leader | both | change: answers are not on the stage until shown | The question “Which…” until a reveal |
| Each person sees the answers after answering, left ticked (*call*) | `addon.js` Ask a question | leader | cohorts | rule: chosen per question | unticks after each question; a planned question uses its plan only |

## Kept, though a reader might ask (selected)

| String | Where | Why kept |
|---|---|---|
| Show my app to everyone, Your app’s address, Everyone is seeing your app., Your classmates’ apps, Try it | `addon.js` | Weekly cohort: learners build an app. Now from the table. |
| Show someone’s app (tile), My app / X’s app (room marks) | `addon.js`, `rooms-view-lib.js` | Weekly cohort only; already hidden for custom cohorts. |
| Open the thread on GitHub, Sign in with GitHub | `addon.js`, `addon/index.html` | Cohort sign-in and threads live on GitHub. |
| Workbook (tile, kind) | both | The Plan page's name for the part (PLAN-DESIGN.md); a teacher's word, not a cohort's. |
| Breakout rooms (open) / Send to breakouts (cohort) | Tools | Both plain; left for a later pass on one name. |
| Teach this call together. | open lobby | Plain enough; awaiting Ben's review as written. |
| Run your own / Free in any Google Meet call, from Activities. | guest view | Neutral invitation; see the question below. |
| Someone on a phone | `rooms-view-lib.js` | Meet's own report of a dial-in, a fact, not an instruction. |
| host controls | `addon-lib.js` | Meet's own name for its setting. |
| Open on GitHub | stage, slide links | Only when a slide itself shows GitHub content. |

The other roughly 1,400 strings (question forms, rooms, signals, video, models, the run of show, empty states, errors) were read and kept: their words name what happens and fit both kinds of session.

## Checks

- `tools/test/panel-words.test.mjs` (10 tests): the open table has no app, GitHub, cohort, or repository words; both tables share keys; no screen string in `open-room.js` names them; `guestSees` and the Everyone else sees card show work; the open room's stage welcome and end name none and no "phone"; the stage names no repository or host; the leader's tile asks for work; Plan page and panel answer names match; a sort's piles and cards are apart; see-after is per question. The first four that read code failed on the code before this change (`Your cohorts`, `Show my app to everyone`, `GitHub cannot find that repository…`, and more).
- `tools/test/addon-lib.test.mjs`: the stage line stays The question while counts are only one person's.
- `tools/test/learner-glance.test.mjs`: a custom cohort's showing part says Show a website; a weekly one Show my app to everyone.

**Corrected December 4, 2026 (Ben):** "you aren't sharing a link. Sharing a link is akin to copying and pasting a URL. You are sharing a website or embedding a website." Share a link became Show a website, the same name as the leader's tool for the same action; the field is The website's address.
