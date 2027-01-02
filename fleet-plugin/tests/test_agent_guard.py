import fcntl
import json
import os
import re
import subprocess
import sys
import time
import unittest

from helpers import PLUGIN, SCRIPTS, Case, decision


BRIEFS = {"fleet:debugger": "Job: fix, tried #1, #2"}


class Launch(Case):
    def launch(self, subagent_type="general-purpose", model=None, session_model="claude-sonnet-5", **extra):
        ti = {"prompt": BRIEFS.get(subagent_type, "Job: mechanical, rename the files"), "description": "d"}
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
    # SEEN RED: fleet-plugin/scripts/common.py: `return Path(os.environ.get("CLAUDE_CONFIG_DIR") or Path.home() / ".claude")` -> `return Path.home() / ".claude"`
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



class Jobs(Launch):
    def brief(self, agent, prompt, model=None, title="d", **extra):
        data = {"session_id": "s1", "hook_event_name": "PreToolUse", "tool_name": "Agent", "cwd": str(self.tmp),
                "tool_use_id": f"j{len(list(self.state.rglob('*')))}", "model": "claude-sonnet-5",
                "tool_input": {"subagent_type": agent, "prompt": prompt, "description": title,
                               **({"model": model} if model else {})}, **extra}
        return decision(self.script("agent_guard.py", data))[0]

    def claim(self):
        return [json.loads(p.read_text()) for p in (self.state / "agents").glob("*.json")]

    # MEASURES (function): a builder is not started on nothing decided, and the line the refusal prints lets it through
    # IF RED (2): fix before merging; design would be done by whoever is launched
    # SEEN RED: fleet-plugin/scripts/agent_guard.py: `        if not found:` -> `        if False:`
    def test_a_builder_needs_a_job_line_and_the_printed_one_works(self):
        (self.tmp / "docs").mkdir()
        (self.tmp / "docs" / "PLAN.md").write_text("plan")
        why = self.brief("fleet:builder", "Carry out docs/PLAN.md.")
        line = re.search(r"launch again: `([^`]+)`", why or "")
        self.assertIsNotNone(line, "no line to add was printed")
        self.assertEqual(line[1], "Job: build, from docs/PLAN.md")
        self.assertIsNone(self.brief("fleet:builder", f"Carry out docs/PLAN.md.\n{line[1]}"))
        self.assertEqual(self.claim()[0]["job"], "build")

    # MEASURES (function): "build from" something that is not there is refused, and each real source is taken
    # IF RED (2): fix before merging; a builder could name a plan nobody wrote
    # SEEN RED: fleet-plugin/scripts/agent_guard.py: `and exists_near(w, cwd)]` -> `and w]`
    def test_a_source_that_is_not_there_is_refused(self):
        self.assertIn("Nothing says what was decided", self.brief("fleet:builder", "Job: build, from docs/NONE.md") or "")
        for source in ("#12", "o/r#12", "Decision 081", "https://x.test/p",
                       'the owner: "always choose the right model"'):
            self.assertIsNone(self.brief("fleet:builder", f"Job: build, from {source}"), source)

    # MEASURES (function): a third try goes to the debugger, and a debugger asked for a first fix goes back
    # IF RED (2): fix before merging; Opus would take ordinary bugs, or Sonnet would retry a twice-failed one
    # SEEN RED: fleet-plugin/scripts/agent_guard.py: `if len(tried) >= 2 or failed_fix(prompt):` -> `if len(tried) >= 3:`
    def test_two_failed_fixes_decide_who_takes_the_bug(self):
        self.assertIsNone(self.brief("fleet:builder", "Job: fix, tried none"))
        self.assertIsNone(self.brief("fleet:builder", "Job: fix, tried #4"))
        self.assertIn("fleet:debugger", self.brief("fleet:builder", "Job: fix, tried #4, abc1234") or "")
        self.assertIn("fleet:debugger", self.brief("fleet:builder", "It survived two fixes.\nJob: fix, tried #4") or "")
        self.assertIsNone(self.brief("fleet:debugger", "Job: fix, tried #4, abc1234"))
        self.assertIn("fleet:builder", self.brief("fleet:debugger", "Job: fix, tried #4") or "")

    # MEASURES (function): pull requests named as people write them count, and the refusal never asks for "tried none"
    # IF RED (2): fix before merging; a debugger launch would be refused and told to say nothing was tried
    # SEEN RED: fleet-plugin/scripts/agent_guard.py: `number = got["number"] or got["address_number"] or got["one"]` -> `number = got["number"]`
    def test_fixes_are_read_as_people_write_them(self):
        self.config(limits={"opus": 50})
        urls = "https://github.com/o/r/pull/12, https://github.com/o/r/pull/14"
        for named in (urls, "PR 12, PR 14", "PRs 12 and 14", "pull request #12 and abc1234"):
            self.assertIsNone(self.brief("fleet:debugger", f"Job: fix, tried {named}"), named)
            self.assertIn("fleet:debugger", self.brief("fleet:builder", f"Job: fix, tried {named}") or "", named)
        why = self.brief("fleet:builder", "Job: fix, tried restarting it") or ""
        self.assertIn("names none", why)
        self.assertNotIn("Job: fix, tried none", why)

    # MEASURES (function): a twice-failed bug does not get through by how its line is written
    # IF RED (2): fix before merging; Sonnet would retry a bug that is the debugger's
    # SEEN RED: fleet-plugin/scripts/agent_guard.py: `elif kind == "mechanical" and failed_fix(prompt) and` -> `elif False and`
    def test_a_twice_failed_bug_does_not_get_through(self):
        for prompt in ("Two fixes have both failed.\nJob: fix, tried none", "The two earlier fixes failed.\nJob: fix, tried none",
                       "It was fixed twice.\nJob: fix, tried none", "Two fixes failed.\nJob: mechanical, fix the crash"):
            self.assertIn("fleet:debugger", self.brief("fleet:builder", prompt) or "", prompt)
        for once in ("Job: fix, tried #4, #4", "Job: fix, tried #4, https://github.com/o/r/pull/4",
                     "Job: fix, tried abc1234, abc1234def"):
            self.assertIsNone(self.brief("fleet:builder", once), once)

    # MEASURES (function): a plan cited in another repository, or a heading or bold Job line, is taken
    # IF RED (2): fix before merging; the coordinator's ordinary launch would be refused
    # SEEN RED: fleet-plugin/scripts/agent_guard.py: `wanted = [Path(*path.parts[1:])] if len(path.parts) > 2 else []` -> `wanted = []`
    def test_a_plan_in_another_repository_is_taken(self):
        app, other = self.tmp / "repos" / "app", self.tmp / "repos" / "Template"
        (app / ".git").mkdir(parents=True)
        (other / "docs").mkdir(parents=True)
        (other / "docs" / "PLAN.md").write_text("plan")
        (other / "SPEC").write_text("spec")
        tree = self.tmp / "elsewhere" / "tree"
        tree.mkdir(parents=True)
        (tree / ".git").write_text(f"gitdir: {app}/.git/worktrees/tree\n")
        here = {"cwd": str(app)}
        for source in ("owner/Template/docs/PLAN.md", "Template/docs/PLAN.md", "owner/Template:docs/PLAN.md",
                       "`Template:docs/PLAN.md`, part A", str(other / "SPEC"), "Template/SPEC"):
            self.assertIsNone(self.brief("fleet:builder", f"Job: build, from {source}", **here), source)
        self.assertIsNone(self.brief("fleet:builder", "Job: build, from owner/Template/docs/PLAN.md", cwd=str(tree)))
        for line in ("**Job:** build, from #12", "**Job**: build, from #12", "## Job: build, from #12",
                     "- **Job: build, from #12**"):
            self.assertIsNone(self.brief("fleet:builder", line, **here), line)
        self.assertIn("Nothing says", self.brief("fleet:builder", "Job: build, from Template:docs/NONE.md", **here) or "")

    # MEASURES (function): research and log reading are sent to the model that fits them
    # IF RED (2): fix before merging; logs would be read by costly agents
    # SEEN RED: fleet-plugin/scripts/agent_guard.py: `return "Launch fleet:logs for reading logs.", kind, tried` -> `return None, kind, tried`
    def test_research_and_logs_and_plans_go_where_they_belong(self):
        self.assertIsNone(self.brief("general-purpose", "Job: research, why the feed is slow", model="sonnet"))
        self.assertIn("Sonnet", self.brief("general-purpose", "Job: research, why", model="fable") or "")
        self.assertIn("fleet:logs", self.brief("general-purpose", "Job: read logs", model="sonnet") or "")
        self.assertIn("fleet:designer", self.brief("Plan", "anything", model="sonnet") or "")

    # MEASURES (function): the ways a design is asked for are caught, and an ordinary review or build is not refused
    # IF RED (2): fix before merging; design would be done by Sonnet, or ordinary launches refused
    # SEEN RED: fleet-plugin/scripts/agent_guard.py: `text = re.sub(r"(?<![\w*_])(?:\*{1,3}|_{2})(?=\w)` -> `text = re.sub(r"(?!)`
    def test_design_asks_as_people_write_them(self):
        for ask in ("Design new onboarding", "Design and then build the picker", "**Design** the settings page",
                    "I want you to design the share sheet", "Can you redesign our grid",
                    "Decide how the cache should work"):
            self.assertIn("fleet:designer", self.brief("fleet:reviewer", ask) or "", ask)
        for fine in ("Review the diff and decide whether it can merge", "Then decide which findings are real",
                     "Read the log, and propose a fix for each failure", "Design review: read PR 12 against DESIGN.md",
                     "Build the picker. Decide which helper to reuse.", "Design a test that fails without the fix"):
            self.assertIsNone(self.brief("fleet:reviewer", fine), fine)
        self.assertIsNone(self.brief("fleet:reviewer", "Look.", title="Design review of the header"))

    # MEASURES (function): asking a building model for a design is refused, and talk about design is not
    # IF RED (2): fix before merging; design would be done on the building model, or ordinary briefs refused
    # SEEN RED: fleet-plugin/scripts/agent_guard.py: `[ \t]+(?:{followers}))\b",` -> `)\b",`
    def test_a_design_ask_goes_to_the_designer(self):
        for ask in ("Design a narrow per-app way to allow names", "Fix it. Then design how the cache works.",
                    "- Please redesign the grid"):
            self.assertIn("fleet:designer", self.brief("fleet:reviewer", ask) or "", ask)
        self.assertIsNone(self.brief("fleet:designer", "Design a narrow per-app way to allow names"))
        for fine in ("Load the design skills", "Read the design review findings", "Follow the designer's plan",
                     "Decide nothing; list what the log says", "Design history is in the git log"):
            self.assertIsNone(self.brief("fleet:reviewer", fine), fine)
        self.assertIn("design", self.brief("fleet:reviewer", "Look.", title="Redesign the header") or "")


