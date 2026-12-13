# Quiz mode for Live presentation: design (December 13, 2026)

Ben, December 12, 2026: "if we did any kind of game type experience like Kahoot we might need the ability to let participants show their names or nicknames to allow them to 'compete' (look at my Tidbits Trivia app for code on this kind of experience if you need it)." December 13: "fully implement the vision." PLAN.md, Vision completion item 5: "opt-in quiz mode with nicknames ... built for learning: correct answers revealed with the room's reasoning, scored as table teams and not for speed, individual nickname boards only if the leader turns them on, never the default."

Read with: RESEARCH.md (sections 1, 2, and "Deliberately left out"), PLAN.md (decisions 1 to 4, 0b, 0c), DESIGN-KIT.md (the attendee screen, T1 to T17, P1 to P5), `tools/rooms/room-logic.js` (`ask`, `again`, `reveal`, `close`, `firstOf`, `tables`, `anonymous`, `slim`), and the Tidbits Trivia repository (`docs/LIVE-ROOM-CONTRACT.md`, `DECISIONS.md` 022 and 034, `js/engine.js`, `js/firebase.js`).

Each claim carries a source number (list at the end) or the word **judgment**.

---

## 0. The answer in one paragraph

Build it, as a small extension of what the room already does, not as a separate game. A quiz question is an ordinary one-choice or several-choice question that the leader has given a correct answer and, if they like, a one-line reason. The run of a quiz question is Mazur's sequence with the answer at the end: answer alone, lock, see the spread, talk, answer again, then the answer and its reason. Points never depend on time. When table groups exist, points go to tables, earned by each member being right on the final answer. Each person learns whether they were right only on their own phone. Nicknames and a nickname board exist, off by default, switched on by the leader per quiz; the board shows the top few, with ties shared, and never the bottom.

---

## 1. What the evidence says, and what it means here

**Retrieval itself is the learning.** Practice tests beat restudying across 272 effect sizes, multiple choice most of all [1], and the benefit shows at two days and a week, not five minutes [2]. So the Your page file, which brings the questions back later, is part of the effect.

**Feedback matters, especially after multiple choice.** Without feedback, multiple-choice tests can leave people believing the wrong options they picked; feedback removes that harm and adds benefit [3]. Feedback's average effect is medium (d = 0.48) and depends on what it says; praise, punishment, and rewards do least [4]. Delay versus immediate is mixed (16 studies favor delay, 12 immediate, 11 neither) [5, 6]. Here: reveal the answer with the leader's reason after the talk, and again in the person's file.

**Discussion before the reveal is the strongest move a room has.** Peer instruction roughly doubled normalized gains [7]. On hard questions, discussion raised right answers from about 16 percent alone to 32 percent after talking, and 54 percent on a new, similar question answered alone, so it was understanding and not copying [8]. Peer discussion followed by the instructor's explanation beat either alone; strong students gained most from discussion, weaker ones most from the explanation [9]. Mazur's own rule of thumb: above about 70 percent right, explain briefly and move on; between 30 and 70, discuss and vote again; below 30, teach it again [10]. Here: the reveal sequence is lock, spread, talk, answer again, then the answer and the leader's explanation, and the leader alone sees the live share right so they can apply the 30 to 70 rule.

**Showing the spread before the second vote pulls people toward the majority.** Students who saw the bar graph of first answers were about 30 percent more likely to switch to the most popular answer [11]. Here: the spread before the second round is the leader's choice, and the default run skips it (lock, talk, answer again, then both rounds side by side). The leader can still show it when the point of the moment is "look how split we are." **Judgment:** default to hidden, because the room's existing Ask again already reveals both rounds together.

**Scoring correctness changes how people talk.** Where clicker points rewarded correct answers, higher-grade students dominated discussion, and correctness incentives inflated apparent understanding [12]; accuracy points raised anxiety [13]. Here: the first answer is never scored; only the final one is, which rewards changing your mind for reasons.

