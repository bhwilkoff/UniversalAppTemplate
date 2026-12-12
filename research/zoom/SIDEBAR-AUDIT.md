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
| L3 | A video left up from an earlier part put Play, Back 10 s, Show the video again and a second Take it down on top of the In groups part, so Send to breakouts was off screen. | **Fixed:** the same folded row, "Still open: the video". Not yet re-seen in Zoom. |
| L4 | The panel kept its scroll position when the part changed, so a leader landed mid-panel on the next part. | **Fixed:** back to the top on a new part (seen working). |
| L5 | A workbook part said "The welcome is on the stage." | **Fixed:** the line names what is up. Not yet re-seen in Zoom. |
| L6 | Session row plus the record checkbox take 91 px on every part, and the file menu they hide is rare. | **Open:** one line, name and a "record kept" chip; the checkbox moves into the file menu. |
| L7 | The meta row ("20 of 24 · Stage: the workbook" and a "1 open" chip) wraps to a second line when the stage name is long, adding 45 px. | **Open:** drop the chip (the Tools tab already says what is open) or fold it into the stage word. |
| L8 | "Before you start" stays as a header over one finished row ("Main stage On"). | **Open:** show it only while something is not done. |
| L9 | Run of show is 24 rows of about 45 px at the foot of the Session tab, about 1,100 px of scrolling to read. | **Open:** show the previous and the next two parts; the whole list under "All parts". |
| L10 | The timer pill stays red ("Time is up") on the panel and as "Timer Time is up" on the stage for the rest of the session until the leader presses Stop the clock. | **Open:** clear itself a few seconds after time is up. |
| L11 | People tab: "Your name" has a Save button, and "Without the add-on" shows a raw link as text. | **Open:** the name saves as it is typed (no Save); the link is only a Copy button. |
| L12 | People tab: "End the session" sits directly above Next in the same bar of controls. | **Open:** move it away from Next and confirm it. |
| L13 | Start screen: logo, headline, a sentence, name field, Start a session and "Free, with no account…" come before the sessions a returning leader came for (about 190 px). | **Open:** returning leaders see their sessions first. |
| L14 | Tapping a part in Run of show while a question is open asks "0 of 1 answered. Go to …? Go / Stay". | **Keep:** this is the right pattern (a component, not a caption). |
| L15 | Tools tab: eight icon rows in two groups, no wrapping. | **Keep.** |

### Learner

| # | Finding | Status |
|---|---|---|
| S1 | An open workbook stacked all its blocks above the live question, so the question sat low in the panel. | **Fixed:** the question is first; the workbook is one folded row under it (seen working). |
| S2 | One of the eight reactions (the snapping fingers) drew as an empty box on Windows, because that emoji is newer than the fonts. | **Fixed:** now 🙌. Not yet re-seen on the PC. |
| S3 | The bottom block (eight reactions and Agree / Not sure / Disagree) is pinned on every part, about 100 px (15%), and the stage has its own reaction strip as well. | **Open:** one "React" row that opens the rest. |
| S4 | A line about who keeps the answers sits at the top of the panel on every part. Privacy must stay visible. | **Open:** keep it visible but as a short chip with the full line on tap. |
| S5 | The first-time coach mark ("Ask your leader a question here…", 1 of 2, Next) was seen floating over the lower panel on the PC, covering controls. | **Seen only:** check it anchors to its own control and never covers an answer. |
| S6 | Sort lists one pair of buttons per card (four cards, 280 px). | **Seen only:** fine for four cards, long for twelve. |
| S7 | A website part whose site refuses framing was a blank white stage with no word of it on the leader's panel; `ideasatplay.org` was wrongly on the can-frame list. | **Fixed for that site** (its models still frame). Other refusing sites still go to each person's own tab by the existing rule. |

## What the fixes left unverified

L3, L5 and S2 were built and tested (suite 1,505 passing) but not yet looked at in a live Zoom meeting.

## Order proposed for the open items

Biggest height first: L6 and L7 together (about 135 px on every part), then S3, then L9, L8, L10, then the People tab (L11, L12), then S4 and L13.
