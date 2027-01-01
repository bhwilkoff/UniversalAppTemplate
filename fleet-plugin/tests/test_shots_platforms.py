"""roster.py counts only what an app says it ships, and shots.py refuses a declaration that leaves a counted device unsaid."""
import json
import sys
import tempfile
import os
import unittest
from unittest import mock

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


ACTIVITY = """package a
class SetupActivity : Activity() {
    override fun onCreate(state: Bundle?) { setContentView(TextView(this).apply { text = headline() }) }
}
"""
WORDS = """package a
fun headline() = "%s"

fun unrelated() = "%s"
"""


class PlainAndroid(unittest.TestCase):
    def listed(self, folder="main", headline="Let us set up the door", other="Something else"):
        code = f"app/src/{folder}/java/a"
        files = {**app({"Android TV": "a stub"}, {"Android": "an app"}), f"{code}/SetupActivity.kt": ACTIVITY,
                 "app/src/main/java/a/Words.kt": WORDS % (headline, other)}
        return {row["surface"]: row["look"] for row in roster.survey(files) if row["shape"] == "Android phone"}

    # MEASURES (function): a screen drawn with Android's own views is counted, so somebody takes and looks at its picture
    # IF RED (2): fix it; Garage Agent's only screen was never pictured, and its clock could not be read
    # SEEN RED: fleet-plugin/scripts/roster.py: `    names.update({n: found[n].where for n in alone})` -> `    pass`
    # RUN: python3 -m unittest discover -s fleet-plugin/tests -p test_shots_platforms.py -k test_an_activity_without_compose
    def test_an_activity_without_compose(self):
        self.assertEqual(list(self.listed()), ["SetupActivity"])

    # MEASURES (function): new words on such a screen make its picture old, and words it never shows do not
    # IF RED (2): fix it; the picture would go on showing words the app no longer says
    # SEEN RED: fleet-plugin/scripts/roster.py: `any(b.startswith("fun") and '""' in b for` -> `any(False for`
    # RUN: python3 -m unittest discover -s fleet-plugin/tests -p test_shots_platforms.py -k test_its_words_live_elsewhere
    def test_its_words_live_elsewhere(self):
        self.assertNotEqual(self.listed(), self.listed(headline="The door is closed"))
        self.assertEqual(self.listed(), self.listed(other="Nothing at all"))

    # MEASURES (function): an activity only the debug build has is not owed a picture
    # IF RED (2): fix it; Ear Drama's checks would fail for a speed test nobody can open
    # SEEN RED: fleet-plugin/scripts/roster.py: `"/src/debug/" not in f"/{p}" and ` -> ``
    # RUN: python3 -m unittest discover -s fleet-plugin/tests -p test_shots_platforms.py -k test_a_debug_activity
    def test_a_debug_activity(self):
        self.assertEqual(self.listed(folder="debug"), {})


def setUpModule():
    """A lane writes down what it installed. Never into this computer's own record."""
    home = tempfile.TemporaryDirectory()
    unittest.addModuleCleanup(home.cleanup)
    patch = mock.patch.dict(os.environ, {"SHOTS_HOME": home.name})
    patch.start()
    unittest.addModuleCleanup(patch.stop)


if __name__ == "__main__":
    unittest.main()
