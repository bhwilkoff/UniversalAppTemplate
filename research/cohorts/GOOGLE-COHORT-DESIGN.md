# A cohort people join with Google, dated by polls, and a way to clean up

Design for Ben's request of December 14, 2026 (the #NoSilos cohort for the Diversity, Equity, Belonging, and Inclusion committee). Written by the designer; nothing here is built. Read with DECISIONS.md ("Google sign-in beside GitHub", "Any Google account leads to your GitHub account", "Whoever has the call's link is part of the cohort", "A cohort of any shape", "The end-of-cohort survey"), PAGES.md, JOURNEYS.md, and COHORT-DESIGN.md, which stay binding.

Ben, December 14, 2026, verbatim:

> "I'd like to create a cohort for members of the Diversity Equity Belong and Inclusion committee that are focused on creating an environments of #NoSilos that help us to allow for better collaboration and transparency across teams. However, I need to use a survey for each of the sessions that we want to hold (including the first one). When I go to choose a cohort for 'Your own course' which is the correct way to do this kind of work, it requires that I enter in a first date of the cohort. Can you further enable the ability for us to create this cohort within Human Shaped with particular attention being paid to everyone in this cohort only having access to (and understanding of) their own Minerva University Google Account. Can you make sure that the cohort creation pathway is fully optimized for this use case. Also, there are still A LOT of 'delete me' components throughout my account with almost no way to actually delete them through the interface. Can you allow for that so that I can clean up my account?"

His answers the same day: sign-in "should login to their Minerva Google accounts and that should serve as their entry point and identity for the cohort. However, I don't want to make that exclusive ... I don't want to create any barriers for them joining a meeting or the cohort in general." Surveys: "We would never want that to be a default for a cohort. We would do a survey at the end of each cohort." Dates: "SURVEYS ARE DIFFERENT THAN POLLS. Polls are asking for times. Surveys are questions you ask when you need feedback. The date should be 'Not Decided' and it should be decided by a poll."

So: **each session's date comes from a time poll, the first included; the first date is never required; the survey stays one at the end of the cohort, and a session survey exists only when a leader adds one.**

## What is true today (measured December 14, 2026)

- **Joining needs GitHub.** `private.enrollment_needs_github` (migration 20261004060000) refuses any enrollment without `github_login`. Yet 51 of the 58 profiles in the live database have no GitHub: Google accounts made by the Meet panel and call guests. Google identity already works; only membership refuses it.
- **Merging exists, one way only.** `offer_account_merge` / `accept_account_merge` (20261112060000) move a Google-only account's Google sign-ins onto a GitHub account. The receiver must have GitHub, and the empty account is removed only when `rows_owned` is 0, so a Google account that has already joined or answered could never be merged.
- **The first date is not required by the database or the form's checks** (`cohorts.starts_on` is nullable; `formProblem` never asks for it). What Ben met is the page: for Your own course it shows a bare date field under "Its first day" with no "Not decided" choice, and the setup step "Add the sessions" counts as done only when every session has a date. The page reads as required, and there is no way to say "a poll will decide."
- **Polls ask for weekly times, never dates** (DECISIONS.md, October 9: `days` are weekdays 0 to 6, read on the dates of the first week). A poll can be for a cohort (`time_polls.cohort_id`) but not for one session, and `time_poll_to_cohort` sets a weekly time, which a custom cohort has no use for.
- **Poll answers have no account**: a name, an email, and a secret in the browser. A signed-in member's answer is not tied to them, so Waiting for you cannot know who has answered.
- **Open means listed.** A cohort is joinable only when `open`, and every open cohort is on /cohorts/ for anyone. There is no invite-only cohort.
- **Delete exists only for the easy cases**: a cohort while it is a draft (`cohorts_delete`), a survey before it is sent (`surveys_drop`), a poll and an exchange by their maker, a session with nobody's work in it (`sessions_keep_work`). A Drive session file can be opened from /plan/ and the add-on's Your sessions, never removed.

## Part A: the identity path

### A1. The rule

**Your Google account is your identity in a cohort. GitHub is one more sign-in a person may add, never a condition of joining, answering, or being in a call.** One person is one Human Shaped account, holding any number of Google sign-ins and at most one GitHub.

