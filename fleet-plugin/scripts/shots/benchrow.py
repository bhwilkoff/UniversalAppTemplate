"""The one gate every device passes before a lane sends it anything, and the only code of the engine that reads the bench.

The bench is `$DEVICE_BENCH`, else this Mac's `~/.device-bench.json`: one row a device. A row marked `never`, or the role
`owner-personal-never-touch`, is refused whatever else it says. `may` answers with the row, or raises with the reason; nothing
is sent to a device it refuses. It does not look at the device: a lane asks that itself, with reads only."""
from __future__ import annotations

import json
import os
from pathlib import Path

from shots import lent

# Every thing a tool does to a device, one list for all of them. A job written on a row names those that would disturb it.
ACTS = ("query", "tree", "front", "display", "settings", "sound", "install", "stop", "restart", "network", "update")
# What each lane does.
LANE_ACTS = {"android": ("query", "tree", "front", "display", "settings", "sound", "install"),
             "androidtv": ("query", "tree", "front", "display", "settings", "sound", "install"),
             "ios": ("query", "front", "install", "stop"), "ipad": ("query", "front", "install", "stop"),
             "duo": ("query", "front", "install"), "tvos": ("query", "front", "display", "install", "stop"),
             "roku": ("query", "front", "install"), "windows": ("query", "front", "install")}
NEVER = "owner-personal-never-touch"
SAME = ("udid", "serial", "address", "ssh")     # what makes two rows one device


class Refused(RuntimeError):
    """The device is not to be touched now. No screen's try is used up, and the lane is not counted as broken."""
    away = True


def home_file():
    return Path.home() / ".device-bench.json"


def files():
    """The file in force, and this Mac's own beside it: a never mark counts in either."""
    named = os.environ.get("DEVICE_BENCH")
    return [Path(named), home_file()] if named else [home_file()]


def read(path):
    if not path.is_file():
        return {}
    try:
        data = json.loads(path.read_text())
        found = data.get("devices", data)
        return {name: row for name, row in found.items() if isinstance(row, dict)}
    except (OSError, ValueError, AttributeError) as err:
        raise Refused(f"the bench file {path} cannot be read ({type(err).__name__}), so no device is touched")


def rows():
    """{name: row} of the file in force."""
    return read(files()[0])


def marked(name, row):
    """Whether any file marks this device never to be touched, under this name or under another name for the same one."""
    for path in files():
        for other, said in read(path).items():
            same = other == name or any(row.get(key) and said.get(key) == row.get(key) for key in SAME)
            if same and (said.get("never") or said.get("role") == NEVER):
                return True
    return False


def disturbed(row, acts):
    """The first job of the device that one of `acts` would disturb, or None. A job that names none needs them all."""
    for job in row.get("jobs") or []:
        if set(acts) & set((job.get("needs") if isinstance(job, dict) else None) or ACTS):
            return (job.get("what") if isinstance(job, dict) else job) or "has a job"
    return None


def may(name, acts, lane):
    """The row of a device this lane may touch, or Refused."""
    row = rows().get(name)
    if row is None:
        raise Refused(f"{name} is not on this Mac's bench")
    if marked(name, row):
        raise Refused(f"{name} is marked never to be touched")
    if row.get("use") == "app-only" and lane != "duo":
        raise Refused(f"{name} is used for named apps only, and this is not that lane")
    if row.get("role") == "owner-watches" and row.get("platform") != "macos" and not lent.until(name):
        raise Refused(f"{name} is the owner's to watch, and it is not lent"
                      + (": `shots.py lend duo --minutes 60`, only after the owner says it is set down" if name == "duo" else ""))
    job = disturbed(row, acts)
    if job:
        raise Refused(f"{name} {job}, and this would disturb it")
    return row
