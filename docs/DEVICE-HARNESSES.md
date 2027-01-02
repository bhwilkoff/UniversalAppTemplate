# Device harnesses, platform by platform

Every platform lies to a test in its own way. A sleeping Apple TV hands
back a black screenshot that looks like a dark scene. A Roku answers 200
to a key name it does not know and does nothing. An Android TV screenshot
of a playing film is black, because the video plane is never composited
into it. Each of those cost Archive Watch or a sibling app at least one
wrong conclusion before it was written down.

I want the next person at the bench to start from what we learned, not
from the device's first lie.

**Each platform has its own tools and its own traps.**

This page is the reference catalog: for each platform, the tools in
`tools/`, the exact commands, and the traps. The method behind it (the
ladder, the bench and its roles, leases, leaving the room as you found
it, and how to judge a verdict) is in `docs/AUTONOMOUS-FLEET-TESTING.md`.
Read that first if you are setting up a bench. Every command below assumes
the repository root as the working directory.

| Platform | Runner | Evidence | The trap to know first |
|---|---|---|---|
| Apple TV | `atv_run.py`, `atv_scenario.py` | screenshots + OCR, a diagnostics file, pyatv power state | a sleeping TV returns a valid black PNG |
| iPhone, iPad | `ios_run.py`, `ios_scenario.py` | screenshots + OCR, deep links, XCUITest for taps | a locked phone installs and refuses to launch |
| Mac | `mac_run.py` | one window by id, OCR | never capture a region or the screen |
| Android phone | `adb_run.py` | screenshots + OCR, uiautomator tree | adb trust expires in seven days |
| Google TV, Fire TV | `gtv_scenario.py`, `adb_run.py` | the focus tree, OCR, logcat | `KEYCODE_ENTER` activates, `DPAD_CENTER` does not |
| Roku | `roku_run.py` and friends | ECP queries, the 8085 console, dev-channel screenshots | ECP must be Permissive |
| Web TV, Tizen, webOS | `tv_glass.mjs` and friends | headless Chrome at a true 1920x1080 | a laptop cannot open a TV-sized viewport |
| Web | `web_run.py` | 375px and 1440px captures | test your working tree, not production |
| Windows | `win_run.py`, `winbox.py`, `win-window/winwin.py` | a real box over SSH, one app's window, CI as the gate | SSH lands in an invisible session |
| Meet, Zoom | `zoom-test/zoom-meeting.sh`, `meet-addon-diag.sh` | a real call on three devices, window-only captures | a pop-up menu closes when a separate screenshot hides the other apps |

---

## Clean up what you put there

**Every tool takes off a device what it put there, on success, on failure, and when it is stopped, and says loudly when it
could not.** This holds on every device, the owner's own phone too ("you should have rules about always cleaning up after
yourself", the owner, January 1, 2027). Only what our tools installed is removed: never the person's app.

- The screenshot engine writes a line to `~/.humanshaped/shots/installed.json` before it installs on an Apple device, and
  takes it out when the device says the copy is gone. A run that was killed leaves its line: the next lane on that device
  removes it first, `shots.py tidy` does it on demand, and `leftovers.py` lists it.
- Android removes the build and asks `pm`; the Roku deletes the sideloaded channel and asks for its apps; a PC is asked
  what is left of the process, task, folder, and data.
- A cleanup that fails raises `LeftRunning`, or prints "LEFT BEHIND" in capitals beside the error already on its way.
- One thing is not removed: a Mac capture build's own sandbox folder in `~/Library/Containers/<id>.shots`, since macOS asks
  the owner before one app may delete another's.

## The shared tools

These work the same on every platform. `docs/AUTONOMOUS-FLEET-TESTING.md`
section 4 walks through setting them up.

| Tool | What it does | Commands |
|---|---|---|
| `tools/bench.py` | Loads the bench manifest and enforces roles | `python3 tools/bench.py`, `check`, `get <name> <field>`, `role <name>` |
| `tools/devlease.py` | Cooperative leases in `~/.device-lease/` | `python3 tools/devlease.py` (status), `release-all` |
| `tools/qa_suite.py` | Walks the bench, one lease per device, one summary | `--devices a,b`, `--full`, `--scenarios x,y`, `--owner-ok`, `--lease-wait N` |
| `tools/devharness.py` | OCR, grading, `capture_fresh()`, `edge_clips()`, `measure()`, `qa_dir()` | imported by every runner |
| `tools/devreset.py` | Stops the app on a device (verified) and labels the glass with what is under test | `reset("pixel")`, `label("pixel", "...")` |
| `tools/hook_coverage.py` | Which surfaces each platform's doors can reach | `python3 tools/hook_coverage.py` |
| `tools/ScreenOCR/main.swift` | Vision OCR: `allText` with `x, y, w, h`, `captionRegion`, `centerLuma {mean, stddev}` | built to `build/bin/screenocr` on first use |
| `tools/mac_window_shot.swift` | `winshot`: one window of one app | built to `build/bin/winshot` on first use |
| `tools/dev_cleanup.sh` | Reports stray local processes; `--stop` ends them; `volume-guard -- <cmd>` restores volume | |

**A frame of one flat color is blind, not unreadable.** OCR that reads
zero words finds nothing to complain about, so two pure-black frames
passed an OCR check (Ear Drama, 2026-11-14: XCUITest shot the display an
open iPhone Duo had turned off). `tools/frame_blind.py` marks a frame
BLIND when 99% of it sits within a few levels of one color, and a runner
treats BLIND as "the instrument saw nothing," never as a pass. In the
same family: a test filter that matched nothing ("Executed 0 tests")
proves nothing, a system overlay in the frame fails the test (element
queries match through it), and an `open(URL)` the device never relaunched
for is a harness BLIND result, not an app failure.

ScreenOCR reports coordinates with a bottom-left origin (Vision's
convention). Flip `y` before comparing against a top-left rectangle, or
you will keep the wrong half of the screen.

## Versions: the harnesses as of December 12, 2026

One table so "latest" means something. Hash and date are the last commit
that touched the path (`git log -1 -- <path>`); re-read them before relying
on this page.

