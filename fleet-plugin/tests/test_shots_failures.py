"""A failure is told once, and for what it is: a device that is away, a lane that failed, or something left on a device. No
device is here."""
import contextlib
import importlib.util
import io
import os
import subprocess
import sys
import unittest
from pathlib import Path
from unittest import mock

from helpers import PLUGIN, Case

sys.path[:0] = [str(PLUGIN / "scripts"), str(PLUGIN / "scripts" / "mac")]
from shots import LeftRunning, store  # noqa: E402

spec = importlib.util.spec_from_file_location("shots_cli_failures", PLUGIN / "scripts" / "shots.py")
cli = importlib.util.module_from_spec(spec)
spec.loader.exec_module(cli)

PAIR = {"surface": "A", "shape": "iPhone"}


class Taker:
    sealed = True

    def __enter__(self):
        return self

    def __exit__(self, *exc):
        pass


def failing(**marks):
    """A lane that cannot be opened: its error carries these marks."""
    def make(root, config):
        err = RuntimeError("no such scheme")
        vars(err).update(marks)
        raise err
    return make


class Devices(Case):
    def app(self, commit="abc"):
        app = mock.Mock(folder=self.tmp / "sets" / "sing", config={"app": {"apple": {}, "android": {}}}, pairs=[PAIR], root=self.tmp)
        app.git.side_effect = lambda *args: "abc def" if args[0] == "ls-remote" else commit
        return app

    def devices(self, run, lanes=("ios", "android"), away={}):
        said = io.StringIO()
        with mock.patch.object(cli, "owed", return_value=[1]), mock.patch.object(cli, "run", run), \
                mock.patch.object(cli, "publish") as publish, mock.patch.object(cli.subprocess, "run") as git, \
                contextlib.redirect_stdout(said):
            git.return_value.returncode = 0
            results = cli.devices(self.app(), lanes=list(lanes), away=None if away is None else dict(away))
        return results, publish.called, said.getvalue()

    # MEASURES (feature): a lane that failed after keeping pictures says failed, and what it kept is published
    # IF RED (2): fix it; pictures already taken are thrown away by a later screen's failure
    # SEEN RED: fleet-plugin/scripts/shots.py: `                kept_all += getattr(err, "kept", 0)` -> `                pass`
    def test_what_a_failed_lane_kept_is_published(self):
        def run(app, lane, **kw):
            err = RuntimeError("the screen broke")
            err.kept = 2 if lane == "ios" else 0
            raise err
        results, published, _ = self.devices(run)
        self.assertEqual((published, results["ios"].partition(":")[0], cli.exit_code(results)), (True, "failed", 1))

    # MEASURES (function): a run that stops on an error says how many pictures it had kept
    # IF RED (2): fix it; nothing of a failed lane would be published
    # SEEN RED: fleet-plugin/scripts/shots.py: `        err.kept = tally["kept"]` -> `        pass`
    def test_a_run_says_what_it_kept(self):
        def capture(app, set_, taker, todo, commit, end, tally):
            tally["kept"] += 2
            raise RuntimeError("the third screen broke")
        with mock.patch.object(cli, "owed", return_value=[PAIR]), mock.patch.object(cli, "with_pillow"), \
                mock.patch.object(cli, "control"), mock.patch.object(cli, "capture", capture), contextlib.redirect_stdout(io.StringIO()):
            try:
                cli.run(self.app(), "ios", make_lane=lambda root, config: Taker())
                kept = None
            except RuntimeError as err:
                kept = getattr(err, "kept", None)
        self.assertEqual(kept, 2)

    # MEASURES (feature): something left on a device ends the command with 3, in capitals at the start and the end
    # IF RED (3): stop using the one command; a copy left running on the owner's phone would read like a skipped device
    # SEEN RED: fleet-plugin/scripts/shots.py: `    return 3 if "unsafe" in how else 1 if "failed" in how else 0` -> `    return 1 if "failed" in how else 0`
    # SEEN RED: fleet-plugin/scripts/shots.py: `                how = "unsafe" if getattr(err, "unsafe", False) else` -> `                how =`
    def test_something_left_behind_is_unsafe(self):
        def run(app, lane, **kw):
            if lane == "ios":
                raise LeftRunning("our copy is still on it")
            return 1, 0
        results, _, said = self.devices(run)
        lines = [line for line in said.splitlines() if "OUR COPY IS STILL ON IT" in line]
        self.assertEqual((cli.exit_code(results), len(lines), "OUR COPY" in said.splitlines()[-1]), (3, 2, True))

    # MEASURES (function): devicectl not answering makes the Apple lanes away, and the others are still taken
    # IF RED (2): fix it; one hung Xcode tool ends the pictures of every device
    # SEEN RED: fleet-plugin/scripts/shots.py: `            away = {name: f"devicectl did not answer: {verify.flat(str(err))[:200]}" for name in names}` -> `            raise`
    def test_a_hung_devicectl_stops_only_apple(self):
        with mock.patch.object(cli, "apple_away", side_effect=subprocess.TimeoutExpired("xcrun", 60)):
            try:
                results = self.devices(lambda app, lane, **kw: (1, 0), away=None)[0]
            except subprocess.TimeoutExpired:
                results = {}
        self.assertEqual({lane: line.partition(":")[0] for lane, line in results.items()}, {"ios": "away", "android": "done"})


