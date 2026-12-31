import fcntl
import json
import os
import re
import subprocess
import sys
import unittest

from helpers import PLUGIN, SCRIPTS, Case, decision


class Launch(Case):
    def launch(self, subagent_type="general-purpose", model=None, session_model="claude-sonnet-5", **extra):
        ti = {"prompt": "p", "description": "d"}
        if subagent_type is not None:
            ti["subagent_type"] = subagent_type
        if model:
            ti["model"] = model
        data = {"session_id": "s1", "hook_event_name": "PreToolUse", "tool_name": "Agent", "tool_input": ti,
                "cwd": str(self.tmp), "tool_use_id": f"t{id(ti)}{len(list(self.state.rglob('*')))}",
                "model": session_model, **extra}
        return decision(self.script("agent_guard.py", data))[0]

    def event(self, name, **fields):
        self.assertEqual(self.script("agent_guard.py", {"session_id": "s1", "hook_event_name": name, **fields}), "")

    # rule 1: a launch names its model
    def test_no_model_is_denied_and_the_refusal_names_the_fix(self):
        for t in ("general-purpose", None, "Explore", "Plan", "claude"):
            reason = self.launch(t)
            self.assertIsNotNone(reason, t)
            self.assertIn("fleet:builder", reason)

    def test_named_model_passes(self):
        self.assertIsNone(self.launch(model="sonnet"))

    def test_fixed_model_agents_pass(self):
        self.assertIsNone(self.launch("fleet:builder"))
        self.assertIsNone(self.launch("claude-code-guide"))

    def test_project_agent_without_a_model_or_with_inherit_is_denied(self):
        folder = self.tmp / ".claude" / "agents"
        folder.mkdir(parents=True)
        (folder / "a.md").write_text("---\nname: nomodel\n---\nx\n")
        (folder / "b.md").write_text("---\nname: heir\nmodel: inherit\n---\nx\n")
        (folder / "c.md").write_text("---\nname: fixed\nmodel: haiku\n---\nx\n")
        self.assertIsNotNone(self.launch("nomodel"))
        self.assertIsNotNone(self.launch("heir"))
        self.assertIsNone(self.launch("fixed"))

    def test_an_installed_plugin_agent_is_resolved(self):
        root = self.tmp / "other"
        (root / "agents").mkdir(parents=True)
        (root / "agents" / "x.md").write_text("---\nname: x\nmodel: sonnet\n---\n")
        reg = self.home / ".claude" / "plugins"
        reg.mkdir(parents=True)
        (reg / "installed_plugins.json").write_text(json.dumps(
            {"plugins": {"other@m": [{"installPath": str(root)}]}}))
        self.assertIsNone(self.launch("other:x"))
        self.assertIsNotNone(self.launch("missing:x"))

    # MEASURES (function): a person who keeps Claude Code's files in another folder can still launch their own fixed-model agents
    # IF RED (2): fix before merging; every launch of those agents would be refused for no reason they could see
    # SEEN RED: fleet-plugin/scripts/agent_guard.py: `return Path(os.environ.get("CLAUDE_CONFIG_DIR") or Path.home() / ".claude")` -> `return Path.home() / ".claude"`
    def test_agents_and_plugins_are_found_in_the_claude_config_folder(self):
        config = self.tmp / "config"
        (config / "agents").mkdir(parents=True)
        (config / "agents" / "mine.md").write_text("---\nname: mine\nmodel: haiku\n---\n")
        root = self.tmp / "other"
        (root / "agents").mkdir(parents=True)
        (root / "agents" / "x.md").write_text("---\nname: x\nmodel: sonnet\n---\n")
        (config / "plugins").mkdir()
        (config / "plugins" / "installed_plugins.json").write_text(json.dumps(
            {"plugins": {"other@m": [{"installPath": str(root)}]}}))
        self.env["CLAUDE_CONFIG_DIR"] = str(config)
        self.assertIsNone(self.launch("mine"))
        self.assertIsNone(self.launch("other:x"))

    # rule 2: a fork inherits
    def test_fork_from_opus_or_fable_is_denied_even_with_a_model_named(self):
        self.assertIsNotNone(self.launch("fork", "sonnet", session_model="claude-opus-5-6"))
        self.assertIsNotNone(self.launch("fork", session_model="claude-fable-5-2"))

    def test_fork_from_sonnet_passes(self):
        self.assertIsNone(self.launch("fork"))

    def test_fork_falls_back_to_the_session_registry(self):
        (self.state / "sessions").mkdir()
        (self.state / "sessions" / "s1.json").write_text(json.dumps({"model": "claude-haiku-5-5"}))
        self.assertIsNone(self.launch("fork", session_model=None))
        (self.state / "sessions" / "s1.json").write_text(json.dumps({"model": "claude-opus-5-6"}))
        self.assertIsNotNone(self.launch("fork", session_model=None))

    # rule 3: costly models are counted
    def test_second_fable_is_denied_while_one_is_live(self):
        self.assertIsNone(self.launch("fleet:deep", tool_use_id="a"))
        self.assertIn("1 Fable", self.launch("fleet:deep", tool_use_id="b"))
        self.assertIn("1 Fable", self.launch(model="fable", tool_use_id="c"))
        self.assertIsNone(self.launch("fleet:builder", tool_use_id="d"), "other models are not held")

    def test_fable_slot_frees_when_the_agent_stops_and_is_counted_again_on_resume(self):
        self.launch("fleet:deep", tool_use_id="a")
        self.event("SubagentStart", agent_id="ag1", agent_type="fleet:deep")
        self.assertIsNotNone(self.launch("fleet:deep", tool_use_id="b"))
        self.event("SubagentStop", agent_id="ag1", agent_type="fleet:deep")
        self.assertIsNone(self.launch("fleet:deep", tool_use_id="c"))
        self.event("PostToolUseFailure", tool_use_id="c", tool_name="Agent")
        self.event("SubagentStart", agent_id="ag1", agent_type="fleet:deep")     # resumed
        self.assertIsNotNone(self.launch("fleet:deep", tool_use_id="d"))

    def test_failed_and_completed_launches_free_the_slot(self):
        for event, extra in (("PostToolUseFailure", {}), ("PermissionDenied", {}),
                             ("PostToolUse", {"tool_response": {"status": "completed", "agentId": "z"}})):
            self.assertIsNone(self.launch("fleet:deep", tool_use_id=event))
            self.event(event, tool_use_id=event, tool_name="Agent", **extra)
        self.assertIsNone(self.launch("fleet:deep", tool_use_id="last"))

    def test_opus_limit_comes_from_config(self):
        self.config(limits={"opus": 2})
        self.assertIsNone(self.launch("fleet:designer", tool_use_id="a"))
        self.assertIsNone(self.launch("fleet:debugger", tool_use_id="b"))
        self.assertIsNotNone(self.launch("fleet:designer", tool_use_id="c"))

    def test_default_opus_limit_is_three(self):
        for i in range(3):
            self.assertIsNone(self.launch("fleet:designer", tool_use_id=f"o{i}"))
        self.assertIsNotNone(self.launch("fleet:designer", tool_use_id="o3"))

    def test_counting_and_claiming_happen_under_one_lock(self):
        """Parallel tool calls run their hooks in parallel: without the lock two launches
        could both count zero Fable agents and both pass."""
        data = {"session_id": "s1", "hook_event_name": "PreToolUse", "tool_name": "Agent",
                "tool_use_id": "p", "tool_input": {"subagent_type": "fleet:deep"}}
        with open(self.state / ".agents.lock", "w") as held:
            fcntl.flock(held, fcntl.LOCK_EX)
            p = subprocess.Popen([sys.executable, str(SCRIPTS / "agent_guard.py")], env=self.env,
                                 stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True)
            p.stdin.write(json.dumps(data))
            p.stdin.close()
            with self.assertRaises(subprocess.TimeoutExpired):
                p.wait(timeout=1.5)
        self.assertEqual(p.wait(timeout=30), 0)
        self.assertEqual(p.stdout.read(), "")
        p.stdout.close()

    def test_a_dead_session_holds_no_slot(self):
        dead = subprocess.Popen([sys.executable, "-c", ""])
        dead.wait()
        self.env["FLEET_SESSION_PID"] = str(dead.pid)
        self.launch("fleet:deep", tool_use_id="a")
        self.env["FLEET_SESSION_PID"] = str(os.getpid())
        self.assertIsNone(self.launch("fleet:deep", tool_use_id="b"))

    # rule 4: nothing launches from inside a Fable agent
    def test_launch_from_inside_a_fable_agent_is_denied(self):
        for extra in ({"agent_id": "a", "agent_type": "fleet:deep"},
                      {"agent_id": "a", "agent_type": "general-purpose", "session_model": "claude-fable-5-2"}):
            self.assertIn("launches no agents", self.launch("fleet:builder", **extra))
        self.assertIsNone(self.launch("fleet:builder", agent_id="a", agent_type="fleet:builder"))

    def test_names_that_say_no_model_are_denied(self):
        for model in ("best", "default", "opusplan", "claude-latest"):
            self.assertIn("does not say which model", self.launch(model=model) or "", model)
        for model in ("sonnet", "haiku", "claude-sonnet-5-6"):
            self.assertIsNone(self.launch(model=model, tool_use_id=model), model)
        for model in ("opus", "claude-opus-5-6[1m]"):
            self.assertIsNone(self.launch("fleet:designer", model, tool_use_id=model), model)

    # MEASURES (feature): a fleet agent moved off its fixed model is refused, so a test judge is not billed as Opus
    # IF RED (2): fix before merging; the owner's choice of model for each job would not hold
    # SEEN RED: fleet-plugin/scripts/agent_guard.py: `family(model) != family(fixed)` -> `False`
    def test_a_fleet_agent_is_not_moved_to_another_model(self):
        for agent, model in (("fleet:test-judge", "opus"), ("fleet:test-judge", "haiku"), ("fleet:builder", "fable"),
                             ("fleet:designer", "sonnet"), ("fleet:logs", "sonnet")):
            self.assertIn("runs on", self.launch(agent, model) or "", f"{agent} on {model}")
        self.assertIsNone(self.launch("fleet:test-judge", "sonnet"), "naming the fixed model is fine")
        self.assertIsNone(self.launch("fleet:builder", "claude-sonnet-5-6", tool_use_id="full"))

    # MEASURES (feature): Opus is refused for any agent but the designer and the debugger, built-in and own agents too
    # IF RED (2): fix before merging; building and searching would run on the costly model
    # SEEN RED: fleet-plugin/scripts/agent_guard.py: `agent_type not in OPUS_AGENTS` -> `False`
    def test_opus_is_only_the_designer_and_the_debugger(self):
        folder = self.tmp / ".claude" / "agents"
        folder.mkdir(parents=True)
        (folder / "a.md").write_text("---\nname: mine\nmodel: opus\n---\nx\n")
        for agent, model in (("general-purpose", "opus"), (None, "opus"), ("Explore", "claude-opus-5-6"),
                             ("Plan", "opus"), ("claude", "opus"), ("mine", None)):
            self.assertIn("Opus is for design", self.launch(agent, model) or "", f"{agent} on {model}")
        self.assertIsNone(self.launch("fleet:designer", tool_use_id="d"))
        self.assertIsNone(self.launch("fleet:debugger", tool_use_id="e"))

    def test_a_fable_session_is_the_one_fable_task(self):
        self.assertIn("Fable session", self.launch("fleet:deep", session_model="claude-fable-5-2"))
        self.assertIsNone(self.launch("fleet:builder", session_model="claude-fable-5-2"))

    def test_another_sessions_fable_counts_while_it_lives(self):
        (self.state / "sessions").mkdir()
        rec = {"session_id": "other", "model": "claude-fable-5-2", "pid": os.getpid()}
        (self.state / "sessions" / "other.json").write_text(json.dumps(rec))
        self.assertIsNotNone(self.launch("fleet:deep", tool_use_id="a"))
        rec["pid"] = 1999999
        (self.state / "sessions" / "other.json").write_text(json.dumps(rec))
        self.assertIsNone(self.launch("fleet:deep", tool_use_id="b"))

    def test_broken_config_keeps_the_default_limits(self):
        for text in ("{", "[1]", '{"limits": 5}', '{"limits": {"fable": "no"}}'):
            (self.state / "config.json").write_text(text)
            self.assertIsNone(self.launch("fleet:deep", tool_use_id="a"), text)
            self.assertIsNotNone(self.launch("fleet:deep", tool_use_id="b"), text)
            self.event("PostToolUseFailure", tool_use_id="a", tool_name="Agent")
        self.assertIn("config.json", self.errors())

    def test_kill_switch(self):
        self.assertIn("guards-off", self.launch())
        (self.state / "guards-off").write_text("")
        self.assertIsNone(self.launch())

    # never stops all work
    def test_malformed_input_exits_zero_and_logs(self):
        for bad in ("not json", "[1]", '{"tool_name": "Agent", "tool_input": 5}'):
            self.assertEqual(self.script("agent_guard.py", bad), "")
        self.assertEqual(self.errors().count("agent_guard"), 3)


