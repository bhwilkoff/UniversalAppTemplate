"""A picture is recorded only at the commit of the build it came from, and no writer of the shared set undoes another."""
import importlib.util
import plistlib
import subprocess
import sys
import unittest
from unittest import mock

from helpers import PLUGIN, Case
from test_shots_roku import commit

sys.path.insert(0, str(PLUGIN / "scripts"))
from shots import built, store  # noqa: E402
from shots.lanes import apple  # noqa: E402

spec = importlib.util.spec_from_file_location("shots_cli_built", PLUGIN / "scripts" / "shots.py")
cli = importlib.util.module_from_spec(spec)
spec.loader.exec_module(cli)


def change(root, path, text):
    (root / path).parent.mkdir(parents=True, exist_ok=True)
    (root / path).write_text(text)
    for command in (["add", "."], ["-c", "user.name=t", "-c", "user.email=t@example.com", "commit", "-qm", "c"]):
        subprocess.run(["git", "-C", str(root), *command], check=True, capture_output=True, timeout=60)
    return built.head(root)


class Opened(apple.Native):
    kind = "sim"

    def tool(self, name):
        return self.out / name


class Build(Case):
    def app(self, at):
        bundle = self.tmp / "Sing.app"
        bundle.mkdir(exist_ok=True)
        (bundle / "Info.plist").write_bytes(plistlib.dumps({"CFBundleIdentifier": "app.sing.shots"}))
        built.stamp(bundle, at)
        return bundle

    def open(self, root, bundle):
        """The lane as a run opens it, handed a build as SHOTS_APP hands it one."""
        lane = Opened(root, {"app": {"apple": {"id": "app.sing"}}})
        with mock.patch.dict("os.environ", {"SHOTS_APP": str(bundle), "GITHUB_ACTIONS": ""}), mock.patch.object(apple, "proven"):
            with lane:
                return lane.commit

    # MEASURES (function): a build of older code is never photographed, and one whose code is the checkout's is
    # IF RED (2): stop the Apple lanes; pictures of the old app would be recorded as the new one's
    # SEEN RED: fleet-plugin/scripts/shots/lanes/apple.py: `                self.commit = built.checked(self.root, self.app)` -> `                self.commit = built.head(self.root)`
    # RUN: python3 -m unittest discover -s fleet-plugin/tests -p test_shots_built.py -k test_a_build_of_other_code
    def test_a_build_of_other_code_is_refused(self):
        root = commit(self.tmp / "sing", {"Sing/Home.swift": "let tile = 1\n"})
        old = built.head(root)
        new = change(root, "Sing/Home.swift", "let tile = 2\n")
        with self.assertRaisesRegex(RuntimeError, f"it is from {old[:9]}"):
            self.open(root, self.app(old))
        with self.assertRaisesRegex(RuntimeError, "does not say which commit"):
            self.open(root, self.app(""))
        self.assertEqual(self.open(root, self.app(new)), new)
        change(root, "docs/NOTES.md", "a note\n")               # nothing any build is made from
        self.assertEqual(self.open(root, self.app(new)), new)
        (root / "Sing/Home.swift").write_text("let tile = 3\n")
        with self.assertRaisesRegex(RuntimeError, "not committed"):
            self.open(root, self.app(new))

    # MEASURES (function): a stamp beside an APK speaks for those bytes and no others
    # IF RED (2): stop the Android and Windows lanes; another build could carry a good one's commit
    # SEEN RED: fleet-plugin/scripts/shots/built.py: `and said[1] == store.digest(product) else ""` -> `else ""`
    # RUN: python3 -m unittest discover -s fleet-plugin/tests -p test_shots_built.py -k test_a_stamp_beside_a_file
    def test_a_stamp_beside_a_file_is_bound_to_its_bytes(self):
        apk = self.tmp / "capture.apk"
        apk.write_bytes(b"new build")
        built.stamp(apk, "a" * 40)
        self.assertEqual(built.stamped(apk), "a" * 40)
        apk.write_bytes(b"old build")
        self.assertEqual(built.stamped(apk), "")


class Shared(Case):
    def keep(self, set_, surface, text, at=1000.0, key="k"):
        source = self.tmp / "taken.webp"
        source.write_bytes(text.encode())
        set_.keep(surface, "iPhone", source, key=key, commit="c", source="iPhone 12, bench", build="a.shots",
                  size=(1, 2), words=text, hashed="0", now=at)

    def shown(self, surface):
        set_ = store.Set(self.tmp / "set")
        row = set_.get(surface, "iPhone")
        return row["words"], (set_.folder / row["file"]).read_text()

    # MEASURES (function): a run that has held the set for an hour does not put back rows another session replaced
    # IF RED (2): stop shared runs; a row would say it is new beside a file that is old
    # SEEN RED: fleet-plugin/scripts/shots/store.py: `            self.manifest = changes(self.manifest, self.was, now)` -> `            pass`
    # RUN: python3 -m unittest discover -s fleet-plugin/tests -p test_shots_built.py -k test_a_long_run
    def test_a_long_run_does_not_undo_what_another_session_wrote(self):
        self.keep(store.Set(self.tmp / "set"), "Home", "first")
        long_run = store.Set(self.tmp / "set")
        self.keep(store.Set(self.tmp / "set"), "Home", "second", at=2000.0)        # another session
        self.keep(long_run, "About", "about")
        long_run.failed("Settings", "iPhone", "k", "blank")
        long_run.save()
        self.assertEqual(self.shown("Home"), ("second", "second"))
        self.assertEqual(self.shown("About"), ("about", "about"))
        self.assertEqual(store.Set(self.tmp / "set").get("Settings", "iPhone")["try"]["count"], 1)

    # MEASURES (function): a picture replaced under its row is not current, and is taken and filed again
    # IF RED (2): stop publishing; old pixels would count as the new code's picture
    # SEEN RED: fleet-plugin/scripts/shots/store.py: `        return not row.get("sha") or digest(self.folder / row["file"]) == row["sha"]` -> `        return True`
    # RUN: python3 -m unittest discover -s fleet-plugin/tests -p test_shots_built.py -k test_a_file_that_is_not_its_rows
    def test_a_file_that_is_not_its_rows_is_not_current(self):
        set_ = store.Set(self.tmp / "set")
        self.keep(set_, "Home", "new")
        self.assertEqual(set_.state("Home", "iPhone", "k"), "current")
        (set_.folder / set_.get("Home", "iPhone")["file"]).write_text("old")
        self.assertEqual(set_.state("Home", "iPhone", "k"), "stale")
        self.assertTrue(set_.due("Home", "iPhone", "k"))
        self.assertFalse(set_.moved("Home", "iPhone", "k2", "c2"))
        self.assertEqual(store.Set(self.tmp / "set").get("Home", "iPhone")["key"], "k")


if __name__ == "__main__":
    unittest.main()
