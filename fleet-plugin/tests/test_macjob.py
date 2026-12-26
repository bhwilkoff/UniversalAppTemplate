"""macjob keeps a job out of the owner's way, and cleans up only what it started.

    python3 fleet-plugin/tests/test_macjob.py

Real processes, a temporary lease folder. The focus watch is replaced by a script that
names a process as frontmost, because the real thing would mean taking the focus.
"""
import json
import os
import signal
import subprocess
import sys
import tempfile
import time
import unittest
from pathlib import Path

from helpers import facts

MAC = Path(__file__).resolve().parent.parent / "scripts" / "mac"
QUIET = "import time; print('0 -1', flush=True); time.sleep(60)"
# Leaves the group, then loses its parent: the kind of process a group kill misses.
ESCAPES = ("import subprocess, sys, time\n"
           "subprocess.Popen([sys.executable, '-c', 'import time; time.sleep(60) #%s'], start_new_session=True)\n"
           "time.sleep(%s)")


def setUpModule():
    """These tests stop real processes, so they run only on GitHub's disposable machines."""
    if os.environ.get("GITHUB_ACTIONS") != "true":
        raise unittest.SkipTest("sends real signals; runs only in CI")


def pids(mark):
    out = subprocess.run(["ps", "-axo", "pid=,stat=,command="], capture_output=True, text=True).stdout
    return [int(x.split()[0]) for x in out.splitlines() if mark in x and " macjob" not in x and x.split()[1][0] != "Z"]


def wait_for(check, seconds=10):
    end = time.time() + seconds
    while time.time() < end:
        if check():
            return True
        time.sleep(0.1)
    return False


