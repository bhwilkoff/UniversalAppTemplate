"""What the tools may do to the owner's personal phone.

    python3 tools/test_app_only_device.py

Measures: every devicectl call the tools would make to a device marked "use": "app-only"
(tools/bench.py). The calls are recorded, never sent, so no device is touched.
If this fails: a test run can reboot the owner's phone, or open, read, or stop something
on it that is not this app. Do not run anything on that phone until it passes.
"""
import contextlib
import io
import json
import os
import plistlib
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock

sys.dont_write_bytecode = True
os.environ.pop("DEVICE_LEASE_HOLDER_PID", None)
os.environ["CLAUDE_CONFIG_DIR"] = str(Path(tempfile.gettempdir()) / "fleet-tests-have-no-claude")   # no GitHub is asked
sys.path.insert(0, str(Path(__file__).resolve().parent))
import app_config  # noqa: E402
import apple_device as ad  # noqa: E402
import bench  # noqa: E402
import devlease  # noqa: E402
import ios_run  # noqa: E402
import qa_suite  # noqa: E402

DUO, IPAD = "00000000-EEEEEEEEEEEEEEEE", "00000000-AAAAAAAAAAAAAAAA"
APP, EXE = app_config.APPLE_BUNDLE_ID, app_config.APPLE_EXECUTABLE


