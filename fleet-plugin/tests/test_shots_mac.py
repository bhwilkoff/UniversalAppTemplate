"""The Mac capture build on the owner's own Mac: sandboxed, so it cannot read or write their files, and never in front of
what they are doing. No app is signed or opened here: every command is recorded and answered."""
import plistlib
import re
import sys
import tempfile
import os
import unittest
from pathlib import Path
from unittest import mock

from helpers import PLUGIN, Case

sys.path.insert(0, str(PLUGIN / "scripts"))
from shots import firewall  # noqa: E402
from shots.lanes import apple  # noqa: E402

CONFIG = {"app": {"apple": {"id": "app.sing", "never_built": ["realserver.example.org"]}}}
KEY = "app.sing.shots:Apple Development: A (X1)"


class Codesign:
    """Answers `codesign`: what was signed with what, and the entitlements the app then reads back."""

    def __init__(self, rights=None):
        self.signed, self.rights = [], rights

    def __call__(self, *cmd, **kw):
        words = [str(c) for c in cmd]
        said = ""
        if "-d" in words:
            said = plistlib.dumps(self.rights).decode() if self.rights is not None else ""
        elif words[0].endswith("winid"):
            said = "7"                                  # a window's number
        elif words[0] == "codesign":
            rights = plistlib.loads(Path(words[words.index("--entitlements") + 1]).read_bytes()) if "--entitlements" in words else None
            self.signed.append((Path(words[-1]).name, rights))
        return mock.Mock(returncode=0, stdout=said, stderr="")


