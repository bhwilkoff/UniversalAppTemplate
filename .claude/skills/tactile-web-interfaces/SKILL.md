---
name: tactile-web-interfaces
description: "Use before building a web part people grab, throw, stack, or weigh, or one with physics, 3D materials, or impact sound. Triggers: physics, drag and throw, weight, heft, three.js, Rapier, Planck, WebGL canvas, tactile, interactive model, side-panel 3D."
---

# Tactile web interfaces

## What this covers

Building a thing on a web page that has weight: it lags the hand when it is heavy, lands where it was let go, makes the sound of what it is made of, and comes to rest. When that helps and when it is noise, which free libraries, the loop, the hold, sound, budgets for weak laptops and call side panels, the equivalent for people who cannot drag, and how to test something you would otherwise only look at.

There are four worked examples, all in bhwilkoff/UniversalAppTemplate:
- **A 3D balance on a page of its own**, at commit e43e88ae9: `assets/weigh-lib.js` (rules), `weigh-sim.js` (physics), `weigh-scene.js` (drawing and pointer), `weigh-sound.js`, and `weigh.js` (the page). "The example" below means this one, and numbers marked "measured" come from it or from the packages on December 24, 2026.
- **The same idea as a way to answer a question in a live class**, pull request 87 (Weigh it up): `assets/heft-lib.js` (motion) and `assets/heft.js` (drawing and pointer), with no library. It replaced the first, because a page with two blank fields was a demonstration and not something a class would do. Section 2 says what changed.
- **Place your stones**, pull request 95: `assets/stones-lib.js` and `stones.js`. Everyone has the same few stones to spend. The group's wait above a closed gate, then the same ones fall where people put them. Canvas, no library, up to nine hundred drawn.
- **Tie ideas together**, pull request 98: `assets/ties-lib.js` and `ties.js`. People tie ideas that belong together, and the ties pull them into place. Buttons and SVG lines, no canvas.

Read first: `learning-orientation-design` (should it exist), `native-platform-first` (a native control wins when it does the job), and the app's own design doc.

## 1. Does weight carry the meaning?

Finish this sentence before writing code: "A person learns or decides ___ by handling it, and a list, a slider, or a picture would not show them that." If the blank is "that it is fun", stop.

Physics earns its place when the physical fact is the idea:
- balance (which reason does this rest on?), load, leverage, center of gravity
- order and support (what falls if this one goes?)
- effort (a heavy thing should be slow to move)
- a quantity too large to feel as a number

It is noise when the answer is a choice from a list, when people do it many times a day, when words must be read while they move, when the result would be read as a score, or when it decorates a page whose job is something else. One physical thing on a page is the most a page can carry; everything around it stays quiet.

**A test:** switch the physics off. If the page says the same thing, leave it off.

## 2. Put it where people already work

The first example was well made and in the wrong place. Before building, settle these:

- **Make it a choice inside something people already set up** (a kind of question, a type of slide), not a page of its own. The person running the session decides when to use it, and it gets their question, their settings, and their record for free.
- **Fill it with what is already there.** An empty field asks people to invent content for your widget. Offer what the group has written, to tick.
- **Check what people were told before showing their words to others.** If a question said only the leader reads the answers, its answers cannot turn up on a shared screen, even unnamed. Offer only words whose writers were told, and say it in the question that collects them.
- **Name what the group can do that a list cannot.** For the balance: take one reason off for everyone, and watch what it was holding up.
- **Nothing is taken from under a hand.** Results coming in leave a person's own in place, with the group's one press away. What the leader does for everyone (showing the results, taking something off) turns every screen to the group's, once a hand at work has rested for about five seconds, and their own stays one press back. Keep that decision in one small function with no page in it (`heftTurn` in `assets/addon-lib.js`) and test it: patched into the drawing code, it was wrong twice.
- **Show that people are finishing without showing what they chose.** A pile above a closed gate grows as each person is done. It gives the room something to watch, and gives nobody a hint of what the others did.
- **"Not told" is not "none".** When results are held back, send nothing, and draw nothing from nothing. A question closed before its answers were shown drew a row of zeros, which reads as nobody having answered. Then make sure the person in charge can still show them after closing.
- **Keep what a kind can do in one list that every surface reads** (ask again, show after closing, hold back). Kept separately, one of three screens forgets the new kind.
- **Work out the awkward cases on paper first:** one person, thirty people, someone late, a dropped connection, two quick changes before the first is saved, a double press, and the leader and a learner changing the same thing.

### Then build the plain version first

