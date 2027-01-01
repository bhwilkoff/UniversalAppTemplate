"""shots.py's web lane, in a real browser (its own file: testproof runs a whole file, and a busy Mac has no browser)."""
import os
import shutil
import subprocess
import sys
import tempfile
import unittest
from unittest import mock
from pathlib import Path

from helpers import PLUGIN

sys.path.insert(0, str(PLUGIN / "scripts"))
sys.path.insert(0, str(PLUGIN / "scripts" / "mac"))
import roster  # noqa: E402
from shots import verify  # noqa: E402

BUSY = "no browser here: "

try:
    import agentweb
    from PIL import Image  # noqa: F401
    CHROME = bool(agentweb.find())
except ImportError:
    CHROME = False


class Copy(unittest.TestCase):
    # MEASURES (feature): a file Windows still holds open in the temporary copy does not fail the picture run
    # IF RED (2): hold the merge; every Windows picture run goes red after taking its pictures
    # SEEN RED: fleet-plugin/scripts/shots/lanes/web.py: `ignore_cleanup_errors=True` -> `ignore_cleanup_errors=False`
    def test_a_file_still_held_open_does_not_fail_the_run(self):
        from shots.lanes import web
        real = os.unlink

        def held(path, *a, **k):
            if str(path).endswith("held.dll"):
                raise PermissionError(13, "used by another process")
            return real(path, *a, **k)

        with tempfile.TemporaryDirectory() as tmp:
            (Path(tmp) / "held.dll").write_text("x")
            for args in (["init", "-q"], ["add", "-A"], ["-c", "user.name=t", "-c", "user.email=t@example.com", "commit", "-qm", "c"]):
                subprocess.run(["git", "-C", tmp, *args], check=True, timeout=30)
            try:
                with mock.patch("os.unlink", held):
                    with web.committed(tmp) as copy:
                        self.assertTrue((copy / "held.dll").is_file())
            except PermissionError as e:
                self.fail(f"the run failed on a held file: {e}")
        shutil.rmtree(copy, ignore_errors=True)


class Web(unittest.TestCase):
    # MEASURES (feature): a broken page is not filed as a picture of the screen, and a phone picture is a phone's width
    # IF RED (2): hold the merge; a broken page would read as current
    # SEEN RED: fleet-plugin/scripts/shots/lanes/web.py: `if e.get("method") == "Runtime.exceptionThrown"]` -> `if False]`
    def test_a_page_whose_script_throws_is_refused_and_375_is_375_across(self):
        if not CHROME:
            self.skipTest(BUSY + "Pillow and Chrome for Testing are needed")
        from shots.lanes import web
        with tempfile.TemporaryDirectory() as tmp:
            repo = Path(tmp)
            (repo / "index.html").write_text("<meta name=viewport content='width=device-width'><h1>Why this exists</h1><p>Words.</p>")
            (repo / "bad.html").write_text("<meta name=viewport content='width=device-width'><h1>Why this exists</h1><script>nothing.here()</script>")
            for args in (["init", "-q"], ["add", "-A"], ["-c", "user.name=t", "-c", "user.email=t@example.com", "commit", "-qm", "c"]):
                subprocess.run(["git", "-C", tmp, *args], check=True, timeout=30)
            try:
                with web.Lane(repo, {}) as lane:
                    good, words, errors, _ = lane.take("page index.html", {"open": "/"}, "web, 375 wide", "Why this")
                    self.assertIsNone(verify.judge(good, words, shape="web, 375 wide", expect="Why this", errors=errors))
                    self.assertEqual(roster.size(good)[0] % 375, 0)
                    bad, words, errors, _ = lane.take("page bad.html", {"open": "/bad.html"}, "web, 375 wide", "Why this")
                    self.assertIn("script error", verify.judge(bad, words, shape="web, 375 wide", expect="Why this", errors=errors) or "kept")
            except SystemExit as e:
                if e.code != 75:                        # agentweb: this Mac has no room for a browser now
                    raise
                self.skipTest(BUSY + "this Mac has no room for a browser; GitHub runs this one")


def setUpModule():
    """A lane writes down what it installed. Never into this computer's own record."""
    home = tempfile.TemporaryDirectory()
    unittest.addModuleCleanup(home.cleanup)
    patch = mock.patch.dict(os.environ, {"SHOTS_HOME": home.name})
    patch.start()
    unittest.addModuleCleanup(patch.stop)


if __name__ == "__main__":
    result = unittest.main(exit=False).result
    if result.wasSuccessful() and any(why.startswith(BUSY) for _, why in result.skipped):
        sys.exit(75)                                    # testproof: not proved on this computer
    sys.exit(not result.wasSuccessful())
