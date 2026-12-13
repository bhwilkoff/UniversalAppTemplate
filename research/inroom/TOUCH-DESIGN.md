# Touch first, any screen size: the audience's own device in the room

December 12, 2026. A design audit. I read the code and measured it, and changed no source file. Ben, December 12, 2026: "Let's make sure that the design of the audience 'on phone' experience does a great job adapting to any screen size. And that it meets the needs of a touch interface rather than what we have been building, which is pretty exclusively a mouse and keyboard experience."

**Verdict.** The attendee's page at `/room/?<code>` is the Meet side panel, unchanged, in a phone-shaped box. It keeps Meet's 14 px type, 36 px controls, and 2 to 6 px gaps (site.css 2822 to 2930, 4512 to 4525). Those values suit a 300 px desktop sidebar used with a mouse. On a phone they are too small. Measured at every width from 320 to 1024 px, 72 of the 76 controls on the page are under 44 px tall. Every text field is under 16 px, so iOS Safari zooms the page when someone taps into one. The eight reactions sit 2 px apart. The one way to see or draw on the stage from a phone is the smallest control on the page, 26 px tall in a top corner. The structure is sound, though: a single column, choices as full-width buttons, Sort into groups as chips you tap, Put in order as buttons, and the picture questions on Pointer Events. Most fixes are one scoped block of CSS under `.in-room`. Four need JavaScript: the keyboard, Mark it up's touch handling, a Draw button in the panel, and a faster Put in order.

---

## 1. What the guidance says (all read December 12, 2026)

| Topic | Rule | Source |
|---|---|---|
| Apple | 44 x 44 pt is the default control size on iOS and iPadOS, and 28 pt the minimum. Leave about 12 pt around a control with a bezel and about 24 pt around one without. Keep content in the safe area. | developer.apple.com/design/human-interface-guidelines/accessibility (read as its JSON, developer.apple.com/tutorials/data/design/human-interface-guidelines/accessibility.json); .../layout.json |
| Android | Touch targets at least 48 x 48 dp, and larger is better. | developer.android.com/guide/topics/ui/accessibility/apps; developer.android.com/develop/ui/compose/accessibility/api-defaults |
| Spacing | About 48 px (about 9 mm) per target, spaced about 8 px apart. | web.dev/articles/accessible-tap-targets |
| WCAG 2.5.8 (AA) | At least 24 x 24 CSS px, or a 24 px circle that touches no other target. Inline links in a sentence are exempt. | w3.org/WAI/WCAG22/Understanding/target-size-minimum.html |
| WCAG 2.5.5 (AAA) | At least 44 x 44 CSS px. | w3.org/WAI/WCAG22/Understanding/target-size-enhanced.html |
| WCAG 1.4.10, 1.4.4 | Reflow at 320 CSS px with no sideways scroll. Text resizable to 200 percent with no loss. | w3.org/WAI/WCAG22/Understanding/reflow.html; .../resize-text.html |
| Thumb reach | 49% of people hold a phone one-handed, 36% cradle it, 15% use both hands. People prefer to view and touch the center. A center target can be 7 mm, but a corner needs about 12 mm. Hoober himself withdrew his 2013 thumb-zone drawings. | uxmatters.com/mt/archives/2013/02/how-do-users-really-hold-mobile-devices.php; uxmatters.com/mt/archives/2017/03/design-for-fingers-touch-and-people-part-1.php |
| Bottom placement | NN/g calls reachability "a common (but largely incorrect) rationale" for bottom sheets: the middle is the easiest place to tap. | nngroup.com/articles/bottom-sheet/ |
| Safe areas | `viewport-fit=cover` plus `env(safe-area-inset-*)`, combined with `max()`. Insets are not margins. | webkit.org/blog/7929/designing-websites-for-iphone-x/ |
| Viewport units | `100vh` bleeds past the visible area on mobile. Use `svh`, `lvh`, or `dvh` (Safari 15.4, Chrome 108, Firefox 101). | web.dev/blog/viewport-units |
| Keyboard | On iOS, and on Chrome Android since 108, the keyboard shrinks only the visual viewport, not the layout viewport. The viewport meta key `interactive-widget=resizes-content` brings back the old resizing, on Chromium only. | developer.chrome.com/blog/viewport-resize-behavior; developer.mozilla.org/en-US/docs/Web/API/Visual_Viewport_API |
| VirtualKeyboard API | Experimental, Chromium only. | developer.mozilla.org/en-US/docs/Web/API/VirtualKeyboard_API |
| Input zoom | iOS zooms the page when a field under 16 px gets focus. There is no Apple document for this. It is long-observed behavior (456bereastreet.com/archive/201212/ios_webkit_browsers_and_auto-zooming_form_controls/) that many current bug trackers repeat. | as cited |
| touch-action | `manipulation` turns off double-tap zoom. `none` belongs only on surfaces with their own drag, because it also blocks pinch zoom for people with low vision. | developer.mozilla.org/en-US/docs/Web/CSS/touch-action |
| Pointer Events | One model for mouse, pen, and touch. `pointercancel` fires when the browser decides a gesture is a scroll or zoom. Pair `setPointerCapture` with `touch-action: none`. | developer.mozilla.org/en-US/docs/Web/API/Pointer_events; .../Element/setPointerCapture |
| HTML drag and drop | Was iPad-only until about iOS 15. Do not rely on it for touch. | bugs.webkit.org/show_bug.cgi?id=223596 |
| Media queries | `hover` and `pointer` describe the primary input; `any-hover` and `any-pointer` describe any input. `prefers-reduced-motion`, `prefers-color-scheme`. | developer.mozilla.org/en-US/docs/Web/CSS/@media/hover, .../pointer, .../any-hover, .../prefers-reduced-motion, .../prefers-color-scheme |
| Tap highlight | `-webkit-tap-highlight-color` is non-standard. Set it to `transparent` only when there is an `:active` style. | developer.mozilla.org/en-US/docs/Web/CSS/-webkit-tap-highlight-color |
| Overscroll | `overscroll-behavior: contain` stops scroll chaining, which on Android Chrome is what triggers pull-to-refresh. | developer.mozilla.org/en-US/docs/Web/CSS/overscroll-behavior |
| Foldables | Viewport Segments API, Chrome 138, experimental. An unfolded device reports one segment. | developer.chrome.com/blog/viewport-segments-api-shipped |
| iOS 26 Safari | Developers report that `position: fixed` or `sticky` content stops at the floating toolbar and is clipped there (no Apple reply). Safari 26 release notes say nothing for web pages. | developer.apple.com/forums/thread/800798; developer.apple.com/tutorials/data/documentation/safari-release-notes/safari-26-release-notes.md |

