# Reusable workflows

*Measured December 17, 2026, from each repository's origin default branch. Step 6 of
`docs/research/fleet-plan.md`: shared workflows live once in the template and each app calls
them, so a fix lands everywhere at once.*

## How it works

A reusable workflow is a file with `on: workflow_call`. An app keeps a small caller that
owns the triggers, the schedule, the concurrency group, and the permissions, and passes the
few things that differ as inputs:

```yaml
jobs:
  scan:
    uses: bhwilkoff/UniversalAppTemplate/.github/workflows/reusable-secrets-check.yml@main
```

The reusable file checks out the app's own tree, so it runs the app's own `tools/` scripts.
The template's own workflows (`secrets-check.yml`, `retry-infra-failures.yml`,
`workflow-health.yml`) are callers of the same reusable files through `./`, so a change runs
in the template first: the template's own run is the canary.

**The trade.** A change on the template's `main` reaches every caller on its next run, with
no pull request in the app. That is the point, and it is also the risk: a broken reusable
file turns every app red at once. Keep the three files small, change them only through a
template run that passed, and never put a store step, a signing step, or a secret in one.
Callers pin to `@main` on purpose; a caller may pin a commit to opt out of a change for a
while, and the fleet page should list any app that does.

**Rules for a reusable workflow here.** Default token only. `ubuntu-latest` only, except `reusable-apple-check.yml`. `reusable-apple-once.yml` declares none (it says why). Least
permissions, declared in the reusable file and granted again by the caller (a called
workflow cannot hold more than its caller gives). No third-party action beyond the ones the
original already used. Anything an app does differently is an input, or an extra job in the
caller beside the shared one.

## Apple builds: one runner, one Xcode

The owner, December 22, 2026: "current public Xcode everywhere, set in one shared workflow;
every app auto-reruns never-started jobs and builds Apple only when Apple files change."

| What | Where it is owned |
|---|---|
| The runner label (`xcode-27`) | `.github/workflows/reusable-apple-runner.yml` |
| The Xcode: newest on the image that is not a beta | `.github/actions/select-xcode` |
| An unsigned compile check an app can call | `.github/workflows/reusable-apple-check.yml` |

The compile check builds every platform in one job (`apple / build`), one after another, and a break in one does not stop the rest: each job waits for its own Mac, and Macs are what run short. Rerunning it rebuilds them all. `tools/test_reusable_apple_check.py` holds this.

Every Apple app check and store build takes both. A check has `paths:` for the Apple files and
itself, and `cancel-in-progress: true`. A store build is dispatched by hand, has no path filter,
and is never cancelled by a newer run.

**The owner's own Mac** (the owner, December 24, 2026). `local: true` on
`reusable-apple-runner.yml` lets a job run on the owner's Mac when `mac-runner on` has it offered;
otherwise the label is GitHub's. Only an unsigned compile may opt in: no simulator, test, signing,
secret, or install. `fleet-plugin/README.md` says how it is kept safe.

**Once per change** (the owner, December 22, 2026). A macOS job builds on the pull request and is
not repeated on main after the merge. `.github/workflows/reusable-apple-once.yml` asks on Linux, and
`tools/apple_once.py` decides: a push to main skips only when that commit is a pull request's merge
and the same workflow passed on the pull request's last commit. A direct push, a failed or
unfinished check, or an unanswered question builds. The compile check above already does this; a
caller's own macOS job takes `needs: [runner, once]` with the same `if:`. The caller grants
`actions: read` and `pull-requests: read`, triggers on `pull_request` and pushes to main, and gives
each main run its own concurrency group, so a skipping run cannot cancel a direct push's build.
Store workflows never ask. What this gives up: a merge is not rebuilt against changes that reached
main after its pull request's run.

Why this runner: on December 22, 2026 GitHub failed to provide a Mac to about 56% of Xcode 27
jobs and 39% of Xcode 26 jobs (Intel 0%). The owner chose the current Xcode with retries.

Jobs that keep another runner do not build the app; they use a Mac as a media or model machine,
and each was set up against that image:

| Job | Runner | Why it stays |
|---|---|---|
| Archive Watch `faststart-remux`, `verify-playback-strict` | `macos-15-intel` | Long media runs; Intel runners are the ones GitHub has kept providing. |
| Archive Watch `cover-generation` | `macos-15` | A Vision and ffmpeg tool, run nightly; no app SDK involved. |
| Archive Watch `auto-captions`, `probe-speech-assets` | `macos-26` | Use the Speech models installed on that image. |
| Ear Drama `kokoro-coreml` | `macos-26` | The model conversion was measured on that image; a new one needs its own measurement. |

## The retry sweep

