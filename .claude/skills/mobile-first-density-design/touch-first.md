# Touch first, any screen size

Read when a screen is used with a finger: any phone page, any tablet, any
page an audience opens on their own device. Density comes from removing chrome
(`SKILL.md`); touch adds what a finger needs. Test at 320 and 375 px before
anything wider. A desktop window cannot show a keyboard, zoom, safe areas, or
a real drag; see the device list at the end.

## Rules

- **A tap target is at least 44 points, and 48 for a control used during the
  session** (answering, sending, the leader's buttons). Buttons, chips,
  summaries, fields, and links that stand alone. A link inside a sentence is
  exempt.
- **Targets are at least 8 px apart, edge to edge.** A row of small things gets
  bigger or folds into one control; never squeeze.
- **A field's text is at least 16 px on every device**, so iOS does not zoom
  the page when it takes focus. Never fix zoom with `maximum-scale` or
  `user-scalable=no`; they stop people with low vision from zooming.
- **Name a field**: a visible label, plus `autocomplete`, `autocapitalize`, and
  `enterkeyhint` for what it holds.
- **No control lives in a corner.** A corner button is unreachable by a thumb
  and is the first thing a safe area covers. The one main action sits in the
  flow, where the eye ends.
- **Respect all four safe-area insets**, combined with the page padding using
  `max()` (`max(1rem, env(safe-area-inset-left))`), at every width and in
  landscape.
- **Height is `100dvh`**, never `100vh`, so the browser's own bars do not hide
  the foot of the page. Leave room for a floating browser toolbar at the foot.
- **Nothing important sits under the keyboard.** A send button sits in the flow
  directly under its field, never in a bar fixed over the keyboard. Read
  `visualViewport` only to fold away secondary controls while a field has
  focus, and unfold when it blurs.
- **Hover is extra and never sticks.** New `:hover` rules go inside
  `@media (hover: hover)`; reset old ones under `(hover: none)`. Every
  pressable control has an `:active` look.
- **`touch-action: manipulation`** on controls (no double-tap delay) and a
  transparent tap highlight beside the `:active` look. `touch-action: none` only
  on a drawing surface, and only while a stroke is drawn.
- **Every drag has a tap alternative.** A drag surface takes the page's scroll
  only while a stroke is being drawn and only for the first finger; a cancelled
  touch saves nothing; a second finger starts nothing. Reorder by a handle alone,
  with numbers to tap and two arrow buttons.
- **The page scrolls inside itself without reloading** (`overscroll-behavior:
  contain` on the scroller, `overscroll-behavior-y: none` on the root).
- **Wider screens get a wider column and larger type, not more margin.**
- **Several choices says so in the interface**: a square mark for several, a
  round mark for one, never a sentence.
- **An icon alone carries an `aria-label`**, and in an audience's view never
  stands alone where words fit.
- **No vibration** unless the platform's haptic taxonomy asks for it.
- Reduced motion turns off pulses and pressed shrinking. Text at 200 percent
  wraps: `min-height`, never `height`, on text controls.

## Check without a device

Render the page at 320, 375, 390, 430, 768, and 1024 px (each in an iframe,
because a headless browser has a floor of about 500 px), emulate touch, and run
a script that lists every interactive element's box and fails on one under 44
or one with a neighbor closer than 8 px. Put the same measurements in a test
that reads the real rules, with a negative control (a 36 px button that must
fail).

## What only a real device shows

The keyboard moving the page; a field under 16 px zooming; safe areas in
landscape; a drag taking the page's scroll; a floating browser toolbar over the
foot; page zoom at 200 percent; where a saved file lands; the Wake Lock being
refused; a locked phone dropping its socket. Method: `in-room-presenting`.