What this means here: 44 px is the floor and 48 px the target, with 8 px between targets. Every text field is at least 16 px. The most-used controls go in the middle of the screen. The bottom is for one action and the reactions, not a toolbar. Nothing depends on `fixed` placement over the keyboard.

---

## 2. How it was measured

**The tool.** `research/inroom/touch-measure.js` (section 8). I ran it in headless Chrome with touch emulation on, so `(pointer: coarse)` and `(hover: none)` were both true. Each width ran in an iframe of that width, because headless Chrome will not make a window narrower than 500 px.

**The page measured.** A fixture page loaded the real `site.css`, `video.css`, `panel-controls.js`, `live-lib.js`, `question-view.js`, and `react-lib.js`. It rebuilt the room page's markup from `room/index.html` with `body.in-room`, then drew every audience part with the real builders: `PanelControls.b` and `submit`, `QuestionView.rankList`, `dotField`, `markField`, and `sortField` with `layout: 'rows'`. Hand-built parts copy the markup of `open-room.js` 1858 to 2016 and 2578 to 2703. The fixture and its driver are scratch files, not in the repository. The live room was not measured: another agent is editing the room files, and a fixture does not depend on the Worker. The numbers are the CSS's own and do not depend on the content.

**Results, CSS px.** The screenshot at 375 px is dark because headless Chrome reports `prefers-color-scheme: dark`.

| Control (file:line of its size) | 320 | 375 | 390 | 430 | 768 | 1024 |
|---|---|---|---|---|---|---|
| See the stage here (site.css 4159) | 130 x **26** | same | same | same | same | same |
| A choice, several choices, a scale point (4517, 3385) | 288 x **36** | 343 x 36 | 358 x 36 | 398 x 36 | 608 x 36 | 608 x 36 |
| Send my answer, Send my order, Keep a copy, Save (4517) | 88 to 288 x **36** | 36 | 36 | 36 | 36 | 36 |
| Name, a few words, Propose fields (3377) | x 40, **14.4 px font** | 14.4 | 14.4 | 14.4 | 14.4 | 14.4 |
| Own words, workbook text (3377) | x 54 or 74, **14 px font** | 14 | 14 | 14 | 14 | 14 |
| Workbook table cell, 4 columns (4084, 3377) | **63** x 40, 14.4 px | 77 x 40 | 80 | 90 | 143 | 143 |
| Move up, Move down (932, 4517) | 112 and 131 x **36** | same | same | same | same | same |
| A pile chip in Sort into groups (964) | 64 to 74 x **32**, **6 px** apart | same | same | same | same | same |
| Vote (3393, overridden by 4517) | 44 to 64 x **36** | same | same | same | same | same |
| Remove (4466) | 93 x **36** | same | same | same | same | same |
| A reaction, 8 across (3396, 3397) | **34** x 36, **2 px** apart | 41 x 36 | 43 x 36 | 48 x 36 | 74 x 36 | 74 x 36 |
| Agree, Not sure, Disagree (3398, 3399) | 93 x 36, **4 px** apart | 112 x 36 | 117 | 130 | 200 | 200 |
| Change (your name) beside Your page from today | 92 x 36, **4 px** apart | same | same | same | same | same |
| Your dot on the picture (944) | 14 x 14 | 14 | 14 | 14 | 17 | 17 |
| Put a dot on it, Mark it up: the picture (936) | 288 x 162 | 343 x 193 | 358 x 201 | 398 x 224 | 608 x 342 | 608 x 342 |

There was no sideways scroll at any width. The page caps at 40rem (site.css 4154), so tablets and laptops get the phone's single 608 px column. The style sheets hold 17 rules with `100vh` and 103 `:hover` rules outside `(hover: hover)`, and 1 rule names a safe-area inset. The dot itself is a mark, not a target, so its 14 px is not a defect. The whole picture is the target.

---

## 3. Findings, by control, with file and line

