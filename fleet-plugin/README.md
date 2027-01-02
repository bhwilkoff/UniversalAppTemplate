# Fleet

What has to happen the same way in every repository on a machine. Installed once, at user scope:

```
claude plugin marketplace add bhwilkoff/universal-app-skills#v1
claude plugin install fleet@universal-app-skills
```

The first line is needed once on a machine that has never added the marketplace; without it the install says no marketplace by that name has been added. A copy of the template already names it in `.claude/settings.json`.

| Piece | What it does |
|---|---|
| One dispatcher (`scripts/run.py`) | `hooks/hooks.json` names only `run.py`, which runs the newest installed copy's `hooks/table.json`, so a session opened days ago runs the guards installed since. A new guard is a row in `table.json`. A row that cannot be run, a table with no guard, a guard that will not load or raises, and a broken `models.json` are logged and answered by the copy the session loaded; a copy whose `common.py` will not compile hands over to one that does. Agents' instructions still load at session start: the first line says when they are old |
| Publishing (`scripts/fresh.py`) | A merge of a change to the plugin or the skills starts the marketplace's sync, waits, and updates every install on this machine. Each session start syncs in the background. A device is not taken or addressed while a merged guard is known to be missing here (`lease.py take` publishes first): the guard asks for a command that addresses a device or runs a harness script, and `devlease.py` `hold()` asks for every runner, however it was started |
| Stale guard | Denies an old copy of a shared device tool, however its path or `python -c` import is written (`shared.json`, from `tools/shared_hashes.py`; `fresh.py tools <repository>` replaces them), a template branch without main's last change to them, and running a script from an older cached version of the plugin (reading or removing one is allowed) |
| Session brief (`SessionStart`) | Fetches, fast-forwards a clean checkout (new sessions only, and only with no other session in the folder), and says who else is here (including sessions Claude Code records that started before the plugin), what is leased, and what is next. `/fleet:brief` runs it again |
| `/fleet:new` | Makes your own fleet: a public repository holding your data, and its page (`kit/new_fleet.py`, which also runs without Claude) |
| `/fleet:runner`, `mac-runner on`, `off`, `status` | Lends this Mac to your own GitHub compile jobs, one at a time. See "The Mac as a runner" |
| `/fleet:upstream` | Opens a template pull request for a lesson learned in an app, and leaves the app's copy alone |
| `fleet:builder`, `fleet:device`, `fleet:reviewer`, `fleet:designer`, `fleet:debugger`, `fleet:deep`, `fleet:logs`, `fleet:test-judge` | Agents with a fixed model and effort |
| Skill guard | Names the skills a piece of work needs (`routes.json`) when a prompt arrives and when an agent starts, and refuses a first write to a file whose skill is not loaded, once (a long write goes through and is told). `merge.py` checks that somebody loaded them. An app's own rows go in its `.claude/skill-routes.json` |
| Model guard | Denies an agent launch that names no model, a model other than the one a fleet agent fixes, Opus on any agent but `fleet:designer` and `fleet:debugger`, a fork from a costly session, one Fable too many, and a launch from inside a Fable agent. A fleet agent running on a costlier model than its definition is stopped, and a message that starts a stopped Opus or Fable agent again is held to the limit. A builder or general agent names its job in a `Job:` line (a plan may be in another repository or on a branch nobody has checked out: `repo/path`, `branch:path`, or a commit; only what follows `tried` is a failed fix; the owner's words count from three when the line names the owner), a building model is not asked for a design, a message and a Workflow script are held to the same rules, and an agent found running on a model its job does not allow is stopped at its first tool call |
| Model report (`scripts/models.py`) | Each agent that stops leaves one row: its type, the model its replies came from, tokens, looks, refusals, and no words of its prompt. `report --days 7` shows price by agent and model, what waiting cost, every job on the wrong model (`--check` exits 1 for one on this version, and 2 when no job has run on it), and refusals passed unchanged; the session brief has one line of it. Builders, designers, debuggers, and device agents carry no connector tools |
| Decision check (`scripts/merge.py`) | A new or rewritten `DECISIONS.md` entry, or a new plan, merges only with the owner's quoted words beside "owner" and a date, or a commit an Opus or Fable model made: the model is read from this computer's transcripts, and from the co-author line where there are none |
| Designer guard | Keeps `fleet:designer` from building: it edits Markdown only, and does not push or merge |
| Device guard | Denies a command that addresses a bench device without a lease (`scripts/lease.py`), an `adb` that names no device, and any command that touches a device marked never. A device command, a harness script, or a `make` target that runs one waits for a merged guard that is not installed here; a GitHub that does not answer in 9 seconds counts as not answering. Where `mac_focus` is `"never"`, also applies `scripts/mac/focus_rules.py` |
| Wait guard | Denies a wait with no deadline: a loop that sleeps with no counter, clock, or `timeout`; any wait over two hours; and a dev server, `tail -f`, or `gh run watch` that nothing ends. The refusal gives the bounded form. It also allows only a few looks at GitHub in half an hour (3 for Sonnet, 1 for Opus and Fable, 10 for `fleet:logs`) and no wait over 280 seconds inside an agent, counting sleeps one after another, `land.py`, and the Monitor tool (a fixed number of steps that each do something, a background command, and text written to a file are no wait; a loop that only asks with `curl` or `git fetch` is). A `gh pr view` that asks the state is a look. A long loop around a program it does not know is let through and counted in the model report; `scripts/land.py` does the waiting, merges or quotes the failure, and wakes the session once |
| Screenshot guard | With this Mac lent and a desk device reachable, denies starting a screenshot workflow by hand, and gives the local command |
| Build guard | On a Mac somebody works on, denies `gradlew`, `gradle`, or `xcodebuild` that compiles or tests outside `scripts/mac/devlease.py build`, and hands back that command. A run on a real device is allowed unless the Mac is short or a build has the slot. Not seen: a build inside a Python script, or a shell script outside the temporary folders |
| Resource guard | Denies an agent launch while the Mac is in trouble: load over two per core, or almost no memory, swap, or disk left. The brief prints what this Mac and the GitHub API have left (the template's `docs/CI-FLEET.md`) |
| Leftovers, `/fleet:cleanup` | Writes down what each command leaves running, stops exactly that when the agent or session ends, and lists in the brief whatever else seems left. See "What sessions leave running" |
| Commit guard | In a repository with `tools/testproof.py`, denies a commit whose new tests have no card or cannot fail (the template's `docs/TESTING.md`) |
| Push guard | In a repository with `tools/preflight.json`, denies `git push` of a commit whose checks have not passed here and that is not parked, and says what to run (`docs/BEFORE-YOU-PUSH.md`) |
| Screens check | Records who changes screen code and who opens a picture. `merge.py` holds a change to a screen until someone other than its builder, with a design skill loaded, has opened a picture of it made after the change. A design audit that was asked for is sent back, twice at most, until it ends in a table of screens whose pictures were opened, and the person is shown the count. An audit of the whole app is also sent back while the grid has open pairs, and after that the person is told on every report that it is not finished |
| Grid, `scripts/grid.py` | Every screen on every device the app is for. The list comes from the committed code (`scripts/roster.py`: tabs, pages, sheets, popovers, dialogs, routes, widgets, and what extensions show; the devices from the project files, with the iPhone Duo open and closed), never from whoever audits. A pair passes when a picture of it, made since the code last changed it, has no plain layout fault, and newcomers knew what the screen is for. No picture is a failure. `merge.py` wants a fresh picture of each changed piece on each device it runs on, and holds a pull request only for what the change brought: `compare.py` shows each changed screen before and after to a reader that did not build it, and what was wrong before goes on the app's `docs/fix-list.json` (Decision 078). The ship guard holds a submission until what changed since the last version has passed, every screen has a current picture, and no finding is open. An audit is not finished until every pair has passed, and the session brief says how many are left. Only the owner's own words, in `Never on:` on the main branch, take a pair off, and they have to name the screen and the device. A list that cannot be read in 60 seconds holds the submission |
| Layout check, `scripts/layout.py` | Three readers that did not build the screen look at its picture for words and buttons against an edge, things cut off or covered, columns that do not line up, empty bands, and faint words, and a stronger model looks again at what they name. `purpose.py read` runs it. They judge two pages in `control/` first, one right and one broken, and when they get either wrong nothing they say counts. The first answers about a picture stand. About $0.05 for each picture at API prices |
| Purpose check, `scripts/purpose.py` | Shows a screen's picture to small-model readers who know what a newcomer knows: the app's one public line from the main branch, the device, and what was tapped to get there. They get no tools, no project, and no brief. Three say what the screen is mainly for. For each other thing, noticed or not, three new ones are given the goal in `docs/SCREENS.md` and say what they would tap. A goal that gives the answer away is refused, and one that readers failed cannot be reworded. A row with an On is asked about only on the platforms it names, and the code and the readers can both refuse that. `merge.py` holds a changed screen whose main job is not seen, that puts something rarely used above it, or where two of three would not find a thing. No finding asks for explaining text or a larger control. About $0.05 to $0.15 for each picture at API prices, and nothing for a picture already read |
| Screen pictures, `scripts/shots.py` | A current picture of every page and view on the web and TV web, on a public `screens` branch of each app, taken with invented data and no model. A route that shows the wrong words, a script error, a blank, or a private word is refused, and the last good picture stays, marked old. `docs/SCREEN-CAPTURE.md` |
| Merge guard | Denies `gh pr merge` and its REST call. `scripts/merge.py <number>` merges only when every check on the head commit has finished and passed, no "Held" comment stands, and the base branch is not red (`--fixes` names a workflow no pull request runs), and says why when it will not. A new or rewritten decision or plan waits for a designer's commit that nobody rewrote since, or the owner's dated words (three or more) |
| Ship guard, `/fleet:ship` | Denies a store submission or release until the owner has answered "Ship <version>" in the dialog `/fleet:ship` opens. One answer covers that version on every store. It does not cover a screen nobody saw: with a pair of the grid open, the question is not asked and the submission is denied. That includes `gh workflow run` of a workflow that submits or releases. Builds, TestFlight, Play's test tracks, `git`, and the rest of `gh` are never denied |

Machine facts stay on the machine, in no repository:

- `~/.humanshaped/fleet/config.json`: `fleet_checkout` (a folder with a `fleet.json`; `kit/tools/live.py` reads it for the brief's next work), `simulators: "never"`, `browser_sound: "muted"`, `mac_focus: "never"`, `limits: {"fable": 1, "opus": 3}`. Without the file, no machine rule applies and the brief shows the state file's current state. A file that cannot be read counts as all three rules and the default limits.
- `~/.device-bench.json`: the bench, in the format of the template's `tools/bench.py`. Add `"never": true` to a device agents must not touch. A repository's `tools/bench.json` counts too; rows that share a name, an alias (`"aliases"`), or an identifier are one device with one lease.
- A personal phone that is also a test device gets `"use": "app-only"`: under a lease (`lease.py take <name> --task '<what for>'`) it can only be installed to, have this app opened (`"apps"`, or `APPLE_BUNDLE_ID`), be screenshotted, and have the app stopped. The repository's own `tools/apple_device.py` keeps to the same list, so a script cannot reboot it either; a repository whose copy predates that rule is refused until it is updated. Give the row `"role": "owner-watches"` as well, so older tools do not treat it as a test device.
- A command must name its device in full. A variable, an adb transport number, or an id that is not on the bench is refused; add a device's other ids to its row as `"identifiers"`.

A fast-forward that has started is never stopped. If it outlasts the brief, the brief says "Still updating" and gives the command that waits for it. It is not started at all when the files go through a filter (Git LFS) or a partial clone does not have them.

Session leases follow `scripts/mac/devlease.py`, the same file as the template's `tools/devlease.py`: one lock, and a sleeping Mac does not free a device.

**Kill switch:** `touch ~/.humanshaped/fleet/guards-off` in your own terminal turns every guard off; remove the file to turn them on again. Agents are refused when they try to create it.

Guards can only deny or add context. A guard that crashes allows the call, logs one line to `~/.humanshaped/fleet/guard-errors.log`, and the next brief reports it.

A folder or script named through a variable is read when the command line or the session's environment sets it. When it cannot be read (a command's output, a variable only the shell knows), no guard judges another folder in its place, and each does what a mistake would cost:

| Guard | With what it cannot read |
|---|---|
| Ship | Refuses a submission whose app, workflow, or deciding input cannot be read: a store release cannot be taken back |
| Device | Refuses a device it cannot name, which may be the owner's phone |
| Merge | Reads the command both as written and with variables filled in; a number it cannot read changes nothing |
| Commit | Allows, and says what it did not check; CI is still the gate |
| Push | Allows; the repository's pre-push hook still runs the checks |
| Wait, skill | Allow what they cannot measure; a refusal would stop ordinary work |

Quoting that `shlex` cannot follow, such as a quote inside `$( )` inside quotes, is read anyway: each substitution on its own, and failing that the line split plainly.

## The Mac as a runner

```
python3 fleet-plugin/scripts/mac/mac_runner.py on    # once; it installs `mac-runner` in ~/.local/bin
mac-runner status       # on or off, and the setup `on` will keep
mac-runner on --reset   # forget the setup: all repositories that opt in, no queued GitHub jobs, no tests
mac-runner off          # no new job; a running one finishes
mac-runner off --now    # stop the running one and run it again on GitHub
```

"Runner on" and "runner off", said to Claude, mean these commands. It stays on through sleep and restarts (a launch agent that starts at login) until it is turned off. One job at a time, at low priority, with `xcodebuild -jobs 2`, and none while on battery, while a local build is running, or while the Mac is short of memory, swap, disk, or processor time. A job holds the same `mac-heavy` slot local builds take, so the two never run together.

**The setup is remembered.** A bare `mac-runner on` keeps the repositories named with `--repo` and the last `--hosted`, `--tests`, `--skip`, and `--first` choices. `--no-hosted` and `--no-tests` turn one off.

**Off also means no app builds before a push.** Where `mac-runner` has been set up, `tools/preflight.py` runs the checks marked `heavy` only while it is on. While it is off they are named as skipped, never recorded as passed, and GitHub builds them (`docs/BEFORE-YOU-PUSH.md`).

**Updating never stops a job.** `mac-runner on` leaves a live background program running; it picks up the new setup and code between jobs.

**Tests are off unless asked for**, and then only with `-destination platform=macOS`. With `--tests` a macOS test run opens the app (or its test host) on your screen, where it can take focus and play sound. `xcodebuild` has no option to run it in the background, and UI tests drive the real screen. A job has its own `HOME`, which holds no login keychain: a test that calls the Keychain raises a dialog on your screen and never returns. Tests keep their secrets in memory.

**What runs here:** unsigned compile jobs that opt in: `local: true` on `reusable-apple-runner.yml`, or a single device build through `reusable-apple-check.yml`. **What never does:** simulators, tests (they open the app), signing and store builds, anything that reads a secret, and software installs. The job's `PATH` refuses `simctl`, a simulator or named-device destination, `xcodebuild test`, `open`, `security`, `sudo`, and changing Homebrew. A script that calls a program by its full path gets past that, so the rule for what may opt in is the first protection.

**Queued GitHub jobs (`--hosted`).** GitHub may give a runner labeled `xcode-27` any queued job with that label, so one is offered only while every such job in the repository is acceptable: the owner's own run, from a workflow that reads no secret, uses no simulator, asks for no Python this Mac lacks and no more than two hours, and is not a store or release build. A job that still arrives wrongly is turned away before its first step and run again on GitHub. A job over two hours is sent to GitHub.

**Who reaches it:** the owner's own runs from the repository itself. The workflow condition, the repository setting that holds outside contributors' workflows for approval (`on` sets it), a label made for one run, and a job-started hook on the Mac each refuse the rest.

**Asleep or busy:** the Mac renews the repository variable `MAC_RUNNER_UNTIL` only while it has room. Without it a job goes straight to GitHub. With it, the job waits 90 seconds for this Mac to claim it, then goes to GitHub.

**An outbound firewall** (LuLu, Little Snitch) asks about the runner's programs the first time, and again after a runner update: `Runner.Listener`, `Runner.Worker`, and the `node` under `~/.mac-runner/work/job/`. Until they are allowed the runner cannot connect; it then stops offering the Mac and `status` says why. Jobs go to GitHub meanwhile.

**Jobs already sent here** are run again on GitHub when you turn it off, or when the Mac has been unfit for five minutes. A Mac that is asleep cannot do that: a job claimed just before the lid closed waits until the Mac wakes.

**This is not a sandbox.** A job runs as you, and can change `~/.mac-runner`. It gets a throwaway home folder and no token of yours in its environment, but it can read what your account can read. Lend the Mac only to repositories whose code and dependencies you trust.

Files and the log are in `~/.mac-runner/`. The runner is the official `actions/runner` release, checksum verified.

## What sessions leave running

Claude Code stops its own background tasks when it exits. A program a finished command left behind (`server &`) is not one of them, and used to run for days.

**Listed.** A process seems to be a session's when its environment holds the session's `CLAUDE_CODE_SESSION_ID` and `CLAUDE_PID`, when it is in the process group of a command the session ran, or when it is a child of one of those. That is enough to name it, and never enough to stop it.

**Stopped.** Only a process whose number, start time, and group were written down right after the command that left it. Its environment must also name that session. When macOS hides the environment (Chrome does this), the record is the only proof, and Apple's own programs are refused. Services that `launchd` runs are always refused. More than five at once stops nothing. Each signal checks all of this again, and the guards-off switch too. A session file that cannot be read means the session is still open.

Anything in a terminal, an installed app with a window, a shared daemon (adb, Gradle, tmux, databases), Git, and Claude is neither listed nor stopped. What a shared daemon runs is listed only.

**Tests.** `scripts/machine.py` is the only file here that can signal a leftover, and it refuses in any test. The tests use a made-up machine (`tests/fake_machine.py`), so breaking a rule on purpose reaches nothing. `tests/ci_real_stop.py` sends real signals to processes it started, on GitHub's throwaway runners only.

| When | What happens |
|---|---|
| A subagent starts | It is told, in three sentences, not to wait idle and to hand back "pending:" |
| A subagent finishes with something running | It is asked once, with a list. If it finishes again, processes written down as its own are stopped. A background task stays, because Claude Code will tell the agent when it ends |
| A turn ends with work listed for over an hour | The main session is told which, at 1, 2, 4, and 8 hours |
| Claude Code exits | A helper waits for it to be gone (30 seconds at most), then stops what it wrote down. `/clear` and `/resume` stop nothing |
| Claude Code crashed | The next brief lists what is left; `/fleet:cleanup` stops what is proven and names the rest |

`/fleet:cleanup` also removes worktrees under the temporary folders, in this repository and the ones beside it, when they are clean, merged (on the default branch, or the exact head of a merged pull request), not in use, and unchanged for an hour. Branches stay.

**What a hook cannot do.** A hook sees the list of background work when a turn or an agent ends (`background_tasks`: id, type, status, description). The list does not say how long an entry has been there or whether anything behind it is alive, and no hook output can clear an entry. No hook runs while a session sits idle. So the hook counts the hours itself and speaks up at the end of a turn; the main session must then look at the entry and stop it with TaskStop, or the owner with `/tasks`.

To keep something running on purpose after a session, give it to `launchd`. It is then nobody's leftover.

Not seen: a wait inside a Python or Node script, or in a shell script outside the temporary folders.

## The ship record

`/fleet:ship` asks one multiple-choice question that names the version. The answer is written to `~/.humanshaped/fleet/ship/` only when the main session asked it, not a `claude -p` run, the dialog did not time out, the wording was the guard's own, and the answer was exactly "Ship <version>".

This prevents accidents. It is not proof that the owner answered: an agent that sets out to fake it can.

- **Workflows are read by name and inputs:** `appstore-build*.yml`, `appstore-submit.yml`, `play-release.yml`, and `windows-store.yml`, with the defaults in the repository's own copy. One with another name, or started another way (`gh api`, a tag, `--json`), is not seen.
- **Hooks do not change mid-session.** If a settings file's `hooks` or `disableAllHooks` changes, the session keeps its current settings and the whole file takes effect in the next one. Claude Code shows no message when this happens. Other settings changes load as usual.

## Not covered

These are guard rails, not a sandbox. Agents started by a workflow script or a skill with `context: fork` do not go through the Agent tool: the skill guard's start and write hooks may still reach them, but no brief is matched. What a script does inside (a simulator it starts, a device it defaults to) is not seen, and an agent that sets out to get around a guard can.

## Tests

```
cd fleet-plugin/tests && python3 -m unittest
```

The brief's tests run the kit's own `live.py` on a made-up fleet.