### A2. Joining with only Google

1. **Drop `private.enrollment_needs_github`.** Replace it with nothing: every path that needed GitHub (`cohort-access`, reminders) checks for it itself. `cohort-access` skips a member without `github_login` and records `github_access.state = 'no_github'`, so nothing fails and nothing retries (memory: never retry the same failures).
2. **The Google button is the Google Identity Services button we already use** (`HSGoogle.mount`, `auto_select: false`). It lists every Google account in the browser and shows "Continue as" with the account's picture and address, so several accounts in one browser never break it: the person picks one. Never pass `hd`: Google uses it to narrow the chooser, which is a barrier. Never turn on One Tap's auto sign-in on a join page.
3. **The calendar address is the Google address the person joined with** (JOURNEYS.md decision 1, "the sign-in email"), written to `calendar_contacts` at join, changeable in Your work. No address is ever typed.
4. **A Google-only member is a member everywhere `private.in_cohort` counts**: This week, Sessions, each session's page, polls, surveys, exchanges, Try my app, People, Your work, the Meet panel and stage.

### A3. Which account am I in? The account chip

One shared component, `AccountChip` (in `site.js`): the Google or GitHub mark, the picture, the name, and the address, e.g. `[G] Ana Ruiz  ana.ruiz@uni.edu`, with **Switch account** beside it. It is the answer to "which account am I in," by interface, not a sentence. It appears:

- in the header's account menu, on every page;
- on the join card, before the person presses Join this cohort;
- at the top of a poll and a survey while answering (see A7);
- in the Meet panel's account line.

Switch account signs out of this site only (`signOut({ scope: 'local' })`, never the default "everywhere") and reopens the Google chooser.

### A4. "Suggest an account" (not a restriction)

A cohort setting in Settings and on the new-cohort page: **Suggested account: [ minerva.edu ]** (empty by default). It does two things and nothing more:

- the join card shows one line under the Google button, a fact the person cannot see by looking: "Most people here use a minerva.edu account."
- when the chosen account's address is elsewhere, the account chip gets a quiet mark, `Not minerva.edu`, with Switch account. The Join button is unchanged and works.

No policy, trigger, or function reads this setting. A policy test proves a personal Gmail account joins a cohort that suggests minerva.edu.

### A5. A second Google account, or GitHub later: merge, never lock out

The proof stays what DECISIONS.md set: holding both sign-ins at once. What changes is who can receive.

- **Adding a sign-in to the account you are in** is the first route and needs no merge. /account/ lists your sign-ins and offers Add a Google account and Add GitHub (Supabase `linkIdentity`). `on_identity_linked` already fills the GitHub name.
- **When a second account already exists** (the person signed in with their personal Google in Meet, and with Minerva on the site), the account they are in offers a code and the other account accepts it, as today, generalized:
  - `offer_account_merge` may be called by any account that holds no GitHub.
  - `accept_account_merge` may be called by any account. **The receiver is the account with GitHub if one has it; otherwise the account that joined the cohort first** (the older `enrollments.joined_at`, then the older account). The page decides which side calls which; the database checks the rule.
  - `private.move_member_rows(src, dst)` moves what a member owns, by a named list, not by every foreign key: enrollments, calendar contacts, time poll answers (`user_id`), survey answers, call guests (and `member_id` ties), prep answers, live answers, workbook answers, exchange posts, shares, reminder choices. On a clash (both enrolled, both answered one survey or one poll), the receiver keeps the row with the later `updated_at` and the other is deleted. A survey's count of answers never goes up by merging.
  - Then the source's Google sign-ins move (as today) and the source account is removed if `rows_owned` is 0; anything left (a board note, a role-change log) stays on an account that only says who.
- **Where it is offered:** when a Google account with nothing in it opens a cohort's join link, the panel, or /account/, it sees the chip and one choice row, "Already in this cohort with another account?", with two buttons, **Use my other Google account** and **Use GitHub**, plus Not now. Not now continues: on a join link it joins this account; in Meet it is a guest (the call link is membership).
- **In Meet,** the panel no longer asks a new Google account for GitHub. If the Google account is a member, it is in. If it is new, it gets the row above or goes on as a guest a leader can tie, as today.

### A6. What depends on GitHub, and what a Google-only member gets instead

