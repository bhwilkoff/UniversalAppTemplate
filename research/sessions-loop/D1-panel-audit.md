# D1. Panel audit: what is in each panel, and what each element is for

December 3, 2026. Looked at in real Chrome: the leader panel of the demo
cohort's Session 1, opened outside Meet at `/addon/?c=human-shaped-demo&s=1`
in a 320 by 700 frame (the width Meet gives the side panel), before the
session starts. The learner panel read from `AddonLib.learnerSees` and the
"Learners see" card, which draws from the same function.

## Summary

The **learner panel** is close to right: one column whose first section is
the one thing to do now (go to your room, answer the question, propose on
the board, show your work), with "Ask your leader" always last. It needs
only the polish D4 will find in a real call.

The **leader panel** is three tabs of things that grew one at a time:

1. **Session** is a long scroll: an opening paragraph from the part's
   notes, a collapsed Pre-class work, a "Coming next" block, then "The
   plan" listing all 15 parts, each with a Go button and an "Edit this
   part" disclosure. Opening a part shows the full authoring form: title,
   minutes, "What the plan says", the slides as raw Markdown in a small
   text box, and eleven slide-type buttons (Slide, Point by point, Title,
   Two columns, Big icon, Picture, Table, Chart, GitHub, Diagram,
   Kinetic) stacked one per line, then Note, Show it to everyone, Put it
   back as it was. That is the Plan page's work, done badly in 320 pixels,
   in the middle of running a session.
2. **Tools** is eight equal tiles with no order or grouping: Main stage,
   Ask a question, Put up the board, Feature someone, Who is ready to
   show, Put up instructions, Read the answers, Record the session. Some
   are run-the-part verbs (ask, board, instructions), some are about the
   room (feature, who is ready, answers), one is a setting (record), and
   "Main stage" opens and closes the stage.
3. **People** shows "0 of 0 have Human Shaped open" (a count before anyone
   arrives reads as broken), the guests to recognize, and a "Recognize
   someone" disclosure.

**Start the session** sits under all three tabs, which is right.

## Bugs found on the way

- The demo session's opening notes say "press Open the main stage in Now";
  the Now tab no longer exists. It is the session's content (its notes), so
  the fix is in that session's notes, and the Plan page should not let notes
  name panel controls that may move.
- "0 of 0 have Human Shaped open" before the session starts.

## What each leader action is for

The leader's work in a session is a short list of verbs, in this order:

| Moment | Leader's verb | Where it is today | Where it belongs |
|---|---|---|---|
| Before | Open the stage for arrivals; start; record | Tools tile, footer button, Tools tile | One "Before you start" card in Session: stage on, record on, Start |
| During a part | See what this part is and what to say | Notes paragraph at the top of Session | The current part's card: title, minutes left, the notes as speaker notes |
| During a part | Run it: ask, put up the board, put up instructions, show slides | Tools tiles; slides inside "Edit this part" | The current part's own actions, on its card (a part already knows its kind) |
| During a part | See the room: who answered, who is ready to show, feature someone | Tools tiles, People tab | A "Room" section under the current part: answers, ready to show, Feature |
| Between parts | Move on, or jump | Go on each row of a 15-row list | Next part button on the card; the list collapses to a compact run of show |
| Anytime | Change something unplanned | Edit this part (full authoring form) | A small "Adjust" (minutes, swap what the stage shows); full editing opens the Plan page |
| People | Recognize guests | People tab | People tab, unchanged, without the 0 of 0 line before start |

## Next (D2)

Write the rule set into `ADDON-DESIGN.md`: the leader's Session tab is the
current part's card (what to say, its own actions, the room) above a
compact run of show; Tools keeps only actions that belong to no part;
authoring stays on the Plan page; the learner panel keeps its one-column
rule. Then D3 builds it.