| Device class | Tool | Path | Last commit | What it does and what changed |
|---|---|---|---|---|
| iPhone, iPad (persistent driver) | `hsd`, `serve.sh`, `DeviceServer.swift` | `tools/ios-device-server/` | `7fe2bcf72`, 2026-12-12 | One UI test kept running as an HTTP server: `shot`, `tap`, `swipe`, `press`, `type`, `tree`, `app`, `home`, `ping`, `stop`. December 12: `press` finds a control in one snapshot by label, identifier, title, or value, and taps its center; `type` checks a keyboard is up first; the ready line loses carriage returns. Earlier: ends itself when idle (`f99666385`, 12-10), skips XCUITest's idle wait (`c37dcf792`), first persistent driver (`aa9cc5e7c`) |
| iPhone, iPad (older tiers) | `ios_run.py`, `ios_scenario.py`, `apple_device.py`, `devharness.py`, `devlease.py`, `devreset.py`, `bench.py` | `tools/` | `24fd60f36`, 2026-09-30 | Unchanged since September 30 |
| Mac (background UI) | `axdrive`, `axat`, `axnth`, `axfocus`, `axset`, `keymod`, `keypid`, `movepid`, `typepid`, `build.sh` | `tools/mac-ax/` | `d3c36ef32`, 2026-12-10 | Drive another app through Accessibility without raising it; build once per machine with `OUT=$TMPDIR tools/mac-ax/build.sh` |
| Mac (look) | `see.sh` | `tools/mac-ax/see.sh` | `f99666385`, 2026-12-10 | One app's window by id; exits 1 on an all-dark capture |
| Mac (older tier) | `mac_run.py`, `macapp.py`, `mac_window_id.py`, `mac_window_shot.swift` | `tools/` | `24fd60f36`, 2026-09-30 | Unchanged since September 30 |
| Windows PC (one app's window) | `winwin.py`, ten commands | `tools/win-window/` | `793dfb877`, 2026-12-11 | `check`, `list`, `shot`, `names`, `press`, `click`, `move`, `type`, `tree`, `open`; clicks go to the deepest child window and choose the browser render window, not its overlay |
| Windows PC (whole box) | `winbox.py`, `win_run.py` | `tools/` | `24fd60f36`, 2026-09-30 | Unchanged since September 30 |
| Meet, Zoom | `zoom-meeting.sh`, `meet-addon-diag.sh` | `tools/zoom-test/`, `tools/` | `06cde5ebb`, 2026-12-12 | A real meeting on Mac, Windows, and iPad; per-call diagnostics inside Meet's frames. Both generic, driven by environment variables |
| Android, Google TV, Fire TV, Apple TV, Roku, Web TV | `adb_run.py`, `gtv_scenario.py`, `atv_run.py`, `roku_run.py`, `_tv_cdp.mjs` and friends | `tools/` | `24fd60f36`, 2026-09-30 | Unchanged by the December work |
| Cloudflare deploys, keys | `cf.sh`, `secrets.sh` | `tools/` | `8ecdae23b` (2026-11-30), `8182a5c2d` (2026-11-22) | Workers deploy with a Keychain token; keys move only through pipes |

---

---

## Apple TV

The Apple TV is where blind iteration is most expensive. There is no
debugger in the living room, and the device lies in more ways than any
other on the bench.

### Pairing

Pair through Xcode, not the command line.

1. On the TV, open **Settings, General, Remote Devices** and leave that
   screen open.
2. In Xcode 26, open **Xcode, Open Developer Tool, Device Hub**, press
   **+**, choose **Pair Nearby Device**, then the **Apple TV** tab.
3. Select the TV, press Next, and type the six-digit code it shows.

`xcrun devicectl manage pair` cannot start this. It answers "The specified
device was not found" for a TV that is not already on the Remote Devices
screen. TVs advertise as `_remotepairing._tcp`, which is how you confirm
the Mac can see one.

Once paired, a TV reads `available (paired)` with `tunnelState:
disconnected` until something talks to it. **Address a TV by UDID, never
by name** (a name can match "multiple devices"), and allow a long timeout
on the first call, which is what opens the tunnel.

If a TV was never in your provisioning profile, installs fail with
`MIInstallerErrorDomain 13`. Build once against it and the profile is
regenerated:

```bash
xcodebuild ... -destination id=<UDID> -allowProvisioningUpdates \
  -allowProvisioningDeviceRegistration build
```

### When the TVs vanish

**`CoreDeviceError 4016` on every TV means the Mac has lost the TVs.** The symptom is `tunnel unavailable, transport
None` while the TVs are awake and still advertising. Re-pairing, rebooting
the TV through devicectl and restarting CoreDeviceService did not help.
Restarting the Mac did, first time. After a macOS update, the first tvOS
build may fail until you run
`xcodebuild -downloadComponent MetalToolchain`.

If captures fail with `CoreDeviceError 3` on one box while others work,
switch to another TV and come back to that one later.

### devicectl recipes

```bash
export DEVELOPER_DIR=/Applications/Xcode-beta.app/Contents/Developer   # only for a beta Xcode
xcrun devicectl list devices
xcrun devicectl device install app --device <UDID> path/to/App.app
xcrun devicectl device info apps --device <UDID>                       # read the version back
xcrun devicectl device process launch --device <UDID> --terminate-existing \
  -e '{"APP_START_TAB":"home","APP_MUTE":"1"}' <bundle-id>
xcrun devicectl device process launch --device <UDID> --payload-url '<url>' <bundle-id>
xcrun devicectl device capture screenshot --device <UDID> --destination out.png
xcrun devicectl device info processes --device <UDID>
xcrun devicectl device process terminate --device <UDID> --pid <pid>
```

Every one of these has a trap:

- **Launch environment is JSON.** The `KEY=VALUE` form fails with
  `NSCocoaErrorDomain 3840`.
- **`DEVELOPER_DIR` must be passed into each subprocess.** A plain copy of
  `os.environ` does not carry it if the parent shell never exported it.
  `app_config.DEVELOPER_DIR` handles this.
- **The screenshot verb is `capture screenshot` and the path goes after
  `--destination`.** A bare path prints usage and saves nothing.
- **`process terminate` takes `--pid`.** Given a bundle id it prints its
  usage text and exits, which looks like output and is not success.
- **`info processes` prints executable paths, padded with trailing
  spaces.** A grep for the bundle id never matches, and a grep anchored
  with `$` never matches either. Both gave a false all-clear, including in
  this template's own `devreset.py` before the port. Match the exact
  executable, allow the padding, and exclude `PlugIns/` (a Top Shelf or
  widget extension is launched by the system and is not yours to kill).
  `apple_device.app_pids()` does this.

### Wake, power and presses

**`devicectl` has no wake verb.** Installs work while the TV sleeps;
launches fail with "System is asleep, foreground app launch forbidden."
Wake goes through pyatv's Companion protocol (`~/.pyatv-venv`, Python
3.12; see the setup walkthrough).

- **Ask for power state before every launch, press and capture.** Never
  infer it from pixels. `atv_shot.sh` exits 3 without capturing when the
  TV reports Off.
- **Wake by polling.** `turn_on` only sends a request. A launch during the
  doze window comes up backgrounded: alive, and not in front.
- **If the launch works but every capture is black,** the television
  itself is off or on another input. The Apple TV cannot fix that; pyatv
  can only send a CEC request.
- **Hold one connection for every press.** A fresh single-command Companion
  connection drops about a third of its presses, so `apple_device.ATV.press`
  keeps one open for the run. Never press while the TV is asleep. Presses do not reset the TV's sleep timer.
- **One press can block captures for 45 to 60 seconds.** The failed
  capture prints a connection blob and no error line. Reach a surface
  that needs several presses with a door instead.
- **Ask before waking a television in someone's room,** and never wake an
  `owner-watches` device without `--owner-ok`.

```bash
python3 tools/apple_device.py power --device atv       # on, off or unknown
python3 tools/apple_device.py wake --device atv        # polled
python3 tools/apple_device.py processes --device atv
python3 tools/apple_device.py teardown --device atv    # stop the app; power is never touched
python3 tools/apple_device.py off --device atv
```

### Alive is not frontmost

`apple_device.launch_guarded()` runs this sequence on every launch:

1. Wake, polled.
2. Probe one frame. If it shows the tvOS home screen (`TVOS_HOME_RX`),
   bring the app forward with pyatv `launch_app=`, which keeps its launch
   environment. Only if that fails, relaunch once. An unknown probe is
   recorded as unknown, never as fine.
3. Death probes at 0, 15 and 30 seconds. About 2 launches in 10 die
   silently in the first seconds, around the screenshot daemon being
   killed by the system for memory. One relaunch keeps the scenario about
   the app. A second death reboots the device, and only on a device with
   role `test`, `floor` or `os-control`.

A whole "this category is broken" finding once dissolved into a
backgrounded launch.

### Console or screenshots, never both

Two devicectl sessions kill the console stream, and killing the console
kills the app. So:

- **With `--console`** you get NSLog, exception text and the crash tail,
  and no screenshots. Use it to hunt a crash.
- **Without it** you capture the screen, and diagnostics come from a
  file. With `APP_DIAG_FILE=1` the app appends `<epoch.millis> <message>`
  lines to `Library/Caches/appdiag.log` in its container
  (`app_config.DIAG_CONTAINER_PATH`).

**Pull the diagnostics file before any relaunch,** because launching
truncates it. An exception never reaches that file, so a crash still needs
a console run.

A capture that succeeds can still be a lie: on one box, `capture
screenshot` failed with `com.apple.Mercury.error 1001` while the app was
rendering and succeeded, with a black frame, while the panel slept.

### Capture quirks

- **The Apple TV HD sometimes captures at 1280x720,** which is the
  top-left crop of 1080p and looks like a layout blowup. Check the width
  before you call it one. Record quirks like this in the bench manifest.
- **4K captures pressure the screenshot daemon.** `atv_run.py` shoots
  every 4 seconds rather than faster. After roughly 80 capture runs the
  daemon degrades (timeouts, then thin frames). Reboot the device between
  long days.

### The Apple TV tools

```bash
python3 tools/atv_run.py --list
python3 tools/atv_run.py --scenario home
python3 tools/atv_run.py --device atv-control --scenario home      # the OS-control TV
python3 tools/atv_run.py --env APP_AUTOPLAY=1 --minutes 2 --expect "Home" --name adhoc
python3 tools/atv_run.py --scenario home --luma 28:2               # image gate: stddev 28 on 2 frames
python3 tools/atv_scenario.py --item <content-id> --minutes 6      # media playback
python3 tools/atv_scenario.py --item <id> --vtt path/or/url/en.vtt
python3 tools/atv_scenario.py --item <id> --expect-captions no     # the silent-film control
bash tools/atv_see.sh out.png [min_ocr_lines]                      # one checked frame
bash tools/atv_shot.sh atv out.png                                 # one fresh capture
bash tools/atv_teardown.sh --device atv                     # stop the app; never powers off
python3 tools/atv_report.py [YYYY-MM-DD] [--md]                    # a day's runs in one table
```

- `atv_run.py` flags: `--device`, `--scenario`, `--list`, `--minutes`,
  `--env K=V`, `--expect`, `--luma`, `--name`, `--outdir`, `--owner-ok`,
  `--audible`, `--leave-running`, `--lease-wait`. A device leased
  elsewhere gives SKIP and exit 2.
- `atv_scenario.py` flags: `--device`, `--item`, `--title` (fill in
  `resolve_item()` first), `--minutes`, `--vtt`, `--expect-captions
  auto|yes|no`, `--env`, `--name`, `--outdir`, `--owner-ok`, `--audible`,
  `--no-reboot`, `--lease-wait`. It grades the app staying alive, the
  playhead advancing, no stalls, captions on the glass matching the
  caption file, a monotonic caption schedule, and blanks that are genuine
  gaps. Continuous audio is graded only with `--audible`.
- `atv_see.sh` checks, in order: power (through `atv_shot.sh`), freshness,
  OCR line count, and whether the frame is your app (`ATV_EXPECT`,
  default `APP_ANCHOR_RX`; `ATV_EXPECT=-` skips it). Exit 1 is blind, 2 is
  the wrong screen, 3 is a missing instrument.

### Depth audits on the Apple TV

Beyond one scenario per feature, these patterns found real bugs at scale
on a sibling trivia app:

- **Content-region luma gate.** OCR cannot see a missing image. A flat
  `centerLuma.stddev` where a photo belongs fails the scenario (`--luma`).
  Drive date-seeded random rows through the real loader, because one
  scenario proves the code path and random batches prove the content.
- **Tail-match legibility.** Render the longest prompts, options and
  explanations one at a time and assert the tail of the text reaches the
  glass. Character counts cannot see truncation; the tail is the tell.
- **Press storms.** Directional storms plus select and back on every
  surface, asserting the app stays alive on that surface and back
  dismisses correctly. A screenshot cannot show a focus strand.
- **Liveness audits report 429 and 5xx as UNVERIFIED,** with their own
  exit code, never dead. The first corpus-image sweep called 3,333
  rate-limited URLs dead. Use few workers, long backoff, and a
  content-type check (an HTML error page answers 200).
- **Chunk long background work** into slices of about eight minutes, each
  writing its own result file.

---

## Apple devices in general

### Compile the shipped file

For Apple-framework behavior no simulator can prove (asset shapes, HLS
loading, rotation logic that must survive a restart), write a standalone
`swiftc` harness that compiles the **shipped source file** plus a small
`main`, not a copy of it, and runs it against the real frameworks and
network. Archive Watch ran about 22 of these. They caught a `file://` HLS
master that never plays (only a real AVPlayer shows it) and a Top Shelf
rotation that could fill a shelf with filler while every assertion passed.

Two rules: the harness runs the shipped file, and platform-behavior probes
run **one shape per process**. State leaking between probes attributed one
shape's result to another and cost three shipped "fixes." Keep pure logic
in Foundation-only files so a harness can compile them.

### Offline, without cutting yourself off

To prove the Mac app works offline, deny the network to the app's process:

```bash
codesign --force --deep --sign - Copy.app        # ad-hoc copy with the App Sandbox entitlement stripped
sandbox-exec -p '(version 1)(allow default)(deny network*)' "Copy.app/Contents/MacOS/<Exe>"
```

`sandbox-exec` collides with the App Sandbox entitlement, so run a
re-signed copy without it, and prepare and assert in that same
configuration (the container moves). Always carry a negative control: a
fetch that must fail, or "it worked" is equally consistent with the
severing not having happened.

**Never turn off the Mac's Wi-Fi.** The default route is the agent's own
connection, and nothing is left to turn it back on.

On a physical iPhone or iPad there is no airplane mode from the Mac. The
proof there is structural (assert the URL handed to the player is
`file://`) plus `APP_FORCE_OFFLINE=1` for the screenshot of the offline
state.

---

## iPhone and iPad

### The arrangement

There is no remote wake on iOS and no Companion protocol to borrow. The
arrangement is physical: **passcode off, Auto-Lock never, on a charger.**

**Turn it from here, not by hand** (Xcode 27, checked on the bench iPad, January 1, 2027):
`xcrun devicectl device orientation get --device UDID`, then `set --device UDID portrait` or `landscapeLeft`, and `set` it
back to what `get` said. An app fills the screen the way it was set, and its screenshot's size follows.

A locked device installs fine and refuses to launch
(`FBSOpenApplicationErrorDomain` error 7, "Locked"). That arrives as an
empty console and a black screenshot, which reads as several unrelated
failures and a couple of passes that tested nothing. `ios_run.py` names
the lock once. Opening the Device Hub screen viewer
(`open "devices://device/open?id=<UDID>"`) wakes an iPad to its passcode
prompt, which is as far as automation goes. The passcode is the owner's
step.

There is no press verb either. Scenarios reach a surface through doors or
a deep link (`--url`), never by pressing blind.

### The tools

```bash
python3 tools/ios_run.py --list
python3 tools/ios_run.py --device ipad --scenario home
python3 tools/ios_run.py --device iphone --env APP_START_TAB=search --expect "Search" --name adhoc
python3 tools/ios_run.py --device iphone --url 'appname://item/x' --expect "..."
python3 tools/ios_scenario.py doors                      # the door catalog
python3 tools/ios_scenario.py shot home                  # one surface, one frame
python3 tools/ios_scenario.py link item/<id>             # a deep link
python3 tools/ios_scenario.py sweep [--type-size accessibility3]
python3 tools/ios_scenario.py pip <item-id>              # picture-in-picture without a tap
python3 tools/ios_scenario.py judge build/qa/ios-...     # who clips, and where
python3 tools/ios_scenario.py measure build/qa/ios-... --width-pt 1366
```

