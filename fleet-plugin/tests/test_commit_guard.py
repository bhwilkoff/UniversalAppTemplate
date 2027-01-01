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
# A quote inside $( ) inside quotes: bash reads it, and `shlex` cannot pair it.
NESTED = """echo "$(printf '%s' "it's")\""""


class CommitGuard(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root, self.state = Path(tmp.name) / "app", Path(tmp.name) / "state"
        (self.root / "docs").mkdir(parents=True)
        (self.root / "docs/TESTING.md").write_text("the standard\n")
        (self.root / "tools").mkdir()
        (self.root / "tools/testproof.py").write_text("# the template's tool\n")
        self.git("init", "-q")
        self.git("add", ".")
        self.commit("start")
        (self.root / "app.test.js").write_text(EMPTY_TEST)

    def git(self, *args):
        subprocess.run(["git", *args], cwd=self.root, check=True)

    def commit(self, message):
        self.git("-c", "user.name=t", "-c", "user.email=t@t", "commit", "-qm", message)

    def guard(self, command, cwd=None, **env):
        r = subprocess.run([sys.executable, str(GUARD)], capture_output=True, text=True,
                           input=json.dumps({"tool_input": {"command": command}, "cwd": str(cwd or self.root)}),
                           env={**os.environ, "FLEET_STATE_DIR": str(self.state), **env})
        self.assertEqual(r.returncode, 0, r.stderr)
        return r.stdout

    # MEASURES (function): a session is told at the commit, not an hour later in CI, that its test checks nothing
    # IF RED (2): hold the plugin release; empty tests reach pull requests again
    # SEEN RED: fleet-plugin/scripts/commit_guard.py: `        if why:` -> `        if False:`
    # RUN: python3 -m unittest discover -s fleet-plugin/tests -p test_commit_guard.py
    def test_a_commit_with_an_empty_test_is_denied(self):
        for command in ("git add -A && git commit -m 'x'", "git add app.test.js\ngit commit -m \"$(cat <<'EOF'\ndon't\nEOF\n)\"",
                        f"git -C {self.root} add . ; git -C {self.root} commit -m x 2>&1 | tail -1"):
            out = self.guard(command)
            self.assertIn('"permissionDecision": "deny"', out, command)
            self.assertIn("checks nothing", out)

    # MEASURES (function): a commit reached through a shell variable is still checked
    # IF RED (2): hold the plugin release; most agent commits are written this way and would go unchecked
    # SEEN RED: fleet-plugin/scripts/commit_guard.py: `yield [expand(w, env) for w in kept]` -> `yield kept`
    # RUN: python3 -m unittest discover -s fleet-plugin/tests -p test_commit_guard.py
    def test_a_folder_named_by_a_variable_is_read(self):
        root, away = str(self.root), self.root.parent
        for command in (f"W={root}; cd $W && git add -A && git commit -m x", f'export W="{root}"\ngit -C "$W" add . && git -C "${{W}}" commit -m x',
                        "cd $APPDIR && git add . && git commit -m x", f"P={away}; W=$P/app; cd -- $W; git add -A; git commit -m x",
                        f"cd {root} && git add app.test.js $NOT_SET && git commit -m x"):
            self.assertIn("checks nothing", self.guard(command, cwd=away, APPDIR=root), command)

    # MEASURES (function): a folder the guard cannot know is said to be unchecked, and nothing else is judged in its place
    # IF RED (3): pull the plugin release; the guard crashes or judges the wrong repository
    # SEEN RED: fleet-plugin/scripts/commit_guard.py: `if not folder or not os.path.isdir(folder) or not os.access(folder, os.X_OK):` -> `if False:`
    # RUN: python3 -m unittest discover -s fleet-plugin/tests -p test_commit_guard.py
    def test_a_folder_that_cannot_be_known_is_not_checked_and_does_not_crash(self):
        self.git("add", "app.test.js")
        (self.root.parent / "locked").mkdir(mode=0)
        for command in (f"cd {self.root.parent}/locked && git commit -m x", "cd $NOT_SET/app && git commit -m x", 'git -C "$NOT_SET" add . && git -C "$NOT_SET" commit -m x',
                        "W=$(mktemp -d); cd $W && git commit -m x", "cd `mktemp -d` && git commit -m x",
                        "mkdir new && cd new && git commit -m x", "cd $NOT_SET && cd sub && git commit -m x",
                        "git commit -m x $NOT_SET", "for r in a b; do cd ../$r; git commit -m x; done",
                        "cd $NOT_SET/settings && git commit -m x", f'{NESTED}; cd "$(mktemp -d)" && git commit -m x'):
            out = self.guard(command)
            self.assertNotIn("deny", out, command)
            self.assertIn("did not check", out, command)
        self.assertFalse((self.state / "guard-errors.log").exists(), "the guard crashed")
        for command in (f"cd $NOT_SET; git commit -m x; cd {self.root} && git commit -m x", "git add -A $NOT_SET; git commit -m x"):
            self.assertIn("deny", self.guard(command), command)

    # MEASURES (function): a comment, a loop's own variable, or `-i` does not change what is judged
    # IF RED (2): hold the plugin release; an empty test would pass, or a commit would be refused for another repository
    # SEEN RED: fleet-plugin/scripts/commit_guard.py: `env = {**session_env(command), "PWD": cwd or ""}` -> `env = {**os.environ, "PWD": cwd or ""}`
    # RUN: python3 -m unittest discover -s fleet-plugin/tests -p test_commit_guard.py
    def test_comments_rebound_names_and_include(self):
        self.git("add", "app.test.js")
        for command in ("git commit -m x # don't skip", "git commit -i -m x $NOT_SET", 'git commit -m "a # b" # it\'s done'):
            self.assertIn("checks nothing", self.guard(command), command)
        for command in ("for D in a b; do cd $D && git commit -m x; done", "read -r D < f; cd $D && git commit -m x",
                        "f() { local D=/nowhere; cd $D && git commit -m x; }", ". ./env.sh; cd $D && git commit -m x"):
            self.assertNotIn("deny", self.guard(command, cwd=self.root.parent, D=str(self.root)), command)

    # MEASURES (function): a commit is held for the tests in it, not for a draft lying in the folder
    # IF RED (3): pull the plugin release; an unfinished test would stop every other commit
    # SEEN RED: fleet-plugin/scripts/commit_guard.py: `"check", "--staged"]` -> `"check"]`
    # RUN: python3 -m unittest discover -s fleet-plugin/tests -p test_commit_guard.py
    def test_only_what_the_commit_holds_is_judged(self):
        (self.root / "README.md").write_text("words\n")
        self.git("add", "README.md")
        self.assertEqual(self.guard("git commit -m x"), "", "an untracked test stopped a README commit")
        self.git("add", "app.test.js")
        self.assertIn("deny", self.guard("git commit -m x"))
        self.assertEqual(self.guard("git commit -m x README.md"), "", "only README.md is in this commit")
        self.commit("old tests")
        (self.root / "app.test.js").write_text(EMPTY_TEST + EMPTY_TEST.split("\n")[1].replace("opens", "shuts"))
        self.assertEqual(self.guard("git commit --allow-empty -m x"), "", "an unstaged edit was judged")
        self.assertIn("deny", self.guard("git commit -am x"))
        staged = subprocess.run(["git", "diff", "--cached", "--name-only"], cwd=self.root, capture_output=True, text=True)
        self.assertEqual(staged.stdout, "", "the guard changed the real index")

    # MEASURES (function): quoting the guard cannot follow does not let a commit by unchecked
    # IF RED (2): hold the plugin release; the guard stops at the line, and every check in it is skipped
    # SEEN RED: fleet-plugin/scripts/commit_guard.py: `    found = lex(text)` -> `    found = split(text)`
    # RUN: python3 -m unittest discover -s fleet-plugin/tests -p test_commit_guard.py
    def test_quoting_it_cannot_follow_is_still_checked(self):
        for command in (f"{NESTED}; git add -A && git commit -m x", 'git add -A && git commit -m x\necho "never closed'):
            self.assertIn("checks nothing", self.guard(command), command)
        self.assertFalse((self.state / "guard-errors.log").exists(), "the guard crashed")

    # MEASURES (function): writing about a commit, or running another git command, is not a commit
    # IF RED (3): pull the plugin release; pull requests and notes would be refused for no reason
    # SEEN RED: fleet-plugin/scripts/commit_guard.py: `yield [expand(w, env) for w in kept]` -> `yield kept[kept.index("git"):] if "git" in kept else kept`
    # RUN: python3 -m unittest discover -s fleet-plugin/tests -p test_commit_guard.py
    def test_words_about_a_commit_are_not_a_commit(self):
        self.git("add", "app.test.js")
        for command in ('gh pr create --body "then git commit -m x"', "echo git commit", "git commit-graph write",
                        "gh pr create --body 'a\ngit commit -m x\nb'", "cat > n.md <<'EOF'\ngit commit -m x\nEOF", "git log --grep commit"):
            self.assertEqual(self.guard(command), "", command)
        self.assertIn("deny", self.guard("git commit -m x"))

    # MEASURES (function): other commands, and repositories without the standard, are never held up
    # IF RED (3): pull the plugin release; it would stop work everywhere on the machine
    # SEEN RED: fleet-plugin/scripts/commit_guard.py: `not (Path(root) / "tools/testproof.py").is_file()` -> `False`
    # RUN: python3 -m unittest discover -s fleet-plugin/tests -p test_commit_guard.py
    def test_everything_else_is_let_through(self):
        self.git("add", "app.test.js")
        self.assertEqual(self.guard("git status"), "")
        self.assertEqual(self.guard("echo about to git push"), "")
        self.assertIn("deny", self.guard("git commit -m x"))
        (self.root / "tools/testproof.py").unlink()
        self.assertEqual(self.guard("git commit -m x"), "", "an app's own docs/TESTING.md is not the standard")

    # MEASURES (function): the owner's one switch turns this guard off with the others
    # IF RED (3): pull the plugin release; the owner could not stop a guard that misfires
    # SEEN RED: fleet-plugin/scripts/commit_guard.py: `if common.guards_off():` -> `if False:`
    # RUN: python3 -m unittest discover -s fleet-plugin/tests -p test_commit_guard.py
    def test_the_owners_switch_turns_it_off(self):
        self.git("add", "app.test.js")
        self.assertIn("guards-off", self.guard("git commit -m x"))
        self.state.mkdir(exist_ok=True)
        (self.state / "guards-off").write_text("")
        self.assertEqual(self.guard("git commit -m x"), "")

    # MEASURES (function): the guard runs when a session commits, not only when this file calls it
    # IF RED (2): put commit_guard.py back in fleet-plugin/hooks/table.json
    # SEEN RED: fleet-plugin/hooks/table.json: `/scripts/commit_guard.py"` -> `/scripts/nothing.py"`
    # RUN: python3 -m unittest discover -s fleet-plugin/tests -p test_commit_guard.py
    def test_the_plugin_runs_the_guard_on_bash(self):
        hooks = json.loads((PLUGIN / "hooks/table.json").read_text())["hooks"]["PreToolUse"]
        ran = [h["args"][0].replace("${CLAUDE_PLUGIN_ROOT}", str(PLUGIN)) for g in hooks if "Bash" in g.get("matcher", "").split("|") for h in g["hooks"]]
        self.assertIn(str(GUARD), ran)

    # MEASURES (function): a commit is checked once, by the repository's own Git hook when it has one
    # IF RED (1): fix it when the guard is next touched
    # SEEN RED: fleet-plugin/scripts/commit_guard.py: `if flags & {"-n", "--no-verify"} or` -> `if`
    # RUN: python3 -m unittest discover -s fleet-plugin/tests -p test_commit_guard.py
    def test_the_git_hook_is_trusted_unless_it_is_skipped(self):
        (self.root / ".githooks").mkdir()
        (self.root / ".githooks/pre-commit").write_text("python3 tools/testproof.py check --staged\n")
        (self.root / ".githooks/pre-commit").chmod(0o755)
        self.git("config", "core.hooksPath", ".githooks")
        self.git("add", "app.test.js")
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
