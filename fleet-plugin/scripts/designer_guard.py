#!/usr/bin/env python3
"""PreToolUse, Bash and the edit tools: fleet:designer judges and plans, and does not build.

Inside a subagent, and in a `claude --agent` session, the hook input names the agent in
`agent_type`; a plugin's agent is named `plugin:agent` (Claude Code hooks reference). For
fleet:designer this denies an edit to anything but a Markdown document, a `git push`, and a
merge. A shell command that writes a file is not seen; what it writes cannot be pushed from here.
"""
import os
import re
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

from commit_guard import commands, git_call, session_env  # noqa: E402
import common  # noqa: E402
from merge_guard import merges  # noqa: E402

DOCUMENTS = (".md", ".markdown")
SHELLS = ("bash", "sh", "zsh")


def lands(command, depth=0):
    """What in this shell line would push or merge, or None."""
    for reading in (commands(command), commands(command, session_env(command))):
        for words in reading:
            if not words:
                continue
            program = os.path.basename(words[0])
            call = git_call(words, "")
            if call and call[1] == "push":
                return "git push"
            if merges(words):
                return "a merge"
            if program == "merge.py" or (re.fullmatch(r"python[\d.]*", program)
                                         and any(os.path.basename(w) == "merge.py" for w in words[1:])):
                return "merge.py"
            if program in SHELLS and depth < 3:
                flag = next((i for i, w in enumerate(words[1:], 1) if re.fullmatch(r"-[a-z]*c", w)), None)
                if flag and flag + 1 < len(words) and (found := lands(words[flag + 1], depth + 1)):
                    return found
    return None


def main(data):
    if data.get("agent_type") != "fleet:designer" or common.guards_off():
        return
    given = data.get("tool_input") or {}
    if data.get("tool_name") == "Bash":
        what = lands(given.get("command") or "")
    else:
        path = given.get("file_path") or given.get("notebook_path") or ""
        what = None if os.path.realpath(path).lower().endswith(DOCUMENTS) else f"an edit to {path}"
    if what:
        common.deny(f"Blocked by the fleet designer guard: fleet:designer judges and writes the plan, and does "
                    f"not build, so {what} is not yours to do. Write Markdown (a plan, a decision, docs/SCREENS.md), "
                    f"say in your report what a fleet:builder should change, push, or merge, and end. {common.SWITCH}")


if __name__ == "__main__":
    common.run_guard("designer_guard", main)
