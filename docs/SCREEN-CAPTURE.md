# A current picture of every screen

`fleet-plugin/scripts/shots.py` takes them, proves each one is the screen it says it is, and keeps one
current set for each app. No model runs in it. `roster.py` says which pictures are owed (Decision 076);
there is no second list.

**Built now:** the web at 375 and 1440 wide and TV web (pages, views, and dialogs), and Apple's native
screens: iPhone, iPad, and iPhone Duo in GitHub's simulators and on the bench's real ones, the Mac app on GitHub's Mac or on
this Mac; Android phones, tablets, and TVs (below); Apple TV and Roku on a bench one (below); and Windows (below). Watches
and the audit are not built: their screens are listed in an app's `owed` or `cannot`, and `status` says so.

## Use it

```bash
python3 SHOTS setup            # once: Pillow, and the private words it refuses
python3 SHOTS check            # every screen has a route, or says why not
python3 SHOTS run --lane web   # take what the code changed (also android, androidtv, roku)
python3 SHOTS devices          # everything owed, on every device attached here
python3 SHOTS status --why     # current, stale, refused, never; for each device
python3 SHOTS sheet "view ledger"
python3 SHOTS pull | publish
```

`SHOTS` is `fleet-plugin/scripts/shots.py` in the template, or the same path in the installed fleet
plugin. Run it in the app's folder. It takes pictures of what is committed, never of the working tree.

## Where the pictures are

The app's public repository, branch `screens`: `README.md` shows every picture by screen, and
`manifest.json` holds each one's commit, time, words, and last failed try. The branch is one commit with no
history, replaced by a push that names what it replaces. A refused push stops the run; it is never worked
around. A copy is in `~/.humanshaped/shots/<app>/`.

## Only what an app ships

`platforms` in `tools/shots.json` says what an app ships and what it does not, each with the reason. A
platform under `not_shipped` is not counted, captured, or published (`roster.py` reads it, so `status`, `grid.py`,
and the merge gate agree), even when its code is kept. `check` fails when a counted device is under neither.

```json
"platforms": {"ships": {"iPhone": "App Store, live 1.51"}, "not_shipped": {"Mac": "no macOS target"}}
```

A name is a device or its first words: `Android` covers phone, tablet, TV, and watch. Without `platforms`, the
count is guessed from the project.

## An app's `tools/shots.json`

`shots/routes.py` has the format. A `page X` opens its own path and a `view X` opens `app.web.views`, so
many routes are only the words to expect. Every route has an `expect` that only its own screen says.
`owed` may only shrink, and a new screen arrives with a route or a reason in `cannot`. A `cannot` for one shape
(`tvweb:view notes`) wins over that screen's wider `web` route.

- `app.web.stub`: a script that runs before the page's own, standing in for its server with invented data.
- `app.web.network`: `true` when the page needs public data or pictures. Otherwise the browser reaches only
  this computer.
- `app.web.block`: addresses a picture does without.

## Native Apple screens

`app.apple` in `tools/shots.json`:

```json
{"project": "App.xcodeproj", "scheme": "App", "id": "com.example.app", "prepare": "xcodegen generate",
 "fixtures": ["apple/Shots/Fixture.swift"], "never_built": ["the-real-server-host"]}
```

A route is `{"apple": {"door": {"APP_START_TAB": "library"}}, "expect": "Your shelf"}`, or `{"gallery": true}`
for a sheet no door reaches (`APP_SHOW`). `ios` and `mac` keys override `apple`. A web route may name `ua`,
the browser it pretends to be.

The capture build is another app. It is built with `APP_ID_SUFFIX=.shots` and the `SHOTS` condition, and:

- the project appends `$(APP_ID_SUFFIX)` to every bundle id;
- under `SHOTS` the app holds no address of its real server, answers every request from invented data,
  reads and writes no keychain, and honors `APP_NOW`, `APP_LANDSCAPE`, `APP_SIGNED_OUT`, and `APP_SHOW`;
- the engine writes `UIRequiresFullScreen~ipad` into the built app, or an iPad never turns sideways (the build setting for
  it reaches only a project that generates its Info.plist). Never the plain key: an open Duo would box a portrait-only app;
