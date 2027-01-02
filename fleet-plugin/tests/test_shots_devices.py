"""The real devices on the owner's desk: the Duo (their own phone), the iPad, the local build, and what a real device's refusal
costs. No device is touched: every devicectl call is recorded and answered here."""
import contextlib
import io
import json
import os
import plistlib
import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock

from helpers import PLUGIN, Case

sys.path.insert(0, str(PLUGIN / "scripts"))
from shots import benchjob, store, verify  # noqa: E402
from shots.lanes import apple  # noqa: E402
import importlib.util  # noqa: E402

spec = importlib.util.spec_from_file_location("shots_cli_devices", PLUGIN / "scripts" / "shots.py")
cli = importlib.util.module_from_spec(spec)
spec.loader.exec_module(cli)
try:
    from PIL import Image, ImageDraw
except ImportError:
    Image = None

CONFIG = {"app": {"apple": {"id": "app.sing", "never_built": ["realserver.example.org"]}}}


def open_display(pose=(2007, 2853), turned="landscapeRight", light="activeOn"):
    return {"result": {"orientation": {"currentDeviceNonFlatOrientation": turned},
                       "displays": [{"active": False, "backlightState": "off", "bounds": [[0, 0], [1398, 2034]], "uniqueId": "out"},
                                    {"active": True, "backlightState": light, "bounds": [[0, 0], list(pose)], "uniqueId": "in"}]}}


