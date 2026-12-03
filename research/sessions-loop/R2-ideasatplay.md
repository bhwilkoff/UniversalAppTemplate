# R2. Ideas at Play, in full

Research for Track 1, item R2 (and the design for B2). Public pages and
public files only, read December 3, 2026: the site's pages, every model's
page (all 91 in the sitemap), the model files our catalog keeps
(`assets/ideas-at-play/`), the sandbox's served variants, and the site's
own JavaScript bundles where they speak to a model. Nothing was signed
into, submitted, or sent to anyone. A headless Chrome harness ran our
copies to measure what each model exposes and to test the message
protocol (section 7).

## 1. The short version

- **What it is.** A free library of single-page interactive teaching
  models, built mostly by Alexis Diamond (Minerva). The sitemap lists 91
  published models; the home page lists 80 (the 80 our catalog has; the
  other 11 are remixes and earlier drafts that are published but not
  listed). Every one of the 91 says CC BY 4.0 on its page. 68 of our 80
  are by Alexis Diamond; the others are by Alex Korablev (7), Cheryl
  Moy (2), Jon Wilkins, Torsten Doering, and Margaret Jenkins (1 each).
  Formats: 57 Interactive, 16 Hybrid (controls plus R or Python code
  cells), 7 Coding.
- **Every model has the same programmable interface.** All 79 model files
  we keep expose `window.artifact` with `getState()`, `setState(partial)`,
  `assertions` (self-tests), and, on 77, `onChange(fn)`; 74 also declare
  their `controls` (key, label, kind, range or options) and 37 their
  written `responses`. A model's whole state is small JSON (median 212
  bytes, largest about 4 KB), and randomness is seeded from a `seed` in
  that state, so setting the state reproduces the same draws. This is
  the interface Ideas at Play itself uses to run breakout rooms, and the
  one our "One model everyone shares" bridge already uses.
- **A platform layer is added to each file when it is served** (the
  "kc" runtime): prediction widgets (predict and lock in, how sure,
  reveal, explain in your own words, group answer, agree, checked
  questions, sort, rank, allocate, calibration, come back later), R,
  Python, and SQL code cells that run in the browser, a usage counter,
  and a rating prompt. It runs in one of six modes: `standalone`,
  `self` (learn on your own), `homework`, `breakout`, `plenary`, and
  `presenter`, set by a message from the page that holds the model.