class Builds(Case):
    def run_(self, make, times, lane="ios"):
        app = mock.Mock(folder=self.tmp / "sing", pairs=[PAIR], root=self.tmp)
        app.git.return_value = "abc"
        tried = []

        def made(root, config):
            tried.append(1)
            return make(root, config)

        with mock.patch.object(cli, "owed", return_value=[PAIR]), mock.patch.object(cli, "with_pillow"), \
                mock.patch.dict(os.environ, {"GITHUB_ACTIONS": ""}), contextlib.redirect_stdout(io.StringIO()):
            for _ in range(times):
                with contextlib.suppress(RuntimeError):
                    cli.run(app, lane, make_lane=made)
        return len(tried), sorted(store.Set(app.folder).manifest.get("lanes", {}))

    # MEASURES (feature): a build that fails is not built a fourth time at that commit, and only this computer's count says so
    # IF RED (2): fix it; the same broken build takes the Mac's only build slot again and again
    # SEEN RED: fleet-plugin/scripts/shots.py: `        if getattr(err, "build", False) is True or lane not in` -> `        if lane not in`
    # SEEN RED: fleet-plugin/scripts/shots.py: `    noted = f"{lane}@{'github' if os.environ.get('GITHUB_ACTIONS') else 'here'}"` -> `    noted = lane`
    def test_a_broken_build_is_tried_three_times(self):
        self.assertEqual(self.run_(failing(build=True), 5), (3, ["ios@here"]))

    # MEASURES (function): an iPhone that is away, or locked, is tried again every time
    # IF RED (2): fix it; three looks at an unplugged phone would stop its lane until the code changes
    # SEEN RED: fleet-plugin/scripts/shots.py: `        if getattr(err, "build", False) is True or lane not in` -> `        if True or lane not in`
    def test_an_absent_device_is_never_counted(self):
        self.assertEqual(self.run_(failing(away=True), 4), (4, []))

    # MEASURES (function): a second run on one app is away, and touches nothing
    # IF RED (3): stop running two; one run deletes the source the other is building from
    # SEEN RED: fleet-plugin/scripts/shots.py: `    held = store.locked(f"{app.folder}-run", wait=0)` -> `    held = store.locked(f"{app.folder}-other", wait=0)`
    @unittest.skipIf(os.name == "nt", "flock")
    def test_a_second_run_is_away(self):
        import fcntl
        app = mock.Mock(folder=self.tmp / "sing")
        with open(str(Path(f"{app.folder}-run").resolve()) + ".lock", "a+b") as other:
            fcntl.flock(other, fcntl.LOCK_EX)       # as another process holds it
            with mock.patch.object(cli, "take_owed") as taken:
                try:
                    cli.run(app, "ios")
                    said = "it ran"
                except RuntimeError as err:
                    said = (str(err), getattr(err, "away", False))
        self.assertEqual((said, taken.called), (("another run is taking this app's pictures", True), False))


if __name__ == "__main__":
    unittest.main()
