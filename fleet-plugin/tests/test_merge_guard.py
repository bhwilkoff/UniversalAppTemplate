"""The merge guard, fed the hook's own input, and merge.py against a made-up gh."""
import datetime as dt
import json
import os
import shutil
import unittest

from helpers import PLUGIN, Case, decision

FAKE_GH = """#!/usr/bin/env python3
import json, os, sys
path = sys.argv[2].split("?")[0]
if "PUT" in sys.argv:
    open(os.environ["MERGED"], "w").write(" ".join(sys.argv[2:]))
    print("{}"); sys.exit(0)
for end, body in json.load(open(os.environ["ANSWERS"])).items():
    if (end in sys.argv[2]) if "?" in end else path.endswith(end):
        print(json.dumps(body)); sys.exit(0)
sys.exit(1)
"""


class Guard(Case):
    def reason(self, command):
        return decision(self.script("merge_guard.py", {"tool_input": {"command": command}}))[0]

    # MEASURES (function): a session cannot merge without the checks being read, however it words the command
    # IF RED (2): hold the plugin release; a failing pull request can reach main again
    # SEEN RED: fleet-plugin/scripts/merge_guard.py: `    if any(merges(words) for words in commands(command)):` -> `    if False:`
    # RUN: python3 -m unittest discover -s fleet-plugin/tests -p test_merge_guard.py -k test_every_way_of_merging_is_denied
    def test_every_way_of_merging_is_denied(self):
        for command in ("gh pr merge 19 --squash --delete-branch 2>&1 | tail -3",
                        "cd app; gh pr checks 19; gh pr merge 19", "gh -R o/r pr merge 1 --auto",
                        "timeout 60 gh pr merge 1", "x=$(gh pr merge 1)",
                        "gh api repos/o/r/pulls/4/merge -X PUT", "gh api -f merge_method=squash repos/o/r/pulls/4/merge"):
            self.assertIn("merge.py", self.reason(command) or "", command)

    # MEASURES (function): reading about a merge, or writing the words, is not stopped
    # IF RED (3): pull the plugin release; ordinary work would be refused
    # SEEN RED: fleet-plugin/scripts/merge_guard.py: `return not set(rest) & {"--help", "-h", "--disable-auto"}` -> `return True`
    # RUN: python3 -m unittest discover -s fleet-plugin/tests -p test_merge_guard.py -k test_what_is_not_a_merge_passes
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

    def merge(self, checks=(("test", "completed", "success"),), runs=(), comments=(), workflows=1, updated="2020-01-01T00:00:00Z",
              on_main=(), head=(), jobs=(), off=(), args=(), gone=(), later=(), age=1, more=(), scripts=None):
        """on_main: (workflow id, conclusion), newest first. head: the same for the pull request's own commit.
        gone: workflows with no file on main. later: (workflow id, event, hours after its push run) that passed.
        age: days since the newest push run."""
        steps = {run_id: [{"name": "Set up job", "conclusion": "success"}, {"name": "Build", "conclusion": "failure"}]
                 for run_id in range(100)}
        steps.update(dict(jobs))
        def when(hours_ago):
            return (dt.datetime.now(dt.timezone.utc) - dt.timedelta(hours=hours_ago)).strftime("%Y-%m-%dT%H:%M:%SZ")
        ran = lambda n: age * 24 + n + 1
        answers = {
            "actions/runs?branch=main&event=push": {"workflow_runs": [
                {"id": n, "workflow_id": w, "status": "completed" if c else "in_progress", "conclusion": c,
                 "created_at": when(ran(n)), "html_url": f"https://x/run/{n}"}
                for n, (w, c) in enumerate(on_main)]},
            **{f"actions/runs/{n}/jobs": {"jobs": [{"steps": steps[n]}] if steps[n] is not None else []}
               for n in range(len(on_main))},
            "pulls/7": {"number": 7, "state": "open", "updated_at": updated, "head": {"sha": "abc12345", "ref": "b"},
                        "base": {"ref": "main"}},
            "issues/7/comments": [{"body": b, "author_association": a} for b, a in comments],
            "check-runs": {"check_runs": [{"name": n, "status": s, "conclusion": c} for n, s, c in checks]},
            "commits/abc12345/status": {"statuses": []},
            "actions/runs": {"workflow_runs": [{"name": n, "status": s, "conclusion": c} for n, s, c in runs]
                                              + [{"name": f"W{w}", "workflow_id": w, "status": "completed", "conclusion": c}
                                                 for w, c in head]},
            "contents/.github/workflows": [{"path": f".github/workflows/w{w}.yml"} for w in range(1, 4) if w not in gone],
            **{f"actions/workflows/{w}/runs": {"workflow_runs": [
                {"event": event, "created_at": when(ran(0) - hours)} for flow, event, hours in later if flow == w]}
               for w in range(1, 4)},
            "actions/workflows": {"total_count": workflows, "workflows": [
                {"id": w, "name": f"W{w}", "path": f".github/workflows/w{w}.yml",
                 "state": "disabled_manually" if w in off else "active"} for w in range(1, 4)]},
        }
        for end, body in dict(more).items():
            answers[end] = body
        (self.tmp / "answers.json").write_text(json.dumps(answers))
        import subprocess, sys
        from helpers import SCRIPTS
        (self.tmp / "merged").unlink(missing_ok=True)
        r = subprocess.run([sys.executable, str((scripts or SCRIPTS) / "merge.py"), "7", "-R", "o/r", *args], env=self.env,
                           cwd=self.tmp, capture_output=True, text=True, timeout=60)
        merged = (self.tmp / "merged").exists()
        return r.returncode, merged, r.stdout

    # MEASURES (function): a failed, unfinished, not yet started, or held pull request stays open, and the reason is said
    # IF RED (1): pull the plugin release; broken code reaches main through the tool meant to stop it
    # SEEN RED: fleet-plugin/scripts/merge.py: `        if why:` -> `        if False:`
    # RUN: python3 -m unittest discover -s fleet-plugin/tests -p test_merge_guard.py -k test_nothing_unfinished_failed_or_held_merges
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
    # RUN: python3 -m unittest discover -s fleet-plugin/tests -p test_merge_guard.py -k test_a_green_pull_request_merges_at_the_commit_read
    def test_a_green_pull_request_merges_at_the_commit_read(self):
        code, merged, out = self.merge(checks=[("test", "completed", "success"), ("mac", "completed", "skipped")],
                                       comments=[("Held for a joke", "NONE"), ("Held: wait", "OWNER"), ("Released", "OWNER")])
        self.assertEqual((code, merged), (0, True), out)
        self.assertIn("sha=abc12345", (self.tmp / "merged").read_text())


