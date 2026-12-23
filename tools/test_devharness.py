"""The harness report carries no credential."""
import tempfile
import unittest
from pathlib import Path

import devharness


class Report(unittest.TestCase):
    # MEASURES (function): a test account's password never reaches the file a device run leaves on disk
    # IF RED (1): fix before any device run; a signed-in harness would write credentials to build/
    # SEEN RED: tools/devharness.py: `write_text(without_secrets(self.report))` -> `write_text(json.dumps(self.report))`
    # RUN: python3 -m unittest discover -s tools -p test_devharness.py
    def test_report_holds_no_password(self):
        with tempfile.TemporaryDirectory() as tmp:
            g = devharness.Grader(tmp, env={"APP_TEST_PASSWORD": 'pw"Zq9', "APP_START_TAB": "home"})
            g.report["launch_events"] = ['launched with {"APP_TEST_PASSWORD": "' + 'pw"Zq9' + '"}']
            g.finish()
            text = (Path(tmp) / "report.json").read_text()
        self.assertNotIn("Zq9", text)
        self.assertIn("home", text)


if __name__ == "__main__":
    unittest.main()
