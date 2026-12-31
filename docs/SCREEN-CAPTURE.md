# A current picture of every screen

`fleet-plugin/scripts/shots.py` takes them, proves each one is the screen it says it is, and keeps one
current set for each app. No model runs in it. `roster.py` says which pictures are owed (Decision 076);
there is no second list.

**Built now:** the web at 375 and 1440 wide and TV web (pages, views, and dialogs), and Apple's native
screens: iPhone, iPad, and iPhone Duo in GitHub's simulators, the Mac app on GitHub's Mac, and a bench
iPhone. Android, Apple TV, watches, Roku, Windows, and the audit are not built: their screens are listed in
an app's `owed` or `cannot`, and `status` says so.

## Use it

```bash
python3 SHOTS setup            # once: Pillow, and the private words it refuses
python3 SHOTS check            # every screen has a route, or says why not
python3 SHOTS run --lane web   # take what the code changed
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
- the engine reads the built product first, and refuses it when its id does not end in `.shots`, when it
  holds a word of `never_built`, or when it is signed with an entitlement that reaches a person's data.

`never_built` is required. A file named in `fixtures` changes every native picture's key.

**Who takes them.** `reusable-shots.yml` takes what is owed on a push and once a day, in Mac jobs that
start only when something is owed: one builds the capture build, one job for each device (more for a device
that owes over 20 screens) opens it in a simulator, up to four side by side, and one takes the Mac's. Each
publishes its own, and each line of the log ends with the seconds it took. The open
iPhone Duo has no lane: GitHub's simulator cannot move its hinge, so those pairs say so. The app's own `shots.yml` says `simulator` outside a comment
(`env: NATIVE_PICTURES: simulator`), so `mac-runner` never takes that job on the owner's Mac. A lane that
will not open (no simulator, a build error) uses up no screen's try; after 3 times on one commit it is left
until the code changes.

**The bench.** `shots.py bench --install` asks every 30 minutes, from 9 AM to 9 PM Mountain, only while
`mac-runner` is on and the Mac has room. It retakes iPhone pictures that came from a simulator, on the
test iPhone under its lease, from the capture build GitHub made. `~/.humanshaped/shots/bench.json` names
the apps: `{"apps": ["owner/repo"], "device": "iphone"}`. `--uninstall` removes it.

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
- A merge reviews the branch's pictures (Decision 078). When this Mac has no room to take them, `gh workflow run shots.yml
  --ref BRANCH` takes them on GitHub and keeps them as the `shots-web` artifact; `gh run download` it into `$SHOTS_HOME`.
  It also takes the changed screens as the base branch draws them: two systems' fonts differ, so a merge compares only
  pictures one system drew (`shots.py before --base REF` does it here).
  Nothing is published from a branch.
