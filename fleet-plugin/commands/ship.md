---
description: Ask the owner to ship this version, then submit it to its stores. Use when a version is ready for the App Store, Google Play, or another store.
allowed-tools: Bash(python3 *)
---

!`python3 "${CLAUDE_PLUGIN_ROOT}/scripts/ship_guard.py" --question`

1. **Before asking,** check that this version is ready: its build is in TestFlight or Play internal testing, and it has been seen on a device for each platform it ships on (`VERSIONS.json`, where the app has one). If something is missing, say what and do that first. Do not ask yet. When the output above says that the version is not ready, screens have not passed on some device: `grid.py` lists them. Picture or fix each, and do not ask before. The guard denies the submission until then, also with the owner's yes.
2. **Ask.** If the output above is a question, call AskUserQuestion with exactly that input, changing no word and adding no other question. If it says the version already has a record, go to step 3. If it says no version can be read, stop and say so.
3. **Submit** only once the version is recorded, with the app's own tools and runbook. One record covers submission and release on every store for this version, and nothing later. On "Not yet", or when no record was written, submit nothing and say why.
4. **A GitHub workflow counts too.** The guard denies `gh workflow run` when the run would submit or release and there is no record. It does not see a workflow started another way, so do not start one that way.
5. **Afterward,** where the app has `VERSIONS.json`, add `{"version": "<version>", "on": "<date>"}` to its `ship` list. Draft release notes from the commits, and say what the announcement still needs. Leave the owner's own words empty and marked; never write them.

The record is a guard against mistakes. Never describe it as proof that the owner approved.
