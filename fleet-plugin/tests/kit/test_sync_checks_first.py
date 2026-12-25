"""A template sync is pushed only after the app's own checks passed on it."""
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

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
    # SEEN RED: fleet-plugin/kit/tools/sync_apps.py: `why = checked_here(work)` -> `why = ""`
    def test_a_sync_the_app_would_fail_is_not_pushed(self):
        did, pushed = self.sync(FAILS)
        self.assertFalse(pushed)
        self.assertEqual(did["action"], "not pushed")
        self.assertIn("(Every tools test)", did["why"])

    # MEASURES (feature): an app whose checks pass, or that has none yet, still gets its sync
    # IF RED (2): fix it; no app would receive shared files again
    # SEEN RED: fleet-plugin/kit/tools/sync_apps.py: `if r.returncode == 0:` -> `if False:`
    def test_a_sync_that_passes_is_pushed(self):
        for preflight in ("print('  No secrets   ok')\n", None):
            did, pushed = self.sync(preflight)
            self.assertTrue(pushed, did)

    # MEASURES (function): an app's checks never see the sign-in that can push to every app
    # IF RED (3): stop the sync; a script in one app could act as the owner in all of them
    # SEEN RED: fleet-plugin/kit/tools/sync_apps.py: `if k not in ("GH_TOKEN", "GITHUB_TOKEN")}` -> `if k}`
    def test_the_sign_in_is_not_passed_on(self):
        from unittest import mock
        with mock.patch.dict("os.environ", {"GH_TOKEN": "x"}):
            did, pushed = self.sync("import os\nraise SystemExit('GH_TOKEN' in os.environ)\n")
        self.assertTrue(pushed, did)


if __name__ == "__main__":
    unittest.main()