- **Ideas at Play already has both of the modes Ben asked for, on its own
  site.** A *presenter link* gives one shared room where "students watch
  while you drive" and "their pages scroll with yours", with a teacher
  code to lock and unlock it. *Learn on your own* gives each person their
  own copy with "Save my progress" behind a personal link. Its Zoom app
  (being tested) has "Lock for students" and "Continue from a room", and
  the site's bundle already carries the words of an **Ideas at Play
  Google Meet add-on** ("This page runs inside Google Meet, as the Ideas
  at Play add-on. Open it from Activities in a Meet call."). We could not
  tell from public pages whether that add-on is published.
- **There is no documented embed API.** There is an internal
  `postMessage` protocol. The prediction widgets talk to their parent
  page with target `"*"`, so our stage can use them today. The state
  sync, lock, scroll-follow, code-cell saving, and download messages
  talk only to `https://ideasatplay.org`, so they do not reach our stage
  unless we change that one address in our copy (allowed by CC BY 4.0
  with a note of the change) or Alexis gives us a supported way.
- **Measured here:** in our sandboxed copy, a late `kc:p-hello` message
  moves a model from `standalone` into `self` or `presenter` mode; the
  model then posts each prediction to the stage with its question and
  answer text (`kc:p-commit` with `prompt` and `label`) and its
  confidence; a reveal shows only when the stage answers with
  `kc:p-revealed`; and a fresh copy given the saved answers comes back
  locked in and revealed. `setState` moves steps and controls. Locking,
  scroll-follow, and code cells in a real call are untested.
- **Recommendation.** Build both modes on the copy-plus-bridge we already
  run, borrowing Ideas at Play's own lock technique, and save a learner's
  work as `{ state, predictions, writing, code }` in one new table. At
  the same time, Ben (or Ben with Alexis) should decide how this sits
  next to Ideas at Play's own Meet add-on, and ask Alexis for a small
  supported interface (section 11), because everything below the
  `window.artifact` level is his private protocol and can change.

## 2. Pages and what each holds

| Address | What it is |
|---|---|
| `https://ideasatplay.org/` | Catalog (80 listed), with filters: subject, level, use (Whole class, Breakouts, Homework, Self-learning), activity (Predict, observe, explain; Contrasting cases; Decision; Sort and classify; Recall with feedback; Demonstration), format (Interactive, Coding, Hybrid), code (Python, R, SQL), kind, language, trust (Adopted, Expert-reviewed, Reviewed), license, "Built-in checks pass". |
| `/artifacts/<slug>` | A model's page: badges, author, subject, level, version, topics, license line, assumption ledger, checks (Breakout check, Code checks, Built-in checks, Accessibility), "Cite this" (APA and BibTeX), version history with a note per version, classroom uses, comments. Embeds the model from the sandbox (`?via=page`). |
| `/play/<slug>?v=N` | The student view: one version full screen with a credit line, the model in `<iframe sandbox="allow-scripts">` from the sandbox (`?via=play`). No framing headers, so it can sit in our stage. This is what our "A copy for each person" shows today. |
| `https://ideasatplay-sandbox.vercel.app/a/<versionId>?r=46&via=…` | The model file itself, one id per version. Served with a strict CSP (scripts only inline and from cdnjs, jsdelivr, and the sandbox's own webR and Pyodide), `cache-control: max-age=300`, no `frame-ancestors`. |
| `/learn/start/<slug>` | "Learn on your own": the model with `?self=1&via=learn`, a bar saying "nobody else sees your answers", and "Save my progress", which makes a personal link. |
| `/concepts`, `/concepts/<concept>` | 82 concepts by subject; each lists the models that teach it, ranked by trust, with a one-paragraph description and related topics. |
| `/about`, `/science`, `/support`, `/terms`, `/privacy` | Who makes it; nine design principles with their research; how breakouts work; terms; privacy. |
| Signed-in only (not visited) | Making and editing models with AI, folders, presenter links, breakout sessions and the teacher view, homework with class lists, Forum workbook embedding, exporting answers to a Google Doc, an MCP connector ("Use Ideas at Play from Claude"), and settings. `robots.txt` disallows `/api/`, `/w/`, `/hw/`, `/new`, and editing pages. |

**Versions.** Each version has its own sandbox id, and every earlier
version stays reachable from the History list (`/play/<slug>?v=1` …).
The `?v=` we pin in a session therefore keeps the same model page. Two
cautions: the platform layer is injected when the file is served
(`r=46` looks like its revision), so a pinned version's runtime can still
change; and the file changes with its query. Measured sizes for one
model (Darfur, v15): plain 197 KB; `?hw=1` 214 KB; `?sync=1` 318 KB (it
adds Yjs and the sync layer, section 4.2); `?via=play` adds a usage
counter that posts to `https://ideasatplay.org/api/usage/artifact`. Our
catalog fetches the plain file, so our copies carry no usage counter.

## 3. The model interface: `window.artifact`

Ideas at Play's sync layer calls these "artifacts built to the
interactive-artifact skill" and uses the interface "when present so
every kind of state syncs, not just form fields." Measured on all 79 of
our copies (harness in section 7):

| Member | What it does | Found on |
|---|---|---|
| `getState()` | A JSON-safe copy of the model's state: its controls, its step, its seed, its choices, and often its written responses. Median 212 bytes, largest 3,973 bytes (Rich and Poor Farmers). | 79 of 79 |
| `setState(partial)` | Merges known keys, cleans each value (ranges are clamped, unknown keys dropped), redraws. Partial updates are fine. | 79 of 79 |
| `onChange(fn)` | Calls `fn(state)` after every change; returns an unsubscribe function. | 77 of 79 (SUTVA Violation and Selection Bias do not; our bridge already polls them every 800 ms) |
| `controls` | `[{ key, label, kind, min, max, step, options }]`. Kinds seen: `range` (203), `choice` (143), `toggle` (79), `text` (28). | 74 of 79 declare some |
| `responses` | `[{ key, prompt }]`, the written answers the page keeps in its state. | 37 |
| `assertions` | `[{ name, run() }]`, claims the model tests about itself ("Built-in checks" on its page). | 79 |
| `referenceCases` | Known inputs and outputs for checking. | some |

Patterns worth knowing:

- **`step`** (51 models): the page moves through numbered parts (Part 1
  of 7). Setting `step` from outside moves the page. Ideas at Play's
  usage counter reads `controls` to find the last step.
- **`scale`** (49 models): `'laptop'` or `'projector'`, a text size for a
  shared screen. Ideas at Play's main display sends `kc:lock`, which also
  switches the page to projector size. Our stage should set
  `projector` on the main stage and never mirror a viewer's `scale`.
- **Seeds.** Draws come from a seeded generator (mulberry32) whose seed
  lives in the state ("the seed is shared so a group sees the same run",
  Build a Binomial's assumption ledger); `Math.random` only picks a new
  seed ("Reseed", "Another class") or a seat id. Five models expose the
  seed as a control (Do Random Events Cluster?, How Tight Is the Bunch?,
  Praise or Yell?, Racquetball, What Settles and What Doesn't). So
  mirroring state mirrors the randomness too.
- **`typing_<id>` keys.** Group models record who is typing
  (`typing_ab12cd34: <time>`) so a group is not moved on while someone
  writes ("Someone in your group is writing… Move on anyway"). These are
  per-person and should not be mirrored from a leader or saved as work.
- **Presenter awareness.** 15 models check
  `kc.room.presenter || kc.patterns.mode() === "presenter"`: a presenter
  sees "Points to compare" (teacher notes) before the reveal and can move
  the group on without the "someone is writing" guard.
- **`data-kc-personal`** marks parts that are each person's own ("you are
  reader A"); Ideas at Play never syncs them.

## 4. The platform layer and its messages

### 4.1 Prediction widgets (`kc:p-*`, target `"*"`)

Written into the page as attributes (`data-kc-commit`, `data-kc-confidence`,
`data-kc-reveal`, `data-kc-after`, `data-kc-explain`, `data-kc-answer`,
`data-kc-agree`, `data-kc-question`, `data-kc-sort`, `data-kc-rank`,
`data-kc-allocate`, `data-kc-calibration`, `data-kc-return`,
`data-kc-contrast`, `data-kc-gate`, `data-kc-timer`), each with
`data-kc-v="1"`. Ids match `^[a-z][a-z0-9_]{0,31}$`; commits belong to a
group, and a reveal shows a group's answers. Options are shuffled by the
platform unless marked `data-kc-order="fixed"`.

| Direction | Message | Meaning |
|---|---|---|
| model to parent | `kc:p-ready { components }` | Only when the file's address has `?sync=1`, `?hw=1`, or `?self=1` and it is framed; lists every widget. Otherwise the page starts alone after no answer. |
| parent to model | `kc:p-hello { v:1, mode, seat:{letter}, own, levels, texts, gates, visit }` | Sets the mode and restores this person's earlier predictions (`own`), confidence (`levels`), writing (`texts`), and passed gates. Accepted even after the page started alone, as long as the person has not locked anything in yet (otherwise the page answers `kc:p-late`). |
| model to parent | `kc:p-commit { id, group, value, prompt, label }` | A prediction locked in, with the question's words and the chosen answer's words. `value: null` withdraws it. |
| model to parent | `kc:p-confidence { id, group, level }` | `sure`, `fairly`, or `guessing`. |
| model to parent | `kc:p-explain { id, group, scope, text, prompt }` | Writing, sent as typed (800 ms pause). |
| model to parent | `kc:p-attempt`, `kc:p-answer { id, value, label, prompt }` | A try at a checked question; a group answer. |
| model to parent | `kc:p-gate { id, scope }`, `kc:p-reveal`, `kc:p-agree` | A writing gate passed; a presenter asked to reveal; agreement in a group. |
| parent to model | `kc:p-status { group, present, committed, revealed }` | How many have answered (plenary and presenter views show "n of m answered"). |
| parent to model | `kc:p-revealed { group, values:[{ id, letter, value, level, text }] }` | Shows the group's answers and the "after" panels. |
| parent to model | `kc:p-presence`, `kc:p-feedback`, `kc:p-answer` | Who is in the room; feedback; a group answer's state. |

The page also exposes `kc.patterns.mode()`, `kc.patterns.get(id)`, and
`kc.patterns.on('commit'|'reveal'|'answer'|'question', fn)` to its own
script.

### 4.2 State sync, lock, and scroll (only in the `?sync=1` file, target `https://ideasatplay.org`)

| Direction | Message | Meaning |
|---|---|---|
| model to parent | `kc:ready { controls, values, text }` | Its controls (from `window.artifact.controls` and `responses`, else its form fields) and current values. |
| model to parent | `kc:state { values }`, `kc:text`, `kc:y { update }` | A change (every 333 ms at most); text boxes merge through Yjs. |
| model to parent | `kc:scroll { a, f, g, y }`, `kc:drag`, `kc:unshared { label }` | Where the presenter is reading (an element path plus a fraction, so it holds across screen widths); a drag; a click that changed the screen but could not be shared. |
| parent to model | `kc:apply { values }` | Sets values through `setState` (or the form fields). |
| parent to model | `kc:readonly { on }` | **The lock.** Disables every input (and any drawn later, by a MutationObserver), and a capture-phase listener on `pointerdown`, `mousedown`, `touchstart`, the move events, `wheel`, `click`, `dblclick`, `input`, `beforeinput`, `change`, `keydown`, `paste`, and `drop` stops them reaching the page, while keeping scrolling. Adds the class `kc-readonly`. |
| parent to model | `kc:scroll-lead { on }`, `kc:scroll-to { a, f, g }` | The presenter's page reports its scroll; watchers follow. |
| parent to model | `kc:lock` | Main display: read-only and projector size. |
| parent to model | `kc:seat { token }`, `kc:presenter`, `kc:presence { readers }` | Seat id, "you are the presenter", who is here (exposed to the page as `kc.seat` and `kc.room`). |

### 4.3 Code cells (target `https://ideasatplay.org`)

R runs in webR 0.6.0 and Python in Pyodide, both loaded from the
sandbox's `/rt/` path; SQL also exists. A cell's work is
`{ cells: { id: code }, done: { id: true }, panels }`, saved through the
parent (`kc:store-get` and `kc:store-set`) or `localStorage`, which a
sandboxed copy cannot use. "Download my work" sends `kc:download` to the
parent and falls back to a file download. `kc:verify` runs reference
solutions for the code check.

### 4.4 Modes

| Mode | Where Ideas at Play uses it | What changes |
|---|---|---|
| `standalone` | A page with no parent that answers | Everything local; a reveal follows your own commit. |
| `self` | Learn on your own | Your answers go to the parent, which saves them and answers each commit with `kc:p-revealed`. |
| `homework` | Assignments with class lists | Reveals wait for the release date ("afterRelease"). |
| `breakout` | Live rooms | Seat letters A to L; the group locks in together; written answers merge. |
| `plenary` | Whole class | Status shows "n of m answered"; reveal is "by the instructor". |
| `presenter` | The teacher's copy | Sees answered counts and a Reveal button; models show teacher notes. |

## 5. What locks a view, and what saves one person's work

**Locking.** Four ways, best first:

1. *Lock inside the copy* (Ideas at Play's own `kc:readonly`
   technique, reimplemented in our bridge): disable inputs, block input
   events in the capture phase, keep scrolling, watch for redraws. The
   learner can still scroll and read at their own pace. This needs our
   copy (the bridge must run in the page).
2. *Make our iframe inert* (`iframe.inert = true`, or a transparent
   overlay with `pointer-events: auto`): needs nothing from the model and
   works for any page, but also stops scrolling, so the stage must follow
   the leader's scroll or show the page at full height.
3. `pointer-events: none` on the iframe: stops the mouse, not the
   keyboard; not enough alone.
4. *Mirror state only* (no lock): learners can touch, and their change is
   overwritten by the leader's next state. Confusing; use only with 1 or 2.

Mirroring itself is `setState(leaderState)` minus per-person keys
(`scale`, `typing_*`), which we already do for shared models.

**Saving one person's work.** Three parts, all reachable:

1. The model's state, from `getState()` (controls, step, seed, and, on 37
   models, the written responses).
2. Predictions, confidence, writing, and tries, from the `kc:p-*`
   messages once the copy is in `self` mode. Each arrives with its
   question and answer in words, which is what makes a readable record
   ("His cadets really do land worse after praise … What explains it?" /
   "Fear makes cadets concentrate", measured). This is exactly what
   Ideas at Play's Learn on your own saves:
   `{ commits: { id: { value, label, prompt, level } }, texts: { id: { text, prompt } }, attempts, answers, gates }`.
3. Code in cells, which goes only to `https://ideasatplay.org`. Either
   our bridge reads the cell textareas from the page (as Ideas at Play's
   sync layer does for pages without the interface), or our copy's
   `appOrigin` is changed to our own address so `kc:store-*` reaches us.

Restoring is `setState(saved.state)` plus a `kc:p-hello` carrying
`own`, `levels`, and `texts`, and a `kc:p-revealed` for each group already
locked in (measured, section 7), plus setting the code cells back.

## 6. License and attribution

- **Every model is CC BY 4.0**, stated on its own page (all 91 checked,
  December 3, 2026). The terms (section 4, updated November 30, 2026)
  say that when an author publishes, "others may use it under the
  license you choose for it (for example CC BY 4.0), and may remix it if
  you allow remixing." The site's remix switch ("download its HTML")
  governs remixing inside Ideas at Play; CC BY 4.0 itself already allows
  copying, changing, and sharing for any purpose, with attribution.
- **What CC BY 4.0 asks of us:** name the creator (the page's author, not
  always Alexis Diamond), keep a license notice and a link to the license
  (`https://creativecommons.org/licenses/by/4.0/`), link to the material
  where practical, and say if we changed it. No endorsement may be
  implied.
- **The site's own citation** is "Alexis Diamond (2026). *Title*
  [Interactive model], version 15. Ideas at Play. https://ideasatplay.org/play/<slug>?v=15
  (CC BY 4.0)". Using this form, version included, is the most
  respectful credit.
- **Our credit today** (`addon-stage.js`, `credit()`): title linked to the
  model's page, "by <author>, Ideas at Play, CC BY 4.0", and ", shared
  through Human Shaped" for the bridged copy; the picker says "From Ideas
  at Play, each CC BY 4.0". Two gaps: "CC BY 4.0" should link to the
  license, and every copy that carries our bridge (in the design below,
  individual copies too) should say it was changed, for example "adapted:
  connected to Human Shaped". Adding the version fits the site's own
  citation. Authors in our catalog match the pages (checked all 80).
- **Permission and courtesy.** Alexis Diamond approved this use under the
  site's terms (Ben, November 28, 2026). Two courtesies remain open:
  our copies drop the site's usage counter, so Alexis sees no use from
  Human Shaped; and the site's privacy policy tells students in a session
  what Ideas at Play keeps, which does not cover what we would keep
  (section 9).

## 7. What was measured (headless Chrome, December 3, 2026)

Harness: a page that loads one of our copies into
`<iframe sandbox="allow-scripts allow-same-origin" srcdoc>` (same-origin
only so the harness could look inside; production runs `allow-scripts`
alone, and the messages do not depend on it). Files in the scratchpad,
not committed.

1. **Every copy's interface** (79 files, 2.5 s each): all expose
   `getState`, `setState`, and `assertions`; 77 `onChange`; 74
   `controls`; 51 a `step`; 49 a `scale`; 45 carry the prediction
   widgets; 37 list `responses`. State sizes as in section 3. The table
   in section 12 comes from this run.
2. **Mode change after load** (Praise or Yell? v4): `kc.patterns.mode()`
   was `standalone`; after the parent posted
   `{ type:'kc:p-hello', v:1, mode:'self', own:{}, levels:{}, texts:{} }`
   it was `self` and `<html data-kc-mode="self">`. The same with
   `mode:'presenter'`.
3. **Predictions reach the parent with their words.** Choosing an option
   and pressing "Lock in" posted `kc:p-confidence { id:'pred_why',
   group:'g1', level:'sure' }` and `kc:p-commit { id:'pred_why',
   group:'g1', value:'fear', prompt:'His cadets really do land worse
   after praise and better after yelling. What explains it?',
   label:'Fear makes cadets concentrate' }`, target `"*"`.
4. **Reveal waits for the parent in `self` mode.** After locking in, the
   "after" panels stayed hidden until the parent posted `kc:p-revealed`;
   then both showed `data-kc-state="revealed"`.
5. **Restore works.** A fresh copy given `own:{ pred_why:'regress' }`,
   `levels:{ pred_why:'sure' }` and then `kc:p-revealed` came back with
   that option checked, locked, and revealed (option order was shuffled;
   values, not positions, are restored).
6. **`setState({ step: 2 })`** moved the page to step 2.

Not measured: the lock and scroll-follow inside Meet, R and Python cells
in our copy, presenter-only notes appearing, and anything with two
people (section 10).

## 8. Other teaching material on the site

- **Assumption ledgers** on each model's page (data, simplifications,
  parameters, interpretation), written for an expert to check. Worth a
  link from the Plan page so a leader can read what a model leaves out.
- **Prompts built into the models**: prediction questions, "how sure",
  explain-in-your-own-words boxes, checked questions with feedback that
  explains the tempting wrong answer, writing gates, closing group
  reflections. They come with each model and need nothing from us.
- **Teacher notes**: "Points to compare", shown to a presenter before the
  reveal (15 models).
- **Badges a leader can choose by**: use (Whole class 30, Breakouts 34,
  Homework 19, Self-learning 9), activity (Predict, observe, explain 47;
  Recall with feedback 41; Contrasting cases 17; Sort and classify 12;
  Decision 6; Demonstration 5), and timing (Before teaching 16, After
  teaching 3). "Whole class" maps to our leader-driven mode,
  "Breakouts" to the shared mode, "Self-learning" and "Homework" to
  individual copies, so the picker could suggest a mode and filter by
  these. Our catalog does not read them yet (`catalog.py` and the
  Worker read title, author, version, and description).
- **Concept pages** (82) group models by idea and describe each in a
  paragraph; **the science page** gives nine principles with references
  (guess first, contrasting cases, self-explanation, argue in small
  groups, come back to it), close to our own why.
- **Version notes** say what changed in each version, useful when a
  session pins an older one ("In this part, version 3 (newest is 4)").
- **Classroom uses**: teachers' notes on how a class went.
- **Notebook code** and **Forum workbook embedding** (signed in): Ideas at
  Play already reaches Minerva's Forum, Jupyter, and Colab.

## 9. Integration design

Three ways to use a model in a part, chosen on the Plan page (names to be
settled in `PLAN-DESIGN.md` and `ADDON-DESIGN.md` before building, per
`binding-design-doc-discipline` and the precise-names rule):

| Choice | Who moves it | What is kept |
|---|---|---|
| **The leader shows it** (new) | Only the leader; everyone's stage follows, locked | Nothing per person; the leader's state lives in the room while the part is on |
| **One model everyone shares** (built) | Anyone; one state for the call | The room's last state |
| **A copy for each person** (rebuilt) | Each person their own | Each person's state, predictions, writing, and code, saved as their work |

Today a part stores `together: true|false` (`assets/plan.js`, the model
part; `tools/rooms/room-logic.js`, `room.page.together`). This becomes
`use: 'lead' | 'together' | 'own'`, reading an old `together: true` as
`'together'` and anything else as `'own'`.

### 9.1 One bridge for all three (`assets/model-picker.js`)

All three run this site's copy of the model (`copyHtml`, Worker or
fallback) with a larger bridge, instead of the plain `/play/` page for
individual copies, because only a copy lets us read and set state. A
model with no copy (The LaLonde Problem, 1.4 MB; Python together, no
`setState`) keeps the plain `/play/` page and can only be "a copy for
each person", unsaved, which the picker should say.

The bridge stays a single injected script. New messages, all with
`hsModel` and checked against `parent`:

| From stage | Bridge does |
|---|---|
| `{ hsModel:'set', state }` | As today, but drops `scale` and `typing_*` from a mirrored state and keeps this viewer's own. |
| `{ hsModel:'lock', on }` | Ideas at Play's `kc:readonly` technique: disable inputs (MutationObserver for redraws), block input events in the capture phase, keep scrolling, toggle a class for a quiet "Watching" style. |
| `{ hsModel:'lead', on }` | Report scroll position as `{ a, f, g }` (element path, fraction, page fraction), throttled to 150 ms. |
| `{ hsModel:'scrollTo', a, f, g }` | Follow the leader's reading line. |
| `{ hsModel:'snapshot' }` | Answer `{ hsModel:'snapshot', state, cells }`, cells read from the page's code textareas (`[data-kc-cell]`). |
| `{ hsModel:'restore', state, cells }` | `setState`, then write the cells back with `input` events. |

The mode is set by the stage itself, not the bridge: the runtime takes
`kc:p-hello` only from its parent window, so the stage
(`assets/addon-stage.js`, `drawPage`) posts `{ type:'kc:p-hello', v:1,
mode, seat:{ letter:null }, own, levels, texts, gates }` into the model
frame (measured, section 7), and its message listener takes the `kc:p-*`
messages the runtime posts back to `"*"`.

### 9.2 The leader shows it, everyone follows

- **Leader's stage**: copy in `presenter` mode (teacher notes show, no
  "someone is writing" guard), `lead` on, `scale: 'projector'` if the
  model has it. Each change goes to the room as `mstate` (already built)
  and each scroll as a new `mscroll`.
