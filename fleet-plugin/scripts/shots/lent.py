"""The owner's phone is used only inside a loan that ends (`shots.py lend duo`). `~/.humanshaped/shots/lent.json` holds, for each
device, the moment its loan ends."""
from __future__ import annotations

import json
import time

from shots import store

DEVICES = ("duo",)
LONGEST = 240       # minutes


def path():
    return store.home() / "lent.json"


def read():
    try:
        found = json.loads(path().read_text())
    except (OSError, ValueError):
        return {}
    return found if isinstance(found, dict) else {}


def until(name, now=None):
    """The moment the loan of `name` ends, or None when it is not lent now."""
    try:
        end = float(read()[name]["until"])
    except (KeyError, TypeError, ValueError):
        return None
    return end if end > (now or time.time()) else None


def give(name, minutes, now=None):
    if name not in DEVICES:
        raise RuntimeError(f"only {', '.join(DEVICES)} is lent")
    if not 0 < minutes <= LONGEST:
        raise RuntimeError(f"a loan is 1 to {LONGEST} minutes")
    rows = read()
    rows[name] = {"until": (now or time.time()) + minutes * 60}
    path().parent.mkdir(parents=True, exist_ok=True)
    path().write_text(json.dumps(rows) + "\n")
    return rows[name]["until"]


def end(name):
    rows = read()
    if rows.pop(name, None) is not None:
        path().write_text(json.dumps(rows) + "\n")
