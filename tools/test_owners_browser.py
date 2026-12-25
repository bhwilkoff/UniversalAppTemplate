"""No script here starts the owner's own Chrome.

    python3 tools/test_owners_browser.py
"""
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
KNOWN = (Path(__file__).name, "test_agentweb.py", "focus_rules.py")     # they name it to refuse it


class OwnersBrowser(unittest.TestCase):
    # MEASURES (function): a script that starts the owner's Chrome is named before it is pushed
    # IF RED (3): use tools/agentweb.py in that script; a second "Google Chrome" can keep the owner from opening theirs
    # SEEN RED: tools/agentweb.py: `SKIPPED = 75` -> `SKIPPED = 75  # Google Chrome.app/Contents`
    # SOURCE RULE: starting the owner's browser to see whether it starts would be the harm itself
    def test_no_script_runs_the_owners_chrome(self):
        found = []
        for base in ("tools", ".claude/skills", "fleet-plugin/scripts"):
            for p in (ROOT / base).rglob("*"):
                if p.suffix in (".py", ".mjs", ".js", ".sh") and p.name not in KNOWN \
                        and "Google Chrome.app/Contents" in p.read_text(errors="replace"):
                    found.append(str(p.relative_to(ROOT)))
        self.assertEqual(found, [])


if __name__ == "__main__":
    unittest.main()