Every app with workflows calls `reusable-retry-infra-failures.yml` when a Mac workflow fails
(`workflow_run`, listed by name) and on a `*/30` cron, which GitHub runs hours apart. The script is
read from the template's `main`, so no app's copy can lag. It re-runs only jobs in which no step
of ours ran, at most 4 tries, resting 10, 20, then 40 minutes (the event's run waits on Ubuntu).
GitHub starts `workflow_run` again when a re-run made with the default token ends (seen in Archive
Watch, `verify-playback-strict` into `faststart-remux`), so each try follows the last without a
watcher. When it gives up, the sweep run fails once and names the run.

After the sweep, each caller runs `reusable-failure-issue.yml` as a second job
(`tools/report_failures.py`, read from the template too). It keeps one issue, "CI: a run is
failing": a run is listed when a step of ours failed, or when GitHub failed to start it twice. It
is its own file because it needs `issues: write`; adding that to the sweep would have broken
every caller that does not grant it. `reusable-workflow-health.yml` likewise falls back to the
template's auditor in an app that has no copy.

## Survey (origin default branches; "differs" = no copy in the template's git history)

| Workflow | Template | Ear Drama | CentMemo | Tidbits Trivia | Archive Watch | Bsky Dreams |
|---|---|---|---|---|---|---|
| secrets-check | yes | differs (older text, lacks concurrency) | stale (matches an older template version) | differs (lacks concurrency and `secrets.sh` test) | differs (adds two app tests) | none |
| retry-infra-failures | yes | differs (live schedule, `MAX_ATTEMPTS` 2) | identical | differs (live schedule) | differs (live schedule) | none |
| workflow-health | yes | differs (live schedule, `NO_YIELD_LINE`) | identical | none | differs (live schedule; older body that fails on findings) | none |
| design-tokens | yes | identical | stale (older template version) | none | none | none |
| android-build | yes | differs | differs (2 lines) | differs | none | none |
| appstore-build | yes | identical | identical | differs | differs | differs |
| appstore-submit | yes | identical | identical | differs | differs | differs |
| play-release | yes | differs | identical | none | differs | none |
| pulse | yes | identical | identical | none | differs | none |
| outside-skills-watch | yes (template only) | none | none | none | none | none |

Other workflows the apps carry that the template does not: Ear Drama 24 in all, CentMemo 9,
Tidbits Trivia 15, Archive Watch 52, Bsky Dreams 4. Those are the apps' own.

Every difference in the three converted workflows is one of four things: the app's schedule
turned on (the template ships it dormant), an app-only environment value, an older wording of
a comment, or an app-only extra check (Archive Watch). No app changed the logic of a shared
step. Archive Watch's `workflow-health` is an older body that exits red on findings; the
template's reports through one issue and stays green (`docs/CI-FLEET.md`), and the caller
adopts that.

## Converted in this pass

All three use only the default token, never sign or upload, and run on `ubuntu-latest`.

| Reusable file | Inputs | App differences become |
|---|---|---|
| `reusable-secrets-check.yml` | `check_secrets_sh` (default true) | Tidbits Trivia passes `false` until it has `tools/secrets.sh`; Archive Watch keeps its two app tests as a second job in its own caller |
| `reusable-retry-infra-failures.yml` | `lookback_hours`, `dry_run`, `max_attempts`, `run_id` | each app's schedule and Mac workflow names stay in its caller; every app takes the default of 4 tries |
| `reusable-workflow-health.yml` | `lookback_hours`, `no_yield_line` | each app's schedule stays in its caller; Ear Drama passes its `no_yield_line` list |

The scripts these run (`tools/test_no_secrets.py`, `retry_infra_failures.py`,
`audit_workflow_health.py`, and the two beside it) stay as files in each app and arrive by
the template sync. Tidbits Trivia lacks the workflow-health scripts, so it takes no
`workflow-health` caller yet.

## Not converted: later candidates

| Workflow | What it would need first |
|---|---|
| `design-tokens` | No secrets, so it is close. Needs inputs for the token file and generator paths, and a check that apps with no web target skip cleanly. Next candidate. |
| `pulse` | Collector secrets (store, social, and mention tokens) passed with `secrets: inherit` or named secrets; the apps differ by tens of lines in collectors, so the collectors would first move into one shared script set. |
| `android-build` | Keystore secrets, an app module name, and a Gradle path as inputs; three apps differ. |
| `play-release` | Play service-account secret and track as inputs; uploads to a store, so it needs a canary app and an approval gate. |
| `appstore-build`, `appstore-submit` | macOS minutes, signing certificates, and App Store Connect keys; every app differs by 50 to 265 lines. Needs the three-class split of the cloud pipeline (`docs/CLOUD-SUBMISSION.md`) before any move, and the owner's review of each. |
| `outside-skills-watch` | Template-only; stays here. |

## Recording a caller

Add the caller's path and the reusable file's path to `tools/template_sync.json` under
`never` examples, so nobody adds them to `synced`. Workflows stay owner-moved: a caller is a
pull request an agent opens and the owner or the coordinator reviews, because it is outside
the automatic tier.
