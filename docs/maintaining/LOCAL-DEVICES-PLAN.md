# Plan: the screenshot engine on the devices of this desk

January 1, 2027. Written by `fleet:designer` for a `fleet:builder`. Read against `main` at dc033616b (#196 and #199 are in it).
Skills used: `app-shipping:autonomous-fleet-testing` and `app-shipping:device-observation-harness`.

It answers three questions.

1. How can a bench device keep a picture that shows names from an app's own public catalog, and never a private name? Steps 4 to 6.
2. What is wrong with the local lanes that #196 added? The table below, and steps 1 to 3 and 7 to 8.
3. What must the bench say about a device's other jobs, so that no runner disturbs one again? Steps 1 and 9.

Nothing was run on a device to write this. What was measured says so. Everything else was read in the code.

## The rules it rests on

- "The owner's own information may show; other people's may not." (`verify.py`, and "What a real device may photograph")
- The Duo: "install, open the app, screenshot, stop. Touch no other apps, data, or settings." (the owner's rules)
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
- **No matching rule can be enough by itself.** Radio performers are named John Smith too. So the promise "never a private name"
  has to come from the device: a catalog counts only where there is no private name to show.

**Joined labels.** Word boxes were read on 147 pictures already published (5,002 gaps between words, as a share of the line's
height). 95% are 0.13 or less. Few lie between 0.2 and 0.4, and labels that were joined ("Cast | Crew", "Home | Record") sit from
0.6 to 1.4. So a gap of 0.6 or more is two labels.

## The design for names

A name from a catalog passes only when all four hold. Each is a separate function with its own test.

1. **The device holds nobody.** The row of the bench says `"holds": "nobody"`: no person's contacts, messages, photos, or account
   are on it. Or the lane photographs one window or one channel and nothing else (`alone`: Mac, Windows, Roku). Without the
   field, the answer is no. **The Duo never passes**, whatever its row says.
2. **The app named the screen**, and it is not one of a person's own things or other people's. `never()` of the branch, plus
   `verify.OTHERS` and `system_sheet`. A route's `"real": true` does not lift it.
3. **The name is a whole entry** of a name or title column the app listed. Not a part of a text, and not two entries.
4. **The catalog is the app's own**: in the capture build, in HEAD, or a release of the app's own repository.

Considered and left out: a second look eight seconds later, to catch a banner. It costs about 10 s a screen, and rule 1 already
leaves no one to send one. Also left out: only the names of the record a route opens. It is the tightest rule (0.03% in a median
series), but the home and list screens have no one record. Use it if rule 1 ever has to be relaxed.

## Steps

Each step is one pull request. Steps 1, 2, and 3 come first and in order, because the lanes should not run before them. Steps 4
to 6 can go on beside them; they touch `verify.py`, `ocr.swift`, and a new `catalog.py`. Every step: load the skills named, write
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

**For the owner, as one question:** may the tools also remove the `.shots` copies from the Duo when a run ends? Today they stay on
it, one for each app, because removing is not one of the four things allowed. Until there is a yes, they stay.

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

### Step 5. The catalog (P1)

Skills: `app-shipping:autonomous-fleet-testing`, `app-data:shared-data-plane-contract`.

`fleet-plugin/scripts/shots/catalog.py`, written new. In `tools/shots.json`:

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
- A catalog that cannot be read is no catalog: names are refused as before, and the reason is printed.

`verify.stranger(words, public, names=None)`. For each block:

1. Take each line, and each run of two to four whole lines of the block joined by a space (a title that wraps).
2. Find the longest runs of 2 to 12 words that are whole entries, without their outer punctuation. A run that ends in "…" may be the
   start of an entry, when it has two whole words and 12 letters.
3. Mark them as known, unless a capitalized word touches the run with only a space between. That word must be one of a fixed list
   in the engine (starring, with, by, directed, hosted, featuring, and, the, in, episode, season, part). Otherwise nothing in that
   line is marked: "Mary Ann Jones" is not the title *Mary Ann*.
4. Look for names in what is left, exactly as today.

`capture` passes `names` only when `allows(config, pair, files)` (rule 2) and `device_allows(taker)` (rule 1) both say yes.
`device_allows` is `not taker.personal and (taker.alone or taker.holds == "nobody")`. `taker.holds` comes from the row that
`benchrow.may` gave.

- The private words on this Mac are checked first and against the code alone, never against the catalog, as now.
- **Each run proves it can still refuse.** Before the first screen, a made-up name that is not in the catalog is put to the same
  function on each listed screen. If it passes, the run stops.
- A kept row records `catalog` (the digest, 12 letters) and `catalog_names` (how many passed), so a picture can be asked about later.
- `shots.py check` fails for a listed screen that `never()` refuses, for a source with no `names`, and for a column that looks like
  prose (`synopsis`, `overview`, `description`, `json`).

**Checks** (`fleet-plugin/tests/test_shots_names.py`). The catalog holds *Rebecca*, *Natarajan*, *Mary Ann*, *John Smithson*, and
*Agnes Moorehead*:

| On the screen | Where | Must be |
| --- | --- | --- |
| Agnes Moorehead | a listed screen, `holds: nobody` | kept |
| *The Mysterious / Traveler*, wrapped; *The Mysterious Trav…* | the same | kept |
| Rebecca Natarajan | the same | refused. The branch keeps it |
| John Smith | the same | refused. The branch keeps it |
| Mary Ann Jones | the same | refused |
| Priya Natarajan | the same | refused |
| **Agnes Moorehead** | the Duo; a row with no `holds`; `LibraryScreen`; a screen not listed | refused, all four |

The last row is the one that matters: a private name that is also in the catalog. The matching rule was tried in a small
prototype on January 1, 2027, and gave the answer in this table for every row above the last; rules 1 and 2 are still
to be built. Also check that 1 GB and one byte raises.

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
- **The Duo.** Ear Drama has 18 screens refused for a name there. They go to GitHub's simulators, which take an open Duo. Labels read
  apart (step 4) may free some of them.
- Tidbits Trivia needs no catalog. Its question data is in the build, so step 4 covers it on Android.
- **`holds`.** The builder proposes a value for each row with what it saw. The coordinator asks the owner once, one question for
  each device that is `nobody`. Until then no catalog counts.

**Check:** run each television lane once under its lease. Report three numbers for each lane, kept, refused, and still owed, before
and after. Open every kept picture that has `catalog_names` at full size, and run `shots.py looked` only after that.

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

A role says whose a device is. Nothing said what else it does. Four fields are added to a row, read by `tools/bench.py`, by the
engine's gate (step 1), and by `device_guard.py`:

```json
"phone": {
  "role": "test",
  "holds": "someone",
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
| `holds` | `nobody`, or `someone` whose contacts, messages, photos, or account are on it | `someone` |
| `jobs` | each other thing it does, and in `needs` the acts that would disturb it | not known: no restart, no settings, no network change, and `bench.py check` lists the row |
| `jobs_checked` | the day somebody last looked | the row is listed as old after 90 days |
| `rest` | how it should be left, when that is not how it was found | left as it was found |

A job with no `needs` needs everything. `hours` may be a span, "6 PM to 11 PM", for a television the household watches.

**The acts**, one list for every tool: `query` (reads only), `tree` (`uiautomator`, instrumented tests), `front` (opens an app, sends a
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
- The iPhone and the iPad: whose account is signed in decides `holds`.

**Checks:** for a row whose job needs `tree`, the guard refuses `adb -s X shell uiautomator dump` and lets `getprop` by. A row with no
`jobs` is not restarted. A lane whose `check` differs at the end gives exit 3.

## When it is done

With everything attached and the Mac lent, one `shots.py desk` ends by itself. Every picture still owed has a reason a person can
act on. `mac-runner status`, `leftovers.py`, and each device's process list show nothing of ours.

## Decisions to write down with it

Add to `DECISIONS.md` in the pull request that builds each one:

- **A public catalog counts only on a device that holds nobody** (step 5), with the two measurements above.
- **A device's other jobs are written on its row, and every tool asks before it acts** (step 9).
- **The Duo is used only inside a loan that ends** (step 2).
