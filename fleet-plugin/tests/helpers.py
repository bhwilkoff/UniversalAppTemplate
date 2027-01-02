"""Run the plugin's scripts the way Claude Code does: hook input on stdin, a
temporary home, state folder, lease folder, and bench."""
import json
import os
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

PLUGIN = Path(__file__).resolve().parent.parent
SCRIPTS = PLUGIN / "scripts"
# A test that takes a fake device in this process asks nothing of the plugin installed on this computer,
# which would ask GitHub whether a newer guard exists (devlease.py).
os.environ["CLAUDE_CONFIG_DIR"] = str(Path(tempfile.gettempdir()) / "fleet-tests-have-no-claude")


def facts(**changes):
    """An 8 GB, 8-core Mac with room to work, whatever the computer running the test is doing."""
    return json.dumps({"cpus": 8, "ram": 8, "load": 3, "free": 40, "swap": 1, "pressure": 1, "disk": 90, **changes})


class Case(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.tmp = Path(tmp.name).resolve()
        self.state = self.tmp / "state"
        self.leases = self.tmp / "leases"
        self.home = self.tmp / "home"
        for d in (self.state, self.leases, self.home):
            d.mkdir()
        self.env = {k: v for k, v in os.environ.items()
                    if not k.startswith(("CLAUDE", "GIT_", "FLEET_", "DEVICE_", "GH_", "GITHUB_"))}
        self.env.update(HOME=str(self.home), FLEET_STATE_DIR=str(self.state), DEVICE_LEASE_DIR=str(self.leases),
                        DEVICE_BENCH=str(self.tmp / "bench.json"), FLEET_SESSION_PID=str(os.getpid()),
                        # This machine's own sessions are not seen. FLEET_STATE_DIR also makes
                        # scripts/machine.py refuse to signal anything.
                        FLEET_ONLY_SESSIONS="none", MAC_FACTS=facts(),
                        GIT_CONFIG_GLOBAL=os.devnull, GIT_CONFIG_NOSYSTEM="1",
                        GIT_AUTHOR_NAME="t", GIT_AUTHOR_EMAIL="t@example.com",
                        GIT_COMMITTER_NAME="t", GIT_COMMITTER_EMAIL="t@example.com")

    def config(self, **values):
        (self.state / "config.json").write_text(json.dumps(values))

    def bench(self, **devices):
        (self.tmp / "bench.json").write_text(json.dumps({"devices": devices}))

    def lease(self, name, pid=None, session=None, owner="peer", seconds=600):
        import time
        (self.leases / f"{name}.json").write_text(json.dumps({
            "owner": owner, "pid": pid or os.getpid(), "session": session, "task": "work",
            "acquired": time.time(), "expires": time.time() + seconds}))

    def script(self, name, data, *args, cwd=None):
        r = subprocess.run([sys.executable, str(SCRIPTS / name), *args], env=self.env, cwd=cwd or self.tmp,
                           input=data if isinstance(data, str) else json.dumps(data),
                           capture_output=True, text=True, timeout=60)
        self.assertEqual(r.returncode, 0, f"{name} exited {r.returncode}: {r.stderr}")
        return r.stdout

    def errors(self):
        p = self.state / "guard-errors.log"
        return p.read_text() if p.exists() else ""


def decision(out):
    """(denial reason or None, added context or None)."""
    if not out.strip():
        return None, None
    h = json.loads(out)["hookSpecificOutput"]
    assert h.get("permissionDecision") in (None, "deny"), "a guard never returns allow or ask"
    reason = h.get("permissionDecisionReason") if h.get("permissionDecision") == "deny" else None
    return reason, h.get("additionalContext")
