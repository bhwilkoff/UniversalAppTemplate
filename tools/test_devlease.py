"""Who gets a device when several sessions want it at once.

    python3 tools/test_devlease.py
    DEVLEASE_DIR=<folder holding another devlease.py> python3 tools/test_devlease.py

Measures: how many contenders are told "it is yours", and whether the file agrees.
If this fails: two sessions can drive one device and each will report the other's
app as a bug in its own. Do not run two sessions on the bench until it passes.

The second form runs the same rounds against another copy. The version this repo had
before December 2026 fails the first two tests.
"""
import contextlib
import fcntl
import io
import json
import multiprocessing as mp
import os
import sys
import tempfile
import time
import unittest
from pathlib import Path

os.environ["DEVICE_LEASE_DIR"] = tempfile.mkdtemp(prefix="test-devlease-")
os.environ.pop("DEVICE_LEASE_HOLDER_PID", None)
os.environ["CLAUDE_CONFIG_DIR"] = os.environ["DEVICE_LEASE_DIR"]      # no plugin: no GitHub is asked
sys.dont_write_bytecode = True
sys.path.insert(0, os.environ.get("DEVLEASE_DIR") or str(Path(__file__).resolve().parent))
import devlease  # noqa: E402

DIR = Path(os.environ["DEVICE_LEASE_DIR"])
CONTENDERS, ROUNDS = 3, 60


def contend(names, start, done, results):
    for name in names:
        start.wait(30)
        until = time.time() + 0.002          # let every contender leave the barrier
        while time.time() < until:
            pass
        results.put((name, os.getpid(), devlease.try_lease(name, "race")[0]))
        done.wait(30)                        # stay alive: a dead winner frees the lease


def race(names):
    """{name: pids told they won}, with the contenders held alive to the end."""
    ctx = mp.get_context("fork")
    start, done, results = ctx.Barrier(CONTENDERS), ctx.Barrier(CONTENDERS + 1), ctx.Queue()
    procs = [ctx.Process(target=contend, args=(names, start, done, results), daemon=True)
             for _ in range(CONTENDERS)]
    for p in procs:
        p.start()
    won, wrong = {}, []
    for name in names:
        got = [results.get(timeout=30) for _ in procs]
        won[name] = [pid for n, pid, ok in got if ok]
        on_file = (devlease.read(name) or {}).get("pid")
        if won[name] != [on_file]:
            wrong.append(f"{name}: told yes {won[name]}, file says {on_file}")
        done.wait(30)
    for p in procs:
        p.join(30)
    return wrong


class Contention(unittest.TestCase):
    def test_a_free_device_has_one_winner_and_the_file_names_it(self):
        self.assertEqual(race([f"free{i}" for i in range(ROUNDS)]), [])

    def test_an_expired_lease_is_taken_over_by_one_contender(self):
        names = [f"stale{i}" for i in range(ROUNDS)]
        for n in names:
            (DIR / f"{n}.json").write_text(json.dumps(
                {"owner": "gone", "pid": 1, "task": "", "acquired": 0, "expires": 1}))
        self.assertEqual(race(names), [])


class Ownership(unittest.TestCase):
    def peer(self, name, **more):
        """A live lease held by a process that is running and is not us."""
        (DIR / f"{name}.json").write_text(json.dumps(
            {"owner": "peer", "pid": os.getppid(), "task": "their work",
             "acquired": time.time(), "expires": time.time() + 60, **more}))

    def test_a_live_lease_is_refused_by_name_and_left_alone(self):
        self.peer("held")
        ok, who = devlease.try_lease("held")
        self.assertFalse(ok)
        self.assertIn("peer", who)
        self.assertIn("their work", who)
        self.assertFalse(devlease.release("held"))
        self.assertFalse(devlease.renew("held"))
        self.assertEqual(devlease.read("held")["owner"], "peer")

    def test_a_wrapper_inside_a_suite_passes_both_leases_down(self):
        self.peer("suite")
        os.environ["DEVICE_LEASE_HOLDER_PID"] = str(os.getppid())
        self.addCleanup(os.environ.pop, "DEVICE_LEASE_HOLDER_PID", None)
        self.assertTrue(devlease.try_lease("suite")[0])
        self.assertEqual(devlease.child_env()["DEVICE_LEASE_HOLDER_PID"], f"{os.getppid()},{os.getpid()}")
        self.assertEqual(devlease.read("suite")["pid"], os.getppid(), "an inherited lease was rewritten")

    def test_a_tool_that_ignores_the_lock_is_not_overwritten(self):
        """Its lease lands between our read and our write."""
        real = devlease.read

        def read_then_peer_arrives(dev):
            devlease.read = real
            out = real(dev)
            os.unlink(DIR / f"{dev}.json") if (DIR / f"{dev}.json").exists() else None
            real_link = os.link

            def link(a, b):
                os.link = real_link
                self.peer(dev)
                return real_link(a, b)
            os.link = link
            return out
        devlease.read = read_then_peer_arrives
        self.assertFalse(devlease.try_lease("old-tool")[0])
        self.assertEqual(real("old-tool")["owner"], "peer")


