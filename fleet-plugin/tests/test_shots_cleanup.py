"""What the screenshot tools put on a device they take off again: on success, on failure, and when a run is stopped; and they
say so loudly when they could not. Only what they installed. Every device here is a fake that records what it is asked."""
import contextlib
import importlib.util
import io
import json
import os
import signal
import subprocess
import sys
import tempfile
import time
import unittest
from pathlib import Path
from unittest import mock

from helpers import PLUGIN, Case

sys.path[:0] = [str(PLUGIN / "scripts"), str(PLUGIN / "scripts" / "mac")]
from shots import LeftRunning, installed, left, lent, store  # noqa: E402
from shots.lanes import android, apple, roku, windows  # noqa: E402
from mac import devlease  # noqa: E402

CONFIG = {"app": {"apple": {"id": "app.sing", "never_built": ["realserver.example.org"]},
                  "android": {"id": "app.sing"}}}
OURS = "file:///private/var/x/Sing-shots.app/Sing"
OWNERS = "file:///private/var/x/Sing.app/Sing"
spec = importlib.util.spec_from_file_location("shots_cli_cleanup", PLUGIN / "scripts" / "shots.py")
cli = importlib.util.module_from_spec(spec)
spec.loader.exec_module(cli)


class Phone:
    """Answers `devicectl`: what is installed, and what is running."""

    def __init__(self, apps=("app.sing.shots",), running=((5, OURS), (9, OWNERS)), keeps=False, stays=False, silent=()):
        self.apps, self.running, self.keeps, self.stays, self.silent = set(apps), list(running), keeps, stays, silent
        self.asked = []

    def __call__(self, *cmd, **kw):
        words = [str(c) for c in cmd]
        group, verb = words[3], words[4]
        self.asked.append((group, verb, words))
        if verb in self.silent:
            raise subprocess.TimeoutExpired(words, 90)
        if (group, verb) == ("uninstall", "app") and not self.keeps:
            self.apps.discard(words[-1])
        if (group, verb) == ("process", "terminate") and not self.stays:
            self.running = [(p, e) for p, e in self.running if str(p) != words[words.index("--pid") + 1]]
        if "-j" in words:
            result = {"apps": [{"bundleIdentifier": a} for a in self.apps if a == words[words.index("--bundle-id") + 1]]} \
                if "--bundle-id" in words else \
                {"runningProcesses": [{"processIdentifier": p, "executable": e} for p, e in self.running]}
            Path(words[words.index("-j") + 1]).write_text(json.dumps({"result": result}))
        return mock.Mock(returncode=0, stdout="", stderr="")

    def stopped(self):
        return [int(w[w.index("--pid") + 1]) for g, v, w in self.asked if v == "terminate"]


class Cleanup(Case):
    def setUp(self):
        super().setUp()
        for patch in (mock.patch.object(store, "home", return_value=self.tmp), mock.patch("time.sleep"),
                      contextlib.redirect_stdout(io.StringIO())):
            patch.__enter__()
            self.addCleanup(patch.__exit__, None, None, None)

    def duo(self, phone):
        lane = apple.DuoLane(self.tmp, CONFIG)
        lane.out, lane.udid, lane.pid, lane.executable, lane.installed = self.tmp, "U", 5, "Sing", True
        patch = mock.patch.object(apple, "run", phone)
        patch.start()
        self.addCleanup(patch.stop)
        return lane


