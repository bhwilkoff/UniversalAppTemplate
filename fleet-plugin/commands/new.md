---
description: Make your own fleet, a public page that shows all your apps in one place. Use when someone with two or more public apps wants a fleet repository or a fleet page.
allowed-tools: Bash(python3 "${CLAUDE_PLUGIN_ROOT}/kit/new_fleet.py" list) AskUserQuestion
---

Run the kit's generator; it does the work and checks itself.

1. `python3 "${CLAUDE_PLUGIN_ROOT}/kit/new_fleet.py" list` shows their public repositories. If it says why it cannot, tell them and stop.
2. Ask which of those are apps, as one multiple-choice question that allows several answers. With fewer than two, say why a fleet is not worth it yet and stop.
3. `python3 "${CLAUDE_PLUGIN_ROOT}/kit/new_fleet.py" create --app owner/one --app owner/two` shows the plan and creates nothing. Show them what will be public, and ask yes or no.
4. Only on yes, run the same command with `--yes`. It waits up to 10 minutes for the first collection.
5. Give them the page address it prints. If a line begins "pending:", pass it on as it is.