class Duo(Case):
    def lane(self, running=True):
        lane = apple.DuoLane(self.tmp, CONFIG)
        lane.out, lane.udid, lane.pid, lane.pose, lane.screen, lane.turned = self.tmp, "U", 5, "Duo open", "in", "landscapeRight"
        lane.said = open_display()
        lane.running = running
        lane.asked = lambda group, verb: lane.said if verb == "displays" else \
            {"result": {"runningProcesses": [{"processIdentifier": 5}] if lane.running else [{"processIdentifier": 9}]}}
        return lane

    # MEASURES (feature): the capture build goes on the owner's phone only when its own id, ending .shots, is listed
    # IF RED (3): stop; an app the owner did not allow would be installed on their own phone
    # SEEN RED: fleet-plugin/scripts/shots/lanes/apple.py: `    if build.endswith(".shots") and build in row.get("apps", []):` -> `    if build.removesuffix(".shots") in row.get("apps", []) or build in row.get("apps", []):`
    def test_the_apps_own_id_does_not_allow_the_capture_build(self):
        self.assertIsNotNone(apple.unlisted({"apps": ["app.sing"]}, "app.sing.shots"))
        self.assertIn("app.sing.shots is not in", apple.unlisted({"apps": ["app.sing"]}, "app.sing.shots"))
        self.assertIsNone(apple.unlisted({"apps": ["app.sing", "app.sing.shots"]}, "app.sing.shots"))
        self.assertIsNotNone(apple.unlisted({"apps": ["app.sing"]}, "app.sing"))

    # MEASURES (function): nothing but our own build is opened or stopped on the owner's phone, and nothing else is asked of it
    # IF RED (3): stop all Duo capture; the tool could stop the owner's app, or reboot or read their phone
    # SEEN RED: fleet-plugin/scripts/shots/lanes/apple.py: `        if (group, verb) not in DUO_VERBS:` -> `        if False:`
    # SEEN RED: fleet-plugin/scripts/shots/lanes/apple.py: `        if (group, verb) == ("process", "terminate") and str(args[-1]) not in {str(p) for p in {self.pid, *self.found} if p}:` -> `        if False:`
    def test_the_phone_is_asked_for_nothing_else(self):
        lane, sent = self.lane(), []
        with mock.patch.object(apple, "run", lambda *a, **k: sent.append(a) or mock.Mock(returncode=0)):
            for group, verb, args in (("copy", "from", ()), ("reboot", "device", ()), ("process", "launch", ("com.apple.MobileSMS",)),
                                      ("process", "terminate", ("--pid", "9"))):
                with self.assertRaisesRegex(RuntimeError, "REFUSED", msg=verb):
                    lane.ctl(group, verb, *args)
            self.assertEqual(sent, [])
            lane.ctl("process", "launch", "app.sing.shots")
            lane.ctl("process", "terminate", "--pid", "5")
        self.assertEqual(len(sent), 2)

    # MEASURES (function): a frame that may not be of our app is deleted at once, and the lane says to stop
    # IF RED (3): stop all Duo capture; a private message on the owner's screen could be kept and published
    # SEEN RED: fleet-plugin/scripts/shots/lanes/apple.py: `for path in [picture, *self.out.glob("*.png")]:` -> `for path in []:`
    def test_a_frame_that_is_not_ours_is_deleted(self):
        lane = self.lane()
        shot = self.tmp / "after.png"
        for why, set_up in (("no longer running", lambda: setattr(lane, "running", False)),
                            ("turned, folded", lambda: setattr(lane, "said", open_display(light="off"))),
                            ("turned, folded", lambda: setattr(lane, "said", open_display(pose=(1398, 2034))))):
            lane.running, lane.said = True, open_display()
            lane.untouched(shot)                    # as it was: kept
            shot.write_bytes(b"private")
            set_up()
            with self.assertRaisesRegex(apple.Spoiled, why):
                lane.untouched(shot)
            self.assertFalse(shot.exists(), why)
            self.assertTrue(lane.spoiled)
        lane = self.lane()
        lane.lent = lambda: None
        lane.before = lambda shape: None        # the look for floating windows (test_shots_floating)
        shot.write_bytes(b"private")
        lane.launch, lane.settle = lambda env: 5, lambda frame, expect: (shot, "Mum: are you coming tonight", False)
        with self.assertRaisesRegex(apple.Spoiled, "does not show"):
            lane.take("Home", {}, "Duo open", "Your shelf")
        self.assertFalse(shot.exists())

    # MEASURES (function): only the pose the phone is in can be taken, and only from the screen that is lit
    # IF RED (2): fix it; a dark outer screen is photographed as the closed Duo, or the other pose uses up its tries
    # SEEN RED: fleet-plugin/scripts/shots/lanes/apple.py: `    lit = [d for d in result["displays"] if d.get("active") and d.get("backlightState") != "off"]` -> `    lit = result["displays"][:1]`
    def test_the_lit_screen_says_the_pose(self):
        self.assertEqual(apple.active_display(open_display())[:2], ("Duo open", "in"))
        self.assertEqual(apple.active_display(open_display(pose=(1398, 2034)))[0], "Duo closed")
        self.assertEqual(apple.active_display(open_display(light="off")), (None, None, None))
        lane = self.lane()
        self.assertIsNone(lane.takes("Duo open"))
        self.assertIn("open", lane.takes("Duo closed"))


class Phone(Case):
    # MEASURES (function): an app with a space in its name is seen running on the test iPhone, and its widget is not it
    # IF RED (2): fix it; every picture of that app is thrown away as if it had crashed (Bsky Dreams, January 1, 2027)
    # SEEN RED: fleet-plugin/scripts/shots/lanes/apple.py: `unquote(str(p.get("executable", ""))).rstrip("/")) for p in found]` -> `str(p.get("executable", "")).rstrip("/")) for p in found]`
    def test_an_app_with_a_space_is_seen_running(self):
        running = [{"processIdentifier": 7, "executable": "file:///private/var/x/My%20App.app/My%20App"},
                   {"processIdentifier": 8, "executable": "file:///private/var/x/My%20App.app/PlugIns/W.appex/W"}]
        ctl = apple.Devicectl()
        ctl.devicectl = lambda *a, **k: Path(a[-1]).write_text(json.dumps({"result": {"runningProcesses": running}}))
        self.assertEqual(ctl.app_pids("U", "My App"), [7])


