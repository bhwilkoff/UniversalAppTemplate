"""The screenshot lane leaves an Android device that does a job alone. A fake adb stands in for it; none is contacted."""
import json
import os
import sys
import tempfile
import types
import unittest
from pathlib import Path
from unittest import mock

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
from shots.lanes import android  # noqa: E402

AGENT = "org.example.agent/org.example.agent.TapService"
READER = "com.google.android.marvin.talkback/.TalkBackService"


class Hub(unittest.TestCase):
    def find(self, services):
        """The lane's search over one bench phone whose enabled services are `services`. -> (lane, what adb was asked)"""
        tmp = Path(tempfile.mkdtemp())
        log, adb, bench = tmp / "asked.log", tmp / "adb", tmp / "bench.json"
        adb.write_text(f'''#!/bin/sh
echo "$@" >> "{log}"
case "$*" in
  *enabled_accessibility_services*) echo "{services}" ;;
  devices) printf 'List of devices attached\\nhubphone\\tdevice\\n' ;;
  *"dumpsys media_session"*) echo "Sessions Stack - have 0 sessions" ;;
  *"dumpsys power"*) echo "  mWakefulness=Asleep" ;;
esac
''')
        adb.chmod(0o755)
        bench.write_text(json.dumps({"devices": {"pixel": {"serial": "hubphone"}}}))
        lease = types.ModuleType("devlease")
        lease.hold = lambda *a, **k: mock.MagicMock()
        lane = android.Lane(tmp, {"app": {"android": {"id": "org.example.app"}}}, "android")
        lane.emulator = False
        with mock.patch.object(android, "adb_path", return_value=str(adb)), mock.patch.dict(sys.modules, {"devlease": lease}), \
                mock.patch.dict(os.environ, {"DEVICE_BENCH": str(bench), "A11Y_WE_TURNED_ON": ""}):
            try:
                lane.find()
            except android.Away as err:
                lane.why = str(err)
        return lane, log.read_text().splitlines()

    # MEASURES (function): a phone with another app's accessibility service is asked that one question and nothing else
    # IF RED (3): stop the Android lane; its uiautomator and size changes switch that service off and move what it drives
    # SEEN RED: fleet-plugin/scripts/shots/lanes/android.py: `                if not left:` -> `                if True:`
    def test_a_hub_is_left_alone(self):
        lane, asked = self.find(AGENT)
        self.assertIsNone(lane.serial)
        self.assertIn("accessibility service is on", lane.why)
        self.assertEqual([line for line in asked if line != "devices"],
                         ["-s hubphone shell settings get secure enabled_accessibility_services"])

    # MEASURES (feature): a phone with no accessibility service is still used for pictures
    # IF RED (2): fix it; no Android picture is taken on any bench device
    # SEEN RED: fleet-plugin/scripts/shots/lanes/android.py: `if s and s != "null"]` -> `if s]`
    def test_a_plain_phone_is_used(self):
        self.assertEqual(self.find("null")[0].serial, "hubphone")

    # MEASURES (function): a screen reader counts as a job unless we say we turned it on, and saying so passes nothing else
    # IF RED (2): fix it; a person's screen reader is suspended under them
    # SEEN RED: fleet-plugin/scripts/shots/lanes/android.py: `s == ours and s.split("/")[0] in SCREEN_READERS` -> `s.split("/")[0] in SCREEN_READERS`
    def test_only_the_screen_reader_we_turned_on_passes(self):
        self.assertIsNotNone(android.hub(READER))
        self.assertIsNone(android.hub(READER, ours=READER))
        self.assertIsNotNone(android.hub(AGENT, ours=AGENT))
        self.assertIsNotNone(android.hub(None))


if __name__ == "__main__":
    unittest.main()
