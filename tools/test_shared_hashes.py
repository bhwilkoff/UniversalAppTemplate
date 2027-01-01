"""fleet-plugin/shared.json names the current bytes of each shared tool."""
import json
import unittest

import shared_hashes


class Shared(unittest.TestCase):
    # MEASURES (function): an app holding the template's current tools is not told they are old
    # IF RED (2): run `python3 tools/shared_hashes.py --write` before merging
    # SEEN RED: fleet-plugin/shared.json: `"tools/adb_run.py": "` -> `"tools/adb_run.py": "0`
    # SOURCE RULE: the stale guard compares apps' files with these hashes; nothing else shows they are current.
    def test_the_hashes_match_the_tools(self):
        self.assertEqual(json.loads(shared_hashes.OUT.read_text()), shared_hashes.hashes())


if __name__ == "__main__":
    unittest.main()