class Pad(Case):
    # MEASURES (function): an iPad lying sideways takes the sideways pictures, and leaves the upright ones owed
    # IF RED (2): fix it; every upright frame is refused for its shape, and a run ends with nothing kept (January 1, 2027)
    # SEEN RED: fleet-plugin/scripts/shots/lanes/apple.py: `self.held.startswith("landscape") == shape.endswith("sideways")` -> `True`
    def test_an_ipad_takes_only_the_way_it_lies(self):
        lane = object.__new__(apple.PadLane)
        lane.held = "landscapeLeft"
        self.assertIsNone(lane.takes("iPad sideways"))
        self.assertIn("lying sideways", lane.takes("iPad") or "")


class Costs(Case):
    # MEASURES (function): a screen a real device could not take keeps all three of its tries for a simulator
    # IF RED (2): hold the merge; one phone's name screening would end a screen on every machine
    # SEEN RED: fleet-plugin/scripts/shots/store.py: `        where = "bench" if real else "try"` -> `        where = "try"`
    def test_a_real_devices_refusal_uses_none_of_the_simulators_tries(self):
        set_ = store.Set(self.tmp / "set")
        for n in range(3):
            set_.failed("Home", "iPhone", "k", "it shows a name", now=1000 + n, real=True)
        self.assertTrue(set_.due("Home", "iPhone", "k", now=2000))
        self.assertFalse(set_.bench_due("Home", "iPhone", "k", now=10 ** 7))
        self.assertTrue(set_.bench_due("Home", "iPhone", "new code", now=2000))

    # MEASURES (function): the date in an iPad's status bar is not taken for a person's name, and a name still is
    # IF RED (2): fix it; every iPad picture is refused, or a stranger's name gets through
    # SEEN RED: fleet-plugin/scripts/shots/verify.py: `word.rstrip(".") in CALENDAR for word in name.split()` -> `False for word in name.split()`
    def test_a_date_is_not_a_name(self):
        self.assertIsNone(verify.stranger("9:41 AM Fri Jan 1", "Your shelf"))
        self.assertIn("name", verify.stranger("Maria Gonzalez", "Your shelf"))
        self.assertIn("name", verify.stranger("Jan Novak", "Your shelf"))

    # MEASURES (function): the invented people of a capture build are the app's own words, not strangers
    # IF RED (2): fix it; a real device refuses every screen with an invented person on it (10 of 17 on Bsky, Jan 1, 2027)
    # SEEN RED: fleet-plugin/scripts/shots.py: `        named += self.git("grep", "-l", "-w", "SHOTS", "HEAD", "--", "*.swift").replace("HEAD:", "").splitlines()` -> `        named += []`
    def test_invented_people_are_known(self):
        root = self.tmp / "app"
        root.mkdir()
        (root / "Fake.swift").write_text('#if SHOTS\nlet who = "Jo Marsh"\n#endif\n')
        (root / "src" / "shots").mkdir(parents=True)
        (root / "src" / "shots" / "Data.kt").write_text('val who = "Sam Rivera"\n')
        for args in (["init", "-q"], ["add", "-A"], ["-c", "user.name=a", "-c", "user.email=a@b", "commit", "-qm", "x"]):
            apple.run("git", "-C", root, *args)
        app = cli.App.__new__(cli.App)
        app.root, app.config, app.files = root, {}, {}
        self.assertIsNone(verify.stranger("Jo Marsh\nSam Rivera", app.public()))