### The frame (every part)
1. **Meet's sizes on a phone.** Every audience control inherits the panel's 36 px height and 14 px type: `.p2-panel` font-size 14px (site.css 2824) and `.p2-panel .ctl.btn-*` min-height 36px (4517). That overrides the site's own 44 px `.btn-*` (213 to 219). The panel never learns it is on a phone.
2. **Fields zoom the page on iOS.** `.p2-pane input, textarea, select { font-size: 14px }` (3377), and `.open-lobby input` on the same line. The name field, Your answer, Propose an idea, the workbook, and Turn to your neighbor all inherit it. Each tap into a field zooms the page, and the zoom stays after the keyboard closes.
3. **An app shell that ignores the keyboard.** `html:has(.p2-panel), body:has(.p2-panel) { overflow: hidden }` (2926), with `.room-page { height: 100vh; height: 100dvh }` (4105). `dvh` follows the browser's toolbars, not the keyboard. With the keyboard up, the layout viewport keeps its height, so the reaction bar (`.p2-low`, 2895) and the bottom of `.p2-body` sit under the keyboard. iOS then pans the visual viewport to reach the field. A page with a fixed-height, no-scroll body is where iOS leaves the page shifted after the keyboard closes. Nothing reads `visualViewport` (grep: no use in room files).
4. **Safe areas.** `room/index.html` 6 declares `viewport-fit=cover`, which tells iOS the page handles the insets itself. Only one rule does: `.room-panel { padding-bottom: env(safe-area-inset-bottom) }`, and only under `max-width: 47.99rem` (site.css 4127 to 4133). So:
   - There is no left or right inset. In landscape, the iPhone's camera housing covers the start of the title, the field, and the choices. `.p2-top` and `.p2-body` have only 16 px of padding (2831, 2888).
   - An iPad (768 px and up) gets no bottom inset, so the stances sit on its home indicator.
   - The calm screen (`.room-calm`, 4959, fixed with `inset: 0`) centers its content, so it is safe. Its Leave button is fine.
5. **Hover that sticks.** Taps leave `:hover` on until the next tap elsewhere. `.p2-panel .ctl-outline:hover` (4524) tints a choice with the accent right after it is tapped, beside the real pressed state (4528). `.react-btn:hover` gives a reaction an accent border (1742), which reads as "on". `.btn-secondary:hover` does the same (224).
6. **Tooltips.** Reactions carry `title` (open-room.js 2690), and panel chips carry tips (`R.HERE_TIP`, 501, leader only). A tooltip never shows on touch. Reactions have aria-labels and the emoji itself, so nothing is lost for the audience. The design kit's rule that "an icon alone always carries its words as a tooltip" (DESIGN-KIT.md, Panel controls) has no touch equivalent.
7. **Keyboard shortcuts.** Number keys for reactions and a, u, d for stances (open-room.js 2705 to 2709) are extras, not the only way, so that is fine. `.react-line`, the line that names the keys, is already hidden under `(pointer: coarse)` (site.css 2813).
8. **Pull to refresh.** `.p2-body` scrolls inside the page (2888) with no `overscroll-behavior`. On Android Chrome, pulling down at the top chains to the page and can reload the room, which loses a sort, an order, or words not yet sent. This needs a device check.
9. **No `touch-action: manipulation` on the room's buttons.** Chrome and Safari skip the click delay at `width=device-width`, but a fast second tap on a reaction or a Move up can still zoom the page with a double tap.
10. **Labels are placeholders.** `field()` sets only `aria-label` and `placeholder` (open-room.js 23), so the field's name disappears once typing starts. With the keyboard up, the question heading has often scrolled away.
11. **Width.** `.in-room .room-page { max-width: 40rem }` (4154) leaves a tablet in landscape a 608 px column with 200 px empty on each side. With the stage shown it stacks 16:9 at most 45dvh high (4156). At 1024 x 768 that is a 342 px stage over the panel, though the room page has a side-by-side layout for wide screens (4105).
12. **Landscape phones.** At 844 x 390 with Safari's bars, about 320 px of height is usable. The title (about 50 px) and the reactions plus stances (about 90 px, both always shown) leave about 180 px for the question. With the keyboard up there is nothing left.
13. **The stage on a phone is shrunk whole.** room-page.js 288 to 296 draws a stage narrower than 640 px at 640 x 360 and scales it, to 0.586 at 375 px. Any control drawn on the stage shrinks by the same amount, so a 44 px target becomes 26 px. Draw together, a website, and a video turn on Larger stage, which stops the scaling (304 to 317), unless the person chose a size themselves. Then the chosen size wins and the scaled stage stays.

