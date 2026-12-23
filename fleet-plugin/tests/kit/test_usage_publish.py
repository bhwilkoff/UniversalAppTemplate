"""The weekly usage percentage is published only by a fleet that asked for it."""
import json
import os
import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "kit" / "tools" / "local"))
import usage_publish  # noqa: E402


class OnlyWhenAsked(unittest.TestCase):
    def repository_for(self, fleet):
        with tempfile.TemporaryDirectory() as tmp:
            (Path(tmp) / "fleet.json").write_text(json.dumps(fleet))
            with mock.patch.dict(os.environ, {"FLEET_ROOT": tmp}):
                return usage_publish.repository()

    # MEASURES (feature): nobody's usage reading goes public unless their fleet says to publish it
    # IF RED (3): stop the release; a stranger's usage would be public without their asking
    # SEEN RED: fleet-plugin/kit/tools/local/usage_publish.py: `if fleet.get("publish_usage") is True else None` -> `if True else None`
    def test_a_fleet_that_did_not_ask_publishes_nothing(self):
        self.assertIsNone(self.repository_for({"fleet_repository": "someone/fleet"}))
        self.assertEqual(self.repository_for({"fleet_repository": "someone/fleet", "publish_usage": True}), "someone/fleet")


if __name__ == "__main__":
    unittest.main()