class SmallChange(Case):
    # MEASURES (feature): a screen redrawn with one small mark gets its new picture, not the old one under the new code's name
    # IF RED (2): hold the merge; a design change would be graded from a picture that does not show it
    # SEEN RED: fleet-plugin/scripts/shots.py: `verify.same(app.folder / old["file"], webp) == 1.0` -> `verify.same(app.folder / old["file"], webp) >= verify.SETTLED`
    @unittest.skipUnless(Image, "Pillow is not installed")
    def test_a_small_mark_replaces_the_picture(self):
        app = mock.Mock(folder=self.tmp / "set", config={}, pairs=[])
        app.public.return_value, app.key.side_effect = "", lambda pair: pair["look"]
        set_ = store.Set(app.folder)
        taker = mock.Mock(spec=["take", "source", "build", "sealed"], source="GitHub", build="a.shots", sealed=True)
        pair = {"surface": "Purchase", "shape": "iPhone", "look": "one"}

        def shot(mark):
            im = Image.new("RGB", (750, 1624), "white")
            ImageDraw.Draw(im).rectangle([20, 300, 380, 900], fill="navy")
            if mark:
                ImageDraw.Draw(im).rectangle([600, 300, 640, 340], fill="orange")      # 1,600 of 1,218,000 pixels
            im.save(self.tmp / "shot.png")
            return str(self.tmp / "shot.png"), "Purchase", [], False

        with mock.patch.object(cli.routes, "route", return_value={"expect": "Purchase", "how": {}, "same_as": None}), \
                contextlib.redirect_stdout(io.StringIO()):
            for look, mark in (("one", False), ("two", True)):
                pair["look"] = look
                taker.take.side_effect = lambda *a, mark=mark: shot(mark)
                cli.capture(app, set_, taker, [pair], "c", 10 ** 12, cli.collections.Counter())
        with Image.open(app.folder / set_.get("Purchase", "iPhone")["file"]) as im:
            self.assertGreater(im.convert("RGB").getpixel((620, 320))[0], 200)
            self.assertLess(im.convert("RGB").getpixel((620, 320))[2], 80)


class LocalBuild(Case):
    def build(self, lent, kind="ios"):
        ran = []

        def xcodebuild(command, **kw):
            ran.append([str(c) for c in command])
            made = self.tmp / "home" / "build" / "app" / f"shots-{kind}" / "Build" / "Products" / apple.PRODUCTS[kind][1] / "Sing.app"
            made.mkdir(parents=True, exist_ok=True)
            (made / "Info.plist").write_bytes(plistlib.dumps({}))
            return mock.Mock(returncode=0)

        config = {"app": {"apple": {"id": "app.sing", "project": "Sing.xcodeproj", "scheme": "Sing"}}}
        apple.BUILT.clear()
        with mock.patch.dict(os.environ, {"GITHUB_ACTIONS": "", "SHOTS_APP": "", "SHOTS_APP_IOS": "", "SHOTS_APP_SIM": ""}), \
                mock.patch.object(apple, "lent", lambda: lent), mock.patch.object(apple.subprocess, "run", xcodebuild), \
                mock.patch.object(apple.store, "home", lambda: self.tmp / "home"), \
                mock.patch.object(apple, "source_copy", lambda root, into, commit: self.tmp), \
                mock.patch.object(apple.built, "head", lambda root: ""):
            apple.build(self.tmp / "app", config, kind)
            apple.build(self.tmp / "app", config, kind)
        return ran

    # MEASURES (feature): a lent Mac builds the capture app itself, once for all its devices, through its one build slot
    # IF RED (2): fix it; pictures wait on GitHub again, or two builds run at once on an 8 GB Mac
    # SEEN RED: fleet-plugin/scripts/shots/lanes/apple.py: `        command = in_the_slot(root, command)` -> `        pass`
    def test_a_lent_mac_builds_in_the_slot(self):
        ran = self.build(lent=True)
        self.assertEqual(len(ran), 1)
        self.assertTrue(Path(ran[0][1]).is_file(), ran[0][1])        # the slot's own script, where it is
        self.assertEqual(ran[0][2], "build")
        self.assertIn("generic/platform=iOS", ran[0])
        self.assertNotIn("Simulator", " ".join(ran[0]))

    # MEASURES (function): nothing is built on a Mac that is not lent out, and no simulator is ever built for here
    # IF RED (3): stop; a build would start while the owner has taken their Mac back
    # SEEN RED: fleet-plugin/scripts/shots/lanes/apple.py: `        if not lent():` -> `        if False:`
    def test_a_mac_not_lent_builds_nothing(self):
        with self.assertRaisesRegex(RuntimeError, "not lent") as held:
            self.build(lent=False)
        self.assertTrue(held.exception.away)
        with self.assertRaisesRegex(RuntimeError, "never on the owner's Mac"):
            self.build(lent=True, kind="sim")


