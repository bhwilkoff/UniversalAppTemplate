---
description: Stop what ended sessions left running and remove temporary worktrees that are clean and merged. Use when the brief lists leftovers, or when a large piece of work is finished.
allowed-tools: Bash(python3 *)
---

!`python3 "${CLAUDE_PLUGIN_ROOT}/scripts/leftovers.py" --list`

1. **Clean.** If the list above has anything to stop or remove, run `python3 "${CLAUDE_PLUGIN_ROOT}/scripts/leftovers.py" --clean`. It checks each item again, stops only processes an ended session wrote down as its own, and never removes uncommitted, unmerged, or recent work.
2. **This session.** Look at your own background tasks. Stop the ones that are done, stuck, or waiting on nothing with TaskStop. No hook can do that for you.
3. **What was kept.** Do not force it. "Not stopped" means there is no proof whose process it is: name it to the user, and stop it only if they say so. For a worktree that is not merged or has uncommitted work, say what the work is and finish it or ask.

Tell the user in a few lines what was stopped, what was removed, and what is still there and why.
