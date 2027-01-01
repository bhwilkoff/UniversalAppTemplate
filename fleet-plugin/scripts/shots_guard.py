#!/usr/bin/env python3
"""PreToolUse guard for Bash: pictures a desk device can take are not asked of GitHub.

The owner, January 1, 2027: "Why are we using Github runners for any picture taking right now? We have all of the devices
we need". When this Mac is lent and a device for the shapes a screenshot workflow takes is reachable, starting that
workflow by hand is denied, with the local command instead. The workflows' own runs on main and on a timer are untouched.
"""
from __future__ import annotations

import json
import re
import shutil
import subprocess
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import common  # noqa: E402
import device_guard as shell  # noqa: E402  the plugin's one shell reader

PICTURES = re.compile(r"(shots|screens)(?![a-z])[^/]*\.ya?ml$|^(reusable-)?(screen[- ]pictures|shots)", re.I)


def dispatched(command: str) -> list[str]:
    """The screenshot workflows a command starts by hand."""
    found = []
    for argv, _ in shell.commands(command):
        prog, args = shell.program(argv)
        if prog != "gh":
            continue
        words = [a for a in args if not a.startswith("-")]
        if words[:2] == ["workflow", "run"]:
            found += [w for w in words[2:] if PICTURES.search(w)]
        if words[:1] == ["api"]:
            for word in words[1:]:
                asked = re.search(r"actions/workflows/([^/]+)/dispatches", word)
                if asked and PICTURES.search(asked[1]):
                    found.append(asked[1])
    return found


def said(*command) -> str:
    try:
        done = subprocess.run(command, capture_output=True, text=True, timeout=8)
    except (OSError, subprocess.SubprocessError):
        return ""
    return done.stdout if done.returncode == 0 else ""


def lent() -> bool:
    command = shutil.which("mac-runner") or str(Path.home() / ".local/bin/mac-runner")
    return said(command, "status").split("\n", 1)[0].strip() == "On"


def row(name: str, lane: str) -> dict | None:
    """The bench row the screenshot lane would use, or None: the same gate the lane asks."""
    from shots import benchrow
    try:
        return benchrow.may(name, benchrow.LANE_ACTS[lane], lane)
    except benchrow.Refused:
        return None


def reachable(workflow: str) -> list[str]:
    """The lanes, of those this workflow takes, that a desk device can take now."""
    if "windows" in workflow.lower():
        return []
    if "android" in workflow.lower():
        pixel = row("pixel", "android")
        on = [line.split()[0] for line in said("adb", "devices").splitlines()[1:] if line.strip().endswith("device")]
        return ["android"] if pixel and pixel.get("serial") in on else []
    lanes = ["mac"] if sys.platform == "darwin" else []
    listed = None
    for lane, name in (("ios", "iphone"), ("ipad", "ipad")):
        device = row(name, lane)
        if not device:
            continue
        if listed is None:
            listed = [line for line in said("xcrun", "devicectl", "list", "devices").splitlines()
                      if re.search(r"\b(available|connected)\b", line)]
        ids = [str(device[k]) for k in ("udid", "identifier") if device.get(k)] + list(device.get("identifiers") or [])
        if any(i in line for i in ids for line in listed):
            lanes.append(lane)
    return lanes


def problem(command: str) -> str | None:
    workflows = dispatched(command)
    if not workflows or not lent():
        return None
    lanes = list(dict.fromkeys(lane for workflow in workflows for lane in reachable(workflow)))
    if not lanes:
        return None
    ask = "; ".join(f"python3 {HERE / 'shots.py'} run --lane {lane} --since origin/main" for lane in lanes)
    return (f"desk devices can take these pictures now ({', '.join(lanes)}), so GitHub is not asked. In the app's folder: {ask}"
            + ("; and `--lane web` for the web's" if "mac" in lanes else "")
            + ". Lanes with no device here are taken by the runs on main and on the timer.")


def main(data: dict) -> None:
    if data.get("tool_name") != "Bash" or common.guards_off():
        return
    found = problem(str((data.get("tool_input") or {}).get("command") or ""))
    if found:
        common.deny(f"Blocked by the fleet screenshot guard: {found} {common.SWITCH}")


if __name__ == "__main__":
    common.run_guard("shots_guard", main)