**Speed, timers, and leaderboards.** A review of 93 Kahoot studies found positive effects on learning overall, and also named "stress due to time pressure," "not having enough time to answer," and "fear of losing" [14]. A semester-long study with a leaderboard and badges found lower motivation, satisfaction, and final exam scores than the same course without them [15]. Comparative leaderboards can discourage those at the bottom [16]; a vendor summary reports students found Kahoot low in anxiety [17], and the leaderboard evidence is thin and mostly observational (judgment, [16, 17]). Tidbits found its speed bonus rewarded the fastest phone clock until it moved to a server timestamp [18]. Here: no speed points, no scoring clock, no per-question ranking, and a nickname board that shows only the top few, only when the leader asks for it.

**Teams work when the team's score is made of each person's learning.** Cooperative methods with both a group goal and individual accountability had a median effect of 0.32 against 0.07 with only one of the two; rewarding groups for the sum of members' individual learning was positive in 78 percent of 64 studies and negative in none [19]. Here: a table's points are the sum of its members' own final answers, scaled for the table's size. Agreement alone earns nothing.

**Confidence.** Confidence-weighted multiple choice beat standard multiple choice on new related questions, using a points penalty for confident errors [20], and confident errors are the ones most corrected after feedback [21]. Here: an optional private "How sure?", never scored. **Judgment:** drop the penalty; the benefit comes from the surprise, not the points [21].

