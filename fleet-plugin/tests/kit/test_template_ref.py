"""A fleet's apps take the template's released files, not whatever its main holds."""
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


class WhichTemplate(unittest.TestCase):
    def ref(self, **more):
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / "fleet.json"
            path.write_text(json.dumps({"template": "someone/template", "apps": [], **more}))
            with mock.patch.object(sync_apps, "clone", side_effect=RuntimeError("stop here")) as clone, \
                    contextlib.redirect_stdout(io.StringIO()), contextlib.redirect_stderr(io.StringIO()):
                try:
                    sync_apps.main(["--dry-run", "--fleet", str(path)])
                except RuntimeError:
                    pass
            return clone.call_args.args[2]

    # MEASURES (feature): a stranger's apps are offered only released template files
    # IF RED (3): stop the release
    # SEEN RED: fleet-plugin/kit/tools/sync_apps.py: `fleet.get("template_ref") or "v1"` -> `"main"`
    def test_released_unless_the_fleet_says_otherwise(self):
        self.assertEqual(self.ref(), "v1")
        self.assertEqual(self.ref(template_ref="main"), "main")


if __name__ == "__main__":
    unittest.main()