- the engine reads the built product first, and refuses it when its id does not end in `.shots`, when it
  holds a word of `never_built`, or when it is signed with an entitlement that reaches a person's data.

A `mac` key inside `app.apple` names what the Mac app has of its own, and counts over the app's for that lane:
`"mac": {"scheme": "App Mac", "product": "App"}`. `ios`, `sim`, and `tvos` work the same way. When a build or a
machine fails, `status` says why the lane did not open, until that lane takes a picture again.

`never_built` is required. A file named in `fixtures` changes every native picture's key.

**The open iPhone Duo.** Only XCUITest can move a simulator's hinge (`XCUIDevice.shared.hinge`, Xcode 27.3 and
an iOS 27.3 runtime; an older runtime answers "unsupported on this device"). The engine downloads that runtime when the
image lacks it, runs `shots/hinge` to set the angle, and then takes the pictures as for any device: the hinge stays put
after the test, until a reboot. `simctl io screenshot` needs `--display=3` for the inner screen (2853 by 2007) and
`--display=1` for the outer one. Regenerate `Hinge.xcodeproj` with `xcodegen` after a change to its `project.yml`.

**Who takes them.** `reusable-shots.yml` takes what is owed on a push and once a day, on Macs asked for
only when something is owed. `mac-runner` never takes these jobs on the owner's Mac: the app's own `shots.yml`
says `simulator` outside a comment (`env: NATIVE_PICTURES: simulator`). A lane that will not open (no simulator, a build error) uses up no screen's try; after 3 times on one
commit it is left until the code changes.

**Many machines, one list.** GitHub never starts about half of the Mac jobs it is given, and each waits 15 minutes
first. So a Mac job here never waits for another Mac job, and none has pictures only it can take. `shots.py work
--worker 2/5` takes its own part of the list, publishes, reads what the others published, and goes on with what they
left, from the far end. Keep it so: a job for each device loses that device whenever its Mac does not come. At
most four Macs are asked for: GitHub gives an account five at once, and one it has not started holds a place too, so a
fifth would leave every other app's build waiting. Android emulators share a list the same way (`--lane android`), on up
to six Linux machines for each lane, which come at once.

Each Mac stays with its device while anything is owed there: on one Mac the first simulator took 3 minutes to start, and a
second one after it took 16. An iPad simulator does not start at all on a Mac that has run another device (four Macs of two apps,
17 to 21 minutes each, Dec 30, 2026), so every fresh Mac takes the iPad first and a used one stops with the iPad still owed.
The last Mac asked for starts with the Mac app and the other devices, so an iPad that starts nowhere holds nothing else back.

**A missing Mac is not a failure.** GitHub gives up on a job 15 minutes after it asked for a Mac, and the run is then red,
whatever `continue-on-error` says. So after 13 minutes the workflow takes back each Mac job that has not started (`withdraw`): the run
ends `cancelled`, not failed, and the Macs that came go on. Each Mac that ends leaves its result, and `outcome` reads them
(`shots.py came`): one that came and failed turns the run red. `shots.py status --why` gives a missing Mac as the reason
its pictures are still owed.

**An unchanged picture.** The old file stays only when not one pixel of the new one differs by more than noise. A small
mark is less than half a percent of a screen, and a share of pixels once kept old pixels under new code.

**Two looks at a screen.** The first photographs it as soon as two frames match, and its words are read while the
next screen opens. One that lacks its words, or still moves, gets a second, patient look, which waits up to 25 seconds.
Both are judged by the same rules. A run ends by saying where its time went and how many screens an hour it kept;
read that line before changing anything for speed.

**A quiet Mac.** Spotlight and the hang reporter are among what keeps GitHub's Mac busy when a simulator starts. The lanes switch both off
there (`quiet`), and never on the owner's Mac. A simulator that stops answering is replaced, and its screens stay owed.
Two in a row end that machine's part.

**The bench.** `shots.py bench --install` asks every 30 minutes, from 9 AM to 9 PM Mountain, only while
`mac-runner` is on and the Mac has room. It does what `shots.py devices` does, for the test iPhone and iPad.
`~/.humanshaped/shots/bench.json` names the apps and may name more lanes:
`{"apps": ["owner/repo"], "devices": ["ios", "ipad", "mac", "android"]}`. It never takes the Duo. `--uninstall` removes it.