class Messages(Launch):
    def send(self, to, message, summary="s", **extra):
        data = {"session_id": "s1", "hook_event_name": "PreToolUse", "tool_name": "SendMessage",
                "tool_input": {"to": to, "message": message, "summary": summary}, **extra}
        return decision(self.script("agent_guard.py", data, "--message"))[0]

    def agent(self, name, kind, fam):
        folder = self.state / "agents"
        folder.mkdir(parents=True, exist_ok=True)
        (folder / f"{name}.json").write_text(json.dumps(
            {"session_id": "s1", "agent_id": name, "agent_type": kind, "family": fam, "live": True, "at": time.time()}))

    ASK = "Design a narrow per-app way to allow names"

    # MEASURES (function): a design task cannot reach a running builder by message
    # IF RED (2): fix before merging; the January 1 case would happen again
    # SEEN RED: fleet-plugin/scripts/agent_guard.py: `words = design_ask(text, summary)` -> `words = ""`
    def test_a_design_message_to_a_builder_is_refused_by_registry_and_by_meta_file(self):
        self.agent("a1", "fleet:builder", "sonnet")
        self.assertIn("fleet:designer", self.send("a1", self.ASK) or "")
        folder = self.tmp / "t" / "subagents"
        folder.mkdir(parents=True)
        (folder / "agent-a2.meta.json").write_text(json.dumps({"agentType": "fleet:builder", "model": "claude-sonnet-5"}))
        self.assertIn("fleet:designer", self.send("a2", self.ASK, transcript_path=str(self.tmp / "t.jsonl")) or "")
        self.assertIsNone(self.send("main", self.ASK))
        self.assertIsNone(self.send("a1", "Use the other color, and push."))
        self.assertIn("fleet:debugger", self.send("a1", "Job: fix, tried #1, #2") or "")

    # MEASURES (function): an Opus agent is not told to build, and a correction still reaches it
    # IF RED (2): fix before merging; Opus would build
    # SEEN RED: fleet-plugin/scripts/agent_guard.py: `if re.match(rf"\s*(?:{starts})\b", summary, re.I):` -> `if re.search(rf"(?:{starts})", summary, re.I):`
    def test_build_work_is_not_sent_to_a_designer(self):
        self.agent("d1", "fleet:designer", "opus")
        self.assertIn("fleet:builder", self.send("d1", "x", summary="Land #165") or "")
        self.assertIsNone(self.send("d1", "x", summary="Keep disk use down, no build needed"))
        self.assertIsNone(self.send("d1", self.ASK))

    # MEASURES (function): a yes/no question about a branch is not design work, in a brief or in a message that quotes it
    # IF RED (2): fix before merging; seen twice on January 1, a builder's brief and the report of it were refused
    # SEEN RED: fleet-plugin/models.json: `"design_verbs": [` -> `"design_verbs": ["decide",`
    def test_a_yes_or_no_question_is_not_a_design(self):
        ask = "Decide whether this local branch is already in main, and answer yes or no."
        quoted = 'A builder brief saying "decide whether this local branch is already in main" was refused as design work.'
        self.agent("a1", "fleet:builder", "sonnet")
        for text in (ask, quoted, "Look at the branch and decide whether it is already in main."):
            launch = {"session_id": "s1", "hook_event_name": "PreToolUse", "tool_name": "Agent", "cwd": str(self.tmp),
                      "tool_use_id": str(len(text)), "model": "claude-sonnet-5",
                      "tool_input": {"subagent_type": "fleet:reviewer", "prompt": text, "description": "d"}}
            self.assertIsNone(decision(self.script("agent_guard.py", launch))[0], text)
            self.assertIsNone(self.send("a1", text), text)

    # MEASURES (function): a debugger can be told to push or merge its own fix
    # IF RED (2): fix before merging; a fixed bug would sit on a branch
    # SEEN RED: fleet-plugin/scripts/agent_guard.py: `if who["type"] in RULES.get("no_build_agents", []):` -> `if who["type"] in RULES.get("opus_agents", []):`
    def test_a_debugger_may_be_told_to_push(self):
        self.agent("b1", "fleet:debugger", "opus")
        for summary in ("Push the fix", "Merge when green"):
            self.assertIsNone(self.send("b1", "x", summary=summary), summary)

    # MEASURES (function): a message that starts a stopped Opus or Fable agent again takes a place, and is refused past the limit
    # IF RED (2): fix before merging; resumed agents would run beside the limit
    # SEEN RED: fleet-plugin/scripts/agent_guard.py: `    full = resume(data, who)` -> `    full = ""`
    def test_a_resumed_agent_counts_against_the_limit(self):
        folder = self.state / "agents"
        self.agent("f1", "fleet:deep", "fable")
        self.agent("f2", "fleet:deep", "fable")
        for name in ("f1", "f2"):
            (folder / f"{name}.json").write_text((folder / f"{name}.json").read_text().replace('"live": true', '"live": false'))
        self.assertIsNone(self.send("f1", "go on"))
        self.assertIsNone(self.send("f1", "and this too"))
        self.assertIn("limit is 1", self.send("f2", "go on") or "")


