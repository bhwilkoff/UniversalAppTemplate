"""The parts of shots.py. The command is ../shots.py."""

import os
import re
import shutil
import tempfile
import time
from pathlib import Path

ENGINE = 1      # raised when a picture taken the old way should be taken again


class LeftRunning(RuntimeError):
    """Something of ours is still running or still installed on a device, or it was not put back as it was."""
    unsafe = True


def left(what, exc=None):
    """Say that a lane could not clean up. `exc` is `sys.exc_info()` of an error already on its way: that error goes on, marked
    `unsafe`, and this is printed in capitals beside it. With none, LeftRunning is raised."""
    if exc and exc[1] is not None:
        exc[1].unsafe = True
        print(f"LEFT BEHIND: {what}".upper(), flush=True)
        return
    raise LeftRunning(what)


def sweep(folder=None, now=None):
    """Delete the temporary folders a killed run left: ours, older than a day, whose process is gone. One of the phone's holds
    pictures of the phone."""
    now = now or time.time()
    for path in Path(folder or tempfile.gettempdir()).glob("shots-*"):
        named = re.fullmatch(r"shots-(?:sim|mac|ios|tvos|android|roku|run|windows-frames)-(?:(\d+)-)?[a-z0-9_]{8}", path.name)
        try:
            if not named or not path.is_dir() or now - path.stat().st_mtime < 86400 or running(named[1]):
                continue
        except OSError:
            continue
        shutil.rmtree(path, ignore_errors=True)


def running(pid):
    if os.name == "nt":         # signal 0 ends a process there, and a GitHub machine is thrown away
        return True
    if not pid:
        return False
    try:
        os.kill(int(pid), 0)
    except ProcessLookupError:
        return False
    except OSError:
        return True
    return True
