# Zoom sidebar design audit, December 11, 2026

Ben: "Since so much of the sidebar is still not well designed for Zoom, I'd like you to do a sidebar design audit in addition to fixing everything you identified in this last round." Earlier, December 10: "The sidebar in Zoom is essentially unusable because it takes up huge amounts of space for buttons ... and leaves very little for scrolling the actual content."

**How it was done.** Real Zoom Workplace on a Mac (the leader) and a full-size Windows PC (a learner), the Zoom Apps panel at its normal width (about 330 by 670 CSS pixels), in a meeting running the 24-part "Every Part and Slide" Drive session. Every state below was captured on the real panel, not on a stand-in. Vocabulary follows Z18: the sidebar is Zoom's Apps panel; the stage is the app tab.

**Rules the audit measures against** (all Ben's, from memory and ADDON-DESIGN.md "In Zoom"): the stage is the big surface and the sidebar is for controls; only essential words on screen; role, state and privacy show through components, not captions; rare detail folds; nothing needs a Save button once Drive is connected; one purpose per control.

## What the leader's panel spends its height on

The visible panel is about 670 px. Measured on the running-part state (a slide, a question, a workbook):

| Band | Height | Share |
|---|---|---|
| Zoom's own title and app bar (not ours) | 84 px | 13% |
| Our part title, timer pill, "n of 24 · Stage: …", "n open", tabs | 105 px (150 when the "1 open" chip wraps to its own row) | 16 to 22% |
| Session row, then "Keep this session's record in its Drive file" | 91 px | 14% |
| The part's own controls and the speaker note | what is left, about 330 px | 49% |
| Next (the pinned bar) | 65 px | 10% |

So before the leader sees the part's note or controls, about 280 px (42%) is spent on chrome that is the same on every part. Before the session starts (stage on) the stack down to "Run of show" is about 320 px (47%), and "Before you start" is a header over one finished row.

## Findings

Status: **Fixed** (shipped December 11), **Open** (a decision for Ben), **Seen only** (needs another look).

### Leader

| # | Finding | Status |
|---|---|---|
| L1 | Start screen had five ways to open (last session, Drive list, planning page, Sessions I lead, Find a shared one) plus "Open it again" during a reconnect. | **Fixed:** last session and Drive list show; the other three fold into "More ways to open". |
| L2 | A workbook from an earlier part kept its controls on every later part ("0 people have answered", Close it), pushing this part's controls down. | **Fixed:** one folded row, "Still open: A workbook". |
| L3 | A video left up from an earlier part put Play, Back 10 s, Show the video again and a second Take it down on top of the In groups part, so Send to breakouts was off screen. | **Fixed (seen live):** the same folded row, "Still open: the video"; Send to breakouts is in view. |
| L4 | The panel kept its scroll position when the part changed, so a leader landed mid-panel on the next part. | **Fixed:** back to the top on a new part (seen working). |
| L5 | A workbook part said "The welcome is on the stage." | **Fixed:** the line names what is up. Not yet re-seen in Zoom. |
| L6 | Session row plus the record checkbox take 91 px on every part. | **Fixed (seen live):** the name, a "Record in Drive" switch and the file menu are one row (about 45 px instead of 91). |
| L7 | The meta row wrapped to a second line because of a "1 open" chip (a count of browser tabs). | **Fixed (seen live):** in Zoom the People tab lists who is here, so the chip is not drawn. |
| L8 | "Before you start" stayed as a header over one finished row. | **Fixed (seen live):** it shows only while the stage is still off. |
| L9 | Run of show was 24 rows of about 45 px, about 1,100 px to scroll. | **Fixed (seen live):** this part and its neighbours show; "All 24 parts" opens the rest. |
| L10 | The timer pill stayed red ("Time is up") on the panel and the stage for the rest of the session. | **Fixed (seen live):** in Zoom a finished clock clears after 20 seconds on the panel, and on the stage once the stage page is reloaded with the fix (its own address does not say Zoom, so the check also reads its page and its parent). |
| L11 | People tab: a Save button on the name, and a raw link as text. | **Fixed (seen live):** the name keeps itself as it is typed; the link is only a Copy button. |
| L12 | People tab: "End the session" sat close to Next. | **Fixed (seen live):** it is set apart by a rule and space. It already asked first (the second press says what is kept or erased). |
| L13 | Start screen: the pitch came before the sessions a returning leader came for (about 190 px). | **Fixed (seen live):** a leader who has run a session here sees their sessions first and no pitch. |
| L14 | Tapping a part in Run of show while a question is open asks "0 of 1 answered. Go to …? Go / Stay". | **Keep:** this is the right pattern (a component, not a caption). |
| L15 | Tools tab: eight icon rows in two groups, no wrapping. | **Keep.** |

### Learner

| # | Finding | Status |
|---|---|---|
| S1 | An open workbook stacked all its blocks above the live question, so the question sat low in the panel. | **Fixed:** the question is first; the workbook is one folded row under it (seen working). |
| S2 | One of the eight reactions (the snapping fingers) drew as an empty box on Windows, because that emoji is newer than the fonts. | **Fixed:** now 🙌. Not yet re-seen on the PC. |
| S3 | The bottom block (eight reactions and three stances) was pinned on every part, about 100 px (15%). | **Fixed (seen live on the PC):** one "React" row opens the rest. |
| S4 | A sentence about who keeps the answers sat at the top of every part. | **Fixed (seen live on the PC):** a one-line row, "Answers kept by the leader", that opens the full sentence. |
| S5 | The first-time coach mark ("Ask your leader a question here…", 1 of 2, Next) was seen floating over the lower panel on the PC, covering controls. | **Seen only:** check it anchors to its own control and never covers an answer. |
| S6 | Sort lists one pair of buttons per card (four cards, 280 px). | **Seen only:** fine for four cards, long for twelve. |
| S7 | A website part whose site refuses framing was a blank white stage with no word of it on the leader's panel; `ideasatplay.org` was wrongly on the can-frame list. | **Fixed (seen live):** the stage shows the site's name, an "Open ideasatplay.org" button and a QR code. Its `/play/` models still frame. |

## What the fixes left unverified

Everything above marked Fixed has now been seen in a live Zoom meeting (Mac leader, PC learner).

## Order proposed for the open items

All the items Ben chose on December 11 (slimmer leader header, learner reactions in one row, shorter run of show with a clearing timer, People tab clean-up) are built. What is left: L6's name bar (move the file menu into Zoom's own app menu so the bar can go), S5 and S6, and a live look at L3, L5, L10.

