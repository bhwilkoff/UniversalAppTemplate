# F4: the remaining panel fixes, draft rules (December 9, 2026)

Ben chose all four add-on fixes after the first cohort's review (F-cohort-feedback.md). These drafts move into ADDON-DESIGN.md when each is built, after F4a (showing a learner's app) merges, because all of them touch the same panel files.

## F4b. See what each learner sees (F-A5)

**Built December 9, 2026. The rules moved to ADDON-DESIGN.md, "See what each learner sees"; that section is binding, and this draft is kept as the record.**

Ben, Week 2 debrief: he should never have to ask what is on a learner's screen. In Week 4, a learner pressed the app rather than the button at the top, and nobody could tell.

**Draft rule:** in the leader's People tab, each person's row shows two things from that person's own panel, as the kit's status pieces, never sentences:
- **Where their panel is:** Session, Tools, a breakout room, Not open.
- **What they've chosen to show:** an app's name with its route (on the stage, in each person's own tab, or their screen), "Asking to show", or nothing.

The learner's panel already sends presence, so this adds two small fields to it: `at` (the tab or room) and `showing` (the route and the name). The leader sees no screen, no video, and no typing: only the choices the learner made. This passes learning-orientation, because the leader helps the person instead of guessing. Each row's one action stays the same (Show it, Go to the room).

## F4c. One place for the current part (F-A8)

Already addressed by "The leader's Session tab is the part on now" (December 3, 2026). That redesign answered Ben's Week 3 debrief ("Which tab, when", the design review item 8): the Session tab holds the part's frame, its notes, Everyone, and the run of show.

**Left to do:** check in a real call that a running part's notes show in the Session tab without opening anything else. If they do, check F4c off. If they don't, that is the fix.

## F4d, part two. Say when the call is not being recorded (F-A11)

**Built December 9, 2026. The rules moved to ADDON-DESIGN.md, "Say when the session is not recording"; that section is binding, and this draft is kept as the record.**

In Week 1 the recording missed the first half of the call. Meet does not tell an add-on whether Meet itself is recording, but a cohort session's own recorder (`/record/`, RecordLib) does tell it.

**Draft rule:** in a cohort session, from the moment the leader starts the session, until the session's recorder is running, the leader's header line of chips shows *Not recording*, in the warning color, with *Record* as its action. *Record* opens the recorder, as Before you start does now.
- When recording starts, the chip becomes the existing *Recording*.
- In open rooms and Drive sessions, which keep no recording, the chip never shows.
- The chip is a status, not a sentence (rule 11), and the header keeps its height (rule 14).