class RedBase(Merge):
    test_nothing_unfinished_failed_or_held_merges = test_a_green_pull_request_merges_at_the_commit_read = None

    # MEASURES (function): while a workflow on main is failing, nothing else is merged onto it, and the run is linked
    # IF RED (2): hold the plugin release; failures pile up on main and every branch inherits them
    # SEEN RED: fleet-plugin/scripts/merge.py: `    if blocking:` -> `    if False:`
    # RUN: python3 -m unittest discover -s fleet-plugin/tests -p test_merge_guard.py -k test_a_red_main_stops_merges
    def test_a_red_main_stops_merges(self):
        for result in ("failure", "timed_out", "startup_failure"):
            code, merged, out = self.merge(on_main=[(1, result), (2, "success")])
            self.assertEqual((code, merged), (1, False), out)
            self.assertIn("main is red: W1 (https://x/run/0). Fix that first; a pull request that passes", out)
            self.assertIn('--fixes "W1"', out)

    # MEASURES (function): only each workflow's newest run that says something decides whether main is red
    # IF RED (2): fix the choice of run; fixed failures would block, or cancelled runs would hide real ones
    # SEEN RED: fleet-plugin/scripts/merge.py: `flow in decided or` -> ``
    # RUN: python3 -m unittest discover -s fleet-plugin/tests -p test_merge_guard.py -k test_the_newest_run_that_says_something_decides
    def test_the_newest_run_that_says_something_decides(self):
        self.assertEqual(self.merge(on_main=[(1, "success"), (1, "failure")])[:2], (0, True))
        for hiding in ("cancelled", "skipped", None):
            self.assertEqual(self.merge(on_main=[(1, hiding), (1, "failure")])[:2], (1, False), hiding)

    # MEASURES (function): a run GitHub never started, and a workflow that is turned off, do not block
    # IF RED (2): fix the reading; a busy day at GitHub would stop every merge
    # SEEN RED: fleet-plugin/scripts/merge.py: `(result in RED and ran_a_step(repo, run))` -> `result in RED`
    # RUN: python3 -m unittest discover -s fleet-plugin/tests -p test_merge_guard.py -k test_a_run_that_never_started_does_not_block
    def test_a_run_that_never_started_does_not_block(self):
        never = [{"name": "Set up job", "conclusion": "failure"}, {"name": "Build", "conclusion": "skipped"}]
        for jobs in (None, [], never):
            self.assertEqual(self.merge(on_main=[(1, "failure")], jobs={0: jobs})[:2], (0, True), jobs)
        self.assertEqual(self.merge(on_main=[(1, "failure")], off=[1])[:2], (0, True))

    # MEASURES (function): the pull request that passes the failing workflow is the one that may merge
    # IF RED (1): fix it at once; the fix for a red main could never be merged
    # SEEN RED: fleet-plugin/scripts/merge.py: `        if run["workflow_id"] in passed:` -> `        if False:`
    # RUN: python3 -m unittest discover -s fleet-plugin/tests -p test_merge_guard.py -k test_the_fix_may_merge
    def test_the_fix_may_merge(self):
        self.assertEqual(self.merge(on_main=[(1, "failure")], head=[(1, "success")])[:2], (0, True))
        self.assertEqual(self.merge(on_main=[(1, "failure")], head=[(2, "success")])[:2], (1, False))

    # MEASURES (function): a workflow deleted from main no longer blocks, though GitHub still calls it active
    # IF RED (3): stop; main could be locked with nothing to fix
    # SEEN RED: fleet-plugin/scripts/merge.py: `w.get("path") in there}` -> `True}`
    # RUN: python3 -m unittest discover -s fleet-plugin/tests -p test_merge_guard.py -k test_a_deleted_workflow_does_not_block
    def test_a_deleted_workflow_does_not_block(self):
        self.assertEqual(self.merge(on_main=[(1, "failure")], gone=[1])[:2], (0, True))

    # MEASURES (function): a newer pass started by hand or on a schedule clears a red push run
    # IF RED (3): stop; main would stay locked after it was fixed
    # SEEN RED: fleet-plugin/scripts/merge.py: `return any((r.get("created_at") or "") > when` -> `return False and any((r.get("created_at") or "") > when`
    # RUN: python3 -m unittest discover -s fleet-plugin/tests -p test_merge_guard.py -k test_a_newer_pass_however_started_clears_it
    def test_a_newer_pass_however_started_clears_it(self):
        for event in ("workflow_dispatch", "schedule"):
            self.assertEqual(self.merge(on_main=[(1, "failure")], later=[(1, event, 1)])[:2], (0, True), event)
        for later in ([(1, "workflow_dispatch", -1)], [(1, "pull_request", 1)], [(2, "schedule", 1)]):
            self.assertEqual(self.merge(on_main=[(1, "failure")], later=later)[:2], (1, False), later)

    # MEASURES (function): a red run too old for GitHub to run again does not block
    # IF RED (2): fix the age; main would be locked by a run nobody can repeat
    # SEEN RED: fleet-plugin/scripts/merge.py: `if (r.get("created_at") or "") >= oldest]` -> `if True]`
    # RUN: python3 -m unittest discover -s fleet-plugin/tests -p test_merge_guard.py -k test_a_month_old_run_does_not_block
    def test_a_month_old_run_does_not_block(self):
        self.assertEqual(self.merge(on_main=[(1, "failure")], age=31)[:2], (0, True))
        self.assertEqual(self.merge(on_main=[(1, "failure")], age=29)[:2], (1, False))

    # MEASURES (function): a fix for a workflow that only runs after a merge is let through by name, and it is said
    # IF RED (2): fix --fixes; such a workflow could never be repaired through a pull request
    # SEEN RED: fleet-plugin/scripts/merge.py: `        if run["name"] in fixes:` -> `        if False:`
    # RUN: python3 -m unittest discover -s fleet-plugin/tests -p test_merge_guard.py -k test_fixes_lets_one_through_by_name
    def test_fixes_lets_one_through_by_name(self):
        both = [(1, "failure"), (2, "failure")]
        code, merged, out = self.merge(on_main=both, args=["--fixes", "W1"])
        self.assertEqual((code, merged), (1, False), out)
        self.assertIn("main is red: W2", out)
        code, merged, out = self.merge(on_main=both, args=["--fixes", "W1", "--fixes", "W2"])
        self.assertEqual((code, merged), (0, True), out)
        self.assertIn("Letting through the red W1", out)


