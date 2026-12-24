---
description: Lend this Mac to your own GitHub builds, or take it back. Use when the owner says "runner on", "runner off", "use this Mac for builds", "stop using my Mac", or asks what the Mac runner is doing.
argument-hint: on | on --no-tests | on --reset | off | off --now | status
allowed-tools: Bash(mac-runner *), Bash(python3 *)
---

"Runner on", "runner off", and "runner status" mean the `mac-runner` command.

1. Run `mac-runner $ARGUMENTS` (`status` when no word was given). If the command is not installed, run `python3 "${CLAUDE_PLUGIN_ROOT}/scripts/mac/mac_runner.py" $ARGUMENTS`; `on` installs it in `~/.local/bin`.
2. A bare `on` keeps the last setup; add no flags the owner did not ask for. `--tests` lets apps open on their screen: only when they ask.
3. Tell the owner in a line or two what it printed.
4. "Off" lets a running job finish. If they want the Mac back now, `mac-runner off --now` stops it and sends it to GitHub's Macs.

Do not add a job to the Mac that needs a simulator, runs tests, signs, or reads a secret: those stay on GitHub's Macs.
