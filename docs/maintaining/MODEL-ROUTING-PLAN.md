# The right model every time: build plan

For `fleet:builder`. Decision 082 says why. Build it in four pull requests, in this order. Every path is in this repository.

The owner, January 1, 2027: "Check what we already have for tooling to choose the right model and then yes, continue to build
the tooling that will ALWAYS choose the right model for each task (neither too many tokens being spent, nor too few)."

His rule (`~/.claude/CLAUDE.md`): "Sonnet runs sessions and builds. Opus designs, and takes a bug that survived two fixes.
Fable runs one task at a time. A small model reads logs."

## What exists, and what it misses

| Piece | What it holds, quoted | What gets past it |
|---|---|---|
| `scripts/agent_guard.py` | "denies a launch when 1. no model is named", "6. it names a model other than the one a fleet agent's definition fixes", "7. it would run Opus on anything but fleet:designer or fleet:debugger"; one Fable, three Opus | Never reads the brief. Hooked to `Agent` only: no `SendMessage`, no `Workflow` |
| `agents/*.md` | `logs` haiku; `builder`, `device`, `reviewer`, `test-judge` sonnet; `designer`, `debugger` opus; `deep` fable | `debugger` says "The prompt cites both; if it does not, say so and stop": a promise. Four of them carry every connector's tools |
| `scripts/designer_guard.py` | "judges and plans, and does not build" | Waiting on GitHub |
| `scripts/brief.py` `model_line` | "not Sonnet; the owner's rule is that Sonnet runs sessions." | Says it, holds nothing. Right: the session's model is the owner's to pick |
| `scripts/common.py` `note_model` | The session's model in the registry, for the Fable count | No agent's model, no tokens |
| `routes.json`, `skill_routes.py`, `skill_guard.py` | Words and paths to skills | Skills only. Its refusal and its records are the pattern to copy |
| `scripts/wait_guard.py` | "every wait has a deadline" | Any number of short looks |
| Decisions 069, 071, 081 | Check here first; one build slot; each model to its job | Nothing says which copy of a guard is running |

## What was measured

222 transcripts from December 25 to January 1. "Price" weighs each kind of token by list price, so it is a proportion, not a bill.

| Finding | Number |
|---|---|
| Price by agent | builder 51%, designer 24%, sessions 16%, test-judge 5%, all others 4% |
| Turns that only wait or look at GitHub | 3,388 of 18,652; 22% of price |
| Caught by "three looks in 30 minutes" | up to 24% of price, in 105 of 222 transcripts (some of those turns also did other work) |
| An agent's cache after 5 minutes idle | gone: 96% of pauses of 5 to 7 minutes rewrote the whole context. A session's lasts an hour |
| A builder's context | 241,000 tokens at the median. One wait over 5 minutes costs about 12 short turns |
| `fleet:logs` launches | none in the week; one in ten days |
| An agent's first request | `fleet:builder` 64,000 tokens, `fleet:reviewer` 10,000. Without connectors, a probe fell from 49,600 to 26,600 |
| Connector tools used by builder, designer, debugger, and device agents | none, in 134 runs |
| Wording rule for new design (B2), on 728 briefs and messages | 7 matches. Dropping "work out" leaves 5: three design asks, one audit probe, and one choice inside a build brief |
| Price of a turn, first 50 against turns 300 to 500 | the same |

**The hooks, checked** against code.claude.com/docs/en/hooks and a live run on Claude Code 2.1.358:

- `PreToolUse` fires on `SendMessage`, with `to`, `summary`, and `message`, and can deny it. The message then resumes the agent on its old model.
- `PreToolUse` fires on `Workflow` with the whole `script`. Workflow agents fire `SubagentStart` and `PreToolUse` as `agent_type` `workflow-subagent`, with `agent_id` and `model`.
- Inside any agent, `PreToolUse` names that agent's true `model`. `SubagentStart` does not, and cannot block.
- "When a copied plugin updates mid-session, hook commands ... keep using the previous version's path" until `/reload-plugins`, which only a person can type.
- `claude plugin update` with no scope, run in a repository with a project install, updated that install alone. The user's install and every other repository's stayed old (tested in a separate config folder).
- A 1.0.27 hook sent through a small forwarder gave 1.0.44's refusal, and took 1 millisecond longer.