- `ios_run.py` flags: `--device` (bench name or raw UDID, default `ipad`),
  `--scenario`, `--list`, `--minutes`, `--env`, `--url`, `--expect`,
  `--name`, `--owner-ok`, `--audible`, `--leave-running`, `--lease-wait`.
- `ios_scenario.py` takes `--device` (default `iphone`), `--type-size
  xxxLarge|accessibility2|accessibility3`, `--max-chars` (default 80),
  `--audible`, `--owner-ok`, `--lease-wait`. Fill in `SURFACES` and
  `SCHEME` at the top of the file.
- **Picture-in-picture without a tap:** autoplay muted, launch
  `com.apple.Preferences` so PiP starts, relaunch your app without
  `--terminate-existing`, and difference two frames of the PiP window.
  Restoring PiP needs a tap and is not automated.
- **Judging clipping:** a left-edge cut is a defect, a right-edge cut is a
  scroll peek. `measure` holds prose to 80 characters a line.

### XCUITest is the tap tier

When a flow needs real taps, XCUITest on the real device is the tool. The
lessons from Archive Watch's iPhone audit:

- `isHittable` lies at the bottom edge of the screen.
- A Toggle is exposed as its whole row. Tap at about `dx 0.92`.
- The iOS 26 search tab replaces the tab bar, so visit it last.
- Scroll a lazy Form before waiting for an element in it.
- Collect labels first, then act on them.
- Judge by effect, never by existence.
- A Mac keyboard and trackpad attached to the iPad can drive input tests.

### Keep the driver running

A fresh `xcodebuild test-without-building` per step costs 20 to 40
seconds before the first tap, `devicectl` screenshots take about three
seconds, and reading elements one query at a time takes longer still. So
`tools/ios-device-server/` keeps one UI test running on the device as an
HTTP server, and every step is one request:

```bash
DEVICE_SERVER_TEAM=<team> HSD_PREFIX=com.you tools/ios-device-server/serve.sh <udid> <bundle-id>
tools/ios-device-server/hsd shot out.png      # 0.45 s, from inside the test
tools/ios-device-server/hsd tree              # 0.2 s, one snapshot of the whole hierarchy
tools/ios-device-server/hsd tap 683 512       # screen points
tools/ios-device-server/hsd press "Join"      # by label, identifier, title, or value; system alerts included
tools/ios-device-server/hsd app <bundle-id>   # drive another app
tools/ios-device-server/hsd drag 100 600 300 600 0.4   # hold, then move slowly
```

`drag X1 Y1 X2 Y2 [hold-seconds]` presses, holds, then moves slowly to the end
point; a tap or a swipe is too quick to draw a stroke or pull a handle. Attach
first: call `hsd app <bundle-id>` before the first `shot`, `tap`, or `press`,
because a first call made before the app is attached ends the test runner.
A room is rehearsed with the whole session, not one part: post the real
multi-part session to a room and step every part with a projector window, a
leader window, and a real phone; a one-part fixture hid a dead Next button for
a day (`in-room-presenting`). A slow press-and-drag (`hsd drag`) is how a
finger drawing is driven; a swipe draws nothing. A static host's ten-minute
HTML cache makes a fresh deploy look broken: read the version the page
reports before judging. Load tests (150 and 300 phones) run against a separate
test deployment that refuses production.

`press` reads one snapshot of the app (then the home screen) and taps the
center of the first control whose label, identifier, title, or value matches,
ignoring case. A query-based `press` that timed out while an app was
launching once failed the test and ended the server (December 10, 2026), so
snapshot errors are thrown, not recorded as test failures; `type` first checks
a keyboard is on screen, since typing with none fails the test the same way
(`7fe2bcf72`). When two servers run, `HSD_DEVICE` picks the device. A real iPad
needs its passcode once before UI automation, and a run that waits on it is
not retried blindly.

