"""macwin on a real covered window. Needs a Mac with the terminal's permissions, so it
runs only when asked:

    MACWIN_LIVE=1 python3 fleet-plugin/tests/test_macwin_live.py

Every verdict comes from the probe app's own event log, never from macwin's exit code.
If one fails: that action does not reach a window behind the owner's work, and an
agent relying on it would report a feature broken, or tested, that was neither.
"""
import os
import queue
import shutil
import signal
import subprocess
import sys
import tempfile
import threading
import time
import unittest
from pathlib import Path

HERE = Path(__file__).resolve().parent
MACWIN = HERE.parent / "scripts" / "mac" / "macwin"
MACJOB = MACWIN.with_name("macjob.py")


@unittest.skipUnless(os.environ.get("MACWIN_LIVE") and sys.platform == "darwin", "set MACWIN_LIVE=1 on a Mac")
class CoveredWindow(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.tmp = Path(tempfile.mkdtemp(prefix="macwin-live-"))
        cls.addClassCleanup(shutil.rmtree, cls.tmp, ignore_errors=True)
        subprocess.run(["swiftc", str(HERE / "macwin_probe.swift"), "-o", str(cls.tmp / "probe")], check=True)
        subprocess.run([str(MACWIN), "perms"], check=True, capture_output=True)
        cls.watch = subprocess.Popen([str(MACWIN), "watch", "90"], stdout=subprocess.PIPE, text=True)
        # macwin drives only what a macjob started.
        cls.app = subprocess.Popen([sys.executable, str(MACJOB), "run", "--wait", "60", "--timeout", "120", "--",
                                    str(cls.tmp / "probe")], stdout=subprocess.PIPE, text=True)
        cls.addClassCleanup(cls.app.stdout.close)
        cls.addClassCleanup(cls.app.wait)
        cls.addClassCleanup(cls.app.terminate)
        cls.log, cls.all = queue.Queue(), []
        threading.Thread(target=lambda: [(cls.log.put(x.strip()), cls.all.append(x.strip())) for x in cls.app.stdout],
                         daemon=True).start()
        ready = cls.log.get(timeout=90)
        assert ready.startswith("ready"), ready
        cls.pid, cls.window = map(int, ready.split()[1:3])
        cls.covered = ready.endswith("visible=false")

    @classmethod
    def tearDownClass(cls):
        cls.watch.kill()
        fronts = {line.split()[1] for line in cls.watch.communicate()[0].splitlines()}
        assert str(cls.pid) not in fronts and "BECAME ACTIVE" not in cls.all, "THE TEST APP TOOK FOCUS"

    def macwin(self, *args, code=0, env=None):
        r = subprocess.run([str(MACWIN), args[0], str(self.pid), *map(str, args[1:])],
                           capture_output=True, text=True, timeout=40, env={**os.environ, **(env or {})})
        self.assertEqual(r.returncode, code, r.stdout + r.stderr)
        return r.stdout + r.stderr

    def expect(self, *wanted, seconds=3):
        """The app reports each of `wanted`, in order."""
        seen, end = [], time.time() + seconds
        for w in wanted:
            while True:
                try:
                    seen.append(self.log.get(timeout=max(0.01, end - time.time())))
                except queue.Empty:
                    self.fail(f"the app never reported {w!r}; it reported {seen}")
                if seen[-1].startswith(w):
                    break

    def test_the_window_really_is_covered(self):
        self.assertTrue(self.covered, "everything below would prove nothing about covered windows")

    def test_native_button_and_field(self):
        self.macwin("press", "Probe Button")
        self.expect("button pressed")
        self.macwin("set", "Probe Field", "")
        self.macwin("focus", "Probe Field")
        self.macwin("type", "hé 1")
        self.expect("field typed hé 1")

    def test_web_button_and_field(self):
        self.macwin("press", "Web Button")
        self.expect("web pressed")
        self.assertIn("would not notice", self.macwin("set", "Web Field", "x", code=3))
        self.macwin("focus", "Web Field")
        self.macwin("type", "abc")
        self.expect("web typed abc")

    def test_click_and_scroll_land_where_aimed(self):
        self.macwin("click", self.window, 60, 150)       # 28 pt title bar; the pad starts at y=50 below it
        self.expect("pad clicked (50.0, ")
        self.macwin("scroll", self.window, 60, 150, 30)
        self.expect("pad scrolled")
        self.assertNotIn("RESIZED", self.all)

    def test_no_click_is_sent_when_it_cannot_be_aimed(self):
        before = len(self.all)
        self.assertIn("REFUSED", self.macwin("click", self.window, 60, 150, code=3, env={"MACWIN_TEST_NO_SETTER": "1"}))
        self.assertIn("outside the window", self.macwin("click", self.window, 5000, 5, code=1))
        time.sleep(0.5)
        self.assertEqual(self.all[before:], [])

    def test_nothing_is_sent_to_an_app_the_owner_is_using(self):
        before, front = len(self.all), {"MACWIN_TEST_FRONT": str(self.pid)}
        for command in (["press", "Probe Button"], ["set", "Probe Field", "x"], ["focus", "Probe Field"],
                        ["type", "x"], ["click", self.window, 60, 150], ["scroll", self.window, 60, 150, 5]):
            self.assertIn("REFUSED", self.macwin(*command, code=3, env=front))
        time.sleep(0.5)
        self.assertEqual(self.all[before:], [])

    def test_a_label_nothing_has_is_an_error(self):
        self.assertIn("nothing in", self.macwin("press", "No Such Button", code=1))

    def test_z_pictures_are_live_covered_and_minimized(self):
        def two(name):
            files = [self.tmp / f"{name}{i}.png" for i in (1, 2)]
            for f in files:
                self.macwin("shot", self.window, f)
                time.sleep(0.4)
            self.assertNotEqual(files[0].read_bytes(), files[1].read_bytes(), f"{name}: the picture is stale")
        two("covered")
        os.kill(self.pid, signal.SIGUSR1)
        time.sleep(1.5)
        two("minimized")
        self.macwin("press", "Probe Button")
        self.expect("button pressed")


if __name__ == "__main__":
    unittest.main()
