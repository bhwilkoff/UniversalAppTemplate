#!/usr/bin/env python3
"""Another author's skill that is copied into this template travels with its license.

.claude/skills/OUTSIDE-SKILLS.json names each copied skill, its license file
upstream, and that file's blob id. A source with no license file upstream (its
license_file is null) has nothing to copy.

Run: python3 tools/test_skill_licenses.py
"""
import hashlib
import json
import unittest
from pathlib import Path

SKILLS = Path(__file__).resolve().parent.parent / ".claude/skills"


def blob_id(data: bytes) -> str:
    return hashlib.sha1(b"blob %d\0" % len(data) + data).hexdigest()


class Licenses(unittest.TestCase):
    # MEASURES (function): someone who copies the template gets each outside author's license with the skill
    # IF RED (2): hold the merge; we would be handing out another author's work without its license
    # SEEN RED: .claude/skills/ui-ux-pro-max/LICENSE: `MIT License` -> `Some License`
    def test_every_copied_skill_carries_its_authors_license(self):
        sources = json.loads((SKILLS / "OUTSIDE-SKILLS.json").read_text())["sources"]
        missing = []
        for source in sources.values():
            if not source.get("license_file"):
                continue
            for name in source.get("skills", {}):
                files = [SKILLS / name / "LICENSE", SKILLS / name / "LICENSE.txt"]
                if not any(f.is_file() and blob_id(f.read_bytes()) == source["license_blob"] for f in files):
                    missing.append(name)
        self.assertEqual(missing, [], "copied skills without their author's license text")


if __name__ == "__main__":
    unittest.main()