class Sandbox(Case):
    def app(self):
        app = self.tmp / "Sing.app"
        for inner in ("Contents/MacOS", "Contents/Frameworks/A.framework", "Contents/PlugIns/W.appex"):
            (app / inner).mkdir(parents=True, exist_ok=True)
        return app

    # MEASURES (function): the app photographed on the owner's Mac is signed into a sandbox with the network and nothing else,
    #   and what it carries inside is signed first
    # IF RED (3): stop the Mac lane; a capture build would run as the owner, able to read and change their files
    # SEEN RED: fleet-plugin/scripts/shots/lanes/apple.py: `MAC_RIGHTS = {"com.apple.security.app-sandbox": True, ` -> `MAC_RIGHTS = {`
    # SEEN RED: fleet-plugin/scripts/shots/lanes/apple.py: `        shutil.rmtree(app / "Contents" / extra, ignore_errors=True)` -> `        pass`
    def test_the_build_is_signed_into_a_sandbox(self):
        app, signing = self.app(), Codesign({"com.apple.security.app-sandbox": True, "com.apple.security.network.client": True})
        with mock.patch.object(apple, "run", signing), mock.patch.object(apple, "sandboxed"):
            apple.sandbox(app, identity="-")
        self.assertEqual(signing.signed, [("A.framework", None),
                                          ("Sing.app", {"com.apple.security.app-sandbox": True, "com.apple.security.network.client": True})])
        self.assertFalse((app / "Contents" / "PlugIns").exists())

    # MEASURES (function): a Mac build with no sandbox, or with any right besides, is not opened
    # IF RED (3): stop the Mac lane
    # SEEN RED: fleet-plugin/scripts/shots/lanes/apple.py: `    if rights.get("com.apple.security.app-sandbox") is not True:` -> `    if False:`
    # SEEN RED: fleet-plugin/scripts/shots/lanes/apple.py: `    if extra:\n        raise RuntimeError(f"the Mac capture build is signed with` -> `    if False:\n        raise RuntimeError(f"the Mac capture build is signed with`
    def test_a_build_without_a_sandbox_is_refused(self):
        for rights, said in ((None, "no sandbox"), ({"com.apple.security.network.client": True}, "no sandbox"),
                             ({"com.apple.security.app-sandbox": True, "com.apple.security.files.downloads.read-write": True}, "downloads")):
            with mock.patch.object(apple, "run", Codesign(rights)), self.assertRaisesRegex(RuntimeError, said):
                apple.sandboxed(self.tmp)

    def lane(self, may=True):
        lane = apple.MacLane(self.tmp, CONFIG)
        lane.out, lane.app = self.tmp, self.app()
        (lane.app / "Contents" / "Info.plist").write_bytes(plistlib.dumps({"CFBundleExecutable": "Sing"}))
        lane.tool = lambda name: self.tmp / name
        patches = [mock.patch.dict("os.environ", {"GITHUB_ACTIONS": ""}), mock.patch.object(apple, "lent", lambda: True),
                   mock.patch.object(apple, "may_photograph", lambda: may),
                   mock.patch.object(apple, "run", Codesign({"com.apple.security.app-sandbox": True}))]
        for patched in patches:
            patched.start()
            self.addCleanup(patched.stop)
        return lane

    # MEASURES (feature): on the owner's Mac the lane sandboxes the build before it opens it, and asks for nothing on screen
    # IF RED (3): stop the Mac lane
    # SEEN RED: fleet-plugin/scripts/shots/lanes/apple.py: `            sandbox(self.app)` -> `            pass`
    # SEEN RED: fleet-plugin/scripts/shots/lanes/apple.py: `            if not may_photograph():` -> `            if False:`
    def test_the_lane_sandboxes_before_it_opens(self):
        lane = self.lane()
        with mock.patch.object(apple, "sandbox") as made, mock.patch.object(apple, "proven"), \
                mock.patch.object(firewall, "asking", lambda: None):
            lane.open()
        made.assert_called_once_with(lane.app)
        lane = self.lane(may=False)
        with mock.patch.object(apple, "sandbox"), self.assertRaisesRegex(RuntimeError, "may not record") as held:
            lane.open()
        self.assertTrue(held.exception.away)

    # MEASURES (function): a Mac window is opened without the Mac being lent, and a killed run's copy of that build is stopped first
    # IF RED (2): fix it; Mac pictures wait for a loan they do not need, or an old window stays on the owner's screen
    # SEEN RED: fleet-plugin/scripts/shots/lanes/apple.py: `            run("pkill", "-f", re.escape(str(self.binary)), check=False)` -> `            pass`
    def test_a_window_needs_no_loan_and_old_ones_are_stopped(self):
        lane = self.lane()
        asked = mock.Mock(return_value=mock.Mock(returncode=0, stdout="15.0", stderr=""))
        with mock.patch.object(apple, "lent", lambda: False), mock.patch.object(apple, "run", asked), \
                mock.patch.object(apple, "sandbox"), mock.patch.object(apple, "proven"), mock.patch.object(firewall, "asking", lambda: None):
            try:
                lane.open()
                said = "opened"
            except RuntimeError as err:
                said = str(err)
        self.assertEqual(said, "opened")
        self.assertIn(("pkill", "-f", re.escape(str(lane.binary))), [call.args for call in asked.call_args_list])

    def rules(self, rows, key=KEY):
        """A rules file as LuLu writes one: a keyed archive, holding `rows` under `key`."""
        objects = ["$null"]

        def put(value):
            if value is None:
                return plistlib.UID(0)
            if isinstance(value, dict):
                box = {}
                objects.append(box)
                here = plistlib.UID(len(objects) - 1)
                box.update({"NS.keys": [put(k) for k in value], "NS.objects": [put(v) for v in value.values()]})
                return here
            if isinstance(value, list):
                box = {}
                objects.append(box)
                here = plistlib.UID(len(objects) - 1)
                box["NS.objects"] = [put(v) for v in value]
                return here
            objects.append(value)
            return plistlib.UID(len(objects) - 1)

        root = put({key: {"rules": rows}})
        path = self.tmp / "rules.plist"
        path.write_bytes(plistlib.dumps({"$archiver": "NSKeyedArchiver", "$objects": objects, "$top": {"root": root}},
                                        fmt=plistlib.FMT_BINARY))
        return path

    # MEASURES (function): only a rule that allows this build's id and certificate to connect anywhere, for good, counts
    # IF RED (3): stop the Mac lane; it would open a build LuLu then asks the owner about
    # SEEN RED: fleet-plugin/scripts/shots/firewall.py: `if any(r.get("action") != ALLOW for r in live):` -> `if False:`
    # SEEN RED: fleet-plugin/scripts/shots/firewall.py: `and r.get("pid") is None` -> ``
    # SEEN RED: fleet-plugin/scripts/shots/firewall.py: `r.get("endpointAddr") == "*" and ` -> ``
    # SEEN RED: fleet-plugin/scripts/shots/firewall.py: `live = [r for r in rules if not r.get("isDisabled")]` -> `live = rules`
    def test_only_a_standing_allow_counts(self):
        allow = {"action": 1, "endpointAddr": "*", "endpointPort": "*", "pid": None, "expiration": None, "isDisabled": None}
        self.assertTrue(firewall.allowed(KEY, self.rules([allow])))
        for rows in ([], [dict(allow, action=0)], [allow, dict(allow, action=0, endpointAddr="example.org")],
                     [dict(allow, pid=12)], [dict(allow, expiration=1)], [dict(allow, endpointAddr="example.org")],
                     [dict(allow, isDisabled=1)]):
            self.assertFalse(firewall.allowed(KEY, self.rules(rows)), rows)
        self.assertFalse(firewall.allowed(KEY, self.rules([allow], key="app.other:Apple Development: A (X1)")))
        self.assertFalse(firewall.allowed(KEY, self.tmp / "none.plist"))

    # MEASURES (function): where LuLu would ask, the lane opens the build with the network only under a standing allow; with
    #   none it takes nothing, unless the app's screens need no network, and then the build is signed with none
    # IF RED (3): stop the Mac lane; each run puts an alert on the owner's screen and waits for them
    # SEEN RED: fleet-plugin/scripts/shots/lanes/apple.py: `                sandbox(self.app, network=False)` -> `                pass`
    # SEEN RED: fleet-plugin/scripts/shots/lanes/apple.py: `                if not self.config["app"]["apple"].get("mac_offline"):` -> `                if False:`
    # SEEN RED: fleet-plugin/scripts/shots/lanes/apple.py: `asking == "LuLu" and key and firewall.allowed(key)` -> `asking == "LuLu"`
    # SEEN RED: fleet-plugin/scripts/shots/firewall.py: `.returncode != 1` -> `.returncode == 0`
    def test_a_build_lulu_would_ask_about_is_not_opened(self):
        for answer, runs in ((0, True), (1, False), (3, True)):
            with mock.patch.object(firewall.subprocess, "run", lambda *a, **k: mock.Mock(returncode=answer)):
                self.assertEqual(firewall.running("x"), runs, answer)
        with_net = {"com.apple.security.app-sandbox": True, "com.apple.security.network.client": True}
        for allowed, offline, signed in ((True, False, with_net), (False, False, None),
                                         (False, True, {"com.apple.security.app-sandbox": True})):
            lane, signing = self.lane(), Codesign(with_net)
            lane.config = {"app": {"apple": dict(CONFIG["app"]["apple"], mac_offline=offline)}}
            with mock.patch.object(apple, "run", signing), mock.patch.object(apple, "proven"), \
                    mock.patch.object(firewall, "asking", lambda: "LuLu"), mock.patch.object(apple, "firewall_key", lambda app: KEY), \
                    mock.patch.object(firewall, "allowed", lambda key: allowed):
                if signed:
                    lane.open()
                    self.assertEqual(signing.signed[-1], ("Sing.app", signed))
                else:
                    with self.assertRaisesRegex(RuntimeError, "mac-approve") as held:
                        lane.open()
                    self.assertTrue(held.exception.away)

    # MEASURES (function): a rule's name is the build's id and its certificate, and a build signed with none has no rule
    # IF RED (2): fix it; the owner's Allow is never found, or a rule that follows a path is trusted for a new build
    # SEEN RED: fleet-plugin/scripts/shots/lanes/apple.py: `    signer = re.search(r"^Authority=(.+)$", said, re.M)` -> `    signer = re.search(r"^(?:Authority=|Signature=)(.+)$", said, re.M)`
    def test_the_rule_is_by_id_and_certificate(self):
        app = self.app()
        (app / "Contents" / "Info.plist").write_bytes(plistlib.dumps({"CFBundleIdentifier": "app.sing.shots"}))
        said = "Identifier=app.sing.shots\nAuthority=Apple Development: A (X1)\nAuthority=Apple Root CA\n"
        with mock.patch.object(apple, "run", lambda *a, **k: mock.Mock(stderr=said)):
            self.assertEqual(apple.firewall_key(app), KEY)
        with mock.patch.object(apple, "run", lambda *a, **k: mock.Mock(stderr="Signature=adhoc\n")):
            self.assertIsNone(apple.firewall_key(app))

    # MEASURES (function): mac-approve opens the build as a capture would, with a screen's own door, and waits for the Allow
    # IF RED (2): fix it; the app starts as a person's copy would, and may ask to sign in on the owner's screen
    # SEEN RED: fleet-plugin/scripts/shots/lanes/apple.py: `                                  for part in ("--env", f"{key}={value}")], app)` -> `                                  for part in ()], app)`
    def test_approving_opens_a_screens_door(self):
        lane, opened, answers = self.lane(), [], iter([False, True])
        lane.config = {**lane.config, "routes": {"Home": {"mac": {"door": {"APP_START_TAB": "home"}}}}}
        with mock.patch.object(apple, "build", lambda *a, **k: lane.app), mock.patch.object(apple, "sandbox"), \
                mock.patch.object(apple, "proven"), mock.patch.object(apple, "firewall_key", lambda app: KEY), \
                mock.patch.object(firewall, "asking", lambda: "LuLu"), \
                mock.patch.object(firewall, "allowed", lambda *a, **k: next(answers)), \
                mock.patch.object(apple, "run", lambda *a, **k: opened.append([str(x) for x in a])):
            self.assertTrue(lane.approve(minutes=1))
        self.assertIn("APP_START_TAB=home", opened[0])

    # MEASURES (function): a capture build that takes the owner's focus is stopped, and no further screen is opened
    # IF RED (2): fix it; screen after screen would jump in front of what the owner is typing
    # SEEN RED: fleet-plugin/scripts/shots/lanes/apple.py: `                if self.here and before != process.pid and front_pid() == process.pid:` -> `                if False:`
    def test_one_that_comes_to_the_front_ends_the_lane(self):
        lane = self.lane()
        lane.here, lane.binary, lane.winid = True, self.tmp / "Sing", self.tmp / "winid"
        stopped, fronts = [], iter([1, 42])
        process = mock.Mock(pid=42, poll=lambda: 0, send_signal=lambda sig: stopped.append(sig), wait=lambda timeout: 0)
        with mock.patch.object(apple, "Background", return_value=process), mock.patch.object(apple, "front_pid", lambda: next(fronts)), \
                mock.patch("time.sleep"):
            with self.assertRaisesRegex(apple.Worn, "came to the front"):
                with lane.showing("Home", {}, "Mac") as (frame, alive):
                    frame(self.tmp / "a.png")
            with self.assertRaisesRegex(apple.Worn, "no more screens"):
                with lane.showing("Home", {}, "Mac"):
                    pass
        self.assertEqual(len(stopped), 1)


