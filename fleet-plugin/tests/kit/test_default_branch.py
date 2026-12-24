"""An app whose default branch is not called main is still a whole app."""
import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "kit" / "tools"))
import collect  # noqa: E402

RECENT = collect.iso(collect.now())


class GitHub:
    calls = 0

    def get(self, path, params=None, allow_404=False):
        if path == "/repos/someone/old-app":
            return {"private": False, "default_branch": "master", "open_issues_count": 1}
        if path == "/repos/someone/old-app/issues":
            return [{"number": 2, "title": "The save button does nothing", "html_url": "https://github.com/someone/old-app/issues/2",
                     "created_at": RECENT}]
        if path == "/repos/someone/old-app/pulls" and (params or {}).get("state") == "closed":
            return [{"number": 3, "title": "Fix the save button", "merged_at": RECENT, "html_url": "u", "head": {"ref": "fix"},
                     "user": {"login": "someone"}}]
        return {} if path.endswith(("/check-runs", "/status", "/workflows", "/runs")) else None if allow_404 else []


class DefaultBranch(unittest.TestCase):
    def collected(self, branch):
        manifest = {"template": "someone/template", "fleet_repository": None,
                    "apps": [{"id": "old-app", "name": "Old App", "kind": "app", "repository": "someone/old-app",
                              "branch": branch, "platforms": [], "active": True}]}
        with tempfile.TemporaryDirectory() as tmp, \
                mock.patch.object(collect, "history_clone", side_effect=RuntimeError("no clone in a test")):
            return collect.collect(manifest, GitHub(), with_drift=False, root=Path(tmp))["apps"][0]

    # MEASURES (feature): an app on a default branch called master shows its open issues and merged pull requests
    # IF RED (2): fix before merging; a newcomer's older repositories would look as if nobody had asked for anything
    # SEEN RED: fleet-plugin/kit/tools/collect.py: `(a["github"] or {}).get("default_branch") or "main"` -> `"main"`
    def test_issues_and_merges_follow_the_default_branch(self):
        app = self.collected("master")
        self.assertEqual([i["title"] for i in app["issues"] or []], ["The save button does nothing"])
        self.assertEqual([m["title"] for m in app["merged"]], ["Fix the save button"])
        other = self.collected("second-app")     # a second app kept on another branch of the same repository
        self.assertIsNone(other["issues"])
        self.assertEqual(other["merged"], [])


if __name__ == "__main__":
    unittest.main()
