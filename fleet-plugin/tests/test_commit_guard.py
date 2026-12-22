"""The commit guard: fed the hook's own input, against small planted repositories."""
import json
import os
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

PLUGIN = Path(__file__).resolve().parent.parent
GUARD = PLUGIN / "scripts" / "commit_guard.py"
EMPTY_TEST = "const test = require('node:test');\ntest('opens', () => { console.log('ok'); });\n"


class CommitGuard(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root, self.state = Path(tmp.name) / "app", Path(tmp.name) / "state"
        (self.root / "docs").mkdir(parents=True)
        (self.root / "docs/TESTING.md").write_text("the standard\n")
        self.git("init", "-q")
        self.git("add", ".")
        self.git("-c", "user.name=t", "-c", "user.email=t@t", "commit", "-qm", "start")
        (self.root / "app.test.js").write_text(EMPTY_TEST)

    def git(self, *args):
        subprocess.run(["git", *args], cwd=self.root, check=True)

    def guard(self, command, cwd=None):
        r = subprocess.run([sys.executable, str(GUARD)], capture_output=True, text=True,
                           input=json.dumps({"tool_input": {"command": command}, "cwd": str(cwd or self.root)}),
                           env={**os.environ, "FLEET_STATE_DIR": str(self.state)})
        self.assertEqual(r.returncode, 0, r.stderr)
        return r.stdout

    # MEASURES (function): a session is told at the commit, not an hour later in CI, that its test checks nothing
    # IF RED (2): hold the plugin release; empty tests reach pull requests again
    # SEEN RED: fleet-plugin/scripts/commit_guard.py: `    if code:` -> `    if False:`
    # RUN: python3 -m unittest discover -s fleet-plugin/tests -p test_commit_guard.py
    def test_a_commit_with_an_empty_test_is_denied(self):
        for command in ("git add -A && git commit -m 'x'", f"git -C {self.root} commit -m x"):
            out = self.guard(command)
            self.assertIn('"permissionDecision": "deny"', out, command)
            self.assertIn("checks nothing", out)

    # MEASURES (function): other commands, and repositories without the standard, are never held up
    # IF RED (3): pull the plugin release; it would stop work everywhere on the machine
    # SEEN RED: fleet-plugin/scripts/commit_guard.py: `not (Path(root) / "docs/TESTING.md").is_file()` -> `False`
    # RUN: python3 -m unittest discover -s fleet-plugin/tests -p test_commit_guard.py
    def test_everything_else_is_let_through(self):
        self.assertEqual(self.guard("git status"), "")
        self.assertEqual(self.guard("echo about to git push"), "")
        (self.root / "docs/TESTING.md").unlink()
        self.assertEqual(self.guard("git commit -m x"), "")

    # MEASURES (function): a commit is checked once, by the repository's own Git hook when it has one
    # IF RED (1): fix it when the guard is next touched
    # SEEN RED: fleet-plugin/scripts/commit_guard.py: `and not re.search(r"--no-verify|\s-[a-z]*n", m[2].split("-m")[0])` -> ``
    # RUN: python3 -m unittest discover -s fleet-plugin/tests -p test_commit_guard.py
    def test_the_git_hook_is_trusted_unless_it_is_skipped(self):
        (self.root / ".githooks").mkdir()
        (self.root / ".githooks/pre-commit").write_text("python3 tools/testproof.py check --staged\n")
        self.git("config", "core.hooksPath", ".githooks")
        self.assertEqual(self.guard("git commit -m x"), "")
        self.assertIn("deny", self.guard("git commit --no-verify -m x"))

    # MEASURES (function): a guard that breaks lets the work go on, and says so in the next brief
    # IF RED (3): pull the plugin release; one bad file would stop every commit
    # SEEN RED: fleet-plugin/scripts/commit_guard.py: `f.write(f"{int(time.time())}` -> `(f"{int(time.time())}`
    # RUN: python3 -m unittest discover -s fleet-plugin/tests -p test_commit_guard.py
    def test_a_crash_is_logged_and_lets_the_commit_go(self):
        r = subprocess.run([sys.executable, str(GUARD)], input="not json", capture_output=True, text=True,
                           env={**os.environ, "FLEET_STATE_DIR": str(self.state)})
        self.assertEqual((r.returncode, r.stdout), (0, ""))
        self.assertIn("commit_guard", (self.state / "guard-errors.log").read_text())

    # MEASURES (function): the guard and CI hold a test to the same rules
    # IF RED (2): copy tools/testproof.py over fleet-plugin/scripts/testproof.py
    # SEEN RED: tools/testproof.py: `KINDS = ("feature", "function", "design", "copy")` -> `KINDS = ("feature",)`
    # SOURCE RULE: the two files must be the same file; the plugin cannot reach outside its own folder
    # RUN: python3 -m unittest discover -s fleet-plugin/tests -p test_commit_guard.py
    def test_the_two_copies_are_the_same(self):
        self.assertEqual((PLUGIN / "scripts/testproof.py").read_text(), (PLUGIN.parent / "tools/testproof.py").read_text())


if __name__ == "__main__":
    unittest.main()