class Case(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.dir = Path(tmp.name)
        self.mark = f"mark{os.getpid()}x{time.time_ns()}"
        self.addCleanup(lambda: [os.kill(p, 9) for p in pids(self.mark)])

    def start(self, *args, watcher=QUIET, **env):
        code = ("import sys; sys.path.insert(0, %r); import macjob\n"
                "macjob.WATCHER = [sys.executable, '-c', %r]\nsys.exit(macjob.main(sys.argv[1:]))" % (str(MAC), watcher))
        base = {k: v for k, v in os.environ.items() if not k.startswith("DEVICE_") and k != "CI"}
        return subprocess.Popen([sys.executable, "-c", code, *args], text=True, stdout=subprocess.PIPE,
                                stderr=subprocess.PIPE, env={**base, "DEVICE_LEASE_DIR": str(self.dir),
                                                             "MAC_MAX_LOAD": "9999", "MAC_FACTS": facts(), **env})

    def run_job(self, *args, **kw):
        p = self.start("run", "--min-free", "0", *args, **kw)
        out, err = p.communicate(timeout=60)
        return p.returncode, out, err

    def py(self, code):
        return ["--", sys.executable, "-c", f"{code} #{self.mark}"]


class Turns(Case):
    def test_a_held_lease_skips_the_job_and_names_the_holder(self):
        (self.dir / "mac-heavy.json").write_text(json.dumps({
            "owner": "peer", "pid": os.getpid(), "task": "a build", "acquired": 0, "expires": time.time() + 60}))
        code, out, err = self.run_job("--need", "mac-heavy", *self.py("print('ran')"))
        self.assertEqual((code, out), (75, ""))
        self.assertIn("peer", err)

    @unittest.skipUnless(sys.platform == "darwin", "the load gate is for the owner's Mac")
    def test_a_loaded_mac_skips_the_job(self):
        code, out, err = self.run_job("--max-load", "0", *self.py("print('ran')"))
        self.assertEqual((code, out), (75, ""))
        self.assertIn("load", err)

    def test_a_partly_free_set_is_given_back(self):
        """Two jobs that each hold half of what the other needs would both wait for ever."""
        (self.dir / "b.json").write_text(json.dumps({
            "owner": "peer", "pid": os.getpid(), "task": "", "acquired": 0, "expires": time.time() + 60}))
        self.assertEqual(self.run_job("--need", "a,b", *self.py("1"))[0], 75)
        self.assertFalse((self.dir / "a.json").exists())

    def test_the_second_browser_job_gets_the_second_turn_and_the_job_inherits_it(self):
        (self.dir / "mac-browser-1.json").write_text(json.dumps({
            "owner": "peer", "pid": os.getpid(), "task": "", "acquired": 0, "expires": time.time() + 60}))
        inside = (f"import sys; sys.path.insert(0, {str(MAC)!r}); import devlease;"
                  "print([devlease._ours(devlease.read(n)) for n in ('mac-browser-1', 'mac-browser-2')])")
        code, out, err = self.run_job("--need", "mac-browser", *self.py(inside))
        self.assertEqual((code, out.strip()), (0, "[False, True]"), err)
        self.assertFalse((self.dir / "mac-browser-2.json").exists(), "the lease outlived the job")


class Ending(Case):
    def test_the_jobs_own_exit_code_comes_back(self):
        self.assertEqual(self.run_job(*self.py("raise SystemExit(7)"))[0], 7)

    def test_a_job_that_overruns_is_stopped(self):
        code, _, err = self.run_job("--timeout", "1", *self.py("import time; time.sleep(60)"))
        self.assertEqual(code, 77, err)
        self.assertEqual(pids(self.mark), [])

    def test_a_helper_that_left_the_group_is_stopped_and_a_bystander_is_not(self):
        bystander = subprocess.Popen(["sleep", "60"], start_new_session=True)
        self.addCleanup(bystander.wait)
        self.addCleanup(bystander.kill)
        code, _, err = self.run_job(*self.py(ESCAPES % (self.mark, 2)))
        self.assertEqual(code, 0, err)
        self.assertEqual(pids(self.mark), [])
        self.assertIsNone(bystander.poll(), "it stopped a process it did not start")

    def killed(self, *also):
        p = self.start("run", "--min-free", "0", "--need", "mac-heavy", *self.py(ESCAPES % (self.mark, 60)))
        self.assertTrue(wait_for(lambda: len(pids(self.mark)) == 2 and len(self.record()["seen"]) >= 2))
        for find in also:
            for pid in find():
                os.kill(pid, signal.SIGKILL)
        p.kill()
        p.wait()                             # not communicate(): the job still holds the pipes
        p.stdout.close()
        p.stderr.close()

    def record(self):
        files = list((self.dir / "jobs").glob("*.json"))
        return json.loads(files[0].read_text()) if files else {"seen": {}}

    def sentinels(self):
        return pids(f"sentinel {self.dir}")

    def test_kill_9_of_macjob_still_ends_the_job(self):
        self.killed()
        self.assertTrue(wait_for(lambda: not pids(self.mark)), "the job outlived a killed macjob")

    def test_the_next_run_cleans_up_when_the_sentinel_died_too(self):
        self.killed(self.sentinels)
        self.assertEqual(len(pids(self.mark)), 2, "something else cleaned up, so this proves nothing")
        self.assertEqual(self.run_job("--", "true")[0], 0)
        self.assertEqual(pids(self.mark), [])

    def test_a_reused_process_number_is_left_alone(self):
        bystander = subprocess.Popen(["sleep", "60"], start_new_session=True)
        self.addCleanup(bystander.wait)
        self.addCleanup(bystander.kill)
        (self.dir / "jobs").mkdir()
        (self.dir / "jobs" / "1.json").write_text(json.dumps({
            "macjob": 999999, "macjob_started": "then", "root": bystander.pid, "task": "old",
            "seen": {str(bystander.pid): "Mon Jan  1 00:00:00 2024"}}))
        self.run_job("--", "true")
        time.sleep(0.3)
        self.assertIsNone(bystander.poll(), "it stopped a process that only shares a number with an old job")
        self.assertEqual(list((self.dir / "jobs").glob("*.json")), [])


class Focus(Case):
    def fronts(self, whose):
        """A watcher that reports `whose` process as frontmost once the job runs."""
        return ("import subprocess, time; print('0 -1', flush=True); time.sleep(1)\n"
                "out = subprocess.run(['ps', '-axo', 'pid=,command='], capture_output=True, text=True).stdout\n"
                f"print('1', next(x.split()[0] for x in out.splitlines() if {whose!r} in x and ' macjob' not in x "
                "and 'ps -axo' not in x and 'subprocess.run' not in x), flush=True); time.sleep(60)")

    def test_a_job_that_comes_to_the_front_is_stopped(self):
        code, _, err = self.run_job(*self.py("import time; time.sleep(60)"), watcher=self.fronts(self.mark))
        self.assertEqual(code, 76, err)
        self.assertEqual(pids(self.mark), [])

    def test_a_job_does_not_run_on_unwatched(self):
        """The watcher crashes: from then on nothing would stop the job taking the focus."""
        code, _, err = self.run_job("--timeout", "20", *self.py("import time; time.sleep(60)"),
                                    watcher="import time; print('0 -1', flush=True); time.sleep(1)")
        self.assertEqual(code, 78, err)
        self.assertEqual(pids(self.mark), [])

    def test_the_owner_changing_apps_does_not_stop_the_job(self):
        other = subprocess.Popen([sys.executable, "-c", f"import time; time.sleep(60) #owner{self.mark[4:]}"])
        self.addCleanup(other.wait)
        self.addCleanup(other.kill)
        code, _, err = self.run_job(*self.py("import time; time.sleep(3)"), watcher=self.fronts(f"owner{self.mark[4:]}"))
        self.assertEqual(code, 0, err)


if __name__ == "__main__":
    unittest.main()
