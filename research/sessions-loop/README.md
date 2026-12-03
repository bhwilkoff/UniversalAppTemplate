# Human Shaped Sessions: the three-track loop

Started December 3, 2026. Ben asked for three large scopes of work, done in
an autonomous loop until the research, building, and testing are complete:

> 1. I'd like to continue building out both the capabilities and designs for
> what can be accomplished in a Human Shaped Session (both on the Plan page and
> in the Google Meet room itself). I'd like to make sure that all of the
> capabilities we documented within Forum have an improved version inside of a
> Human Shaped session. This includes watching synced videos together in a
> Google Meet. In addition, we should also be able to collaboratively interact
> with more of the main stage (i.e., learners and leaders can impact the content
> on the stage, together). I'd also like for the capabilities of the Interactive
> Models (i.e., locking the view for learners or allowing it to be used as an
> individual artifact). Please research the full capabilities on ideasatplay.org
> in order to figure out the best way to integrate them fully. Please also
> research what other types of content and interaction are available in other
> types of learning platforms and continuing to work until we have a strong
> learner-centered version of those features within our add-on.
> 2. We need to continue to design and simplify the leader and learner view of
> the add-on (the sidebar). … Each element/button/interface design should be
> intentional and it should be cohesive and intuitive for what the actions are
> that a leader would take in their sidebar and what a learner would do within
> theirs.
> 3. We need to really work on what is possible within our breakouts system. We
> need to both make it as robust as the APIs and other integrations will allow
> for AND we need to fully test the functionality to prove that it works well
> for both leaders and learners. Please research all of the things that typical
> breakout systems are able to do and figure out if we can build each of them as
> a functionality within our add-on.

## Rules every tick follows

- Read this file first; do the next unchecked item; record what was found,
  built, and verified in the tick log at the bottom; commit and push.
- Before any feature: `learning-orientation-design` (and the three questions).
  Before any panel or stage UI: quote the rule in `ADDON-DESIGN.md` or
  `PLAN-DESIGN.md`, or write the rule there first (`binding-design-doc-discipline`).
- One panel everywhere: a change to the panel lands in the shared modules so
  the cohort panel, the open room, and the Drive session all get it.
- Verified means seen working in real Chrome and, for anything in Meet, a real
  call with the test profiles (`meet-test-profiles` memory; the meet@ profile
  for the host, benhstest1 for a learner). "Tests pass" is not verified.
- Measured Meet limits are facts (`google-meet-addon` skill, memories): never
  plan around a capability already measured as refused.
- Big swings in the live product are welcome; no flags. Never protect the
  current cohort at the cost of the design, but never leave it broken.
- Decisions only Ben can make are written as questions under "Waiting on Ben"
  with a recommendation, and the loop keeps working on everything else.
- $0 ongoing cost. No new paid service.
- Only my own windows; never record or capture the display.

## Track 1: what a session can do

Research (write each into `research/sessions-loop/` as its own file):

- [x] R1. Forum capabilities, from `~/.humanshaped/forum-study/` (private notes):
      list each one and the Human Shaped version (built, partial, missing).
- [x] R2. ideasatplay.org in full: every model type, its controls, embed and
      URL parameters, state, locking, sharing, how a model could be driven by
      a leader or used alone by each learner.
- [x] R3. Other learning platforms' content and interaction types (Nearpod,
      Pear Deck, Mentimeter, Kahoot, Padlet, Miro/FigJam education, Class,
      Engageli, Minerva Forum, Desmos Classroom, Edpuzzle, Flip, Hypothesis,
      Perusall): what each does, and the learner-centered version for us.
- [x] R4. Synced video in Meet: what Meet allows (Live Sharing / co-watching
      APIs, main stage video playback), the measured limits, and the design.

Build (each: design rule first, build, test in a real call, log):

- [ ] B1. Synced video watching on the stage (play, pause, seek follow the
      leader; learners can mark moments; works for YouTube and archive.org).