- **Learners' stages**: copy in `plenary` mode, `lock` on, state from the
  room (`shareState`, built), `scrollTo` from the room, a small
  "Watching" mark from a shared component (interface, not explanation).
- **Room** (`tools/rooms/room-logic.js`): when `page.use === 'lead'`, accept
  `mstate` and `mscroll` only from the host or a leader (the rule that
  already decides who may change the stage), and carry `mscroll` in
  `publicRoom`; cap its rate. `assets/addon-lib.js`
  (`readStageMessage`) passes `use` and `mscroll` through, as it passes
  `together` and `mstate` now.
- **Panel**: one leader control, "Let everyone try" / "Take it back",
  which unlocks (or switches the part to a copy each, starting from the
  leader's state: a learner continues where the demonstration stopped,
  like Ideas at Play's "Continue from a room").
- **Predictions, phase 2.** In `plenary` mode the prediction widgets ask
  each learner to lock in while the rest is locked. Exempt the widgets
  from the lock, send each `kc:p-commit` to the room as an `mcommit`
  (one per person per widget), send counts back as `kc:p-status`
  ("4 of 9 answered" on the leader's copy), and when the leader presses
  the model's own Reveal (`kc:p-reveal` from the presenter copy) send
  every stage `kc:p-revealed` with the class's answers. That is Peer
  Instruction inside the model, and it overlaps B3 (voting on the
  stage); build it after the lock works in a real call.

### 9.3 A copy for each person, saved as their work

- **Stage**: copy in `self` mode (hello on load, measured to work late).
  On each `kc:p-commit` the stage answers `kc:p-revealed` for that group
  with this person's values, as Ideas at Play's Learn on your own does.
  The stage keeps a record, the same shape Ideas at Play saves plus the
  model's state:

  ```json
  { "slug": "praise-or-yell-5ad08e", "v": 4,
    "state": { "step": 3, "luck": 50, "seed": 296 },
    "commits": { "pred_why": { "value": "regress", "label": "Great and awful landings are p…", "prompt": "…", "level": "sure" } },
    "texts": { "why_own": { "text": "…", "prompt": "…" } },
    "attempts": {}, "answers": {}, "gates": [], "cells": {},
    "updated": "2026-12-03T20:00:00Z" }
  ```

  It sends the record to its own panel (an `act`, as a shared model's
  change does in cohort calls), at most every 2 seconds and when the
  stage is hidden.
- **Saving**: a new table, modeled on `workbook_answers`
  (`supabase/migrations/20261111050000_workbooks.sql`): `model_work
  (cohort_id, session_id, part_id, user_id, slug, v, value jsonb ≤ 20,000
  bytes, updated_at)`, unique per person per part; the learner writes
  their own row; leaders of the cohort read all rows; the forget rules
  (`private.only_forgets`, account deletion guards) cover it.
- **Restoring**: when the part comes back (the same call, a later run of
  the session, or the learner's own page), the stage gets the saved
  record with its view and sends `restore` plus a hello with `own`,
  `levels`, and `texts`, then `kc:p-revealed` per locked-in group. The
  record names its version; restore into that version (the copy for
  `?v=N`), never the newest.
- **Where it shows**: in the learner's "Show your work" (ADDON-DESIGN,
  December 3, 2026) and their session page as the model's name with their
  predictions and writing in words; for the leader, a list per learner
  and "Show on the stage", which opens that learner's saved copy, locked,
  on everyone's stage (Ideas at Play's "put any room on the main
  display").
- **Open rooms** (no accounts): the record lives only in the call; offer
  "Download my work" as a plain file (the model's own `kc:download`
  output for code, and a short text record of predictions and writing).
- **Shared mode** keeps the room's last state and gains the lock (for a
  leader who wants to pause hands) and the version pin.

### 9.4 What a learner is told

Ideas at Play's Learn on your own promises "nobody else sees your
answers". Ours would keep them for the learner and the cohort's leaders
(the rule Ben set for session analytics: leaders see all, learners their
own). The stage must show that with the shared privacy component, not a
sentence, and the privacy page must name model work.

## 10. Uncertain, needs a real call

Each with the test profiles (meet@ as host, benhstest1 as a learner):

1. **The lock inside Meet's stage.** Capture-phase blocking and disabled
   inputs in a srcdoc frame inside Meet's main-stage iframe: does a
   learner's click, drag, key, or wheel ever reach the model, and does
   scrolling still work on a trackpad and a phone?
2. **Scroll-follow across sizes.** The leader on a wide stage, the
   learner on the in-panel stage (320 px) and Meet's phone room page:
   does the element-path position land on the same paragraph?
3. **Rate and order.** A leader dragging a slider sends a state every
   change; is 250 to 333 ms throttling enough for the room, and do
   learners ever see an older state after a newer one (`seq` should stop
   it)?
4. **R and Python cells in our copy.** webR and Pyodide load from
   `ideasatplay-sandbox.vercel.app/rt/` into an opaque-origin srcdoc
   frame (workers, WebAssembly, cross-origin fetches): do the 18 R and 2
   Python models' cells run on our stage at all? If not, Hybrid models
   need the plain `/play/` page or Alexis's help.
5. **The late hello.** If a learner locks in a prediction before our
   hello arrives, the runtime answers `kc:p-late` and stays alone; send
   the hello on the bridge's first message and measure how often it is
   late.
6. **Presenter notes stay on the leader's screen.** Each person's main
   stage is their own page, so a presenter copy on the leader's stage
   should not show teacher notes to learners; confirm, including when the
   leader also shares their screen.
7. **Projector size** fits Meet's stage, and a learner's own `scale` is
   not overwritten.
8. **Saving goes through the panel**, never browser storage: Meet's panel
   and stage share no storage (measured November 10, 2026), and the
   sandboxed copy has none.
9. **Restore at another version** is refused or warned, not silently
   wrong.

## 11. Questions

For Ben (each with a recommendation):

1. **Ideas at Play's own Meet add-on.** Alexis is building one ("Start
   for everyone", class codes for breakout rooms, a session page with
   every room's answers). Recommendation: talk with Alexis before B2, so
   Human Shaped runs his models as a part of a session (our plan, our
   panel, our saved work) and his add-on stays the way to run his
   breakout sessions; agree on what each does so learners never meet two
   tools that do the same thing in one call.
2. **Names** for the three choices. Recommendation: "The leader shows
   it", "One model everyone shares", "A copy for each person".
3. **Leaders read learners' model work.** Recommendation: yes, as for
   other session work, shown with the privacy component.

To ask Alexis (with Ben's agreement):

1. A small supported interface for partner pages: `window.artifact` and
   the `kc:p-*` messages as documented here, plus a way for a partner
   parent to use `kc:readonly`, `kc:scroll-*`, `kc:apply`, and
   `kc:store-*` (an allowed-origin list, or permission to change
   `appOrigin` in our copies).
2. A `via=humanshaped` value so his usage counts include our use.
3. Notice before runtime changes that alter these messages.
4. Whether the 11 published but unlisted models (remixes, drafts) may be
   offered, and whether his credit wants the version.

Small findings for our own code: `assets/ideas-at-play/catch-the-mean-confidence-intervals-for-a-mean-in-r-44afde.html`
is a stale copy of a model no longer on the home list; the credit line
should link the license; the picker could read the site's badges (use,
activity, timing) to suggest a mode.

## 12. Per-model notes

All 80 models in our catalog, December 3, 2026. Badges are the site's
own (format, then use, activity, and timing where the page lists them).
Controls are each copy's `window.artifact.controls` as run in the
harness (`range[min-max]`, `choice{number of options}`; `scale` is the
laptop or projector size). Page activities are the prediction widgets
and code cells written into the page. "Shared copy" says whether our
catalog keeps a copy the bridge can drive; "polled" means the model has
no `onChange` and the bridge asks every 800 ms.

| Model (version) | Author | Format, use, and activity (site badges) | Controls (key:kind[range]{options}) | Page activities | Shared copy |
|---|---|---|---|---|---|
| [A Line That Predicts Earnings](https://ideasatplay.org/artifacts/a-line-that-predicts-earnings-673b65) (v10) | Alexis Diamond | Hybrid · R | step:range[1-7], x:range[0-40000], scale; 5 written responses | predict, confidence, reveal, explain, checked question, code exercise, R cells | yes |
| [A treaty to stop superintelligence: MIRI’s draft agreement on one page](https://ideasatplay.org/artifacts/a-treaty-to-stop-superintelligence-miris-draft-agreement-on-ce6377) (v1) | Alexis Diamond | Interactive Whole class Self-learning Demonstration Recall with feedback | flop:range[18-27], kind:choice{2}, chips:range[0-5] | explain, checked question | yes |
| [Angry or weary? Sensitivity analysis in Darfur](https://ideasatplay.org/artifacts/angry-or-weary-sensitivity-analysis-in-darfur-9571b0) (v15) | Alexis Diamond | Hybrid · R Breakouts Predict, observe, explain Recall with feedback | step:range[1-7], dz:range[0-90], yz:range[0-90], lock:toggle, bench:toggle; 7 written responses | predict, confidence, reveal, explain, group answer, agree, checked question, code exercise, R cells | yes |
| [Area, Not Height: the normal curve in R](https://ideasatplay.org/artifacts/area-not-height-the-normal-curve-in-r-30ee31) (v3) | Alexis Diamond | Hybrid · R Self-learning Homework Predict, observe, explain Recall with feedback Before teaching | step:range[1-5], sigma:range[0.05-0.5], cut:range[4-10], share:range[1-99], scale; 7 written responses | predict, confidence, reveal, explain, checked question, calibration, return visit, code exercise, R cells | yes |
| [Average effect or quantile effect? ATT vs. QTET for the treated](https://ideasatplay.org/artifacts/average-effect-or-quantile-effect-att-vs-qtet-for-the-treate-866b37) (v2) | Alexis Diamond | Interactive Whole class Predict, observe, explain Recall with feedback | step:range[0-4], pred:choice{5}, shape:choice{2}, shift:range[-2-6], k:range[0.5-1.8], pct:range[5-95], found:toggle, revealed:toggle, exit:choice{4}, checked:toggle, q2:choice{4}, q2checked:toggle, q4:choice{4}, scale | controls only | yes |
| [Averages Pile Up: building a sampling distribution in R](https://ideasatplay.org/artifacts/averages-pile-up-building-a-sampling-distribution-in-r-cb0a41) (v1) | Alexis Diamond | Hybrid · R Self-learning Homework Predict, observe, explain Recall with feedback Before teaching | step:range[1-9], n:choice{6}, scale; 8 written responses | predict, confidence, reveal, explain, checked question, calibration, return visit, code exercise, R cells | yes |
| [Bootstrapping Breakfast: how a child builds a concept](https://ideasatplay.org/artifacts/bootstrapping-breakfast-how-a-child-builds-a-concept-b0f48f) (v4) | Alexis Diamond | Interactive Breakouts Predict, observe, explain Recall with feedback Sort and classify | guess:choice{5}, step:range[0-6], mc6:choice{5}, mc7:choice{5}, revealed:toggle, searched:toggle; 9 written responses | controls only | yes |
| [Brazil and Switzerland](https://ideasatplay.org/artifacts/rich-in-a-poor-country-or-poor-in-a-rich-country-remix-e0271f) (v2) | Alexis Diamond | Interactive Whole class Breakouts Predict, observe, explain Contrasting cases Recall with feedback | pct:choice{3}, measure:choice{2}, predict:choice{2}, expA:choice{195}, expB:choice{195}, scale | controls only | yes |
| [Build a Binomial](https://ideasatplay.org/artifacts/build-a-binomial-4ac1d0) (v8) | Alexis Diamond | Interactive Breakouts Predict, observe, explain Recall with feedback | step:range[1-4], n:range[1-60], p:range[0.05-0.95], k:range[0-60], run:range[0-9999], scale | predict, confidence, reveal, explain, group answer, agree, checked question | yes |
| [Catch the Mean (pre-class): confidence intervals for a mean in R](https://ideasatplay.org/artifacts/catch-the-mean-pre-class-confidence-intervals-for-a-mean-in-faf01c) (v3) | Alexis Diamond | Hybrid · R Self-learning Homework Predict, observe, explain Before teaching | step:range[1-3], scale; 7 written responses | predict, confidence, reveal, explain, code exercise, R cells | yes |
| [Checking balance, then searching for it: you are the genetic algorithm](https://ideasatplay.org/artifacts/checking-balance-then-searching-for-it-you-are-the-genetic-a-69216d) (v9) | Alexis Diamond | Interactive Breakouts Predict, observe, explain Recall with feedback Decision | step:range[0-9], g3:text, d3:text, preds:choice{4}, revealed:toggle, balQ:choice{4}, w:choice{5}, tries:text, ysConfirm:toggle, ysUsed:toggle, scale | controls only | yes |
| [Confounder, collider, or neutral? Choosing controls on the Titanic](https://ideasatplay.org/artifacts/confounder-collider-or-neutral-choosing-controls-on-the-tita-aae519) (v3) | Alex Korablev | Interactive | step:range[1-7], sub:range[1-2], ctlW:toggle, ctlC:toggle, ctlF:toggle, ctlS:toggle, seed:range[1-9999] | predict, confidence, reveal, checked question | yes |
| [Did the Queenpin Reduce Violence?](https://ideasatplay.org/artifacts/did-the-queenpin-reduce-violence-3fd643) (v7) | Alexis Diamond | Interactive Breakouts Predict, observe, explain Recall with feedback Sort and classify | step:range[1-6], drop:choice{8}, start:choice{4}, scale | predict, confidence, reveal, explain, group answer, agree, checked question, sort | yes |
| [Disjoint Is Not Independent](https://ideasatplay.org/artifacts/disjoint-is-not-independent-6e3f74) (v6) | Alexis Diamond | Interactive Breakouts Predict, observe, explain Decision | step:range[1-5], a:choice{11}, b:choice{11}, a3:choice{11}, b3:choice{11}, scale | predict, confidence, reveal, explain, group answer, agree | yes |
| [Do dogs make their owners happier? Four study designs, one town](https://ideasatplay.org/artifacts/do-dogs-make-their-owners-happier-four-study-designs-one-tow-eb965a) (v2) | Alexis Diamond | Interactive Whole class Predict, observe, explain Sort and classify Contrasting cases | step:range[0-6], town:range[1-1000000], trust:choice{4}, cls_park:choice{3}, cls_lab:choice{3}, cls_trained:choice{3}, cls_adoption:choice{3}, evenings:range[0-5], labRun:toggle, flips:range[0-120], adoptRun:toggle, excite:toggle, frustrate:toggle, revealed:toggle, batch:toggle, scale; 2 written responses | controls only | yes |
| [Do Random Events Cluster?](https://ideasatplay.org/artifacts/do-random-events-cluster-9f6544) (v4) | Alex Korablev | Interactive Whole class Breakouts Homework Predict, observe, explain Recall with feedback Before teaching | seed:range[1-999999], guess:range[1-100], flips:range[0-1000], n:range[5-500], draws:range[0-100000], ksPick:choice{3}, response_sky:text, response_proof:text, response_cluster:text, response_stones:text, response_reflect:text; 5 written responses | controls only | yes |
| [Do These Two Mutants Break the Same Gene?](https://ideasatplay.org/artifacts/do-these-two-mutants-break-the-same-gene-3e23ff) (v11) | Jon Wilkins | Interactive Whole class Breakouts Homework Predict, observe, explain Sort and classify Recall with feedback Before teaching | step:range[1-5], selH:choice{4}, selM:choice{4}, dominant:toggle, seed:range[1-1000000], sort_0:choice{5}, sort_1:choice{5}, sort_2:choice{5}, sort_3:choice{5}, scale | predict, confidence, reveal, explain, checked question | yes |
| [Does the Shape Matter?](https://ideasatplay.org/artifacts/does-the-shape-matter-dc8a2f) (v4) | Alexis Diamond | Interactive | shape:choice{5}, n3:choice{4}, seed3:range[1-9999], scale | predict, confidence, reveal, explain, checked question | yes |
| [Exclusive or in R](https://ideasatplay.org/artifacts/truth-in-r-remix-cab3ab) (v4) | Alexis Diamond | Coding · R Whole class Breakouts Homework Predict, observe, explain Recall with feedback Before teaching | none declared; 11 written responses | code exercise, R cells | yes |
| [Favorite learning techniques: three hearts each](https://ideasatplay.org/artifacts/favorite-learning-techniques-three-hearts-each-cfeb99) (v3) | Alexis Diamond | Interactive | step:range[1-3], revealed:toggle, pick:choice{7}, scale | controls only | yes |
| [Five Forces in Action](https://ideasatplay.org/artifacts/who-captures-the-profit-five-forces-in-action-ce9d73) (v9) | Torsten Doering | Interactive Breakouts Whole class Predict, observe, explain Sort and classify | step:range[1-3], growth:range[0-25], str_rivalry:range[0-2], str_buyers:range[0-2], str_suppliers:range[0-2], str_substitutes:range[0-2], str_entrants:range[0-2], scale | predict, confidence, reveal, explain, group answer, agree, checked question | yes |
| [Four Units, Three Worlds: when does a unit have exactly two potential outcomes?](https://ideasatplay.org/artifacts/sutva-violation-f378ca) (v1) | Alexis Diamond | Interactive Whole class Contrasting cases | none declared | controls only | yes (polled) |
| [How Large Is Large Enough?](https://ideasatplay.org/artifacts/how-large-is-large-enough-55e011) (v6) | Alexis Diamond | Interactive Breakouts Predict, observe, explain Recall with feedback | step:range[1-4], pop:choice{5}, n:choice{6}, scale | predict, confidence, reveal, explain, group answer, agree, checked question | yes |
| [How Surprising Is 496 Grams? (pre-class): what a p-value means](https://ideasatplay.org/artifacts/how-surprising-is-496-grams-pre-class-what-a-p-value-means-c0afe1) (v3) | Alexis Diamond | Hybrid · R Self-learning Homework Predict, observe, explain Before teaching | step:range[1-4], scale; 2 written responses | predict, confidence, reveal, explain, checked question, calibration, code exercise, R cells | yes |
| [How Surprising Is 496 Grams? Hypothesis tests and p-values in R](https://ideasatplay.org/artifacts/how-surprising-is-496-grams-hypothesis-tests-and-p-values-in-2e8c52) (v6) | Alexis Diamond | Hybrid · R Self-learning Homework Predict, observe, explain Recall with feedback Before teaching | step:range[1-7], xbar_try:choice{6}, scale; 7 written responses | predict, confidence, reveal, explain, checked question, calibration, return visit, code exercise, R cells | yes |
| [How Tight Is the Bunch?](https://ideasatplay.org/artifacts/how-tight-is-the-bunch-4aba5f) (v2) | Alexis Diamond | Interactive | n:choice{6}, seed:range[1-9999], scale | predict, confidence, reveal, explain, checked question | yes |
| [Kidney Stones and Simpson’s Paradox](https://ideasatplay.org/artifacts/kidney-stones-and-simpsons-paradox-08198e) (v2) | Alexis Diamond | Hybrid · R Whole class Predict, observe, explain Contrasting cases Recall with feedback | guess:choice{4}, revealed:toggle, mixA:range[0-100], mixB:range[0-100]; 17 written responses | code exercise, R cells | yes |
| [Lord's Paradox: Two Statisticians, One Dataset](https://ideasatplay.org/artifacts/lords-paradox-two-statisticians-one-dataset-05d1b2) (v21) | Alexis Diamond | Coding · R Breakouts Homework Predict, observe, explain Contrasting cases Recall with feedback Before teaching | reveal:toggle, response_predict:text, response_q3:text, response_q6:text, response_q7:text, response_q8:text, response_q9:text, response_q10:text, response_q11:text, response_q12:text, response_q13:text, response_q14:text, scale; 20 written responses | code exercise | yes |
| [Lucky, or Protected?](https://ideasatplay.org/artifacts/lucky-or-protected-c5a631) (v6) | Alexis Diamond | Hybrid · R Breakouts Whole class Predict, observe, explain Recall with feedback | step:range[1-8], toy:range[0-3], scale; 6 written responses | predict, confidence, reveal, explain, group answer, agree, checked question, code exercise, R cells | yes |
| [Matching and genetic matching: ten questions](https://ideasatplay.org/artifacts/matching-and-genetic-matching-five-questions-c68848) (v6) | Alexis Diamond | Interactive Breakouts Decision | step:range[1-10] | explain, group answer, agree | yes |
| [Measured in Standard Errors: z-scores and t-statistics](https://ideasatplay.org/artifacts/measured-in-standard-errors-z-scores-and-t-statistics-870ae5) (v5) | Alexis Diamond | Interactive | step:range[1-6], n:range[1-64], df:range[1-30], seen3:range[0-1], seen6:range[0-1], scale | predict, confidence, reveal, checked question, calibration | yes |
| [Movers and Fakers: what an alignment-faking test can and cannot tell you](https://ideasatplay.org/artifacts/movers-and-fakers-what-an-alignment-faking-test-can-and-cann-716e26) (v5) | Alexis Diamond | Interactive | step:range[1-8], k:range[10-30], nflags:range[0-93], sets:toggle, model:choice{3}, both:range[0-25], scale | predict, confidence, reveal, explain, checked question, calibration, return visit | yes |
| [One Trial, Many Trials (remix)](https://ideasatplay.org/artifacts/one-trial-many-trials-remix-97a3ff) (v8) | Alexis Diamond | Hybrid · R Whole class Breakouts Predict, observe, explain | n:range[2-400], reps:range[1-2000], seed:range[1-99], selection:range[0-3], pred_bias:choice{3}, pred_var:choice{3}, reveal:toggle, response_exit:text, exit_reveal:toggle, locked:toggle, scale; 5 written responses | code exercise | yes |
| [Pierre, the aspirin and the party: what is “the effect”?](https://ideasatplay.org/artifacts/pierre-the-aspirin-and-the-party-what-is-the-effect-235b91) (v3) | Alexis Diamond | Interactive Whole class Predict, observe, explain Contrasting cases | step:range[0-4], pred:choice{4}, aAsp:choice{2}, aNight:choice{2}, bAsp:choice{2}, bNight:choice{2}, scale; 5 written responses | controls only | yes |
| [Praise or Yell?](https://ideasatplay.org/artifacts/praise-or-yell-5ad08e) (v4) | Alexis Diamond | Interactive | step:range[1-4], luck:range[0-100], eff:range[-6-6], fair:toggle, seed:range[1-9999], seedc:range[1-9999], scale | predict, confidence, reveal, explain, checked question | yes |
| [Python together: simulating coin flips](https://ideasatplay.org/artifacts/python-together-simulating-coin-flips-2deacf) (v2) | Alexis Diamond | Coding · Python Breakouts Demonstration | (no copy kept) | controls only | no |
| [Quantity or Variety — the Suspect Eliminator](https://ideasatplay.org/artifacts/quantity-or-variety-the-suspect-eliminator-483fd8) (v6) | Alexis Diamond | Interactive Breakouts Decision Recall with feedback | gate:choice{4}, caseNumber:range[1-24], budget:range[1-8], reliability:choice{4}, purchases.blood:range[0-8], purchases.height:range[0-8], purchases.hand:range[0-8], purchases.alibi:range[0-8], openEnum:toggle, openElim:toggle, accused:choice{1}, charged:choice{1}, filterExpr:text; 3 written responses | controls only | yes |
| [R together: is this coin fair?](https://ideasatplay.org/artifacts/r-together-is-this-coin-fair-d47121) (v3) | Alexis Diamond | Coding · R Breakouts Demonstration | response_reflection:text; 3 written responses | code exercise, R cells | yes |
| [Racquetball, One Rally at a Time](https://ideasatplay.org/artifacts/racquetball-one-rally-at-a-time-8fa617) (v9) | Alexis Diamond | Hybrid · R Breakouts Predict, observe, explain Recall with feedback | step:range[1-5], g:range[1-9999], r:range[0-2000], ps:range[0.3-0.8], pr:range[0.3-0.7], seed:range[1-999], scale; 3 written responses | predict, confidence, reveal, explain, group answer, agree, checked question, code exercise, R cells | yes |
| [Rawls and AI: what political liberalism asks of AI governance](https://ideasatplay.org/artifacts/rawls-and-ai-what-political-liberalism-asks-of-ai-governance-19b7d9) (v1) | Margaret Jenkins | Interactive | step:range[1-10], scale | predict, confidence, reveal, explain, checked question, sort, calibration, return visit | yes |
| [Read “Utopia” twice: connotation in Szymborska's poem](https://ideasatplay.org/artifacts/read-utopia-twice-connotation-in-szymborskas-poem-019056) (v7) | Alexis Diamond | Interactive Breakouts Sort and classify Contrasting cases | step:range[0-8], whole:toggle, showFirst:toggle, scale; 6 written responses | controls only | yes |
| [Reading the jump (pre-class): regression discontinuity at age 21](https://ideasatplay.org/artifacts/61-birds-eye-view-of-rdd-remix-f728d2) (v5) | Alexis Diamond | Interactive | step:range[1-3], win:range[4-24], order:choice{2}, naive:toggle, scale | predict, reveal, explain, checked question | yes |
| [Real, or Big? (pre-class): testing a difference of means](https://ideasatplay.org/artifacts/real-or-big-pre-class-testing-a-difference-of-means-98fd9f) (v2) | Alexis Diamond | Hybrid · R Homework Self-learning Recall with feedback Before teaching | step:range[1-2], scale; 4 written responses | checked question, code exercise, R cells | yes |
| [Real, or Big? A difference of means and its effect size in R](https://ideasatplay.org/artifacts/real-or-big-a-difference-of-means-and-its-effect-size-in-r-e81853) (v4) | Alexis Diamond | Hybrid · R Self-learning Homework Predict, observe, explain Recall with feedback Before teaching | step:range[1-6], n:choice{5}, scale; 7 written responses | predict, confidence, reveal, explain, checked question, calibration, return visit, code exercise, R cells | yes |
| [Rent control, modelled with utility: who gains, who loses, and when](https://ideasatplay.org/artifacts/rent-control-modelled-with-utility-who-gains-who-loses-and-w-7827d7) (v2) | Alexis Diamond | Interactive Whole class Breakouts Predict, observe, explain Contrasting cases Decision | step:range[0-5], side:choice{3}, cap:range[0-5], year:range[0-15], predShort:choice{4}, predLong:choice{4}, predAct:choice{4}, predNew:choice{4}, reveal1:toggle, reveal2:toggle, noExit:toggle, scale; 2 written responses | controls only | yes |
| [Rich and Poor Farmers: What Does Regression Recover?](https://ideasatplay.org/artifacts/rich-and-poor-farmers-what-does-regression-recover-32963f) (v9) | Alexis Diamond | Coding · R Breakouts Homework Predict, observe, explain Contrasting cases Recall with feedback Before teaching | reveal:toggle, scale; 32 written responses | code exercise | yes |
| [Same average wait, same experience? Quantile treatment effects in Uber's ETA experiment](https://ideasatplay.org/artifacts/same-average-wait-same-experience-quantile-treatment-effects-a64656) (v2) | Alexis Diamond | Interactive Whole class Predict, observe, explain Recall with feedback | step:range[0-4], pred:choice{4}, pct:range[1-99], mark:range[0-99], q3:choice{5}, q3checked:toggle, predChecked:toggle, ate:range[-1.5-1.5], spread:range[0.15-0.6], tuned:toggle, exit:choice{4}, checked:toggle, scale | controls only | yes |
| [Same estimator, four ways to assign treatment](https://ideasatplay.org/artifacts/same-estimator-four-ways-to-assign-treatment-1835bc) (v3) | Alex Korablev | Interactive | step:range[1-8], sub:range[1-2], mech:choice{4}, draw:range[0-9999], showPO:toggle | predict, confidence, reveal, checked question | yes |
| [Scavenger Hunt: King Tomz Wittenberg (2000)](https://ideasatplay.org/artifacts/scavenger-hunt-king-tomz-wittenberg-2000-12e26f) (v2) | Alexis Diamond | Interactive Whole class Contrasting cases | age:range[18-95], educ:range[0-20], white:choice{3}, income:range[0-15], level:choice{3}, method:choice{2}, seed:range[1-1000000], broken:toggle | controls only | yes |
| [Selection Bias Lives in Y(0)](https://ideasatplay.org/artifacts/selection-bias-c17dff) (v1) | Alexis Diamond | Interactive Whole class Predict, observe, explain Accessibility issues | none declared | controls only | yes (polled) |
| [Seven Types of Induction — Skeleton Forms](https://ideasatplay.org/artifacts/seven-types-of-induction-skeleton-forms-28d4c3) (v10) | Alexis Diamond | Interactive Whole class Predict, observe, explain Sort and classify Recall with feedback | guess:choice{3}, place:choice{8}, checked:toggle, hint1:toggle, hint2:toggle | controls only | yes |
| [Sort the LaLonde Columns](https://ideasatplay.org/artifacts/sort-the-lalonde-columns-11be66) (v5) | Alexis Diamond | Interactive Breakouts Sort and classify Recall with feedback | step:range[1-6], col:choice{12}, scale; 3 written responses | explain, group answer, agree, checked question, sort, code exercise, R cells | yes |
| [Strength and Reliability — Arguments C, D, E](https://ideasatplay.org/artifacts/strength-and-reliability-arguments-c-d-e-1ccefb) (v7) | Alexis Diamond | Interactive Whole class Sort and classify | place:choice{6}, checked:toggle, n:range[2-5000], trust:toggle, bar:range[5-98], high:toggle | controls only | yes |
| [Subclassification on the Titanic](https://ideasatplay.org/artifacts/subclassification-on-the-titanic-20aef4) (v3) | Alex Korablev | Interactive | step:range[1-7], sub:range[1-2], target:choice{3}, dropGirl:toggle, nCov:range[1-12], nVal:range[2-5] | predict, confidence, reveal, checked question | yes |
| [Ten Fallacies to Avoid — Skeleton Forms](https://ideasatplay.org/artifacts/ten-fallacies-to-avoid-skeleton-forms-29d5e1) (v2) | Alexis Diamond | Interactive Breakouts Sort and classify Predict, observe, explain Recall with feedback | guess:choice{3}, place:choice{11}, checked:toggle | controls only | yes |
| [The Balance Point](https://ideasatplay.org/artifacts/the-balance-point-08ff61) (v8) | Alexis Diamond | Interactive Breakouts Predict, observe, explain Recall with feedback | step:range[1-4], pen:range[0-20], spun:choice{2}, seed:range[1-9999], scale | predict, confidence, reveal, explain, group answer, agree, checked question | yes |
| [The Beach on the Hill: isostasy and the rising land](https://ideasatplay.org/artifacts/the-beach-on-the-hill-isostasy-and-the-rising-land-4bd078) (v5) | Alexis Diamond | Hybrid · Python | step:range[1-5], thick:range[35-75], years:range[0-15000], ice:range[0-3], melt:range[0-10000], mantle:choice{3}, eroded:range[0-20], scale; 3 written responses | predict, confidence, reveal, group answer, agree, checked question, code exercise, PYTHON cells | yes |
| [The Complexity of Negation](https://ideasatplay.org/artifacts/the-complexity-of-negation-68e250) (v3) | Alex Korablev | Interactive Whole class Recall with feedback Contrasting cases | pgP:toggle, pgQ:toggle, conChoice:choice{2}, dmA:toggle, dmB:toggle, unlessRows:range[0-4]; 3 written responses | controls only | yes |
| [The draft lottery as an encouragement](https://ideasatplay.org/artifacts/the-draft-lottery-as-an-encouragement-3db068) (v16) | Alexis Diamond | Interactive Whole class Breakouts Predict, observe, explain Sort and classify Recall with feedback | step:range[1-7], code:text, cs:range[0.02-0.4], ya:range[5-40], showTypes:toggle, scale | predict, confidence, reveal, explain, checked question, sort, calibration | yes |
| [The Internship Sprint: random assignment with unequal probabilities](https://ideasatplay.org/artifacts/the-internship-sprint-lotteries-with-unequal-odds-a2f90d) (v12) | Alexis Diamond | Interactive | step:range[1-6], rateH:range[0-100], rateS:range[0-100], offerH:range[0-100], offerS:range[0-100], sorted:toggle, scale | predict, confidence, reveal, explain, checked question, sort, calibration, return visit | yes |
| [The LaLonde Problem: regression with and without a randomized control group](https://ideasatplay.org/artifacts/lalonde-43379b) (v1) | Alexis Diamond | Interactive Whole class Predict, observe, explain Contrasting cases Accessibility issues | (no copy kept) | controls only | no |
| [The Logistic Squeeze (remix)](https://ideasatplay.org/artifacts/the-logistic-squeeze-remix-80843a) (v2) | Alexis Diamond | Interactive Whole class Demonstration | x:range[-5-5], b0:range[-4-4], b1:range[-3-3], thr:range[0.05-0.95], response_understanding:text, response_reflection:text; 2 written responses | controls only | yes |
| [The Midnight Fact-Check](https://ideasatplay.org/artifacts/the-midnight-fact-check-eb39ae) (v4) | Alexis Diamond | Interactive Breakouts Whole class Predict, observe, explain Recall with feedback | step:range[1-6], cW:range[1-4], rW:range[1-4], scale | predict, confidence, reveal, explain, group answer, agree, checked question | yes |
| [The Net and the Interval: hypothesis tests, confidence intervals and multiple comparisons in R](https://ideasatplay.org/artifacts/the-net-and-the-interval-hypothesis-tests-confidence-interva-ddab50) (v2) | Alexis Diamond | Hybrid · R Self-learning Homework Predict, observe, explain Recall with feedback Before teaching | step:range[1-8], mu0:range[8000-10200], k:choice{4}, scale; 9 written responses | predict, confidence, reveal, explain, checked question, calibration, return visit, code exercise, R cells | yes |
| [The Positive Test](https://ideasatplay.org/artifacts/the-positive-test-fa15c9) (v8) | Alexis Diamond | Interactive Breakouts Predict, observe, explain Recall with feedback | step:range[1-4], prev:range[2-50], scale | predict, confidence, reveal, explain, group answer, agree, checked question | yes |
| [The Two Lenses — Argument H](https://ideasatplay.org/artifacts/the-two-lenses-argument-h-43b3cd) (v5) | Alexis Diamond | Interactive Whole class Contrasting cases | lens:choice{2}, reading:choice{2}, obs:range[1-99], trust:toggle, ce:toggle; 2 written responses | controls only | yes |
| [Truth in Python](https://ideasatplay.org/artifacts/truth-in-python-47c62f) (v4) | Alexis Diamond | Coding · Python Homework Predict, observe, explain Recall with feedback Before teaching | none declared; 23 written responses | code exercise, PYTHON cells | yes |
| [Truth in R](https://ideasatplay.org/artifacts/truth-in-r-b317c2) (v8) | Alexis Diamond | Coding · R Homework Predict, observe, explain Recall with feedback Before teaching | none declared; 23 written responses | code exercise, R cells | yes |
| [Turn the V dial: District 13 (one page)](https://ideasatplay.org/artifacts/turn-the-v-dial-district-13-one-page-013a09) (v2) | Alexis Diamond | Interactive Whole class Homework Demonstration After teaching | v_gdp:range[0-100], v_educ:range[0-100], v_ind:range[0-100], v_unem:range[0-100], searched:toggle | controls only | yes |
| [Turn the V dial: predictor weights in synthetic control](https://ideasatplay.org/artifacts/turn-the-v-dial-predictor-weights-in-synthetic-control-a8b0c3) (v10) | Alexis Diamond | Interactive Whole class Homework Predict, observe, explain Recall with feedback After teaching | step:range[1-5], v_gdp:range[0-100], v_educ:range[0-100], v_ind:range[0-100], v_unem:range[0-100], searched:toggle | predict, confidence, reveal, checked question | yes |
| [Unconfoundedness, common support, and which effect you want](https://ideasatplay.org/artifacts/unconfoundedness-common-support-and-which-effect-you-want-1b87c6) (v3) | Alex Korablev | Interactive | step:range[1-8], sub:range[1-3], e_y:range[0-100], e_m:range[0-100], e_o:range[0-100], target:choice{3}, hidden:choice{3} | predict, confidence, reveal, checked question | yes |
| [What is Truth?](https://ideasatplay.org/artifacts/what-is-truth-da88c0) (v12) | Alex Korablev | Interactive Whole class Breakouts Homework Sort and classify Recall with feedback After teaching | p:toggle, q:toggle, expr:choice{3}, showTable:toggle, response_s2_backwards:text, response_s2_charity:text, response_s2_hurley:text; 3 written responses | controls only | yes |
| [What Settles and What Doesn't](https://ideasatplay.org/artifacts/what-settles-and-what-doesnt-a34813) (v7) | Alexis Diamond | Interactive Breakouts Predict, observe, explain Contrasting cases Recall with feedback | step:range[1-5], n:choice{4}, seed:range[1-999], seed3:range[1-999], scale | predict, confidence, reveal, explain, group answer, agree, checked question, contrast | yes |
| [Which Effect Does the Regression Estimate? Controlling for a confounder and the ATE, ATT and ATC](https://ideasatplay.org/artifacts/which-effect-does-the-regression-estimate-controlling-for-a-c8eb87) (v2) | Alexis Diamond | Interactive Whole class Predict, observe, explain | nRich:range[10-90], pRich:range[0-1], pPoor:range[0-1], tauRich:range[-2-10], tauPoor:range[-2-10], prediction:choice{4}, revealed:toggle; 5 written responses | controls only | yes |
| [Who Gets Cleaned Out?](https://ideasatplay.org/artifacts/who-gets-cleaned-out-bd6a2d) (v7) | Alexis Diamond | Interactive Homework Predict, observe, explain Recall with feedback Decision Contrasting cases Before teaching | stage:choice{8}, p:range[0.05-0.95], seed:range[1-1000000], design:choice{4}; 6 written responses | controls only | yes |
| [Who Stops the Spread? Herd Immunity in a Virus Model](https://ideasatplay.org/artifacts/who-stops-the-spread-herd-immunity-in-a-virus-model-0e1932) (v4) | Cheryl Moy | Interactive Breakouts Predict, observe, explain Contrasting cases Recall with feedback | breakout:range[1-2], step:range[1-5], step2:range[1-5], pred:range[0-100], inf:range[0-11], dur:range[0-8], rec:range[0-6], tr:range[0-6], net:toggle, p2:range[0-100], cov:range[0-100], scale | controls only | yes |
| [Who Took the Hint? What a monitorability score can and cannot see](https://ideasatplay.org/artifacts/who-took-the-hint-what-a-monitorability-score-can-and-cannot-16fe36) (v9) | Alexis Diamond | Interactive | step:range[1-15], used:range[60-85], flagged:range[0-80], p0:range[0-80], delta:range[0-100], env:choice{3}, delta2:range[0-100], written:range[0-100], spotted:range[0-100], monitor2:toggle, repCase:choice{3}, rep_base:toggle, rep_effect:toggle, rep_range:toggle, rep_second:toggle, rep_questions:toggle, iv_p0:range[0-80], iv_f:range[0-100], n_mts:toggle, n_phi:toggle, direct:range[20-50], af:choice{2}, scale | predict, confidence, reveal, explain, checked question, calibration, return visit | yes |
| [Who voted for peace? Sensitivity analysis in Colombia](https://ideasatplay.org/artifacts/who-voted-for-peace-sensitivity-analysis-in-colombia-0b0969) (v16) | Alexis Diamond | Hybrid · R Breakouts Predict, observe, explain Contrasting cases Recall with feedback | step:range[1-7], dz:range[0-90], yz:range[0-90], lock:toggle, bench:toggle, model:choice{2}; 11 written responses | predict, confidence, reveal, explain, group answer, agree, checked question, code exercise, R cells | yes |
| [Why 95%? Finding the Herd Immunity Threshold for Measles](https://ideasatplay.org/artifacts/why-95-finding-the-herd-immunity-threshold-for-measles-8744ce) (v12) | Cheryl Moy | Interactive Whole class Breakouts Predict, observe, explain | v:range[0-100], r0:range[1-20], eff:range[90-100], clus:range[0-100], scale | predict, confidence, reveal, explain | yes |
| [Why no defiers? The Wald ratio and the draft lottery](https://ideasatplay.org/artifacts/why-no-defiers-the-wald-ratio-and-the-draft-lottery-3251f5) (v7) | Alexis Diamond | Interactive | step:range[1-6], d:range[0-30], td:range[-4-4], walk:toggle, scale | predict, confidence, reveal, explain, checked question, calibration, return visit | yes |
