"""The Android lanes of shots.py: only a capture build is opened, only its own words count, and a bench device is put back."""
import importlib.util
import json
import os
import re
import struct
import sys
import tempfile
import unittest
import zipfile
from pathlib import Path
from unittest import mock

from helpers import PLUGIN

sys.path.insert(0, str(PLUGIN / "scripts"))
from shots.lanes import android  # noqa: E402

spec = importlib.util.spec_from_file_location("shots_cli_android", PLUGIN / "scripts" / "shots.py")
cli = importlib.util.module_from_spec(spec)
spec.loader.exec_module(cli)

CONFIG = {"app": {"android": {"id": "com.sam.sing.shots", "gallery": "com.sam.sing.Gallery"}}}


def apk(path, package):
    """An APK whose binary manifest names one package."""
    strings = ["manifest", "package", package]
    body, offsets = b"", []
    for text in strings:
        offsets.append(len(body))
        body += struct.pack("<H", len(text)) + text.encode("utf-16-le") + b"\0\0"
    body += b"\0" * (-len(body) % 4)
    start = 28 + 4 * len(strings)
    pool = struct.pack("<HHIIIIII", 1, 28, start + len(body), len(strings), 0, 0, start, 0) \
        + b"".join(struct.pack("<I", o) for o in offsets) + body
    attribute = struct.pack("<IIIHBBI", 0xFFFFFFFF, 1, 2, 8, 0, 3, 2)
    element = struct.pack("<HHIIIIIHHHHHH", 0x0102, 16, 36 + len(attribute), 1, 0xFFFFFFFF, 0xFFFFFFFF, 0, 20, 20, 1, 0, 0, 0) + attribute
    with zipfile.ZipFile(path, "w") as z:
        z.writestr("AndroidManifest.xml", struct.pack("<HHI", 3, 8, 8 + len(pool) + len(element)) + pool + element)
    return Path(path)


class Device:
    """What `adb shell` says and changes: enough of a phone to see that it is put back."""

    def __init__(self):
        self.size = self.density = None
        self.settings = {"system accelerometer_rotation": "1", "system user_rotation": "0"}
        self.asked = []

    def shell(self, command, **kw):
        self.asked.append(command)
        for part in command.split(";"):
            word = part.split()
            if word[:2] == ["settings", "get"]:
                return self.settings.get(" ".join(word[2:4]), "null")
            if word[:2] == ["settings", "put"]:
                self.settings[" ".join(word[2:4])] = word[4]
            if word[:2] == ["settings", "delete"]:
                self.settings.pop(" ".join(word[2:4]), None)
            if word[:1] == ["wm"] and len(word) == 3:
                setattr(self, word[1], None if word[2] == "reset" else word[2])
        if command == "wm size; wm density":
            return "".join(f"Override {what}: {value}\n" for what, value in (("size", self.size), ("density", self.density)) if value)
        return "mWakefulness=Awake" if "mWakefulness" in command else ""


