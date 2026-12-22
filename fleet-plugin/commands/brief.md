---
description: Fetch now and print the session brief again. Use when the brief said offline or the repository may have moved.
allowed-tools: Bash(python3 *)
---

!`python3 "${CLAUDE_PLUGIN_ROOT}/scripts/brief.py" --refresh`

Tell the user what changed in the brief above since this session started, in a few lines.