1. Write the rules as a file with no page and no physics (`*-lib.js`).
2. Build the whole task with native controls: fields, buttons, `<details>`. It must be complete.
3. Add the physical version as a second view of the same state. A hand changes the state; the state moves the bodies. Neither owns the other.

This order gives you the keyboard path, the screen reader path, the no-WebGL path, and the fallback after a lost context without building any of them separately.

## 3. Libraries

Check versions and licenses again before adding one (`npm view <name> version license`). Pin the version, vendor it with its LICENSE, and import it only when the part opens. Sizes are gzipped, measured.

| Need | Use | License | Size |
|---|---|---|---|
| Bodies that move in one plane, even when drawn in 3D | `planck` 1.5.1 (Box2D) | MIT | 61 KB |
| True 3D bodies, or hundreds of them | `@dimforge/rapier3d` 0.21.0 (WebAssembly) | Apache-2.0 | about 1.2 MB |
| The same, 2D and many bodies | `@dimforge/rapier2d` 0.21.0 | Apache-2.0 | about 0.9 MB |
| Drawing with light, shadow, and materials | `three` | MIT | 171 KB at 0.170.0, one minified file |
| Sound | the browser's Web Audio | none | 0 |

- **Count the dimensions that move.** Things that stack in a column and tip a beam move in one: height. About 130 lines of your own arithmetic do that (`heft-lib.js`) with no engine, no canvas, and real text in ordinary elements, which stays sharp, wraps, and is read by a screen reader. Reach for an engine when bodies can hit each other from the side.
- **Choose the plane before the engine.** People drag with a flat pointer on a flat screen. A 2D world drawn with 3D blocks is easier to handle, cannot topple out of reach, and is a twentieth of the download.
- Rapier's `-compat` packages carry the WebAssembly inside the script: no bundler needed, `await RAPIER.init()` first, and larger still. Plain packages need a bundler. Where a Content-Security-Policy limits scripts, as a call's add-on often does, WebAssembly also needs `'wasm-unsafe-eval'`.
- **Look inside the package before vendoring.** three 0.170.0 ships one minified file. 0.188.0 ships two unminified ones that import each other, 431 KB together, so pin 0.170.0 or bundle and minify first.
- `matter-js` and `cannon-es` are small and MIT, but had no release for a year or more when checked. Prefer the maintained ones.
- Draw flat shapes with SVG or canvas 2D when material and light say nothing. three.js is for when they do.

## 4. The loop

```js
const STEP = 1 / 60; let acc = 0, last = 0;   // set last = 0 whenever frames stop
function frame(t) {
  const gone = last ? (t - last) / 1000 : STEP; last = t;         // the first frame has no past
  acc = Math.min(acc + gone, STEP * 5);                            // capped: a slow frame never snowballs
  while (acc >= STEP) { acc -= STEP; sim.step(); }                // same physics at 60, 90, or 120 Hz
  draw(acc / STEP);                                                // blend each body's last two poses
  if (sim.resting() && !holding) stop(); else requestAnimationFrame(frame);
}
```

- **Fixed steps, always.** Stepping by the frame's own time changes the physics with the screen.
- **Stop drawing at rest.** Start again on a press, a change, or a resize. Stop when the tab is hidden or the canvas is off the screen (`IntersectionObserver`). Set `last` back to 0 when frames stop, or the first frame back jumps. Ask for a frame only when none is waiting: a resize inside a frame can start a second loop, and two loops draw everything twice on the slowest computers.
- **Rest is something the simulation says, never something a frame infers.** On a 120 Hz screen about every second frame has no step in it. A loop that took "nothing moved in this frame" for rest froze ideas partway, on top of each other. It looked right on a 60 Hz screen most of the time. Play the loop in Node at 144, 120, 60, and 24 frames a second, and check that everything ends in its place.
- **When the arrangement is the answer, work it out whole and then move to it.** `TiesLib.layout` gives every final place from the words and the ties alone, in a box of one fixed shape that each screen scales. The spring only gets there. So a projector, a phone, someone late, and reduced motion all have the same picture, and overlap can be tested on random maps without drawing any.
- **Count how often a fallback is used.** The first layout went back to its starting rows when it could not keep things apart. Three thousand random maps showed no overlap, and with twelve long ideas about a third of them had quietly not moved at all. Test that the thing happened, not only that nothing went wrong. The cure was to keep them apart during the whole pull, stepping back when there is no room, so there is always a good picture to stop at.
- **Nudging cannot pass through a full room.** To bring two far ideas side by side, let them trade seats before they are pulled. Then measure how much one more answer moves: free trading sent four or more ideas across the stage for a third of late answers, and a small cost for leaving the seat they began in cut that to about one in sixteen.
- **Keep the engine out of the drawing file.** A sim file that imports no DOM runs in Node, and then it can be tested in milliseconds.
- **No `Math.random()` in the sim.** Vary by a counter. A pile that fails once in forty runs cannot be fixed until it fails every time.