class Sleep(unittest.TestCase):
    """If one fails: closing the Mac's lid in the middle of a run can put two sessions on
    one device, or leave a running session without its lease for good."""

    def slept(self, name, awake_too=False):
        """The file as it reads after a long sleep: the wall clock ran, the awake one did not."""
        d = json.loads((DIR / f"{name}.json").read_text())
        d["expires"] = time.time() - 3600
        if awake_too:
            d["awake"] = [0, 1]
        (DIR / f"{name}.json").write_text(json.dumps(d))

    def peer_takes(self, name):
        with mp.get_context("fork").Pool(1) as pool:
            return pool.apply(devlease.try_lease, (name,))[0]

    def test_a_peer_cannot_take_a_device_whose_holder_only_slept(self):
        self.assertTrue(devlease.try_lease("nap")[0])
        self.slept("nap")
        self.assertFalse(self.peer_takes("nap"))

    def test_a_holder_that_stopped_renewing_while_awake_does_lose_it(self):
        self.assertTrue(devlease.try_lease("hung")[0])
        self.slept("hung", awake_too=True)
        self.assertTrue(self.peer_takes("hung"))

    def test_renew_takes_back_a_lapsed_lease_nobody_else_has(self):
        self.assertTrue(devlease.try_lease("lapsed", "mine")[0])
        self.slept("lapsed", awake_too=True)
        self.assertTrue(devlease.renew("lapsed"))
        self.assertEqual(devlease.read("lapsed")["task"], "mine")
        (DIR / "lapsed.json").unlink()
        self.assertTrue(devlease.renew("lapsed"))
        self.assertEqual(devlease.read("lapsed")["pid"], os.getpid())

    def test_renew_never_takes_a_device_from_a_peer(self):
        self.assertTrue(devlease.try_lease("moved")[0])
        Ownership.peer(self, "moved")
        self.assertFalse(devlease.renew("moved"))
        self.assertEqual(devlease.read("moved")["owner"], "peer")
        devlease.release("moved")
        (DIR / "moved.json").unlink()
        self.assertFalse(devlease.renew("moved"), "a released device was taken again")

    def test_a_run_that_lost_its_device_is_stopped(self):
        said = io.StringIO()
        with self.assertRaises(KeyboardInterrupt), contextlib.redirect_stderr(said):
            with devlease.hold(["lost"], ttl=0.3):
                Ownership.peer(self, "lost")
                time.sleep(5)
        self.assertIn("peer", said.getvalue())
        self.assertEqual(devlease.read("lost")["owner"], "peer")


class StuckPeer(unittest.TestCase):
    def test_a_lock_that_is_never_freed_does_not_hang_us(self):
        """The holder of the lock is alive but stopped. Without a limit every session waits."""
        self.assertTrue(devlease.try_lease("before")[0])
        wait, devlease.LOCK_WAIT = getattr(devlease, "LOCK_WAIT", 5), 0.2
        self.addCleanup(setattr, devlease, "LOCK_WAIT", wait)
        with open(DIR / ".lock", "w") as f:
            fcntl.flock(f, fcntl.LOCK_EX)
            ok, why = devlease.try_lease("blocked")
            self.assertFalse(ok)
            self.assertIn(".lock", why)
            with self.assertRaises(TimeoutError):       # not False, which would mean "lost"
                devlease.renew("before")
        self.assertTrue(devlease.renew("before"))


class Load(unittest.TestCase):
    def test_a_busy_mac_is_reported_with_the_number(self):
        ci, load, plat = os.environ.pop("CI", None), os.getloadavg, sys.platform
        os.getloadavg, sys.platform = (lambda: (9.5, 1, 1)), "darwin"
        try:
            self.assertIn("9.5", devlease.mac_busy(8))
            self.assertNotIn("load", devlease.mac_busy(20))
        finally:
            os.getloadavg, sys.platform = load, plat
            if ci is not None:
                os.environ["CI"] = ci


if __name__ == "__main__":
    unittest.main()
