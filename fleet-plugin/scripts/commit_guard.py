#!/usr/bin/env python3
"""PreToolUse, Bash: a commit waits until its new tests have been given a way to fail.

Runs testproof's `check` when a session commits in a repository that holds the test standard
(docs/TESTING.md), and denies with what is missing. It reads files and runs nothing from the
repository: it uses the plugin's own copy of testproof.py. Where the repository's Git hook will
run the same check, it stays out of the way. CI is the gate; this only says it sooner.
"""
import contextlib
import io
import json
import os
import re
import shlex
import subprocess
import sys
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

COMMIT = re.compile(r"(?:^|[;&|(\n]\s*|\s)git((?:\s+-[Cc]\s+(?:\"[^\"]*\"|'[^']*'|\S+))*)\s+commit\b([^\n;&|]*)")


def folder(command, options, cwd):
    """Where the commit happens: `git -C path`, else the last `cd path` before it."""
    moves = re.findall(r"(?:^|[;&|]\s*)cd\s+(\"[^\"]*\"|'[^']*'|[^\s;&|]+)", command)
    picked = re.findall(r"-C\s+(\"[^\"]*\"|'[^']*'|\S+)", options)
    for step in moves[-1:] + picked:
        parts = shlex.split(step)
        cwd = os.path.join(cwd, os.path.expanduser(parts[0])) if parts else cwd
    return cwd


def git(cwd, *args):
    r = subprocess.run(["git", *args], cwd=cwd, capture_output=True, text=True, timeout=5)
    return r.stdout.strip() if r.returncode == 0 else ""


def main(data):
    command = (data.get("tool_input") or {}).get("command") or ""
    m = COMMIT.search(command)
    if not m:
        return
    root = git(folder(command, m[1], data.get("cwd") or os.getcwd()), "rev-parse", "--show-toplevel")
    if not root or not (Path(root) / "docs/TESTING.md").is_file():
        return
    hook = Path(root) / git(root, "config", "core.hooksPath") / "pre-commit"
    if hook.is_file() and "testproof.py" in hook.read_text() and not re.search(r"--no-verify|\s-[a-z]*n", m[2].split("-m")[0]):
        return
    import testproof
    out = io.StringIO()
    with contextlib.redirect_stdout(out):
        code = testproof.main(["--root", root, "check"])
    if code:
        lines = out.getvalue().strip().split("\n")
        print(json.dumps({"hookSpecificOutput": {
            "hookEventName": "PreToolUse", "permissionDecision": "deny",
            "permissionDecisionReason": "New or changed tests do not meet docs/TESTING.md yet:\n" + "\n".join(lines[:12])}}))


if __name__ == "__main__":
    try:
        main(json.load(sys.stdin))
    except Exception as err:  # a broken guard never stops work; the next brief reports it
        state = Path(os.environ.get("FLEET_STATE_DIR") or Path.home() / ".humanshaped" / "fleet")
        with contextlib.suppress(OSError):
            state.mkdir(parents=True, exist_ok=True)
            with open(state / "guard-errors.log", "a") as f:
                f.write(f"{int(time.time())}\tcommit_guard\t{type(err).__name__}: {' '.join(str(err).split())[:300]}\n")
    sys.exit(0)
