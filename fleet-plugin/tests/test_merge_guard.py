"""The merge guard, fed the hook's own input, and merge.py against a made-up gh."""
import base64
import contextlib
import hashlib
import datetime as dt
import io
import json
import os
import shutil
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock

from helpers import PLUGIN, Case, decision

sys.path.insert(0, str(PLUGIN / "scripts"))
import merge  # noqa: E402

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


# A quote inside $( ) inside quotes: bash reads it, and `shlex` cannot pair it.
NESTED = """echo "$(printf '%s' "it's")\""""


class Guard(Case):
    def reason(self, command):
        return decision(self.script("merge_guard.py", {"tool_input": {"command": command}}))[0]

    # MEASURES (function): a session cannot merge without the checks being read, however it words the command
    # IF RED (2): hold the plugin release; a failing pull request can reach main again
    # SEEN RED: fleet-plugin/scripts/merge_guard.py: `    if any(merges(words) for reading in readings for words in reading if words):` -> `    if False:`
    # RUN: python3 -m unittest discover -s fleet-plugin/tests -p test_merge_guard.py -k test_every_way_of_merging_is_denied
    def test_every_way_of_merging_is_denied(self):
        for command in ("gh pr merge 19 --squash --delete-branch 2>&1 | tail -3",
                        "cd app; gh pr checks 19; gh pr merge 19", "gh -R o/r pr merge 1 --auto",
                        "timeout 60 gh pr merge 1", "x=$(gh pr merge 1)",
                        "gh api repos/o/r/pulls/4/merge -X PUT", "gh api -f merge_method=squash repos/o/r/pulls/4/merge"):
            self.assertIn("merge.py", self.reason(command) or "", command)

    # MEASURES (function): a merge named through a variable, or beside quoting the guard cannot follow, is refused
    # IF RED (2): hold the plugin release; a failing pull request can reach main
    # SEEN RED: fleet-plugin/scripts/merge_guard.py: `commands(command, session_env(command)))` -> `[])`
    # RUN: python3 -m unittest discover -s fleet-plugin/tests -p test_merge_guard.py -k test_a_variable_or_hard_quoting_does_not_hide_a_merge
    def test_a_variable_or_hard_quoting_does_not_hide_a_merge(self):
        for command in ("G=gh; $G pr merge 19", "m=merge; gh pr $m 19", f"{NESTED}; gh pr merge 19 --squash",
                        'gh pr merge 19\necho "never closed'):
            self.assertIn("merge.py", self.reason(command) or "", command)
        self.assertEqual(self.errors(), "", "the guard crashed")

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
            "pulls/7/files": [], "pulls/7/commits": [],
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

    BARE = "## 083 - X\n\n**Decision.** Do it.\n"
    SONNET = "x\n\nCo-Authored-By: Claude Sonnet 5 <a@b>"
    OPUS = "x\n\nCo-Authored-By: Claude Opus 5.6 <a@b>"

    def decide(self, head, message=SONNET, before="", patch=None, when="2027-01-01T18:00:00Z", name="DECISIONS.md",
               then=None):
        """(merged, what was said) for a pull request that takes a decision record from `before` to `head`.
        then: the record as its one commit left it, when something changed it since."""
        pack = lambda text: {"content": base64.b64encode(text.encode()).decode()}
        added = patch if patch is not None else "@@\n" + "".join(f"+{l}\n" for l in head.splitlines())
        by = {"date": when}
        more = {"pulls/7/files": [{"filename": name, "status": "modified", "patch": added}],
                f"contents/{name}?ref=main": pack(before), f"contents/{name}?ref=abc12345": pack(head),
                f"contents/{name}?ref=c1": pack(head if then is None else then),
                "pulls/7/commits": [{"sha": "c1", "commit": {"message": message, "author": by, "committer": by}}],
                "commits/c1": {"files": [{"filename": name, "patch": added}]}}
        _, merged, out = self.merge(more=more)
        return merged, out

    # MEASURES (function): a decision nobody who designs has read is not merged; the owner's words or a designer's commit let it
    # IF RED (2): fix before merging; design decisions would be written by a building model unread
    # SEEN RED: fleet-plugin/scripts/merge.py: `left = [what for what, path, lines, _, _ in unquoted` -> `left = [] and [what for what, path, lines, _, _ in unquoted`
    def test_a_decision_needs_an_author_who_designs(self):
        merged, out = self.decide(self.BARE)
        self.assertFalse(merged, out)
        self.assertIn("entry 083", out)
        self.assertTrue(self.decide(self.BARE, self.OPUS)[0])
        for said in ('**Why**: the owner, January 1, 2027: "always choose the right model"\n',
                     '"always choose the right model," the owner, 2027-01-01.\n'):
            self.assertTrue(self.decide(self.BARE + said)[0], said)

    # MEASURES (function): any quotation beside the word owner, or a designer's work elsewhere, is not a reading
    # IF RED (2): fix before merging; the check would pass almost any entry
    # SEEN RED: fleet-plugin/scripts/merge.py: `re.search(r"\bowner\b", side, re.I) and DATE.search(side) for side in around` -> `DATE.search(flat) for side in around`
    def test_a_quotation_counts_only_when_it_is_the_owners(self):
        filler = "The build takes a long time on this Mac, and more words follow here to keep them apart. " * 3
        loose = self.BARE + f'Decided January 1, 2027. The error was "could not find the file". {filler}The owner is busy.\n'
        self.assertFalse(self.decide(loose)[0])
        merged, out = self.decide(self.BARE, self.OPUS, patch="@@\n+A typo mended in entry 002.\n")
        self.assertFalse(merged, out)

    # MEASURES (function): other heading forms and rewritten entries are read; a mended typo and a move are not
    # IF RED (2): fix before merging; a decision could be changed or added without anyone who designs seeing it
    # SEEN RED: fleet-plugin/scripts/merge.py: `if before is None or rewritten(before, text):` -> `if before is None:`
    def test_rewritten_and_differently_headed_entries_are_read(self):
        for head in ("### 083: X\n\nDo it.\n", "## Decision 083\n\nDo it.\n"):
            self.assertIn("entry 083", self.decide(head)[1], head)
        old = "## 050 - X\n\nA guard asks before a device is touched, and it says which one is meant by name.\n"
        new = "## 050 - X\n\nNothing asks anything before a device is touched, so any session may drive any of them now.\n"
        merged, out = self.decide(new, before=old)
        self.assertFalse(merged, out)
        self.assertIn("entry 050", out)
        self.assertTrue(self.decide(old.replace("by name", "by its name"), before=old)[0])
        self.assertTrue(self.decide(old, before=old)[0])
        self.assertTrue(self.decide("## Index\n\n### 001\u2013032 \u2014 the archive\n")[0])

    # MEASURES (function): a decision is read however its heading is written, and a range of numbers is still an index
    # IF RED (2): fix before merging; an entry headed `## D-082` would be merged unread
    # SEEN RED: fleet-plugin/scripts/merge.py: `(?:(?:Decision|ADR|DEC|D|No\.?)[ \t-]*)?[\[(#]{0,2}(\d{1,4})` -> `(?:(?:Decision|ADR)[ \t-]*)?(\d{1,4})`
    def test_every_form_of_heading_is_an_entry(self):
        for head in ("## D-083", "## #083", "## [083]", "## 083 - 10-foot rows", "## 083 - 10 rows on a screen"):
            merged, out = self.decide(f"{head}\n\nDo it.\n")
            self.assertFalse(merged, head)
            self.assertIn("entry 083", out, head)
        for index in ("### 001 - 032 - the archive\n\nx\n", "### 001-032\n\nx\n"):
            self.assertTrue(self.decide(index)[0], index)

    # MEASURES (function): a few words that turn a decision around, or change its number, hold it; other small edits do not
    # IF RED (2): fix before merging; "asks" could become "never asks" with nobody who designs seeing it
    # SEEN RED: fleet-plugin/scripts/merge.py: `if (set(went) ^ set(came)) & TURNS or then and now and then != now:` -> `if False:`
    def test_a_small_reversal_is_held(self):
        old = "## 050 - X\n\nA guard asks before a device is touched, and it allows 3 looks in half an hour.\n"
        for a, b in (("asks", "never asks"), ("3 looks", "9 looks"), ("before", "after")):
            self.assertFalse(self.decide(old.replace(a, b), before=old)[0], b)
        for a, b in (("half an hour", "thirty minutes"), ("a device", "the device")):
            self.assertTrue(self.decide(old.replace(a, b), before=old)[0], b)

    # MEASURES (function): a plan is read wherever it is and however it is capitalized, and again when it is rewritten, not when it is ticked
    # IF RED (2): fix before merging; a builder could write or replace the plan it builds from
    # SEEN RED: fleet-plugin/scripts/merge.py: `if not before or replanned(before, text):` -> `if f.get("status") == "added":`
    def test_a_plan_is_read_when_it_is_new_or_rewritten(self):
        for name in ("docs/x-plan.md", "PLAN.md", "docs/plans/home.md"):
            merged, out = self.decide("Build the rows.\n", name=name)
            self.assertFalse(merged, name)
            self.assertIn(name, out)
        plan = "".join(f"- [ ] Step {n}: build part {n} of the screen and test it on a phone.\n" for n in range(20))
        self.assertTrue(self.decide(plan.replace("[ ] Step 1:", "[x] Step 1:") + "Done in #12.\n", before=plan, name="PLAN.md")[0])
        self.assertFalse(self.decide("".join(f"Something else altogether, number {n}, is what we do now.\n" for n in range(20)),
                                     before=plan, name="PLAN.md")[0])
        self.assertTrue(self.decide("Planets.\n", name="docs/planets.md")[0])

    # MEASURES (function): an entry rewritten after the designer committed it is not read any more
    # IF RED (2): fix before merging; a designer's heading would carry any text a builder put under it
    # SEEN RED: fleet-plugin/scripts/merge.py: `return not then or not (replanned if lines is None else rewritten)(then, text)` -> `return True`
    def test_a_rewrite_after_the_designer_is_unread(self):
        final = self.BARE + "Nothing asks anything before a device is touched, so any session may drive any of them now.\n"
        merged, out = self.decide(final, self.OPUS, then=self.BARE)
        self.assertFalse(merged, out)
        self.assertIn("as it is now", out)
        self.assertTrue(self.decide(final, self.OPUS, then=final)[0])

    # MEASURES (function): the owner's three-word answer lets a decision in, and a refusal says what the quotation lacks
    # IF RED (2): fix before merging; an answer to a question could back no decision, and nobody would be told why
    # SEEN RED: fleet-plugin/scripts/merge.py: `if agent_guard.words_in(said) < 3:` -> `if agent_guard.words_in(said) < 4:`
    def test_a_short_answer_from_the_owner_is_his_words(self):
        self.assertTrue(self.decide(self.BARE + 'The owner, January 1, 2027: "Remove it everywhere."\n')[0])
        self.assertIn("fewer than three words", self.decide(self.BARE + 'The owner, January 1, 2027: "do it"\n')[1])
        self.assertIn("no date beside it", self.decide(self.BARE + 'The owner: "remove it everywhere"\n')[1])

    # MEASURES (function): the model that ran the commit decides, whatever its co-author line says
    # IF RED (2): fix before merging; a designer's own work would be refused, or a builder's passed under an Opus session
    # SEEN RED: fleet-plugin/scripts/merge.py: `model = min(ran, key=lambda c: c[3] - c[2])[0]` -> `model = None`
    def test_the_model_that_ran_the_commit_is_believed(self):
        claude = Path(self.env.get("CLAUDE_CONFIG_DIR") or self.home / ".claude")
        folder = claude / "projects" / "p" / "s" / "subagents"
        folder.mkdir(parents=True)

        def ran(model, second):
            call = {"type": "tool_use", "id": "u1", "input": {"command": 'git commit -m "x"'}}
            (folder / "agent-a.jsonl").write_text("\n".join(json.dumps(row) for row in (
                {"timestamp": f"2027-01-01T18:00:0{second}Z", "message": {"model": model, "content": [call]}},
                {"timestamp": "2027-01-01T18:00:05Z",
                 "message": {"content": [{"type": "tool_result", "tool_use_id": "u1", "content": ""}]}})) + "\n")

        ran("claude-opus-5-6", 0)
        when = "2027-01-01T18:00:01Z"
        merged, out = self.decide(self.BARE, self.SONNET, when=when)
        self.assertTrue(merged, out)
        ran("claude-sonnet-5-6", 0)
        self.assertFalse(self.decide(self.BARE, self.OPUS, when=when)[0])

    # MEASURES (function): a failed, unfinished, not yet started, or held pull request stays open, and the reason is said
    # IF RED (1): pull the plugin release; broken code reaches main through the tool meant to stop it
    # SEEN RED: fleet-plugin/scripts/merge.py: `why = waiting(repo, pr, dt.datetime.now(dt.timezone.utc), a.fixes, older)` -> `why = None`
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