## Where a guard goes stale

| Hop | Today | After |
|---|---|---|
| Merged to published | The marketplace's 15-minute schedule ran about every 7 hours | The merge step starts it and waits (A2) |
| Published to on disk | Up to 10 minutes after a session's first message, for that repository only | Every install on the machine, at each merge and session start (A3) |
| On disk to running | The next session | The next tool call (A1) |
| Shared tools copied into apps | The next sync pull request. Ear Drama's `adb_run.py` and `gtv_scenario.py` lack #199 | An old copy does not run (A5) |
| `~/.mac-runner/bin` | Until someone runs `mac-runner on` | Replaced with the rest (A3) |

**Before any code, the session does this by hand:**

```bash
gh workflow run sync-from-template.yml -R bhwilkoff/universal-app-skills     # about 4 minutes
claude plugin marketplace update universal-app-skills
(cd ~ && claude plugin update fleet@universal-app-skills --scope user)
# in each repository installed_plugins.json lists for fleet@universal-app-skills:
claude plugin update fleet@universal-app-skills --scope project
```

Then start new sessions, or ask the owner to type `/reload-plugins`. Until the apps have #199, no app's own `tools/` runner touches an Android device.

## Pull request A: no guard runs old

Skills: `app-shipping:ci-fleet-engineering`, `app-shipping:concurrent-agent-device-leases`, `app-shipping:device-observation-harness`.

**A1. One dispatcher.** New `scripts/run.py`.

- Move today's `hooks/hooks.json` rows to `hooks/table.json`, same format. `hooks/hooks.json` then holds one row for each event, no matcher, calling `run.py`, timeout 95.
- `run.py` finds the newest copy: in `<claude dir>/plugins/installed_plugins.json`, the highest version among installs of its own `plugin@marketplace` whose folder is beside its own and has `scripts/`. Its own copy when it is not under `plugins/cache`, or nothing is newer.
- It reads the newest copy's `table.json`, picks the rows for this event and matcher (Claude Code's matching: plain names and `|` are exact, anything else an unanchored pattern; `if` globs on `Read` compared with `file_path`), and runs them at once as child processes with the same input, each row's own timeout, `CLAUDE_PLUGIN_ROOT` the newest copy, `FLEET_LOADED_ROOT` its own, and `FLEET_SESSION_PID` set.
- It prints one answer: any deny denies, reasons joined; any `decision: block` blocks; contexts and plain text joined in table order; `systemMessage`s joined. A child that fails or runs out of time is logged with `common.log_error` and counts as no answer, as now. If the newest copy cannot be read or its script will not load, the loaded copy's runs, and that is logged.
- `agent_guard.py`: when the agent definition in `FLEET_LOADED_ROOT` fixes another model than the newest one and the launch names none, deny with "name `model: X` on this launch; this session loaded an older copy." A named model overrides a definition.
- The brief's first line, when loaded and newest differ: "Fleet 1.0.52 runs here; this session loaded 1.0.44, so its agents' instructions are the old ones until `/reload-plugins`." Show the owner the same once, as `systemMessage`.

**A2. A merge publishes.** New `scripts/fresh.py`. After `merge.py` merges a pull request of the template that changed `fleet-plugin/` outside `tests/`, or `.claude/skills/`, it calls `fresh.publish()`: start `sync-from-template.yml` with the signed-in `gh`, poll each 20 seconds for at most 10 minutes, then A3. It prints "Running here: fleet 1.0.52", or a line starting "pending:" with the command to finish. A failure to publish does not undo or fail the merge.

"Published" means no file under `fleet-plugin/` outside `tests/` differs between the commit named in the marketplace's last "Sync from UniversalAppTemplate" message and the template's main (one `compare` call).