### The nine question kinds
14. **One choice, several choices** (open-room.js 1990 to 2003). These are full-width buttons with `aria-pressed`, 8 px apart (site.css 3383), and an answer sends on tap. The shape is right; they are 36 px tall (4517), and the text is centered by `.ctl` (4462) although `.open-picks` asks for left (3385). Several choices gives no sign that more than one can be chosen. On /live/ the line is "Choose as many as fit." (question-view.js 216), but the room shows nothing, and the buttons look like one-choice buttons.
15. **Scale** (same code). Five full-width buttons in a column, labeled "1 (Not at all)" to "5 (Completely)". The class `.open-picks.is-row` (3384) exists but this path never uses it. Five stacked 36 px buttons take 220 px and hide that it is a scale.
16. **A few words, own words** (2004 to 2019). The field and Send sit side by side (`.open-add`, 3380). At 320 px that leaves the field 116 px wide and the textarea 2 rows (54 px). There is no `enterkeyhint`, `autocapitalize`, or `inputmode` anywhere in the room (grep: none). Submit blurs the field (2018), which closes the keyboard: good.
17. **Put in order** (question-view.js 146 to 173, open-room.js 1980 to 1988). There are two worded buttons per row, Move up and Move down, 36 px. Moving the fourth item to first takes three taps, each redrawing the list (focus follows, 161). It works with a keyboard and a screen reader, but it is slow and wordy by touch.
18. **Put a dot on it** (question-view.js 519 to 575). A `click` on the picture places the dot, and `touch-action: manipulation` (site.css 936) is right. The finger covers the point being placed. Nothing shows the dot until the finger lifts, and there is no offset or magnifier. A full-width picture is 193 px tall at 375 px, so there is a 16:9 field and good room to aim.
19. **Mark it up** (question-view.js 585 to 674). It uses Pointer Events with `setPointerCapture` (642). But `.mark-field.is-placing .dot-pic { touch-action: none }` (site.css 954) makes the whole picture a no-scroll zone. A swipe that starts on the picture draws a mark instead of scrolling. On a landscape phone the picture can fill the scroll area, which leaves no way past it. `pointercancel` runs `finish` (664) and saves a stroke even when the browser cancelled it, for example on a system gesture. There is no `isPrimary` check (637), so a second finger or a palm starts a new stroke over the first. Clear my marks is the only undo. There is no "remove the last one".
20. **Sort into groups** (question-view.js 356 to 472). The room uses `layout: 'rows'`: each card with a chip for each pile. That is a tap with no drag, the right choice for touch. The chips are 32 px, 6 px apart (site.css 964). The drag layout (`columns`) is only on the stage. There `.sort-card { touch-action: none }` (976) blocks scrolling, and drag uses document-level pointer events (417 to 419). That is acceptable only because a tap on a card and then a tap on a pile also works (376 to 379, 439).
21. **Results, after answering or revealed.** Bars (`.open-bars`, 3389) and the sort grid (`.sort-results`) do not take taps, and their numbers wrap.
22. **Asked again (round two).** `.open-rounds` lists the first answer above the new one (1900). It is text only, so it needs no fix.

### The other audience parts
23. **Name field** (nameField, 2578). It already has `autocomplete="name"`. It needs 16 px type and `autocapitalize="words"`. Its Save is 36 px.
24. **Propose and vote** (1897 to 1905, 2002 to 2016). The field and Propose are side by side. Vote is a 36 px pill showing only a number once anyone has voted, and Remove (36 px) sits 8 px from it. Vote's touch target should be the whole row; today it is a small pill at the row's end.
25. **Reactions and stances** (buildReactions, 2686). There are 8 emoji in a single row at 34 to 48 px wide with 2 px gaps (3396), and 3 stances 36 px tall with 4 px gaps (3398). Both always take about 90 px at the bottom, keyboard or not. In Zoom they fold behind a React summary (2696), and that pattern already exists for the room.
26. **Look up, Turn to your neighbor** (drawCalm, 849 to 871). This is a full-screen calm overlay. The type scales with `vmin`, nothing vibrates, Leave is a site `.btn-secondary` at 44 px because it sits outside the panel, and the screen is centered and safe. This part is already touch-right. The one gap: `role="status"` on a full-screen takeover with a ticking clock may be announced every half second when it redraws (854), which needs a VoiceOver check.
27. **Table groups.** `assets/room-tables-lib.js` is untracked and still being built. There is no phone view to measure yet. The rules in section 5 apply when it lands: the table's mark at least 3rem, notes fields at 16 px, and Leave and Done at 48 px.
28. **Workbook** (wbBlocks, 1577 onward). Its textareas are 14 px, and its table cells shrink to 63 px wide at 320 px with no sideways scroll wrapper (site.css 4084). Answers save 800 ms after typing stops (1586), which is good on a phone. Keep a copy is 36 px.
29. **Draw together and the board on a phone.** The panel says only "Follow along on the main stage." (addon-lib.js 1213). Drawing needs See the stage here, which is the 26 px pill in the top corner (site.css 4159, room-page.js 274 to 286). This is the largest gap for touch: the one part that is all hands has no way in from the panel. Once open, Excalidraw draws its own mobile interface when its box is narrow.
30. **Your page from today** (giveMyPage, open-room.js 817; MyPage.give, my-page-lib.js 105). It downloads a `text/markdown` file through an `<a download>`. On iOS Safari a blob download shows the download sheet or a preview that people may not find again. This needs a real-iPhone check. If it is lost, use Web Share (`navigator.share({ files })`) first. The share sheet is the phone's own way to keep a file.

---

## 4. Ranked fix list, as rules for DESIGN-KIT.md

Proposed as a new section, **"Touch and any screen (the audience's own device)"**, under The parts. Each rule names its check, as AGENTS.md asks. I have not edited DESIGN-KIT.md.

