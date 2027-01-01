"""run.py, from a plugin cache laid out as Claude Code keeps it: 1.0.1 loaded, 1.0.2 installed since."""
import json
import os
import shutil
import subprocess
import sys
import unittest

from helpers import PLUGIN, Case


class Cache(Case):
    def setUp(self):
        super().setUp()
        self.claude = self.tmp / "claude"
        self.env["CLAUDE_CONFIG_DIR"] = str(self.claude)
        self.old, self.new = (self.copy(v) for v in ("1.0.1", "1.0.2"))
        self.install(self.old, self.new)

    def copy(self, version):
        root = self.claude / "plugins" / "cache" / "universal-app-skills" / "fleet" / version
        shutil.copytree(PLUGIN, root, ignore=shutil.ignore_patterns("tests", "__pycache__"))
        return root

    def install(self, *roots):
        (self.claude / "plugins" / "installed_plugins.json").write_text(json.dumps({"plugins": {
            "fleet@universal-app-skills": [{"scope": "user", "version": r.name, "installPath": str(r)} for r in roots]}}))

    def table(self, root, **events):
        """{event: [(matcher, script name)]}, each script beside it in scripts/."""
        (root / "hooks" / "table.json").write_text(json.dumps({"hooks": {event: [
            {**({"matcher": m} if m else {}), "hooks": [
                {"type": "command", "command": "python3", "args": ["${CLAUDE_PLUGIN_ROOT}/scripts/" + s], "timeout": 20}]}
            for m, s in rows] for event, rows in events.items()}}))

    def script_in(self, root, name, body):
        (root / "scripts" / name).write_text("import json, os, sys\ndata = json.load(sys.stdin)\n" + body)

    def run_hook(self, data, root=None):
        r = subprocess.run([sys.executable, str((root or self.old) / "scripts" / "run.py")], input=json.dumps(data),
                           env=self.env, cwd=self.tmp, capture_output=True, text=True, timeout=60)
        self.assertEqual(r.returncode, 0, r.stderr)
        return r.stdout.strip()

    def message(self, **more):
        return {"hook_event_name": "PreToolUse", "tool_name": "SendMessage", "session_id": "s1",
                "tool_input": {"to": "a1", "message": "m"}, **more}

    DENY = ('print(json.dumps({"hookSpecificOutput": {"hookEventName": "PreToolUse", '
            '"permissionDecision": "deny", "permissionDecisionReason": "no: %s"}}))\n')

    # MEASURES (function): a session opened days ago still refuses what a guard merged since refuses
    # IF RED (3): hold the release; every open session keeps running the old rules
    # SEEN RED: fleet-plugin/scripts/run.py: `newest = common.newest_root(OWN)` -> `newest = OWN`
    def test_a_newer_copys_row_runs_in_a_session_that_loaded_the_older(self):
        self.table(self.old, PreToolUse=[("Bash", "x.py")])
        self.table(self.new, PreToolUse=[("SendMessage", "no.py")])
        self.script_in(self.new, "no.py", self.DENY % "newer")
        self.assertIn("no: newer", self.run_hook(self.message()))

    # MEASURES (function): a newest copy that is broken leaves the refusal the session had
    # IF RED (3): hold the release; one bad merge would switch every guard off
    # SEEN RED: fleet-plugin/scripts/run.py: `printed += run_all(same or [hook], OWN, payload, env)` -> `pass`
    def test_a_newest_copy_that_will_not_load_is_answered_by_the_loaded_one(self):
        self.table(self.new, PreToolUse=[("SendMessage", "guard.py")])
        self.script_in(self.old, "guard.py", self.DENY % "loaded")
        (self.new / "scripts" / "guard.py").write_text("def (:\n")
        self.assertIn("no: loaded", self.run_hook(self.message()))
        self.assertIn("exited", self.errors())

    # MEASURES (function): one bad row in a table switches off no other guard, and its guard still runs
    # IF RED (3): hold the release; one typo in the table would turn every guard off
    # SEEN RED: fleet-plugin/scripts/run.py: `if not usable(hook):` -> `if False:`
    def test_a_bad_row_takes_no_other_guard_with_it(self):
        self.table(self.old, PreToolUse=[("SendMessage", "lost.py")])
        self.script_in(self.old, "lost.py", self.DENY % "loaded")
        self.script_in(self.new, "no.py", self.DENY % "newer")
        good = {"type": "command", "command": "python3", "args": ["${CLAUDE_PLUGIN_ROOT}/scripts/no.py"], "timeout": 20}
        for bad in ({"type": "command", "args": ["x"]}, {**good, "timeout": "20"}, "a string"):
            (self.new / "hooks" / "table.json").write_text(json.dumps({"hooks": {"PreToolUse": [
                {"matcher": "SendMessage", "hooks": [bad]}, {"matcher": "SendMessage", "hooks": [good]}]}}))
            out = self.run_hook(self.message())
            self.assertIn("no: newer", out, bad)
            self.assertIn("no: loaded", out, bad)
        self.assertIn("table.json", self.errors())

    # MEASURES (function): a table that names no guard is not believed
    # IF RED (3): hold the release; an emptied table would allow everything without a word
    # SEEN RED: fleet-plugin/scripts/run.py: `if not isinstance(table, dict) or not table.get("PreToolUse"):` -> `if False:`
    def test_an_empty_table_is_answered_by_the_loaded_one(self):
        self.table(self.old, PreToolUse=[("SendMessage", "guard.py")])
        self.script_in(self.old, "guard.py", self.DENY % "loaded")
        (self.new / "hooks" / "table.json").write_text('{"hooks":{}}')
        self.assertIn("no: loaded", self.run_hook(self.message()))
        self.assertIn("names no guard", self.errors())

    # MEASURES (function): a newest guard that raises while it runs leaves the refusal the session had
    # IF RED (3): hold the release; one slip in a guard would switch it off on every open session
    # SEEN RED: fleet-plugin/scripts/common.py: `sys.exit(FELL)` -> `pass`
    def test_a_newest_guard_that_raises_is_answered_by_the_loaded_one(self):
        self.table(self.old, PreToolUse=[("SendMessage", "guard.py")])
        self.table(self.new, PreToolUse=[("SendMessage", "guard.py")])
        self.script_in(self.old, "guard.py", self.DENY % "loaded")
        (self.new / "scripts" / "guard.py").write_text(
            "import sys\nfrom pathlib import Path\nsys.path.insert(0, str(Path(__file__).parent))\n"
            "import common\ncommon.run_guard('guard', lambda data: data['nothing'])\n")
        self.assertIn("no: loaded", self.run_hook(self.message()))
        self.assertIn("KeyError", self.errors())

    # MEASURES (function): a session that loaded a copy whose common.py will not compile still has guards
    # IF RED (3): hold the release; every event would fail, and no session could fetch the fix
    # SEEN RED: fleet-plugin/scripts/run.py: `os.execv(sys.executable, [sys.executable, str(script), *sys.argv[1:]])` -> `pass`
    def test_a_copy_whose_common_will_not_compile_hands_over_to_one_that_does(self):
        self.table(self.old, PreToolUse=[("SendMessage", "no.py")])
        self.script_in(self.old, "no.py", self.DENY % "older")
        self.table(self.new, PreToolUse=[("SendMessage", "no.py")])
        (self.new / "scripts" / "common.py").write_text("def (:\n")
        self.assertIn("no: older", self.run_hook(self.message(), root=self.new))

    # MEASURES (function): a broken models.json is said, and the loaded copy's rules still hold a launch
    # IF RED (2): fix before merging; the job rules would vanish and nobody would know
    # SEEN RED: fleet-plugin/scripts/common.py: `log_error("models.json", f"{root}: {err}")` -> `pass`
    def test_a_broken_models_json_is_logged_and_the_loaded_one_used(self):
        (self.new / "models.json").write_text("{")
        launch = {"hook_event_name": "PreToolUse", "tool_name": "Agent", "session_id": "s1", "tool_use_id": "t1",
                  "tool_input": {"subagent_type": "fleet:builder", "prompt": "p"}}
        self.assertIn("no `Job:` line", self.run_hook(launch))
        self.assertIn("models.json", self.errors())

    # MEASURES (function): one guard's refusal stands, and another's note is not lost beside it
    # IF RED (2): fix before merging; a refusal could be dropped, or a runbook note with it
    # SEEN RED: fleet-plugin/scripts/run.py: `denies.append(specific.get("permissionDecisionReason") or "")` -> `pass`
    def test_any_deny_denies_and_both_texts_are_kept(self):
        self.table(self.new, PreToolUse=[("SendMessage", "no.py"), ("SendMessage", "note.py")])
        self.script_in(self.new, "no.py", self.DENY % "first")
        self.script_in(self.new, "note.py", 'print(json.dumps({"hookSpecificOutput": {"additionalContext": "read this"}}))\n')
        said = json.loads(self.run_hook(self.message()) or "{}")["hookSpecificOutput"]
        self.assertEqual(said.get("permissionDecision"), "deny")
        self.assertIn("no: first", said["permissionDecisionReason"])
        self.assertEqual(said["additionalContext"], "read this")

    # MEASURES (function): each guard is still asked about exactly what hooks.json asked it about
    # IF RED (3): hold the release; guards would silently stop running on some tools
    # SEEN RED: fleet-plugin/scripts/run.py: `return value in [part.strip() for part in re.split(r"[|,]", matcher)]` -> `return value == matcher`
    def test_every_row_of_the_table_is_reached_with_the_same_input(self):
        shipped = json.loads((PLUGIN / "hooks" / "table.json").read_text())["hooks"]
        subjects = {"PreToolUse": "tool_name", "PostToolUse": "tool_name", "PostToolUseFailure": "tool_name",
                    "PermissionDenied": "tool_name", "SessionStart": "source", "ConfigChange": "source",
                    "SubagentStart": "agent_type", "SubagentStop": "agent_type"}
        table, wanted = {}, []
        for event, groups in shipped.items():
            table[event] = []
            for number, group in enumerate(groups):
                name = f"r_{event}_{number}.py"
                self.script_in(self.new, name, f'open(r"{self.tmp}/{name}.got", "w").write(json.dumps(data))\n')
                table[event].append((group.get("matcher"), name))
                rule = (group["hooks"][0].get("if") or "").rstrip(")").rsplit("*", 1)[-1]
                for value in (group.get("matcher") or "Any").split("|"):
                    data = {"hook_event_name": event, subjects.get(event, "reason"): value, "session_id": "s1"}
                    if rule:
                        data["tool_input"] = {"file_path": f"/a/b/x{rule}" if rule.startswith(".") else f"/a/b{rule}"}
                    wanted.append((name, data))
        self.table(self.new, **table)
        for name, data in wanted:
            got = self.tmp / f"{name}.got"
            got.unlink(missing_ok=True)
            self.run_hook(data)
            self.assertTrue(got.exists(), f"{name} was not run for {data}")
            self.assertEqual(json.loads(got.read_text()), data)

    # MEASURES (function): Claude Code calls the dispatcher for every event that has a guard
    # IF RED (3): hold the release; the guards of that event would never run
    # SEEN RED: fleet-plugin/hooks/hooks.json: `"UserPromptSubmit"` -> `"UserPromptNever"`
    # SOURCE RULE: Claude Code reads hooks.json; nothing else shows which events reach the dispatcher.
    def test_every_event_in_the_table_reaches_the_dispatcher(self):
        hooks = json.loads((PLUGIN / "hooks" / "hooks.json").read_text())["hooks"]
        for event in json.loads((PLUGIN / "hooks" / "table.json").read_text())["hooks"]:
            rows = [h for g in hooks.get(event, []) if "matcher" not in g for h in g["hooks"]]
            self.assertTrue([h for h in rows if h["args"] == ["${CLAUDE_PLUGIN_ROOT}/scripts/run.py"]], event)

    # MEASURES (feature): a session running old agents is told so, once
    # IF RED (2): fix before merging; the owner could not know to reload
    # SEEN RED: fleet-plugin/scripts/run.py: `if notice:` -> `if False:`
    def test_the_first_line_says_the_session_loaded_an_older_copy(self):
        self.table(self.new, PreToolUse=[("Bash", "x.py")])
        data = {"hook_event_name": "SessionStart", "source": "startup", "session_id": "s1"}
        out = self.run_hook(data)
        self.assertIn("Fleet 1.0.2 runs here; this session loaded 1.0.1", out)
        said = json.loads(out)
        self.assertTrue(said["hookSpecificOutput"]["additionalContext"].startswith("Fleet 1.0.2"))
        self.assertEqual(self.run_hook(data), "")

    # MEASURES (function): an agent an old session would start on the old model is started on the new one
    # IF RED (2): fix before merging; a changed definition would not reach open sessions
    # SEEN RED: fleet-plugin/scripts/agent_guard.py: `if old and fixed and family(old) != family(fixed):` -> `if False:`
    def test_a_definition_that_changed_model_must_be_named_on_the_launch(self):
        logs = self.old / "agents" / "logs.md"
        logs.write_text(logs.read_text().replace("model: haiku", "model: sonnet"))
        launch = {"hook_event_name": "PreToolUse", "tool_name": "Agent", "session_id": "s1", "tool_use_id": "t1",
                  "tool_input": {"subagent_type": "fleet:logs", "prompt": "p"}}
        self.assertIn("name `model: haiku` on this launch", self.run_hook(launch))
        launch["tool_input"]["model"] = "haiku"
        self.assertEqual(self.run_hook(launch), "")


if __name__ == "__main__":
    unittest.main()
