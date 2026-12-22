"""Shared by every script in the fleet plugin. Standard library only, no network.

State lives under ~/.humanshaped/fleet (FLEET_STATE_DIR overrides it, for tests).
A guard built on run_guard() can add context or deny; if it crashes it exits 0,
logs one line, and the next session brief reports it.
"""
from __future__ import annotations

import contextlib
import json
import os
import subprocess
import sys
import time
from pathlib import Path


def state_dir() -> Path:
    return Path(os.environ.get("FLEET_STATE_DIR") or Path.home() / ".humanshaped" / "fleet")


def lease_dir() -> Path:
    return Path(os.environ.get("DEVICE_LEASE_DIR") or Path.home() / ".device-lease")


def read_json(path, default=None):
    try:
        return json.loads(Path(path).read_text())
    except (OSError, ValueError):
        return default


def write_json(path, data) -> None:
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_name(f"{path.name}.{os.getpid()}.tmp")
    tmp.write_text(json.dumps(data))
    os.replace(tmp, path)


def config() -> dict:
    """~/.humanshaped/fleet/config.json: this machine's facts. Absent means none
    of the machine rules apply. Present and unreadable is an error worth seeing."""
    path = state_dir() / "config.json"
    if not path.exists():
        return {}
    data = json.loads(path.read_text())
    if not isinstance(data, dict):
        raise ValueError("config.json is not an object")
    return data


def bench() -> dict:
    """{lease name: entry} from the machine's bench manifest (tools/bench.py's format)."""
    path = Path(os.environ.get("DEVICE_BENCH") or Path.home() / ".device-bench.json")
    if not path.exists():
        return {}
    data = json.loads(path.read_text())
    return {k: v for k, v in data.get("devices", data).items() if isinstance(v, dict)}


def is_never(entry: dict) -> bool:
    return bool(entry.get("never")) or entry.get("role") == "owner-personal-never-touch"


def log_error(where: str, message: str) -> None:
    with contextlib.suppress(OSError):
        state_dir().mkdir(parents=True, exist_ok=True)
        line = f"{int(time.time())}\t{where}\t{' '.join(str(message).split())[:300]}\n"
        with open(state_dir() / "guard-errors.log", "a") as f:
            f.write(line)


def deny(reason: str) -> None:
    print(json.dumps({"hookSpecificOutput": {
        "hookEventName": "PreToolUse", "permissionDecision": "deny",
        "permissionDecisionReason": reason}}))


def add_context(text: str) -> None:
    print(json.dumps({"hookSpecificOutput": {
        "hookEventName": "PreToolUse", "additionalContext": text}}))


def run_guard(name: str, main) -> None:
    """Run main(input). Never exits non-zero, so a broken guard never stops work."""
    try:
        data = json.load(sys.stdin)
        if not isinstance(data, dict):
            raise ValueError("hook input is not an object")
        main(data)
    except Exception as err:  # noqa: BLE001
        log_error(name, f"{type(err).__name__}: {err}")
    sys.exit(0)


def pid_alive(pid) -> bool:
    try:
        os.kill(int(pid), 0)
    except ProcessLookupError:
        return False
    except (PermissionError, OSError):
        return True
    except (TypeError, ValueError):
        return False
    return True


def process_table() -> dict:
    """{pid: (parent pid, command name)}."""
    out = subprocess.run(["ps", "-axo", "pid=,ppid=,comm="], capture_output=True, text=True, timeout=2).stdout
    table = {}
    for line in out.splitlines():
        parts = line.split(None, 2)
        if len(parts) == 3:
            table[int(parts[0])] = (int(parts[1]), parts[2])
    return table


def session_pid() -> int:
    """The Claude Code process this script runs under."""
    for var in ("FLEET_SESSION_PID", "CLAUDE_PID"):
        if (os.environ.get(var) or "").isdigit():
            return int(os.environ[var])
    table, pid = process_table(), os.getppid()
    while pid in table:
        parent, name = table[pid]
        if os.path.basename(name) == "claude":
            return pid
        pid = parent
    return os.getppid()


def descends_from(pid, ancestor) -> bool:
    try:
        pid, ancestor = int(pid), int(ancestor)
    except (TypeError, ValueError):
        return False
    if pid == ancestor:
        return True
    table = process_table()
    for _ in range(64):
        if pid not in table:
            return False
        pid = table[pid][0]
        if pid == ancestor:
            return True
    return False


def live_lease(name: str) -> dict | None:
    """The lease on a device, or None when free, expired, or its holder is gone."""
    data = read_json(lease_dir() / f"{name}.json")
    if not isinstance(data, dict) or data.get("expires", 0) < time.time() or not pid_alive(data.get("pid")):
        return None
    return data


@contextlib.contextmanager
def locked(name: str):
    """One writer at a time: parallel tool calls run their hooks in parallel."""
    import fcntl
    state_dir().mkdir(parents=True, exist_ok=True)
    with open(state_dir() / f".{name}.lock", "w") as f:
        fcntl.flock(f, fcntl.LOCK_EX)
        try:
            yield
        finally:
            fcntl.flock(f, fcntl.LOCK_UN)
