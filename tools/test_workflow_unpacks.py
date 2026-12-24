#!/usr/bin/env python3
"""A workflow step that unpacks an archive stops when the unpack fails.

`tar xzf X && rm X` does not stop: the shell ignores a failure inside an && list,
so half a set went on to be counted and published. Run: python3 tools/test_workflow_unpacks.py
"""
import contextlib
import io
import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import check_workflow_gates  # noqa: E402


def checker(line):
    """The checker's exit code on a workflow whose one step runs this line."""
    with tempfile.TemporaryDirectory() as d:
        (Path(d) / "restore.yml").write_text(
            "name: R\non: workflow_dispatch\njobs:\n  r:\n    runs-on: ubuntu-latest\n    steps:\n"
            f"      - name: Restore\n        run: |\n          {line}\n          ls\n")
        with contextlib.redirect_stdout(io.StringIO()):
            return check_workflow_gates.main(Path(d))


class Unpacks(unittest.TestCase):
    # MEASURES (function): a step that would publish half an archive is refused
    # IF RED (2): fix the checker; a cut-off download could replace a full published set
    # SEEN RED: tools/check_workflow_gates.py: `if UNPACK_AND.search(line):` -> `if False:`
    def test_an_unpack_that_can_fail_unseen_is_caught(self):
        for line in ("tar xzf s.tar.gz && rm -f s.tar.gz", "tar -xzf s.tar.gz -C out && rm s.tar.gz",
                     "cd out && unzip -q s.zip && rm s.zip"):
            self.assertEqual(checker(line), 1, line)

    # MEASURES (function): a step that already stops, or packs instead, is left alone
    # IF RED (1): fix the pattern; people would learn to ignore the checker
    # SEEN RED: tools/check_workflow_gates.py: `if UNPACK_AND.search(line):` -> `if "tar" in line:`
    def test_an_unpack_that_stops_the_step_is_left_alone(self):
        for line in ("tar xzf s.tar.gz", "cd out && tar xzf s.tar.gz", "tar czf s.tar.gz subs && ls",
                     "if tar xzf s.tar.gz && test -d subs; then ls; fi",
                     "tar xzf s.tar.gz && rm s.tar.gz || exit 1"):
            self.assertEqual(checker(line), 0, line)


if __name__ == "__main__":
    unittest.main()
