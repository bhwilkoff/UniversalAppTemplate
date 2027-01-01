"""Every lane asks one gate before it sends a device anything. Fake tools stand in; no device is contacted."""
import json
import os
import sys
import tempfile
import time
import unittest
from pathlib import Path
from unittest import mock

SCRIPTS = Path(__file__).resolve().parents[1] / "scripts"
sys.path[:0] = [str(SCRIPTS), str(SCRIPTS / "mac")]
import devlease  # noqa: E402
from shots import benchrow, lent, store  # noqa: E402
from shots.lanes import android, apple, roku, windows  # noqa: E402

NEVER = {"pixel": {"role": "test", "serial": "phone1", "never": True},
         "windows": {"role": "owner-personal-never-touch", "ssh": "user@pc", "key": "/k"},
         "duo": {"role": "owner-watches", "use": "app-only", "never": True, "apps": ["org.example.app.shots"]},
         "roku": {"role": "test", "address": "10.0.0.9", "never": True}}


class Bench(unittest.TestCase):
    def setUp(self):
        self.tmp = Path(tempfile.mkdtemp())
        self.bench = self.tmp / "bench.json"
        patches = [mock.patch.object(benchrow, "home_file", return_value=self.tmp / "home-bench.json"),
                   mock.patch.object(store, "home", return_value=self.tmp),
                   mock.patch.dict(os.environ, {"DEVICE_BENCH": str(self.bench), "A11Y_WE_TURNED_ON": ""})]
        for patch in patches:
            patch.start()
            self.addCleanup(patch.stop)
        os.environ.pop("WIN_HOST", None)
        self.write(NEVER)

    def write(self, rows):
        self.bench.write_text(json.dumps({"devices": rows}))


class Gate(Bench):
    # MEASURES (function): a phone marked never is refused before adb is run at all
    # IF RED (3): stop the Android lane; it drives a device the owner said never to touch
    # SEEN RED: fleet-plugin/scripts/shots/benchrow.py: `    if marked(name, row):` -> `    if False:`
    def test_a_never_phone_is_sent_nothing(self):
        lane = android.Lane(self.tmp, {"app": {"android": {"id": "org.example.app"}}}, "android")
        lane.emulator = False
        with mock.patch.object(android, "run") as ran, mock.patch.object(android, "adb_path", return_value="adb"):
            with self.assertRaises(android.Away) as refused:
                lane.find()
        self.assertEqual(ran.call_args_list, [])
        self.assertIn("never to be touched", str(refused.exception))

    # MEASURES (function): a PC, a Duo, and a Roku marked never are refused, and none of them is sent anything
    # IF RED (3): stop that lane; it drives a device the owner said never to touch
    # SEEN RED: fleet-plugin/scripts/shots/lanes/windows.py: `    row = benchrow.may(name, benchrow.LANE_ACTS["windows"], "windows")` -> `    row = found[name]`
    def test_a_never_pc_duo_and_roku_are_refused(self):
        self.write(dict(NEVER, windows={"role": "test", "ssh": "user@pc", "key": "/k", "never": True}))
        lent.give("duo", 60)
        with mock.patch.object(roku.Lane, "get") as asked:
            for ask in (windows.bench, apple.duo_row, lambda: roku.Lane(self.tmp, {"app": {}}).find()):
                with self.assertRaises(benchrow.Refused):
                    ask()
        self.assertEqual(asked.call_args_list, [])

    # MEASURES (function): a never mark in this Mac's own file counts when another file is in force, and under another name
    # IF RED (3): stop the run; a second bench file drives a device the owner's own file forbids
    # SEEN RED: fleet-plugin/scripts/shots/benchrow.py: `            same = other == name or any(` -> `            same = other == name and any(`
    def test_a_mark_in_the_owners_file_counts(self):
        (self.tmp / "home-bench.json").write_text(json.dumps({"devices": {"mine": {"serial": "phone1", "never": True}}}))
        self.write({"pixel": {"role": "test", "serial": "phone1"}})
        with self.assertRaisesRegex(benchrow.Refused, "never"):
            benchrow.may("pixel", ("query",), "android")

    # MEASURES (function): an app-only row and an owner-watches row pass only for the Duo's lane inside a loan
    # IF RED (3): stop the lane; it drives the owner's phone while they may be holding it
    # SEEN RED: fleet-plugin/scripts/shots/benchrow.py: `and row.get("platform") != "macos" and not lent.until(name):` -> `and False:`
    def test_the_owners_phone_needs_a_loan(self):
        self.write({"duo": {"role": "owner-watches", "use": "app-only"}, "mac": {"role": "owner-watches", "platform": "macos"}})
        with self.assertRaisesRegex(benchrow.Refused, "not lent"):
            apple.duo_row()
        lent.give("duo", 60)
        self.assertEqual(apple.duo_row()["use"], "app-only")
        with self.assertRaisesRegex(benchrow.Refused, "named apps only"):
            benchrow.may("duo", ("query",), "ios")
        self.assertTrue(benchrow.may("mac", ("front",), "mac"))
        with mock.patch.object(lent.time, "time", return_value=time.time() + 3601):
            with self.assertRaisesRegex(benchrow.Refused, "not lent"):
                apple.duo_row()

    # MEASURES (function): a loan lasts 1 to 240 minutes, and only the Duo is lent
    # IF RED (2): fix it; a loan that never ends leaves the owner's phone open to every later run
    # SEEN RED: fleet-plugin/scripts/shots/lent.py: `not 0 < minutes <= LONGEST` -> `not 0 < minutes`
    def test_a_loan_ends(self):
        for name, minutes in (("duo", 241), ("duo", 0), ("pixel", 60)):
            with self.assertRaises(RuntimeError):
                lent.give(name, minutes)
        lent.give("duo", 240)
        lent.end("duo")
        self.assertIsNone(lent.until("duo"))

    # MEASURES (function): a device whose job an act of the lane would disturb is refused, and the reason names the job
    # IF RED (3): stop the lane; it breaks what the device is there to do
    # SEEN RED: fleet-plugin/scripts/shots/benchrow.py: `    if job:` -> `    if False:`
    def test_a_job_is_not_disturbed(self):
        self.write({"pixel": {"role": "test", "jobs": [{"what": "runs the house", "needs": ["tree"]}]}})
        with self.assertRaisesRegex(benchrow.Refused, "runs the house"):
            benchrow.may("pixel", benchrow.LANE_ACTS["android"], "android")
        self.assertTrue(benchrow.may("pixel", ("query",), "android"))

    # MEASURES (function): a PC named by WIN_HOST with no row of its own is refused
    # IF RED (3): stop the Windows lane; it drives a PC nobody put on the bench
    # SEEN RED: fleet-plugin/scripts/shots/lanes/windows.py: `        if named:` -> `        if False:`
    def test_a_named_pc_needs_a_row(self):
        with mock.patch.dict(os.environ, {"WIN_HOST": "someone@else", "WIN_KEY": "/k"}):
            with self.assertRaisesRegex(benchrow.Refused, "not on this Mac's bench"):
                windows.bench()

    # MEASURES (design): the bench is read in one place, so a lane cannot read it without the gate
    # EXPECTS: docs/SCREEN-CAPTURE.md "the only code of the engine that reads the bench"
    # IF RED (1): move that reading into benchrow.py
    # SEEN RED: fleet-plugin/scripts/shots/lanes/roku.py: `        entry = benchrow.may(key, benchrow.LANE_ACTS["roku"], "roku")` -> `        entry = json.loads((Path.home() / ".device-bench.json").read_text())`
    def test_no_lane_reads_the_bench_itself(self):
        lanes = SCRIPTS / "shots" / "lanes"
        reads = [p.name for p in lanes.glob("*.py")
                 if any(said in p.read_text() for said in ('/ ".device-bench.json"', '"DEVICE_BENCH"'))]
        self.assertEqual(reads, [])