class Duo(Cleanup):
    # MEASURES (function): after a run our copy is stopped and removed from the owner's phone, the phone is asked whether it
    #   is gone, and the owner's app of the same name is never stopped
    # IF RED (3): stop Duo capture; our copy stays on the owner's phone, or their own app is closed
    # SEEN RED: fleet-plugin/scripts/shots/lanes/apple.py: `            self.ctl("uninstall", "app", build, timeout=120)` -> `            pass`
    # SEEN RED: fleet-plugin/scripts/shots/lanes/apple.py: `or unquote(str(p.get("executable", ""))).rstrip("/").endswith(mine)}` -> `or str(p.get("executable", "")).endswith(self.executable)}`
    def test_the_copy_is_stopped_and_removed(self):
        installed.note("duo", "app.sing.shots")
        phone = Phone()
        with contextlib.suppress(RuntimeError):     # a copy left behind is raised; the asserts say which
            self.duo(phone).close()
        self.assertEqual(phone.apps, set())
        self.assertEqual(phone.stopped(), [5])
        self.assertEqual([p for p, _ in phone.running], [9])
        self.assertEqual(installed.owed(), [])

    # MEASURES (function): a launch that timed out leaves no number, and our copy is still found by its folder and stopped
    # IF RED (3): stop Duo capture; our app stays open on the owner's phone and the run says it was not running
    # SEEN RED: fleet-plugin/scripts/shots/lanes/apple.py: `                    running_still = self.stop_ours()` -> `                    running_still = set()`
    def test_a_launch_that_timed_out_is_still_stopped(self):
        phone = Phone()
        lane = self.duo(phone)
        lane.pid = None
        lane.close()
        self.assertEqual(phone.stopped(), [5])

    # MEASURES (function): a copy the phone keeps, or a phone that does not answer, is said as an error, and stays written down
    # IF RED (3): stop Duo capture; something of ours is left on the owner's phone and nothing says so
    # SEEN RED: fleet-plugin/scripts/shots/lanes/apple.py: `            raise RuntimeError(f"duo: {'; '.join(wrong)}")` -> `            pass`
    def test_what_is_left_is_said(self):
        for phone, still in ((Phone(keeps=True), True), (Phone(silent=("app",)), True),
                             (Phone(stays=True, running=((5, OURS),)), False)):       # removed, but a process lives on
            installed.note("duo", "app.sing.shots")
            with self.assertRaisesRegex(RuntimeError, "duo: "):
                self.duo(phone).close()
            self.assertEqual(installed.owed("duo"), ["app.sing.shots"] if still else [])

    # MEASURES (function): only an id ending .shots that this run or an earlier one installed is removed or asked about
    # IF RED (3): stop Duo capture; an app of the owner's could be removed from their phone
    # SEEN RED: fleet-plugin/scripts/shots/lanes/apple.py: `        mine = [b for b in (self.build, *installed.owed("duo")) if b.endswith(".shots")]` -> `        mine = [*args]`
    def test_only_our_own_copy_is_removed(self):
        installed.note("duo", "app.other")
        installed.note("duo", "app.old.shots")
        phone = Phone()
        lane = self.duo(phone)
        for verb, args in ((("uninstall", "app"), ("app.sing",)), (("uninstall", "app"), ("app.other",)),
                           (("uninstall", "app"), ("app.stranger.shots",)), (("info", "apps"), ("--bundle-id", "app.sing"))):
            with self.assertRaisesRegex(RuntimeError, "REFUSED", msg=args):
                lane.ctl(*verb, *args)
        self.assertEqual(phone.asked, [])
        lane.ctl("uninstall", "app", "app.old.shots")
        self.assertEqual(len(phone.asked), 1)

    # MEASURES (function): with no loan, or one that ended, the Duo is sent nothing at all
    # IF RED (3): stop Duo capture; the tool drives the phone while the owner may be holding it
    # SEEN RED: fleet-plugin/scripts/shots/lanes/apple.py: `        if not loan.until("duo"):` -> `        if False:`
    def test_no_loan_no_call(self):
        phone = Phone()
        lane = self.duo(phone)
        for ended in (False, True):
            if ended:
                lent.give("duo", 1)
            with mock.patch.object(lent.time, "time", return_value=time.time() + 120), \
                    mock.patch.object(apple, "duo_row", return_value={"udid": "U", "apps": ["app.sing.shots"]}):
                try:
                    lane.open()
                    said = "it opened"
                except Exception as err:
                    said = str(err)
            self.assertIn("not lent", said)
        self.assertEqual(phone.asked, [])