### Must fix (before the next real room)
- **T1. A tap target is at least 44 x 44 CSS px. On a phone, a control a person uses during the session is 48.** It applies to every button, link that stands alone, chip, field, and summary in `.in-room` and `.is-touch` (defined in section 6), and in any part an audience uses. Inline links in a sentence are exempt. *Check: a test that renders the room fixture at 320 and 375 px with `touch-measure.js` and fails on any non-inline target under 44.* Fixes findings 1, 14, 17, 20, 23 to 25, and 28.
- **T2. Targets are at least 8 px apart, edge to edge.** Rows of small things (reactions, piles, stances) get bigger, or fold, rather than squeeze. *Check: the same test, under 8 px.*
- **T3. A field's text is at least 16 px everywhere, on every device.** Never fix it with `maximum-scale` or `user-scalable=no`, which stop people with low vision from zooming. *Check: the same test, plus a source test refusing a font-size under 16px on `input`, `textarea`, or `select` in site.css.* Fixes finding 2.
- **T4. No control lives in a corner, and none is smaller than its neighbors to make room.** See the stage here and Larger stage become ordinary 48 px buttons in the flow of the panel. When the stage shows Draw together, a board, or a website, the panel's own part for that moment offers **Draw**, **Open the board**, or **Open the website** as its one primary button. That button opens the stage at full screen with a 48 px Back. Fixes findings 4, 29, and 13 (an opened stage is never scaled).
- **T5. The page respects every safe area.** All four insets apply at every width, combined with the page's own padding through `max()`. *Check: a source test that `.in-room` sets `--inset-*` from `env(safe-area-inset-*)`.* Fixes finding 4.
- **T6. Nothing important sits under the on-screen keyboard.** While a field has focus, the reactions fold away. A field's send button sits in the flow directly under the field, never in a bar fixed over the keyboard. The page reads `visualViewport` only to fold and unfold. *Check: device only (section 7).* Fixes findings 3 and 12.

### Should fix
- **T7. Hover is extra, never needed, and never sticks.** New `:hover` rules go inside `@media (hover: hover)`. Each pressable control has an `:active` look for touch. In `.in-room`, the existing panel hover rules are reset under `(hover: none)`. *Check: a source test that every `:hover` added after this date is inside `(hover: hover)`, plus a count of older ones that may only fall.* Fixes finding 5.
- **T8. A drag surface takes the page's scroll only while a stroke is being drawn, and only for the primary pointer.** A mark starts after a press that moves less than 10 px in the first 120 ms, or once the person chooses Draw. Otherwise the swipe scrolls. A cancelled pointer saves nothing. Every drag has a tap alternative. *Check: unit tests on the field's event handler.* Fixes findings 19 and 20.
- **T9. A field shows its name as a label, not only a placeholder.** It sets `autocomplete`, `autocapitalize`, and `enterkeyhint` for what it holds. Fixes findings 10, 16, and 23.
- **T10. The room page scrolls inside itself without reloading.** `.p2-body` gets `overscroll-behavior: contain`, and the room's `html` gets `overscroll-behavior-y: none`. Fixes finding 8.
- **T11. Wider screens get more layout, not more margin.** See section 6. Fixes finding 11.
- **T12. A file handed to a person uses the phone's share sheet first.** Use Web Share with a file, then fall back to download and then to a new tab. Fixes finding 30.
- **T13. Several choices says so in the interface, not in a sentence.** Each choice shows a checkbox mark (an SVG square that fills when chosen); one choice shows a round mark. This follows "Interface, not explanation." Fixes finding 14.

### Nice
- **T14.** `touch-action: manipulation` and `-webkit-tap-highlight-color: transparent`, together with an `:active` style, on `.in-room` controls (finding 9).
- **T15.** A short `navigator.vibrate` is never used (the calm screen already promises none; open-room.js 892). Say so in the kit so no one adds it.
- **T16.** Foldables: no special layout. The fluid grid in section 6 handles them. Revisit if a real foldable shows a hinge across a control (`horizontal-viewport-segments: 2`).
- **T17.** The design kit's line "an icon alone carries its words as a tooltip" gains: "and, for touch, an aria-label and never an icon alone in an audience's view."

---

## 5. A touch-first pattern for each question kind

Shared sizes for all of them: a control 48 px tall (`--tap`), 8 px gaps, 16 px type (`--field-font`). The question heading stays in the flow (not sticky) so the page scrolls as one column. The one send action is the last thing under the answer. With the keyboard open the reactions fold away.

1. **One choice.** A full-width row per choice, at least 48 px, with its text left-aligned and wrapping, and a round mark at the start that fills when chosen. A tap sends, as now. A second tap on another choice moves the answer. The keyboard is not involved.
2. **Several choices.** The same rows with a square mark that shows a check. Each tap sends the set, as now. No "Choose as many as fit" sentence: the square marks say it (T13).
3. **Scale.**
   - **Shape.** One row of equal square buttons, `repeat(N, minmax(44px, 1fr))`, 56 px tall. The end words sit under the first and last as plain labels, not inside the buttons. The buttons say only 1 to N.
   - **Narrow screens.** Below `N x 44 + (N - 1) x 8` px, the row wraps to the current stacked rows.
   - **Input.** A tap sends. There is no slider: a slider needs a drag and is a poor fit for a phone used one-handed.
4. **A few words.**
   - **Field.** A full-width input at 16 px and 48 px tall, with a visible label (the prompt is the heading, and the label says "Your answer"), `enterkeyhint="send"`, `autocapitalize="sentences"`, and `maxlength` 60.
   - **Send.** Directly under the field, full width below 40rem.
   - **Keyboard.** Return sends and closes the keyboard (already: submit, then blur).