class RecordedModel(Case):
    def hook(self, session, **extra):
        self.script("wait_guard.py", {"session_id": session, "cwd": str(self.tmp), "tool_name": "Bash",
                                      "tool_input": {"command": "true"}, "hook_event_name": "PreToolUse",
                                      "model": "claude-fable-5", **extra})

    def deep(self):
        return decision(self.script("agent_guard.py", {
            "session_id": "asking", "tool_name": "Agent", "model": "claude-sonnet-5-6", "tool_use_id": "t1",
            "hook_event_name": "PreToolUse", "tool_input": {"subagent_type": "fleet:deep", "prompt": "x"}}))[0]

    # MEASURES (feature): a Fable session whose start named no model is still the one Fable task
    # IF RED (2): fix before merging; two Fable tasks would run at once
    # SEEN RED: fleet-plugin/scripts/common.py: `            note_model(data)` -> `            pass`
    def test_a_later_hook_records_the_model_so_a_second_fable_is_denied(self):
        folder = self.state / "sessions"
        folder.mkdir()
        (folder / "quiet.json").write_text(json.dumps({"session_id": "quiet", "pid": os.getpid(), "model": None}))
        self.hook("quiet")
        self.assertIn("Fable session", self.deep() or "")

    # MEASURES (feature): a dead Fable session whose process number was reused blocks no one
    # IF RED (2): fix before merging; every Fable launch would be refused until that program ends
    # SEEN RED: fleet-plugin/scripts/common.py: `return not now or now == then` -> `return True`
    def test_a_reused_process_number_is_not_a_fable_session(self):
        folder = self.state / "sessions"
        folder.mkdir()
        (folder / "dead.json").write_text(json.dumps(
            {"session_id": "dead", "pid": os.getpid(), "model": "claude-fable-5",
             "proc_start": "Thu Jan 1 00:00:00 2026"}))
        self.assertIsNone(self.deep())

    # MEASURES (function): a subagent's model is not taken for its session's
    # IF RED (2): fix before merging; a finished Fable agent would block the next one all session
    # SEEN RED: fleet-plugin/scripts/common.py: `or data.get("agent_id") or data.get("hook_event_name")` -> `or data.get("hook_event_name")`
    def test_a_subagents_model_is_not_the_sessions(self):
        self.hook("quiet", agent_id="a1")
        self.assertIsNone(self.deep())


class Definitions(unittest.TestCase):
    def test_each_agent_has_the_owners_model_and_effort(self):
        want = {"builder": ("sonnet", "medium"), "device": ("sonnet", "medium"), "reviewer": ("sonnet", "high"),
                "test-judge": ("sonnet", "high"),
                "designer": ("opus", "high"), "debugger": ("opus", "high"), "deep": ("fable", "high"),
                "logs": ("haiku", "low")}
        found = {}
        for path in (PLUGIN / "agents").glob("*.md"):
            fm = dict(re.findall(r"^(\w+): (.*)$", path.read_text().split("---")[1], re.M))
            found[fm["name"]] = (fm["model"], fm["effort"])
        self.assertEqual(found, want)

    def test_deep_cannot_launch_and_readers_have_no_skills_or_edits(self):
        head = lambda n: (PLUGIN / "agents" / f"{n}.md").read_text().split("---")[1]
        self.assertIn("disallowedTools: Agent", head("deep"))
        for n in ("reviewer", "logs"):
            tools = re.search(r"^tools: (.*)$", head(n), re.M)[1].split(", ")
            self.assertFalse({"Skill", "Edit", "Write", "Agent"} & set(tools), n)


if __name__ == "__main__":
    unittest.main()