**A3. Every install moves together.** `fresh.py sync`: `claude plugin marketplace update`, then `claude plugin update <plugin>@<marketplace> --scope <scope>` in each install's `projectPath` (user scope from the home folder) for every install older than the marketplace's. Skip a folder that is gone. Replace `~/.mac-runner/bin` through `mac_runner.install_self()` when its files differ. One at a time under `common.locked("fresh")`, 3 minutes at most in all, and it writes `~/.humanshaped/fleet/fresh.json`: when it looked, the newest version, whether the template is ahead and since when. When the template is ahead, because something merged without `merge.py`, it publishes first. It runs at `SessionStart` from a second `hooks.json` row with `"async": true`. Claude Code does not enforce a timeout on that row, so the script keeps its own.

**A4. No device on an old guard.** `lease.py take`, and `device_guard.py` for a command that addresses a device: when `fresh.json` is older than 15 minutes, make the one `compare` call. Template ahead: run `fresh.publish()` from `lease.py`; from the guard, deny with that command. Offline: allow when the last good look is under 24 hours old, else deny and say so. `fresh.py` is the only thing that decides this.

**A5. No old copy of a shared tool.** New `fleet-plugin/shared.json`: path to SHA-256 of the template's `adb_run.py`, `apple_device.py`, `bench.py`, `devharness.py`, `devlease.py`, `gtv_scenario.py`, `ios_run.py`, `qa_suite.py`, and `verify_tv_focus.sh` in `tools/`. `python3 tools/shared_hashes.py --write` makes it. These are class `synced`, "copied to an app as is when it differs", so any difference is an old copy.

- New `scripts/stale_guard.py`, `PreToolUse` on `Bash`, reading the line with `device_guard`'s reader: when it runs a listed file, by any path, every listed file beside it must match. Deny: "`tools/adb_run.py` here is not the template's current copy. Run `python3 <newest>/scripts/fresh.py tools <repository>`, then run it again, and commit the files with your change."
- `fresh.py tools` replaces the listed files the repository already has, from the template's main.
- In the template itself (the repository has `fleet-plugin/`), instead require that the last `origin/main` commit touching a listed file or `fleet-plugin/scripts/shots*` is in `HEAD`. Deny: "merge origin/main first."
- The same guard denies a path inside `plugins/cache/<marketplace>/fleet/<older version>/scripts/`, and gives the newest path. Agents loaded earlier have old paths in their instructions.

| Test | Breaks when you change |
|---|---|
| `test_run.py`: a loaded copy whose table lacks `SendMessage` still denies one, because a newer copy's table has it | newest copy to own copy |
| a newest copy that will not import leaves the loaded copy's refusal in force | the fallback to nothing |
| two rows, one deny and one context: the answer denies and keeps both texts | "any deny" to "last answer" |
| every event and matcher in `table.json` reaches its script with the same input (walk the table) | drop the `\|` case |
| `test_fresh.py`, with stand-ins for `claude` and `gh`: three installs in three folders all end at the newest version | run it in one folder |
| a merge of a plugin change publishes; a merge of a doc does not | the path test to always |
| `test_device_guard.py`: template ahead, device command denied; not ahead, allowed | the `ahead` test to `False` |
| `test_stale_guard.py`: an app's old `adb_run.py` is denied, the current one runs, and an old `devlease.py` beside a current `adb_run.py` is denied | compare only the file named |
| a cached older path is denied with the newest path in the reason | the version comparison |
| `tools/test_shared_hashes.py`: `shared.json` matches `tools/` (a `SOURCE RULE`) | one digit of a hash |

**Seen working:** in a session opened before the merge, start a `SendMessage` the new rules refuse, and watch it refused without a reload.

## Pull request B: the job names the model

Skills: `app-method:two-agent-handoff`, `app-method:architectural-decision-log`.

**B1. The `Job:` line.** New `fleet-plugin/models.json` holds the kinds, the agents each may go to, the word lists, the look limits, and the price weights: one file for the guard, the brief, and the report. In `agent_guard.check`, after the model rules, a launch of `fleet:builder`, `general-purpose`, `claude`, or no named type needs one line in its prompt:

| Line | Passes when | Otherwise |
|---|---|---|
| `Job: build, from <where it was decided>` | a file that exists, `#12`, `owner/repo#12`, a web address, `Decision 081`, or the owner's words in quotation marks (four or more words) | "Nothing says what was decided. If it is not decided yet, launch fleet:designer, and give its plan to the builder." |
| `Job: fix, tried none` or `tried <commit or pull request>` | fewer than two different ones, and the brief has no `failed_fix` words | "Two fixes failed, so this is fleet:debugger's. Launch it with this same line." |
| `Job: mechanical, <what>` | three or more words | gives the form |
| `Job: research, <question>` | `general-purpose` or `claude`, on Sonnet or Haiku | "Launch it on Sonnet." |
| `Job: read logs` | never here | "Launch fleet:logs." |

`fleet:debugger` needs `Job: fix, tried <a>, <b>` with two different ones; fewer is denied with "launch fleet:builder". `Plan` is denied with "launch fleet:designer". Every other agent's type is already its job. A refusal prints the one line to add, filled in as far as the brief allows, and says the rest of the brief may stay as it is. Write the kind and the tried list into the claim. The brief (`SessionStart`) prints the forms in one line.

`failed_fix`: `survived (two|both|several|\d) (fixes|attempts)`, `(two|both|three) (fixes|attempts) (have )?(failed|did not)`, `(third|fourth|3rd|4th) (fix|attempt)\b`. Read only when the job is `fix`: a brief about these rules says the same words.

**B2. New design, wherever it arrives.** `design_ask`: at the start of a sentence, a list item, or after "then", "and", "please", "also", or "first", one of Design, Redesign, Architect, Propose, Come up with, or Decide (optionally "and <verb>"), followed by a, an, the, how, what, which, whether, one, its, each, our, this, these, where, or when; or a title that starts Design, Redesign, Propose, or Architect. Denied unless the agent is `fleet:designer` or `fleet:deep`: "This asks for a design: `<the words>`. Launch fleet:designer for it and give this agent the plan. If it is already decided, say what to build instead of asking for a design."

Hook `agent_guard.py --message` to `SendMessage`. Find who `to` is by `agent_id` in the registry, else in `subagents/agent-<id>.meta.json` beside the transcript (`agentType`, `model`). Skip `main` and other sessions.

- To an agent not on Opus or Fable: apply `design_ask`, and a `Job: fix` line with two tried.
- To `fleet:designer` or `fleet:debugger`: deny a summary that starts Build, Implement, Land, Merge, Push, or Ship to the designer: "Opus does not build. Launch fleet:builder."
- Everything else passes, with no `Job:` line: corrections are most of the traffic.

**B3. Workflows.** `agent_guard.py --workflow` on `Workflow` reads `script`, or the file at `scriptPath`. Deny when it calls `agent(` and names neither `model:` nor `agentType:` anywhere, or names Opus without `fleet:designer` or `fleet:debugger`. A saved workflow's script is not in the input: B4 covers it.

**B4. What is running, not what was asked.** `agent_guard.py --running` on every tool but `SubagentHandback`, only when the input has `agent_id`. The first call decides, kept in `~/.humanshaped/fleet/running/<agent_id>.json`, so a model that changes midway stops nobody. Deny every call when

- the model is Opus and the type is not `fleet:designer`, `fleet:debugger`, or `fleet:deep` (Claude Code may fall back from Fable);
- the model is Fable, no launch claimed it, and the Fable limit is reached (if it is not, claim it);
- the type is `fleet:designer` or `fleet:debugger` and the model is Sonnet or Haiku.

"This agent runs on X, and its job does not allow that. Hand back now and say so."

**B5. A decision has an author.** In `merge.py`, next to the skills check: a pull request that adds a `## NNN` entry to `DECISIONS.md`, or a new `docs/**/*PLAN*.md`, needs either the owner's words in quotation marks with a date in that entry, or a commit that touches it with an Opus or Fable co-author line. Otherwise: "Nobody who designs has read entry 083. Launch fleet:designer to read it and commit what it changes." This is the one check on design a session does itself.