5. **Own words.**
   - **Field.** A textarea at 16 px, at least 4 rows, that grows as text is typed (`field-sizing: content` where supported, otherwise a `rows` bump on input), with `enterkeyhint="enter"`.
   - **Send.** Under it.
   - **Keyboard.** With the keyboard up the page scrolls to keep the field and Send visible. Nothing is fixed over the keyboard.
6. **Put in order.**
   - **Each row.** The row is 56 px: its number, its words, and a drag handle (a grip icon in a 48 x 48 target).
   - **Drag.** Pointer Events on the handle only. Only the handle has `touch-action: none`, so the rest of the row scrolls the page. Pressing the handle lifts the row (`setPointerCapture`), and moving it past half a neighbor's height swaps the two.
   - **Without dragging.** Up and down stay as two 44 px icon buttons (arrow-up and arrow-down from `PanelControls.ICONS`, each with an aria-label) for anyone who does not drag.
   - **Tap to place.** A tap on a row's number opens a 1-to-N chooser, so the fourth item reaches first in one tap.
   - **Keyboard.** None is involved.
7. **Put a dot on it.**
   - **Picture.** Full width. A tap places the dot.
   - **Seeing where it lands.** Draw a 28 px ring at the pointer's position on `pointerdown`, so it shows beside the finger before lifting, and place the dot on `pointerup` where the ring is.
   - **More than one dot.** "Press again to move the nearest" stays.
   - **Scroll and zoom.** Keep `touch-action: manipulation` so a swipe scrolls and a pinch zooms. Placing waits for a tap, not a drag.
   - **Undo.** A 48 px Undo for the last dot.
8. **Mark it up.**
   - **The step to draw.** A 48 px **Draw** toggle above the picture. While it is off, the picture scrolls like any picture. While it is on, the picture gets `touch-action: none` and a visible ring in the accent. Below 40rem it also takes most of the screen height (`min(70svh, width / ar)`) so the finger has room.
   - **Drawing.** Primary pointer only (`ev.isPrimary`). A cancelled pointer discards the live stroke.
   - **Buttons.** Undo, which removes the last mark, and Clear my marks, each 48 px. Done turns Draw off.
   - **Why the step.** It costs one tap and removes the scroll trap. It is also how phone drawing apps work.
9. **Sort into groups.**
   - **Each card.** Keep the rows: each card on a 56 px row with a chip for each pile. The chips are 44 px tall with 8 px gaps, wrapping under the card's words below 40rem, and the chosen chip is filled.
   - **No drag in the panel.** Taps only.
   - **Sending.** The send button stays under the list.
   - **On a stage someone opened on their phone.** The columns layout keeps its tap on a card, then a tap on a pile. The cards' `touch-action: none` changes to `pan-y`, with the drag starting only after a 150 ms press, so a swipe across the cards still scrolls.

Each kind keeps its current keyboard and screen-reader path, so nothing gets worse for a laptop.

---

## 6. A layout system for any screen

**Scope.** It is driven by the device's own capability, not a user-agent sniff. `.in-room`, which room-page.js already sets, is the in-person scope. Touch sizing also applies wherever the primary pointer is coarse, so a Meet or Zoom room opened on a phone (the room page without `in=room`) benefits too.