## Rules

- A picture is published only from the local web server or a capture build whose id ends in `.shots`, so
  a person's own data cannot reach it. Never publish a picture another way.
- A picture that fails a check is never kept: not in front, a script error, wrong shape, blank, an error
  message, words that are not the screen's, a twin of another screen, or a private word.
- Three failed tries for one version of a screen, an hour and then a day apart, and it is reported, not tried
  again until the code, the route, or the fixture changes.
- On GitHub, `reusable-shots.yml` checks a pull request and takes pictures on a push and once a day.
- Code only the capture build compiles skips screen review (Decision 079): `#if SHOTS` blocks and `src/shots/`. Guard the
  hook itself, the call as well as what it calls; an `#else` that ships anything is reviewed.
- **Desk devices first.** When this Mac is lent and a device for a workflow's shapes is reachable, starting that
  screenshot workflow by hand is denied (`scripts/shots_guard.py`), with the local command. Runs on `main` and on the
  timer are untouched.
- A merge reviews the branch's pictures (Decision 078). When this Mac has no room to take them, `gh workflow run shots.yml
  --ref BRANCH` takes them on GitHub and keeps them as the `shots-web` artifact; `gh run download` it into `$SHOTS_HOME`.
  It also takes the changed screens as the base branch draws them: two systems' fonts differ, so a merge compares only
  pictures one system drew (`shots.py before --base REF` does it here).
  Nothing is published from a branch.
- The same command takes a branch's Apple pictures: one Mac for each device (artifacts `shots-native-iPhone`, `-iPad`,
  `-Duo`, `-Mac`), holding only the screens the branch draws another way. Then `gh run download RUN -D DIR`, and in a
  checkout of that commit `shots.py add --from DIR/shots-native-iPad --from ...` files them beside the published set,
  where `merge.py` finds them. A Mac that GitHub never starts is taken back after 13 minutes, and
  `gh run rerun RUN --failed` asks again.
- A large change does not fit in one run. Each device's set is kept in the branch's Actions cache, so dispatching or rerunning
  adds to what earlier runs took, and the newest run's artifacts hold all of it. Each job ends by naming what is still missing
  (`shots.py left`). A failed screen waits an hour, then a day, and is given up after three tries. GitHub drops a cache nobody
  has read for seven days.

## The devices on this desk

One command, in a checkout of the app at the commit to picture (the default branch, so the pictures are published):

```bash
python3 SHOTS devices                     # iPhone, iPad, Mac, Apple TV, Android, Roku: whatever is attached and owed
python3 SHOTS lend duo --minutes 60       # only after the owner said the Duo is set down
python3 SHOTS devices --lane duo          # the Duo, only when named and lent
```

**One gate for every device** (`shots/benchrow.py`, the only code of the engine that reads the bench). Before a lane sends a
device anything, its row must pass. `never: true` or the role `owner-personal-never-touch` refuses it always, in the file in
force or in this Mac's own, under its name or another for the same serial or address. `use: app-only` passes only the Duo's
lane, and `owner-watches` only inside a loan (`shots.py lend duo --minutes 60`, 240 at most, `--end` takes it back); the
Mac's own row needs none. A job on the row that the lane's acts would disturb refuses it, and the reason names the job.

**In use now.** An Android phone with its screen on and an app in front that is not its launcher, or anything playing on an
Android device, a television, or the Roku, is left alone: "somebody is using it". iOS cannot be asked.

**A failure is told once, and for what it is.** `devices` gives each lane one of four results. `done`. `away`: locked,
leased, not lent, or not there, which uses up no try. `failed`: a build or a screen broke, and what was kept before it is
still published. `unsafe`: something of ours is still running or installed on a device, or it was not put back; it is printed
in capitals first and last. The command ends 0 when every lane is done or away, 1 for a failure, and 3 for unsafe. A build
that fails three times at one commit is not built again on that computer until the code changes. One run at a time takes an
app's pictures; a second is away. Pictures taken from a checkout that is ahead of the default branch are kept here and not
published.

- **Lanes.** `ios` (bench `iphone`), `ipad`, `duo`, and `mac`. The iPhone and iPad lanes ask `devicectl` themselves and read
  `~/.device-bench.json`, so an app needs none of the template's device tools for them. Only a row with the role `test`
  takes a capture build there.
- **The bench iPhone and iPad are turned from here** (`devicectl device orientation`, Xcode 27), so one pass gives both
  ways, and each is turned back to how it was found, also by the next run after one that died. A device that cannot say how
  it is turned is taken as it lies. The Duo is never turned.
- **A real device retakes a simulator's picture once,** on the iPhone, iPad, and Duo.
- **Tries are counted apart.** What a real device refuses is kept under `bench` in the manifest and takes none of the three
  tries a simulator has. Screens that can show another person are left to simulators before anything opens.
- **A real device's picture is covered before it is stored** (`shots/cover.py`). Who drew a line is decided by where it
  stands and how the build was made, never by looking for it in the app's code: a reader cuts, joins, and misreads words, and
  an app puts lines together while it runs, so that search hid the app's own words three times over (#215, #220).
  - **Always covered:** the status bar, and on the Duo its column at the top right, where the clock and what is playing stand.
    So is an email address, a phone number, or a street address the app does not hold, wherever it stands: a keyboard is the
    system's, and offers the owner's own.
  - **Where a banner comes** (`BANNER`, the top of a phone or tablet), a line stays when the app's words hold it, or a
    simulator's or a covered picture of the same screen does, where it stood lower. Any other is looked at again: other screens are opened, then this one twice, 8
    seconds apart. What left and came back with its screen is the app's. A message is gone by then, one sent again is gone by
    the third look, and one that stays until it is answered is on the other screens too. What cannot be told is covered.
  - **Everywhere else nothing is covered,** when the build is `invented`: the lane proved that it holds none of the real
    server's addresses (`never_built`), and a copy for a device or this Mac is signed with no right to anything of the owner's.
    Apple builds always are. An Android build is when its APK holds none of the addresses the app names for any platform, so
    name them. A Roku channel is when it says `no_people`, and what its viewer saved on that Roku (a playlist's name) then
    shows. Any other build is covered by what its lines say: names, handles, and text read with little confidence.

  The box is filled with the color at its edge and a bar stands for the line; nothing is blurred. The covered picture is read
  again, and it is deleted, with the frame, when it still holds any of that, when more than a quarter of its lines or a tenth
  of its area is covered, when the screen's own words are gone, or when its words stand on end (a screen that did not turn
  with its picture, whose clock is then up the side). Publishing takes only the file that was proven. A television's picture
  is still looked at by a person, and a Windows PC's names are still refused. `shots.py rescreen` covers the pictures stored
  before, and covers what a banner could be, because it cannot look again. When a change is judged, the boxes of either
  picture are painted on both, so a cover is never read as a change, and the sheet says how many lines are covered.
  Measured on 350 simulator pictures of five apps, which hold nobody's data, so that every cover is wrong (January 1, 2027):
  the search put 840 covers on 219 of them and would have refused 32. By place, no cover stands outside a banner's place.
  Then eight CentMemo screens were taken on the bench iPhone with no other picture to go by: all kept, and nothing covered but
  the status bar. Of 104 made-up messages drawn over real frames of the iPhone, iPad, and Duo, none could be read afterward.
- **The covers protect other people the owner knows, and nothing here refuses a picture only because something else is open
  on the device.** The owner, January 2, 2027: "Your job is to make sure that the privacy of other people I know are not
  compromised... Other people put content online that I read and watch and use. None of that is private." So a video, a
  window, or a setting on the screen is not a reason to stop. The banner places and the email, phone, and address covers stay.
- **A picture taken again that looks the same** keeps its file and gets the new date, so a merge does not call it older than
  the code.
- **Labels are read apart** (`shots/reading.py`): a line is cut where two words are 0.6 of its height apart, and an empty line
  ends a block, so two labels side by side are not read as a name. A name is known only as whole words of the app's own, and
  an Android build's `assets/` and `res/raw/` count as the app's own, as an Apple build's data does. A name or a system word
  a real device refused is counted under `bench`, so GitHub's machines still take that screen.
- **The build** comes from `SHOTS_APP` (or `SHOTS_APP_IOS`, `SHOTS_APP_MAC`) when given. Otherwise, while `mac-runner
  status` says On, it is built here: a throwaway copy of HEAD under `~/.humanshaped/shots/build/APP/`, one build at a time
  through `mac/devlease.py build`, for a device and never a simulator, and proven as any other. The copy is marked
  `SHOTS_COPY=1`, for a `prepare` script that refuses to rewrite a person's checkout. Android is built the same way. When
  the Mac is not lent, an app GitHub made is needed, as before.
- **The Mac app** is opened behind what the owner is doing (`open -g`), photographed by its window's id, never the screen or
  a region, and quit after each screen. A window needs no loan of the Mac (building does), and a copy of the build that a
  killed run left open is stopped first.
- **The Mac build runs in a sandbox.** Before it is opened here it is signed with two entitlements and no more,
  `com.apple.security.app-sandbox` and `com.apple.security.network.client`, so it cannot read or write the owner's files.
  Extensions and login items are removed, and a build without the sandbox is refused. It is signed with the team's Apple
  Development identity when this Mac has one, so its own folder (`~/Library/Containers/<id>.shots`) stays its own from one
  run to the next. The lane asks macOS whether it may record the screen without prompting, and is away when it may not. A
  capture build that comes to the front is stopped, and no more screens are opened.
  **Where an outbound firewall asks about a new app, a build is opened with the network only under a standing Allow.** LuLu
  keeps a rule for a certificate-signed app under `<signing id>:<certificate name>`, not its path or its code
  (`Rule.generateKey` in objective-see/LuLu 4.6.0), so one Allow lasts through every rebuild signed with this Mac's Apple
  Development identity and the id `<app id>.shots`. The lane reads `/Library/Objective-See/LuLu/rules.plist` and never writes
  it. With no such rule it takes nothing and says so. **Once for each app:** in its folder,
  `shots.py mac-approve --minutes 10` opens the build behind everything, the owner clicks Allow in the alert, and the command
  ends when the rule is there. Little Snitch's rules cannot be read, so under it nothing is opened. An app whose Mac screens
  need no network may say `"mac_offline": true` under `app.apple`: its build then gets none. `mac-approve` opens the
  build with a screen's own door; when no alert comes up, the app connects to nothing and this is what it needs.

**The iPhone Duo is the owner's own phone.** Its row is `use: app-only` with an `apps` list, and only the owner changes it.

- The capture build's own id, ending `.shots`, must be in that list. Listing the app's id does not allow it.
- **Only inside a loan.** `shots.py lend duo --minutes 60`, run only after the owner said the phone is set down; 240 minutes
  at most, `--end` takes it back. The lane checks it before it opens and before every screen.
- The lane asks the phone for these only: install, open our build, screenshot the lit display, list processes, list
  displays, stop our own processes, remove our own build, and ask whether that one id is still there.
- **Our copy is removed after every run,** and the phone is asked whether it is gone. It is signed as `<Name>-shots.app`, so
  its processes are told from the owner's app of the same name.
- Only the pose the phone is in can be taken, since the hinge cannot be set from here. The other is left owed.
- A frame is kept only while our process is still running, the phone has not turned, folded, or gone dark, and the screen's
  own words are on it. Otherwise the frame is deleted and the run ends. A frame with the screen's words and a name the app
  does not know is deleted, and the run goes on. A run that ended on a screen is tried again with the others first.
- iOS cannot say which app is in front. A notification or another app over ours can only be caught by its words, so take
  the Duo when it is set down and not in use. A text field brings up the keyboard, whose suggestions are the owner's.

## A picture is of the build it says

- **Every build carries its commit.** The engine writes it when it builds: `ShotsCommit` in an app's `Info.plist`, and
  `NAME.commit` beside an APK or `.exe`, bound to its bytes. A lane reads it before it opens anything and refuses a build
  with none, or one whose code differs from the checkout's (`shots/built.py`), and no try is used up. So a `SHOTS_APP`
  left over from an earlier commit takes no pictures. The row's `commit` is the build's.
- **One set, many sessions.** A save writes only what that run changed, over the manifest as it is then. A picture and its
  row are written under one lock, and the row holds the file's hash: a file that is not its row's is stale. Before this,
  a `pull` during a long run left new rows beside old files (January 1, 2027: 117 in Tidbits, 12 in CentMemo).

## Apple TV

`shots.py run --lane tvos` takes them on a bench Apple TV (`atv`, or `SHOTS_TV`) from the capture build GitHub made
(artifact `shots-tvos`): `gh run download RUN -n shots-tvos`, `ditto -x -k capture-tv.zip DIR`, then `SHOTS_APP=DIR/App.app`.
This Mac signs it with a tvOS wildcard development profile that lists the television (App Store Connect,
`TVOS_APP_DEVELOPMENT` on the `*` id; the iOS wildcard profile does not cover tvOS). The app needs `tools/bench.py`,
`tools/apple_device.py`, `tools/app_config.py`, and `tools/devlease.py`.

A television is in somebody's house. The lane takes its lease, leaves one alone that is playing something or does not say
whether it is on, stops when someone turns it off, and at the end closes and removes the capture build and turns off a set
it woke. Screens are asked for in dark. It is a real device, so the rules under "What a real device may photograph" hold:
a screen the app draws itself, with invented data, says `"real": true` in its `tvos` route.

**Look at every television picture before it is published.** Nothing on tvOS says which app is in front, and on the first
run (Dec 31, 2026) two kept pictures were the home screen and seven had a microphone dialog over the right words. A picture
of a television is published only after `shots.py looked SCREEN`; `publish` drops the rest. A dialog's words now refuse the
picture and end the run. A screen that asks for a permission in the capture build is a fault in the capture build.

## Android

`shots.py run --lane android` (phone, sideways, and the same phone made a tablet) and `--lane androidtv`, from
`app.android` in `tools/shots.json`:

```json
{"id": "com.example.app.shots", "build": "assembleShots", "gallery": "com.example.app.shots.GalleryActivity",
 "extras": {"app_mute": true}, "never_built": ["the-real-server-host"]}