- [ ] B2. Interactive models: leader-driven (locked view that follows the
      leader) and individual (each learner's own copy, their state saved as
      their work), chosen per part on the Plan page.
- [ ] B3. A shared stage learners can act on with the leader (the next items
      from R1 and R3: shared annotation, placing ideas, voting on the stage).
- [ ] B4+. The remaining Forum and platform capabilities, in the order R1 and
      R3 rank them.

## Track 2: the panels, designed

- [x] D1. Audit the leader panel and the learner panel tab by tab: every
      element, what action it serves, whether it belongs (write the audit).
- [x] D2. A layout rule set for both panels in `ADDON-DESIGN.md`: the leader's
      verbs in order of a session (prepare, run the part, see the room, move
      on), the learner's verbs (do this part, show work, ask), one place for
      each, nothing listed for its own sake. Notes and slides get a designed
      home, not an endless scroll.
- [ ] D3. Rebuild the Session tab and the notes and slides to that rule.
- [ ] D4. Real-call check at 320×500, leader and learner side by side.

## Track 3: breakouts

- [x] K1. Research what breakout systems do (Zoom, Teams, Meet's own breakout
      rooms, Gather, Remo, Engageli, Class, Forum): assign (manual, random,
      by choice, by prior group), pre-assign, timers, broadcast, visiting,
      help requests, recall, rejoin, moving people, reports, shared prompts,
      per-room artifacts. Write which we can build within Meet's limits.
- [x] K2. Read our current breakouts code and its test record; list what is
      untested (`breakouts-through-addon` memory).
- [ ] K3. Build the missing capabilities in K1's order.
- [ ] K4. Test every capability end to end in real calls as leader and as
      learner, and write the evidence.

## Waiting on Ben

1. **Recording inside breakout rooms.** Recommendation: off by default; a room records only if its own members turn it on. (K1)
2. **A Chrome extension that moves people between calls automatically.** Recommendation: not now; the panel's one-press links do the job without asking learners to install anything. (K1)
4. ~~Chrome profiles for the breakout test (K4).~~ **Done, December 3:** Ben opened six profiles. Leaders: benwilkoff@gmail.com (site Ben) and meet@humanshaped.org (site Ben). Learners: @benhstest1, "acr reviewer" (Google), and reviewerarc@gmail.com (not signed in to the site). Enough for two rooms (two learners and one learner).
5. **Ideas at Play's own Meet add-on, before building B2.** The site's code contains the words of an Ideas at Play Google Meet add-on (not confirmed published), and its own site already has presenter links, a locked view, and "Save my progress". Recommendation: talk with Alexis before building B2: ask for a small supported interface for partner pages (lock, scroll, save), a `via=humanshaped` value so his usage counts include ours, notice before breaking changes, and whether the 11 unlisted models may be offered. (R2)
6. **Names for a part's model choices.** Proposed: "The leader shows it" (new, locked for learners), "One model everyone shares" (built), "A copy for each person" (each learner's own, saved as their work). (R2)
7. **Whether leaders can read a learner's own model work.** Recommendation: yes, shown with the privacy component like workbook answers. (R2)
3. **Fresh Meet calls per room instead of the pool of eight links.** No longer a scope question: `meetings.space.created` is already in the verification request, and it covers join and leave events for calls the app created. Recommendation: build it behind the existing pool, test in a real call, and switch once it passes. (K1, corrected)

## Tick log

### 2026-12-03, tick 0
- Wrote this plan. Next: R1, K2, D1 (the three reads that ground everything else).