### Making it settle

- **Mind mass ratios.** A light beam holding ten times its own mass stretches its joints, passes its stops, and trembles forever. Give structure about the mass of its load, equally on both sides, and raise the iterations (20 velocity, 10 position) before anything cleverer. In the example this was the difference between dozens of 315 random stacks trembling forever and none.
- When everything is slower than a small speed for half a second, raise damping gradually. Damping changes how it stops, never where.
- Damping, limits, and soft restoring torque are design controls. Decide what a lean should look like, then find the torque.
- One-way surfaces (turn a contact off in `pre-solve`) let a person lift a thing straight up through a shelf. Nobody should have to steer around the furniture.
- Keep words upright with a torque toward level, not by locking rotation, or it stops feeling like a thing.

## 5. The hold

This is where weight is felt. Do not set the body's position to the pointer.

- Pull with a spring at the exact point grabbed (`MouseJoint` in Planck). Give the hand **one** maximum force and give heavier bodies a lower frequency. The heavy one lags, sags, and swings; the light one snaps to the finger. Nobody has to be told which is which.
- Say it with more than lag: heavier is also taller, darker, and lower in pitch. Never color alone.
- On release keep the body's own speed, capped, so a flick is a throw and never leaves the scene. Put walls at the edges of the screen, mark thrown bodies as `bullet` (continuous collision), and bring back anything that still escapes.
- **A quick hand lets go before a heavy body arrives.** Over a place that takes it, keep pulling until it is there, up to about 0.8 s. Without this a fast drag looks like a refusal.
- Use Pointer Events with `setPointerCapture`, and end the hold on `pointercancel` and `lostpointercapture` too.
- **Do not take the page's scroll.** CSS `touch-action: pan-y pinch-zoom` on the canvas, and a non-passive `touchstart` that calls `preventDefault()` only when the finger is on a body. Then a finger beside the thing still scrolls.
- Give a finger a wider catch than the shape: at least 44 px across.
- **A hand can be quicker than the save.** Keep what the person has now apart from what was last sent and what came back. An answer that comes back late is not a new one from another screen, and must not undo what the hand did since. Test it: finish, take one back at once, and let the first save return.
- A press selects: open the plain controls for that thing, whether or not a drag follows.

## 6. Sound

- Drive it from the collision: the closing speed as two bodies meet sets loudness and brightness; what it is made of sets the tones. Ignore anything slow, and one body at most once in about 120 ms.
- Three short parts make most materials: a low falling tone for mass, a few decaying partials for what it is made of (none for felt, inharmonic ones for metal), and filtered noise for the surface. Vary the pitch by about 3 percent so repeats do not sound like a machine.
- Put a compressor last and cap the voices.
- Create or resume the `AudioContext` inside a press, before any `await`; browsers keep it suspended otherwise. Suspend it when sound is turned off.
- **In a call, off until asked.** A panel's sound reaches everyone through one open microphone. Give it a visible switch, and never let sound be the only sign of anything.

## 7. Budgets

| | Aim for |
|---|---|
| Extra download, first open | under 300 KB gzipped, loaded only when the part opens (the example is about 250 KB) |
| Physics step | under 2 ms on the slowest computer you support (the example takes about 0.4 ms for 6 moving bodies on an M3 slowed 6 times) |
| Draw calls | under 50 (the example draws 23 with 6 bodies) |
| Pixel ratio | 2 at most; 1 to 1.5 when frames are slow |
| At rest | no frames at all |

- Measure after the first 20 frames; shader compiling makes them slow everywhere. If the next 30 average over about 28 ms, drop the shadows and pixel ratio. If the lighter frames still average over about 55 ms, go to the no-motion mode in section 8.
- Share geometry and materials, dispose of what you remove, and use `InstancedMesh` past about 50 copies of one shape. Watch `renderer.info.memory` across 20 adds and removes: it must not climb.
- Ask for `powerPreference: 'low-power'`. In a call, the video is already using the machine.
- One canvas per page. Browsers drop the oldest WebGL context past a limit, and yours may be the one. Handle `webglcontextlost` (prevent its default, show the plain view) and `webglcontextrestored`.
- Keep brand colors true with `NeutralToneMapping`. The filmic curves gray them.
- Reflections make metal look like metal. A tiny scene of a few bright panes through `PMREMGenerator` does it with no image to download.
- Draw words on a body with a canvas texture at about twice their size on screen, and aim for 12 px or more at the smallest width. A camera that backs away to fit a tall stack shrinks them: the example falls to 9 px at three heavy blocks on one side and 6 px at six, at 320 by 500. So the same words must always be readable in the plain view, and pressing a body must open them there.