class SkillsRead(Merge):
    test_nothing_unfinished_failed_or_held_merges = test_a_green_pull_request_merges_at_the_commit_read = None

    def setUp(self):
        super().setUp()
        copy = self.tmp / "plugin"
        shutil.copytree(PLUGIN / "scripts", copy / "scripts")
        table = json.loads((PLUGIN / "routes.json").read_text())
        table["limits"]["merge_since"] = "2026-06-01"
        (copy / "routes.json").write_text(json.dumps(table))
        self.copy = copy
        skill = self.tmp / "claude" / "skills" / "roku-brightscript-app" / "SKILL.md"
        skill.parent.mkdir(parents=True)
        skill.write_text("x")
        self.env["CLAUDE_CONFIG_DIR"] = str(self.tmp / "claude")

    def pull(self, message="Focus fix", comments=(), path="roku/components/Home.brs", lines=20, created="2026-07-01",
             ref="b", user="User", body=""):
        pr = {"number": 7, "state": "open", "updated_at": "2020-01-01T00:00:00Z", "created_at": created, "body": body,
              "user": {"type": user}, "head": {"sha": "abc12345", "ref": ref, "repo": {"full_name": "o/r"}},
              "base": {"ref": "main"}}
        return self.merge(scripts=self.copy / "scripts", comments=comments, more={
            "pulls/7": pr,
            "pulls/7/files": [{"filename": path, "status": "modified", "additions": lines, "deletions": 0,
                               "patch": "@@\n+x"}],
            "pulls/7/commits": [{"sha": "abc12345", "commit": {"message": message}}]})

    # MEASURES (feature): a change nobody read the skill for stays open, and the reason says who reads it and what
    # IF RED (2): hold the release; work done without the skill would reach main unread
    # SEEN RED: fleet-plugin/scripts/merge.py: `    return unread_skills(repo, pr)` -> `    return None`
    # RUN: python3 -m unittest discover -s fleet-plugin/tests -p test_merge_guard.py -k test_an_unread_skill_holds_the_merge
    def test_an_unread_skill_holds_the_merge(self):
        code, merged, out = self.pull(comments=[("Skills: roku-brightscript-app", "NONE")])
        self.assertEqual((code, merged), (1, False), out)
        self.assertIn("roku/components/Home.brs needs roku-brightscript-app, and nobody who worked on this loaded it", out)
        self.assertIn("Launch fleet:reviewer: `Review o/r#7 against these skills: ", out)
        self.assertIn("roku-brightscript-app/SKILL.md", out)

    # MEASURES (feature): naming the skill on a commit, the description, or an insider's comment lets it merge
    # IF RED (1): fix at once; reviewed work could never merge
    # SEEN RED: fleet-plugin/scripts/merge.py: `    missing = [n for n in needed if not router.met(n[0], loaded)]` -> `    missing = needed`
    # RUN: python3 -m unittest discover -s fleet-plugin/tests -p test_merge_guard.py -k test_a_skills_line_lets_it_merge
    def test_a_skills_line_lets_it_merge(self):
        for given in (dict(message="Focus fix\n\nSkills: app-tv:roku-brightscript-app"),
                      dict(comments=[("Reviewed.\nSkills: roku-brightscript-app", "OWNER")]),
                      dict(body="Skills: roku-brightscript-app")):
            self.assertEqual(self.pull(**given)[:2], (0, True), given)
        folder = self.state / "skills"
        folder.mkdir()
        (folder / "commits.jsonl").write_text(json.dumps({"head": "abc12345", "skills": ["roku-brightscript-app"]}))
        self.assertEqual(self.pull()[:2], (0, True))

    # MEASURES (function): older work, a bot's, the fleet's sync, a small change, and a broken table are not held
    # IF RED (2): fix before release; open work would be stopped by a rule made after it
    # SEEN RED: fleet-plugin/scripts/merge.py: `(pr.get("created_at") or "") < since or ` -> ``
    # RUN: python3 -m unittest discover -s fleet-plugin/tests -p test_merge_guard.py -k test_what_the_check_leaves_alone
    def test_what_the_check_leaves_alone(self):
        for given in (dict(created="2026-05-31"), dict(user="Bot"), dict(ref="fleet/template-sync"), dict(lines=4),
                      dict(path="notes.txt")):
            self.assertEqual(self.pull(**given)[:2], (0, True), given)
        self.assertEqual(self.pull()[:2], (1, False))
        (self.copy / "routes.json").write_text("{broken")
        code, merged, out = self.pull()
        self.assertEqual((code, merged), (0, True), out)
        self.assertIn("The skills check was skipped", out)


class Variables(Case):
    # MEASURES (function): a merge by its REST address is seen when the number is in a variable
    # IF RED (2): hold; a pull request could be merged before its checks finish
    # SEEN RED: fleet-plugin/scripts/commit_guard.py: `if filling else kept` -> `if True else kept`
    # RUN: python3 -m unittest discover -s fleet-plugin/tests -p test_merge_guard.py -k test_a_variable_holding_a_path_does_not_hide_a_merge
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