```

A route is `{"android": {"door": {"app_start_tab": "library"}}, "expect": "Your shelf"}` (each door an intent
extra), or `{"android": {"gallery": "SettingsSheet"}}` (`am start` of the gallery with `APP_SHOW`). `androidtv`
keys are for the TV.

- A project outside `android/` says where it is: `"folder": "android-agent"`. An activity that draws with
  `setContentView`, not Compose, is a screen under its class's name.
- The capture build is told no, before it first runs, to local network, notifications, camera, and microphone. No other
  package is touched. One limit, seen on a Pixel 8a with Android 17 (Dec 31, 2026): a build that targets Android 16 or
  older is granted `ACCESS_LOCAL_NETWORK` by the system, and `pm revoke` leaves it granted. Such a build is shown no
  local network prompt, and can still reach the network it is on.
- The capture build is another app: its id ends in `.shots`, read from the APK before it is installed. Without
  `build`, the debug build is made with that ending added; no code change is needed. A `shots` build type and
  `src/shots/` are needed only for a gallery.
- It is built on GitHub (`reusable-shots-android.yml`, artifact `shots-apk`). The bench lane fetches the APK
  made for the same `android/` folder. Nothing is built on the owner's Mac.
- On the bench (`pixel`, then `androidtv` or `firetv` in `~/.device-bench.json`), the device is leased, written
  down as found, changed (demo mode, size, rotation, volume off, no heads-up notices), and put back; the
  capture build is removed. A run that dies is undone by the next one. A device that is held, locked, or away
  is a skip and uses up no try.
- On GitHub the daily run, or one started by hand, takes what is still owed in Linux emulators.
- A bench device with an accessibility service on is doing a job, and the lane takes nothing on it
  (`docs/DEVICE-HARNESSES.md`, Android phone).
- Words come from `uiautomator`, only from the capture build's own nodes. A screen that never rests (video) is
  read from the picture, on the Mac only.

## Roku

`shots.py run --lane roku`, on this Mac, with the bench `roku` (no GitHub machine has one). The lane builds the channel from
HEAD with " (shots)" after its title, sideloads it on the developer slot, opens each screen with a deep link after a cold
start, reads the words with the Mac's Vision, and leaves the player on its home screen. The developer password comes from
`ROKU_DEV_PASS`, or the Keychain (`security add-generic-password -U -s roku-dev -a rokudev -w`, which asks for it once;
`security` then reads it without a prompt). Control by mobile apps must be Permissive. In `tools/shots.json`:

```json
"roku": {"first": {"contentId": "selftest:mute"}, "ready": "Popular", "extras": [["shared/words.json", "data/words.json"]],
         "no_people": "no sign-in and no account; its data is the public catalog"}
