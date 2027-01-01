"""The screenshot lane never asks an Android device that does a job for its tree. A fake adb stands in; none is contacted."""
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


# `dumpsys window`: the screen a service drives has its own focus, listed first.
FOCUS = """  Display: mDisplayId=3 (organized)
  mCurrentFocus=Window{1 u0 org.example.door/.Main}
  Display: mDisplayId=0 (organized)
  mCurrentFocus=Window{2 u0 %s/.Main}
"""
WINDOW = """  Window #%d Window{3 u0 w}:
    mDisplayId=%d mSession=Session{4}
    mOwnerUid=1 showForAllUsers=false package=%s appop=NONE
    mAttrs={(0,0) ty=%s}
    isVisible=%s
"""
# As the phone printed it: the system's bars (the launcher draws one), and the dump's tail after the last window.
TAIL = "  Display #0: mDisplayId=0\n"


class Hub(unittest.TestCase):
    def find(self, services, front="org.example.app.shots", over=None, alive="12"):
        """The lane's search over one bench phone whose enabled services are `services`. -> (lane, what adb was asked)"""
        self.tmp = tmp = Path(tempfile.mkdtemp())
        log, adb, bench = tmp / "asked.log", tmp / "adb", tmp / "bench.json"
        windows = WINDOW % (0, 0, "org.example.app.shots", "BASE_APPLICATION", "true") \
            + WINDOW % (1, 0, "org.example.launcher", "NAVIGATION_BAR", "true") \
            + WINDOW % (2, 0, "org.example.mail", "BASE_APPLICATION", "false") \
            + (WINDOW % (3, 0, over, "APPLICATION_OVERLAY", "true") if over else "") \
            + WINDOW % (4, 3, "org.example.door", "BASE_APPLICATION", "true") + TAIL
        (tmp / "focus").write_text(FOCUS % front)
        (tmp / "windows").write_text(windows)
        adb.write_text(f'''#!/bin/sh
echo "$@" >> "{log}"
case "$*" in
  *enabled_accessibility_services*) echo "{services}" ;;
  devices) printf 'List of devices attached\\nhubphone\\tdevice\\n' ;;
  *"dumpsys media_session"*) echo "Sessions Stack - have 0 sessions" ;;
  *"dumpsys power"*) echo "  mWakefulness=Asleep" ;;
  *"dumpsys window windows"*) cat "{tmp}/windows" ;;
  *"dumpsys window"*) cat "{tmp}/focus" ;;
  *"pidof org.example.agent"*) echo "{alive}" ;;
esac
''')
        adb.chmod(0o755)
        bench.write_text(json.dumps({"devices": {"pixel": {"serial": "hubphone"}}}))
        lease = types.ModuleType("devlease")
        lease.hold = lambda *a, **k: mock.MagicMock()
        lane = android.Lane(tmp, {"app": {"android": {"id": "org.example.app"}}}, "android")
        lane.emulator = False
        for patch in (mock.patch.object(android, "adb_path", return_value=str(adb)), mock.patch.dict(sys.modules, {"devlease": lease}),
                      mock.patch.object(sys, "platform", "darwin"),
                      mock.patch.dict(os.environ, {"DEVICE_BENCH": str(bench), "A11Y_WE_TURNED_ON": ""})):
            patch.start()
            self.addCleanup(patch.stop)
        try:
            lane.find()
        except android.Away as err:
            lane.why = str(err)
        return lane, lambda: log.read_text().splitlines()

    # MEASURES (function): a phone with another app's accessibility service is used, and is never asked for its tree
    # IF RED (3): stop the Android lane; uiautomator switches that service off, and what it drives stops working
    # SEEN RED: fleet-plugin/scripts/shots/lanes/android.py: `        for _ in range(0 if self.job else 2):` -> `        for _ in range(2):`
    def test_a_hub_is_never_asked_for_its_tree(self):
        lane, asked = self.find(AGENT)
        self.assertEqual(lane.serial, "hubphone")
        lane.ocr = self.tmp / "ocr"
        lane.ocr.write_text("#!/bin/sh\necho Tonight\n")
        lane.ocr.chmod(0o755)
        self.assertIn("Tonight", lane.words(self.tmp / "picture.png"))
        lane.only_ours()
        self.assertEqual([line for line in asked() if "uiautomator" in line], [])

    # MEASURES (function): on such a phone another app's window over ours throws the picture out, and the driven screen does not
    # IF RED (2): stop the Android lane; a person's banner or call could be published
    # SEEN RED: fleet-plugin/scripts/shots/lanes/android.py: `            others = visible(self.shell("dumpsys window windows")) - {self.build, "com.android.systemui"}` -> `            others = set()`
    def test_a_window_over_ours_is_caught(self):
        lane, _ = self.find(AGENT, over="org.example.chat")
        with self.assertRaisesRegex(RuntimeError, "another app was on the screen"):
            lane.only_ours()

    # MEASURES (function): what is in front is read from the phone's own screen, not the one a service drives
    # IF RED (2): fix it; every picture on such a phone is thrown out as another app's
    # SEEN RED: fleet-plugin/scripts/shots/lanes/android.py: `        if re.match(r"0\b", part):` -> `        if True:`
    def test_the_driven_screen_is_not_the_phones(self):
        lane, _ = self.find(AGENT)
        try:
            said = lane.only_ours()
        except RuntimeError as err:
            said = str(err)
        self.assertIsNone(said)

    # MEASURES (function): a run that ends with the phone's service no longer running says so
    # IF RED (2): fix it; what the phone is there to do could be broken with nobody told
    # SEEN RED: fleet-plugin/scripts/shots/lanes/android.py: `                            wrong.append(f"{name.split('/')[0]} is no longer running")` -> `                            pass`
    def test_a_stopped_service_is_said(self):
        lane, _ = self.find(AGENT, alive="")
        lane.out = self.tmp / "out"
        with self.assertRaisesRegex(RuntimeError, "org.example.agent is no longer running"):
            lane.__exit__(None, None, None)

    # MEASURES (function): a phone that will not say which services are on is asked nothing else
    # IF RED (3): stop the Android lane; it could be a phone that does a job
    # SEEN RED: fleet-plugin/scripts/shots/lanes/android.py: `                if not said:` -> `                if False:`
    def test_no_answer_means_left_alone(self):
        lane, asked = self.find("")
        self.assertIsNone(lane.serial)
        self.assertEqual([line for line in asked() if line != "devices"],
                         ["-s hubphone shell settings get secure enabled_accessibility_services"])

    # MEASURES (feature): a phone with no accessibility service is still used for pictures
    # IF RED (2): fix it; no Android picture is taken on any bench device
    # SEEN RED: fleet-plugin/scripts/shots/lanes/android.py: `if s and s != "null"]` -> `if s]`
    def test_a_plain_phone_is_used(self):
        lane, _ = self.find("null")
        self.assertEqual((lane.serial, lane.job), ("hubphone", None))

    # MEASURES (function): a screen reader counts as a job unless we say we turned it on, and saying so passes nothing else
    # IF RED (2): fix it; a person's screen reader is suspended under them
    # SEEN RED: fleet-plugin/scripts/shots/lanes/android.py: `s == ours and s.split("/")[0] in SCREEN_READERS` -> `s.split("/")[0] in SCREEN_READERS`
    def test_only_the_screen_reader_we_turned_on_passes(self):
        self.assertIsNotNone(android.hub(READER))
        self.assertIsNone(android.hub(READER, ours=READER))
        self.assertIsNotNone(android.hub(AGENT, ours=AGENT))
        self.assertIsNotNone(android.hub(None))


def setUpModule():
    """A lane writes down what it installed. Never into this computer's own record."""
    home = tempfile.TemporaryDirectory()
    unittest.addModuleCleanup(home.cleanup)
    patch = mock.patch.dict(os.environ, {"SHOTS_HOME": home.name})
    patch.start()
    unittest.addModuleCleanup(patch.stop)


if __name__ == "__main__":
    unittest.main()