class Ledger(Cleanup):
    def bench_phone(self, phone):
        lane = apple.DeviceLane(self.tmp, CONFIG)
        lane.out, lane.udid = self.tmp, "U"

        def devicectl(*args, **kw):
            return phone("xcrun", "devicectl", *args)

        lane.procs = mock.Mock(devicectl=devicectl, terminate_verified=lambda *a: (True, "not running"))
        return lane

    # MEASURES (function): a run that is killed after installing leaves its line, and the next lane on that phone removes the
    #   copy before it does anything else
    # IF RED (3): stop the phone lanes; a killed run leaves our app on the phone for good
    # SEEN RED: fleet-plugin/scripts/shots/lanes/apple.py: `        installed.note(self.device, self.build)` -> `        pass`
    # SEEN RED: fleet-plugin/scripts/shots/lanes/apple.py: `        for build in installed.owed(self.device):` -> `        for build in []:`
    def test_the_next_run_removes_what_a_killed_one_left(self):
        phone = Phone(apps=())
        killed = self.bench_phone(phone)
        killed.sign = lambda: self.tmp
        killed.ready = lambda entry: None
        killed.ad = mock.Mock(devicectl=mock.Mock(side_effect=KeyboardInterrupt))
        with self.assertRaises(KeyboardInterrupt):
            killed.put_on({})
        self.assertEqual(installed.owed("iphone"), ["app.sing.shots"])
        phone.apps = {"app.sing.shots"}
        self.bench_phone(phone).cleared()
        self.assertEqual(phone.apps, set())
        self.assertEqual(installed.owed(), [])

    # MEASURES (feature): `shots.py tidy` removes what is written down from each device, keeps the line of one it could not,
    #   and asks nothing of a device it may not touch
    # IF RED (2): fix it; there is no way to clear a device by hand
    # SEEN RED: fleet-plugin/scripts/shots/lanes/apple.py: `            installed.clear(device, build)` -> `            pass`
    # SEEN RED: fleet-plugin/scripts/shots/lanes/apple.py: `            row = benchrow.may(device, ("query", "install"), name)` -> `            row = {"udid": "U"}`
    def test_tidy(self):
        bench = self.tmp / "bench.json"
        bench.write_text(json.dumps({"devices": {"iphone": {"role": "test", "udid": "U"},
                                                 "ipad": {"role": "test", "udid": "P", "never": True}}}))
        for device in ("iphone", "ipad"):
            installed.note(device, "app.sing.shots")
        phone = Phone()
        ctl = mock.Mock(devicectl=lambda *a, **k: phone("xcrun", "devicectl", *a))
        with mock.patch.dict(os.environ, {"DEVICE_BENCH": str(bench), "DEVICE_LEASE_DIR": str(self.leases)}), \
                mock.patch.object(apple.benchrow, "home_file", return_value=self.tmp / "none.json"), \
                mock.patch.object(devlease, "DIR", self.leases), mock.patch.object(apple, "Devicectl", return_value=ctl):
            said, remain = apple.tidy()
        self.assertEqual(installed.owed(), [("ipad", "app.sing.shots")])
        self.assertTrue(remain)
        self.assertEqual({w[w.index("--device") + 1] for _, _, w in phone.asked}, {"U"})

    # MEASURES (function): only a capture build is ever removed from a bench device
    # IF RED (3): stop the phone lanes; the owner's app could be removed
    # SEEN RED: fleet-plugin/scripts/shots/lanes/apple.py: `    if not build.endswith(".shots"):` -> `    if False:`
    def test_only_a_capture_build_is_removed(self):
        ctl = mock.Mock()
        with self.assertRaisesRegex(RuntimeError, "REFUSED"):
            apple.removed(ctl, "U", "app.sing", self.tmp)
        ctl.devicectl.assert_not_called()


