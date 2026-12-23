---
description: Open a template pull request for a lesson learned in this app. Use when work in an app turns up a fix or rule that every app should have, in a skill, the fleet plugin, or a shared doc or tool.
argument-hint: "[the lesson]"
allowed-tools: Bash(git fetch *) Bash(git worktree *) Bash(git clone *) Bash(git add *) Bash(git commit *) Bash(git push -u origin upstream/*) Bash(gh pr create *) Bash(gh pr view *) Bash(gh pr checks *)
---

The lesson: $ARGUMENTS (if empty, the one this session just learned).

1. **Say it in one sentence** first: what went wrong or was learned, and what should happen instead. A fact true only of this app is not upstream; it stays in the app.
2. **Find its one home** in the template, `bhwilkoff/UniversalAppTemplate`: a skill (`.claude/skills/`), the fleet plugin (`fleet-plugin/`), or a shared doc or tool. Correct what is already written there instead of adding a second copy.
3. **Work in a worktree of the template,** never its main checkout and never a direct push. Use the local checkout (beside this app's, or beside the fleet checkout): `git fetch`, then `git worktree add -b upstream/<short-name> <scratch folder> origin/main`. With no local checkout, clone it into the scratch folder.
4. **Change only the template.** Leave this app's copy alone: the sync or the plugin build brings the change back. A change to a `seeded` file reaches only new apps, so say in the pull request whether existing apps need a rollout issue.
5. **Run the checks** the template names for what you touched. A new rule in code gets a test that can fail.
6. **Open the pull request** with `gh pr create`: the lesson, where it was learned, and how it was checked. No secrets, personal details, or app data. It is the Claude tier: review it as the fleet's merge policy says, merge when green, and remove the worktree.
