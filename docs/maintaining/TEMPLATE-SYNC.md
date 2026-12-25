# What the template syncs to apps, and why

The owner, December 17, 2026: "I'd like to find a better ... tooling/system that will allow me to keep every app up to date with new features and shipping the latest version of our tooling and documentation." The answer for everything that is not a skill and not a workflow is a pull request per app, written by the fleet repository's `tools/sync_apps.py` from the manifest `tools/template_sync.json`. Decision 064 holds the rule; this page holds the reasoning for each class.

## How a file is decided

Three questions, in order. Does the path name an app, a store, a signing key, a secret, or a version? Then it is `never` or `seeded`. Have apps edited it heavily? Compare the template's file with each app's copy: a file every app has rewritten (AGENTS.md, SCRATCHPAD.md, the teaching text) is `seeded`. Is it generic, and is the template where it is corrected? Then it is `synced`. When unsure, `seeded`: a file wrongly left out costs one manual copy, and a file wrongly synced overwrites someone's work.

The measurement on December 17, 2026, against the five apps and the site branch on `origin`: Ear Drama and CentMemo hold most template files unchanged; Archive Watch, the oldest, is ahead of the template on many tools (its copies are not any past template version, so the sync reads them as edited and leaves them); Tidbits Trivia and Bsky Dreams lack most of the newer docs and tools.

## synced

Copied to an app when its content differs from the template's main.

- **docs/platforms, the binding process docs, docs/templates, docs/stuck**: generic, binding, and corrected in the template first. Added to an app that lacks them.
- **Docs for a kind of app (media, Pulse, TV, store, Windows, pictures, the human-shaped method)**: updated where the app holds a copy, never added. A phone app does not need the TV playbook.
- **tools/ (generic only)**: device, TV, test, and CI tools, updated where the app holds one. Five small tools with no app facts (`test_us_english.py`, `gh_retry.sh`, `gh_dispatch.sh`, `sqlite_publish_guard.py`, `throttled_range_server.py`) are also added.
- **The three outside skills the template keeps as reviewed copies** (`ui-ux-pro-max`, `frontend-design`, `killer-ui`) and their record `OUTSIDE-SKILLS.json`, updated only where an app still carries them. The owner's own skills go through the plugin instead.

Every synced path is also a shared file under the fleet's MERGE-POLICY and has no owner mark in its name, so a sync pull request keeps the automatic tier and may merge itself when checks pass.

`tools/sync_apps.py` runs the app's own checks on the prepared branch before it pushes. When one fails it pushes nothing and names the check, so a shared file an app cannot take yet is caught here, when this computer can run that check, and not by a red run.

## seeded

Made once and then the app's own; the sync never writes them.

- **AGENTS.md, CLAUDE.md, GEMINI.md, SCRATCHPAD.md, DECISIONS.md, PARITY.md, README.md**: each app rewrites its sections. The shared sections of AGENTS.md reach an app as an ordinary pull request from a session, because a whole-file copy would erase the app's own text. (Judgment call: the owner's task suggested AGENTS.md's app sections are seeded; the shared sections have no file boundary to sync along, so the whole file is seeded for now.)
- **Hooks, commands, settings, devcontainer, git hooks**: they run code on the owner's machine, and MERGE-POLICY keeps hooks and settings out of the automatic tier: a Claude session reads a change to `hooks`, `enabledPlugins`, or `extraKnownMarketplaces`, and a change to `permissions` or any other key is asked about first. The manifest's `guards` block mirrors that rule. The owner's brief listed generic hooks as synced; they are seeded because syncing them would take every sync pull request out of the automatic tier. Hooks every app shares belong in the `fleet-plugin/` folder and reach apps through the plugin build.
- **Docs an app adapts**: the path and teaching text, runbooks with app identifiers, the submission and device docs the apps changed by 200 to 900 lines, and the maintaining logs.
- **Tools that carry identity**: anything with `asc`, `submit`, `play`, a signing key, `secret`, the design tokens, the app config, or Pulse in its role. Every app edits these.

## never

App code (`apple/`, `android/`, `windows/`, `js/`, `css/`, `tv/`, `cast/`), project and version files, store and brand files, `.well-known`, the license, workflows, the owner's skills (they go through the plugin), and the template's research notes. Workflows wait for reusable workflows (fleet plan, step 6).

## The three guards in the sync tool

1. A file whose app copy is not any past version of the template's own is edited by the app: it is listed as "app edited", not overwritten.
2. A path in the app's `accepted` list in `fleet.json` is skipped.
3. A path no `synced` pattern names is never written.

## Adding or changing a pattern

Edit `tools/template_sync.json`, run `python3 tools/test_template_sync.py`. The test fails for a pattern that matches nothing, a path in two classes, a tracked file no class names, and a synced path that would leave the automatic tier.

## The stamp

An app records the template commit it last took in `.template-version`, a small JSON file at its root: `template` (the repository), `commit` (the template's main when the sync ran), `date`, and `synced` (how many files that run wrote). The sync tool writes it in the same pull request as the files, and the fleet page reads it. It is a shared file in MERGE-POLICY so the pull request stays automatic. "Behind" on the fleet page means files the manifest calls synced that still differ from the template's main, not the number of template commits since the stamp.