**Lessons from Tidbits Trivia** (Ben's code):
- Host-paced, everyone answers on their own screen, host presses Reveal then Next; Decision 034 retired buzz-in because "only the fastest thumb engaged with each question" [22].
- The answer is never on the wire before the reveal, proven by a leak sweep of the DOM, storage, and the joiner's own reads; owner's words: "nor should they ever know the right answer before it is revealed" [23].
- A poll has no right answer and nobody scores; the reveal teaches with a story and a source, and the wrap lists "Tidbits to remember" [23]. "The wrong-answer screen teaches, never shames" [24].
- Scoring stays on the host, never the device; the host can rename a team over what the player wrote (`meta/names`) [23].
- Kahoot: an automatic word filter, a "friendly nickname generator," and one-click removal [25].

Not carried over: Tidbits' speed bonus and streak multiplier (`ScoreRules.points`), Game Center leaderboards, cross-venue standings, wagers, and jokers, which are pub-game mechanics (judgment, from [12, 14, 15]).

---

## 2. Principles and refusals

Principles (each is a rule a builder can test):

- **Q1. A quiz is opt-in per session and per question.** The room is not a quiz; a question becomes a quiz question only when the leader gives it a correct answer. Default off everywhere (PLAN.md decision 1).
- **Q2. Points never depend on time.** The server ignores when an answer arrived. No countdown on any phone. The leader may run the existing room clock as a gentle deadline; it never changes a score.
- **Q3. Only the final answer is scored.** In a two-round question, round two. The first answer stays private and unscored [12].
- **Q4. The correct answer is never sent before the reveal**, to any device but the leader's [23].
- **Q5. Your result is yours.** Right or not reaches only your own phone and your own file. Nobody else's phone ever shows it.
- **Q6. Tables before individuals.** With table groups, points go to tables, made of each member's own answer [19].
- **Q7. Names stay anonymous to the room** (PLAN.md decision 1). A nickname appears beyond the leader only on a nickname board the leader switched on, and only for people who chose to give one.
- **Q8. Every reveal teaches.** The correct answer appears with the leader's reason, when written, and with the room's two rounds side by side [9, 23].

Refusals: no speed bonus, streaks, multipliers, or wagers; no timer that scores or locks by itself; no public ranking of individuals by default and never a full ranking; no punishment display (no red cross, buzzer, "Wrong," shrinking score, or vibration, T15); no standings flashed between questions; no podium, confetti, or sound; no points for agreement or for the first answer; no AI marking or AI-written explanations (AGENTS.md); nothing saved after the room ends but each person's own file and the leader's counts.

---

## 3. The leader's flow

### Setting it up

In the plan file (session-plan.js), a `question` part gains two optional fields:
- `correct`: a list of choice numbers (1-based, as answers already are). One or several.
- `why`: the reason, one or two sentences, up to 280 characters.

And the session gains an optional `quiz` setting: `{ teams: true, nicknames: false }` (teams on when table groups exist; nicknames off).

In the leader's Ask a question form, each choice row gets a "Correct" check toggle (`aria-pressed`, 48 px) and, once one is marked, a "Why" field. Marking a choice is what makes a quiz question (judgment: no separate switch, Q1).

Which kinds: `choice` and `multi` only. **Judgment:** a scale is an opinion; rank, sort, dot, and mark have no single answer; typed answers need human marking, a top host complaint [26].

Right means:
- `choice`: the person picked any choice marked correct (several correct choices are each accepted).
- `multi`: the person's set of picks equals the set marked correct. **Judgment:** partial credit invites guessing every box; an exact match is what "several choices" asks for, and the result screen shows which they missed.

### The reveal sequence

The buttons appear one at a time in the question card, so the next step is always the obvious one (the `K.actions` pattern the card already uses):

1. **Ask.** The leader's card shows "7 of 24 answered, 3 right" (leader only), the cue for Mazur's 30 to 70 band [10].
2. **Lock answers** (the existing `close`).
3. **Ask again** (the existing `again`; offered first between 30 and 70 percent right): the leader prompts "find someone who answered differently" or uses Turn to your neighbor, then locks round two. Or **Show the answer** directly (offered first above 70 or below 30) [10].
4. **Show the spread** (the existing `reveal`), optional after any lock; two rounds side by side.
5. **Show the answer.** The projector marks the correct choices and shows the reason; each phone shows its own result; points are counted, once.
6. **Team standings** and, if on, **Nickname board**, any time after a Show the answer.

Answer again is offered before the reveal, never after (judgment: after the answer is shown, a second round measures memory of the reveal, not reasoning). Round two scoring: the final round is the one scored (Q3). Someone who answered only in round one is scored on round one; someone who answered only in round two is scored on round two (judgment: people come and go, and a late arrival should not lose the question).

---

## 4. Scoring

### Tables: correctness, not agreement

When table groups exist and `quiz.teams` is on, each Show the answer adds to each table:

`table points += round(10 × members right on their final answer ÷ members of the table at the lock)`

**Why correctness, not agreement.** Agreement rewards the group for converging, which is exactly the conformity Perez found the bar graph produces [11], and it would pay a table for agreeing on a wrong answer. Correctness made of each person's own answer is Slavin's "group goal plus individual accountability," the combination with the clear effect [19]. A table gains most by making sure every member understands, which is what the talk step is for.

**Why divide by members, not answers.** Dividing by answers rewards a table whose unsure members sit out (judgment). Dividing by size at the lock makes every answer count and evens tables of 3 and 4 (`tables` deals sizes within one); a member who left before the lock does not count.

Standings: tables in order of points, ties share a place and are listed by letter. **Judgment:** ranking tables is acceptable because it ranks groups that just worked together, the list is short, and points come from understanding, not speed [19]. The leader may hide standings for the whole quiz.

### Individuals: private by default

Each person gets 1 point for each quiz question right on their final answer. Their phone shows their own result after each Show the answer, and their running count only on the result screen ("3 of 5 right"). Nobody else's phone ever sees it (Q5).

Optional "How sure?": after answering, two buttons, Sure and Not sure (48 px, skippable). Never scored. On the result screen, a confident miss adds one line: "You were sure. Worth a second look." The file keeps the mark. Off by default, a leader setting (judgment: useful, but one more tap per question [20, 21]).

### The nickname board

Off by default; the leader turns it on per quiz (`quiz.nicknames`). It is drawn only when the leader presses Nickname board.

- Shows the **top 5** nicknames by points, with ties sharing a place. If the fifth place is tied, every tied name shows, up to 8 lines (P4's cap logic), then "and 3 more tied."
- Within a tie, alphabetical.
- Never shows anyone with 0 points, anyone who skipped the nickname, or any count of how many are below.
- One line under it: "Points for answers right after talking." (a fact the room cannot see, so it meets the caption rule).

**Why by points, not alphabetical.** Ben asked for a way to "compete," and an alphabetical list of everyone exposes who is missing from it (judgment). A short top list with ties shows those who enjoy competing and nothing about anyone else [16]; anyone who would rather not simply skips the nickname.

---

## 5. Nicknames

**When asked.** Only after the leader switches nicknames on, once per phone per room, at the phone's next pause (waiting or locked): "What should we show for you?", one field, Show it, Pick one for me, Skip. A phone joining later sees it right after the name moment. DESIGN-KIT.md's rule ("The name is one skippable first moment ... never shown again") must be amended first: "and, only when the leader turns on nicknames, one skippable nickname moment."

**Pick one for me** offers an adjective-and-animal pair from a person-written list, up to three tries, as Kahoot's generator does [25]. **Judgment:** it heads off most profanity and impersonation.

**Rules** (server, in room-logic.js):
- 2 to 20 characters after collapsing spaces; letters, digits, spaces, apostrophe, hyphen, period. No `@`, no `/`, no address.
- **Unique** in the room, compared case-insensitively with spaces removed. A taken nickname is refused with "Taken. Try another."
- **Not a real name in the room.** Refused if it matches (same comparison) any name a person gave in the name moment, including the leader's, other than the person's own. The message is the same "Try another," so the refusal reveals no one's name (judgment).
- **A word filter**: a short list of slurs and obscenities kept in `room-logic.js`, matched on letters with common substitutions (0 for o, 1 for i, 3 for e, 4 for a, 5 for s) and spaces removed. A match is refused with "Try another." This catches the obvious and nothing more; Kahoot uses the same approach and still needs a removal tool [25].
- **The leader's Hide**: in the leader's list, each nickname has a Hide button. A hidden nickname never appears on the board; the person's phone is asked for a new one (one more nickname moment), and keeps playing. No one is removed from the room for a nickname.

**Who sees what.**
- The leader: always, as "Nickname (Name)" in the quiz section of their controls, and only there.
- The projector and other phones: only on the nickname board, only while it is up, only the top lines.
- The person: their own nickname, on their result screen.
- The Recap: never. Your page: their own nickname only.

**Relation to real names.** The real name stays leader-only, unchanged (PLAN.md decision 1; `anonymous()` already blanks names for everyone else). The nickname is a separate field keyed by the phone's pid, never sent to the projector except as a board line, and never joined to the real name anywhere but the leader's list.

---

## 6. Screens

All within the in-person rules (one moment at a time, T1 to T17, P1 to P5).

### The attendee phone

| State | What it shows |
|---|---|
| Nickname (only when the board is on) | "What should we show for you?", a 16 px field, Show it (primary), Pick one for me (outline), Skip (text). All 48 px. |
| Answering | Exactly as now; no clock, no points. With "How sure?" on, Sure and Not sure under the choices. |
| Locked | "Answers are in" and the person's own choice, with a lock icon. In round two, also "First answer: B" (the existing `ownRounds`). |
| Spread shown | Same as Locked; the chart stays on the projector so eyes go up (judgment). |
| Result for me | Right: a check icon and "Right". Not right: a neutral circle icon and "The answer: C. Your answer: B." Then the leader's reason, at body size. In two rounds, a line "Changed to right" or "Right both times" when true. Then small: "3 of 5 right". If a confident miss: "You were sure. Worth a second look." No red, no cross, no "Wrong" [24]. |
| Team standings up | The person's own table only: its shape, letter, and "Table A: 34 points". Never other tables' numbers. |
| Nickname board up | If the person is on it: "You are on the board." Otherwise the Locked or Result screen stays. Never a rank number. |
| End | As now, with Your page from today including the quiz. |

### The projector

| View | What it shows |
|---|---|
| Question | As now. No points, no clock unless the leader started the room clock. |
| Spread | The existing bars; two rounds side by side, first round blue and hatched, second orange-red and solid (P5). |
| Correct answer | The correct bar or bars gain a thick outline, a check icon, and the word "Correct" beside the choice (color never alone, P5). Under the bars, the reason at body size or larger (P1), at most 280 characters. A footnote: "24 answers, with no names." |
| Team standings | One row per table: shape, letter, color (as the table group card), and points in large numerals; ties share a place. Up to 26 rows, in two columns past 8. |
| Nickname board | Up to 8 lines: place, nickname, points. Ties share a place. The caption line from section 4. Never more. |

### The leader's controls

A Quiz section in the question card, only for a question with a correct answer:
- Live line: "7 of 24 answered, 3 right" and a thin bar (leader only).
- The next-step buttons from section 3, one primary at a time: Lock answers, Ask again, Show the spread, Show the answer.
- After a Show the answer: Team standings (when tables exist), Nickname board (when on).
- A ⋮ menu (`PanelControls.menu`) with: Nicknames on or off, How sure on or off, Hide standings for this quiz.
- A Nicknames list (when on): "Nickname (Name)", points, Hide. Sorted by nickname.

All through `PanelControls` (`b`, `menu`, `row`, `segmented`), icons from `PanelControls.ICONS`: check for Correct, lock for Lock answers, eye for Show the answer, list-numbers for standings.

### The Recap

`RunRecord.recap` gains, per quiz question: `correct` (choice numbers), `why`, and per round `right` (count right) beside `total`. Plus `teams`: final table points by letter, no names. `recapMarkdown` adds under each question "Correct: C", "Round 1: 9 of 24 right; Round 2: 17 of 24 right", and a "Tables" section. No nicknames, no per-person rows (PLAN.md 0c: counts with no names).

### Your page from today

`MyPage.noteAnswer` gains a `quiz` part on the question entry: `{ correct, why, right, sure }`, set when the person's phone receives its own result. `toMarkdown` prints, under each quiz question: "Your answer: B (round 1), C (round 2): right", "The answer: C", the reason, and "You were sure" when marked. A short top line: "Quiz: 3 of 5 right. Table A, 34 points. Shown as Quiet Otter." Nothing about anyone else.

---

## 7. Server messages and room state

In the style of room-logic.js: plain objects, cut to LIMITS, saved with the room (it sleeps between taps and wakes from storage, so a key held only in memory is lost: found December 13, 2026), erased by deleteAll when the room ends, and the key and the reason never sent to a phone or projector before the reveal.

### New LIMITS

`why: 280, nick: 20, quizScored: 60, nickTries: 3, boardTop: 5, boardLines: 8`.

### Room state

```
room.quiz = {
  on: true,                // set by the first ask with a correct answer, or by 'quiz'
  nicknames: false, sure: false, hideStandings: false,
  board: null,             // null | 'teams' | 'nicks'  (what the projector shows)
  seq: 0,                  // questions scored
  scored: { [firstId]: true },               // a question counts once
  pts: { [pid]: n },                         // individual points
  tbl: { [mark]: n },                        // table points
  nick: { [pid]: { n: 'Quiet Otter', hidden: false } },
  sure: { [questionId]: { [pid]: true|false } },
  right: { [firstId]: { r1: n, r2: n, total1: n, total2: n } } // for the Recap
}
room.question.key = [3]      // correct choices; never in publicRoom
room.question.why = '...'    // never in publicRoom until shown
room.question.shown = false  // true after 'quizShow'
```

`blank()` gains `quiz: null`. `again` copies `key` and `why` to round two.

### Host-only messages (added to HOST_ONLY)

| Message | Does |
|---|---|
| `ask` (extended) | Takes `correct: [n]` and `why` for `choice` and `multi` in a room in person; checks each is a real choice; stores them as `key` and `why`. Refused for other kinds ("That kind of question has no correct answer here."). |
| `quiz` | `{ nicknames?, sure?, hideStandings?, off? }`. `off` clears room.quiz. |
| `quizShow` | Requires a closed question with a key. Marks `shown`, scores once (section 4), records `right`, sends each phone its own result. Refused while answering is open ("Lock answers first."). |
| `quizBoard` | `{ show: 'teams' | 'nicks' | null }`. `'nicks'` refused unless nicknames are on; `'teams'` refused without table groups. |
| `nickHide` | `{ pid }`. Hides that nickname and asks that phone for a new one. |

All refused outside a room in person with `IN_PERSON`, as `again` and `tables` are.

### Attendee messages

| Message | Does |
|---|---|
| `nick` | `{ name }` or `{ pick: true }` or `{ skip: true }`. Checked by `nickOk()` (length, characters, uniqueness, real names, filter). Replies only to that phone with `nickResult`. |
| `sure` | `{ id, sure: true|false }` for the open question, when `sure` is on. |

### What each device is sent

| Device | Gets |
|---|---|
| Leader (host and paired leaders) | `quizHost`: `{ live: { answered, right }, key, why, nicks: [{ pid, nick, name, pts, hidden }], tbl, settings }`. The full key from the ask on. |
| Attendee phone | In `room` (slim): `question` as now (no key); after `quizShow`, `answer: { correct, why }`; `quiz: { on, nicknames, board, askNick }` where `askNick` is true only for that phone. Its own `quizMine`: `{ id, right, round, changed, pts, of, table: { mark, pts }, sure }`, sent to that pid alone (as `mine` is). |
| Projector | In `room`: `answer` after `quizShow`; `quizBoard`: `{ teams: [{ mark, size, pts, place }] }` or `{ nicks: [{ nick, pts, place }], more: n }`, only while the board is up. Never `key` before shown, never `pts` by pid. |

`publicRoom` adds `answer` only when `question.shown`; it copies `question` field by field today, which is the guard against leaking `key` (test 1). `quizBoardPublic(room)` is the only function that pairs a nickname with points outside the leader's view. Meet and Zoom never see `answer`, `quiz`, or `quizMine`.

### Tests the builder must write

In `tools/test/in-room-quiz.test.mjs`, each with a negative control seen to fail first:

1. **No leak before the reveal**: serialize `publicRoom`, `anonymous`, `slim`, and the projector body in every state before `quizShow`; no key, no `why`. Control: a `publicRoom` that spreads `...q` fails.
2. **Only the final answer scores**: wrong then right is 1, right then wrong is 0. Control: a round-one scorer fails.
3. **No time in scoring**: answers seconds or an hour apart score the same. Control: a scorer reading `now` fails.
4. **Scored once**: `quizShow` twice adds once.
5. **Tables divide by members at the lock**. Control: dividing by answers fails.
6. **Agreement earns nothing**: a table agreeing on a wrong answer gets 0.
7. **Results reach one phone**: `quizMine` only to its pid (worker test, as `in-room-pulse.test.mjs`).
8. **Nickname rules**: refuses duplicates, another's real name or the leader's, filtered words with substitutions, addresses; accepts one's own name.
9. **Board top only**: at most 5 places, ties to 8 lines, no zeros, skippers, or hidden nicknames.
10. **Nicknames leader-only** while the board is down.
11. **Refused outside a room in person** and for other kinds.
12. **Saved with the room, erased at its end**: the key lives in storage under the room's own key (never sent to a device before the reveal); room end clears it. Check: tools/test/in-room-hibernation.test.mjs.

Also: `in-person-moment.test.mjs` (nickname moment only when on, once; no cross, "Wrong," or red on the result), `touch-targets.test.mjs` (48 px), `projector-reading.test.mjs` (icon and word on the correct mark, reason at body size, board capped), `in-room-your-page.test.mjs` (only one's own answers and nickname), `run-record.test.mjs` (counts and table letters, no nicknames), and Meet's and Zoom's suites unchanged.

---

## 8. Phased build

**Phase 1: correct answers and the reveal (smallest useful).** `correct` and `why` on `ask` and in the plan file; `quizShow`; the projector's correct mark and reason; the private result on each phone; the leader's live share right; Your page marks; the Recap's right counts. No points, no nicknames. This alone delivers retrieval, discussion, and explained feedback [1, 3, 8, 9]. Tests 1, 3, 4, 7, 11, 12.

**Phase 2: table points.** Table scoring, Team standings on the projector, the person's own table on their phone, Recap tables, Hide standings. Tests 2, 5, 6.

**Phase 3: nicknames and the board.** DESIGN-KIT amendment first; the nickname moment, Pick one for me, rules and filter, the leader's list and Hide, the board. Tests 8, 9, 10.

**Phase 4: refinements.** How sure, the leader's 30 to 70 hint on which button comes first, plan-page authoring of `correct` and `why`, the Drive run record. Then a real-room run on the iPhone, the PC, and the Mac projector, recorded in README.md.

### Risks

- **Quiz drift** (every question becomes a test): per-question opt-in, no session-wide switch (judgment).
- **Shame on a public miss**: private results, no bottom of any list, table shares [12, 13, 24].
- **Conformity at tables**: spread hidden before round two by default [11]; only correctness scores.
- **Answer leaks** from a future change that spreads the question object: test 1 and its negative control [23].
- **Nickname abuse**: picked nicknames, Hide, off by default, nothing kept [25]. **Names guessed through refusals**: one generic "Try another."
- **Leavers** skew shares: divide by members at the lock.
- **Broadcast cost**: one small `quizMine` per phone per reveal, within the 150-phone load measured (LOADTEST-RESULT.md); include a reveal in the 300-phone run (judgment).
- **Meet and Zoom regressions**: every message gated on `inperson`; existing suites unchanged.

---

## 9. Recommendation for Ben

Build it, in four phases, starting with Phase 1, which is useful without any points: correct answers, the talk-then-reveal sequence, the leader's reason on the projector, and each person's private result in their file. That is the part the research supports most strongly [1, 3, 8, 9]. Add table points next, then nicknames.

Default settings:
- A question is a quiz question only when the leader marks a correct answer.
- Run: lock, talk, answer again, show the answer; the spread before round two hidden unless the leader shows it.
- Tables scored by correctness on the final answer, shares of each table; standings shown only when the leader asks.
- Individual results private on each phone; "How sure?" off.
- Nicknames and the nickname board off; when on, the top 5 with ties, never the bottom.
- No timer, no speed points, ever.

Decisions only Ben can make (ask as multiple choice when reached): whether the nickname board should be top 5 (recommended) or top 3; whether table standings should be on by default when tables exist (recommended: off until shown); and whether "How sure?" should start on.

---

## Sources

1. Adesope, Trevisan, and Sundararajan (2017), Rethinking the use of tests: a meta-analysis of practice testing, Review of Educational Research 87(3). https://education.wsu.edu/documents/2018/01/rethinking-use-tests.pdf/
2. Roediger and Karpicke (2006), Test-enhanced learning. https://pubmed.ncbi.nlm.nih.gov/16507066/ (as cited in RESEARCH.md)
3. Butler and Roediger (2008), Feedback enhances the positive effects and reduces the negative effects of multiple-choice testing. https://pubmed.ncbi.nlm.nih.gov/18491500/
4. Wisniewski, Zierer, and Hattie (2020), The power of feedback revisited, Frontiers in Psychology. https://www.frontiersin.org/articles/10.3389/fpsyg.2019.03087/full
5. Butler, Karpicke, and Roediger (2007), The effect of type and timing of feedback on learning from multiple-choice tests. https://pcllab.github.io/downloads/2007/2007_Butler_Karpicke_Roediger_JEPA.pdf
6. Smith and Kimball (2010), Learning from feedback: spacing and the delay-retention effect. https://www.ou.edu/memorylab/pdfs/SmithKimball_2010_LearningFromFeedback_ms.pdf
7. Crouch and Mazur (2001), Peer instruction: ten years of experience and results. https://mazur.harvard.edu/publications/peer-instruction-ten-years-experience-and-results (as cited in RESEARCH.md)
8. Smith et al. (2009), Why peer discussion improves student performance on in-class concept questions, Science 323. https://serc.carleton.edu/resources/40584.html (as cited in RESEARCH.md)
9. Smith, Wood, Krauter, and Knight (2011), Combining peer discussion with instructor explanation increases student learning. https://www.lifescied.org/doi/10.1187/cbe.10-08-0101
10. Mazur, peer instruction talk slides (the 30 to 70 percent flow). https://projects.iq.harvard.edu/sites/projects.iq.harvard.edu/files/mazur/files/talk_2413.pdf ; range attributed to Lasry et al. (2008): https://blogs.ubc.ca/teachingamongtrees/2021/11/21/are-you-using-think-pair-share-correctly/
11. Perez et al. (2010), Does displaying the class results affect student discussion during peer instruction?, CBE Life Sciences Education 9(2). https://lifescied.org/doi/10.1187/cbe.09-11-0080 (percentages from a secondary listing; check the article before quoting them outside this file)
12. James (2006), The effect of grading incentive on student discourse in Peer Instruction, American Journal of Physics 74(8). https://experts.nau.edu/en/publications/the-effect-of-grading-incentive-on-student-discourse-in-peer-inst/ ; summary: https://derekbruff.org/?p=197
13. CBE Life Sciences Education (2021) on Kahoot and clickers, citing Cooper et al. (2018) on accuracy points and anxiety. https://lifescied.org/doi/10.1187/cbe.20-08-0187
14. Wang and Tahir (2020), The effect of using Kahoot! for learning: a literature review, Computers and Education 149. https://research.gold.ac.uk/id/eprint/39435
15. Hanus and Fox (2015), Assessing the effects of gamification in the classroom, Computers and Education 80. https://dblp.org/rec/journals/ce/HanusF15 (findings from abstract and secondary citations)
16. Leaderboard reviews noting harm to low achievers: https://trepo.tuni.fi/bitstream/10024/130150/1/GaLA_Conf_2020_paper_leaderboard.pdf ; https://par.nsf.gov/servlets/purl/10510520
17. Kahoot blog (vendor summary), September 14, 2026. https://kahoot.com/blog/2026/09/14/kahoot-impact-high-stakes-lecture-courses-benefit-from-low-stakes-game-based-review/
18. Tidbits Trivia, `js/firebase.js` (`liveSubmit`, server timestamp comment) and `js/engine.js` (`ScoreRules.points`).
19. Slavin, cooperative learning reviews (group goals and individual accountability). https://files.ascd.org/staticfiles/ascd/pdf/journals/ed_lead/el_199102_slavin.pdf ; https://www.successforall.org/wp-content/uploads/2022/04/Classroom-Applications-of-CL.pdf
20. Sparck, Bjork, and Bjork (2016), On the learning benefits of confidence-weighted testing, Cognitive Research 1:3. https://link.springer.com/article/10.1186/s41235-016-0003-x
21. Butterfield and Metcalfe, hypercorrection of high-confidence errors (reviewed in). https://pmc.ncbi.nlm.nih.gov/articles/PMC3079415
22. Tidbits Trivia, DECISIONS.md, Decision 034 (Trivia Night is device-agnostic, host-paced, everyone-plays).
23. Tidbits Trivia, docs/LIVE-ROOM-CONTRACT.md (`poll`, `answer`, `story` and `source`, `meta/names`, the leak proof, the 2026-09-10 closure).
24. Tidbits Trivia, DECISIONS.md, Decision 022 (no dark patterns; "the wrong-answer screen teaches, never shames").
25. Kahoot support, How to handle inappropriate nicknames. https://support.kahoot.com/hc/en-us/articles/115002201267 ; nickname generator: https://kahoot.com/blog/2019/03/08/tips-keep-kahoot-nicknames-appropriate/
26. Tidbits Trivia, docs/EVENT-TRIVIA-COMPETITIVE.md, section 4 (hosts' complaints: manual score correction).
