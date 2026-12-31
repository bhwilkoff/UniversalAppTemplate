"""roster.py counts only what an app says it ships, and shots.py refuses a declaration that leaves a counted device unsaid."""
import json
import sys
import unittest

from helpers import PLUGIN

sys.path.insert(0, str(PLUGIN / "scripts"))
import roster  # noqa: E402
from shots import routes  # noqa: E402

APP = {"app/build.gradle.kts": 'applicationId = "com.example.appname"',
       "app/src/main/AndroidManifest.xml": "<category android:name=\"android.intent.category.LEANBACK_LAUNCHER\"/>",
       "index.html": "<body></body>"}


def app(not_shipped, ships=None):
    said = {"ships": ships or {}, "not_shipped": not_shipped}
    return {**APP, "tools/shots.json": json.dumps({"version": 1, "platforms": said})}


class Declared(unittest.TestCase):
    # MEASURES (function): a platform an app says it does not ship is not counted or captured
    # IF RED (2): stop the captures; they would photograph a shell nobody can install
    # SEEN RED: fleet-plugin/scripts/roster.py: `    return {shape: code for shape, code in out.items() if not any(named(shape, name) for name in gone)}` -> `    return out`
    # RUN: python3 -m unittest discover -s fleet-plugin/tests -p test_shots_platforms.py -k test_a_dropped_platform
    def test_a_dropped_platform(self):
        kept = set(roster.shapes(app({"Android TV": "a stub"})))
        self.assertIn("Android phone", kept)
        self.assertNotIn("Android TV", kept)
        self.assertEqual(set(roster.shapes(app({"Android": "a shell"}))), {"web, 375 wide", "web, 1440 wide"})

    # MEASURES (function): a declared app is judged by its words, never by the name of its Android package
    # IF RED (2): fix it; a real app whose code still says com.example would be left out
    # SEEN RED: fleet-plugin/scripts/roster.py: `if ours and (said is not None or "example" not in ours[1]):` -> `if ours and "example" not in ours[1]:`
    # RUN: python3 -m unittest discover -s fleet-plugin/tests -p test_shots_platforms.py -k test_no_guess_from_the_name
    def test_no_guess_from_the_name(self):
        self.assertIn("Android phone", roster.shapes(app({})))
        self.assertNotIn("Android phone", roster.shapes(APP))

    # MEASURES (function): a counted device the declaration says nothing about is reported
    # IF RED (2): hold the change; a new platform would be counted or dropped without anyone saying
    # SEEN RED: fleet-plugin/scripts/shots/routes.py: `            if not any(roster.named(shape, name) for name in ships):` -> `            if False:`
    # RUN: python3 -m unittest discover -s fleet-plugin/tests -p test_shots_platforms.py -k test_an_unsaid_device
    def test_an_unsaid_device(self):
        config = {"platforms": {"ships": {"web": "the site"}, "not_shipped": {}}}
        pairs = [{"surface": "view home", "shape": s} for s in ("web, 375 wide", "Roku")]
        wrong = routes.check({**config, "routes": {"view home": {"web": {}, "roku": {}, "expect": "x"}}}, pairs)
        self.assertEqual(wrong, ["Roku is counted, and `platforms` says neither that it ships nor that it does not"])


if __name__ == "__main__":
    unittest.main()