### 2026-12-03, tick 1
- **R1 done** (`R1-forum-parity.md`): Human Shaped already covers most of Forum's classroom. Missing, by value: synced video, learners acting on the stage, a group's work brought to the stage after breakouts, a readiness check, feedback on a learner's moments. Forum's engagement scoring (talk time %, window focus) is left out on purpose.
- **D1 done** (`D1-panel-audit.md`), seen in real Chrome at 320 by 700: the learner panel is close to right; the leader panel's Session tab is a 15-part scroll whose "Edit this part" opens the full authoring form (raw slide Markdown, eleven stacked slide buttons) mid-session, and Tools is eight ungrouped tiles. Proposed: the current part's card (notes, its own actions, the room) above a compact run of show; authoring stays on the Plan page.
- **Found:** the demo session's notes still say "Open the main stage in Now"; "0 of 0 have Human Shaped open" shows before anyone arrives.
- **Running in the background:** R2 (ideasatplay.org), R3 and R4 (platforms, synced video), K1 (breakout systems). Next tick: read their reports, then K2 and D2.

### 2026-12-03, tick 2
- **K1, R3, R4 in** (research agents): breakouts table of 27 capabilities and build order; 17 interaction types ranked by the four questions; synced video designed on our own relay (Meet offers add-ons no co-watching; every learner presses play once).
- **D2 done:** `ADDON-DESIGN.md` gains "The leader's Session tab is the part on now": what to say, the part's own actions by its kind, the room, a compact run of show, one filled Next button; no authoring in the panel (only Adjust; the full part opens on the Plan page); Tools grouped as Stage, Unplanned, Session.
- **K2 done** from K1's record: most breakout features ran once with one guest in one room; two rooms, several people per room, and the return trip never ran in a call.
- **Fixed:** the stage's page frame sent no referrer, which YouTube refuses (error 153); now `strict-origin-when-cross-origin` (only `https://humanshaped.org` is sent). Tests 831/831. **Not yet verified in a call** (B1's test).
- **Waiting:** R2 (ideasatplay.org). Next: D3 (rebuild the Session tab to D2), B1 (synced video, archive.org and files first).