```

A route is `{"roku": {"door": {"contentId": "go:search"}, "expect": "Or start here", "keys": ["Play"]}}`. `first` is opened
with every launch, before the door: a mute belongs there, so a player screen makes no sound. The channel must take deep
links while it runs (`roInput`). The video plane is always black in a Roku screenshot, so a playing film shows only what the
channel draws over it. A real device's picture leaves names that are not in the app's code to a simulator, and there is no
Roku simulator: `no_people` says why the channel can show nobody else, and only then are its names kept. Never write it for
a channel with a sign-in.

## Windows

`shots.py run --lane windows`, from `app.windows` in `tools/shots.json`:

```json
{"project": "windows/App/App.csproj", "exe": "App.exe", "id": "App.shots", "props": ["-p:Shots=true"],
 "env": {"APP_SKIP_ONBOARD": "1"}, "never_built": ["the-real-server-host"], "fixtures": ["windows/App.Core/ShotsData.cs"]}
```

A route is `{"windows": {"door": {"APP_TAB": "library"}, "do": ["press:Join"], "window": "Projector"}, "expect": "Your shelf"}`:
each door an environment variable, each `do` a control pressed by the start of its name, `window` for a screen with a window of
its own. `shots/windows.ps1` photographs that window alone (`PrintWindow`) and reads its words through UI Automation.

- The capture build is the app published with `props`. Under it, the app keeps its data in a folder named `id` (it ends in
  `.shots`), holds no address of its real server, and answers every request from invented data. The lane reads the build and
  refuses one that holds a `never_built` word or does not name that folder.
- **On GitHub** a workflow calls `reusable-shots-windows.yml`; the machine is made for the job.
- **On a PC of the bench**, from the Mac: `WIN_HOST` and `WIN_KEY`, or `ssh` and `key` on `windows` in
  `~/.device-bench.json`; a PC named by `WIN_HOST` needs a row too. It is a person's PC, so it is leased, screened like any real device, and left as it was found: the
  lane's process, scheduled task, folder, and capture data are removed. It works while the PC is locked. The PC needs no .NET;
  the Mac publishes the build, or `SHOTS_WINDOWS_BUILD` names one already published.

## What a real device may photograph

A published bench picture showed an owner's contacts in the system share sheet. The owner's own information may show;
other people's may not. So a bench lane takes only the app's own screens, from the capture build and its invented data:

- A screen whose name says it can show someone else (share, picker, contact, message, mail, notification, account,
  profile, feed, chat, import, photo, and the like) is left to GitHub's simulators. A route's `"real": true` or `false`
  decides over the name: true for a sheet the app draws itself, false for a screen with other people's content.
- A screen whose own declaration puts a system sheet up (share, document or contact picker, Safari, mail, print) is left
  to simulators, whatever it is named and whatever its route says.
- A picture with a word only the system writes, or a name that is nowhere in the app's code, invented data (its fixtures,
  `Shots/` folders, and `#if SHOTS` files), and the data the capture build ships, is refused. Dates are not names.
- A system prompt's picture is deleted, and the bench iPhone takes no more; the capture build is removed, which takes the
  prompt down.
- The words read off a refused screen are not kept in `manifest.json`, and publishing cuts them from reasons already there.
- On Android the window in front must be the app's, with no keyboard and no other app's window.
- Publishing drops a real device's picture that was not screened.

iOS gives no way to ask what else is on the screen, so there the name, the words, and the route are the whole check. A
lane that is neither a bench lane nor made for the run takes nothing. The Mac here is a bench lane: one window, screened.