Measured on an iPad Pro, December 10, 2026, driving Zoom: one step went
from about 40 seconds to under a second. The server listens on the
device's Wi-Fi address. **The device shows "Automation Running" for as
long as the server runs**, so it ends itself after `HSD_IDLE_MIN` idle
minutes (default 10), at most `HSD_HOURS` (default 2), or on `hsd stop`;
leaving one running is a harness bug (the owner found one running "for no
reason"). The first run on a device still needs its passcode once.
Another app's text fields may refuse `type`; tap the on-screen keys
then. XCUITest waits for the app to go idle before every action, and a
video call never does: in Zoom each tap waited 15 seconds or more. The
server skips that wait (as WebDriverAgent does), which brought a press to
0.8 s; judge the effect from the next screenshot. `HSD_WAIT_IDLE=1` keeps
the wait for apps where it matters. A banner that lasts a few seconds is caught by calling `hsd shot`
in a loop, not by one screenshot afterward.

### The simulator QA sweep

`tools/qa-sweep.sh` is a reference implementation from a sibling trivia
app. The shape is the point: doors drive about 47 captures per platform,
crashes are detected by checking the pid `simctl` returned, captures go to
a durable path, and findings go into a rounds table. Replace its debug
hooks and screen list with your own. Keep the QA sweep separate from the
store-screenshot script (`tools/capture-screenshots.sh`): QA draws real
data, and store capture enforces its own rules.

The simulator is lenient about the filesystem, entitlements, sync,
AirPlay routes, speech models and store billing. Run this sweep in cloud
CI, never on the owner's computer, which cannot spare the memory or disk. `tools/test_ios_floor.py` and `tools/test_tvos_floor.py` hold the
deployment floors in CI.

---

## Mac

The Mac is the only platform where the app is not alone on the display,
so the capture is the app's own window, by window id, owned by exactly
the process under test.

```bash
python3 tools/mac_run.py --only home,search
python3 tools/mac_window_id.py                    # prints a window id, or exits 1 and says why
build/bin/winshot "<App Name>" "" out.png --min-width 600
build/bin/winshot pid:12345 "" out.png --skip-size 800x600 --id-only
```

- `winshot` takes an app name or `pid:N`, a title substring (`""` for the
  frontmost qualifying window), an output path, and `--min-width`,
  `--skip-size WxH`, `--id-only`. When it fails it says which half failed:
  no such app, or no matching window.
- **There is no fallback,** not to a region, not to the full screen, not
  to an interactive picker. A title-substring match once captured a
  terminal tab whose title held the same words as the app window.
- `mac_run.py` prefers the locally built app in `build/dd-mac/` over the
  copy in `/Applications`, so it grades what is about to ship. It holds
  the `mac` lease and quits the app when it is done.
- `tools/macapp.py`, `tools/mac-shotset.sh` and `tools/mac-screenshots.sh`
  all capture through `winshot` with an exact owner match. The shot list
  in `mac-shotset.sh` is yours to fill in.

**Seeing another app: by its window, and a blank picture is a broken
harness.** The session screenshot tool shows only the apps granted to the
session, so with another app in front, or a full-screen app in its own
Space, it comes back black. Twice that was read as "the screen is locked";
it was not, and the owner's rule is: if a screenshot is ever blank,
something is wrong, so fix the harness before going on.
`tools/mac-ax/see.sh <App> [title]` captures that one app's window by id
whatever is in front, and exits 1 on an all-dark capture. Check a lock with
`CGSessionCopyCurrentDictionary()["CGSSessionScreenIsLocked"]`, never from a
picture.

**Another app, in the background.** Screenshot-and-click tools need the
app in front, which takes the owner's screen. `tools/mac-ax/axdrive.swift`
goes through Accessibility instead, so the app stays behind whatever the
owner is doing. Web content inside the app's webview is in the same tree.

```bash
OUT=$TMPDIR tools/mac-ax/build.sh                 # once per machine: builds every helper below
$TMPDIR/axdrive trusted                           # needs Accessibility permission once
$TMPDIR/axdrive find us.zoom.xos "invite everyone"
$TMPDIR/axdrive press us.zoom.xos "invite everyone"
$TMPDIR/axdrive tree us.zoom.xos 6
tools/mac-ax/see.sh Zoom "Zoom Meeting"          # look at the window
```

The helpers (`tools/mac-ax/`, `d3c36ef32`, 2026-12-10), each a small Swift file:

| Helper | What it does |
|---|---|
| `axdrive` | read and press controls by name: `trusted`, `find`, `press`, `tree <bundle> [depth]` |
| `axat` | describe or press the element at a screen point |
| `axnth` | press the Nth button whose label is exactly X |
| `axfocus` | focus a text field by label (then `typepid` types into it) |
| `axset` | set a field's value at a point (does not fire input events) |
| `keymod` | one key, with modifiers, to one app |
| `keypid` | plain keys to one app |
| `movepid` | a pointer move posted to one app, which makes a hidden toolbar appear |
| `typepid` | text into the focused field of one app |

A pop-up menu is not in the Accessibility tree. Place its clicks from a
screenshot of the real window. The screenshot tool gives pixels and
Accessibility gives points (about 0.9 of a point per pixel on a Retina Mac),
so do not click from a printed Accessibility number.

---

## Android phone

```bash
python3 tools/adb_run.py --list
python3 tools/adb_run.py --device pixel --scenario home
python3 tools/adb_run.py --device pixel --extra appname_start_tab=search --expect "Settings" --name adhoc
python3 tools/adb_run.py --device pixel --link 'appname://item/x'
```

Flags: `--device` (bench name or raw serial, default `pixel`),
`--scenario`, `--list`, `--minutes`, `--extra k=v` (use `k:ez=true` for a
boolean), `--link`, `--expect`, `--name`, `--owner-ok`, `--audible`.

Before each run `adb_run.py` reads `mWakefulness`, the keyguard, stay-on
and the screen timeout, and warns when `adb_allowed_connection_time` is
not 0. At the end it force-stops the app and confirms with `pidof`.

The rules:

- **A device with an accessibility service on is doing a job. Never run `uiautomator` on it.** `uiautomator` suspends every
  accessibility service while it runs, and a launch, a key press, a new size, or a rotation disturbs what the service
  drives. A Pixel that worked a garage door through such a service had it switched off and on all day by picture runs,
  and a command from the Home app was refused (January 1, 2027). Ask first:
  `adb shell settings get secure enabled_accessibility_services`. Anything but `null`, or no answer, means leave it.
  - The screenshot lane uses such a device and never asks it for its tree. Words are read from the pictures (on a Mac),
    it is driven by `am start` on its own screen, and another app's window over ours is found in `dumpsys window`. At the
    end the lane says loudly when the accessibility services or the apps that run them are not as they were. A device
    that will not say which services are on is left alone.
  - `gtv_scenario.py` and `verify_tv_focus.sh` read the tree with `uiautomator`, so they stop.
  - `adb_run.py` stops too, unless the only service on is the app under test's own (`APP_ADB_PKG`). It never runs
    `uiautomator`.
  - A screen reader you turned on for a test passes only when `A11Y_WE_TURNED_ON` names its component
    (the lane, `adb_run.py`, and `gtv_scenario.py`).
  - By hand, too: never run `uiautomator`, `am instrument`, or a connected Android test on such a device.
- **Connect before every adb call.** A network device's TLS debugging port
  rotates after sleep, and the connection drops between commands.
- **Use one adb binary** (`app_config.ADB`). Two adb servers of different
  versions fight over the same devices.
- **Keep trust alive:** `settings put global adb_allowed_connection_time
  0`, or trust silently lapses after seven days and the device looks
  switched off.
- **The owner enters the passcode once.** `svc power stayon true` and a
  long `screen_off_timeout` keep a secure keyguard from coming back. Check
  both settings before telling anyone the phone is locked. Asking twice
  for something the tools can prevent is a tool bug, and the agent never
  draws the pattern or types the passcode.
- **Install the debug build,** so the doors work.
- **Delete before every dump or capture,** and retry an empty tree once.
  A failed `uiautomator dump` otherwise serves a stale tree from an
  earlier session.
- **Tap by label, never by coordinates.** Capture all four player states,
  picture-in-picture included, and audit clickable elements that carry no
  label.
- **Real devices for verdicts.** An emulator has no Play Store, so it
  cannot see Play Billing, Play Integrity or a vendor skin. Before a
  release, run Firebase Test Lab Robo on physical devices:
  `tools/testlab-android.sh` (`--quick` for one device, `--apk <path>` to
  skip the build; needs `FIREBASE_PROJECT`). Two release builds that
  passed every local test were rejected for crashing; one physical Robo
  run produced the stack in four minutes.

---

## Google TV and Fire TV

On a TV, focus is the interaction model, and focus is invisible to a
screenshot. A screenshot once showed a perfectly rendered program guide
that could not be reached by remote at all. So the TV tools navigate by
the focus tree and assert where focus lands.

```bash
python3 tools/gtv_scenario.py rail_walk               # capture and OCR-assert every tab
python3 tools/gtv_scenario.py shot NAME
python3 tools/gtv_scenario.py focus                   # print the focused node
python3 tools/gtv_scenario.py keys DPAD_DOWN ENTER
python3 tools/gtv_scenario.py go "Settings"           # closed-loop focus walk
python3 tools/gtv_scenario.py --device firetv tab search
```

Verbs: `rail_walk`, `shot`, `focus`, `press`, `keys`, `longpress`,
`tree`, `launch`, `link`, `type`, `log`, `tab`, `go`, `select`, `ocr`.
Flags: `--device` (default `androidtv`), `--owner-ok`, `--audible`. Fill
in `RAIL_ORDER`, `RAIL_LABELS`, `PUSHED_ROUTES`, `TAB_EXPECT` and
`SAFE_BAND` at the top of the file. For a TLS-port device, add an
`mdns_prefix` to its bench entry so `gtv_scenario.py` can find the rotated
port through `adb mdns services`.

The rules:

- **Navigate by reading focus after every press.** Focus enters a nav rail
  at the vertically nearest item, so step counts mislabel screenshots.
- **Activate with `KEYCODE_ENTER`, not `KEYCODE_DPAD_CENTER`.** A Compose
  `tvFocusable` responds to Enter. Center looks exactly like a dead
  control, and it is the tool's fault.
- **`input tap` does nothing on the TV profile.** The D-pad is the only
  input.
- **Back from a tab root exits the app.** Press Back only after a pushed
  route.
- **Read `content-desc` as well as text.** A merged Compose node carries
  one joined label in `content-desc` and hides its children. Treat a low
  node count as a warning. Compose overlays drawn in their own window can
  be missing from the dump entirely; OCR the screenshot for those.
- **Judge overscan by the text, not the box.** A focused element is scaled
  about its center, so its bounds move outward, and `scaleWhenFocused`
  pushes edge rows into the overscan cut. The safe band at 1080p is about
  96 to 1824 by 54 to 1026 (5% a side).
- **`screencap` does not capture the video plane** on these chips. Prove
  playback by decoder frames, the transport clock, `dumpsys
  media_session` and `dumpsys audio`, never by pixels.
- **On Fire OS, launch with `am start -n`.** `monkey` reports success and
  never brings the app to the front.
- **Use the Google TV as the negative control for Fire-only faults.** If
  it fails on both, it is not about Fire OS.

More TV tools:

- `tools/verify_tv_focus.sh [surface...]` drives real surfaces with remote
  keycodes and asserts focus lands on real content (`TV_PKG`, `TV_ACT`,
  `SERIAL`).
- `tools/tv_screenshots.sh [outdir]` takes 1920x1080 store screenshots and
  checks the size with a real PNG parse.
- `tools/audit_fire_tv_gms.py` asserts the Amazon build has no Google Play
  Services, with a negative control that must fail.
- `tools/audit_fire_tv_manifest.py` asserts the Fire TV build still
  reaches Fire OS 7 (API 28).
- `tools/audit_tv_g6.py` checks 64-bit support and 16 KB page alignment.

---

## Roku

Roku gives four channels of evidence, and `tools/roku_run.py` wraps all of
them. The device comes from the bench (`--device`, default `roku`) or
`ROKU_HOST`. The developer password comes only from `ROKU_DEV_PASS` (user
`ROKU_DEV_USER`, default `rokudev`); there is no default password.

```bash
python3 tools/roku_run.py info                         # device-info, active app, ECP mode
python3 tools/roku_run.py zip                          # write the sideload zip
python3 tools/roku_run.py deploy --extra SRC:DEST      # sideload through the dev installer
python3 tools/roku_run.py launch --params 'contentId=x'
python3 tools/roku_run.py keys Down Down Select
python3 tools/roku_run.py type "search text"
python3 tools/roku_run.py shot NAME
python3 tools/roku_run.py log 30                       # the 8085 console for 30 s
python3 tools/roku_run.py playstate                    # /query/media-player, sampled 3 times
python3 tools/roku_playback_audit.py --ids ID1 ID2 [--watch 20] [--soak 300]
python3 tools/roku_playback_audit.py --ids-file build/qa/roku-sample.txt
python3 tools/roku_sweep.py [--only Home,Search] [--deeper]
python3 tools/roku_design_lint.py [--root roku/components] [--allow-missing]
```

The External Control Protocol (ECP, HTTP on port 8060) has its own rules:

- **ECP must be Permissive.** In limited mode `/keypress` returns 403
  while `/query/device-info` still answers, so a reachability check passes
  and every input is refused. On the device: Settings, System, Advanced
  system settings, Control by mobile apps, Network access, Permissive.
  `info` prints the mode.
- **Key names are a closed set.** Roku returns 200 for a name it does not
  know and does nothing. `roku_run.py` refuses unknown names.
- **The installer uses digest auth,** and its verdict is read only from
  its typed JSON messages. An empty or unparseable reply is UNVERIFIED.
- **If the installer refuses an "identical" package,** delete the channel
  and install fresh.
- **Screenshots capture only a sideloaded dev channel.** "Screenshot not
  ok" means nothing of yours is on screen. The video plane is always
  black.
- **The 8085 console only pushes.** It replays its backlog when you
  connect and drops on relaunch, so reconnect and mark where new output
  starts.
- **Press Home before `/launch`.** `/launch` on a running channel resumes
  it, so a data check would not be a cold start. Use `/input` for deep
  links into a running channel.
- **`/query/media-player` with an advancing position is the playback
  oracle.** Its values carry units ("ms"), and its error attribute is
  sticky. `roku_playback_audit.py` exits non-zero on any required failure,
  so it can gate a release. Pick a varied sample of content.
- **A deep link proves a screen renders; a Select sweep proves it is
  connected.** `roku_sweep.py` deep-links to each surface, presses its
  keys and reads the channel's trace lines. No trace is a finding. Fill in
  `SURFACES` and `TRACE_PREFIXES` first; an empty `SURFACES` fails.
- **Console markers unset means SKIP.** `roku_playback_audit.py` reports
  PASS, FAIL and SKIP separately.

The legacy floor teaches its own lessons. Archive Watch's Roku 2 XD on
Roku OS 9.1 rejected `continue for`, and `GetOSVersion()` itself is too
new for 9.1, so the guard written to protect old players was what broke
them. Ask whether a component exists, never the firmware version. Bound
texture decodes with `loadWidth` and `loadHeight`. On-device self-test
doors (a report, a layout check, a store check) should assert floors
rather than exact counts and put the registry back as they found it.
Never automate the signing key's `genkey`, and keep signing credentials
where the packaging tool looks for them. `roku_design_lint.py` exits 1
until a `roku/` folder exists, so a CI gate should pass `--allow-missing`.

---

## Web TV, Tizen and webOS

A laptop display is about 1512 CSS pixels wide, so a desktop Chrome window
cannot open a true 1920x1080 viewport. Every TV reading taken that way was
taken at three quarters of TV width. Headless Chrome has no display and
renders a real 1920x1080.

The four glass tools share `tools/_tv_cdp.mjs`, which uses the Chrome
DevTools Protocol (CDP): a fresh profile under `build/qa` each run,
device scale factor 1, real `Input.dispatchKeyEvent` presses, and Chrome
killed on every exit path. It refuses to run if something is already on
the DevTools port, because an old browser answers with its old page.

```bash
python3 -m http.server 8080                          # or python3 tools/devserve.py (no-cache, port 8099)
node tools/tv_glass.mjs '#/browse' 24                # a screenshot of every press
TV_PLANT=1 node tools/tv_reachability.mjs            # the planted control: must report 1 unreachable
node tools/tv_reachability.mjs                       # then the real run
node tools/tv_follow_focus.mjs                       # focus inside the overscan band after every press
TV_STRICT=1 node tools/tv_audit_sizes.mjs            # type and target floors
node tools/test_tv_focus.mjs                         # the real engine in a Node DOM shim
node tools/test_packaged_origin.mjs                  # the packaged file:// app
node tools/test_tv_ua.mjs                            # platform detection per vendor UA
```

The browser is the agent's own, found by `tools/agentweb.py` (see Web).
`TV_CHROME` picks another, but never the owner's Chrome.

Every glass tool reads `TV_URL` (default `http://127.0.0.1:8080/?tv=1`),
`TV_BASE`, `TV_PORT`, `TV_CHROME` and `TV_OUT`. Most also read
`TV_ROUTES` (a comma list of hash routes) and `TV_KEYS` (a comma list of
presses). The tools print a NOTE when the URL is not local, because
measuring production while you believe you are testing your edit is a
silent wrong answer. `devserve.py` exists because `http.server` sends no
cache headers and a service worker can shadow your edit for a whole
session.

The rules:

- **Press real keys.** Never call `focus()` or `click()` to navigate. A
  mouse can reach anything; a remote reaches only what the focus engine
  finds.
- **Reachability walks the real focus graph,** with nodes keyed by
  content. If nodes disappear during the walk, the route is NOT
  MEASURABLE. An unfinished walk proves reachability, never
  unreachability. An empty pool means the probe is broken. Every run needs
  the planted control, and the plant must sit in the gap between what the
  tool counts and what the engine can reach.
- **Check overscan on all four sides, and print the band.** The horizontal
  half of the band was once 0 to 1920 from the day it was written, so
  every earlier "0 outside" only covered top and bottom. Measure the text
  a focused element draws, not its container.
- **Size floors apply to the node that draws the text.** Every exemption
  in `tv_audit_sizes.mjs` needs a written reason.
- **Every `dvh` or container-query value needs a fallback.**
- **A focused `<select>` owns Up and Down,** and `tabindex="-1"` is
  honored on every focusable row.
- **A packaged app must contain everything it loads.** Two scripts once
  returned 404 on every television for a week.
  `test_packaged_origin.mjs` requires every `js/` script `index.html`
  loads to be in the package, and reports a stale build stage as SKIP
  rather than judging it.
- **A `file://` origin needs a canonical data root,** and gates for
  anything that assumes http(s): inject the Cast SDK and send beacons only
  on http(s).
- **A tool-driven browser tab can be hidden,** and a hidden tab defers
  media, so `readyState` stays 0. Check `document.visibilityState` before
  calling playback broken.
- **The DOM shim needs universal methods.** `test_tv_focus.mjs` runs the
  real `tv.js` inside a hand-written Node DOM, because headless Chrome's
  virtual time distorts timers and `AbortSignal`. When the shim lacks a
  method, fix the shim (`:not()`, `getElementById`, `focusin` and
  `hashchange` were all added this way), and assert `tabindex="-1"` both
  ways.

`tools/tv_browser_tests.js` is the real-Chrome suite for what a shim
cannot prove: computed CSS, layout geometry, `<dialog>` semantics and
media elements. It reports progress per assertion and time-boxes the
player block, so an autoplay-blocked tab fails by name instead of hanging.

### Retail Tizen

A retail Samsung set closes `sdb shell` entirely: no shell, no log, no
screenshot. It CAN be inspected, which this section said otherwise until
Archive Watch proved it on 2026-10-03:

- **See inside the app with Chii.** Run `chii start -p 8080` on the Mac,
  build with `APP_TV_INSPECT=<mac-ip>:8080 bash tv/build-tv-packages.sh
  tizen`, install the `-debug.wgt`, launch it, then `node
  tools/tv_inspect.mjs "<js>"` reads anything in the page,
  `tools/tv_press.mjs down ok back` dispatches remote keys and prints what
  is focused and whether it sits inside the 5% overscan band, and
  `tools/tv_walk.mjs` walks every route by key presses. The debug package
  must declare its own `<tizen:content-security-policy>` naming the
  inspector host: a widget without one runs only its own scripts, and the
  set silently never requested the inspector. Keys dispatched this way
  prove the APP's handling; the platform's own key delivery is a separate
  fact a physical remote confirms.
- **Turn the set on over HDMI-CEC** from another box on the same chain
  (`atvremote ... --protocol companion turn_on` on an Apple TV). Wake-on-LAN
  did nothing from standby. Read power state from
  `http://<tv>:8001/api/v2/` (`"PowerState":"on"`).
- **The network remote** (ports 8001/8002) never answered on Archive
  Watch's set, even with IP Remote on. Do not spend time on it; drive keys
  through the inspector.
- Without the inspector, the app is the instrument: a diagnostics overlay
  opened by a key sequence, hosted on the video stage, because an open
  `<dialog>` sits in the top layer above everything else.

To re-enter Developer Mode, open Apps and type 1 2 3 4 5. The developer
certificate is tied to the TV's DUID, so a second test set means
re-issuing it. Store and SDK details are in `docs/TV-PLATFORMS.md` and
`docs/store/tizen-submission.md`.

---

## Web

```bash
python3 tools/web_run.py --only home,search
python3 tools/web_run.py --base https://example.com     # a deployed site, on purpose
```

`web_run.py` captures every route at 375px and 1440px, because a layout
that is fine wide and clipped narrow is the failure the density rule
exists to catch. It defaults to `WEB_URL` (your local server) and deletes
each target file before the shot. The browser is `tools/agentweb.py`, which
also drives one page from the command line when a flow needs input:

```bash
python3 tools/agentweb.py install                    # once per Mac: Chrome for Testing
python3 tools/agentweb.py http://127.0.0.1:8080/ size:375x812 wait:Home click:'#join' shot:joined.png
```

- **Never run the owner's Chrome, even headless.** macOS counts a headless copy
  as a second running Google Chrome. One left behind on 2026-12-21 is the likely
  reason the owner could not open theirs.
- **Two agent browsers at a time**, and none while the Mac is loaded: the script
  waits for a `mac-browser` lease and exits 75 when it gets none. That is a skip,
  not a pass.
- **It is offline on a Mac with LuLu until the owner allows it.** Chrome contacts
  Google even for a local page, and LuLu's alert took the owner's focus
  (2026-12-22). They run `agentweb.py allow-network` themselves, once per installed version. Until then a
  page's outside fonts and data do not load either.

- **It waits for the page, not a clock.** Chrome is driven over CDP: a
  fresh profile, `--remote-debugging-port=0`, the viewport set with
  `Emulation.setDeviceMetricsOverride` (headless Chrome floors its window
  near 500 px, so `--window-size=375` was never 375), then a poll of
  `document.body.innerText` until the route's `ready` regex matches, then
  `Page.captureScreenshot`. The old `--virtual-time-budget --screenshot`
  shot when virtual time ran out, sometimes before the data fetch finished
  (Ear Drama, 2026-10-23: three of five loads of one route rendered).
- **`ready` is text only the rendered route has.** A tab label is on every
  page, so waiting for one shoots the empty shell.
- **Blind is red, not silent.** A route that never shows its `ready` text
  is shot anyway at 20 s and graded `<route>.ready` FAIL, "timed out
  waiting". `report.json` records `ready_ms` per route and viewport.
- **A server that drops requests is graded too.** `<route>.loads_complete`
  fails when a same-origin request dies in the network layer:
  `python3 -m http.server` (listen backlog 5) resets connections when a page
  opens many scripts at once, and the app boots half-loaded.
  `tools/devserve.py` uses a backlog of 128.

---

## Windows

There is no free Windows VM, and the development machine is an arm64 Mac.
Two rigs cover that, and both are needed.

1. **Headless Skia on the Mac.** `Avalonia.Headless` renders the real
   interface to PNG in-process on any OS. That is what makes a $0 pipeline
   real.
2. **`windows-latest` CI is the actual box.** Mica, window chrome, DPAPI,
   Win32 interop and native media libraries are Windows-only. Gate on CI,
   and capture the pictures on Windows. The full doctrine is in
   `docs/windows/WINDOWS-PLAYBOOK.md`.

A real Windows machine on the network speeds up iteration. CI stays the
gate.

```bash
export APP_WIN_HOST=user@<host>        # key auth only; APP_WIN_KEY defaults to ~/.ssh/app_win
python3 tools/winbox.py --keygen
python3 tools/winbox.py --check
python3 tools/winbox.py --deploy       # publish self-contained on the Mac, copy it over
python3 tools/winbox.py --shot out.png
python3 tools/win_run.py --only home,library
```

- **SSH lands in session 0,** the services session: a phantom 1024x768
  desktop, `MainWindowHandle == 0`, and nothing you launch appears on the
  real screen. `winbox.py` launches through a scheduled task with an
  `Interactive` principal, which runs in the signed-in person's session.
- **The app is self-contained,** so the box needs no .NET SDK. The Windows
  machine is a device, not a build server.
- **A dark frame is a measurement,** reported as percent black and mean
  luma, never as "the screen was off."
- **`CopyPixels` returns each bitmap's native format.** A captured frame is
  RGBA, a decoded PNG is BGRA. Normalize both through one decode path, or
  the visual gate reports drift that does not exist.
- **On a person's own PC, capture one app's window, never the desktop.**
  `tools/win-window/winwin.py` (ten commands: `check`, `list`, `shot`,
  `names`, `press`, `click`, `move`, `type`, `tree`, `open`; `793dfb877`,
  December 11, 2026) reads only the pixels of a window owned by the named process
  (`PrintWindow` with `PW_RENDERFULLCONTENT`, which draws that window alone
  even when covered, and measured working on a locked session), and presses
  controls through UI Automation by name inside that process's windows. A
  desktop capture once caught the owner's mail (December 10, 2026). A blank
  window capture exits 1. A window wider than the display is cut at its edge.
  `check` exits 2 when the session is locked; a locked session still draws
  the app's window and takes UI Automation, and unlocking needs a password
  this tool never handles. `click`, `move`, and `type` post to the deepest
  child window, so a web panel inside an app takes them, and they choose the
  browser render window, not its overlay. `tree` prints the element tree.
- **Send PowerShell on standard input.** The OpenSSH shell on Windows is cmd,
  which cuts a command line at 8,191 characters; a longer `-EncodedCommand`
  ran nothing and reported nothing. `powershell -Command -` with the script
  on stdin has no such limit.

---

## Video-call apps (Meet, Zoom)

Two tabs are not a call. Anything that crosses a panel and a stage, or that a
second person sees, is proved only in a real call with separate people, so
the bench runs the call itself. The agent drives it and reads the evidence;
the owner's own check of a real call stays the final test
(`AGENTS.md`: the agent is never the tester).

**A Zoom meeting on three devices** (`tools/zoom-test/zoom-meeting.sh`, see its
README; environment: `WIN_HOST`, `WIN_KEY`, `GUEST_NAME`, `APP_NAME`):

1. Build the Mac helpers once, give Terminal-run tools Accessibility, and
   confirm the Windows PC answers `winwin.py check`.
2. `zoom-meeting.sh host`: the Mac starts a meeting muted, driven through
   Accessibility without raising Zoom, and prints the number and passcode.
3. `zoom-meeting.sh pc`: the Windows PC follows a `zoommtg://` link as a
   signed-out guest, the Mac admits it from the Waiting room, and mutes it.
   `full` maximizes the guest's window, because layout is judged at the size
   a real attendee has.
4. The iPad joins through its own Join dialog by `hsd`; press "No audio"
   before Join.
5. Open the app in the host's panel (`app` prints where to click), run the
   session, and read each device with a window-only capture: `see.sh` on the
   Mac, `winwin.py shot` on the PC, `hsd shot` on the iPad.
6. `zoom-meeting.sh end`, then look at the screen. Quit Zoom on the PC and
   the iPad (`QUIT_PC=1`; `devicectl` terminate on the iPad).

**Rules, each paid for:**

- **No audio on any device.** Test meetings fed back on the owner's Mac. The
  host starts muted and mutes each guest on entry.
- **A free Basic host's meeting ends at 40 minutes,** then Zoom enforces a
  wait before the next one (8 minutes was measured). Keep each test under 35.
- **Click and screenshot in one batch.** Zoom's pop-up menus close when a
  separate screenshot hides the other apps. The first click after Zoom
  regains focus is swallowed, so click twice on what matters.
- **`end` must say when it did not end.** It once printed "ended" while the
  meeting ran on. The toolbar End, then End meeting for all, is the reliable
  path; leave a breakout room first.
- **Windows only, never displays.** A display capture once caught an
  applicant's data and a desktop capture caught a mail window.
- **Never an account that belongs to someone else's organization,** and never
  change its settings. A free Basic account of your own develops and tests a
  Zoom app. A guest PC joins signed out because one account cannot sit on two
  computers.
- **Test data hygiene.** A session resumes where it stopped, so clear test
  rows after a rehearsal. A run record the app autosaves into a Drive session
  file stays in that file: use a copy of the session for tests.
- **Gallery and review frames:** read every frame and run `tesseract` over it
  for words that must not appear (the other platform's name, test text);
  choose warm, uncontroversial teaching content.

**A Meet call** needs separate Chrome profiles signed in as different
Google accounts (leader, guest learner), and a guest uses "Join here too",
never "Switch here". Claude in Chrome cannot see Meet's cross-site frames:
`tools/meet-addon-diag.sh` has each frame report to your own Worker for one
call. Meet caches a panel's pages for about ten minutes after a push and keeps
the old frame until the activity ends, so bump `?v=` and rejoin. Skills:
`google-meet-addon`, `zoom-apps`, `live-learning-sessions`; platform pages:
`docs/platforms/google-meet.md`, `docs/platforms/zoom.md`.

---

## Media and playback

`docs/MEDIA-PLAYBACK.md` holds the streaming doctrine. The instruments:

- **Ship gates run under adverse conditions:** a Release build and a
  throttled network. `python3 tools/throttled_range_server.py --port 8899
  --mbps 10 --dir <folder>` serves a local copy at 10 Mbps. Python's stock
  `http.server` ignores Range requests and feeds players garbage.
- **Judge a broadcast from the server's recording, not the app's report.**
  Record, then `ffprobe` the streams and pull a frame to look at. Run
  `ffmpeg -i rec.mp4 -af volumedetect -f null -` without `-v error`,
  because `volumedetect` prints at info level and `-v error` hides the
  answer.
- **Choose test content by measured audio.** A silent film cannot tell you
  whether audio works, and a metadata flag is not a measurement.
- **Measure A/V sync with a marker:** a flash plus a tone, the median of
  about 20 pairings, after first confirming the recording is the content
  you meant.
- **Verify with the strict consumer.** Real AVFoundation on a macOS runner
  catches what a lenient byte probe passes.
- **Diff your publisher against a reference** through a tiny recording
  proxy.
- **Encode with the shipped code of one platform and decode with another's**
  (shipped Swift, shipped JavaScript). Verify an encoder against an
  independent reference, never against itself, and decode the rendered
  screenshot.

Start with the platform your people use most.

## Lessons from CentMemo's bench (2026-11-21)

- **XCUITest on a device that never ran UI tests** fails with "Timed out
  while enabling automation mode" until a person unlocks it and turns on
  Settings > Developer > Enable UI Automation. One retry, then hand it to
  the owner; the OCR glass tier still runs meanwhile.
- **An unanswered permission prompt outlives the run.** If a test ends while
  a system prompt (Photos) is up, iOS shows it again at the next launch,
  before the app asks for anything, so a later "prompt too early" failure
  can be the leftover. Answer prompts in the test that causes them, and on
  the owner's phone answer with the least privilege ("Don't Allow").
- **Never place a caret by tapping text.** A tap put the caret at the start
  or mid-text, so backspaces deleted nothing and leftover test data grew.
  Select (`tap(withNumberOfTaps: 3, numberOfTouches: 1)` on the element),
  then delete. `XCUICoordinate` has no multi-tap.
- **The floating tab bar takes taps** in the bottom ~80 pt, over form
  content too. A SwiftUI `Form` renders lazily: swipe its collection view,
  not the app, until the element exists.
- **A test that fails mid-way leaves data**, and a test target that fails to
  compile makes the next run cover nothing while an old log still reads
  like a result. Check the server and the build log after any failure.
- **Headless Chrome `--window-size` has a floor near 500 px**, so a "375 px"
  screenshot taken that way shows false clipping. Measure phone widths with
  `Emulation.setDeviceMetricsOverride` over CDP. A hash-only navigation keeps
  the document, so an injected session needs a reload.
