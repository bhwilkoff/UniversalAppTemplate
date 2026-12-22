#!/usr/bin/env python3
"""Hold a device for this session, in the same ~/.device-lease/ files devlease.py uses.

A runner (tools/devlease.py) leases for the length of one process. This holds a
device for the session, for the commands typed one at a time: the holder is the
Claude Code process, so the lease ends with the session or when its time is up.

  python3 lease.py take ipad atv --task "check the player" [--minutes 30]
  python3 lease.py release ipad          (or: release --all)
  python3 lease.py status
"""
from __future__ import annotations

import argparse
import json
import os
import sys
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import common  # noqa: E402


def mine(lease: dict, session: str, pid: int) -> bool:
    return (bool(session) and lease.get("session") == session) or lease.get("pid") == pid


def lease_lock():
    """The lock every tool that writes these files takes (tools/devlease.py)."""
    return common.locked("", common.lease_dir())


def take(name: str, task: str, minutes: int, session: str, pid: int) -> tuple[bool, str]:
    with lease_lock():
        group = next((g for g in common.device_groups(os.getcwd()) if name in g["names"]), None)
        for other in sorted(group["names"] if group else {name}):    # one device, whatever it is called
            held = common.live_lease(other)
            if held and not mine(held, session, pid):
                return False, f"{name} is held by {held.get('owner', '?')}: {held.get('task') or 'unnamed work'}"
        if group and group["never"]:
            return False, f"{name} is a personal device that is never touched"
        if group and group["app_only"] and not task.strip():
            return False, f"{name} is the owner's personal phone: say what {name}-specific work it is for (--task)"
        common.lease_dir().mkdir(parents=True, exist_ok=True)
        common.write_json(common.lease_dir() / f"{name}.json", {
            "owner": os.environ.get("DEVICE_LEASE_OWNER") or Path.cwd().name.lower(), "pid": pid,
            "session": session, "task": task, "acquired": time.time(), "expires": time.time() + minutes * 60})
    return True, f"{name} is yours for {minutes} minutes"


def main(argv=None) -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("action", choices=["take", "release", "status"])
    ap.add_argument("names", nargs="*")
    ap.add_argument("--task", default="")
    ap.add_argument("--minutes", type=int, default=30)
    ap.add_argument("--all", action="store_true")
    a = ap.parse_args(argv)
    session, pid = os.environ.get("CLAUDE_CODE_SESSION_ID", ""), common.session_pid()
    if a.action == "status":
        for path in sorted(common.lease_dir().glob("*.json")) if common.lease_dir().is_dir() else []:
            held = common.live_lease(path.stem)
            print(f"{path.stem}: " + (f"{held.get('owner')}: {held.get('task') or 'unnamed'}" if held else "free"))
        return 0
    if a.action == "release":
        names = a.names or ([p.stem for p in common.lease_dir().glob("*.json")] if a.all else [])
        for name in names:
            with lease_lock():          # read and removed in one step
                held = common.live_lease(name)
                ours = bool(held) and mine(held, session, pid)
                if ours:
                    (common.lease_dir() / f"{name}.json").unlink(missing_ok=True)
            if ours:
                print(f"released {name}")
            elif not a.all:
                print(f"{name} is not held by this session")
        return 0
    code = 0
    for name in a.names:
        ok, message = take(name, a.task, a.minutes, session, pid)
        print(message)
        code = code if ok else 1
    if code == 0 and a.names:
        print(f"For a runner that takes its own lease, prefix it with DEVICE_LEASE_HOLDER_PID={pid}")
    return code


if __name__ == "__main__":
    sys.exit(main())
