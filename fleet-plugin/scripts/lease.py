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
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import common  # noqa: E402


def mine(lease: dict, session: str, pid: int) -> bool:
    return (bool(session) and lease.get("session") == session) or lease.get("pid") == pid


def write(rules, name: str, record: dict) -> bool:
    """Create the lease as devlease.py does: link() fails if a tool that takes no lock
    got there first. Call under rules._locked()."""
    path, tmp = common.lease_dir() / f"{name}.json", common.lease_dir() / f".{name}.{os.getpid()}.new"
    try:
        tmp.write_text(json.dumps(record))
        path.unlink(missing_ok=True)        # ours already, expired, or a dead holder's
        os.link(tmp, path)
        return True
    except FileExistsError:
        return False
    finally:
        tmp.unlink(missing_ok=True)


def take(name: str, task: str, minutes: int, session: str, pid: int) -> tuple[bool, str]:
    rules = common.devlease()
    common.lease_dir().mkdir(parents=True, exist_ok=True)
    with rules._locked():
        group = next((g for g in common.device_groups(os.getcwd()) if name in g["names"]), None)
        for other in sorted(group["names"] if group else {name}):    # one device, whatever it is called
            held = common.live_lease(other)
            if held and not mine(held, session, pid):
                return False, f"{name} is held by {held.get('owner', '?')}: {held.get('task') or 'unnamed work'}"
        if group and group["never"]:
            return False, f"{name} is a personal device that is never touched"
        if group and group["app_only"] and not task.strip():
            return False, f"{name} is the owner's personal phone: say what {name}-specific work it is for (--task)"
        record = rules._record(task, minutes * 60)     # both clocks: sleep does not free it
        record.update(owner=os.environ.get("DEVICE_LEASE_OWNER") or Path.cwd().name.lower(), pid=pid,
                      session=session)
        if not write(rules, name, record):
            return False, f"{name} was taken just now by another tool"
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
            with common.devlease()._locked():          # read and removed in one step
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
    import fresh
    if a.names and fresh.gate():            # no device on an old guard
        print("A newer fleet guard was merged; publishing it before any device is touched (a few minutes).", flush=True)
        ok, line = fresh.publish()
        print(line)
        why = fresh.gate()
        if not ok or why:
            print(f"Not taken: {why or line}")
            return 1
    for name in a.names:
        try:
            ok, message = take(name, a.task, a.minutes, session, pid)
        except OSError as err:                  # a stuck lock, or a folder that cannot be written
            ok, message = False, f"could not take {name}: {err}"
        print(message)
        code = code if ok else 1
    if code == 0 and a.names:
        print(f"For a runner that takes its own lease, prefix it with DEVICE_LEASE_HOLDER_PID={pid}")
    return code


if __name__ == "__main__":
    sys.exit(main())
