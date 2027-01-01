# Plan: the screenshot engine on the devices of this desk

January 1, 2027. Written by `fleet:designer` for a `fleet:builder`. Read against `main` at dc033616b (#196 and #199 are in it).
Skills used: `app-shipping:autonomous-fleet-testing` and `app-shipping:device-observation-harness`.

**Changed the same day, after the owner answered two questions.**

- "Feel free to blur out things you need to blur, but all of my devices serve dual purposes. They are both testing devices and
  devices I use on a daily basis." So no device holds nobody, and the field `holds` is gone. What is not surely the app's is covered
  before a picture is stored: **step 5A**, new. The catalog is now step 5B, and only decides what may stay readable.
- "You should have rules about always cleaning up after yourself, so you should always be able to do that." So every lane removes
  what it installed, on the Duo too: step 2.

**Step 1 is not the step that changed.** It is the gate that makes a never-touch mark count, it never used `holds`, and it still
comes first. With every device in daily use it matters more.

It answers three questions.

1. How can a device somebody uses every day give a picture that is safe to publish and still shows the app? Steps 4 to 6.
2. What is wrong with the local lanes that #196 added? The table below, and steps 1 to 3 and 7 to 8.
3. What must the bench say about a device's other jobs, so that no runner disturbs one again? Steps 1 and 9.

Nothing was run on a device to write this. What was measured says so. Everything else was read in the code.

## The rules it rests on

- "The owner's own information may show; other people's may not." (`verify.py`, and "What a real device may photograph")
- "Feel free to blur out things you need to blur." Every device is in daily use. (the owner, January 1, 2027)
- The Duo: "install, open the app, screenshot, stop. Touch no other apps, data, or settings." (the owner's rules) And since
  January 1, 2027: remove what we installed, always.
- "Never build a job that retries the same failures forever. Record each outcome, back off, and report." (the owner's rules)
- "Stop every test when you are done, and confirm on the device that it stopped." (the owner's rules)
- "Touch only windows you opened, and do not steal focus." (the owner's rules)
- `owner-watches`: "Refused unless the run says --owner-ok." `never`: refused "always, by every runner, with no override."
  (`tools/bench.py`)
- "PASS, FAIL, SKIP are three numbers", and a teardown is "a step with an assertion". (`autonomous-fleet-testing`)
- "A job's processes end with it." (Decision 080)
- "Warnings are defects", and "low context is never a reason to shrink a task": a builder does each step whole.

## What was found, by priority

P0 can harm a person's device or data. P1 loses work, repeats it, or hides a failure. P2 is speed and reach.

| | Where | Defect | Step |
| --- | --- | --- | --- |
| P0 | `lanes/android.py` `find`, `lanes/windows.py` `bench` | They never read `role`, `use`, or `never`. Marking the phone or the PC never-touch stops neither lane. | 1 |
| P0 | `lanes/apple.py` `duo_row` | It checks only `use: app-only`. A Duo row with `never: true` is still driven. Its role is `owner-watches`, which needs the owner's yes each time, and the lane never asks for one. | 1, 2 |
| P0 | `Native.__exit__` | It hides every error of `close()`. If the phone does not answer, our app stays open on the owner's phone and nothing says so. | 2 |
| P0 | `DuoLane.launch` | After a launch that times out, `self.pid` is still the last, dead one. `close()` then reports "not running" while the app may be open. | 2 |
| P0 | `MacLane.open` | The Mac capture build is signed with no entitlement, so it has no sandbox. It runs as the owner, and can read and write the owner's own files. This lane has not run yet. Fix it first. | 3 |
| P1 | `DeviceLane.close`, `DuoLane.close` | The capture build stays on the phone after a run. The iPhone and iPad remove it only after a dialog, the Duo never. | 2 |
| P1 | `shots.py` `run` | A failed build on `ios`, `ipad`, `duo`, or `tvos` is not counted. The half-hourly bench job would build a broken app for up to 45 minutes, again and again. | 3 |
| P1 | `shots.py` `run` | A failed build on this Mac is counted under the same name as GitHub's. Three here stop GitHub's Mac job for that commit. | 3 |
| P1 | `shots.py` `devices` | It always exits 0. "The phone was not put back as it was" is printed as `skipped`. | 3 |
| P1 | `shots.py` `devices` | When a lane ends with an error, the pictures it kept before that are not counted, so they may not be published. | 3 |
| P1 | `shots.py` `devices` | `devicectl list devices` is asked outside the `try`. When it hangs, the Android and Roku lanes do not run either. | 3 |
| P1 | `lanes/apple.py` `source_copy`, `store.Set` | Two runs for one app share the source folder and the manifest with no lock. One deletes the other's source while it builds, and the last to save wins. | 3 |
| P1 | `lanes/apple.py`, `android.py` `build` | The outer limit is 3600 s, and the slot may use 900 s of waiting plus 45 minutes, which is 3600. When the outer one wins, it kills only `devlease.py`, and `xcodebuild` runs on (Decision 080). | 7 |
| P1 | `Native.__enter__` | The app is built before the device is asked anything. A locked, leased, or unlisted phone costs a whole build. | 7 |
| P1 | `store.py` tries | Real-device refusals from before #196 sit in the simulators' count. **Measured: 37 screens (34 of Archive Watch, 3 of Tidbits Trivia) are given up by GitHub for a fault only a real device has.** | 4 |
| P1 | `lanes/apple.py` `TvLane.open` | It imports `bench` and `app_config` from the app. In one run over several apps, the second app gets the first one's copy. | 8 |
| P1 | `lanes/android.py` `proven` | An empty `never_built` is accepted; Apple and Windows refuse it. Archive Watch's Android row has none. | 4 |
| P2 | `source_copy`, `copy_of_head` | The source is deleted and unpacked again for every run, so nothing is ever built incrementally, even at the same commit. | 7 |
| P2 | `~/.humanshaped/shots/build` | It is never cleaned. Two apps hold 2.0 GB, and the disk has 38 GB free. Under 20 GB, `devlease.py` refuses every build. | 7 |
| P2 | `MacLane.open` | It opens no window unless the Mac is lent. The owner's rule ties only heavy builds to that switch. | 3 |
| P2 | `winid.swift` | `.optionOnScreenOnly` does not list a window on another Space, so the lane fails while the owner is in a full-screen app. | 3 |
| P2 | `HERE_LANES`, `ATTACHED` | Windows and the web are missing. `SHOTS_TV` changes the television but not the one asked about. | 8 |
| P2 | Apple TV lane | **Measured**, from saved times: 73 to 81 s a picture on two apps and 13 s on a third. The Duo takes 5 to 11 s, the iPhone 6 to 12 s. The cause is not known. | 8 |

**What is right and stays.** The Duo's list of six calls. Deleting a doubtful frame before anything else. Checking process and
display before and after each frame. The separate count of a real device's tries. One build slot. Never a simulator here.

**Does one command capture everything owed on every attached device? No.** It takes one app, for 20 minutes a lane, one device
after another. It leaves out Windows and the web, and says nothing of what needs a hand. Step 8 makes it so.

## Names: what was measured

The unmerged branch `shots/public-names` was read and tried. **Do not merge it as it is.** Keep its `never()` and its `check`.

3,600 made-up names (60 common first names by 60 common last names) were put to real public catalogs:

| Rule | Ear Drama's catalog | Archive Watch's seed |
| --- | --- | --- |
| The branch: anywhere in the catalog's text, or two whole entries side by side | 288 pass (8.0%) | 214 pass (5.9%) |
| Whole entries of the name and title columns only (step 5) | 166 pass (4.6%) | 114 pass (3.2%) |

- The branch passes "Rebecca Natarajan" when the catalog has a film named *Rebecca* and any entry named *Natarajan*.
- It passes "John Smith" when some synopsis says "John Smithson".
- It cuts a catalog off at 200 MB without saying so. Archive Watch's is 257 MB, so it would read a broken database.
- **No matching rule can be enough by itself.** Radio performers are named John Smith too. So where a word stands on the screen has
  to count as well, and what cannot be placed is covered.

**Joined labels.** Word boxes were read on 147 pictures already published (5,002 gaps between words, as a share of the line's
height). 95% are 0.13 or less. Few lie between 0.2 and 0.4, and labels that were joined ("Cast | Crew", "Home | Record") sit from
0.6 to 1.4. So a gap of 0.6 or more is two labels.

**What covering would hide.** The rules of step 5A were tried on 403 pictures already published, four apps, phones, iPads, the
open Duo, and Apple TVs:

- Lines with an unknown name: a median of 0% to 7% of a picture's lines for each app and device. Only 3 of the 403 pictures pass a
  quarter. So a limit of a quarter refuses almost nothing that is fine.
- Text in the place of a banner that the app's words do not hold: 117 of the 403 (29%), from 0 of 20 to 15 of 20. Most are numbers put
  into a sentence, and misreadings. Hiding the whole top of a screen for that would ruin a third of them, so step 5A looks twice.

## The design: cover what is not surely the app's

Three answers for everything on a real device's frame. The first that fits counts.

| Answer | For | What happens |
| --- | --- | --- |
| **Delete** | A system dialog, words only the system writes, our process gone, another app in front, the phone turned or folded, a private word, a screen that lacks its own words | The frame is deleted, as now. Covering is never used to save one of these: what was not read would stay. |
| **Cover** | The status strip, always. A name, address, number, or handle the app does not know. Text where a banner comes that is not the app's. Text that was seen and could not be read | Its pixels are replaced |
| **Keep** | Everything else | As taken |

A screen whose name says it can show other people, or that puts up a system sheet, is still left to simulators. Covering opens no
new screen.

**What stays readable among names.** A name the app's own code or invented data holds, as now. And a name from the public catalog
(5B), when it is outside the place a banner comes to, on a screen the app listed, and not on the Duo. Any other name is covered,
not refused. So the catalog is no longer what lets a picture through. It only makes one easier to judge, and a mistake in it
costs a covered word.

**The limits, said plainly.** It works on text. A single word outside the banner's place ("Mom"), or a face with no name by it, is
caught only because the screen must show its own words and nothing of the system's. iOS still cannot say which app is in front.

## Steps

Each step is one pull request. Steps 1, 2, and 3 come first and in order, because the lanes should not run before them. Steps 4
to 6 can go on beside them, in the order 4, 5A, 5B, 6; they touch `verify.py`, `ocr.swift`, `capture`, and the new `cover.py` and
`catalog.py`. No real-device picture is published between now and 5A, except one a person opened at full size. Every step: load
the skills named, write
each test in the form `docs/TESTING.md` asks for (MEASURES, IF RED, SEEN RED), see it red on this Mac, run
`python3 tools/preflight.py`, and push once. Update `docs/SCREEN-CAPTURE.md` in the same pull request.

### Step 1. One gate for every device (P0)

Skills: `app-shipping:autonomous-fleet-testing`, `app-shipping:concurrent-agent-device-leases`.

New file `fleet-plugin/scripts/shots/benchrow.py`. It is the only code of the engine that reads a bench file.

```python
def rows():                     # $DEVICE_BENCH, else ~/.device-bench.json; a file that cannot be read raises
def may(name, acts, lane):      # the row, or raises Refused (away = True) with the reason
```

`may` refuses, in this order:

- no such row; `never: true` or the role `owner-personal-never-touch`, in any file, whatever else the row says;
- `use: app-only`, except for the lane `duo`;
- the role `owner-watches`, unless the loan of step 2 is in force. The Mac's own row is the one exception: the owner's rules let
  a background window be opened without asking;
- a job of the device (step 9) that one of `acts` would disturb. The reason names the job.

Use it in `android.Lane.find`, `roku.Lane.find`, `windows.bench`, `apple.test_device`, `apple.duo_row`, and `TvLane.open`, in
place of what each reads now. `WIN_HOST` may still name a PC, but one with no row is refused. Each lane says what it does:

```python
ACTS = {"android": ("query", "tree", "front", "display", "settings", "sound", "install"), "duo": ("query", "front", "install"), ...}
```

**In use now.** Every device is somebody's. Before its first act an Android lane asks, with reads only, whether the screen is on with
an app in front that is not the launcher, or something is playing, and a television lane asks whether it is playing, as `tvos` does.
Either one is `away`: "somebody is using it". iOS cannot be asked; there the loan (Duo) and the rules of 5A are what protects.

Keep #199's live question about accessibility services. The row is what somebody wrote down; the question catches what nobody did.

**Checks that would fail** (`fleet-plugin/tests/test_shots_benchrow.py`, a fake `adb` and a recorded `run`, no device):

- A phone row, a PC row, and a Duo row with `never: true` each give `Refused`, and nothing was sent to the device. Today all three
  are driven.
- A test that reads the lanes' source and fails when one of them names `.device-bench.json` itself.

### Step 2. The owner's phone (P0)

Skills: `app-shipping:device-observation-harness`.

- **A loan that ends.** `shots.py lend duo --minutes 60` writes `{"duo": {"until": ...}}` to `~/.humanshaped/shots/lent.json`; 240
  minutes at most, and `shots.py lend duo --end` takes it back. The lane opens only inside it, and checks it before every screen.
  An agent runs it only after the owner said in that session that the phone is set down.
- **Always remove what we installed.** Add `("uninstall", "app")` to `DUO_VERBS`, and refuse it unless the id is this run's own
  `self.build` and ends in `.shots`. `DeviceLane.close` removes the copy every time, not only after a dialog. Then ask the
  device for that one id (`info apps --bundle-id <ours>`, never a list of all apps) and say that it is gone.
  - Make the same change to the other lists of what the phone may be asked: `APP_ONLY` in `device_guard.py` and `APP_ONLY_VERBS` in
    `tools/apple_device.py`, each for an id that ends in `.shots` only. The owner's own app can never be removed by it.
  - Write the device and the id to `~/.humanshaped/shots/installed.json` before installing, and take the line out after the removal is
    proven. A killed run leaves its line, and the next lane on that device removes it first. `shots.py tidy` does it on demand, and
    `leftovers.py` lists what is there. Put in the list now the copies already on the Duo, iPhone, and iPad.
  - On the Mac, remove the build's own container too. If macOS refuses, say so with its path.
- **Our copy is told from the owner's app.** In `DeviceLane.sign`, name the copy `<Name>-shots.app`. Process paths then end in
  `-shots.app/<Name>`, so the one to stop can be found without a number. Prove on the test iPhone first that the phone keeps the
  folder's name. If it does not, keep the number and say so here.
- **A stop that is proven.** `launch` clears `self.pid` before it asks. `close()` finds our processes by the path above, stops
  them, asks again, and tries twice. If one is left, or the phone does not answer, it raises `LeftRunning`.
- **Errors of `close()` are heard.** `Native.__exit__` still removes the temporary folder and frees the lease, then raises
  `LeftRunning` when there was no other error, and prints it in capitals when there was.
- **No frames left behind.** When a lane opens, it deletes `shots-*` temporary folders older than a day whose process is gone. A
  killed run leaves pictures of the phone in one.

**Checks:** a launch that times out while the process list shows our copy ends with a `terminate` of that number and
`LeftRunning` if it stays. The owner's own app with the same name, in the same list, is never stopped. With no loan, or one that
ended, no call is sent at all.

**Also:** an uninstall of `app.sing` or of another app's `.shots` is refused before any call. A run that is killed after
installing leaves its line, and the next one removes the copy before it does anything else.

### Step 3. Failures that are told once, and a safe Mac lane (P0, P1)

Skills: `app-shipping:device-observation-harness`, `app-platforms:macos-platform-patterns`.

`shots.py`:

- `devices` returns a result for each lane: `done`, `away` (no device, no room, not lent), `failed`, or `unsafe` (left running or
  not put back). The exit code is 0 when every lane is `done` or `away`, 1 for `failed`, and 3 for `unsafe`, which also prints
  first and last. Only an error with `away = True` is `away`.
- `run` raises with `err.kept` set, and `devices` counts it, so that what was kept is published.
- `apple_away` is asked inside a `try`. A hang makes only the Apple lanes `away`.
- A failed build is counted on every lane, for that commit, under `lane@here` or `lane@github`. After three it is not built again
  until the code changes. Only errors marked `err.build = True` count, so an absent device never does.
- One lock for each app, `flock` on `~/.humanshaped/shots/<app>.lock`, is held by `run`, `add`, `pull`, and `publish`. A second
  run is `away`: "another run is taking this app's pictures".

`MacLane`, before it ever opens a window here:

- Sign the copy with an entitlements file of two keys: `com.apple.security.app-sandbox` and
  `com.apple.security.network.client`. Its files then go to a container of its own id, `.shots`. `proven` refuses a Mac build for
  this lane that has no sandbox.
- Read the app in front before `open -g` and after the window is up. If ours came forward, stop, refuse the screen with "it came
  to the front", and take no more: that is a fault in the capture build.
- `winid.swift` lists all windows, not only those on screen. Check once that `screencapture -l` gives a picture of a window on
  another Space; if it is blank, the lane is `away` with that reason.
- Opening a window no longer needs the Mac to be lent. Building still does (Decision 070).
- On opening, stop any process whose path is inside our own build folder, from a run that was killed.

**Checks:** a fake lane that keeps two pictures and then fails gives exit 1 and publishes two. One whose teardown fails gives 3. A
build that fails three times is not started a fourth time at that commit, and GitHub's count is still 0. Two `run`s on one app:
the second is `away` and the source folder is whole. A Mac build with no sandbox is refused.

### Step 4. Free what is stuck, and read labels apart (P1)

Skills: `app-shipping:autonomous-fleet-testing`, `app-platforms:android-production-gotchas`.

- **The tries.** When `store.Set` loads and when it merges, a `try` whose reason is one only `verify.stranger` gives ("it shows a
  name that is not in the app's invented data", "it shows what the system draws") moves to `bench`. GitHub's machines, which have
  no such rule, then take those screens. The bench phone has a job and is left alone since #199, so **this is the only way the
  Android phone and tablet pictures come back, and it needs no catalog.**
- **Labels apart.** `ocr.swift` prints one line of JSON for each thing it read: its text, its box, and a box for each word
  (`boundingBox(for:)`). A new `shots/reading.py` turns that into the same plain text as now. `text(out)` is used by
  `apple.Reader`, `android.words`, and `roku`.
  - It cuts a line where the gap between two words is 0.6 of the line's height or more. A gap that is missing or negative never
    cuts: uncut text is refused, which is the safe side.
  - Lines of one block (left edges or centers within one line's height, the space between under 0.8 of it, heights within a
    quarter) follow each other, and an empty line ends a block. `verify.flat` removes both, so stored words and `expect` do not
    change.
- **Whole words.** `verify.stranger` looks for a name in the app's own words with `(?<!\w)` and `(?!\w)` around it. Today "Ann Lee" is
  found inside "Joann Leeds", and so passes.
- **What an Android build ships.** The documented rule counts "the data the capture build ships", and only Apple does it. Read the
  same kinds of files from the APK's `assets/` and `res/raw/` into `self.public`.
- **Android refuses an empty `never_built`,** as Apple does. Add Archive Watch's in the same change as its step 6.

**Checks:** with a made-up manifest of three real-device refusals under `try`, the emulator lane owes the screen. Two words 0.13
apart stay one line, 0.7 apart become two, and a negative gap stays one. "Ann Lee" is refused when the app says only "Joann Leeds".

### Step 5A. Cover before it is stored (P1)

Skills: `app-shipping:device-observation-harness`, `app-social:media-privacy-review`, `app-shipping:autonomous-fleet-testing`.

New file `fleet-plugin/scripts/shots/cover.py`. It runs for every lane whose pictures come from a real device (`real`), after
`verify.judge` passed and before anything is saved. `alone` lanes (Mac, Windows, Roku: one window or channel) skip the strip and the
banner's place, and do the rest.

```python
def find(reading, shape, public, names):   # -> [Box(x, y, w, h, why)]; why: strip | name | contact | banner | unread
def paint(picture, boxes):                  # -> a new picture
def seal(picture, boxes, reading_of_it):    # -> what the row records, or raises Unsafe
```

**What is found**

1. `strip`: the top of the screen, always: 7% of the height on an upright phone and the closed Duo, 3% on an iPad and the open Duo,
   nothing on a phone held sideways or a television. Check the three numbers on published pictures before using them.
2. `name`: each name `verify.stranger` does not know, in the blocks of step 4.
3. `contact`: an email address, a phone number, an @handle, or a street address the app's words do not hold.
4. `banner`: a line in the place a banner comes to, when neither the app's words nor any text of its catalog holds the whole line.
   The place is the top 170 points of a phone or iPad (20% of an upright iPhone, 44% of one sideways, 13% and 17% of an iPad,
   25% of an
   open Duo), and the top right of a television (the top 25%, the right 40%). Digits match digits, so "Question 3 of 10" is known from
   `Question \(n) of \(total)`; what else is put into a sentence is not. No catalog name is left readable here.
5. `unread`: a line read with a confidence under 0.5, and text that `VNDetectTextRectanglesRequest` finds where no line was read.

**Twice, for a banner.** When 4 finds something, the lane waits 8 seconds and photographs again, without opening the screen anew. A
banner has gone by then: the second frame is used, and is searched from the start. What is still there is covered the full width of
the screen, from a line above to a line below, so that an icon or a face beside it goes too.

**How it is painted.** Not a blur: a blurred or pixelated word can be worked out again. Each box grows by a quarter of its height, its
width is rounded up to a whole multiple of twice its height, and it is filled with the color at its edge. A bar in the middle
color of the old text is drawn in it, so the line still shows as a line. No pixel of the original is used but those two colors.

**It fails closed.** `seal` raises `Unsafe`, and the frame and its covered copy are both deleted, when:

- the reader gave no answer, or something found has no box;
- **the covered picture, read again from its file, still holds anything 2 to 5 would cover, or a private word;**
- more than a quarter of its lines or a tenth of its area is covered, without the strip;
- the screen's own words (`expect`) are no longer on it, or a cover lies on a box the layout reading calls a control.

`Unsafe` counts as a real device's refusal (`bench`), so a simulator still takes the screen. On the Duo it ends the run only when the
reason is one of the **Delete** rows.

**What is kept.** The words in the manifest come from the covered picture, never the first reading. The hash does too. Frames are in a
folder only this user can read, and each is deleted when its screen is done, not at the end of the run. The row gets
`"covered": {"boxes": [[x, y, w, h, "name"]], "lines": 0.04, "area": 0.02, "sha": "..."}`, and no word of what was covered.

**What is published.** `SCREENING` becomes 2, and only `seal` writes it. `store.publish` also checks that the file's digest is
the one in
`covered.sha`, so a file put there any other way does not leave this Mac. Pictures already published need no device: `shots.py
rescreen` runs `find`, `paint`, and `seal` on each stored one, and drops what fails, before the first publish with the new number. It
cannot look twice, so there a `banner` is covered at once.

**How a covered picture is still judged**

- `purpose.py read` is given the boxes and told: "The plain bars at these places are ours. They stand for a line of text of about that
  length. Do not judge them, and do not guess what they say." `layout.py` leaves out a fault that lies inside a box, and keeps one
  between a box and something else.
- Layout, control style, hierarchy, and spacing are judged on it as on any other. A bar has the size and place of the line.
- **Words are not.** The pair says `words not judged here: N lines`. It passes in full when another current picture of the same screen
  shows them: a simulator's, which covers nothing, or another device's. Otherwise `grid.py` lists it as open with that reason, and
  the simulator lane owes one shape of that screen.
- `compare.py` paints the same boxes onto the picture from before, and onto the one from after where only the old one has them. A
  cover is then never a change, and never hides one that reaches past it.
- The `screens` branch and `sheet` say "3 lines covered" under a picture.

**Checks** (`fleet-plugin/tests/test_shots_cover.py`, on pictures the test draws with invented names):

| Drawn on the frame | Must be |
| --- | --- |
| An unknown name in a list row | covered; the second reading does not hold it, and neither does the manifest |
| A banner, "Mom" and "are you coming tonight", gone in the second frame | the second frame, with nothing covered there |
| The same banner, still there, with a picture beside it | covered the full width, the picture too |
| **"Agnes Moorehead" in a banner, and in the catalog** | covered |
| "Agnes Moorehead" in a tile of a listed screen | readable; covered on the Duo and on a screen not listed |
| A name whose box is moved by 30 points, as a faulty reader would | `Unsafe`: the second reading finds it, and no file is left |
| A system dialog over the right words | deleted, never covered |
| A third of the lines are unknown names | `Unsafe` |
| A stored file changed after `seal` | not published |

Two more: the words of a covered picture are nowhere in the manifest, the log, or the reasons. And `layout.py` still reports a
button that overlaps a bar.

**Then measure.** Run it on the published sets, and write the share of pictures with a cover and the number refused in
`docs/SCREEN-CAPTURE.md`, beside the 29% and the 3 of 403 above.

### Step 5B. The catalog, so that names stay readable (P2)

Skills: `app-shipping:autonomous-fleet-testing`, `app-data:shared-data-plane-contract`.

Nothing waits for this step: without it, catalog names are covered. `fleet-plugin/scripts/shots/catalog.py`, written new. In
`tools/shots.json`:

```json
"public_names": {
  "sources": [{"from": "release:catalog-latest/ear-drama.sqlite.zz", "names": ["people.name", "series.name", "episodes.title"]}],
  "screens": ["ListenScreen_tvOS", "SeriesScreen_tvOS", "SurpriseScreen_tvOS"]
}
```

- `from` is `build:PATH` (inside the capture build, after it is proven), `head:PATH` (a file HEAD holds), or `release:TAG/FILE`.
  A release's address is made from `origin`, so no other host or repository can be written at all.
- `names` lists columns. `table.column:key,key` reads JSON held in a column, and only under those keys. For a `.json` file it is
  `key,key`.
- It is unpacked to disk a megabyte at a time, both kinds of deflate. Over 1 GB it raises; it never cuts. The list of names is kept
  under `~/.humanshaped/shots/catalog/<app>/`, by the file's digest, and asked for again after a day.
- Only entries of 2 to 12 words are kept. **A single word is never an entry,** which is what closes the *Rebecca* hole.
- A catalog that cannot be read is no catalog: its names are covered, and the reason is printed.

`verify.strangers(words, public, names=None)` gives every name it does not know, with its line, for `cover.find`. For each block:

1. Take each line, and each run of two to four whole lines of the block joined by a space (a title that wraps).
2. Find the longest runs of 2 to 12 words that are whole entries, without their outer punctuation. A run that ends in "…" may be the
   start of an entry, when it has two whole words and 12 letters.
3. Mark them as known, unless a capitalized word touches the run with only a space between. That word must be one of a fixed list
   in the engine (starring, with, by, directed, hosted, featuring, and, the, in, episode, season, part). Otherwise nothing in that
   line is marked: "Mary Ann Jones" is not the title *Mary Ann*.
4. Look for names in what is left, exactly as today.

`cover.find` gets `names` only when `allows(config, pair, files)` says yes (the app listed the screen, and `never()`, `verify.OTHERS`,
and `system_sheet` do not refuse it, whatever a route's `"real": true` says) and the lane is not the Duo's. In the place of a
banner they never count.

- The private words on this Mac are checked first and against the code alone, never against the catalog, as now. One deletes the
  frame.
- **Each run proves it can still cover.** Before the first screen, a picture with a made-up name that is not in the catalog goes
  through
  `find`, `paint`, and `seal`. If the name can be read at the end, the run stops. This runs for every real lane, catalog or not.
- A kept row records `catalog` (the digest, 12 letters) and `catalog_names` (how many passed), so a picture can be asked about later.
- `shots.py check` fails for a listed screen that `never()` refuses, for a source with no `names`, and for a column that looks like
  prose (`synopsis`, `overview`, `description`, `json`).

**Checks** (`fleet-plugin/tests/test_shots_names.py`). The catalog holds *Rebecca*, *Natarajan*, *Mary Ann*, *John Smithson*, and
*Agnes Moorehead*:

| On the screen | Must be |
| --- | --- |
| Agnes Moorehead; Starring Agnes Moorehead | known |
| *The Mysterious / Traveler*, wrapped; *The Mysterious Trav…* | known |
| Rebecca Natarajan | not known. The branch passes it |
| John Smith | not known. The branch passes it |
| Mary Ann Jones; Priya Natarajan | not known |
| Agnes Moorehead, on the Duo, `LibraryScreen`, or a screen not listed | not known |

The matching rule was tried in a small prototype on January 1, 2027, and gave these answers for every row above the last. Also check
that 1 GB and one byte raises.

### Step 6. The apps, and a first real run (P1)

Skills: `app-shipping:device-observation-harness`, `app-tv:tvos-platform-patterns`, `app-data:catalog-experience-design`.

- **Ear Drama, Apple TV.** As above, with the three screens. `SurpriseScreen_tvOS` must open on a fixed pick in the capture build:
  a picture that changes with each run can never be compared.
- **Archive Watch, Apple.** `build:seed.sqlite`, already in the capture build. `names`: `items.title`, `series.title`,
  `series.creator`, `episodes.title`, `item_json.json:director,writer,name,character,canonicalTitle`, `item_studios.studio`,
  `item_collections.collection`.
- **Archive Watch, Android TV.** `release:catalog-db/catalog.sqlite.zz`, with the same columns.
- List the home, browse, channels, collection, detail, and series screens. **Leave out** `FullTextReader` and any transcript: prose
  holds names no column lists. They stay with the simulators.
- **The Duo.** Ear Drama has 18 screens refused for a name there. With 5A they are kept with the names covered, and a
  simulator's picture
  of the open Duo is where those words are judged.
- Tidbits Trivia needs no catalog. Its question data is in the build, so step 4 covers it on Android.
**Check:** run each television lane once under its lease. Report three numbers for each lane, kept, refused, and still owed, before
and after. Open every kept picture that has a cover or `catalog_names` at full size, and run `shots.py looked` only after that.

### Step 7. Builds that cost less (P1, P2)

Skills: `app-shipping:device-observation-harness`, `app-method:native-platform-first`.

- **Ask the device first.** Split `open()` in two. `reach()` does the gate, the loan, the lease, whether the device answers, and
  how it lies or whether it is lit. It runs before `build()`. `put_on()` signs and installs after it. An unlisted or absent phone
  then costs seconds.
- **One build for a commit.** A proven product is kept at `build/<app>/<commit>/<kind>/`, with the engine's version and a digest
  of the settings. If it is there and `proven` still passes, nothing is built. The iPhone, the iPad, and the Duo share one.
- **Incremental.** In place of `source_copy` and `copy_of_head`, keep one plain clone for each app and check out HEAD's commit in it
  (`git fetch` from the checkout, `checkout --force`, `clean -fdq` without the build folder). Only changed files then have new
  times. Hold the lock of step 3.
- **Clean.** Keep the last two commits' products and one derived-data folder for each app and kind. Before a build, if the disk has
  under 30 GB free, remove the oldest first. Never touch anything outside `~/.humanshaped/shots/build`.
- **Limits that agree.** The outer limit is the slot's minutes, plus its wait, plus 5 minutes. Start the command in its own group
  and stop the whole group on a timeout, as `devlease.Family` does.
- Keep the compiled `ocr` and `winid` by the digest of their source.

**Checks:** a second run at one commit calls `xcodebuild` no times. An unlisted Duo is refused before the build function is called.
A build that outlives its limit leaves no child process.

### Step 8. One command for the whole desk (P2)

Skills: `app-shipping:autonomous-fleet-testing`, `app-shipping:concurrent-agent-device-leases`.

`shots.py desk [--minutes 120] [--devices ios,ipad,atv,...]` takes every app named in `~/.humanshaped/shots/bench.json`, each in the
engine's own clone at its default branch, so that what it takes may be published.

1. **Plan.** Pull each app's set. For every app and lane, list what is owed, ask `reach()` of each device once, and print the plan.
2. **Build** what is missing, one at a time through the slot, smallest lane first so that devices start early.
3. **Take.** One process for each device, which goes through its apps in turn. Two at once; three when `devlease.short_of` finds
   nothing. Each writes to a set of its own, and the parent joins them with `store.merge`, as `add` does, so no two write one
   manifest. No device waits for another.
4. **Fair.** Screens never tried come first, then the oldest. When the time is up, the next run goes on from there.
5. **Publish** each app once, and end with one table: device, kept, refused, still owed, and why. The last lines are what needs a
   hand: "Stand the iPad up: 41 pictures", "Open the Duo: 18".

Also:

- Add `windows` and `web` to the lanes, and every further television of the same platform that `may` allows, so two Apple TVs share
  one list, as GitHub's machines do with `share`.
- The Duo is taken only inside a loan. With one in force it joins; without one it is a line under "needs a hand".
- Move what the television lane needs from the app's `tools/` into the engine, as #196 did for the iPhone. This ends the mixed
  `app_config`.
- Find where a television's 73 to 81 s go before changing anything: time `power_state`, `launch`, the frames, and the reading apart
  with `timed`, over 10 screens, and write the numbers in `docs/SCREEN-CAPTURE.md`.
- `benchjob` calls `desk` with its own minutes. It does not stay a second path.

**Checks:** with three fake devices and two fake apps, one of which hangs, the other two finish and are published, and the table
names the one that hung. Nothing the desk started is running at the end.

### Step 9. What the bench says about a device's other jobs (P0 rule, P2 tools)

Skills: `app-shipping:concurrent-agent-device-leases`, `app-shipping:device-observation-harness`.

A role says whose a device is. Nothing said what else it does, and every one is also in daily use. Three fields are added to a
row, read by `tools/bench.py`, by the
engine's gate (step 1), and by `device_guard.py`:

```json
"phone": {
  "role": "test",
  "jobs": [{"what": "runs a home service for the household", "app": "org.example.agent", "hours": "always",
            "needs": ["tree", "front", "display", "settings", "network", "stop", "restart"],
            "check": {"accessibility": "org.example.agent/.TapService"},
            "if_disturbed": "Tell the owner. Its runbook is in that app's repository."}],
  "jobs_checked": "2027-01-01",
  "rest": {"power": "on", "front": "org.example.agent", "volume": null}
}
```

| Field | What it says | When it is missing |
| --- | --- | --- |
| `jobs` | each other thing it does, and in `needs` the acts that would disturb it | not known: no restart, no settings, no network change, and `bench.py check` lists the row |
| `jobs_checked` | the day somebody last looked | the row is listed as old after 90 days |
| `rest` | how it should be left, when that is not how it was found | left as it was found |

There is no field for "nobody's device": every row is taken to hold somebody's things. A job with no `needs` needs everything.
`hours` may be a span, "6 PM to 11 PM", for a television the household watches.

**The acts**, one list for every tool: `query` (reads only), `tree` (`uiautomator`, instrumented tests), `front` (opens an app,
sends a
key), `display` (size, rotation, brightness, sleep, wake), `settings`, `sound`, `install`, `stop` (any app but our own), `restart`,
`network` (Wi-Fi, a new adb port, `adb kill-server`), and `update` (the system).

- **`device_guard.py`** reads the act out of a typed command (`adb shell uiautomator`, `input`, `wm`, `settings put`, `reboot`,
  `kill-server`, `devicectl device reboot`) and refuses one that a job needs. Only the engine's lanes are safe today; a typed
  command is not. `adb kill-server` names no device, so it is refused while any Android row has a job.
- **`bench.may_reboot`** is false for a row with a job, or with no `jobs` field. `apple_device.py` restarts a device after a second
  crash, and a television may be running the home.
- **A job nobody wrote down.** Before its first act, a lane asks, with reads only: accessibility services (built, #199), a
  foreground service of an app that is not ours or the system's, something playing, a call, and the app in front. An answer
  that is no written job leaves the device alone and prints the row to add.
- **A look after.** On a device with jobs, the lane runs each `check` before and after, and a difference is `unsafe` (exit 3).
- **A record of touches.** Each run adds a line to `~/.device-lease/touched.jsonl`: when, the device, the repository, the session,
  the acts, and whether it was put back. The next "who changed it?" is then one search.

**Look at these first.** They are likely to have a job nobody wrote down. Ask the device or the owner; do not guess:

- Apple TVs: one can be the home hub that runs the household's automations. A restart stops them, and nothing asks it from here.
- The Google TV: some models are a smart-home hub and a Thread router. A restart drops what is joined to it.
- The Windows PC and the televisions in rooms: somebody uses them, at some hours more than others.
- This Mac: it serves `mac-runner`, other sessions' agents, and the one `adb` server every Android device talks to.
- The iPhone, iPad, and Pixel: the owner uses each of them daily, so each is also a person's phone or tablet, with alarms and calls.

**Checks:** for a row whose job needs `tree`, the guard refuses `adb -s X shell uiautomator dump` and lets `getprop` by. A row with no
`jobs` is not restarted. A lane whose `check` differs at the end gives exit 3.

## When it is done

With everything attached and the Mac lent, one `shots.py desk` ends by itself. Every picture still owed has a reason a person can
act on. `mac-runner status`, `leftovers.py`, and each device's process list show nothing of ours.

## Decisions to write down with it

Add to `DECISIONS.md` in the pull request that builds each one:

- **Every device is in daily use, so what is not surely the app's is covered before a picture is stored** (step 5A), with the
  owner's words
  and the measurements above. A catalog only keeps its own names readable (5B).
- **Every tool removes what it installed, on the Duo too** (step 2), with the owner's words.
- **A device's other jobs are written on its row, and every tool asks before it acts** (step 9).
- **The Duo is used only inside a loan that ends** (step 2).