class Pillow(unittest.TestCase):
    """The before-and-after step reads pictures, and the system's Python has nothing that can."""

    def setUp(self):
        self.home = Path(tempfile.mkdtemp())
        self.addCleanup(shutil.rmtree, self.home, True)

    # MEASURES (function): merge.py started by a Python without Pillow runs again under the screen tools' own Python
    # IF RED (2): fix it; a pull request that changes a screen cannot be merged with the plain command
    # SEEN RED: fleet-plugin/scripts/merge.py: `        if store.venv().is_file() and not os.environ.get("SHOTS_IN_VENV"):` -> `        if False:`
    def test_it_runs_again_under_the_screen_tools_python(self):
        python = self.home / "venv" / "bin" / "python"
        python.parent.mkdir(parents=True)
        python.write_text('#!/bin/sh\necho "again: $*"\n')
        python.chmod(0o755)
        merge_py = Path(__file__).resolve().parents[1] / "scripts" / "merge.py"
        bare = ("import runpy, sys; sys.modules['PIL'] = None; "
                "sys.argv = [sys.argv[1], '--help']; runpy.run_path(sys.argv[0], run_name='__main__')")
        env = {k: v for k, v in os.environ.items() if k != "SHOTS_IN_VENV"}
        done = subprocess.run([sys.executable, "-c", bare, str(merge_py)], capture_output=True, text=True, timeout=60,
                              env={**env, "SHOTS_HOME": str(self.home)})
        self.assertEqual(done.stdout, f"again: {merge_py} --help\n", done.stderr)

    # MEASURES (function): with no such Python either, the person is told what is missing and the one command that adds it
    # IF RED (2): fix it; the merge ends in a stack trace that names no remedy
    # SEEN RED: fleet-plugin/scripts/merge.py: `            f"python3 {Path(__file__).resolve().parent / 'shots.py'} setup")` -> `            "")`
    def test_what_is_missing_is_said(self):
        said = io.StringIO()
        missing = ModuleNotFoundError("No module named 'PIL'", name="PIL")
        pull = {"state": "open", "head": {"sha": "a"}}
        with mock.patch.object(merge, "gh", lambda *a, **k: pull), mock.patch.object(merge, "waiting", side_effect=missing), \
                contextlib.redirect_stdout(said):
            code = merge.main(["5", "-R", "someone/app"])
        self.assertEqual(code, 1)
        self.assertIn("Pillow is missing", said.getvalue())
        self.assertIn("shots.py setup", said.getvalue())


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
        shutil.copy(PLUGIN / "routes.json", copy)
        self.copy = copy
        self.has("roku-brightscript-app")
        self.env["CLAUDE_CONFIG_DIR"] = str(self.tmp / "claude")

    def has(self, *skills):
        for skill in skills:
            folder = self.tmp / "claude" / "skills" / skill
            folder.mkdir(parents=True)
            (folder / "SKILL.md").write_text("x")

    def pull(self, message="Focus fix", comments=(), path="roku/source/Home.brs", lines=20, created="2026-07-01",
             ref="b", user="User", body="", patch="@@\n" + "+x\n" * 20, more=()):
        pr = {"number": 7, "state": "open", "updated_at": "2020-01-01T00:00:00Z", "created_at": created, "body": body,
              "user": {"type": user}, "head": {"sha": "abc12345", "ref": ref, "repo": {"full_name": "o/r"}},
              "base": {"ref": "main"}}
        when = {"date": "2026-07-01T12:00:00Z"}
        return self.merge(scripts=self.copy / "scripts", comments=comments, more={
            "pulls/7": pr,
            "pulls/7/files": [{"filename": path, "status": "modified", "additions": lines, "deletions": 0,
                               "patch": patch}],
            "pulls/7/commits": [{"sha": "abc12345", "commit": {"message": message, "author": when, "committer": when}}],
            "commits/abc12345": {"commit": {"author": when}}, **dict(more)})

    # MEASURES (feature): a change nobody read the skill for stays open, whenever it was opened, and the reason says who reads it and what
    # IF RED (2): hold the release; work done without the skill would reach main unread
    # SEEN RED: fleet-plugin/scripts/merge.py: `return undesigned(repo, pr) or unread_skills(repo, pr, older)` -> `return undesigned(repo, pr)`
    # RUN: python3 -m unittest discover -s fleet-plugin/tests -p test_merge_guard.py -k test_an_unread_skill_holds_the_merge
    def test_an_unread_skill_holds_the_merge(self):
        for created in ("2020-01-01", "2026-07-01"):
            code, merged, out = self.pull(comments=[("Skills: roku-brightscript-app", "NONE")], created=created)
            self.assertEqual((code, merged), (1, False), out)
            self.assertIn("roku/source/Home.brs needs roku-brightscript-app, and nobody who worked on this loaded it", out)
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

    # MEASURES (function): a bot's change, the fleet's sync, a small change, and a broken table are not held
    # IF RED (2): fix before release; work that needs no skill would be stopped
    # SEEN RED: fleet-plugin/scripts/merge.py: `(pr.get("user") or {}).get("type") == "Bot"` -> `False`
    # RUN: python3 -m unittest discover -s fleet-plugin/tests -p test_merge_guard.py -k test_what_the_check_leaves_alone
    def test_what_the_check_leaves_alone(self):
        for given in (dict(user="Bot"), dict(ref="fleet/template-sync"), dict(lines=4), dict(path="notes.txt")):
            self.assertEqual(self.pull(**given)[:2], (0, True), given)
        self.assertEqual(self.pull()[:2], (1, False))
        (self.copy / "routes.json").write_text("{broken")
        code, merged, out = self.pull()
        self.assertEqual((code, merged), (0, True), out)
        self.assertIn("The skills check was skipped", out)

    # MEASURES (function): the owner's guards-off file turns this check off as well, and the merge says so
    # IF RED (2): fix before release; the owner's one switch would leave a check on
    # SEEN RED: fleet-plugin/scripts/merge.py: `    if common.guards_off():` -> `    if False:`
    # RUN: python3 -m unittest discover -s fleet-plugin/tests -p test_merge_guard.py -k test_guards_off_reaches_the_merge
    def test_guards_off_reaches_the_merge(self):
        (self.state / "guards-off").touch()
        code, merged, out = self.pull()
        self.assertEqual((code, merged), (0, True), out)
        self.assertIn("the owner turned the fleet guards off", out)