The least that works, all $0, no new services, no new Google scopes (the verified Calendar and Meet scopes and `drive.file` are enough).

| Today on GitHub | For a Google-only member |
|---|---|
| Joining (`enrollment_needs_github`) | Removed (A2). |
| Conversation (repository Discussions) | **A cohort can have no repository.** For a custom cohort, Make the GitHub repository becomes an optional setup step, and while there is none, Conversation and Files are not in the cohort's row of sections (interface, not explanation). The cohort talks in its **Exchanges**, which live in members' own Drives and need only Google. A cohort that does have a repository shows Google-only members its threads read-only through `github-read`, with Reply on GitHub that opens Add GitHub. |
| Files (repository folders) | Absent without a repository; a session's readings and links are on its page. |
| Reminders (a private repository per person) | **Waiting for you and the calendar.** A session is a Google Calendar invitation once its poll settles. For a new poll or survey, the leader presses **Write to everyone**, which opens the leader's own mail with members' calendar addresses in Bcc and the link in the body, in words the leader can change. Members who have GitHub also get the GitHub reminder. Nothing sends from meet@ (DECISIONS.md, November 4). |
| Your work: issues that mention you, app issues | Leader notes, moment feedback, and feedback on shares, which are in the database; the GitHub rows simply do not appear. |
| Organization invitation, repository role | Not shown. People shows a leader `No GitHub` as a fact on that person's card, never a warning. |
| Credentials | Unchanged (they are signed by the site, not GitHub). |

### A7. Names, and the confidential survey

- **The cohort sees a person by their Google name** (People, the roster in Meet, poll answers to the leader). That is the same name Google shows in the Meet call, so nothing new is revealed.
- **A survey is confidential**, as decided December 9: leaders read answers only through `survey_results`, without names, only once three or more have answered, a name only beside a learner who chose follow-up. Two additions:
  - **Who has answered is never shown to a leader**, only the count; with an eight-person committee, a list of who answered would undo the threshold.
  - **A merge never adds an answer** (A5), and moving answers keeps their ids out of every leader-readable row.
- **On screen, a component carries it, not a paragraph.** While answering, the chip reads `[G] Ana Ruiz` beside a `Confidential` badge (a lock icon) on a survey, and beside a `Named` badge on a poll, because the leader does see a poll answer's name. The two badges are one component (`PrivacyBadge`) with two states, so the difference is the same everywhere.

## Part B: the creation path for Your own course

### B1. The decisions