class Case(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.tmp = Path(tmp.name)
        self.calls, self.alive = [], True
        # The machine's manifest marks the phone; the repository's calls it a test device.
        self.write(self.tmp / ".device-bench.json", duo={"platform": "ios", "udid": DUO, "use": "app-only"})
        self.write(self.tmp / "tools" / "bench.json", duo={"platform": "ios", "udid": DUO, "role": "test"},
                   ipad={"platform": "ipados", "udid": IPAD, "role": "test"})
        for p in (mock.patch.dict(os.environ, {"HOME": str(self.tmp)}), mock.patch.object(app_config, "REPO", self.tmp),
                  mock.patch.object(app_config, "QA_ROOT", self.tmp / "qa"), mock.patch.object(ad, "sh", self.sh),
                  mock.patch.object(qa_suite, "sh", self.sh), mock.patch.object(devlease, "DIR", self.tmp / "leases"),
                  mock.patch("time.sleep"), contextlib.redirect_stdout(io.StringIO())):
            p.__enter__()
            self.addCleanup(p.__exit__, None, None, None)
        os.environ.pop("DEVICE_BENCH", None)

    def write(self, path, **devices):
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(json.dumps({"devices": devices}))

    def sh(self, cmd, **_):
        """Stands in for the device: records the call and answers it."""
        self.calls.append(cmd[2:])
        out = ""
        if "processes" in cmd and self.alive:
            out = f"  77   /private/var/x/{EXE}.app/{EXE}   \n   5   /Applications/MobileSMS.app/MobileSMS\n"
        elif "launch" in cmd:
            out = "Launched application"
        return subprocess.CompletedProcess(cmd, 0, out or "none\n", "")

    def verbs(self):
        return [" ".join(c[1:3]) for c in self.calls]

    def refused(self, fn, *args, **kw):
        sent = len(self.calls)
        with self.assertRaises(bench.RefusedDevice, msg=str(args)):
            fn(*args, **kw)
        return self.calls[sent:]


class DeviceCode(Case):
    def test_two_early_deaths_do_not_reboot_it(self):
        self.alive = False
        for entry in (bench.get("duo"), {"udid": DUO, "platform": "ios", "role": "test"}):   # a stale entry too
            ad.launch_guarded(entry, APP, {}, self.tmp)
        self.assertNotIn("reboot --device", self.verbs())
        self.assertEqual(set(self.verbs()), {"process launch", "info processes"})

    def test_a_test_device_is_still_rebooted(self):
        self.alive = False
        with mock.patch("time.time", side_effect=range(0, 10**6, 100)):
            ad.launch_guarded(bench.get("ipad"), APP, {}, self.tmp)
        self.assertIn("reboot --device", self.verbs())

    def test_a_device_nobody_gave_a_role_is_not_rebooted(self):
        self.write(self.tmp / "tools" / "bench.json", ipad={"platform": "ipados", "udid": IPAD},
                   atv={"platform": "tvos", "udid": "00000000-CCCCCCCCCCCCCCCC"})
        self.assertFalse(bench.may_reboot(bench.get("ipad")))
        self.assertTrue(bench.may_reboot(bench.get("atv")))

    def test_nothing_else_reaches_it_whatever_calls(self):
        self.assertEqual(self.refused(ad.reboot, DUO), [])
        self.assertEqual(self.refused(ad.reboot, DUO.lower()), [])
        self.assertEqual(self.refused(ad.pull_file, DUO, APP, "Documents", self.tmp / "x"), [])
        self.assertEqual(self.refused(ad.launch, DUO, "com.apple.MobileSMS"), [])
        self.assertEqual(self.refused(ad.devicectl, "device", "process", "launch", "--device", DUO,
                                      "com.apple.MobileSMS", APP), [])
        self.assertEqual(self.refused(ad.devicectl, "device", "info", "apps", "--device", DUO), [])

    def test_only_this_apps_process_is_stopped(self):
        stop = ("device", "process", "terminate", "--device", DUO, "--pid")
        self.assertNotIn("process terminate", [" ".join(c[1:3]) for c in self.refused(ad.devicectl, *stop, "5")])
        self.refused(ad.terminate_verified, DUO, "MobileSMS")
        ad.devicectl(*stop, "77")
        self.assertIn("process terminate", self.verbs())

    def test_only_this_app_is_installed(self):
        for name, bundle in (("Ours", APP), ("Other", "com.other")):
            (self.tmp / f"{name}.app").mkdir()
            (self.tmp / f"{name}.app" / "Info.plist").write_bytes(plistlib.dumps({"CFBundleIdentifier": bundle}))
        install = ("device", "install", "app", "--device", DUO)
        self.assertEqual(self.refused(ad.devicectl, *install, str(self.tmp / "Other.app")), [])
        self.assertEqual(self.refused(ad.devicectl, *install, str(self.tmp / "Missing.app")), [])
        ad.devicectl(*install, str(self.tmp / "Ours.app"))
        self.assertEqual(self.verbs(), ["install app"])

    def test_an_id_no_manifest_knows_may_be_its(self):
        unknown = "11111111-2222-3333-4444-555555555555"
        self.assertEqual(self.refused(ad.reboot, unknown), [])
        self.refused(bench.require, unknown)
        (self.tmp / ".device-bench.json").unlink()           # no such phone on this bench
        self.assertEqual(bench.require(unknown)["role"], "test")

    def test_an_unreadable_manifest_stops_the_run(self):
        (self.tmp / ".device-bench.json").write_text("{")
        self.refused(bench.load)


class Runners(Case):
    def main(self, module, *args):
        with mock.patch.object(sys, "argv", [module.__name__, *args]):
            return module.main()

    def test_every_runner_but_the_one_for_it_is_refused(self):
        self.refused(bench.require, "duo")
        self.refused(bench.require, DUO)
        self.assertEqual(bench.require("duo", app_only_ok=True)["name"], "duo")

    def test_the_runner_for_it_opens_and_stops_the_app_and_no_more(self):
        self.refused_exit("--device", "duo", "--leave-running")
        self.assertEqual(self.calls, [])
        self.main(ios_run, "--device", "duo", "--minutes", "0.0001")
        self.assertIn("process launch", self.verbs())
        self.assertIn("process terminate", self.verbs())
        self.assertLessEqual(set(self.verbs()),
                             {"process launch", "info processes", "capture screenshot", "process terminate"})

    def refused_exit(self, *args):
        with self.assertRaises(SystemExit) as stop:
            self.main(ios_run, *args)
        self.assertIn("REFUSED", str(stop.exception))

    def test_the_whole_bench_leaves_it_out(self):
        ran = []
        with mock.patch.object(qa_suite, "reachable", lambda e: (True, "")), \
                mock.patch.object(qa_suite, "run_one", lambda e, *a: ran.append(e["name"]) or
                                  {"result": "OK", "secs": 0, "failed": []}):
            self.main(qa_suite)
            self.assertEqual(set(ran), {"ipad"})
            ran.clear()
            for named in ("duo", "ipad,duo", DUO):
                self.refused(self.main, qa_suite, "--devices", named)
            self.assertEqual(ran, [])                       # not even the ipad before it


if __name__ == "__main__":
    unittest.main()