### 2026-12-03, tick 3
- **Started in parallel, each in its own worktree:** D3 (the leader's Session tab rebuilt to D2's rule; open room too) and B1 (synced video: a pure sync library with tests, relay messages, the stage player for files and archive.org, a YouTube adapter, the leader's controls as `VideoPart.panelActions` so the two never edit the same file).
- **K4 blocked on profiles:** only the benwilkoff@gmail.com Chrome profile is connected; added Waiting on Ben 4.
- **Waiting:** R2, D3, B1. Next: review and merge each branch, verify in a real call where profiles allow.
- **R2 in** (`R2-ideasatplay.md`): all 79 copies expose `window.artifact.getState()`/`setState()`; state is small JSON with the random seed inside, so mirroring state mirrors draws; prediction messages already reach our stage; lock, scroll-follow, and save talk only to ideasatplay.org, so we rebuild the lock in our bridge. Waiting on Ben 5–7. **To fix after B1 merges** (B1 owns `addon-stage.js`): link "CC BY 4.0" to the license and say a copy was changed when our bridge is in it; drop the leftover copy `assets/ideas-at-play/catch-the-mean-confidence-intervals-for-a-mean-in-r-44afde.html`; restore a usage signal for Alexis once he names one.

### 2026-12-03, tick 4
- **R2 committed** (see above); Track 1 research is complete.
- **K3 started (data and logic, no UI yet):** `place_in_breakout(room, member)` puts one person in one breakout room and out of any other open room of that cohort: one function for both a late joiner and moving someone. Leader-only (`private.teaches`), refuses anyone not enrolled and not already in one of the cohort's rooms. **Applied** to the database; called with no leader signed in it raised "Only a leader of this cohort can do this."; `anon` cannot execute it. `BreakoutsLib.unplaced` (who is here in no room) and `suggestRoom` (fewest people, then fewest arrived, then first), 2 new tests, seen to fail with a rule that ignores room size. Tests 833/833.
- **Known limit:** a guest who arrives after launch is not enrolled and in no room, so they cannot be placed yet.
- **Next:** wire Place and Move into the rooms view once D3 merges (it owns `addon.js`); then the real-call loop (K4), which waits on Waiting on Ben 4.

### 2026-12-03, tick 5
- **K4 setup:** test cohort "(delete me) Calendar test" (a66a271a…, Ben leads it). Enrolled @benhstest1. "acr reviewer" cannot enroll: enrollment needs a linked GitHub account (`private.enrollment_needs_github`), so that account and reviewerarc@gmail.com join as guests, which tests the guest path too. Session 1's call is meet.google.com/gzg-fwhb-qtz; the breakout pool has 8 of 8 rooms free.
- **Plan for the call:** leader in Browser 7 (benwilkoff); room A: @benhstest1 (Browser 3) and acr reviewer (Browser 5, guest); room B: reviewerarc (Browser 4, guest). Steps: everyone opens Human Shaped; leader launches two rooms by hand; each learner sees Join your room and arrives; the rooms' clock and the two-minute warning; a help request from room A; a message to all rooms; Bring everyone back; then Place (a late joiner) and Move once D3 merges. Evidence: screenshots of my windows only, plus the `groups`, `group_members`, and signal rows.

### 2026-12-03, tick 6: the first real breakout call (K4, step 0)
Call meet.google.com/gzg-fwhb-qtz, test cohort a66a271a…, leader Browser 7 (benwilkoff), learners @benhstest1 (Browser 3, enrolled) and acr reviewer (Browser 5, guest). reviewerarc (Browser 4) stopped at "Install and join activity" (installing grants the add-on email and profile: needs Ben's yes, so skipped).
**Worked, seen in the windows and the database:**
- Launch: two rooms (Room 1 cit-vxty-ywa: benhstest1; Room 2 cuz-cwwb-fon: acr reviewer), `groups` and `group_members` rows correct, pool leases taken.
- The learner's stage banner "Your breakout room is open. Open your panel"; the panel's "Go to your room", the rooms' clock, and "Join your room" (opens the room in a new tab).
- In the room: "You are in your room", the clock, "Ask your leader to come"; the leader's list showed "1 of 1 there" and "benhstest1 asks you to come"; Done cleared it.
- At zero the room's panel said "Come back to the main room. The time in the rooms is up" with "Back to the main room" (opens the main call).
- End breakouts set `ended_at`, dropped the room links, and freed all 8 pool rooms.
**Bugs and gaps found:**
1. **Early panels sit outside the activity.** Learners who open Human Shaped before the leader opens the stage are not in the activity; Meet replaces their panel with "Only a single instance of an activity can be in use at a time / Join activity". Until they press it the leader's counts are wrong.
2. **"Learners see" presence is wrong all call:** "0 of 1 have Human Shaped open / Not open yet: benhstest1" stayed after benhstest1 joined the activity, went to a room, and came back.
3. **The leader is not told who is back** in the main room after the clock ends (K1 gap 3).
4. **A help request outlives the room:** "asks you to come" stayed after the learner left, until Done.
5. **The leader's breakout controls are below the fold** in Session (Call everyone back, Add 5 minutes, Message every room, End breakouts sit under the room list), and Tools shows an empty "Send to breakouts" view while rooms run. D3's card puts them in This part.
6. **After End breakouts the panel kept the "In breakouts" chip and the stale "Learners see" card** although the database had ended the rooms.
7. **The header clock showed the part's time** (3:51) while the rooms ran on their own 3 minutes; two clocks, no label.
8. **Guests can only get in with "Install and join activity"**, a permissions grant, which a first-time guest may not expect.
**Not yet tested:** Call everyone back early, Add 5 minutes, Message every room, Visit, two people in one room, Place and Move.
**Testing lesson:** a tab the add-on opens (room, main call) leaves my tab group when its opener tab closes; leave calls with Meet's own Leave button, never by closing the opener.