class Workflows(Launch):
    def run_workflow(self, script):
        data = {"session_id": "s1", "hook_event_name": "PreToolUse", "tool_name": "Workflow",
                "tool_input": {"script": script}}
        return decision(self.script("agent_guard.py", data, "--workflow"))[0]

    # MEASURES (function): a workflow names the model of its agents, and does not put Opus on builders
    # IF RED (2): fix before merging; workflow agents would run on the session's model
    # SEEN RED: fleet-plugin/scripts/agent_guard.py: `if not re.search(r"\b(model|agentType)\s*:", script):` -> `if False:`
    def test_a_workflow_names_its_models(self):
        self.assertIn("name no model", self.run_workflow("await agent('do it')") or "")
        self.assertIsNone(self.run_workflow("await agent('do it', {model: 'sonnet'})"))
        self.assertIsNone(self.run_workflow("await agent('x', {agentType: 'fleet:logs'})"))
        self.assertIn("Opus", self.run_workflow("await agent('do it', {model: 'opus'})") or "")
        self.assertIsNone(self.run_workflow("log('no agents')"))

    # MEASURES (function): a comment names no model, and shorthand or spread options do
    # IF RED (2): fix before merging; a workflow would run unnamed models, or an ordinary one be refused
    # SEEN RED: fleet-plugin/scripts/agent_guard.py: `|[{,]\s*(model|agentType)\s*(?=[,}])` -> ``
    def test_a_comment_names_no_model_and_shorthand_does(self):
        self.assertIn("name no model", self.run_workflow("// model: sonnet\n/* agentType: x */\nawait agent('do it')") or "")
        for fine in ("const model = 'sonnet'; await agent('x', {model})", "await agent('x', {effort, model })",
                     "await agent('x', {...options})", "await agent('see http://x', {model: 'sonnet'})"):
            self.assertIsNone(self.run_workflow(fine), fine)