class Capture(unittest.TestCase):
    def setUp(self):
        self.tmp = Path(tempfile.mkdtemp())

    # MEASURES (function): a person's own app is never installed over or opened
    # IF RED (2): stop the Android lanes; they could replace the app on the owner's device
    # SEEN RED: fleet-plugin/scripts/shots/lanes/android.py: `    if built != capture_id(config) or not built.endswith(".shots"):` -> `    if False:`
    # RUN: python3 -m unittest discover -s fleet-plugin/tests -p test_shots_android.py -k test_only_a_capture_build
    def test_only_a_capture_build(self):
        self.assertEqual(android.proven(apk(self.tmp / "a.apk", "com.sam.sing.shots"), CONFIG), "com.sam.sing.shots")
        for real in ("com.sam.sing", "com.sam.sing.debug"):
            with self.assertRaisesRegex(RuntimeError, "not a capture build"):
                android.proven(apk(self.tmp / "b.apk", real), CONFIG)

    # MEASURES (function): a build is taken to show only invented data when the real server's addresses were looked for and are
    #   not in it, those the app names for its other platforms too
    # IF RED (3): stop the Android lanes; a person's real data would be published uncovered
    # SEEN RED: fleet-plugin/scripts/shots/lanes/android.py: `        return bool(never) and not any(` -> `        return not any(`
    # SEEN RED: fleet-plugin/scripts/shots/lanes/android.py: `    never = apps["android"].get("never_built") or [word for made in apps.values() for word in made.get("never_built", [])]` -> `    never = apps["android"].get("never_built") or ["no such address"]`
    # RUN: python3 -m unittest discover -s fleet-plugin/tests -p test_shots_android.py -k test_invented_only_when_looked_for
    def test_invented_only_when_looked_for(self):
        made = self.tmp / "a.apk"
        apk(made, "com.sam.sing.shots")
        with zipfile.ZipFile(made, "a") as z:
            z.writestr("classes.dex", "https://api.sing.app")
        for others, want in (({}, False), ({"apple": {"never_built": ["api.sing.app"]}}, False), ({"apple": {"never_built": ["db.sing.app"]}}, True)):
            self.assertEqual(android.invented(made, {"app": {"android": {}, **others}}), want, others)

    # MEASURES (function): a status bar or another app cannot make a screen pass as the right one
    # IF RED (2): fix the word reader before any Android picture is published
    # SEEN RED: fleet-plugin/scripts/shots/lanes/android.py: `        if node.get("package") == package:` -> `        if True:`
    # RUN: python3 -m unittest discover -s fleet-plugin/tests -p test_shots_android.py -k test_only_its_own_words
    def test_only_its_own_words(self):
        xml = ('<hierarchy><node package="com.sam.sing.shots" text="Your shelf" content-desc="Search"/>'
               '<node package="com.android.systemui" text="Sam has a message" content-desc=""/></hierarchy>')
        self.assertEqual(android.said_by(xml, "com.sam.sing.shots"), "Your shelf\nSearch")

    # MEASURES (function): a phone made into a tablet and turned for a picture is a phone again afterward
    # IF RED (2): stop the bench lane; it would leave a device in another shape
    # SEEN RED: fleet-plugin/scripts/shots/lanes/android.py: `                self.shell(f"wm {what} {was[what] or 'reset'}")` -> `                pass`
    # RUN: python3 -m unittest discover -s fleet-plugin/tests -p test_shots_android.py -k test_the_device_is_put_back
    def test_the_device_is_put_back(self):
        lane, device = android.Lane(self.tmp, CONFIG, "android"), Device()
        lane.shell, lane.out = device.shell, self.tmp
        lane.frame = lambda path: Path(path).write_bytes(bytes(16) + struct.pack(">II", 1080, 2400))
        was = lane.state()
        lane.was = was
        with mock.patch("time.sleep"):
            lane.arrange("Android tablet")
            lane.arrange("Android phone sideways")
            lane.arrange("Android tablet")
        self.assertEqual(device.size, "1600x2560")
        self.assertEqual(lane.put_back(was), [])
        self.assertEqual((device.size, device.density, device.settings["system user_rotation"]), (None, None, "0"))
        self.assertNotIn("global heads_up_notifications_enabled", device.settings)
        self.assertIn("cmd statusbar send-disable-flag none", device.asked)

    # MEASURES (function): the only thing `am start` can open is the capture build, with each extra in its type
    # IF RED (2): stop the lane; a route could open the person's own app
    # SEEN RED: fleet-plugin/scripts/shots/lanes/android.py: `        component = shlex.quote(f"{self.build}/{activity}")` -> `        component = activity`
    # RUN: python3 -m unittest discover -s fleet-plugin/tests -p test_shots_android.py -k test_a_launch_names_the_capture_build
    def test_a_launch_names_the_capture_build(self):
        lane, device = android.Lane(self.tmp, CONFIG, "android"), Device()
        lane.shell = device.shell
        lane.launch("PersonScreen", {"gallery": True, "door": {"mute": True}})
        self.assertEqual(device.asked[-1], "am start -W -n com.sam.sing.shots/com.sam.sing.Gallery --ez mute true --es APP_SHOW PersonScreen")

    # MEASURES (function): on the owner's Mac an emulator is never driven, even when the bench file names one
    # IF RED (2): stop the lane on this Mac
    # SEEN RED: fleet-plugin/scripts/shots/lanes/android.py: `            if not serial or serial.startswith("emulator-"):` -> `            if not serial:`
    # RUN: python3 -m unittest discover -s fleet-plugin/tests -p test_shots_android.py -k test_no_emulator_on_the_mac
    def test_no_emulator_on_the_mac(self):
        bench = self.tmp / "bench.json"
        bench.write_text(json.dumps({"devices": {"pixel": {"serial": "emulator-5554"}}}))
        with mock.patch.dict(os.environ, {"DEVICE_BENCH": str(bench), "GITHUB_ACTIONS": ""}), \
                mock.patch.dict(sys.modules, {"devlease": mock.MagicMock()}), \
                mock.patch.object(android.Lane, "attached", lambda self: ["emulator-5554"]), \
                mock.patch.object(android.Lane, "in_use", lambda self, serial: None), \
                mock.patch.object(android, "run", return_value=mock.Mock(returncode=0, stdout="null")):      # and no service is on
            lane = android.Lane(self.tmp, CONFIG, "android")
            with self.assertRaises(android.Away):
                lane.find()

    # MEASURES (function): a phone that is busy or gone does not make the lane count as broken
    # IF RED (2): fix it; three busy evenings would stop Android pictures until the code changed
    # SEEN RED: fleet-plugin/scripts/shots.py: `BENCH_APPLE, "tvos") and not getattr(err, "away", False):` -> `BENCH_APPLE, "tvos"):`
    # RUN: python3 -m unittest discover -s fleet-plugin/tests -p test_shots_android.py -k test_a_busy_device
    def test_a_busy_device(self):
        app = mock.Mock(folder=self.tmp / "set", pairs=[])
        app.git.return_value = "abc"

        def away(root, config):
            raise android.Away("pixel is held")

        with mock.patch.object(cli, "owed", return_value=[{"surface": "A", "shape": "Android phone"}]), \
                mock.patch.object(cli, "with_pillow"), mock.patch.dict(sys.modules, {"PIL": mock.MagicMock()}):
            with self.assertRaises(android.Away):
                cli.run(app, "android", make_lane=away)
        self.assertEqual(cli.store.Set(app.folder).manifest.get("lanes", {}), {})

    # MEASURES (function): a phone gets a capture build of today's code when the Android project is not in android/
    # IF RED (2): fix it; an old build is photographed and published as the current screen
    # SEEN RED: fleet-plugin/scripts/shots/lanes/android.py: `config["app"]["android"].get("folder", "android"))` -> `"android")`
    # RUN: python3 -m unittest discover -s fleet-plugin/tests -p test_shots_android.py -k test_another_folder
    def test_another_folder(self):
        asked = []

        def run(*cmd, **kw):
            asked.append(" ".join(map(str, cmd)))
            old = {"expired": False, "workflow_run": {"id": 1, "head_sha": "old"}}
            return mock.Mock(stdout=json.dumps({"artifacts": [old]}) if "api" in cmd else "new", returncode=int("android-agent" in cmd))

        config = {"app": {"android": {"id": "com.sam.sing", "folder": "android-agent"}}}
        with mock.patch.dict(os.environ, {"GITHUB_ACTIONS": "", "SHOTS_APP": ""}), mock.patch.object(android, "run", run), \
                mock.patch.object(android, "lent", lambda: False):      # this Mac is not lent to builds
            with self.assertRaises(android.Away):
                android.build(self.tmp, config, self.tmp)
        self.assertFalse([a for a in asked if "run download" in a])

    # MEASURES (function): the capture build of a Firebase app builds, and holds none of the real project's values
    # IF RED (2): fix it; the build fails on GitHub, or the screenshot copy writes to the real backend
    # SEEN RED: fleet-plugin/scripts/shots/lanes/android.py: `        data["client"] = [client]` -> `        pass`
    # RUN: python3 -m unittest discover -s fleet-plugin/tests -p test_shots_android.py -k test_firebase_is_invented
    def test_firebase_is_invented(self):
        (self.tmp / "app").mkdir(parents=True, exist_ok=True)
        file = self.tmp / "app" / "google-services.json"
        client = {"client_info": {"mobilesdk_app_id": "real-app", "android_client_info": {"package_name": "com.a.b"}},
                  "api_key": [{"current_key": "real-key"}], "oauth_client": [{"client_id": "real-oauth", "client_type": 3}]}
        file.write_text(json.dumps({"project_info": {"project_id": "real-project"}, "client": [client, client]}))
        android.invented_services(self.tmp, "com.a.b.shots")
        text = file.read_text()
        self.assertNotIn("real-", text)
        clients = json.loads(text)["client"]
        self.assertEqual([c["client_info"]["android_client_info"]["package_name"] for c in clients], ["com.a.b.shots"])

    # MEASURES (function): a picture is kept only if it still matches the screen after the words that approve it were read
    # IF RED (2): fix it; Home gets published under another screen's name
    # SEEN RED: fleet-plugin/scripts/shots/lanes/android.py: `self.frame(again)` -> `pass`
    # RUN: python3 -m unittest discover -s fleet-plugin/tests -p test_shots_android.py -k test_the_app_went_on
    def test_the_app_went_on(self):
        shown = ["home"]
        lane = android.Lane.__new__(android.Lane)
        lane.out, lane.emulator, lane.lane = self.tmp, True, "android"
        lane.arrange = lane.launch = lambda *a: None
        lane.front = lambda: True
        lane.frame = lambda picture: picture.write_text(shown[0])

        def words(picture):
            shown[0] = "settings"      # the app navigates while the words are read
            return "Appearance"

        lane.words = words
        with mock.patch.object(android, "GAP", 0), mock.patch.object(android.verify, "blind", return_value=False), \
                mock.patch.object(android.verify, "same", lambda a, b, **kw: float(a.read_text() == b.read_text())):
            picture, *_ = lane.take("Settings", {}, "Android phone", "Appearance")
        self.assertEqual(picture.read_text(), "settings")

    # MEASURES (function): the capture build, and no other app, is told no to the network, notices, camera, and microphone
    # IF RED (3): stop Android capture; a prompt would cover the screens, or the build would look around the home
    # SEEN RED: fleet-plugin/scripts/shots/lanes/android.py: `            self.shell(f"pm set-permission-flags {self.build}` -> `            str(f"pm set-permission-flags {self.build}`
    # SEEN RED: fleet-plugin/scripts/shots/lanes/android.py: `            self.shell(f"pm revoke {self.build}` -> `            str(f"pm revoke {self.build}`
    # RUN: python3 -m unittest discover -s fleet-plugin/tests -p test_shots_android.py -k test_the_capture_build_is_told_no
    def test_the_capture_build_is_told_no(self):
        lane = android.Lane(self.tmp, CONFIG, "androidtv")
        asked = []

        def shell(command, **kw):
            asked.append(command)
            return f"package:{lane.build}" if command.startswith("pm list") else ""

        lane.shell, lane.adb, lane.emulator, lane.apk = shell, mock.Mock(), True, "a.apk"
        lane.open()
        for name in ("ACCESS_LOCAL_NETWORK", "NEARBY_WIFI_DEVICES", "POST_NOTIFICATIONS", "CAMERA", "RECORD_AUDIO"):
            self.assertIn(f"pm revoke com.sam.sing.shots android.permission.{name} 2>&1", asked)
            self.assertIn(f"pm set-permission-flags com.sam.sing.shots android.permission.{name} user-set user-fixed 2>&1", asked)
        self.assertEqual({c.split()[2] for c in asked if c.startswith(("pm revoke", "pm set-permission"))}, {"com.sam.sing.shots"})

    # MEASURES (function): Android's "Viewing full screen" notice is off while pictures are taken, and a phone's own answer comes back
    # IF RED (2): fix it; a full-screen view is photographed under the notice, or a person's phone is left changed
    # SEEN RED: fleet-plugin/scripts/shots/lanes/android.py: `        self.shell("settings put secure immersive_mode_confirmations confirmed")` -> `        pass`
    # SEEN RED: fleet-plugin/scripts/shots/lanes/android.py: `                "secure immersive_mode_confirmations": get("secure", "immersive_mode_confirmations"),` -> ``
    # RUN: python3 -m unittest discover -s fleet-plugin/tests -p test_shots_android.py -k test_the_full_screen_notice
    def test_the_full_screen_notice(self):
        name = "secure immersive_mode_confirmations"
        for before in (None, "com.sam.other"):
            lane, device = android.Lane(self.tmp, CONFIG, "androidtv"), Device()
            if before:
                device.settings[name] = before
            lane.shell = lambda command, **kw: f"package:{lane.build}" if command.startswith("pm list") else device.shell(command)
            lane.adb, lane.emulator, lane.apk, lane.key = mock.Mock(), False, "a.apk", f"tv-{before}"      # its own saved state
            with mock.patch.dict(os.environ, {"SHOTS_HOME": str(self.tmp)}), mock.patch("time.sleep"):
                lane.open()
            self.assertEqual(device.settings.get(name), "confirmed")
            self.assertEqual(lane.put_back(lane.was), [])
            self.assertEqual(device.settings.get(name), before)

    # MEASURES (function): a sick emulator uses up no screen's tries, and a blank screen says what was in front
    # IF RED (2): fix it; three bad emulators would stop a screen from ever being photographed
    # SEEN RED: fleet-plugin/scripts/shots/lanes/android.py: `            raise Sick(f"the emulator showed an error box: {focus[-90:]}")` -> `            pass`
    # RUN: python3 -m unittest discover -s fleet-plugin/tests -p test_shots_android.py -k test_why_there_were_no_words
    def test_why_there_were_no_words(self):
        lane = android.Lane(self.tmp, CONFIG, "android")
        lane.shell = lambda command, **kw: "mCurrentFocus=Window{1 u0 Application Not Responding: com.android.systemui}"
        with self.assertRaises(RuntimeError) as sick:
            lane.nothing("")
        self.assertTrue(getattr(sick.exception, "over", False), sick.exception)
        lane.shell = lambda command, **kw: "mCurrentFocus=Window{1 u0 com.google.launcher/.Home}"
        with self.assertRaisesRegex(RuntimeError, "not in front, this was: .*launcher"):
            lane.nothing("")

    # MEASURES (function): an emulator that stays upright is still photographed wide
    # IF RED (2): fix it; every sideways Android phone picture is refused
    # SEEN RED: fleet-plugin/scripts/shots/lanes/android.py: `            self.shell(f"wm size {tall}x{wide}")` -> `            pass`
    # RUN: python3 -m unittest discover -s fleet-plugin/tests -p test_shots_android.py -k test_an_emulator_that_will_not_turn
    def test_an_emulator_that_will_not_turn(self):
        lane, device = android.Lane(self.tmp, CONFIG, "android"), Device()
        lane.shell, lane.out, lane.emulator = device.shell, self.tmp, True
        lane.frame = lambda path: Path(path).write_bytes(b"\x89PNG" + bytes(12) + struct.pack(">II", 1080, 2400))
        with mock.patch("time.sleep"):
            lane.arrange("Android phone sideways")
        self.assertEqual(device.size, "2400x1080")


def setUpModule():
    """A lane writes down what it installed. Never into this computer's own record."""
    home = tempfile.TemporaryDirectory()
    unittest.addModuleCleanup(home.cleanup)
    patch = mock.patch.dict(os.environ, {"SHOTS_HOME": home.name})
    patch.start()
    unittest.addModuleCleanup(patch.stop)


if __name__ == "__main__":
    unittest.main()
