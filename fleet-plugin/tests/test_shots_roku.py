"""The Roku lane of shots.py: only the committed channel is sideloaded, the installer's silence is not a pass, a picture counts
only with that channel in front, and names are kept only when the app says its channel can show nobody else."""
import importlib.util
import json
import os
import subprocess
import sys
import tempfile
import unittest
import zipfile
from pathlib import Path
from unittest import mock

from helpers import PLUGIN, Case

sys.path.insert(0, str(PLUGIN / "scripts"))
from shots import store  # noqa: E402
from shots.lanes import roku  # noqa: E402

spec = importlib.util.spec_from_file_location("shots_cli_roku", PLUGIN / "scripts" / "shots.py")
cli = importlib.util.module_from_spec(spec)
spec.loader.exec_module(cli)
try:
    from PIL import Image, ImageDraw
except ImportError:
    Image = None


def commit(root, files):
    for path, text in files.items():
        (root / path).parent.mkdir(parents=True, exist_ok=True)
        (root / path).write_text(text)
    for command in (["init", "-q"], ["remote", "add", "origin", "https://example.invalid/x/sing.git"], ["add", "."],
                    ["-c", "user.name=t", "-c", "user.email=t@example.com", "commit", "-qm", "c"]):
        subprocess.run(["git", "-C", str(root), *command], check=True, capture_output=True, timeout=60)
    return root


class Lane(Case):
    # MEASURES (function): the channel a Roku picture shows is the committed one, marked as the capture build
    # IF RED (2): stop the Roku lane; a picture could show code nobody committed, or pass for the store channel
    # SEEN RED: fleet-plugin/scripts/shots/lanes/roku.py: `        done = run("git", "-C", root, "show", f"HEAD:{path}")` -> `        done = run("cat", Path(root) / path)`
    # RUN: python3 -m unittest discover -s fleet-plugin/tests -p test_shots_roku.py -k test_the_committed_channel
    def test_the_committed_channel_is_what_is_sideloaded(self):
        root = commit(self.tmp / "sing", {"roku/manifest": "title=Sing Along\n", "roku/source/main.brs": "sub Main()\nend sub\n",
                                          "roku/NOTES.md": "not channel content", "shared/words.json": "{}"})
        (root / "roku/source/main.brs").write_text("sub Main()\n    print 1\nend sub\n")      # not committed
        config = {"app": {"roku": {"extras": [["shared/words.json", "data/words.json"]]}}}
        with zipfile.ZipFile(roku.package(root, config, self.tmp)) as z:
            self.assertEqual(sorted(z.namelist()), ["data/words.json", "manifest", "source/main.brs"])
            self.assertIn(b"title=Sing Along (shots)\n", z.read("manifest"))
            self.assertNotIn(b"print", z.read("source/main.brs"))

    # MEASURES (function): a picture is kept only while the capture channel is in front, not the store channel or a screensaver
    # IF RED (3): stop the Roku lane; another channel's screen could be published
    # SEEN RED: fleet-plugin/scripts/shots/lanes/roku.py: `        return 'id="dev"' in active and MARK in active and "<screensaver" not in active` -> `        return True`
    # RUN: python3 -m unittest discover -s fleet-plugin/tests -p test_shots_roku.py -k test_only_the_capture_channel
    def test_only_the_capture_channel_counts_as_in_front(self):
        lane = roku.Lane(self.tmp, {})
        for said, front in (('<app id="dev">Sing Along (shots)</app>', True), ('<app id="dev">Sing Along</app>', False),
                            ('<app id="881015">Sing Along (shots)</app>', False),
                            ('<app id="dev">Sing Along (shots)</app><screensaver id="5">x</screensaver>', False)):
            lane.get = lambda path, said=said: said
            self.assertEqual(lane.front(), front, said)

    # MEASURES (function): a channel that did not install is reported, so an older channel is never photographed as the new one
    # IF RED (2): stop the Roku lane; pictures could show the previous build
    # SEEN RED: fleet-plugin/scripts/shots/lanes/roku.py: `    ok = bool(said) and not any(k == "error" for k, _ in said) and "identical" not in text.lower() \` -> `    ok = True or bool(said) \`
    # RUN: python3 -m unittest discover -s fleet-plugin/tests -p test_shots_roku.py -k test_only_the_installers_success
    def test_only_the_installers_success_counts(self):
        page = lambda text, kind: 'var error; var success; {"text":"%s","text_type":"text","type":"%s"}' % (text, kind)
        self.assertTrue(roku.installed(page("Install Success.", "success"))[0])
        self.assertFalse(roku.installed("<html>success error</html>")[0])
        self.assertFalse(roku.installed(page("Install Failure: Compilation Failed.", "error"))[0])
        self.assertFalse(roku.installed(page("Application Received: Identical to previous version.", "info"))[0])


    # MEASURES (function): a run with nobody at the screen reads the password from the item that asks for no approval
    # IF RED (2): stop the Roku lane; a run would hang on a Keychain prompt until it gave up
    # SEEN RED: fleet-plugin/scripts/shots/lanes/roku.py: `(("generic", "roku-dev"), ("internet", self.host))` -> `(("internet", self.host), ("generic", "roku-dev"))`
    # RUN: python3 -m unittest discover -s fleet-plugin/tests -p test_shots_roku.py -k test_the_item_that_needs
    def test_the_item_that_needs_no_approval_is_read_first(self):
        asked = []

        def keychain(*cmd, **kw):
            asked.append(cmd[1])
            return subprocess.CompletedProcess(cmd, 0, b"not-a-real-password\n", b"")
        lane = roku.Lane(self.tmp, {})
        with mock.patch.dict(os.environ, {"ROKU_DEV_PASS": ""}), mock.patch.object(roku, "run", keychain):
            self.assertEqual(lane.secret(), "not-a-real-password")
        self.assertEqual(asked, ["find-generic-password"])


