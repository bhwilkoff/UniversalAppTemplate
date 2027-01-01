"""The push guard: fed the hook's own input, against small planted repositories."""
import json
import unittest

from helpers import PLUGIN, Case, decision

WORKFLOW = ("on:\n  pull_request:\n  push:\n    branches: [main]\n"
            "concurrency:\n  group: g\n  cancel-in-progress: true\njobs: {}\n")
MANIFEST = {"checks": [{"name": "unit tests", "workflow": "t.yml", "run": "true"}]}
PREFLIGHT = "python3 tools/preflight.py"


# A quote inside $( ) inside quotes: bash reads it, and `shlex` cannot pair it.
NESTED = """echo "$(printf '%s' "it's")\""""

class PushGuard(Case):
    def setUp(self):
        super().setUp()
        self.app = self.tmp / "app"
        (self.app / ".github/workflows").mkdir(parents=True)
        (self.app / "tools").mkdir()
        (self.app / ".github/workflows/t.yml").write_text(WORKFLOW)
        (self.app / "tools/preflight.json").write_text(json.dumps(MANIFEST))
        (self.app / "tools/preflight.py").write_text((PLUGIN / "scripts/preflight.py").read_text())
        self.git("init", "-q", "-b", "main")
        self.commit()
        self.git("checkout", "-q", "-b", "work")
        (self.app / "a.txt").write_text("one\n")
        self.head = self.commit()

    def git(self, *args):
        import subprocess
        return subprocess.run(["git", *args], cwd=self.app, env=self.env, check=True, capture_output=True,
                              text=True, timeout=60).stdout.strip()

    def commit(self):
        self.git("add", "-A")
        self.git("commit", "-qm", "c", "--allow-empty")
        return self.git("rev-parse", "HEAD")

    def guard(self, command, cwd=None):
        out = self.script("push_guard.py", {"tool_name": "Bash", "tool_input": {"command": command},
                                            "cwd": str(cwd or self.app)})
        return decision(out)[0]

    def record(self, **kinds):
        folder = self.app / ".git/preflight"
        folder.mkdir(exist_ok=True)
        (folder / "passed.json").write_text(json.dumps(kinds))

    def prove(self):
        import subprocess, sys
        subprocess.run([sys.executable, "tools/preflight.py"], cwd=self.app, env=self.env, check=True,
                       capture_output=True, timeout=60)

    # MEASURES (function): a session cannot push work that has not passed here, however it words the push
    # IF RED (2): hold the plugin release; unchecked commits reach GitHub again, with an email for each failure
    # SEEN RED: fleet-plugin/scripts/push_guard.py: `                common.deny(f"{reason}` -> `                str(f"{reason}`
    # RUN: python3 -m unittest discover -s fleet-plugin/tests -p test_push_guard.py -k test_every_way_of_pushing_unchecked_work_is_denied
    def test_every_way_of_pushing_unchecked_work_is_denied(self):
        for command in ("git push", "git push -u origin work", "git push --no-verify", "git push origin HEAD:work",
                        "git push origin +work:refs/heads/work 2>&1 | tail -3", f"git -C {self.app} push",
                        "git push --all", "git push --follow-tags origin work", "git push -o ci.variable=x origin work",
                        "git checkout -b new && git push -u origin new", "git push origin $BRANCH"):
            reason = self.guard(command)
            self.assertIsNotNone(reason, command)
            for said in ("unit tests", "`python3 tools/preflight.py`", "10 minute timeout", "--park", "guards-off"):
                self.assertIn(said, reason, command)

    # MEASURES (function): quoting the guard cannot follow does not let unchecked work be pushed
    # IF RED (2): hold the plugin release; unchecked commits reach GitHub, with an email for each failure
    # SEEN RED: fleet-plugin/scripts/push_guard.py: `words = words_of(text)` -> `words = __import__("commit_guard").split(text)`
    # RUN: python3 -m unittest discover -s fleet-plugin/tests -p test_push_guard.py -k test_quoting_it_cannot_follow_does_not_push_unchecked
    def test_quoting_it_cannot_follow_does_not_push_unchecked(self):
        self.assertIn("unit tests", self.guard(f"{NESTED}; git push") or "")
        self.assertEqual(self.errors(), "", "the guard crashed")

    # MEASURES (feature): a session whose push leaves an app build to GitHub is told which, in a clone with no Git hook
    # IF RED (2): hold the plugin release; an unbuilt app would go out in silence
    # SEEN RED: fleet-plugin/scripts/push_guard.py: `        common.add_context(note)` -> `        pass`
    # RUN: python3 -m unittest discover -s fleet-plugin/tests -p test_push_guard.py -k test_a_build_left_to_github_is_said
    def test_a_build_left_to_github_is_said(self):
        heavy = {"name": "app build", "workflow": "t.yml", "run": "true", "heavy": True}
        (self.app / "tools/preflight.json").write_text(json.dumps({"checks": [heavy]}))
        self.commit()
        (self.tmp / "runner").mkdir()
        (self.tmp / "runner/config.json").write_text("{}")
        self.env["MAC_RUNNER_ROOT"] = str(self.tmp / "runner")
        out = self.script("push_guard.py", {"tool_name": "Bash", "tool_input": {"command": "git push"},
                                            "cwd": str(self.app)})
        self.assertIsNone(decision(out)[0], out)
        self.assertIn("mac-runner is off: app build", str(out))
        self.record(parked={self.git("rev-parse", "HEAD"): 1})     # parked work starts no run on GitHub
        out = self.script("push_guard.py", {"tool_name": "Bash", "tool_input": {"command": "git push"},
                                            "cwd": str(self.app)})
        self.assertNotIn("mac-runner", str(out))

    # MEASURES (function): once the checks have passed, the push goes through
    # IF RED (3): pull the plugin release; no checked work could be pushed
    # SEEN RED: fleet-plugin/scripts/push_guard.py: `        if names:` -> `        if True:`
    # RUN: python3 -m unittest discover -s fleet-plugin/tests -p test_push_guard.py -k test_checked_work_is_pushed
    def test_checked_work_is_pushed(self):
        self.prove()
        self.assertIsNone(self.guard("git push"))
        (self.app / "a.txt").write_text("two\n")
        self.commit()
        self.assertIsNotNone(self.guard("git push"), "a new commit was taken as checked")

    # MEASURES (function): the branch being pushed is judged, not the one checked out
    # IF RED (2): hold the plugin release; unchecked branches could be pushed from a checked one
    # SEEN RED: fleet-plugin/scripts/push_guard.py: `        out.append((commit or head, name.removeprefix("refs/heads/")))` -> `        out.append((head, name.removeprefix("refs/heads/")))`
    # RUN: python3 -m unittest discover -s fleet-plugin/tests -p test_push_guard.py -k test_the_commit_named_is_the_one_judged
    def test_the_commit_named_is_the_one_judged(self):
        self.git("checkout", "-q", "main")
        self.prove()
        self.assertIsNone(self.guard("git push origin main"))
        self.assertIsNotNone(self.guard("git push origin work"))

    # MEASURES (function): deleting a branch, pushing tags, and a dry run are not held up
    # IF RED (2): fix the reading of the push; releases and tidying would be refused
    # SEEN RED: fleet-plugin/scripts/push_guard.py: `    if flags & {"--dry-run", "-n", "--delete", "-d", "--help", "-h"}:` -> `    if False:`
    # RUN: python3 -m unittest discover -s fleet-plugin/tests -p test_push_guard.py -k test_what_sends_no_code_passes
    def test_what_sends_no_code_passes(self):
        self.git("tag", "v1")
        for command in ("git push origin --delete work", "git push -d origin work", "git push origin :work",
                        "git push --dry-run", "git push -n origin work", "git push --tags", "git push origin --tags",
                        "git push origin v1", "git push origin tag v1", "git push origin refs/tags/v1"):
            self.assertIsNone(self.guard(command), command)

    # MEASURES (function): checking and pushing in one line is allowed only when a failed check stops the push
    # IF RED (2): hold the plugin release; a failing check could be followed by the push anyway
    # SEEN RED: fleet-plugin/scripts/push_guard.py: `            if joint.strip("\n") == "&&":` -> `            if True:`
    # RUN: python3 -m unittest discover -s fleet-plugin/tests -p test_push_guard.py -k test_the_check_and_the_push_joined_by_and
    def test_the_check_and_the_push_joined_by_and(self):
        for command in (f"{PREFLIGHT} && git push", f"cd {self.app} && {PREFLIGHT} --all &&\n git push -u origin work",
                        f"{PREFLIGHT} --park && git push", f"{PREFLIGHT} 2>&1 && git push"):
            self.assertIsNone(self.guard(command), command)
        for command in (f"{PREFLIGHT}; git push", f"{PREFLIGHT} || git push", f"{PREFLIGHT} | tail -5 && git push",
                        f"{PREFLIGHT}\ngit push", f"{PREFLIGHT} & git push", f"git push && {PREFLIGHT}",
                        f"{PREFLIGHT} && true; git push"):
            self.assertIsNotNone(self.guard(command), command)

    # MEASURES (function): a run that checks nothing does not count as checking
    # IF RED (2): fix the reading of the command; `--list` before a push would pass unchecked work
    # SEEN RED: fleet-plugin/scripts/push_guard.py: `or set(words[at + 1:]) & NOT_A_RUN:` -> `or False:`
    # RUN: python3 -m unittest discover -s fleet-plugin/tests -p test_push_guard.py -k test_listing_is_not_checking
    def test_listing_is_not_checking(self):
        for flag in ("--list", "--verify", "--help"):
            self.assertIsNotNone(self.guard(f"{PREFLIGHT} {flag} && git push"), flag)
        self.assertIsNotNone(self.guard("echo tools/preflight.py && git push"))

    # MEASURES (function): a commit and a push in one line are stopped, since nothing can have checked that commit
    # IF RED (2): hold the plugin release; most agent pushes are written this way
    # SEEN RED: fleet-plugin/scripts/push_guard.py: `                    committed.add(root)` -> `                    pass`
    # RUN: python3 -m unittest discover -s fleet-plugin/tests -p test_push_guard.py -k test_commit_and_push_at_once_is_denied
    def test_commit_and_push_at_once_is_denied(self):
        self.prove()
        for command in ("git commit -am x && git push", "git add -A; git commit -m x; git push origin work",
                        f"{PREFLIGHT} && git commit -am x && git push"):
            self.assertIn("Commit first", self.guard(command) or "", command)
        self.assertIsNone(self.guard(f"git commit -am x && {PREFLIGHT} && git push"))

    # MEASURES (function): parked work may be saved to its branch, and never to the main one
    # IF RED (2): fix parking; unfinished work would be refused, or reach the branch everyone builds from
    # SEEN RED: fleet-plugin/scripts/push_guard.py: `and branch != preflight.base_name(preflight.Project(root))` -> ``
    # RUN: python3 -m unittest discover -s fleet-plugin/tests -p test_push_guard.py -k test_parked_work
    def test_parked_work(self):
        self.record(parked={self.head: 1})
        self.assertIsNone(self.guard("git push -u origin work"))
        self.assertIsNotNone(self.guard("git push origin work:main"))

    # MEASURES (function): a folder set in a variable on the same line is read, so the push there is judged
    # IF RED (2): hold the plugin release; agents write most pushes this way
    # SEEN RED: fleet-plugin/scripts/push_guard.py: `    env = {**session_env(command), "PWD": cwd or ""}` -> `    env = None`
    # RUN: python3 -m unittest discover -s fleet-plugin/tests -p test_push_guard.py -k test_a_folder_named_by_a_variable_is_judged
    def test_a_folder_named_by_a_variable_is_judged(self):
        for command in (f"S={self.tmp}; cd $S/app && git push", f'export S="{self.tmp}"\ngit -C "$S/app" push'):
            self.assertIsNotNone(self.guard(command, cwd=self.tmp), command)

    # MEASURES (function): a folder the guard cannot know neither crashes it nor is judged as another one
    # IF RED (2): hold the plugin release; a crash lets every later rule go unchecked
    # SEEN RED: fleet-plugin/scripts/commit_guard.py: `if not folder or not os.path.isdir(folder) or not os.access(folder, os.X_OK):` -> `if False:`
    # RUN: python3 -m unittest discover -s fleet-plugin/tests -p test_push_guard.py -k test_a_folder_that_cannot_be_known_does_not_crash
    def test_a_folder_that_cannot_be_known_does_not_crash(self):
        for command in ("cd $NOT_SET/app && git push", 'git -C "$NOT_SET" push', "cd /no/such/folder && git push",
                        "W=$(mktemp -d); cd $W && git push"):
            self.assertIsNone(self.guard(command), command)
        self.assertEqual(self.errors(), "")

    # MEASURES (function): other repositories, words about pushing, and the owner's off switch are left alone
    # IF RED (3): pull the plugin release; it would stop work everywhere on the machine
    # SEEN RED: fleet-plugin/scripts/push_guard.py: `    if common.guards_off():` -> `    if False:`
    # RUN: python3 -m unittest discover -s fleet-plugin/tests -p test_push_guard.py -k test_everything_else_is_let_through
    def test_everything_else_is_let_through(self):
        for command in ("git status", "echo git push", "git commit -m 'then git push'", "git stash push",
                        "gh pr create --body 'a\ngit push\nb'"):
            self.assertIsNone(self.guard(command), command)
        (self.state / "guards-off").write_text("")
        self.assertIsNone(self.guard("git push"))
        (self.state / "guards-off").unlink()
        (self.app / "tools/preflight.json").unlink()
        self.assertIsNone(self.guard("git push"), "a repository that has not set it up")
        self.assertEqual(self.errors(), "")

    # MEASURES (function): a push or a check run through timeout, nice, env, or command is still seen
    # IF RED (3): stop; one extra word would walk around the guard
    # SEEN RED: fleet-plugin/scripts/commit_guard.py: `words = unwrap(words) if words[0] in WRAPPERS else words[1:]` -> `words = words[1:]`
    # RUN: python3 -m unittest discover -s fleet-plugin/tests -p test_push_guard.py -k test_a_wrapped_push_is_seen
    def test_a_wrapped_push_is_seen(self):
        for command in ("timeout 60 git push", "nice -n 10 git push", "env A=1 git push", "command git push",
                        "timeout -k 5 60 env -u X git push"):
            self.assertIsNotNone(self.guard(command), command)
        self.assertIsNone(self.guard(f"timeout 600 {PREFLIGHT} && git push"))
        self.assertIsNone(self.guard("command -v git push"))

    # MEASURES (function): a switch earlier in the line decides which branch is judged
    # IF RED (2): hold the plugin release; an unchecked branch could be pushed from a checked one
    # SEEN RED: fleet-plugin/scripts/push_guard.py: `checked_out[root] = switched(verb, rest, folder, git, checked_out.get(root))` -> `pass`
    # RUN: python3 -m unittest discover -s fleet-plugin/tests -p test_push_guard.py -k test_the_branch_switched_to_is_judged
    def test_the_branch_switched_to_is_judged(self):
        self.git("checkout", "-q", "main")
        self.prove()
        self.assertIsNotNone(self.guard("git switch work && git push"))
        self.assertIsNotNone(self.guard("git checkout work && git push origin HEAD"))
        self.git("checkout", "-q", "work")
        self.assertIsNone(self.guard("git checkout main && git push"))

    # MEASURES (function): the guard refuses a broken workflow, as the hook does
    # IF RED (2): hold the plugin release; a session would push what Git's hook refuses
    # SEEN RED: fleet-plugin/scripts/push_guard.py: `if findings:` -> `if False:`
    # RUN: python3 -m unittest discover -s fleet-plugin/tests -p test_push_guard.py -k test_a_workflow_that_breaks_the_rules_is_denied
    def test_a_workflow_that_breaks_the_rules_is_denied(self):
        self.prove()
        (self.app / ".github/workflows/new.yml").write_text(WORKFLOW)
        self.commit()
        self.assertIn("new.yml", self.guard("git push") or "")

    # MEASURES (function): a check run on a folder the guard cannot know does not crash it
    # IF RED (2): hold the plugin release; a crash lets the push through unread
    # SEEN RED: fleet-plugin/scripts/push_guard.py: `where = enter(folder, named[0]) if named[0] else None` -> `where = named[0]`
    # RUN: python3 -m unittest discover -s fleet-plugin/tests -p test_push_guard.py -k test_a_root_that_cannot_be_known_does_not_crash
    def test_a_root_that_cannot_be_known_does_not_crash(self):
        for command in (f"{PREFLIGHT} --root $NOT_SET/app && git push", f"{PREFLIGHT} --root=$NOT_SET && git push"):
            self.assertIsNotNone(self.guard(command), command)
        self.assertEqual(self.errors(), "")

    # MEASURES (function): after a merge and a pull, a push of what GitHub's main already has is let through
    # IF RED (3): pull the plugin release; ordinary pushes would be refused after every merge
    # SEEN RED: fleet-plugin/scripts/preflight.py: `if not project.manifest or published(project):` -> `if not project.manifest:`
    # RUN: python3 -m unittest discover -s fleet-plugin/tests -p test_push_guard.py -k test_what_github_already_has_is_pushed
    def test_what_github_already_has_is_pushed(self):
        self.git("checkout", "-q", "main")
        self.git("merge", "-q", "work")
        self.git("tag", "v1")
        self.assertIsNotNone(self.guard("git push"))
        self.git("update-ref", "refs/remotes/origin/main", "main")
        for command in ("git push", "git push origin main v1", "git push --follow-tags",
                        "git checkout -b f && git push -u origin f"):
            self.assertIsNone(self.guard(command), command)

    # MEASURES (function): a run compared with another base does not count as the check
    # IF RED (2): fix the reading of the command; it records nothing, so the push would go unchecked
    # SEEN RED: fleet-plugin/scripts/push_guard.py: `if any(w.split("=")[0] == "--base" for w in words[at + 1:]):` -> `if False:`
    # RUN: python3 -m unittest discover -s fleet-plugin/tests -p test_push_guard.py -k test_a_run_with_another_base_is_not_checking
    def test_a_run_with_another_base_is_not_checking(self):
        for flag in ("--base main", "--base=HEAD"):
            self.assertIsNotNone(self.guard(f"{PREFLIGHT} {flag} && git push"), flag)

    # MEASURES (function): the plugin runs the push guard before every shell command
    # IF RED (2): hold the plugin release; the guard would never be asked
    # SEEN RED: fleet-plugin/hooks/table.json: `${CLAUDE_PLUGIN_ROOT}/scripts/push_guard.py` -> `${CLAUDE_PLUGIN_ROOT}/scripts/commit_guard.py`
    # RUN: python3 -m unittest discover -s fleet-plugin/tests -p test_push_guard.py -k test_the_plugin_starts_it
    # SOURCE RULE: Claude Code reads table.json; nothing else shows which guard it starts.
    def test_the_plugin_starts_it(self):
        hooks = json.loads((PLUGIN / "hooks/table.json").read_text())["hooks"]["PreToolUse"]
        self.assertTrue([h for group in hooks if group.get("matcher") == "Bash"
                         for h in group["hooks"] if h["args"][0].endswith("/push_guard.py")])


if __name__ == "__main__":
    unittest.main()