- **First date: optional,** with a visible choice.
- **Every session can be made without a date**, and an undated session's one action is **Poll for a time**.
- **A session poll asks for dates and times, not weekly times.** It reuses /times/ (pages, grid, time zones, calendar check, signed-out answering, the leader's own times) with one new kind.
- **The page counts; the leader chooses** (October 9 rule). Choosing a time sets the session's date, closes the poll, and makes the calendar event the way it is made today.
- **An invite-only cohort** joins by its link and is never listed on /cohorts/.
- **Surveys:** one at the end of the cohort, as now. A leader may add a survey for one session from that session's page; it is never a default and never offered on its own.

### B2. Data

- `cohorts.listed boolean not null default true` and `cohorts.invite_token` (122 random bits, as polls use). The join policy accepts an open cohort only when `listed`; an unlisted one joins through `join_cohort(token)`. Anonymous reads of cohorts (20261211160000) and /cohorts/ show only listed ones.
- `cohorts.details.suggest_domain` (text, A4). Read by pages only.
- `time_polls.session_id uuid references sessions on delete cascade` and `time_polls.kind text not null default 'weekly' check (kind in ('weekly', 'dates'))`. For `dates`, `starts_on` is required and `days` are day offsets 0 to 13 from it (two weeks to choose from), so a slot stays `day * 1440 + minute` and the grid, tally, and answer functions are unchanged in shape. One open poll per session (a partial unique index).
- `time_poll_answers.user_id uuid references profiles on delete set null`, filled when a signed-in person answers (name prefilled from Google, no email asked: their calendar address is known). Signed-out answering stays.
- `settle_session_poll(poll, slot)`: the poll's leaders only, not an agent; sets `sessions.starts_at` from the date, minute, and the poll's zone; closes the poll; returns the session. The leader's page then runs `CalendarLib.sync({ makeCalls: true })` for that session with the leader's token, which makes the event and its Meet call exactly as today.
- `surveys.session_id uuid references sessions on delete cascade`, nullable; null is the cohort's survey.
- `my_open_items()` gains three branches: for a member, an open session poll they have not answered (`kind 'poll'`); for a leader, a session with no date and no open poll (`'undated'`), and a session poll with answers waiting to be chosen (`'choose'`).

### B3. The new-cohort page, for Your own course

The form keeps PAGES.md rule 2 (making is its own page, saving lands on the thing). For Your own course it becomes five questions; the weekly course's form is unchanged.

1. **What will people call it?** `#NoSilos` (address shown, as now).
2. **Who is it for?** One line.
3. **How does it meet?** Your own course (chosen).
4. **When is the first session?** Two choices, the first preselected:
   - `( ) Not decided yet: poll for it`
   - `( ) On [date] at [time]`

   Then Minutes each (60) and Time zone, as now.
5. **Who can join?** Two choices:
   - `( ) People with the link` (unlisted, the default for Your own course)
   - `( ) Anyone, from the cohorts page`

   Then **Suggested account** [ minerva.edu ] (optional).

Removed from this form: Where does it stand (a new custom cohort is saved open and unlisted; a leader can make it a draft in Settings), the GitHub repository question (it moves to Settings, Make a repository, optional), and What will people practice (on each session's page). Capacity moves to Settings. Button: **Make the cohort**. Saving makes Session 1 with no date and lands on the cohort's This week.

### B4. The clear path, on the cohort's This week

A custom cohort's setup steps (`cohortSetupSteps`) become, in order, each a row with its state and one button, done ones collapsed to a tick:

1. **Invite people**: **Copy the invitation link** (the unlisted link), and **Write to everyone** once someone has joined. State: `3 joined`.
2. **Poll for Session 1**: **Make the poll**, which opens /teach/times/new/?s= with the title, zone, minutes, and session filled in, the next two weeks offered, and the leader's usual parts of the day. State: `No poll` / `5 answered` / `Scheduled`.
3. **Choose the time**: appears once the poll has answers; opens the poll's page with **Use this time** on each of the five best times.
4. **Send calendar invitations**: done by the same press when the leader's calendar is connected; otherwise one button, as today.
5. Optional, as today: Add Human Shaped to Google Meet, Read the first session's plan.

"Make the GitHub repository" and "Open the cohort" leave this list for a custom unlisted cohort. When Session 1 has a date, the steps give way to the ordinary This week (Next session leads, COHORT-DESIGN.md rule 5).

### B5. Every later session

- **Sessions** lists every session; an undated one shows `No date` and, for leaders, `Poll for a time` or the poll's state (`4 answered`).
- **Add a session** makes the next one undated and opens its page, where the date field has the same two choices as B3 question 4.
- A session's page holds its poll's row (one home: the poll itself is on /teach/times/poll/; PAGES.md rule 3).

### B6. The poll, for a member

- Signed in: the poll opens inside the cohort's look, with the account chip and the `Named` badge; no name or email to type; the grid shows real dates on the person's own clock. Answers can be changed until the leader chooses.
- Signed out, or not yet joined: the existing /times/ page, unchanged, so nobody is stopped.
- When the leader chooses, the member's Waiting for you row disappears and the session's invitation arrives at their calendar address.

### B7. Waiting for you

| Who | Row | Opens |
|---|---|---|
| Learner | `Answer the poll` (Session 2) | the poll |
| Learner | `Answer the survey` (end of cohort, as today) | the survey |
| Leader | `Session 2 has no date` with Poll for a time | the new poll, prefilled |
| Leader | `Choose a time` with the count answered | the poll's page |
| Leader | `Send calendar invitations` (as today) | the cohort's This week |

Counts by kind on the home, rows on the cohort (PAGES.md, The signed-in platform). Nothing for someone who has nothing waiting.

### B8. Ben's path, start to scheduled

1. Leading → New cohort → Your own course → `#NoSilos`, Not decided yet, People with the link, minerva.edu → **Make the cohort**.
2. This week → **Copy the invitation link**; paste it into his committee email.
3. Members open it, choose their Google account, press **Join this cohort**.
4. This week → **Make the poll** for Session 1 → **Write to everyone**.
5. Members answer from Waiting for you.
6. **Use this time** → Session 1 is dated, the calendar invitation with its Meet link goes to every member's Google address.
7. Repeat 4 to 6 from each undated session; the survey at the end, as built.

## Part C: deletion

### C1. What is marked "(delete me)" (read-only, December 14, 2026)

Database (SELECT only, every text and JSON column in `public`):

| Kind | Count | Delete today? |
|---|---|---|
| Cohort `(delete me) Survey test` (running) | 1 | No: only drafts |
| Its sessions, titled (delete me) | 2 | No, while they hold work |
| Its sent survey (1 answer) | 1 | No: only unsent |
| Its members (both test accounts or Ben), call guests | 2, 4 | Go with the cohort |
| Live rows naming (delete me): requests, signal, answer, check | 2, 1, 1, 1 | Go with the cohort |

The whole database holds only four cohorts, so the clutter Ben sees is mostly in **his Drive** (benwilkoff@gmail.com, read through the Drive connector):

| Kind | Count | Shown where |
|---|---|---|
| Session files (`.humanshaped`) with (delete me) | 7 | /plan/ and the add-on's Your sessions |
| Exchange video for an exchange already gone | 1 | Drive only |
| Imported Slides deck, `(delete me) Import test` | 1 | Drive only |

Not named (delete me) but test residue Ben may also want gone: 37 `call_runs` he set (a run of a session in a call; they expire, nothing lists old ones), 12 boards, and 3 course imports. Clean up lists none of these unless they belong to something it lists.

### C2. Where each kind is deleted (one home, PAGES.md rule 3)

| Kind | Page | Who |
|---|---|---|
| Cohort | Settings → Delete this cohort | Its maker or an admin |
| Session | its page → Delete this session | The cohort's leaders |
| Poll | /teach/times/poll/ → Delete this poll | Its maker or the cohort's leaders |
| Survey | /teach/surveys/survey/ → Delete this survey | The cohort's leaders |
| Exchange | its page → Delete this exchange (exists) | Its maker |
| Drive session file | /plan/'s list and the file's About → Move to trash | Its owner |

Every one is a `btn-danger` at the foot of its page, never in a list row.

### C3. The confirm, two steps, plain

Step one is the button. Step two is the existing `UI.confirm`, its body built from real counts, its action naming the thing:

> **Delete (delete me) Survey test?**
> 2 sessions, 2 members, 1 survey with 1 answer, and everything said in its calls. It cannot be undone.
> Calendar events still to come are canceled. Recordings stay in your Drive.
> [Delete cohort] [Keep it]

- Counts come from `deletion_preview(kind, id)`, which returns kinds and numbers, never names.
- A cohort or session with work from someone who is neither a leader nor a test account gets one more line, first: `Includes the work of 6 people.` Nothing else changes (Ben decides in Q3).
- A Drive file's confirm says `Moves to your Drive's trash.` and its action is Move to trash, because Drive keeps it for 30 days.

### C4. Other people's things: removed or detached

| Thing | On delete |
|---|---|
| Members' answers, prep, shares, workbook answers, live rows, notes on boards | Removed with the cohort (the cascade), and counted in the confirm. |
| Members' accounts, their apps and app repositories | Untouched; the enrollment goes. |
| Exchanges in the cohort | The exchange row goes; each video stays in its maker's Drive (`drive.file`, theirs). |
| Calendar events | The leader's page cancels events still to come on the leader's calendar before the delete (`calendar_cancel`); past events stay. On meet@'s calendar, the existing cancel path. |
| GitHub repository and team | **Archived, never deleted** (`cohort-access` `archive`), and the team removed. Members' writing keeps its history. |
| Recordings and transcripts in leaders' Drives | Detached: the rows go, the files stay, and the confirm says so. |
| Files in storage (board files, slide pictures, workbook files) | Removed by the page before the call, as `removeBoardFiles` does now; storage needs a read rule for the remover (zero-cost-hosted-backend lesson). |
| Time poll made for the cohort | A weekly poll is detached (`on delete set null`, as now); a session poll goes with its session. |

### C5. The Clean up page

`/teach/clean-up/` in the Leading sidebar after Surveys, a queue page (PAGES.md rule 6): it lists, it does not hold the things.

- **Sections:** Cohorts, Sessions (of cohorts kept), Polls, Surveys, Exchanges, Session files in Drive (the Drive list needs the leader's `drive.file` token, already used by /plan/; until connected, one row with Connect Google Drive).
- **Order:** within each section, anything whose title contains "(delete me)" first, then the rest by date. Each row: a checkbox, the title linking to its own page, and facts (`running · 2 members · 1 survey`).
- **Select all marked (delete me)** above the lists. Nothing is preselected.
- **Delete selected** opens one confirm with the totals by kind, then runs the same per-thing calls one at a time, each row showing `Deleted`, `Moved to trash`, or the refusal in plain words. A refusal stops that row only.
- It lists only what the person may delete (C2); an admin sees their own like anyone.

### C6. What the database needs

- A flag set with `set_config('hs.deleting', id, true)` inside the delete functions; `private.session_keeps_work` returns `old` when `current_setting('hs.deleting', true)` names the session's cohort or the session. Row triggers fire on cascades, so without this a cohort with work could never go. Every other guard on rows that cascade begins with the same check or with `private.only_forgets` (account-deletion lesson).
- `delete_cohort(c uuid)`: not an agent; the cohort's `created_by` or an admin; any status; sets the flag, deletes the cohort, returns counts. `cohorts_delete` stays for drafts.
- `delete_session(s uuid)`: a leader of its cohort; sets the flag; deletes.
- `surveys_drop` widens to sent surveys through `delete_survey(s)` (answers cascade); the table policy stays draft-only.
- `delete_time_poll(p)`: the maker or the cohort's leaders.
- `deletion_preview(kind text, id uuid) returns jsonb`: counts only.
- An audit: every foreign key to `cohorts`, `sessions`, `surveys`, and `time_polls` is listed in a test, each `cascade` or `set null` chosen on purpose; a new table that references them fails the test until it is added.
- Drive: `MyDrive.trash(token, id)` (`files.update` with `trashed: true`); no database change.

## Build order

Small steps, each with its test, each shipped and checked before the next.

1. **Clean up, cohorts and surveys first** (Ben asked twice). Migration `20261215010000_delete_anything_you_lead.sql`: the `hs.deleting` flag in `session_keeps_work`, `delete_cohort`, `delete_session`, `delete_survey`, `delete_time_poll`, `deletion_preview`. Delete buttons on each page (C2), the confirm (C3).
2. **Clean up page** `/teach/clean-up/` with the Drive section and `MyDrive.trash`. PAGES.md row first.
3. **Google members.** Migration `20261216010000_google_members.sql`: drop `enrollments_need_github`; `cohort-access` skips `no_github`; calendar address from the Google sign-in at join. `AccountChip` and Switch account.
4. **Invite-only cohorts.** Migration `20261216020000_unlisted_cohorts.sql`: `listed`, `invite_token`, `join_cohort(token)`, the join policy and anonymous reads; Copy the invitation link; the join card with Google first.
5. **Merging both ways.** Migration `20261217010000_merge_any_two_accounts.sql`: generalized offer and accept, `private.move_member_rows`, clash rules. The choice row on join, panel, and /account/; Meet panel stops asking for GitHub.
6. **Session polls.** Migration `20261218010000_session_polls.sql`: `time_polls.kind`, `session_id`, the `dates` checks, the unique open poll, `time_poll_answers.user_id`, `settle_session_poll`, `my_open_items` branches. TimesLib reads `dates` polls; /teach/times/new/?s=; Use this time with the calendar sync.
7. **The creation path.** The five-question form for Your own course, the custom setup steps (B4), undated sessions (B5), Write to everyone, Suggested account, `PrivacyBadge`. COHORT-DESIGN.md and PAGES.md rows updated first.
8. **Session surveys, opt-in.** Migration `20261219010000_session_surveys.sql`: `surveys.session_id`; Add a survey on a session's page only.
9. DECISIONS.md entries for each step, the session log, and the template upstream of anything generic (merge-both-ways, delete flag) per PROVENANCE.

## Tests

- **Policy suite** (`supabase/tests/test_policies.py`, pgserver, run before every migration is applied), with negative controls:
  - a Google-only account joins an open listed cohort; joins an unlisted one only with the right token; never with a wrong or missing token;
  - a personal-domain account joins a cohort that suggests minerva.edu;
  - `delete_cohort` succeeds on a running cohort holding answers, prep, shares, talk, a sent survey with answers, call guests, and a session poll; refused for a learner, a co-leader who did not make it, and an agent; members' profiles and other cohorts survive; a weekly poll for it is detached;
  - `delete_session` still refuses outside `delete_session` (the trigger holds for a plain DELETE);
  - `deletion_preview` returns no names;
  - merge: Google to Google, Google to GitHub, each direction; both enrolled; both answered one survey (the count stays one); a merge with a stale or reused code refused; an agent refused;
  - `survey_results` still returns nothing under three answers, and never a list of who answered;
  - a session poll: one open per session; `settle_session_poll` only by the poll's leaders; the session's `starts_at` equals the chosen date and minute in the poll's zone across a daylight-saving change;
  - the foreign-key audit (C6).
- **Library tests** (`tools/test/`): `times-lib.test.mjs` for `dates` polls in three zones; `teach-lib.test.mjs` for the custom setup steps in each state; `survey-lib` unchanged; a new `clean-up-lib.test.mjs` for ordering and refusals; `account-chip.test.mjs` for the domain mark.
- **In real windows** (memory: see it in real windows; never the Minerva account): Ben's gmail as leader; benhstest1 as a member who joins with Google, answers a poll, and gets the calendar invitation; a second test Google account in the same browser to prove the chooser and the merge; a Meet call where the member's Google account is recognized with no GitHub step. Then delete the test cohort with Clean up and read the database after (memory: check the data, not the page).

## Risks

- **Dropping the GitHub trigger touches every cohort.** Minerva's open cohort relies on GitHub for conversation; a Google-only joiner there gets a cohort without its conversation. Mitigation: the read-only threads and Add GitHub row (A6), and `no_github` in People.
- **Deleting a cohort deletes people's work**, the very thing "cascade is a data-loss decision" warns about. Mitigation: the count line, maker-or-admin only, the repository archived, Drive files untouched; Q3 lets Ben tighten it.
- **Merge clashes** could drop a survey answer a person wrote twice. The later one wins; tests pin it.
- **Unlisted links get forwarded.** Anyone with the link can join, as anyone with a Meet link is in the call; the leader removes a person in People.
- **Notices rely on the leader's mail.** If Ben forgets Write to everyone, members see the poll only on their home. It is honest and $0; Q2 offers the alternative.
- **Two-week poll windows** may be short for a committee; widening later is a check-constraint change.
- **The Google chooser in Meet's frame** behaves differently from a page; the panel's Switch account must be tried in a real call before it is called done.

## Questions for Ben

1. **Who can join the #NoSilos cohort?**
   a. (Recommended) People with the link only; it never appears on the cohorts page.
   b. Anyone, from the cohorts page, like the course.
   c. Only people the leader adds by address.
2. **How do members hear about a new poll or the end-of-cohort survey?**
   a. (Recommended) Write to everyone: your own mail opens with everyone in Bcc and the link filled in; plus their Human Shaped home.
   b. Their Human Shaped home only.
   c. An email from meet@ (one account sending for every cohort, which you moved away from on November 4).
3. **Deleting a cohort that holds other people's work:**
   a. (Recommended) Allowed for its maker, with the count of people's work in the confirm; the repository is archived, Drive files stay.
   b. Allowed only when every member is a leader or a test account; real cohorts are finished, not deleted.
   c. Allowed only for drafts and finished cohorts.

## Decisions by Ben, December 14, 2026

1. Joining: by the leader's invite link only; the cohort is never listed on the public cohorts page. Any Google account can use the link.
2. Notices: the Write to everyone button (opens the leader's own mail with members in Bcc), plus Waiting for you and calendar invitations. Nothing is sent from the site.
3. Deleting: a cohort's maker may delete it, after a confirm that counts what goes (including other people's work) and says it cannot be undone. GitHub repositories are archived, never deleted; recordings in Drives stay.