DESIGN = "mobile-first-density-design"
BOX = "@@\n+  row.append(el('input', { value: link }));\n"
HOUR = 3600
COMMITTED = dt.datetime(2026, 7, 1, 12, tzinfo=dt.timezone.utc).timestamp()


class ScreensSeen(SkillsRead):
    test_an_unread_skill_holds_the_merge = test_a_skills_line_lets_it_merge = None
    test_what_the_check_leaves_alone = test_guards_off_reaches_the_merge = None

    def setUp(self):
        super().setUp()
        self.has(DESIGN, "make-it-look-like-itself")
        (self.state / "screens").mkdir()
        self.code({"js/read.js": "x"}, "main0")
        self.code({"js/read.js": "y"}, "abc12345")

    def code(self, files, name):
        """A commit of the app in the folder that merge.py runs in, under the name that gh gives it."""
        run = lambda *args: subprocess.run(["git", "-c", "user.name=t", "-c", "user.email=t@t", *args], cwd=self.tmp, env=self.env, check=True, capture_output=True)
        if not (self.tmp / ".git").exists():
            run("init", "-q")
            run("remote", "add", "origin", "https://github.com/o/r.git")
        for path, text in files.items():
            (self.tmp / path).parent.mkdir(parents=True, exist_ok=True)
            (self.tmp / path).write_text(text)
            run("add", path)
        run("commit", "-q", "--allow-empty", "-m", name)
        run("tag", "-f", name)

    RECORD = """## Sing

Files: js/read.js
From: open
For: pick a song and sing it with other people

| Element | Who | Came to | How often | Owner |
| --- | --- | --- | --- | --- |
| Today's song | someone with a few minutes | sing something without choosing | most visits | |
| Songs | someone with a group in mind | pick something that four friends can sing | many visits | |
| The code, and Join | someone a friend invited | sing with a friend who invited them | rarely | %s |
"""

    def record(self, wrote=((DESIGN,), "builder", -2), opened=((DESIGN,), "judge", -1), branch="b", kind="fleet:test-judge",
               about=("o/r#7",), more=(), sha={}):
        """wrote and opened: (skills, agent, hours from the commit). opened's hour is when the picture was made."""
        folder = self.state / "screens"
        for name in ("wrote", "opened"):
            (folder / f"{name}.jsonl").unlink(missing_ok=True)
        if wrote:
            (folder / "wrote.jsonl").write_text(json.dumps({
                "at": COMMITTED + wrote[2] * HOUR, "session": "s", "agent": wrote[1], "repo": "o/r", "branch": branch,
                "path": "js/read.js", "skills": list(wrote[0])}) + "\n")
        if opened:
            (folder / "opened.jsonl").write_text("".join(json.dumps({
                "at": COMMITTED + HOUR, "session": "s", "agent": opened[1], "type": kind, "path": path, "sha": sha.get(path, "pic"),
                "made": COMMITTED + opened[2] * HOUR, "skills": list(opened[0]), "about": list(about)}) + "\n"
                for path in ("/tmp/shots/read.png", *more)))

    def table(self, picture="read.png", verdict="Pass", at="abc12345", file="js/read.js", who="OWNER"):
        return (f"Screens at {at}\n\n| Screen | Files | Picture | Verdict |\n| --- | --- | --- | --- |\n"
                f"| Sing, phone | `{file}` | {picture} | {verdict} |", who)

    def screen(self, comments=None, patch=BOX, lines=1, path="js/read.js", record=None, more=(), **rest):
        comments = [self.table()] if comments is None else comments
        text = (self.RECORD % "" if record is None else record).replace("Files: js/read.js", f"Files: {path}")
        more = {"compare/main...abc12345": {"merge_base_commit": {"sha": "main0"}}, **{f"contents/{f}?ref=main": {"content": ""} for f in ("docs/SCREENS.md", "manifest.json", "index.html")},
                "contents/docs/SCREENS.md?ref=abc12345": {"content": base64.b64encode(text.encode()).decode()}, **dict(more)}
        return self.pull(message=f"Box\n\nSkills: {DESIGN}", path=path, patch=patch, lines=lines, comments=comments, more=more, **rest)

    # MEASURES (feature): a changed screen needs its section and a full row for each thing, and no model is asked about the record
    # IF RED (2): hold the release; the purpose could be skipped by not writing it down
    # SEEN RED: fleet-plugin/scripts/purpose.py: `said += gaps(section) or` -> `said +=`
    # RUN: python3 -m unittest discover -s fleet-plugin/tests -p test_merge_guard.py -k test_a_screen_says_what_it_is_for
    def test_a_screen_says_what_it_is_for(self):
        self.record()
        for given, said in (("", "docs/SCREENS.md has no section `Sing` whose Files name js/read.js"),
                            (self.RECORD.replace("someone a friend invited", "") % "", "The code, and Join does not say who"),
                            (self.RECORD.replace("| many visits", "| often") % "", "Songs: How often is one of"),
                            (self.RECORD.replace("| rarely", "| most visits") % "", "is used more often than the row above it")):
            code, merged, out = self.screen(record=given)
            self.assertEqual((code, merged), (1, False), out)
            self.assertIn(said, out)
        self.assertEqual(self.screen()[:2], (0, True))

    # MEASURES (function): a goal that readers failed, and that was then reworded, holds the merge until it passes, or a change to the section has merged
    # IF RED (3): stop the release; an easier question would pass a button nobody finds
    # SEEN RED: fleet-plugin/scripts/purpose.py: `or [why for why in [changed(repo, branch, record, section, main_record)] if why]` -> `or []`
    # RUN: python3 -m unittest discover -s fleet-plugin/tests -p test_merge_guard.py -k test_an_easier_goal_does_not_merge
    def test_an_easier_goal_does_not_merge(self):
        self.record()
        was = {"repo": "o/r", "branch": "b", "screen": "sing", "names": ["sing"], "files": ["js/read.js"], "device": "a phone", "from": "open", "base": "",
               "all": {"The code, and Join": "sing along tonight"}, "lost": {"The code, and Join": "sing along tonight"}, "won": [], "clean": False}
        for more, holds in (({}, True), ({"screen": "song", "names": ["song"]}, True), ({"screen": "song", "names": ["song"], "files": ["js/map.js"]}, False),
                            ({"from": "Library", "lost": {}}, True), ({"base": ["another", "open"]}, False)):
            (self.state / "screens" / "read.jsonl").write_text(json.dumps({**was, **more}) + "\n")
            code, merged, out = self.screen()
            self.assertEqual((merged, "then changed" in out), (not holds, holds), out)

    # MEASURES (function): a ruling outlasts the session it was typed in, and a made-up one cannot reach main ahead of the screen it would excuse
    # IF RED (3): stop the release; a ruling would lapse in a month, or a change to the record alone would plant one
    # SEEN RED: fleet-plugin/scripts/merge.py: `if any(f["filename"] == purpose.RECORD for f in changed):` -> `if False:`
    # RUN: python3 -m unittest discover -s fleet-plugin/tests -p test_merge_guard.py -k test_a_ruling_lasts_and_cannot_be_planted
    def test_a_ruling_lasts_and_cannot_be_planted(self):
        self.record()
        ruling = self.RECORD % 'December 26, 2026: "Keep the code box first"'
        file = lambda text: {"content": base64.b64encode(text.encode()).decode()}
        self.assertEqual(self.screen(record=ruling, more={"contents/docs/SCREENS.md?ref=main": file(ruling)})[:2], (0, True))
        code, merged, out = self.pull(path="docs/SCREENS.md", more={"contents/docs/SCREENS.md?ref=abc12345": file(ruling),
                                                                    "contents/docs/SCREENS.md?ref=main": file(self.RECORD % "")})
        self.assertEqual((code, merged), (1, False), out)
        self.assertIn("gives the owner's ruling on Sing, The code, and Join, and it is not one", out)

    # MEASURES (feature): one unstyled box added to a page does not merge until someone other than its builder has opened a picture of it
    # IF RED (3): stop the release; a default-styled control reaches people again with nobody having looked
    # SEEN RED: fleet-plugin/scripts/merge.py: `return unseen_screens(repo, pr, router, files, commits, comments, older) if files else None` -> `return None`
    # RUN: python3 -m unittest discover -s fleet-plugin/tests -p test_merge_guard.py -k test_a_screen_waits_until_it_is_looked_at
    def test_a_screen_waits_until_it_is_looked_at(self):
        self.record(opened=None)
        code, merged, out = self.screen(comments=[])
        self.assertEqual((code, merged), (1, False), out)
        self.assertIn("its screens have not been looked at. js/read.js (no row names it)", out)
        self.assertIn("`Grade the screens of o/r#7 at abc12345`", out)
        self.record()
        self.assertEqual(self.screen()[:2], (0, True))

    # MEASURES (function): a table that says a picture was seen counts only when the record shows a fit reader opened a fresh one
    # IF RED (3): stop the release; the claim alone would pass, which is how an ungraded audit was called done
    # SEEN RED: fleet-plugin/scripts/screens.py: `                seen = [r for r in seen if keep(r)]` -> `                seen = seen or [1]`
    # RUN: python3 -m unittest discover -s fleet-plugin/tests -p test_merge_guard.py -k test_a_claim_is_checked_against_the_record
    def test_a_claim_is_checked_against_the_record(self):
        for given, said in ((dict(opened=None), "no agent on this computer opened read.png"),
                            (dict(opened=((DESIGN,), "builder", -1)), "only the agent that built it opened read.png"),
                            (dict(kind="fork"), "only the agent that built it opened read.png"),
                            (dict(opened=(("web-platform-patterns",), "judge", -1)), f"had not loaded {DESIGN}"),
                            (dict(opened=((DESIGN,), "judge", -3)), "read.png is older than the change"),
                            (dict(wrote=None, opened=((DESIGN,), "judge", -1)), "read.png is older than the change")):
            self.record(**given)
            code, merged, out = self.screen()
            self.assertEqual((code, merged), (1, False), out)
            self.assertIn(said, out)

    # MEASURES (function): when one file draws two screens, both rows count: a finding on either holds, in one table or across two
    # IF RED (3): stop the release; the second screen's fault would merge behind the first one's Pass
    # SEEN RED: fleet-plugin/scripts/screens.py: `        for at, row in current if path not in wrong else ():` -> `        for at, row in current[:1] if path not in wrong else ():`
    # RUN: python3 -m unittest discover -s fleet-plugin/tests -p test_merge_guard.py -k test_every_row_of_a_file_counts
    def test_every_row_of_a_file_counts(self):
        self.record()
        home = "| Sing, home | `js/read.js` | read.png | Pass |"
        head = self.table()[0].split("| Sing")[0]
        both = (f"{head}{home}\n| Sing, join | `js/read.js` | read.png | Finding: nobody can tell what it is |", "OWNER")
        again = (f"{head}{home}", "OWNER")
        for comments in ([both], [both, again]):
            code, merged, out = self.screen(comments=comments)
            self.assertEqual((code, merged), (1, False), out)
            self.assertIn("Sing, join: the reviewer's finding (Finding: nobody can tell what it is) is on a picture that is none of this", out)
        fixed = (f"{head}| Sing, join | `js/read.js` | read.png | Pass |", "OWNER")
        self.assertEqual(self.screen(comments=[both, fixed])[:2], (0, True))
        old = (both[0].replace("abc12345", "99999999"), "OWNER")
        blobs = {"contents/js/read.js?ref=99999999": {"sha": "zero"}, "contents/js/read.js?ref=abc12345": {"sha": "one"}}
        self.assertIn("Sing, join had a finding at 99999999, and no row of that name has judged it since",
                      self.screen(comments=[old, again], more=blobs)[2])
        self.assertEqual(self.screen(comments=[old, (f"{again[0]}\n| Sing, join | `js/read.js` | read.png | Pass |", "OWNER")], more=blobs)[:2], (0, True))

    # MEASURES (function): work done on another branch and merged locally is still its builder's: no skill holds it, and their own look is not another's
    # IF RED (3): stop the release; building in a worktree would walk past both rules
    # SEEN RED: fleet-plugin/scripts/screens.py: `and (row.get("branch") == head or row["at"] >= start)):` -> `and row.get("branch") == head):`
    # RUN: python3 -m unittest discover -s fleet-plugin/tests -p test_merge_guard.py -k test_work_from_another_branch_counts
    def test_work_from_another_branch_counts(self):
        self.record(wrote=(("web-platform-patterns",), "builder", -2), branch="worktree-box")
        self.assertIn("whoever last changed it had no design skill loaded", self.screen()[2])
        self.record(opened=((DESIGN,), "builder", -1), branch="worktree-box")
        self.assertIn("only the agent that built it opened read.png", self.screen()[2])
        self.record(branch="worktree-box")
        self.assertEqual(self.screen()[:2], (0, True))
        self.record(wrote=(("web-platform-patterns",), "builder", -72), branch="long-ago")      # another piece of work
        self.assertEqual(self.screen(comments=[self.table()])[2].count("no design skill loaded"), 0)

    # MEASURES (function): a picture another app's reader opened under the same name does not count here
    # IF RED (3): stop the release; any home.png opened anywhere would pass every app's home screen
    # SEEN RED: fleet-plugin/scripts/screens.py: `lambda r: this.lower() in r.get("about", [])` -> `lambda r: True`
    # RUN: python3 -m unittest discover -s fleet-plugin/tests -p test_merge_guard.py -k test_a_picture_from_other_work_does_not_count
    def test_a_picture_from_other_work_does_not_count(self):
        for about in ((), ("o/other#7",), ("o/r#70",)):
            self.record(about=about)
            code, merged, out = self.screen()
            self.assertEqual((code, merged), (1, False), out)
            self.assertIn("whoever opened read.png was not sent to o/r#7", out)

    # MEASURES (function): a row that names two pictures needs both opened, and one name for two pictures needs more of the path
    # IF RED (2): hold the release; one opened picture would stand for every size and theme in the row
    # SEEN RED: fleet-plugin/scripts/screens.py: `every = row["pictures"]` -> `every = row["pictures"][:1]`
    # RUN: python3 -m unittest discover -s fleet-plugin/tests -p test_merge_guard.py -k test_every_picture_in_a_row_is_opened
    def test_every_picture_in_a_row_is_opened(self):
        self.record()
        both = [self.table(picture="read.png, read-dark.png")]
        code, merged, out = self.screen(comments=both)
        self.assertEqual((code, merged), (1, False), out)
        self.assertIn("no agent on this computer opened read-dark.png", out)
        self.record(more=["/tmp/shots/read-dark.png"])
        self.assertEqual(self.screen(comments=both)[:2], (0, True))
        self.record(more=["/tmp/wide/read.png"], sha={"/tmp/wide/read.png": "other"})
        self.assertIn("more than one opened picture is called read.png", self.screen()[2])
        self.assertEqual(self.screen(comments=[self.table(picture="shots/read.png")])[:2], (0, True))

    # MEASURES (function): two files of one name do not hold a merge when the row's screen names the folder of one, or they are one picture
    # IF RED (1): fix it; a graded pull request is refused until somebody types a longer path
    # SEEN RED: fleet-plugin/scripts/screens.py: `    seen = named or seen` -> `    pass`
    # SEEN RED: fleet-plugin/scripts/screens.py: `    return [r for r in seen if "before" not in Path(r["path"]).parts] or seen` -> `    return seen`
    # SEEN RED: fleet-plugin/scripts/screens.py: `            if len({r.get("sha") or r["path"] for r in seen}) > 1:` -> `            if len({r["path"] for r in seen}) > 1:`
    # RUN: python3 -m unittest discover -s fleet-plugin/tests -p test_merge_guard.py -k test_the_row_says_which_picture
    def test_the_row_says_which_picture(self):
        for other, sha in (("/tmp/Other-1/read.png", "other"), ("/tmp/Sing-1/before/read.png", "other"), ("/tmp/copy/read.png", "pic")):
            self.record(more=["/tmp/Sing-1/read.png", other], sha={other: sha})
            opened = self.state / "screens" / "opened.jsonl"
            opened.write_text("".join(line for line in opened.read_text().splitlines(True) if '"/tmp/shots/read.png"' not in line))
            self.assertEqual(self.screen()[:2], (0, True), other)

    # MEASURES (function): a picture written again after the grader opened it does not count as looked at
    # IF RED (2): hold the release; the grade is of an old picture, and the new one was never seen
    # SEEN RED: fleet-plugin/scripts/screens.py: `        return not row.get("sha") or hashlib.sha256(Path(row["path"]).read_bytes()).hexdigest() == row["sha"]` -> `        return True`
    # RUN: python3 -m unittest discover -s fleet-plugin/tests -p test_merge_guard.py -k test_a_rewritten_picture_does_not_count
    def test_a_rewritten_picture_does_not_count(self):
        picture = self.tmp / "read.png"
        picture.write_bytes(b"what the grader saw")
        self.record(more=[str(picture)], sha={str(picture): hashlib.sha256(picture.read_bytes()).hexdigest()})
        opened = self.state / "screens" / "opened.jsonl"
        opened.write_text("".join(line for line in opened.read_text().splitlines(True) if '"/tmp/shots/read.png"' not in line))
        self.assertEqual(self.screen()[:2], (0, True))
        picture.write_bytes(b"written over it")
        self.assertIn("written again after it was opened", self.screen()[2])

    # MEASURES (function): a finding, an unseen screen, a missing verdict, and a stranger's table hold the merge; a problem that can wait does not
    # IF RED (2): hold the release; a screen with a known fault would merge
    # SEEN RED: fleet-plugin/scripts/screens.py: `findings.append((row["screen"], row["note"][:300], seen[-1].get("sha")))` -> `pass`
    # RUN: python3 -m unittest discover -s fleet-plugin/tests -p test_merge_guard.py -k test_what_the_table_says_counts
    def test_what_the_table_says_counts(self):
        self.record()
        for table, said in ((self.table(verdict="Finding: the box has no style"), "the reviewer's finding (Finding: the box has no style)"),
                            (self.table(picture="not seen", verdict="no picture"), "js/read.js (Sing, phone: not seen)"),
                            (self.table(verdict="Looks fine"), "its row has no verdict"),
                            (self.table(who="NONE"), "no row names it"), (self.table(file="js/other.js"), "no row names it")):
            code, merged, out = self.screen(comments=[table])
            self.assertEqual((code, merged), (1, False), out)
            self.assertIn(said, out)
        self.assertEqual(self.screen(comments=[self.table(verdict="Later: the label could be shorter")])[:2], (0, True))

    # MEASURES (function): a look at an earlier commit still counts while the screen's file is the same, and not after it changes
    # IF RED (2): fix before release; an old look would pass new work, or every push would ask for a new one
    # SEEN RED: fleet-plugin/scripts/screens.py: `sha.startswith(at) or blob(path, at) == blob(path, sha)` -> `True`
    # RUN: python3 -m unittest discover -s fleet-plugin/tests -p test_merge_guard.py -k test_an_earlier_look_counts_until_the_file_changes
    def test_an_earlier_look_counts_until_the_file_changes(self):
        self.record()
        for before, held in (("one", False), ("two", True)):
            code, merged, out = self.screen(comments=[self.table(at="99999999")], more={
                "contents/js/read.js?ref=99999999": {"sha": before}, "contents/js/read.js?ref=abc12345": {"sha": "one"}})
            self.assertEqual(merged, not held, out)
            self.assertIn("it changed after 99999999" if held else "Merged", out)

    def history(self, *commits, texts=(), base=None):
        """gh's answers for a pull request of these commits: (sha, parents, hours from the last commit, files), oldest first."""
        when = lambda hours: {"date": dt.datetime.fromtimestamp(COMMITTED + hours * HOUR, dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")}
        one = lambda sha, parents, hours: {"sha": sha, "parents": [{"sha": p} for p in parents],
                                           "commit": {"message": f"Box\n\nSkills: {DESIGN}", "author": when(hours), "committer": when(hours)}}
        return {"pulls/7/commits": [one(*c[:3]) for c in commits],
                **{f"commits/{c[0]}": {**one(*c[:3]), "files": [{"filename": f} for f in c[3]]} for c in commits},
                **{f"compare/{c[1][0]}...{c[1][1]}": {"merge_base_commit": {"sha": base}} for c in commits if len(c[1]) > 1},
                **{f"contents/js/read.js?ref={sha}": {"sha": text, "encoding": "base64", "content": base64.b64encode(text.encode()).decode()}
                   for sha, text in dict(texts).items()}}

    # MEASURES (function): a write logged after the last commit that changed the file is not in the pull request: it makes no picture old and nobody a builder
    # IF RED (3): stop the release; a screen would need a new picture for a file that did not change
    # SEEN RED: fleet-plugin/scripts/screens.py: `row["at"] <= until[row["path"]]` -> `row["at"] <= now`
    # RUN: python3 -m unittest discover -s fleet-plugin/tests -p test_merge_guard.py -k test_a_write_that_was_not_committed_does_not_count
    def test_a_write_that_was_not_committed_does_not_count(self):
        for last, merges in ((["docs/SCREENS.md"], True), (["docs/SCREENS.md", "js/read.js"], False)):
            for writer, made in (("judge", -2), ("builder", -2)):
                self.record(wrote=((DESIGN,), writer, -1), opened=((DESIGN,), "judge", made))
                code, merged, out = self.screen(more=self.history(("99999999", ["0a"], -4, ["js/read.js"]), ("abc12345", ["99999999"], 0, last)))
                self.assertEqual(merged, merges, out)
                self.assertIn("Merged" if merges else "only the agent that built it" if writer == "judge" else "is older than the change", out)

    # MEASURES (feature): merging the main branch into a pull request asks for no new picture, also when it changed the same file, unless someone changed
    # the file in the merge; work from any other branch does ask
    # IF RED (2): fix before release; every merge of main would ask for pictures of screens that nobody touched, or hide a change made in one
    # SEEN RED: fleet-plugin/scripts/screens.py: `or bool(changes(path, at)) and changes(path, at) == changes(path, sha))` -> `or False)`
    # SEEN RED: fleet-plugin/scripts/screens.py: `max((a for a, _ in (changes(path, at) or {}).values()), default=0) or date(at)` -> `date(at)`
    # SEEN RED: fleet-plugin/scripts/merge.py: `return done.returncode == 0 and done.stdout == text(path, sha)` -> `return True`
    # SEEN RED: fleet-plugin/scripts/merge.py: `!= 2 or sum(p in mine for p in parents[sha]) != 1:` -> `!= 2:`
    # RUN: python3 -m unittest discover -s fleet-plugin/tests -p test_merge_guard.py -k test_a_merge_of_main_asks_for_no_picture
    def test_a_merge_of_main_asks_for_no_picture(self):
        lines = [f"line {n}\n" for n in range(12)]
        base, ours, theirs = "".join(lines), "".join(["box\n", *lines]), "".join([*lines, "from main\n"])
        for result, side, at, merges in ((f"box\n{theirs}", (), "99999999", True), (f"box\n{theirs}", (), "abc12345", True),
                                         (f"{theirs}box\n", (), "99999999", False), (f"box\n{theirs}", (), "77777777", False),
                                         (f"box\n{theirs}", [("88888888", ["0a"], -5, ["js/read.js"])], "99999999", False)):
            self.record(wrote=None, opened=((DESIGN,), "judge", -2))
            code, merged, out = self.screen(comments=[self.table(at=at)], more=self.history(
                ("77777777", ["0a"], -4, ["css/a.css"]), *side, ("99999999", ["77777777"], -3, ["js/read.js"]),
                ("abc12345", ["99999999", "88888888"], 0, ["js/read.js"]), base="0a",
                texts={"0a": base, "77777777": base, "99999999": ours, "88888888": theirs, "abc12345": result}))
            self.assertEqual(merged, merges, (at, result[-20:], bool(side), out))

    # MEASURES (feature): a screen built with no design skill loaded is held, even when the commit names the skill and someone looked at it
    # IF RED (3): stop the release; a written claim would again stand in for using the skill
    # SEEN RED: fleet-plugin/scripts/screens.py: `if branches else not router.met(skill, named)` -> `if branches and False else not router.met(skill, named)`
    # RUN: python3 -m unittest discover -s fleet-plugin/tests -p test_merge_guard.py -k test_the_builder_had_a_design_skill
    def test_the_builder_had_a_design_skill(self):
        for branch in ("b", "main"):
            self.record(wrote=(("web-platform-patterns",), "builder", -2), branch=branch)
            code, merged, out = self.screen()
            self.assertEqual((code, merged), (1, False), out)
            self.assertIn("js/read.js draws a screen, and whoever last changed it had no design skill loaded", out)
        folder = self.state / "skills" / "s"
        folder.mkdir(parents=True)
        (folder / "builder.json").write_text(json.dumps({"loaded": {"frontend-design": 1}}))     # loaded since
        self.assertEqual(self.screen()[:2], (0, True))

    # MEASURES (function): notes, data, tests, a page's head, comments, and a two-line edit ask for no picture; a new control in one line does
    # IF RED (2): fix before release; ordinary changes would be refused, or a small control would slip by
    # SEEN RED: fleet-plugin/scripts/screens.py: `return out if adds or small >= 5 else {}` -> `return out`
    # RUN: python3 -m unittest discover -s fleet-plugin/tests -p test_merge_guard.py -k test_what_needs_no_picture
    def test_what_needs_no_picture(self):
        def patch(line, count=20):
            return dict(patch="@@\n" + f"+{line}\n" * count, lines=count)
        for given in (dict(path="docs/NOTES.md", **patch("words")), dict(path="catalog/shows.json", **patch("{}")),
                      dict(path="js/read.test.js", **patch("el('input')")), dict(path="tools/page.py", **patch("<button>")),
                      dict(path="index.html", **patch('<meta name="description" content="x">')),
                      dict(path="css/app.css", **patch("/* why */")), dict(path="css/app.css", **patch("a { top: 0 }", 2)),
                      dict(path="js/store.js", **patch("save(x);"))):
            code, merged, out = self.screen(comments=[], **given)
            self.assertEqual((code, merged), (0, True), (given["path"], out))
        self.assertEqual(self.pull(path="index.html", **patch('<meta name="robots" content="all">'))[:2], (0, True))
        for given in (dict(), dict(path="css/app.css", **patch("a { top: 0 }")), dict(path="design-tokens.json", **patch('"ink": 1')),
                      dict(path="windows/App/Views/Board.cs", **patch("x"))):
            self.assertEqual(self.screen(comments=[], **given)[:2], (1, False), given)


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