class InUse(Bench):
    def lane(self, name, answers):
        """A lane over one device that answers `answers` to each shell question. -> why it is left alone, or None"""
        lane = android.Lane(self.tmp, {"app": {"android": {"id": "org.example.app"}}}, name)

        def run(*cmd, **kw):
            said = next((out for words, out in answers.items() if words in cmd[-1]), "")
            return mock.Mock(stdout=said, returncode=0)

        with mock.patch.object(android, "run", run), mock.patch.object(android, "adb_path", return_value="adb"):
            return lane.in_use("phone1")

    HOME = {"resolve-activity": "priority=0\ncom.android.launcher3/.Home\n", "media_session": "Sessions Stack",
            "dumpsys power": "mWakefulness=Awake"}

    def front(self, package):
        return f"  mCurrentFocus=Window{{ab u0 {package}/{package}.Main}}\n  isKeyguardShowing=false"

    # MEASURES (function): a lit phone with another app in front is left alone; at its launcher or asleep it is used
    # IF RED (2): fix it; a run opens our app over what a person is doing, or no picture is ever taken
    # SEEN RED: fleet-plugin/scripts/shots/lanes/android.py: `        if focus[1] in (launcher[-1], self.build):` -> `        if True:`
    def test_a_phone_in_somebodys_hand_is_left_alone(self):
        self.assertIn("org.example.mail", str(self.lane("android", dict(self.HOME, **{"dumpsys window": self.front("org.example.mail")}))))
        self.assertIsNone(self.lane("android", dict(self.HOME, **{"dumpsys window": self.front("com.android.launcher3")})))
        self.assertIsNone(self.lane("android", dict(self.HOME, **{"dumpsys power": "mWakefulness=Asleep"})))

    # MEASURES (function): a television or phone that is playing something is left alone, as is one that gives no answer
    # IF RED (2): fix it; a run cuts off what somebody is watching
    # SEEN RED: fleet-plugin/scripts/shots/lanes/android.py: `(?:PLAYING|BUFFERING|3\b|6\b)` -> `(?:PAUSED)`
    def test_something_playing_is_left_alone(self):
        for state in ("state=PlaybackState {state=PLAYING(3), position=1}", "state=PlaybackState {state=3, position=1}"):
            self.assertIn("playing", str(self.lane("androidtv", {"media_session": state})))
        self.assertIsNone(self.lane("androidtv", {"media_session": "state=PlaybackState {state=PAUSED(2), position=1}"}))
        self.assertIn("did not say", str(self.lane("androidtv", {})))


def setUpModule():
    """A lane writes down what it installed. Never into this computer's own record."""
    home = tempfile.TemporaryDirectory()
    unittest.addModuleCleanup(home.cleanup)
    patch = mock.patch.dict(os.environ, {"SHOTS_HOME": home.name})
    patch.start()
    unittest.addModuleCleanup(patch.stop)


if __name__ == "__main__":
    unittest.main()