class Settings(Case):
    # MEASURES (function): a Settings door on the owner's Mac takes the frontmost window, and every launch there is light
    # IF RED (2): fix it; the main window would be filed as Settings, or pictures would be dark when the owner's Mac is
    # SEEN RED: fleet-plugin/scripts/shots/lanes/apple.py: `        front = ["front"] if env.get("APP_OPEN_SETTINGS") == "1" else []` -> `        front = []`
    # SEEN RED: fleet-plugin/scripts/shots/lanes/apple.py: `            "--args", "-NSRequiresAquaSystemAppearance", "YES")` -> `            )`
    def test_settings_window_and_light(self):
        lane = apple.MacLane.__new__(apple.MacLane)
        lane.here, lane.stole, lane.winid, lane.app, lane.binary = True, False, "winid", "Sing.app", self.tmp / "Sing"
        lane.config, lane.spent = {}, {}
        said = []

        def run(*command, **_):
            said.append([str(word) for word in command])
            return mock.Mock(stdout="7")

        with mock.patch.object(apple, "run", run), mock.patch.object(apple, "front_pid", return_value=1), mock.patch("time.sleep"), \
                mock.patch.object(apple, "door", return_value={"APP_OPEN_SETTINGS": "1"}), \
                mock.patch.object(apple.Background, "found", side_effect=[set(), {42}]), \
                mock.patch.object(apple.Background, "send_signal"), mock.patch.object(apple.Background, "wait"), \
                mock.patch.object(apple.Background, "poll", return_value=0):
            with lane.showing("Settings", {}, "Mac") as (frame, _):
                frame(self.tmp / "a.png")
        opened, asked = next(c for c in said if c[0] == "open"), next(c for c in said if c[0] == "winid")
        self.assertEqual((opened[-3:], asked[1:]), (["--args", "-NSRequiresAquaSystemAppearance", "YES"], ["42", "front"]))


def setUpModule():
    """A lane writes down what it installed. Never into this computer's own record."""
    home = tempfile.TemporaryDirectory()
    unittest.addModuleCleanup(home.cleanup)
    patch = mock.patch.dict(os.environ, {"SHOTS_HOME": home.name})
    patch.start()
    unittest.addModuleCleanup(patch.stop)


if __name__ == "__main__":
    unittest.main()
