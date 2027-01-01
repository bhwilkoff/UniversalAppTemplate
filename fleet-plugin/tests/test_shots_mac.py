"""The Mac capture build on the owner's own Mac: sandboxed, so it cannot read or write their files, and never in front of
what they are doing. No app is signed or opened here: every command is recorded and answered."""
import plistlib
import sys
import unittest
from pathlib import Path
from unittest import mock

from helpers import PLUGIN, Case

sys.path.insert(0, str(PLUGIN / "scripts"))
from shots.lanes import apple  # noqa: E402

CONFIG = {"app": {"apple": {"id": "app.sing", "never_built": ["realserver.example.org"]}}}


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
    # SEEN RED: fleet-plugin/scripts/shots/lanes/apple.py: `            sandbox(self.app, network=not asking)` -> `            pass`
    # SEEN RED: fleet-plugin/scripts/shots/lanes/apple.py: `            if not may_photograph():` -> `            if False:`
    def test_the_lane_sandboxes_before_it_opens(self):
        lane = self.lane()
        with mock.patch.object(apple, "sandbox") as made, mock.patch.object(apple, "proven"), \
                mock.patch.object(apple, "asking_firewall", lambda: False):
            lane.open()
        made.assert_called_once_with(lane.app, network=True)
        lane = self.lane(may=False)
        with mock.patch.object(apple, "sandbox"), self.assertRaisesRegex(RuntimeError, "may not record") as held:
            lane.open()
        self.assertTrue(held.exception.away)

    # MEASURES (function): where a firewall would ask the owner about a new app, the lane takes nothing unless the app's
    #   screens need no network, and then signs the build with none; a firewall check that fails counts as one that would ask
    # IF RED (3): stop the Mac lane; each run puts an alert on the owner's screen and waits for them
    # SEEN RED: fleet-plugin/scripts/shots/lanes/apple.py: `            sandbox(self.app, network=not asking)` -> `            sandbox(self.app)`
    # SEEN RED: fleet-plugin/scripts/shots/lanes/apple.py: `            if asking and not self.config["app"]["apple"].get("mac_offline"):` -> `            if False:`
    # SEEN RED: fleet-plugin/scripts/shots/lanes/apple.py: `if network or "network" not in k}` -> `}`
    # SEEN RED: fleet-plugin/scripts/shots/lanes/apple.py: `check=False).returncode != 1` -> `check=False).returncode == 0`
    def test_no_network_where_a_firewall_would_ask(self):
        for answer, asks in ((0, True), (1, False), (3, True)):
            with mock.patch.object(apple, "run", lambda *a, **k: mock.Mock(returncode=answer)):
                self.assertEqual(apple.asking_firewall(), asks, answer)
        lane, signing = self.lane(), Codesign({"com.apple.security.app-sandbox": True})
        with mock.patch.object(apple, "run", signing), mock.patch.object(apple, "proven"), \
                mock.patch.object(apple, "asking_firewall", lambda: True):
            with self.assertRaisesRegex(RuntimeError, "firewall") as held:
                lane.open()
            self.assertTrue(held.exception.away)
            self.assertEqual(signing.signed, [])
            lane.config = {"app": {"apple": dict(CONFIG["app"]["apple"], mac_offline=True)}}
            lane.open()
        self.assertEqual(signing.signed[-1], ("Sing.app", {"com.apple.security.app-sandbox": True}))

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


if __name__ == "__main__":
    unittest.main()
