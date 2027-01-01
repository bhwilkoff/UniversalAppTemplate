"""An outbound firewall on this Mac asks its owner about an app it does not know. This reads whether it has already been told
to let a capture build connect, and never writes its rules or settings.

LuLu keeps a rule for an app signed with a certificate under `<signing id>:<the signing certificate's name>`
(`Rule.generateKey` and `Process.generateKey` in objective-see/LuLu; an Apple Development certificate counts). Neither the
path nor the code is part of it, so one Allow lasts through every rebuild signed with the same id and certificate. An ad hoc
build is kept by its path instead, so it is not accepted here. Its rules are a keyed archive anyone on the Mac may read."""
from __future__ import annotations

import plistlib
import subprocess
from pathlib import Path

RULES = Path("/Library/Objective-See/LuLu/rules.plist")
SETTINGS = RULES.with_name("preferences.plist")
LULU = "com.objective-see.lulu|/LuLu.app/"
OTHERS = "at.obdev.littlesnitch|/Little Snitch"     # what these allow cannot be read
ALLOW = 1


def running(pattern):
    """Whether a process matches. No answer counts as yes."""
    try:
        return subprocess.run(["pgrep", "-f", pattern], capture_output=True, timeout=30).returncode != 1
    except (OSError, subprocess.SubprocessError):
        return True


def asking():
    """The firewall that would ask about a new app now, or None."""
    if running(OTHERS):
        return "Little Snitch"
    if not running(LULU):
        return None
    try:
        if plistlib.loads(SETTINGS.read_bytes()).get("disabled"):
            return None
    except (OSError, ValueError, plistlib.InvalidFileException):
        pass
    return "LuLu"


def unarchive(data):
    """A keyed archive as plain dicts, lists, and values."""
    archive = plistlib.loads(data)
    objects = archive["$objects"]

    def value(x):
        if isinstance(x, plistlib.UID):
            x = objects[x.data]
        if x == "$null":
            return None
        if not isinstance(x, dict):
            return x
        if "NS.keys" in x:
            return {value(k): value(v) for k, v in zip(x["NS.keys"], x["NS.objects"])}
        if "NS.objects" in x:
            return [value(v) for v in x["NS.objects"]]
        if "NS.string" in x:
            return x["NS.string"]
        return {k: value(v) for k, v in x.items() if k != "$class"}

    return value(archive["$top"]["root"])


def allowed(key, path=None):
    """Whether LuLu lets `key` connect anywhere, for good: a rule to allow any address and port, not switched off, not for one
    process or until a time, and no rule that blocks it. Rules that cannot be read allow nothing."""
    try:
        rules = (unarchive(Path(path or RULES).read_bytes()).get(key) or {}).get("rules") or []
        live = [r for r in rules if not r.get("isDisabled")]
        if any(r.get("action") != ALLOW for r in live):
            return False
        return any(r.get("endpointAddr") == "*" and r.get("endpointPort") == "*" and r.get("pid") is None
                   and r.get("expiration") is None for r in live)
    except (OSError, ValueError, KeyError, TypeError, AttributeError, IndexError, plistlib.InvalidFileException):
        return False