## Edit on your stage (tested December 11, 2026)

Pressing it opens the slide editor on the leader's stage tab: slide navigation, New slide, copy, delete, undo and redo, Slide and Text modes, play, Done, a layout picker, an icon menu, "Add to this slide" (picture, table, chart, diagram, GitHub) and "Your notes: On this device". The panel says "Editing slides on your stage" with its own Done.

- **Works:** a typed edit shows on the leader's stage, in the panel's slide strip, and on the learner's stage after Done (seen on the PC). The panel returns to normal. Editing saves into the Drive file.
- **Rough edges seen:** (1) after using the sidebar, the first click on the stage tab only focuses its window, so a first press on Text, Done or an editor button can do nothing (Zoom focus behaviour; press again); (2) in Text mode on a Mac, End selects to the end of the whole text, so a "replace this line" attempt can replace everything (undo with the command key brings it back); (3) the editor's edits save to the file with no "undo this change to the file" step.
- **Cause found for the odd expanded layout:** reloading the stage (the reload icon at the stage's top left) makes Zoom show the Apps panel in an expanded form with a copy of the panel beside it. It happens only after that reload.

## Left

S5 (the first-time coach mark; not reproduced since the tour was marked seen), S6 (sort with twelve cards), the expanded layout after a stage reload, and Zoom's own first-click-focuses behaviour on the stage tab.

## The slide editor (December 11, 2026, later)

Ben: "Why doesn't the editor show correctly? We should never have to edit slides as plain text." Tested again in Zoom, on the slide itself: a click on the subtitle puts a box exactly over that line, typing lands there, Two columns re-lays the slide, and undo returns it. The earlier "merged box" was my own typing replacing the title's text, and I had used the Text view only because the first click on the stage tab, after using the sidebar, is swallowed by Zoom's window focus. The Slide/Text segmented control invited that, so Text is now one step away in a menu ("Edit as text (advanced)", with "Back to the slide" while in it). Still open: the swallowed first click.