### Inside a call's side panel

- Design at 320 by 500 first, then let it be fluid from 300 to 480. About half the height is the most the scene can have.
- Keep the scene in view (`position: sticky`) while the controls under it change it, and give the page a matching `scroll-padding-top`, or keyboard focus lands beneath it.
- The panel is a frame of another origin. The clipboard may be refused: show the words, selected, for the person to copy. Storage may be partitioned or refused: wrap it in `try`. Closing the panel ends its `sessionStorage`, so work a person would miss goes in `localStorage` with a way to clear it.
- No dialogs, no hover-only help, and no full screen.
- Read `google-meet-addon` and `zoom-apps` for what each panel refuses. Sound and frame rate inside a real call have not been observed yet.

## 8. Everyone can do it

- **Every action has a way without dragging, and without a keyboard being the only other way.** WCAG 2.2, 2.5.7 (AA) asks for a single-pointer alternative to dragging. The plain controls from section 2 are both.
- Hide the canvas from assistive technology (`aria-hidden="true"`) when the plain view says everything it says, and announce each result once in a `role="status"` line: what moved, then what follows from it. Never announce motion.
- **Reduced motion is not "slower".** Solve the physics whole (`settle()`), draw once at rest, and run no frames except while a hand holds something. Listen for the setting changing.
- Without WebGL, hide the canvas and show the state in words that were there all along.
- No flashing, no camera shake by default, and no vibration in a call.

## 9. Testing it

Looking at it is necessary and catches the least. In this order:

1. **The physics in Node.** Load the arrangements a person could make, step to rest, and assert the meaning: which way it leans, which side each body is on, that it rests, and that it stays within its stops. Add 150 seeded random arrangements. The fixed cases passed here while many random stacks never stopped shaking.
2. **The hand in Node.** Carry a body along a path at a person's pace and let go. Assert where it lands, and that the same move leaves a heavier body measurably further behind.
3. **The page in a real browser**, at the panel's size, inside a frame of another origin: a mouse drag, a touch drag with a scroll beside it, the whole task by keyboard, reduced motion, no WebGL, and silence until asked. Give the page a small handle that returns a body's position on screen so the test can press it.
4. **Pictures** of rest, a tall stack, and both themes, at the narrowest and widest sizes. Read them for clipped words, muddy colors, and bodies cut by the edge. A brand color that works as a filled shape can vanish as a line: a thin thread needs its own lighter and darker mixes.
5. **The group.** One leader and several people in separate browser contexts against a test server, then thirty simulated ones. In the second example this is where a balance sent from a person's own stage still showed as empty in their panel.
6. **A slow computer**: 4 to 6 times CPU throttling, then a real old laptop and a phone. A fast Mac proves nothing here.
7. **Break it on purpose.** Put the old constants back and see the test fail.

A difference between two screens that should match is a bug until it is explained by something you saw. "The browser paused that frame" was the easy answer for the frozen ideas in section 4, and it was wrong.

Traps in the harness, each one met while building the examples:
- Headless Chrome drops presses on the last 90 px or so of a frame of another origin that fills the page. `--window-size` alone does not cure it. Make the page taller than the lowest thing you press. To tell this trap from a real fault, press at several heights in an empty page framed the same way.
- A press in such a frame can arrive after the driver's call returns. Wait for what it changes.
- Something animating out is still in the page. Select what is staying (`:not(.is-leaving)`), or focus and clicks land on a thing about to vanish.
- Tests that load the scripts themselves pass when a page forgets to. Check that each page that needs a script names it, with a version, so nobody keeps an old copy.
- A kit may ignore presses on buttons drawn a moment ago. Test at a person's pace.
- Headless pictures may use software rendering; they show layout and color, not speed.

## 10. Learning from someone else's

Study how a piece feels, name the technique in your own words, and write it yourself. Do not copy its code, art, or copy without a license that allows it, and keep the license beside anything you do take.

## Done when

- [ ] The sentence in section 1 is written down where the decision lives.
- [ ] The person in charge chooses it, and its content comes from the people using it.
- [ ] The task can be finished with the canvas deleted.
- [ ] It rests, and at rest nothing runs.
- [ ] The heavy one feels heavy with the sound off and the colors gone.
- [ ] Tests assert the meaning in Node, and each has been seen to fail.
- [ ] Someone who has not seen it used it without instructions, on the slowest computer you support.