class Others(Cleanup):
    # MEASURES (function): a lane that could not clean up raises, and beside another error prints it loudly and marks that error
    # IF RED (3): stop the lanes; a device is left changed and the run reads as fine
    # SEEN RED: fleet-plugin/scripts/shots/__init__.py: `    raise LeftRunning(what)` -> `    return`
    def test_left_is_loud(self):
        with self.assertRaisesRegex(LeftRunning, "still there"):
            left("still there")
        err = ValueError("first")
        with contextlib.redirect_stdout(io.StringIO()) as out:
            left("still there", (ValueError, err, None))
        self.assertIn("LEFT BEHIND: STILL THERE", out.getvalue())
        self.assertTrue(err.unsafe)

    # MEASURES (function): the Android copy is removed and the phone is asked whether it is gone
    # IF RED (3): stop the Android lane; our app stays on the device
    # SEEN RED: fleet-plugin/scripts/shots/lanes/android.py: `in self.shell(f"pm list packages {self.build}", check=True).split():` -> `in []:`
    def test_android_checks_the_removal(self):
        lane = android.Lane(self.tmp, CONFIG, "android")
        lane.serial, lane.emulator = "phone1", False

        def adb(*cmd, **kw):
            said = f"package:{lane.build}\n" if "pm list packages" in str(cmd) else ""
            return mock.Mock(returncode=0, stdout=said, stderr="")

        with mock.patch.object(android, "run", adb), mock.patch.object(android, "adb_path", return_value="adb"), \
                contextlib.redirect_stderr(io.StringIO()):
            wrong = lane.remove()
        self.assertEqual(wrong, [f"{lane.build} is still installed"])

    # MEASURES (function): the Roku dev channel is deleted and checked, and one that may be half sent counts as sent
    # IF RED (3): stop the Roku lane; our channel stays on the television
    # SEEN RED: fleet-plugin/scripts/shots/lanes/roku.py: `"mysubmit=Delete"` -> `"mysubmit=Keep"`
    def test_the_roku_channel_is_deleted(self):
        lane = roku.Lane(self.tmp, {"app": {}})
        lane.host, sent, channels = "h", [], ['id="dev"']
        lane.press = lambda key: None

        def installer(path, forms=(), **kw):
            sent.extend(forms)
            if "mysubmit=Delete" in forms:
                channels.clear()
            return ""

        lane.installer, lane.deployed = installer, True
        lane.get = lambda path: f"<apps><app {' '.join(channels)}/></apps>"
        lane.remove()
        self.assertIn("mysubmit=Delete", sent)

    # MEASURES (function): the PC is asked what is left after a run, and anything left is an error
    # IF RED (2): fix it; the lane's task, folder, or data stay on a person's PC
    # SEEN RED: fleet-plugin/scripts/shots/lanes/windows.py: `if "left: 0 processes, folder False, task 0, data False" not in` -> `if False and "" in`
    def test_the_pc_is_checked(self):
        link = windows.Remote("u@pc", "/k", "app")
        link.folder, link.ps = "C:/x", lambda script, *a, **k: "left: 0 processes, folder False, task 0, data True"
        with self.assertRaisesRegex(RuntimeError, "not cleaned"):
            link.close()

    # MEASURES (function): a run that is stopped hears the signal once, so a second cannot stop the removal half way
    # IF RED (2): fix it; Control-C twice leaves our app on a device
    # SEEN RED: fleet-plugin/scripts/shots.py: `            signal.signal(getattr(signal, name), signal.SIG_IGN)` -> `            pass`
    def test_a_second_signal_is_ignored(self):
        before = {s: signal.getsignal(s) for s in (signal.SIGINT, signal.SIGTERM, signal.SIGHUP)}
        self.addCleanup(lambda: [signal.signal(s, h) for s, h in before.items()])
        with self.assertRaises(SystemExit):
            cli.stop(signal.SIGTERM, None)
        self.assertEqual({signal.getsignal(s) for s in before}, {signal.SIG_IGN})

    # MEASURES (function): frames a killed run left are deleted after a day, and a running one's are kept
    # IF RED (2): fix it; pictures of a phone stay on this Mac's disk
    # SEEN RED: fleet-plugin/scripts/shots/__init__.py: `or running(named[1]):` -> `or not running(named[1]):`
    def test_old_frames_are_deleted(self):
        from shots import sweep
        dead, live = self.tmp / "shots-ios-999999-abcdefgh", self.tmp / f"shots-ios-{os.getpid()}-abcdefgh"
        for folder in (dead, live):
            folder.mkdir()
        sweep(self.tmp, now=time.time() + 2 * 86400)
        self.assertEqual((dead.exists(), live.exists()), (False, True))


def setUpModule():
    """A lane writes down what it installed. Never into this computer's own record."""
    home = tempfile.TemporaryDirectory()
    unittest.addModuleCleanup(home.cleanup)
    patch = mock.patch.dict(os.environ, {"SHOTS_HOME": home.name})
    patch.start()
    unittest.addModuleCleanup(patch.stop)


if __name__ == "__main__":
    unittest.main()