| Test, in `test_agent_guard.py` unless named | Breaks when you change |
|---|---|
| a builder launch with no `Job:` line is denied, and adding the line the refusal printed lets it through | the kinds to "any" |
| `build, from` a file that is not there is denied | the existence test |
| a third try goes to the debugger, and a debugger with one try goes back | `>= 2` to `>= 3` |
| the January 1 message "Design a narrow per-app way to allow names" to a Sonnet builder is denied, by registry and by meta file | the `SendMessage` row |
| "Load the design skills", "design review findings", and "the designer's plan" are allowed | the article after the verb |
| "Land #165" to a designer is denied, and "Keep disk use down" is allowed | the start anchor |
| a workflow with an unnamed model is denied; one with `model: 'sonnet'` is allowed | the `model:` test |
| a `workflow-subagent` on Opus is denied its first tool; `fleet:designer` on Opus is not; `fleet:designer` on Sonnet is | each row of B4 |
| `test_merge_guard.py`: an entry by Sonnet with no quotation is held; with one, or an Opus co-author, it merges | the author test |

Keep the 728 briefs out of the repository: they are private. Run the new rules over this machine's transcripts once (`models.py replay`, pull request D), and put only the counts in the pull request.

## Pull request C: a wait uses no model

Skills: `app-shipping:ci-fleet-engineering`, `app-shipping:autonomous-loop-cadence`.

**C1. `scripts/land.py <number> [-R repo] [--no-merge] [--fixes W] [--delete-branch] [--minutes 90]`**, and `land.py --run <id>`. Reads the head commit's check runs once a minute until all have finished, then calls `merge.main` (or stops, with `--no-merge`). It prints nothing until the end, then at most 60 lines:

- merged: one line, and A2's line;
- red: for three jobs at most, the job, the step, its address, and the first error line with 15 around it, from the job's log;
- held, or refused by `merge.py`: that reason;
- out of time: a line starting "pending:" with what had not finished. Exit 0, 1, 1, and 75.

A new push to the branch starts it over on the new commit, within the same deadline. A session runs it with `run_in_background`, and is woken once. No model reads the log unless those lines are not enough. Then it is `fleet:logs`.

**C2. A few looks, then `land.py`.** In `wait_guard.py`, a look is a command that runs `gh run list|view|watch`, `gh pr checks|status`, `gh event listen`, `gh pr view` with `statusCheckRollup`, or `gh api` on `actions/runs`, `check-runs`, or a commit's `status`. Not a look: `--log`, a job's `/logs`, and a session's background command. Keep the times in `~/.humanshaped/fleet/looks/<session>-<agent or main>.json`. In 30 minutes: Sonnet 3, Opus and Fable 1, `fleet:logs` 10.

- Denied in a session: "Run `python3 <path>/land.py <n> -R <repo>` in the background. It merges or quotes the failure, and wakes you once."
- Denied in an agent: "Hand back now, with `pending: land <repo>#<n>`. The session waits for free." `leftovers.py` stops an agent's background commands when it ends, so an agent cannot hold the wait itself.

**C3. An agent's pause is under five minutes.** In `wait_guard.py`, when the input has `agent_id` and `measure()` or `timeout` says a loop or sleep waits over 280 seconds: "An agent's cache ends after 5 minutes, and the next turn then pays for the whole conversation. Wait 270 seconds at a time, or hand back with `pending:`." Work that runs that long is not a wait and is not stopped.

Change the same words in `leftovers.WAITING`, `wait_guard.advice`, and the eight agents: for a check on GitHub, push, hand back `pending: land <repo>#<n>`, and end.

| Test | Breaks when you change |
|---|---|
| `test_land.py`, stand-in `gh`: green merges and prints one line | call `merge.main` to nothing |
| red prints the failing step's first error and not the whole log | the first-error search |
| a push midway waits for the new commit, and does not merge the old result | the head check |
| past the deadline it exits 75 with "pending:" | the clock |
| `test_wait_guard.py`: the fourth look in 30 minutes is denied, the first after 30 is not, and Opus is denied its second | the limit, the window |
| the session's refusal names `land.py`, and the agent's says hand back | the `agent_id` branch |
| `sleep 400` is denied in an agent and allowed in a session | 280 |

## Pull request D: what each model did

Skills: `app-shipping:product-pulse-dashboard`. Screen: none. Nothing here is published: `usage_capture.py` keeps "No tokens, cost, account, or session details", and that stands.