@unittest.skipUnless(Image, "Pillow is missing")
class Names(Case):
    # MEASURES (function): a real device's picture with a stranger's name is refused unless the app says it can show nobody else
    # IF RED (3): stop bench capture; another person's name could be published
    # SEEN RED: fleet-plugin/scripts/shots.py: `    strangers = bench and not getattr(taker, "no_people", "")` -> `    strangers = False`
    # RUN: python3 -m unittest discover -s fleet-plugin/tests -p test_shots_roku.py -k test_names_are_kept
    def test_names_are_kept_only_when_no_person_can_be_shown(self):
        folder = self.tmp / "shots"
        root = commit(self.tmp / "sing", {"roku/manifest": "title=Sing Along\n", "roku/source/main.brs": "sub Main()\nend sub\n",
                                          "roku/components/HomeScreen.xml": '<component name="HomeScreen" extends="Group"/>',
                                          "tools/shots.json": json.dumps({"version": 1, "routes": {
                                              "HomeScreen": {"roku": {"door": {"contentId": "go:home"}}, "expect": "Your week"}}})})

        class Bench:
            source, build, real, sealed = "a Roku, bench", "sing.roku.shots", True, False

            def __init__(self, no_people):
                self.no_people = no_people

            def __enter__(self):
                return self

            def __exit__(self, *exc):
                pass

            def take(self, surface, how, shape, expect):
                path = Path(tempfile.mkdtemp()) / "a.png"
                im = Image.new("RGB", (1920, 1080), "white")
                ImageDraw.Draw(im).rectangle([100, 100, 900, 500], fill="black")
                im.save(path)
                return path, "Your week Maria Gonzalez", [], False

        for no_people, kept in (("", 0), ("no accounts", 1)):
            with mock.patch.dict(os.environ, {"SHOTS_HOME": str(folder / str(kept))}):
                app = cli.App(root)
                self.assertEqual(cli.run(app, "roku", make_lane=lambda r, c: Bench(no_people))[0], kept, no_people)
                self.assertEqual(bool((store.Set(app.folder).get("HomeScreen", "Roku") or {}).get("file")), bool(kept))


def setUpModule():
    """A lane writes down what it installed. Never into this computer's own record."""
    home = tempfile.TemporaryDirectory()
    unittest.addModuleCleanup(home.cleanup)
    patch = mock.patch.dict(os.environ, {"SHOTS_HOME": home.name})
    patch.start()
    unittest.addModuleCleanup(patch.stop)


if __name__ == "__main__":
    unittest.main()
