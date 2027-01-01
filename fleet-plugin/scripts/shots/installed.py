"""What the tools installed on a device and have not yet seen gone, in `~/.humanshaped/shots/installed.json`. A line is written
before an install and taken out after the device says the copy is removed, so a run that was killed leaves its line, and the
next lane on that device removes it first. `shots.py tidy` does that on demand."""
from __future__ import annotations

import contextlib
import json
import os

from shots import store


def path():
    return store.home() / "installed.json"


def read():
    try:
        found = json.loads(path().read_text())
        return [r for r in found if isinstance(r, dict) and r.get("device") and r.get("build")]
    except (OSError, ValueError, TypeError):
        return []


@contextlib.contextmanager
def changing():
    """The lines, to change in place, with no other run writing meanwhile."""
    path().parent.mkdir(parents=True, exist_ok=True)
    with open(path().with_suffix(".lock"), "w") as lock:
        with contextlib.suppress(ImportError):
            import fcntl
            fcntl.flock(lock, fcntl.LOCK_EX)
        rows = read()
        yield rows
        tmp = path().with_suffix(f".{os.getpid()}.tmp")
        tmp.write_text(json.dumps(rows, indent=1) + "\n")
        tmp.replace(path())


def note(device, build):
    with changing() as rows:
        if {"device": device, "build": build} not in rows:
            rows.append({"device": device, "build": build})


def clear(device, build):
    with changing() as rows:
        rows[:] = [r for r in rows if (r["device"], r["build"]) != (device, build)]


def owed(device=None):
    """The builds still written against `device`, or every (device, build)."""
    if device is None:
        return [(r["device"], r["build"]) for r in read()]
    return [r["build"] for r in read() if r["device"] == device]
