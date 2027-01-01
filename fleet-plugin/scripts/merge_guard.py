#!/usr/bin/env python3
"""PreToolUse, Bash: a pull request is merged through merge.py, which reads its checks first."""
import json
import os
import re
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

from commit_guard import commands, session_env  # noqa: E402
import common  # noqa: E402

PREFIX = re.compile(r"timeout|gtimeout|nohup|sudo|nice|-.*|\d+[smhd]?")


def merges(words):
    """Is this simple command a merge of a pull request?"""
    if os.path.basename(words[0]) in ("timeout", "gtimeout", "nohup", "sudo", "nice"):
        while words and PREFIX.fullmatch(os.path.basename(words[0])):
            words = words[1:]
    if not words or os.path.basename(words[0]) != "gh":
        return False
    rest, skip = [], False
    for w in words[1:]:     # -R owner/name may sit before the subcommand
        if not skip and w not in ("-R", "--repo"):
            rest.append(w)
        skip = w in ("-R", "--repo")
    if rest[:2] == ["pr", "merge"]:
        return not set(rest) & {"--help", "-h", "--disable-auto"}
    if rest[:1] == ["api"] and any(re.search(r"pulls/[^/]+/merge$", w) for w in rest):
        return any(re.fullmatch(r"(-X|--method=)?PUT|-[fF].*|--(raw-)?field(=.*)?|--input(=.*)?", w) for w in rest)
    return False


def main(data):
    command = (data.get("tool_input") or {}).get("command") or ""
    if "merge" not in command or common.guards_off():
        return
    # Read as written, and with the variables filled in: `G=gh; $G pr merge` is a merge too, and `${U##*/}`,
    # which cannot be filled in, is still a number's place in the address.
    readings = (commands(command), commands(command, session_env(command)))
    if any(merges(words) for reading in readings for words in reading if words):
        script = Path(__file__).resolve().parent / "merge.py"
        common.deny("A pull request is merged only after its checks have finished and passed, and `gh pr merge` "
                    f"does not wait for that. Use `python3 {script} <number> [-R owner/name] [--delete-branch]`: it "
                    "reads the checks and any hold, then squash-merges, or says why not. A merge of a plugin change then "
                    "publishes it, which takes a few minutes: give the command 10. " + common.SWITCH)


if __name__ == "__main__":
    common.run_guard("merge_guard", main)