**D1. `scripts/models.py`.** One row for each transcript in `~/.claude/projects`, kept in `~/.humanshaped/fleet/models/rows.jsonl`: agent type, model that ran (from the replies, not the request), job kind, title, repository, turns, tokens by kind, looks, waits over 5 minutes, fleet version. No prompt text. `SubagentStop` adds that agent's row; `report` reads what changed since. Count each reply once, by message id.

- `models.py report [--days 7]`: price share by agent and model; what waiting cost; **every job on the wrong model**, by title; refusals by guard and rule, and how many passed on the next try unchanged in kind (a sign of a false one); files that three or more "fix" commits changed in 14 days (a bug nobody called twice-failed).
- `--check` exits 1 when a job that started on this version ran on the wrong model. That is the test of "always".
- `models.py replay` runs B1, B2, and C2 over old transcripts and prints counts.
- The brief gets one line from the rows: "Models, 7 days: 0 jobs on the wrong model, 4% of tokens spent waiting."

**D2. Refusals are counted.** `common.deny(reason, rule="")` adds guard, rule, session, agent type, and time to `~/.humanshaped/fleet/denials.jsonl`. No command and no prompt.

**D3. Agents carry what they use.** Add `disallowedTools: mcp__*` to `builder`, `designer`, `debugger`, and `device`. Keep `ToolSearch`: without it every deferred tool loads at once, and the probe started at 41,600 tokens instead of 26,600. Saves about 5 percent of price. Work that needs a connector stays in the session.

| Test | Breaks when you change |
|---|---|
| `test_models.py`: made-up transcripts of a builder on Opus and a designer on Opus: the report names only the first | read `meta.model` and not the reply |
| a reply written on three lines is counted once | the message id |
| no row holds a sentence from the prompt | add the prompt |
| `Definitions`: the four agents carry no connector tools and keep `ToolSearch` | remove the line |

## Do not build

- **A model call to sort tasks.** The rules above cost a few milliseconds and no tokens, and were wrong on about 2 of 728.
- **`CLAUDE_CODE_SUBAGENT_MODEL_FORCE`.** It puts every agent on one model, the designer too.
- **A mod on `agent.spawn`.** It can set a model before a start. It would be a second copy of the rule in JavaScript, and B4 already sees every agent.
- **A lower `autoCompactWindow` for builders.** Half of a builder turn's price is rereading 241,000 tokens, so it may be the largest saving left. It also drops what the agent knew. Ask for a design when D has two weeks of rows.

## Which parts are "always"

| Claim | Held by |
|---|---|
| No agent works on a model its type does not allow, however it was started | Hook, at the launch and again at its first tool call |
| No builder starts without naming what was decided or tried | Hook |
| No guard older than the newest on this Mac runs, in any session opened after pull request A | Hook. A session opened before it must be restarted once |
| No device is touched while a merged guard is known to be missing here | Hook |
| No agent waits on GitHub beyond a few looks | Hook |
| The `Job:` line is true | **Not held.** A hook checks that the file exists or the fixes are named, not that the plan decides this. The report and the reviewer see it later |
| A design asked for in words the rule does not know | **Not held** at a message. At a launch, the builder still needs a plan to cite |
| The session's own thinking is done by the right model | **Not held**, except where it becomes a decision or a plan (B5). The owner picks the session's model |
| A wait hidden inside a script outside the temporary folders | **Not held**, the same limit `wait_guard.py` has now |
| A crashed guard | Allows the call, is logged, and the next brief says so (`common.run_guard`) |
| Cloud sessions, and another person's machine | Each loads the plugin at its start, others from `v1` a day later on purpose (067) |

Say "always" when `models.py report --days 7 --check` has passed for a week, and not before.

## For each pull request

Cards on every test (`docs/TESTING.md`), each seen red on this machine. Update the plugin `README.md` rows, `docs/AGENT-RULES.md` (the `Job:` line), and `docs/CI-FLEET.md` line 59 (waiting is `land.py`) in the pull request that makes them true. `python3 tools/preflight.py`, one push, a `fleet:reviewer` who did not build it, then `merge.py`. The brief for each: `Job: build, from docs/maintaining/MODEL-ROUTING-PLAN.md, pull request A`.
