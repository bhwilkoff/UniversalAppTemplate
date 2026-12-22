---
description: Ask the owner to ship this version, then submit it to its stores. Use when a version is ready for the App Store, Google Play, or another store.
allowed-tools: Bash(python3 *)
---

!`python3 "${CLAUDE_PLUGIN_ROOT}/scripts/ship_guard.py" --question`

1. **Before asking,** check that this version is ready: its build is in TestFlight or Play internal testing, and it has been seen on a device for each platform it ships on (`VERSIONS.json`, where the app has one). If something is missing, say what and do that first. Do not ask yet.
2. **Ask.** If the output above is a question, call AskUserQuestion with exactly that input, changing no word and adding no other question. If it says the version already has a record, go to step 3. If it says no version can be read, stop and say so.
3. **Submit** only once the version is recorded, with the app's own tools and runbook. One record covers submission and release on every store for this version, and nothing later. On "Not yet", or when no record was written, submit nothing and say why.
4. The ship guard does not see what a GitHub workflow does. **Do not start a workflow that submits or releases** (`appstore-submit.yml`, an `appstore-build.yml` run that submits when it finishes, `play-release.yml` to production) for a version with no record.
5. **Afterward,** where the app has `VERSIONS.json`, add `{"version": "<version>", "on": "<date>"}` to its `ship` list. Draft release notes from the commits, and say what the announcement still needs. Leave the owner's own words empty and marked; never write them.

The record is a guard against mistakes. Never describe it as proof that the owner approved.
