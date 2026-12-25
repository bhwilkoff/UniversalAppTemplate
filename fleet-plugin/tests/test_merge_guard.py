"""The merge guard, fed the hook's own input, and merge.py against a made-up gh."""
import json
import os
import unittest

from helpers import Case, decision

FAKE_GH = """#!/usr/bin/env python3
import json, os, sys
path = sys.argv[2].split("?")[0]
if "PUT" in sys.argv:
    open(os.environ["MERGED"], "w").write(" ".join(sys.argv[2:]))
    print("{}"); sys.exit(0)
for end, body in json.load(open(os.environ["ANSWERS"])).items():
    if path.endswith(end):
        print(json.dumps(body)); sys.exit(0)
sys.exit(1)
"""


class Guard(Case):
    def reason(self, command):
        return decision(self.script("merge_guard.py", {"tool_input": {"command": command}}))[0]

    # MEASURES (function): a session cannot merge without the checks being read, however it words the command
    # IF RED (2): hold the plugin release; a failing pull request can reach main again
    # SEEN RED: fleet-plugin/scripts/merge_guard.py: `    if any(merges(words) for words in commands(command)):` -> `    if False:`
    # RUN: python3 -m unittest discover -s fleet-plugin/tests -p test_merge_guard.py
    def test_every_way_of_merging_is_denied(self):
        for command in ("gh pr merge 19 --squash --delete-branch 2>&1 | tail -3",
                        "cd app; gh pr checks 19; gh pr merge 19", "gh -R o/r pr merge 1 --auto",
                        "timeout 60 gh pr merge 1", "x=$(gh pr merge 1)",
                        "gh api repos/o/r/pulls/4/merge -X PUT", "gh api -f merge_method=squash repos/o/r/pulls/4/merge"):
            self.assertIn("merge.py", self.reason(command) or "", command)

    # MEASURES (function): reading about a merge, or writing the words, is not stopped
    # IF RED (3): pull the plugin release; ordinary work would be refused
    # SEEN RED: fleet-plugin/scripts/merge_guard.py: `return not set(rest) & {"--help", "-h", "--disable-auto"}` -> `return True`
    # RUN: python3 -m unittest discover -s fleet-plugin/tests -p test_merge_guard.py
    def test_what_is_not_a_merge_passes(self):
        for command in ("echo 'gh pr merge 1'", "git merge origin/main", "gh pr merge --help", "gh pr merge 1 --disable-auto",
                        "gh api repos/o/r/pulls/4/merge", "git commit -m 'gh pr merge is guarded'", "gh pr view 1"):
            self.assertIsNone(self.reason(command), command)


class Merge(Case):
    def setUp(self):
        super().setUp()
        (self.tmp / "bin").mkdir()
        (self.tmp / "bin" / "gh").write_text(FAKE_GH)
        (self.tmp / "bin" / "gh").chmod(0o755)
        self.env.update(PATH=f"{self.tmp / 'bin'}{os.pathsep}{self.env['PATH']}",
                        ANSWERS=str(self.tmp / "answers.json"), MERGED=str(self.tmp / "merged"))

    def merge(self, checks=(("test", "completed", "success"),), runs=(), comments=(), workflows=1, updated="2020-01-01T00:00:00Z"):
        answers = {
            "pulls/7": {"number": 7, "state": "open", "updated_at": updated, "head": {"sha": "abc12345", "ref": "b"}},
            "issues/7/comments": [{"body": b, "author_association": a} for b, a in comments],
            "check-runs": {"check_runs": [{"name": n, "status": s, "conclusion": c} for n, s, c in checks]},
            "commits/abc12345/status": {"statuses": []},
            "actions/runs": {"workflow_runs": [{"name": n, "status": s, "conclusion": c} for n, s, c in runs]},
            "actions/workflows": {"total_count": workflows},
        }
        (self.tmp / "answers.json").write_text(json.dumps(answers))
        import subprocess, sys
        from helpers import SCRIPTS
        r = subprocess.run([sys.executable, str(SCRIPTS / "merge.py"), "7", "-R", "o/r"], env=self.env,
                           cwd=self.tmp, capture_output=True, text=True, timeout=60)
        merged = (self.tmp / "merged").exists()
        return r.returncode, merged, r.stdout

    # MEASURES (function): a failed, unfinished, not yet started, or held pull request stays open, and the reason is said
    # IF RED (1): pull the plugin release; broken code reaches main through the tool meant to stop it
    # SEEN RED: fleet-plugin/scripts/merge.py: `        if why:` -> `        if False:`
    # RUN: python3 -m unittest discover -s fleet-plugin/tests -p test_merge_guard.py
    def test_nothing_unfinished_failed_or_held_merges(self):
        for given, said in (
                (dict(checks=[("test", "completed", "failure")]), "failed: test"),
                (dict(checks=[("test", "completed", "cancelled")]), "failed: test"),
                (dict(checks=[("test", "queued", None)]), "still running: test"),
                (dict(checks=[], runs=[("Apple", "queued", None)]), "still running: Apple"),
                (dict(checks=[], updated="2999-01-01T00:00:00Z"), "no check has started"),
                (dict(comments=[("Held: too large", "OWNER")]), "held: Held: too large")):
            code, merged, out = self.merge(**given)
            self.assertEqual((code, merged), (1, False), out)
            self.assertIn(said, out)

    # MEASURES (function): a green pull request merges, at the commit that was read, and a stranger cannot hold it
    # IF RED (2): fix before release; finished work would sit unmerged
    # SEEN RED: fleet-plugin/scripts/merge.py: `PASSED = {"success", "neutral", "skipped"}` -> `PASSED = set()`
    # RUN: python3 -m unittest discover -s fleet-plugin/tests -p test_merge_guard.py
    def test_a_green_pull_request_merges_at_the_commit_read(self):
        code, merged, out = self.merge(checks=[("test", "completed", "success"), ("mac", "completed", "skipped")],
                                       comments=[("Held for a joke", "NONE"), ("Held: wait", "OWNER"), ("Released", "OWNER")])
        self.assertEqual((code, merged), (0, True), out)
        self.assertIn("sha=abc12345", (self.tmp / "merged").read_text())


class Variables(Case):
    # MEASURES (function): a merge by its REST address is seen when the number is in a variable
    # IF RED (2): hold; a pull request could be merged before its checks finish
    # SEEN RED: fleet-plugin/scripts/commit_guard.py: `if filling else kept` -> `if True else kept`
    def test_a_variable_holding_a_path_does_not_hide_a_merge(self):
        for command in ('N="$(gh pr list --json number -q .[0].number)"; gh api -X PUT repos/o/r/pulls/$N/merge',
                        'U=https://github.com/o/r/pull/7; N=${U##*/}; gh api -X PUT "repos/o/r/pulls/$N/merge"',
                        "N=a/b; gh api -X PUT repos/o/r/pulls/$N/merge",
                        'gh pr comment 7 -b "$(printf "%s" "see #5")" && gh pr merge 7', "b=${a// #}; gh pr merge 7",
                        'echo "$(echo "a #")" "b\\nc"; gh pr merge 7', "gh pr merge 7 # don't wait"):
            out = self.script("merge_guard.py", {"tool_name": "Bash", "tool_input": {"command": command}})
            self.assertIn('"deny"', out, command)


if __name__ == "__main__":
    unittest.main()
