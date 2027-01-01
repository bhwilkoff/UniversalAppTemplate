"""What is only in an app's screenshot copy skips screen review, and nothing else does (Decision 079)."""
import subprocess
import sys
import tempfile
import os
import unittest
from pathlib import Path
from unittest import mock

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
import merge  # noqa: E402
import roster  # noqa: E402
import shots_only  # noqa: E402

VIEW = 'struct HomeView: View {\n    var body: some View {\n        Text("Your week")\n    }\n}\n'
HOOKED = ('struct HomeView: View {\n    var body: some View {\n        #if SHOTS\n        Text("Invented week")\n'
          '        #else\n        Text("Your week")\n        #endif\n    }\n}\n')
SEEN = HOOKED.replace('Text("Your week")', 'Text("Your month")')
GALLERY = '#if DEBUG && SHOTS\nimport SwiftUI\nstruct Gallery: View { var body: some View { Text("x") } }\n#endif\n'
CHECK = 'run: xcodebuild APP_ID_SUFFIX=.shots SWIFT_ACTIVE_COMPILATION_CONDITIONS="DEBUG SHOTS" build  # under SHOTS\n'
GRADLE = 'android {\n  buildTypes {\n    create("shots") { initWith(getByName("debug")) }\n  }\n}\n'
KOTLIN = "android/app/src/shots/java/Gallery.kt"


def repo(folder, *commits):
    """A repository with one commit for each dict of {path: text}; its shas."""
    git = lambda *a: subprocess.run(["git", "-C", str(folder), *a], capture_output=True, text=True, check=True).stdout.strip()
    git("init", "-q")
    shas = []
    for files in commits:
        for path, text in files.items():
            (Path(folder) / path).parent.mkdir(parents=True, exist_ok=True)
            (Path(folder) / path).write_text(text)
        git("add", "-A")
        git("-c", "user.name=t", "-c", "user.email=t@example.com", "-c", "core.hooksPath=/dev/null", "commit", "-q", "-m", "x",
            "--allow-empty")
        shas.append(git("rev-parse", "HEAD"))
    return shas