```css
/* Tokens, in :root (DESIGN-KIT.md Tokens gains these). */
:root {
  --tap: 48px;            /* a control used during a session, on touch */
  --tap-min: 44px;        /* the floor everywhere */
  --tap-gap: var(--space-2);  /* 8px between targets */
  --field-font: max(16px, 1rem);
  --inset-l: max(var(--space-4), env(safe-area-inset-left));
  --inset-r: max(var(--space-4), env(safe-area-inset-right));
  --inset-b: max(var(--space-2), env(safe-area-inset-bottom));
  --inset-t: env(safe-area-inset-top);
}

/* The audience's room: touch sizes, its own type, its own insets. */
.in-room .p2-panel, .is-touch .p2-panel { font-size: 16px; line-height: 24px; }
.in-room .p2-panel .ctl.btn-primary, .in-room .p2-panel .ctl.btn-secondary, .in-room .p2-panel .ctl.btn-danger,
.in-room .p2-panel .ctl-text, .in-room .p2-panel .ctl-icon, .in-room .sort-chip, .in-room .open-vote,
.in-room .room-stage-see, .in-room .room-stage-size {
  min-height: var(--tap); min-width: var(--tap-min); font-size: 16px; touch-action: manipulation; -webkit-tap-highlight-color: transparent;
}
.in-room .p2-pane input:not([type="checkbox"]):not([type="radio"]), .in-room .p2-pane textarea, .in-room .p2-pane select,
.in-room .open-lobby input { font-size: var(--field-font); min-height: var(--tap); }
.in-room .open-picks .ctl { justify-content: flex-start; text-align: left; white-space: normal; padding-block: var(--space-2-5); }
.in-room .p2-top, .in-room .p2-body, .in-room .p2-low { padding-left: var(--inset-l); padding-right: var(--inset-r); }
.in-room .room-panel { padding-bottom: var(--inset-b); }   /* every width, not only under 48rem */
.in-room .p2-body { overscroll-behavior: contain; }
html:has(body.in-room) { overscroll-behavior-y: none; }
.in-room .ctl:active, .in-room .sort-chip:active, .in-room .react-btn:active { transform: scale(0.98); background: color-mix(in srgb, var(--accent) 14%, transparent); }
@media (prefers-reduced-motion: reduce) { .in-room .ctl:active, .in-room .sort-chip:active { transform: none; } }

/* Hover never sticks on touch. */
@media (hover: none) {
  .in-room .p2-panel .ctl-outline:hover:not([aria-pressed="true"]),
  .in-room .react-btn:hover, .in-room .btn-secondary:hover:not([aria-pressed="true"]) { background: transparent; border-color: var(--edge); }
}

/* Phone (default, under 40rem): one column. The one send action ends the
   answer, in flow. At the foot: Agree / Not sure / Disagree and a React button. */
.room-react { display: grid; grid-template-columns: repeat(3, 1fr) var(--tap); gap: var(--tap-gap); padding: var(--space-2) var(--inset-r) var(--space-2) var(--inset-l); border-top: 1px solid var(--rule); }
.room-react-sheet { display: grid; grid-template-columns: repeat(4, 1fr); gap: var(--tap-gap); }   /* 8 emoji as 4 x 2, each >= 48px */
.in-room.is-typing .p2-low { display: none; }   /* set by focusin/focusout and visualViewport */

/* Short screens (landscape phones): the title on one line, the foot folded to React. */
@media (max-height: 30rem) {
  .in-room .p2-title { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .in-room .open-stances { display: none; }   /* stances move into the React sheet */
}

/* Tablet and laptop without the stage (48rem and up): a wider column, the
   answer and the foot side by side once there is room. */
@media (min-width: 48rem) {
  .in-room .room-page { max-width: 46rem; }
}
@media (min-width: 56rem) {
  .in-room .room-page { max-width: 64rem; }
  .in-room .p2 { display: grid; grid-template-columns: minmax(0, 1fr) 18rem; grid-template-rows: auto minmax(0, 1fr); }
  .in-room .p2-top { grid-column: 1 / -1; }
  .in-room .p2-low { grid-row: 2; grid-column: 2; border-top: 0; border-left: 1px solid var(--rule); align-content: start; }
}
/* With the stage shown on a wide screen: stage and panel side by side, as the call's room page already does. */
@media (min-width: 56rem) and (orientation: landscape) {
  .in-room .room-page.has-stage { display: grid; grid-template-columns: minmax(0, 1fr) 24rem; max-width: none; }
  .in-room .room-page.has-stage .room-stage { aspect-ratio: auto; max-height: none; height: 100dvh; }
}
```

**The JavaScript the layout needs, in room-page.js.** It needs no new library.

1. **Folding while typing.** `focusin` and `focusout` on the panel toggle `body.is-typing` when the target is a field. As a second signal, where `visualViewport.height < innerHeight - 120`, the same class is set. Clear it on `focusout` after 100 ms.
2. **Touch on a wide screen.** Set `body.is-touch` from `matchMedia('(pointer: coarse)')` with a change listener, so a laptop with a touch screen used by mouse keeps Meet's sizes.
3. **No scaling of an opened stage.** In the room, an opened stage is never scaled. When it is open, the panel's Draw, Open the board, or Open the website takes it to `position: fixed; inset: 0` with a 48 px Back placed at `top: max(8px, env(safe-area-inset-top))`.

**Why not a fixed bottom bar for Send.** iOS keeps the layout viewport tall when the keyboard opens, so a fixed bar either hides under the keyboard or needs `visualViewport` arithmetic that differs by browser. On iOS 26, fixed content is reported clipped at the floating toolbar. And NN/g, citing Hoober, finds the middle easier to tap than the bottom. So Send stays in the flow under the answer, the place a person's eyes already are. The foot holds only what is always available: stances and React. It is a flex child of the panel column, already in flow (`.p2-low`, `flex: none`), and it is not `fixed`.

**Consistency with the kit.**
- The Meet look (rounded 18 to 24 px controls, Google Sans) stays.
- Only sizes, spacing, and type grow, which the kit allows for "one part's own geometry" with a comment.
- New breakpoints are the kit's own 40, 48, and 56rem. `max-height: 30rem` is new, so the kit's breakpoint rule needs one line for height.
- No new words appear on screen except the button names Draw, Undo, Done, and React. These are verbs from the lexicon, and React already exists in Zoom.
- Pill-shaped See the stage here becomes a normal outline button, matching "What it never uses: pills."

---

## 7. What only a real device can show, and how to test it