class Devices(Case):
    # MEASURES (function): the job that runs by itself never opens an app on the owner's own phone
    # IF RED (3): stop the job
    # SEEN RED: fleet-plugin/scripts/shots/benchjob.py: `    return [lane for lane in wanted.get("devices") or ("ios", "ipad") if lane in LANES]` -> `    return list(wanted.get("devices") or ("ios", "ipad"))`
    def test_the_job_by_itself_never_takes_the_duo(self):
        self.assertEqual(benchjob.lanes_wanted({}), ["ios", "ipad"])
        self.assertEqual(benchjob.lanes_wanted({"devices": ["duo", "ipad"]}), ["ipad"])

    # MEASURES (function): the one command leaves the owner's own phone alone unless the Duo is named
    # IF RED (3): stop using the command; it opens apps on a phone that is in the owner's pocket
    # SEEN RED: fleet-plugin/scripts/shots.py: `(lane != "duo" if lanes is None else lane in lanes)` -> `(lanes is None or lane in lanes)`
    def test_the_duo_is_taken_only_when_named(self):
        app = mock.Mock(folder=self.tmp / "set", config={"app": {"apple": {}}})
        ran = []
        with mock.patch.object(cli, "owed", return_value=[1]), \
                mock.patch.object(cli, "run", lambda app, lane, **kw: ran.append(lane) or (1, 0)), \
                contextlib.redirect_stdout(io.StringIO()):
            cli.devices(app, away={}, send=False)
            self.assertNotIn("duo", ran)
            cli.devices(app, lanes=["duo"], away={}, send=False)
        self.assertIn("duo", ran)

    # MEASURES (feature): one command goes on to the other devices when one is away, and says why that one was skipped
    # IF RED (2): fix it; one unplugged iPad ends the pictures of every device
    # SEEN RED: fleet-plugin/scripts/shots.py: `        if gone:` -> `        if False:`
    def test_a_device_that_is_away_is_skipped_with_its_reason(self):
        app = mock.Mock(folder=self.tmp / "set", config={"app": {"apple": {}}})
        app.git.return_value = ""
        ran = []
        with mock.patch.object(cli, "owed", return_value=[1]), \
                mock.patch.object(cli, "run", lambda app, lane, **kw: ran.append(lane) or (1, 0)), \
                contextlib.redirect_stdout(io.StringIO()):
            said = cli.devices(app, lanes=["ios", "ipad"], away={"ipad": "it is away (devicectl does not reach it)"}, send=False)
        self.assertEqual(ran, ["ios"])
        self.assertIn("away", said["ipad"])

    # MEASURES (function): a paired device that is not reachable is not opened
    # IF RED (1): fix it; the run waits on a device that is not there
    # SEEN RED: fleet-plugin/scripts/shots.py: `          if d.get("connectionProperties", {}).get("tunnelState") != "unavailable"}` -> `          }`
    def test_only_what_devicectl_reaches_is_here(self):
        rows = {"iphone": {"udid": "A"}, "ipad": {"udid": "B"}}
        found = [{"hardwareProperties": {"udid": "A"}, "connectionProperties": {"tunnelState": "disconnected"}},
                 {"hardwareProperties": {"udid": "B"}, "connectionProperties": {"tunnelState": "unavailable"}}]
        self.assertEqual(list(cli.reachable({"iphone", "ipad"}, rows, found)), ["ipad"])


def setUpModule():
    """A lane writes down what it installed. Never into this computer's own record."""
    home = tempfile.TemporaryDirectory()
    unittest.addModuleCleanup(home.cleanup)
    patch = mock.patch.dict(os.environ, {"SHOTS_HOME": home.name})
    patch.start()
    unittest.addModuleCleanup(patch.stop)


if __name__ == "__main__":
    unittest.main()
