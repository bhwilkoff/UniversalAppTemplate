import json
import unittest

from helpers import PLUGIN, Case, decision


class Designer(Case):
    def hook(self, tool, agent_type="fleet:designer", **given):
        data = {"session_id": "s1", "hook_event_name": "PreToolUse", "tool_name": tool, "tool_input": given,
                "cwd": str(self.tmp), "tool_use_id": "t"}
        if agent_type:
            data.update(agent_id="a1", agent_type=agent_type)
        return decision(self.script("designer_guard.py", data))[0]

    def bash(self, command, **more):
        return self.hook("Bash", command=command, **more)

    # MEASURES (feature): a designer that tries to change code is refused and told to hand it to a builder
    # IF RED (2): fix before merging; designers would build on Opus
    # SEEN RED: fleet-plugin/scripts/designer_guard.py: `else f"an edit to {path}"` -> `else None`
    def test_a_designer_edits_no_code(self):
        for tool, given in (("Write", {"file_path": "/r/js/app.js"}), ("Edit", {"file_path": "/r/App.swift"}),
                            ("Write", {"file_path": "/r/.github/workflows/a.yml"}),
                            ("Edit", {"file_path": "/r/docs/templates/press/page.html"}),
                            ("NotebookEdit", {"notebook_path": "/r/a.ipynb"})):
            self.assertIn("fleet:builder", self.hook(tool, **given) or "", given)

    # MEASURES (feature): a designer still writes its plan, its decisions, and the screen record
    # IF RED (2): fix before merging; a design could not be written down
    # SEEN RED: fleet-plugin/scripts/designer_guard.py: `DOCUMENTS = (".md", ".markdown")` -> `DOCUMENTS = (".never",)`
    def test_a_designer_writes_documents(self):
        for path in ("/r/docs/SCREENS.md", "/r/docs/plan.md", "/r/DECISIONS.md", "/r/PLAN.MD"):
            self.assertIsNone(self.hook("Write", file_path=path), path)
            self.assertIsNone(self.hook("Edit", file_path=path), path)

    # MEASURES (feature): a designer cannot push its work, however the command is written
    # IF RED (2): fix before merging; a designer would ship
    # SEEN RED: fleet-plugin/scripts/designer_guard.py: `return "git push"` -> `return None`
    def test_a_designer_does_not_push(self):
        for command in ("git push", "git -C /r push -u origin x", "cd /r && git add . && git push",
                        "G=git; $G push", "timeout 60 git push", "bash -lc 'git push origin x'"):
            self.assertIn("git push", self.bash(command) or "", command)

    # MEASURES (feature): a designer cannot merge a pull request, by gh or by the fleet's merge script
    # IF RED (2): fix before merging; a designer would merge
    # SEEN RED: fleet-plugin/scripts/designer_guard.py: `return "merge.py"` -> `return None`
    def test_a_designer_does_not_run_merge_py(self):
        for command in ("python3 /p/scripts/merge.py 12 --delete-branch",
                        'python3 "${CLAUDE_PLUGIN_ROOT}/scripts/merge.py" 12', "./merge.py 3"):
            self.assertIn("merge.py", self.bash(command) or "", command)

    # MEASURES (feature): a designer cannot merge with gh
    # IF RED (2): fix before merging; a designer would merge
    # SEEN RED: fleet-plugin/scripts/designer_guard.py: `return "a merge"` -> `return None`
    def test_a_designer_does_not_merge_with_gh(self):
        for command in ("gh pr merge 4 --squash", "gh -R o/n pr merge 4",
                        "gh api -X PUT repos/o/n/pulls/4/merge"):
            self.assertIn("a merge", self.bash(command) or "", command)

    # MEASURES (function): builders, the main session, and a designer's reading and committing are not held
    # IF RED (2): fix before merging; ordinary work would stop
    # SEEN RED: fleet-plugin/scripts/designer_guard.py: `if data.get("agent_type") != "fleet:designer" or` -> `if`
    def test_only_the_designer_is_held(self):
        for agent in ("fleet:builder", "fleet:debugger", "general-purpose", None):
            self.assertIsNone(self.bash("git push", agent_type=agent), agent)
            self.assertIsNone(self.hook("Write", agent_type=agent, file_path="/r/a.js"), agent)
        for command in ("git commit -m 'Plan: never git push'", "git log --oneline", "grep -n push merge.py",
                        "gh pr view 4", "python3 tools/preflight.py"):
            self.assertIsNone(self.bash(command), command)

    # MEASURES (function): Claude Code runs the designer guard before every edit and every command
    # IF RED (2): fix before merging; the guard would never run
    # SEEN RED: fleet-plugin/hooks/table.json: `/scripts/designer_guard.py` -> `/scripts/designer_off.py`
    def test_the_guard_is_wired_to_the_edit_tools_and_bash(self):
        entries = json.loads((PLUGIN / "hooks" / "table.json").read_text())["hooks"]["PreToolUse"]
        matchers = [e.get("matcher") for e in entries for h in e["hooks"] if "designer_guard.py" in str(h["args"])]
        self.assertEqual(matchers, ["Bash|Write|Edit|NotebookEdit"])


if __name__ == "__main__":
    unittest.main()
