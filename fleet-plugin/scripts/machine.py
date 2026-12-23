"""The real machine, as leftovers.py sees it: reading processes, and the one place that signals any.

The tests give leftovers.py a machine of their own (tests/fake_machine.py), so they never get here.
If one does by mistake, `send` still refuses. On December 22, 2026, a test that broke a rule on
purpose stopped 247 of the owner's background services. So no test's SEEN RED line may name this
file: the refusal has to hold while every other rule is broken. tests/ci_real_stop.py checks that.
"""
from __future__ import annotations

import os
import subprocess
import sys
import time
from pathlib import Path

import common


class Refused(OSError):
    pass


def refusal() -> str | None:
    """Why nothing may be signalled from here, or None."""
    env = os.environ
    if env.get("TESTPROOF"):
        return "a rule is being broken on purpose"
    if "unittest" in sys.modules:
        return "this is a test"
    disposable = env.get("GITHUB_ACTIONS") == "true" and env.get("RUNNER_ENVIRONMENT") == "github-hosted"
    if env.get("FLEET_STATE_DIR") and not (disposable and env.get("FLEET_REAL_SIGNALS") == "1"):
        return "this is a test, and the machine is not a throwaway one"
    return None


class Machine:
    mac = sys.platform == "darwin"

    def ps(self, columns: str, *flags) -> list[str]:
        return subprocess.run(["ps", "-axww", *flags, "-o", columns], capture_output=True, text=True, errors="replace",
                              timeout=3, env={**os.environ, "LC_ALL": "C", "TZ": "UTC"}).stdout.splitlines()

    def environ(self, pid: int) -> str | None:
        """" NAME=value NAME=value" on Linux, or None when it cannot be read."""
        try:
            return " " + Path(f"/proc/{pid}/environ").read_bytes().decode(errors="replace").replace("\0", " ")
        except OSError:
            return None

    def launchd(self) -> set[int] | None:
        """Processes macOS's own launchd runs as services, or None when it cannot say."""
        if not self.mac:
            return set()
        try:
            r = subprocess.run(["launchctl", "list"], capture_output=True, text=True, timeout=3)
        except (OSError, subprocess.TimeoutExpired):
            return None
        pids = {int(l.split()[0]) for l in r.stdout.splitlines() if l.split()[:1] and l.split()[0].isdigit()}
        return pids if r.returncode == 0 and pids else None

    def alive(self, pid: int) -> bool:
        return common.pid_alive(pid)

    def send(self, pid: int, sig: int) -> None:
        why = refusal() or ("that is not one ordinary process" if pid <= 1 or pid in (os.getpid(), os.getppid()) else None)
        if why:
            raise Refused(why)
        os.kill(pid, sig)

    def helper(self, args: list[str]) -> None:
        """Start a program that outlives this one."""
        subprocess.Popen(args, stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
                         start_new_session=True)

    def clock(self) -> float:
        return time.time()

    def sleep(self, seconds: float) -> None:
        time.sleep(seconds)