| Question | Why a desktop cannot answer it | Test with |
|---|---|---|
| Does a field under 16 px zoom, and does the fix stop it? | Only iOS Safari zooms. | iPhone, tap into the name field, before and after the fix. Screenshot with `xcrun devicectl` or the phone's own screenshot. |
| Keyboard: does Send stay visible, does the reaction foot fold, does the page stay shifted after the keyboard closes? | Desktop Chrome has no on-screen keyboard. Chrome's device mode does not resize the visual viewport. | iPhone and iPad (Safari), and the Windows PC if it has touch, or else an Android phone if one is available. For each: open a few words, type, send, look. |
| Drag versus scroll on Mark it up, the stage's Sort columns, and Put in order's handle | Mouse events in a desktop window never trigger `pointercancel` or a pan decision. | iPhone: start a swipe on the picture with Draw off (it should scroll) and on (it should draw). Two fingers at once. Swipe up from the home indicator mid-stroke (it should save nothing). |
| Pinch zoom still works on the page | `touch-action: none` and `manipulation` behave only with real touch. | iPhone: pinch the question text, the picture, and the stage. |
| Pull to refresh does not reload the room | An Android Chrome gesture. | Android phone if available, otherwise an iPhone (Safari has no pull to refresh on a normal page, but check the bounce). |
| Safe areas in landscape and on iPad | Insets are 0 on a desktop. | iPhone turned sideways (the camera housing on the left and right), and iPad with its home indicator. |
| iOS 26 floating toolbar over the foot | Only Safari 26 draws it. | iPhone on iOS 26, Safari's Bottom tab-bar setting and Compact. |
| Your page from today: where the file goes | Download handling is per browser. | iPhone and iPad: tap it and see whether the file can be found again in Files. Then try the Web Share version. |
| Larger Text and page zoom | iOS Dynamic Type does not reach web pages that use px; Safari's aA page zoom and Chrome Android's text scaling do. | iPhone: Safari aA at 200 percent. Check that the reaction row and the sort chips wrap and do not clip. |
| VoiceOver on the calm clock | Announcement timing. | iPhone with VoiceOver on, during Turn to your neighbor. |
| Wake Lock | Already in room-lib.js 51. Phones refuse it in some states. | Leave an iPhone on the room for 3 minutes untouched. |

**With what is on hand.**
1. **Mac Chrome window**, before any device. Open DevTools device mode with iPhone SE (375 x 667) and iPhone 14 Pro Max (430 x 932), then turn on touch emulation. Paste `touch-measure.js`. Run `TouchMeasure.run({ overlay: true })` on a live room, and `TouchMeasure.widths(location.href, [320, 375, 390, 430, 768, 1024], { overlay: true, keep: true })` for the iframe widths. Device mode emulates `(hover: none)` and `(pointer: coarse)`, so hover resets can be seen. It does not emulate the keyboard or zoom on focus.
2. **Windows PC Chrome** (over SSH and the desktop task): the same script at 1024 and 1366. If the PC has a touch screen, tap through every kind for real Pointer Events with touch.
3. **iPhone and iPad.**
   - **Joining.** Open the room by scanning the projector's code or by typing the four characters. Only real hardware answers the keyboard, zoom, safe-area, and drag questions above.
   - **Seeing.** Screenshots through `xcrun devicectl` (the method in the device memory). To measure on the phone itself, connect Safari's Web Inspector from the Mac (Develop menu, the iPhone) and paste the same script into its console. That gives real iOS numbers, including `visualViewport` with the keyboard up.
   - **The iPad passcode.** UI automation on the iPad needs Ben to enter its passcode once.
4. **Order:** Mac measurement after the fix lands, then the PC, then one iPhone pass through all nine kinds, propose and vote, reactions, the name field, Look up, Turn to your neighbor, the workbook, Draw, and Your page from today, in portrait and landscape, light and dark. Record each as verified or not in the in-room README tick log.

---

## 8. The measurement tool

`research/inroom/touch-measure.js`, a standalone script with no dependencies.

- **What it reports.** Every visible interactive element: semantic controls, plus anything with a pointer, crosshair, or grab cursor, such as the dot picture. For each, its size. It flags:
  - under 44 x 44, and under 24 x 24 as failing WCAG 2.5.8, with inline links in a sentence exempt;
  - neighbors closer than 8 px, skipping nested elements and ones scrolled out of their box (`scrolledAway`);
  - fields under 16 px;
  - anything past the right edge, and sideways scroll.

  Beyond flags, it reports the device's `hover`, `any-hover`, `pointer`, `any-pointer`, reduced motion, color scheme, the viewport meta tag, and `visualViewport`. From same-origin style sheets it lists `100vh` rules, `:hover` rules outside `(hover: hover)`, the safe-area rule count, and every fixed or sticky element with its distance from the top and bottom.
- **How to use it.**
  - In the console: `TouchMeasure.run()`.
  - `TouchMeasure.run({ overlay: true })` outlines each problem in red with its size, ready for a screenshot. `TouchMeasure.clear()` removes the outlines.
  - `TouchMeasure.run({ group: '[data-kind]' })` names each target's section.
  - `TouchMeasure.widths(url, [320, 375, 390, 430, 768, 1024], { wait: 4000, overlay: true, keep: true })` measures the page in same-origin iframes of each width. Headless and desktop Chrome cannot go below about 500 px, so this is how to see 320 to 430.
  - Every call returns the report object, so a test or a DevTools Protocol script can call `Runtime.evaluate` on `JSON.stringify(TouchMeasure.run({ quiet: true }))` and assert on `failing`.
- **What it cannot see.** Hit areas widened by padding on a parent, or by pseudo-elements, count at the element's own box. Gestures, the keyboard, and zoom are out of its reach. Elements inside cross-origin frames, such as the stage's Excalidraw if served elsewhere, are skipped. The stage frame here is same-origin, so measure it by running the script inside the frame (DevTools' frame picker).

The builder's test for T1 to T3 can reuse it directly. Load the room fixture in headless Chrome as the responsive check does (`tools/responsive/check.mjs`), run it at 320 and 375 px with touch emulation, and fail on `failing > 0` for non-inline targets. One negative control is required: a 36 px button the test must flag.
