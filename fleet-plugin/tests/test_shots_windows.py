"""The Windows lane's two guards: only a proven capture build is opened, and only a GitHub machine counts as made for the run."""
import os
import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
from shots.lanes import windows  # noqa: E402

CONFIG = {"app": {"windows": {"project": "windows/App/App.csproj", "exe": "App.exe", "id": "App.shots",
                              "never_built": ["api.real-server.example"]}}}


def built(folder, *strings):
    (Path(folder) / "App.shots.exe").write_bytes(b"MZ")
    (Path(folder) / "App.dll").write_bytes(b"\x00".join(s.encode("utf-16-le") for s in strings))


class Proven(unittest.TestCase):
    def setUp(self):
        self.folder = tempfile.TemporaryDirectory()
        self.addCleanup(self.folder.cleanup)

    # MEASURES (function): a Windows app's screens can be pictured: the capture build's own program is what gets opened
    # IF RED (2): fix it; no Windows picture could be taken
    # SEEN RED: fleet-plugin/scripts/shots/lanes/windows.py: `    return program` -> `    return Path(folder)`
    # RUN: python3 -m unittest discover -s fleet-plugin/tests -p test_shots_windows.py -k test_a_capture_build_is_opened
    def test_a_capture_build_is_opened(self):
        built(self.folder.name, "App.shots")
        self.assertEqual(windows.proven(self.folder.name, CONFIG).name, "App.shots.exe")

    # MEASURES (function): a build that could reach real people's data is never opened or photographed
    # IF RED (2): stop the Windows lane; it could publish a real person's name
    # SEEN RED: fleet-plugin/scripts/shots/lanes/windows.py: `            if word.encode() in data or word.encode("utf-16-le") in data:` -> `            if word.encode() in data:`
    # RUN: python3 -m unittest discover -s fleet-plugin/tests -p test_shots_windows.py -k test_a_build_that_names_the_real_server_is_refused
    def test_a_build_that_names_the_real_server_is_refused(self):
        built(self.folder.name, "App.shots", "https://api.real-server.example/v1")     # a .NET string is UTF-16
        with self.assertRaisesRegex(RuntimeError, "could reach real data"):
            windows.proven(self.folder.name, CONFIG)

    # MEASURES (function): the app a person uses, and its saved games, are never opened by a picture run
    # IF RED (2): stop the Windows lane; it could read a person's own records
    # SEEN RED: fleet-plugin/scripts/shots/lanes/windows.py: `    if not marked:` -> `    if False:`
    # RUN: python3 -m unittest discover -s fleet-plugin/tests -p test_shots_windows.py -k test_a_shipping_build_renamed_is_refused
    def test_a_shipping_build_renamed_is_refused(self):
        built(self.folder.name, "App")           # it keeps its data where the real app does
        with self.assertRaisesRegex(RuntimeError, "not a capture build"):
            windows.proven(self.folder.name, CONFIG)


@unittest.skipIf(os.name == "nt", "the Windows path classes differ on Windows itself")
class Where(unittest.TestCase):
    # MEASURES (function): a picture from a person's PC is screened for other people before it is published
    # IF RED (2): stop publishing from a PC
    # SEEN RED: fleet-plugin/scripts/shots/lanes/windows.py: `        return not self.local` -> `        return False`
    # RUN: python3 -m unittest discover -s fleet-plugin/tests -p test_shots_windows.py -k test_a_pc_reached_from_here_is_a_real_device
    def test_a_pc_reached_from_here_is_a_real_device(self):
        lane = windows.Lane(".", CONFIG)
        self.assertEqual((lane.sealed, lane.real), (False, True))

    # MEASURES (function): a person's own Windows computer is not taken for a machine made for the run
    # IF RED (2): stop the Windows lane; its pictures would skip screening
    # SEEN RED: fleet-plugin/scripts/shots/lanes/windows.py: `        return self.local and verify.github_hosted()` -> `        return self.local`
    # RUN: python3 -m unittest discover -s fleet-plugin/tests -p test_shots_windows.py -k test_a_windows_computer_that_github_did_not_make_is_not_photographed
    def test_a_windows_computer_that_github_did_not_make_is_not_photographed(self):
        lane = windows.Lane(".", CONFIG)
        lane.local = True
        with mock.patch.dict(os.environ, {"GITHUB_ACTIONS": "true", "RUNNER_ENVIRONMENT": "self-hosted"}):
            self.assertEqual((lane.sealed, lane.real), (False, False))
            with self.assertRaises(windows.Away):
                lane.__enter__()


def setUpModule():
    """A lane writes down what it installed. Never into this computer's own record."""
    home = tempfile.TemporaryDirectory()
    unittest.addModuleCleanup(home.cleanup)
    patch = mock.patch.dict(os.environ, {"SHOTS_HOME": home.name})
    patch.start()
    unittest.addModuleCleanup(patch.stop)


if __name__ == "__main__":
    unittest.main()
