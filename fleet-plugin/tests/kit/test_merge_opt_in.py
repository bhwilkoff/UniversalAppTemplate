"""Template syncs are merged without being read only where the fleet asks for it."""
import contextlib
import io
import json
import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "kit" / "tools"))
import sync_apps  # noqa: E402


class OnlyWhereAsked(unittest.TestCase):
    def merges(self, **more):
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / "fleet.json"
            path.write_text(json.dumps({"template": "someone/template", "apps": [], **more}))
            with mock.patch.object(sync_apps, "find_gh", return_value="gh"), \
                    mock.patch.object(sync_apps, "merge_ready", return_value=0) as merge, \
                    contextlib.redirect_stdout(io.StringIO()):
                sync_apps.main(["--merge-ready", "--fleet", str(path)])
            return merge.called

    # MEASURES (feature): a stranger's apps never take the template's code without them reading it
    # IF RED (3): stop the release
    # SEEN RED: fleet-plugin/kit/tools/sync_apps.py: `fleet.get("auto_merge_syncs") is not True:` -> `False:`
    def test_a_fleet_that_did_not_ask_merges_nothing(self):
        self.assertFalse(self.merges())
        self.assertTrue(self.merges(auto_merge_syncs=True))


class OnlyWhatWasRead(unittest.TestCase):
    # MEASURES (feature): a sync merges only the commit whose files and checks were read, never one pushed a moment later
    # IF RED (3): stop the release; unread, unchecked files could ride into an app on a merge nobody reads
    # SEEN RED: fleet-plugin/kit/tools/sync_apps.py: `body={"merge_method": "squash", "sha": pr["head_sha"]})` -> `body={"merge_method": "squash"})`
    def test_the_merge_names_the_commit_that_was_checked(self):
        read = "a" * 40
        calls = []

        def api(path, *, gh=None, method="GET", body=None, **_):
            calls.append((method, path, body))
            if method != "GET":
                return None
            if path.startswith("repos/o/app/pulls?"):
                return [{"number": 7}]
            if path.endswith("/actions/workflows?per_page=1"):
                return {"total_count": 1}
            if path == "repos/o/app/pulls/7":
                return {"html_url": "u", "draft": False, "head": {"sha": read, "ref": "fleet/template-sync",
                        "repo": {"full_name": "o/app"}}, "base": {"repo": {"full_name": "o/app"}}}
            if path.endswith("/files?per_page=100"):
                return [{"filename": "docs/a.md"}]
            if path.endswith("/check-runs?per_page=100"):
                return {"check_runs": [{"name": "tests", "status": "completed", "conclusion": "success"}]}
            if path.endswith("/status"):
                return {"statuses": []}
            return []

        with mock.patch.object(sync_apps.ghrest, "api", side_effect=api):
            code = sync_apps.merge_ready([{"name": "App", "repository": "o/app"}], "gh", out=lambda _line: None)
        self.assertEqual(code, 0)
        merges = [body for method, path, body in calls if method == "PUT" and path.endswith("/pulls/7/merge")]
        self.assertEqual(merges, [{"merge_method": "squash", "sha": read}])


if __name__ == "__main__":
    unittest.main()