class Running(Launch):
    def first_call(self, model, kind, agent="x1", tool="Bash"):
        data = {"session_id": "s1", "hook_event_name": "PreToolUse", "tool_name": tool, "tool_input": {},
                "agent_id": agent, "agent_type": kind, "model": model}
        return decision(self.script("agent_guard.py", data, "--running"))[0]

    # MEASURES (function): an agent found on a model its job does not allow is stopped at its first tool call
    # IF RED (3): hold the release; a model fallback or a workflow would run unnoticed
    # SEEN RED: fleet-plugin/scripts/agent_guard.py: `if fam == "opus" and agent_type not in` -> `if False and agent_type not in`
    def test_opus_on_the_wrong_job_is_stopped(self):
        self.assertIn("Hand back now", self.first_call("claude-opus-5", "workflow-subagent") or "")
        self.assertIsNone(self.first_call("claude-opus-5", "fleet:designer", agent="x2"))
        self.assertIsNone(self.first_call("claude-opus-5", "fleet:builder", agent="x3", tool="SubagentHandback"))
        self.assertIsNone(self.first_call("claude-sonnet-5", "fleet:builder", agent="x4"))
        self.assertIsNone(self.first_call("claude-opus-5", "fleet:builder", agent="x4"), "the first call decides")

    # MEASURES (function): a designer or debugger that fell back to a smaller model is stopped
    # IF RED (2): fix before merging; design would be done by Sonnet without anyone knowing
    # SEEN RED: fleet-plugin/scripts/agent_guard.py: `if fam in ("sonnet", "haiku") and agent_type in RULES.get("opus_agents", []):` -> `if False:`
    def test_a_designer_on_sonnet_is_stopped(self):
        self.assertIn("Sonnet", self.first_call("claude-sonnet-5", "fleet:designer") or "")

    # MEASURES (function): a fleet agent found on a costlier model than its definition is stopped
    # IF RED (2): fix before merging; a builder or a log reader could run on Fable unnoticed
    # SEEN RED: fleet-plugin/scripts/agent_guard.py: `if fixed and fixed != "fable" and fam != "opus" and COST[fam] > COST[fixed]:` -> `if False:`
    def test_a_fleet_agent_costlier_than_its_definition_is_stopped(self):
        self.assertIn("Fable", self.first_call("claude-fable-5", "fleet:builder", agent="y1") or "")
        self.assertIn("Sonnet", self.first_call("claude-sonnet-5", "fleet:logs", agent="y2") or "")
        self.assertIsNone(self.first_call("claude-haiku-4-5", "fleet:builder", agent="y3"))

    # MEASURES (function): a second Fable that no launch claimed is stopped
    # IF RED (2): fix before merging; two Fable tasks would run at once
    # SEEN RED: fleet-plugin/scripts/agent_guard.py: `            return "fable"` -> `            return ""`
    def test_an_unclaimed_fable_past_the_limit_is_stopped(self):
        self.assertIsNone(self.first_call("claude-fable-5", "fleet:deep", agent="f1"))
        self.assertIn("Fable", self.first_call("claude-fable-5", "fleet:deep", agent="f2") or "")


if __name__ == "__main__":
    unittest.main()
