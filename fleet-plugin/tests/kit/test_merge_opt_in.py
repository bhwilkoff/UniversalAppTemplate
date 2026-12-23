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


if __name__ == "__main__":
    unittest.main()
