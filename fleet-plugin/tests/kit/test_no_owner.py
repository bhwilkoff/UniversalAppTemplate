"""The kit is what a stranger's fleet runs, so it names nobody and no app.

The two source addresses stay: the template and the skills marketplace.
"""
import re
import tempfile
import unittest
from pathlib import Path

KIT = Path(__file__).resolve().parents[2] / "kit"
SOURCES = re.compile(r"bhwilkoff/(UniversalAppTemplate|universal-app-skills)|\.humanshaped/|hsFleet", re.I)
OWNER = re.compile(r"\bBen\b|Wilkoff|learningischange|claude\.ai/code/session_[0-9A-Za-z]|/Users/", re.I)
APPS = re.compile(r"ear.?drama|archive.?watch|tidbits|centmemo|bsky.?dreams|garage.?door|acr.?helper|duet.?connect|"
                  r"human.?shaped", re.I)


def found(root: Path) -> list[str]:
    out = []
    for path in sorted(root.rglob("*")):
        if path.is_file() and "__pycache__" not in path.parts:
            for n, line in enumerate(path.read_text(encoding="utf-8").splitlines(), 1):
                bare = SOURCES.sub("", line)
                out += [f"{path.relative_to(root).as_posix()}:{n}: {m[0]}" for m in [OWNER.search(bare) or APPS.search(bare)] if m]
    return out


class NoOwner(unittest.TestCase):
    # MEASURES (feature): a person who runs their own fleet never sees this owner's name, apps, or folders
    # IF RED (3): stop the release; the kit would publish one person's details in another's fleet
    # SEEN RED: fleet-plugin/kit/policy/MERGE-POLICY.md: `(one the owner is working in)` -> `(Ear Drama)`
    def test_the_kit_names_no_person_or_app(self):
        with tempfile.TemporaryDirectory() as tmp:      # first, the scan finds each kind it looks for
            for n, line in enumerate(["Ben said", "see /Users/x", "claude.ai/code/session_01abc", "Tidbits Trivia"]):
                (Path(tmp) / f"{n}.md").write_text(line)
            self.assertEqual(len(found(Path(tmp))), 4)
        self.assertTrue(any(KIT.rglob("*.py")), "nothing was scanned")
        self.assertEqual(found(KIT), [])


if __name__ == "__main__":
    unittest.main()