class ShotsOnly(unittest.TestCase):
    def proven(self, base, head, paths):
        with tempfile.TemporaryDirectory() as folder:
            a, b = repo(folder, base, head)
            return shots_only.hidden(folder, a, b, paths)

    # MEASURES (function): a capture hook and a gallery that no shipped build compiles need no screen review
    # IF RED (2): every capture route waits on pictures and grading for screens no person can see differ
    # SEEN RED: fleet-plugin/scripts/shots_only.py: `frames.append("done" if off else "keep" if known is None else "live" if known else "dead")` -> `frames.append("keep")`
    # RUN: python3 -m unittest discover -s fleet-plugin/tests -p test_shots_only.py -k test_a_hook
    def test_a_hook_and_a_gallery_are_only_in_the_screenshot_copy(self):
        got = self.proven({"App/Home.swift": VIEW, ".github/workflows/check.yml": CHECK},
                          {"App/Home.swift": HOOKED, "App/Gallery.swift": GALLERY}, ["App/Home.swift", "App/Gallery.swift"])
        self.assertEqual(got, {"App/Home.swift", "App/Gallery.swift"})

    # MEASURES (function): a change people see, made beside a hook or dressed as one, is still reviewed
    # IF RED (1): hold the merge; a screen could change with nobody looking
    # SEEN RED: fleet-plugin/scripts/shots_only.py: `found = None if hidden else DIRECTIVE.match(line)` -> `found = DIRECTIVE.match(line)`
    # RUN: python3 -m unittest discover -s fleet-plugin/tests -p test_shots_only.py -k test_a_visible_change
    def test_a_visible_change_beside_a_hook_is_still_reviewed(self):
        marked = VIEW.replace('Text("Your week")', 'Text("Your week")\n/*\n#if SHOTS\n*/\n/*\n#endif\n*/')
        commented = marked.replace('#if SHOTS\n*/\n', '#if SHOTS\n*/\n        Text("Your month")\n')
        quoted = 'let a = """\n#if SHOTS\n"""\nlet title = "Your month"\nlet b = """\n#endif\n"""\n'
        other = HOOKED.replace("#if SHOTS", "#if SHOTS || DEBUG")
        spaced = 'let a = """\n  Your week\n  """\n#if SHOTS\n#endif\n'
        for before, after in ((VIEW, SEEN), (marked, commented), ('let title = "Your week"\n', quoted), (VIEW, other),
                              (spaced.replace("  Your", "Your"), spaced),
                              (VIEW, VIEW.replace("struct", "#if !SHOTS\n@MainActor\n#endif\nstruct"))):
            self.assertEqual(self.proven({"App/Home.swift": before}, {"App/Home.swift": after}, ["App/Home.swift"]), set(), after)

    # MEASURES (function): a shipped build that defines SHOTS proves nothing, and neither does a shots folder that is wired in
    # IF RED (1): hold the merge; code people run would pass as the screenshot copy
    # SEEN RED: fleet-plugin/scripts/shots_only.py: `elif path.endswith(".swift") and swift_head and swift_base:` -> `elif path.endswith(".swift"):`
    # RUN: python3 -m unittest discover -s fleet-plugin/tests -p test_shots_only.py -k test_the_build
    def test_the_build_configuration_is_the_proof(self):
        for path, setting in (("App.xcodeproj/project.pbxproj", 'SWIFT_ACTIVE_COMPILATION_CONDITIONS = (\n"SHOTS",\n);\n'),
                              ("project.yml", "settings:\n  SWIFT_ACTIVE_COMPILATION_CONDITIONS: SHOTS\n"),
                              (".github/workflows/release.yml", "run: xcodebuild OTHER_SWIFT_FLAGS=-DSHOTS archive\n")):
            self.assertEqual(self.proven({"App/Home.swift": VIEW, path: setting}, {"App/Home.swift": HOOKED}, ["App/Home.swift"]),
                             set(), path)
        app = {"android/app/build.gradle.kts": GRADLE}
        self.assertEqual(self.proven(app, {KOTLIN: "class Gallery\n"}, [KOTLIN]), {KOTLIN})
        self.assertEqual(self.proven({}, {KOTLIN: "class Gallery\n"}, [KOTLIN]), set())
        wired = {"android/app/build.gradle.kts": GRADLE + 'android.sourceSets["main"].java.srcDir("src/shots/java")\n'}
        self.assertEqual(self.proven(wired, {KOTLIN: "class Gallery\n"}, [KOTLIN]), set())

    # MEASURES (function): a screen's mark does not move for a hook, and does for a change people see beside it
    # IF RED (1): hold the merge; either hooks ask for new pictures, or a changed screen keeps its old review
    # SEEN RED: fleet-plugin/scripts/roster.py: `out = {path: shots_only.shipped(text) if path.endswith(".swift") else text for path, text in out.items()}` -> `out = out`
    # RUN: python3 -m unittest discover -s fleet-plugin/tests -p test_shots_only.py -k test_a_screens_mark
    def test_a_screens_mark_stays_for_a_hook_and_moves_for_a_change(self):
        app = 'struct App_: App { var body: some Scene { WindowGroup { HomeView() } } }\n'
        with tempfile.TemporaryDirectory() as folder:
            shas = repo(folder, {"App/App.swift": app, "App/Home.swift": VIEW, "project.yml": "targets:\n  App:\n    platform: iOS\n"},
                        {"App/Home.swift": HOOKED}, {"App/Home.swift": SEEN})
            marks = [{(p["surface"], p["shape"]): p["look"] for p in roster.survey(roster.source(folder, sha))} for sha in shas]
        self.assertTrue(marks[0])
        self.assertEqual(marks[0], marks[1])
        self.assertNotEqual(marks[1], marks[2])

    # MEASURES (function): the merge leaves out of the screen review only what this checkout of the same app proves
    # IF RED (2): another app's build files would decide what is reviewed
    # SEEN RED: fleet-plugin/scripts/merge.py: `if not paths or repo.lower() not in origin(root):` -> `if not paths:`
    # RUN: python3 -m unittest discover -s fleet-plugin/tests -p test_shots_only.py -k test_the_merge
    def test_the_merge_proves_only_from_the_apps_own_checkout(self):
        with tempfile.TemporaryDirectory() as folder:
            a, b = repo(folder, {"App/Home.swift": VIEW}, {"App/Home.swift": HOOKED})
            subprocess.run(["git", "-C", folder, "remote", "add", "origin", "https://github.com/owner/app.git"], check=True)
            pr = {"head": {"sha": b}, "base": {"ref": "main"}}
            with mock.patch.object(merge, "forked", return_value=a):
                self.assertEqual(merge.screenshot_copy("owner/app", pr, ["App/Home.swift"], folder), {"App/Home.swift"})
                self.assertEqual(merge.screenshot_copy("owner/other", pr, ["App/Home.swift"], folder), set())


def setUpModule():
    """A lane writes down what it installed. Never into this computer's own record."""
    home = tempfile.TemporaryDirectory()
    unittest.addModuleCleanup(home.cleanup)
    patch = mock.patch.dict(os.environ, {"SHOTS_HOME": home.name})
    patch.start()
    unittest.addModuleCleanup(patch.stop)


if __name__ == "__main__":
    unittest.main()
