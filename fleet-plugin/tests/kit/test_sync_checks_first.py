"""A template sync is pushed only after the app's own checks passed on it."""
import contextlib
import io
import json
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "kit" / "tools"))
import sync_apps  # noqa: E402

FAILS = 'print("  No secrets        ok (1 s)\\n  Every tools test   FAIL (exit 1)\\n      ok   x FAIL")\nraise SystemExit(1)\n'


def git(where, *args):
    return subprocess.run(["git", "-C", str(where), "-c", "user.name=t", "-c", "user.email=t@t", *args],
                          check=True, capture_output=True, text=True).stdout


class ChecksFirst(unittest.TestCase):
    def sync(self, preflight):
        """What a sync of one changed document did to an app holding this tools/preflight.py."""
        with tempfile.TemporaryDirectory() as tmp:
            template, app, origin = (Path(tmp) / n for n in ("template", "app", "origin.git"))
            for repo, doc in ((template, "new\n"), (app, "old\n")):
                (repo / "docs").mkdir(parents=True)
                (repo / "docs/a.md").write_text(doc)
                if repo is app and preflight is not None:
                    (repo / "tools").mkdir()
                    (repo / "tools/preflight.py").write_text(preflight)
                git(tmp, "init", "-q", "-b", "main", str(repo))
                git(repo, "config", "user.name", "t")
                git(repo, "config", "user.email", "t@t")
                git(repo, "add", "-A")
                git(repo, "commit", "-q", "-m", "one")
            git(tmp, "clone", "-q", "--bare", str(app), str(origin))
            git(app, "remote", "add", "origin", str(origin))
            git(app, "fetch", "-q", "origin")

            class Template:
                commit, modes = "a" * 40, {}
                read = staticmethod(lambda path: (template / path).read_bytes())

                def __getattr__(self, _):
                    return ""
            plan = {"files": [{"path": "docs/a.md"}], "stamp": None}
            did = sync_apps.apply_plan(Template(), plan, "o/app", "main", app, "2026-12-25", gh=None)
            return did, "fleet/template-sync" in git(origin, "branch")

    # MEASURES (feature): a template change an app would fail on is named here and never becomes a red run there
    # IF RED (3): stop the sync; one bad shared file would turn every app red at once
    # SEEN RED: fleet-plugin/kit/tools/sync_apps.py: `why = checked_here(work, note)` -> `why = ""`
    def test_a_sync_the_app_would_fail_is_not_pushed(self):
        did, pushed = self.sync(FAILS)
        self.assertFalse(pushed)
        self.assertEqual(did["action"], "not pushed")
        self.assertIn("(Every tools test)", did["why"])

    # MEASURES (feature): an app whose checks pass, or that has none yet, still gets its sync
    # IF RED (2): fix it; no app would receive shared files again
    # SEEN RED: fleet-plugin/kit/tools/sync_apps.py: `if p.returncode == 0:` -> `if False:`
    def test_a_sync_that_passes_is_pushed(self):
        for preflight in ("print('  No secrets   ok')\n", None):
            did, pushed = self.sync(preflight)
            self.assertTrue(pushed, did)

    # MEASURES (function): a sync pushed with an app build left to GitHub says which in what it reports
    # IF RED (1): fix the note; the sync log would read as if the app had been built
    # SEEN RED: fleet-plugin/kit/tools/sync_apps.py: `note["unbuilt"] = said` -> `pass`
    def test_a_build_left_to_github_is_reported(self):
        did, pushed = self.sync("print('Not built here, because mac-runner is off: app build.')\n")
        self.assertTrue(pushed, did)
        self.assertIn("app build", did.get("unbuilt", ""))

    # MEASURES (function): a token in the environment is not passed to an app's checks
    # IF RED (3): stop the sync; a cloud session's token would reach every script in every app
    # SEEN RED: fleet-plugin/kit/tools/sync_apps.py: `if k not in ("GH_TOKEN", "GITHUB_TOKEN")}` -> `if k}`
    def test_the_sign_in_is_not_passed_on(self):
        with mock.patch.dict("os.environ", {"GH_TOKEN": "x", "GITHUB_TOKEN": "x"}):
            did, pushed = self.sync("import os\nraise SystemExit(bool({'GH_TOKEN', 'GITHUB_TOKEN'} & set(os.environ)))\n")
        self.assertTrue(pushed, did)

    # MEASURES (function): checks that take too long are stopped with everything they started
    # IF RED (2): fix the stop; a build would keep the owner's Mac busy after the sync gave up
    # SEEN RED: fleet-plugin/kit/tools/sync_apps.py: `p.terminate()` -> `p.kill()`
    def test_checks_that_take_too_long_are_stopped(self):
        with tempfile.TemporaryDirectory() as tmp:
            note = Path(tmp) / "stopped"
            slow = ("import pathlib, signal, sys, time\n"
                    f"signal.signal(signal.SIGTERM, lambda *_: (pathlib.Path({str(note)!r}).write_text('yes'), sys.exit(1)))\n"
                    "print('  Every tools test   running', flush=True)\ntime.sleep(60)\n")
            with mock.patch.object(sync_apps, "CHECK_LIMIT", 3):
                did, pushed = self.sync(slow)
            self.assertTrue(note.exists(), "it was killed, so it could not stop its own check")
        self.assertFalse(pushed)
        self.assertIn("the last one in Every tools test", did["why"])

    # MEASURES (feature): whoever runs the sync is told which app was held back, by name and by the exit code
    # IF RED (2): fix it; an app would stay behind every week and nobody would know why
    # SEEN RED: fleet-plugin/kit/tools/sync_apps.py: `if res["action"] == "not pushed":` -> `if False:`
    def test_an_app_held_back_is_said(self):
        app = {"id": "one", "name": "App One", "repository": "o/one", "branch": "main", "kind": "app"}
        out = io.StringIO()
        with tempfile.TemporaryDirectory() as tmp:
            fleet = Path(tmp) / "fleet.json"
            fleet.write_text(json.dumps({"template": "o/template", "apps": [app]}))
            plan = {"current": False, "stamp": None, "files": []}
            with mock.patch.multiple(sync_apps, find_gh=lambda: "gh", clone=lambda *a, **k: Path(tmp), Template=lambda *_: None,
                                     syncable=lambda apps: apps, plan_app=lambda *a, **k: plan, print_plan=lambda *a: None,
                                     apply_plan=lambda *a, **k: {"action": "not pushed", "why": "a check failed"}), \
                    contextlib.redirect_stdout(out):
                code = sync_apps.main(["--fleet", str(fleet)])
        self.assertEqual(code, 1)
        self.assertIn("App One: not pushed: a check failed", out.getvalue())


if __name__ == "__main__":
    unittest.main()
