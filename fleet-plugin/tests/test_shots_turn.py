"""A bench iPad or iPhone is turned from here, and left as it was found. A fake device stands in; none is contacted."""
import contextlib
import io
import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
from shots import store  # noqa: E402
from shots.lanes import apple  # noqa: E402

CONFIG = {"app": {"apple": {"id": "app.sing"}}}


class Pad:
    """What devicectl says of one device that can be turned."""

    def __init__(self, lying="landscapeRight", obeys=True):
        self.lying_now, self.obeys, self.turns = lying, obeys, []

    def orientation(self, udid):
        return self.lying_now

    def turn(self, udid, to):
        self.turns.append(to)
        if self.obeys:
            self.lying_now = to
        return self.obeys


class Turning(unittest.TestCase):
    def setUp(self):
        home = Path(tempfile.mkdtemp())
        patch = mock.patch.object(store, "home", lambda: home)
        patch.start()
        self.addCleanup(patch.stop)

    def lane(self, device):
        lane = apple.PadLane(Path("."), CONFIG)
        lane.ad, lane.udid = device, "U"
        lane.find_turn()
        return lane

    # MEASURES (feature): an iPad lying the other way is turned for the picture and turned back after
    # IF RED (2): fix it; somebody has to get up and turn the iPad by hand
    # SEEN RED: fleet-plugin/scripts/shots/lanes/apple.py: `        if not self.ad.turn(self.udid, to):` -> `        if False:`
    # SEEN RED: fleet-plugin/scripts/shots/lanes/apple.py: `        if self.ad.turn(self.udid, self.lay):` -> `        if True:`
    # SEEN RED: fleet-plugin/scripts/shots/lanes/apple.py: `        if self.lay or not self.held or` -> `        if not self.held or`
    def test_it_is_turned_and_put_back(self):
        device = Pad()
        lane = self.lane(device)
        lane.held = device.lying_now
        self.assertIsNone(lane.takes("iPad"))
        lane.turn_for("iPad")
        self.assertEqual(device.lying_now, "portrait")
        lane.turn_back()
        self.assertEqual(device.lying_now, "landscapeRight")

    # MEASURES (function): after a run that died, the device goes back to how the first run found it
    # IF RED (2): fix it; a crash leaves the owner's iPad turned for good
    # SEEN RED: fleet-plugin/scripts/shots/lanes/apple.py: `                self.lay = json.loads(left.read_text())["found"]` -> `                pass`
    def test_a_died_run_is_put_right(self):
        device = Pad()
        self.lane(device).turn_for("iPad")
        again = self.lane(device)
        again.turn_back()
        self.assertEqual(device.lying_now, "landscapeRight")

    # MEASURES (function): a device that will not turn gives no picture, and one that cannot be put back is said
    # IF RED (2): fix it; a sideways picture would be filed as upright, or the device left turned with nobody told
    # SEEN RED: fleet-plugin/scripts/shots/lanes/apple.py: `            print(f"{self.device}: NOT PUT BACK: it is still turned, and was {self.lay}", flush=True)` -> `            pass`
    def test_a_refusal_is_said(self):
        device = Pad()
        lane = self.lane(device)
        lane.turn_for("iPad")
        device.obeys = False
        with self.assertRaisesRegex(apple.Stuck, "would not turn"):
            lane.turn_for("iPad sideways")
        said = io.StringIO()
        with contextlib.redirect_stdout(said):
            lane.turn_back()
        self.assertIn("NOT PUT BACK", said.getvalue())

    # MEASURES (feature): an Apple TV screen is opened for its picture; a television is never asked how it is turned
    # IF RED (2): fix it; no Apple TV picture can be taken
    # SEEN RED: fleet-plugin/scripts/shots/lanes/apple.py: `        if not self.lay or self.now.startswith(to[:8]):` -> `        if self.now.startswith(to[:8]):`
    def test_a_television_is_opened_unturned(self):
        television = mock.Mock()        # tools/apple_device.py, which stands here, has no `turn` to call
        television.ATV.return_value.power_state.return_value = "on"
        television.ATV.return_value._run.return_value.stdout = "Device state: Idle"
        lane = apple.TvLane(Path("."), CONFIG, "atv")
        lane.ad, lane.udid = television, "U"
        lane.ready({})                                  # it keeps that the television was on
        opened = []
        lane.launch = lambda env: opened.append(env) or 1
        with mock.patch.object(apple, "door", lambda *a: {"screen": "Home"}):
            with lane.showing("Home", {}, "Apple TV"):
                pass
        television.turn.assert_not_called()
        self.assertEqual(opened, [{"screen": "Home"}])


if __name__ == "__main__":
    unittest.main()
