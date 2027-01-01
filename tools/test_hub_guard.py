#!/usr/bin/env python3
"""The runners leave a device that does a job alone. A fake adb stands in for the device; none is contacted.

    python3 tools/test_hub_guard.py
"""
import os
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import adb_run  # noqa: E402
import gtv_scenario  # noqa: E402

AGENT = "org.example.agent/org.example.agent.TapService"


class Hub(unittest.TestCase):
    def setUp(self):
        self.tmp = Path(tempfile.mkdtemp())
        self.log = self.tmp / "asked.log"
        self.adb = self.tmp / "adb"
        self.adb.write_text(f'''#!/bin/sh
echo "$@" >> "{self.log}"
case "$*" in
  *enabled_accessibility_services*) echo "{AGENT}" ;;
  devices) printf 'List of devices attached\\nhubphone\\tdevice\\n' ;;
  *"echo ok"*) echo ok ;;
esac
''')
        self.adb.chmod(0o755)

    def asked(self):
        return self.log.read_text() if self.log.is_file() else ""

    # MEASURES (function): the TV runner never reads the tree of a phone whose accessibility service does a job
    # IF RED (3): stop using the runner; each uiautomator dump switches that service off (a garage door, January 1, 2027)
    # SEEN RED: tools/gtv_scenario.py: `if serial != _serial and (why := hub(ADB, serial)):` -> `if False:`
    def test_the_tv_runner_never_dumps_a_hub(self):
        with mock.patch.object(gtv_scenario, "ADB", str(self.adb)), mock.patch.object(gtv_scenario, "_serial", None), \
                mock.patch.object(gtv_scenario, "_entry", {"serial": "hubphone"}):
            with self.assertRaises(SystemExit) as stopped:
                gtv_scenario.tree()
        self.assertIn("accessibility service is on", str(stopped.exception))
        self.assertNotIn("uiautomator", self.asked())

    # MEASURES (function): the phone runner does not launch or tap on a device another app's service is working on
    # IF RED (3): stop using the runner; it puts the app under test over what the service drives
    # SEEN RED: tools/adb_run.py: `if why := hub(ADB_BIN, serial, allow=PKG):` -> `if why := None:`
    def test_the_phone_runner_does_nothing_on_a_hub(self):
        with mock.patch.object(adb_run, "ADB_BIN", str(self.adb)), mock.patch.object(adb_run, "_CLEARED", set()), \
                mock.patch.object(adb_run, "_ENTRY", {"pixel": {"serial": "hubphone"}}):
            with self.assertRaises(SystemExit):
                adb_run.adbs("pixel", "shell", "am", "start", "-n", "a/b")
        self.assertNotIn("am start", self.asked())

    # MEASURES (function): the TV focus check stops before it drives or dumps a hub
    # IF RED (3): stop running the script on that device
    # SEEN RED: tools/verify_tv_focus.sh: `if [ "$ON" != "null" ]; then` -> `if false; then`
    def test_the_focus_script_stops_at_a_hub(self):
        done = subprocess.run(["bash", str(HERE / "verify_tv_focus.sh"), "home"], capture_output=True, text=True, timeout=60,
                              env={**os.environ, "ADB": str(self.adb), "SERIAL": "hubphone", "LAUNCH_WAIT": "0"})
        self.assertEqual(done.returncode, 2, done.stdout + done.stderr)
        self.assertEqual(len(self.asked().splitlines()), 1)


if __name__ == "__main__":
    unittest.main()
