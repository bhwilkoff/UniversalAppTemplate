"""The skill guard, fed the hooks' own input, on a made-up machine and repository."""
import json
import shutil
import statistics
import subprocess
import sys
import time
import unittest

from helpers import PLUGIN, Case, decision

sys.path.insert(0, str(PLUGIN / "scripts"))
from skill_guard import writes  # noqa: E402

ROKU = "app-tv:roku-brightscript-app"
# A quote inside $( ) inside quotes: bash reads it, and `shlex` cannot pair it.
NESTED = """echo "$(printf '%s' "it's")\""""


class Guard(Case):
    def setUp(self):
        super().setUp()
        self.claude = self.tmp / "claude"
        self.repo = self.tmp / "repo"
        (self.repo / ".git").mkdir(parents=True)
        self.installed = {}
        self.plugin("app-tv", ["roku-brightscript-app"])
        self.plugin("app-method", ["mobile-first-density-design", "architectural-decision-log"])
        self.plugin("app-platforms", ["web-platform-patterns", "ios-production-gotchas"])
        self.plugin("app-shipping", ["ci-fleet-engineering"])
        self.plugin("app-data", ["zero-cost-hosted-backend"])
        self.on = dict.fromkeys(self.installed, True)
        self.settings()
        self.env.update(CLAUDE_CONFIG_DIR=str(self.claude), CLAUDE_PROJECT_DIR=str(self.repo))

    def plugin(self, name, skills, market="universal-app-skills"):
        folder = self.claude / "plugins" / "cache" / market / name / "1.0.0"
        for skill in skills:
            (folder / "skills" / skill).mkdir(parents=True)
            (folder / "skills" / skill / "SKILL.md").write_text("x")
        self.installed[f"{name}@{market}"] = [{"scope": "user", "version": "1.0.0", "installPath": str(folder)}]
        (self.claude / "plugins" / "installed_plugins.json").write_text(json.dumps({"plugins": self.installed}))
        return folder

    def settings(self):
        self.claude.mkdir(exist_ok=True)
        (self.claude / "settings.json").write_text(json.dumps({"enabledPlugins": self.on}))

    def run_guard(self, mode, **data):
        data = {"session_id": "s1", "cwd": str(self.repo), **data}
        return self.script("skill_guard.py", data, mode)

    def edit(self, path, text="x", agent=None, kind=None, **more):
        extra = {"agent_id": agent, "agent_type": kind or "general-purpose"} if agent else {}
        return decision(self.run_guard("--write", hook_event_name="PreToolUse", tool_name="Edit",
                                       tool_input={"file_path": str(self.repo / path), "new_string": text},
                                       **extra, **more))

    def bash(self, command):
        return decision(self.run_guard("--write", hook_event_name="PreToolUse", tool_name="Bash",
                                       tool_input={"command": command}))

    def load(self, skill, agent=None):
        extra = {"agent_id": agent} if agent else {}
        self.run_guard("--loaded", hook_event_name="PostToolUse", tool_name="Skill", tool_input={"skill": skill}, **extra)

    def main_state(self):
        return self.state_dir() / "s1" / "main.json"

    def state_dir(self):
        return self.state / "skills"

    def events(self):
        path = self.state_dir() / "events.jsonl"
        return [json.loads(line) for line in path.read_text().splitlines()] if path.exists() else []

    def age_refusals(self, seconds=10):
        data = json.loads(self.main_state().read_text())
        for record in data["refused"]:
            record["at"] -= seconds
        self.main_state().write_text(json.dumps(data))

    # MEASURES (feature): the first change to a Roku file waits until the Roku skill is loaded, and then goes through
    # IF RED (1): pull the plugin release; either agents work without the skill, or they can never write
    # SEEN RED: fleet-plugin/scripts/skill_guard.py: `asked, verdict = fresh, "told" if long else "refused"` -> `asked, verdict = fresh, ""`
    def test_a_first_write_is_refused_until_the_skill_is_loaded(self):
        reason, _ = self.edit("roku/components/A.brs")
        self.assertIn(f"`roku/components/A.brs` needs `{ROKU}`", reason or "")
        self.assertIn("roku-brightscript-app/SKILL.md", reason)
        self.assertIn("Skills: roku-brightscript-app", reason)
        self.load(ROKU)
        self.assertEqual(self.edit("roku/components/A.brs"), (None, None))
        self.assertEqual([e["event"] for e in self.events()], ["refused", "loaded"])

    # MEASURES (function): writing the file through the shell is the same as editing it, and reading it is free
    # IF RED (2): hold the release; a heredoc would walk past the rule, or a search would be refused
    # SEEN RED: fleet-plugin/scripts/skill_guard.py: `    for rx in (REDIR, TEE):` -> `    for rx in ():`
    def test_the_same_through_the_shell(self):
        for n, command in enumerate(("cat > roku/components/A.brs <<'EOF'\nsub a()\nEOF",
                                     "sed -i '' 's/a/b/' roku/components/A.brs",
                                     "python3 - <<'E'\np='roku/components/A.brs'\nopen(p,'w').write('x')\nE")):
            shutil.rmtree(self.state_dir(), ignore_errors=True)
            self.assertIn(ROKU, self.bash(command)[0] or "", command)
        shutil.rmtree(self.state_dir(), ignore_errors=True)
        self.assertEqual(self.bash("grep -n sub roku/components/A.brs | head"), (None, None))

    # MEASURES (function): the files a command writes are read as written, and a command that only reads writes none
    # IF RED (2): fix the reading of commands before release
    # SEEN RED: fleet-plugin/scripts/skill_guard.py: `    shell = HERE.sub(lambda m: ' ' + m[3] + '\n', cmd)` -> `    shell = cmd`
    def test_what_a_command_writes(self):
        for command, files in (
                ("cat > js/app.js <<'EOF'\nrun > out.txt\nEOF", ["js/app.js"]),
                ("sed -i '' 's/a/b/' css/x.css", ["css/x.css"]),
                ("python3 - <<'E'\np='roku/components/A.brs'\nopen(p,'w').write(s)\nE", ["roku/components/A.brs"]),
                ("python3 - <<'E'\nprint(open('js/app.js').read())\nE", []),
                ("git apply <<'P'\n+++ b/js/x.js\nP", ["js/x.js"]),
                ("cp a/b.css css/", ["css/b.css"]),
                ('cat > "$TMPDIR/probe.css" <<E\nx\nE', []),
                ('echo "a > b.css" && git commit -m \'move a > b.swift\'', []),
                ('echo x > "css/a b.css"', ["css/a b.css"]),
                ("grep -n foo js/app.js | head", [])):
            self.assertEqual(writes(command), files, command)

    # MEASURES (function): a wrong guard costs one turn: the same call later passes, while calls made at once are all held
    # IF RED (1): pull the plugin release; work would lock up with no way through
    # SEEN RED: fleet-plugin/scripts/skill_guard.py: `elif not rec["told"] and now - rec["at"] < PARALLEL:` -> `elif not rec["told"]:`
    def test_a_second_try_passes_and_a_parallel_one_does_not(self):
        self.assertTrue(self.edit("roku/components/A.brs")[0])
        self.assertTrue(self.edit("roku/components/B.brs")[0])
        self.age_refusals()
        self.assertEqual(self.edit("roku/components/A.brs"), (None, None))

    # MEASURES (function): an agent is refused at most twice, however many kinds of file it touches
    # IF RED (2): fix the cap; a broad change would be refused over and over
    # SEEN RED: fleet-plugin/routes.json: `"refusals": 2,` -> `"refusals": 3,`
    def test_the_third_kind_of_file_is_not_refused(self):
        self.assertTrue(self.edit("roku/components/A.brs")[0])
        self.assertTrue(self.edit(".github/workflows/ci.yml")[0])
        self.assertIsNone(self.edit("worker/src/index.js")[0])

    # MEASURES (function): a long write is not thrown away; it is told, and the next short one is held once
    # IF RED (2): fix before release; thousands of characters of work would be lost to a refusal
    # SEEN RED: fleet-plugin/scripts/skill_guard.py: `LONG = 4000 ` -> `LONG = 9000 `
    def test_a_long_call_goes_through_and_is_told(self):
        reason, told = self.edit("roku/components/A.brs", "x" * 5000)
        self.assertIsNone(reason)
        self.assertIn(f"This guard let the change through. `roku/components/A.brs` needs `{ROKU}`", told or "")
        self.assertIn("It is not loaded yet", told)
        self.assertTrue(self.edit("roku/components/A.brs")[0])
        self.age_refusals()
        self.assertEqual(self.edit("roku/components/A.brs"), (None, None))

    # MEASURES (function): one agent loading a skill does not count for another, and a fork has what its parent loaded
    # IF RED (2): hold; agents would write without the skill because a sibling loaded it
    # SEEN RED: fleet-plugin/scripts/skill_guard.py: `f"{clean(agent) or 'main'}.json"` -> `"main.json"`
    def test_agents_are_kept_apart(self):
        self.load(ROKU, agent="a1")
        self.assertIsNone(self.edit("roku/components/A.brs", agent="a1")[0])
        self.assertTrue(self.edit("roku/components/A.brs", agent="a2")[0])
        self.load(ROKU)
        self.run_guard("--agent", hook_event_name="SubagentStart", agent_id="f1", agent_type="fork")
        self.assertIsNone(self.edit("roku/components/A.brs", agent="f1", kind="fork")[0])

    def launch(self, use, description, kind="fleet:builder"):
        self.assertEqual(self.run_guard("--launch", hook_event_name="PreToolUse", tool_name="Agent", tool_use_id=use,
                                        tool_input={"subagent_type": kind, "description": description,
                                                    "prompt": "Do it."}), "")

    def start(self, agent, kind="fleet:builder"):
        out = self.run_guard("--agent", hook_event_name="SubagentStart", agent_id=agent, agent_type=kind)
        return decision(out)[1] or ""

    # MEASURES (feature): an agent is told its skills as it starts
    # IF RED (2): fix before release; agents would learn of a skill only when a write is refused
    # SEEN RED: fleet-plugin/scripts/skill_guard.py: `    say("SubagentStart", text)` -> `    say("SubagentStart", "")`
    def test_an_agent_is_told_at_its_start(self):
        self.launch("t1", "Fix the Roku row focus")
        told = self.start("a1")
        self.assertIn(f"`{ROKU}` (roku)", told)
        self.assertIn("roku-brightscript-app/SKILL.md", told)
        self.assertIn("for-diff", self.start("r1", "fleet:reviewer"))

    # MEASURES (function): two agents of one type launched together are never told each other's skills
    # IF RED (2): hold; an agent would load the wrong skill and miss its own
    # SEEN RED: fleet-plugin/scripts/skill_guard.py: `        if len(waiting) == 1:` -> `        if waiting:`
    def test_two_of_one_type_wait_for_their_own_first_call(self):
        self.launch("t1", "Fix the Roku row focus")
        self.launch("t2", "Fix the Cloudflare worker")
        self.assertEqual(self.start("a1"), "")
        folder = self.tmp / "sess" / "subagents"
        folder.mkdir(parents=True)
        (folder / "agent-a1.meta.json").write_text(json.dumps({"toolUseId": "t2"}))
        _, told = self.edit("README.md", agent="a1", kind="fleet:builder", transcript_path=str(self.tmp / "sess.jsonl"))
        self.assertIn("zero-cost-hosted-backend", told or "")
        self.assertNotIn("roku", told)

    # MEASURES (function): a skill whose plugin is off is given as a file; one that is nowhere is never required
    # IF RED (1): fix at once; agents would be refused for a skill they have no way to load
    # SEEN RED: fleet-plugin/scripts/skill_guard.py: `            if first[skill][2](skill):` -> `            if True:`
    def test_off_is_a_path_and_nowhere_is_not_required(self):
        self.on["app-tv@universal-app-skills"] = False
        self.settings()
        reason, _ = self.edit("roku/components/A.brs")
        self.assertNotIn(ROKU, reason)
        self.assertIn("roku-brightscript-app by reading `", reason)
        path = reason.split("by reading `")[1].split("`")[0]
        self.run_guard("--loaded", hook_event_name="PreToolUse", tool_name="Read", tool_input={"file_path": path})
        self.assertEqual(self.edit("roku/components/A.brs"), (None, None))
        self.assertEqual(self.edit("android/app/A.kt"), (None, None))
        self.assertIn(("missing", ["android-production-gotchas"]), [(e["event"], e["skills"]) for e in self.events()])

    # MEASURES (function): reading the skill's file in the shell counts, for an agent with no Skill tool
    # IF RED (2): fix; such an agent could not get past the guard by doing what it was told
    # SEEN RED: fleet-plugin/scripts/skill_guard.py: `        found, repos, read = shell_targets(data, command)` -> `        found, repos, _ = shell_targets(data, command); read = []`
    def test_reading_the_skill_in_the_shell_counts(self):
        path = self.claude / "plugins/cache/universal-app-skills/app-tv/1.0.0/skills/roku-brightscript-app/SKILL.md"
        self.bash(f"cat {path}")
        self.assertEqual(self.edit("roku/components/A.brs"), (None, None))

    # MEASURES (function): a command that is refused read nothing, so a skill it would have shown is not counted
    # IF RED (3): fix; a skill nobody saw would count at the merge
    # SEEN RED: fleet-plugin/scripts/skill_guard.py: `    if verdict != "refused":` -> `    if True:`
    def test_a_refused_command_read_nothing(self):
        self.plugin("app-platforms", ["android-production-gotchas"])
        self.on["app-platforms@universal-app-skills"] = True
        self.settings()
        path = self.claude / "plugins/cache/universal-app-skills/app-platforms/1.0.0/skills/android-production-gotchas/SKILL.md"
        self.assertTrue(self.bash(f"cat {path} && echo x > roku/components/A.brs")[0])
        self.assertNotIn("android-production-gotchas", json.loads(self.main_state().read_text())["loaded"])

    # MEASURES (function): a checkout inside the session's scratchpad is guarded, and a loose scratch file is not
    # IF RED (2): fix before release; every agent working in a scratch worktree would go unguarded
    # SEEN RED: fleet-plugin/scripts/skill_guard.py: ` and not str(root).startswith(scratch)` -> ``
    def test_a_checkout_in_the_scratchpad_is_guarded(self):
        self.assertIsNone(self.edit("roku/components/A.brs", scratchpad_dir=str(self.repo / "roku"))[0])
        self.assertTrue(self.edit("roku/components/A.brs", scratchpad_dir=str(self.repo.parent))[0])

    # MEASURES (function): a new prompt starts a new stretch of work, with its own two refusals
    # IF RED (3): fix; a long session would stop being asked after its first two
    # SEEN RED: fleet-plugin/scripts/skill_guard.py: `        state["refused"] = [] ` -> `        state["kept"] = [] `
    def test_a_new_prompt_starts_the_refusals_again(self):
        self.assertTrue(self.edit("roku/components/A.brs")[0])
        self.assertTrue(self.edit(".github/workflows/ci.yml")[0])
        self.assertIsNone(self.edit("worker/src/index.js")[0])
        self.run_guard("--prompt", hook_event_name="UserPromptSubmit", prompt="now do the next thing on the list")
        self.assertTrue(self.edit("worker/src/index.js")[0])

    # MEASURES (function): a Swift file that imports a framework calls for that framework's bundle, from its import
    # IF RED (2): fix the naming; the wrong one of nine identical folders would be named
    # SEEN RED: fleet-plugin/scripts/skill_guard.py: `            text = skill_routes.on_disk(full, text)` -> `            pass`
    def test_a_framework_import_names_its_bundle(self):
        for name in ("ios-data-framework-skills", "ios-ai-ml-skills"):
            self.plugin(name, ["healthkit"], "swift-ios-skills")
            self.on[f"{name}@swift-ios-skills"] = True
        self.settings()
        (self.repo / "apple").mkdir()
        (self.repo / "apple" / "Health.swift").write_text("import HealthKit\nstruct A {}\n")
        reason, _ = self.edit("apple/Health.swift", "let x = 1")
        self.assertIn("`ios-data-framework-skills:healthkit`", reason or "")

    # MEASURES (function): the owner's off switch, bad input, and a broken table all let work go on, and a break is logged
    # IF RED (1): pull the plugin release; a broken guard would stop every write on the machine
    # SEEN RED: fleet-plugin/scripts/skill_guard.py: `    if not common.guards_off():` -> `    if True:`
    def test_it_fails_open(self):
        (self.state / "guards-off").touch()
        self.assertEqual(self.edit("roku/components/A.brs"), (None, None))
        (self.state / "guards-off").unlink()
        self.assertEqual(self.script("skill_guard.py", "not json", "--write"), "")
        copy = self.tmp / "copy"
        shutil.copytree(PLUGIN / "scripts", copy / "scripts")
        (copy / "routes.json").write_text("{broken")
        data = {"session_id": "s1", "cwd": str(self.repo), "tool_name": "Edit",
                "tool_input": {"file_path": str(self.repo / "roku/components/A.brs")}}
        r = subprocess.run([sys.executable, str(copy / "scripts" / "skill_guard.py"), "--write"], input=json.dumps(data),
                           env=self.env, capture_output=True, text=True, timeout=30)
        self.assertEqual((r.returncode, r.stdout), (0, ""))
        self.assertIn("skill_guard", self.errors())

    # MEASURES (function): a person's words name the skill once, and an agent's report or a schedule names nothing
    # IF RED (3): tighten; every report back would add a line, or a person's ask would be missed
    # SEEN RED: fleet-plugin/scripts/skill_guard.py: `text.startswith(("<", "/", "!"))` -> `text.startswith(("/", "!"))`
    def test_prompts(self):
        def said(text):
            out = self.run_guard("--prompt", hook_event_name="UserPromptSubmit", prompt=text)
            return json.loads(out)["hookSpecificOutput"]["additionalContext"] if out else ""
        self.assertEqual(said("<task-notification>the design looks terrible</task-notification>"), "")
        self.assertIn("`app-method:mobile-first-density-design` (looks terrible)", said("This looks terrible on my phone"))
        self.assertEqual(said("This looks terrible on my phone"), "")
        self.assertNotIn("terrible", (self.state_dir() / "events.jsonl").read_text())

    # MEASURES (function): a commit's skills are recorded for the merge step on this computer
    # IF RED (3): fix; the merge step would rely on the Skills line alone
    # SEEN RED: fleet-plugin/scripts/skill_guard.py: `        remember_commit(data, repos)` -> `        pass`
    def test_a_commit_records_what_was_loaded(self):
        shutil.rmtree(self.repo / ".git")
        for args in (["init", "-q"], ["commit", "-qm", "one", "--allow-empty"]):
            subprocess.run(["git", "-C", str(self.repo), *args], check=True, env=self.env, capture_output=True)
        self.load(ROKU, agent="a1")
        self.bash("git push origin main")
        path = self.state_dir() / "commits.jsonl"
        self.assertTrue(path.exists(), "nothing was recorded")
        record = json.loads(path.read_text().splitlines()[-1])
        self.assertEqual((record["skills"], record["repo"], len(record["head"])), (["roku-brightscript-app"], "repo", 40))

    # MEASURES (function): a compaction keeps the five newest skills and lets refusals start again
    # IF RED (3): fix; after a long session work would be done without the skill that fell out of memory
    # SEEN RED: fleet-plugin/scripts/skill_guard.py: `state.update(loaded=dict(recent), ` -> `state.update(`
    def test_compaction(self):
        for n in range(7):
            self.load(f"skill-{n}")
        self.run_guard("--compact", hook_event_name="SessionStart", source="compact")
        self.assertEqual(sorted(json.loads(self.main_state().read_text())["loaded"]), [f"skill-{n}" for n in range(2, 7)])

    # MEASURES (function): quoting the guard cannot follow does not let a first write go without its skill
    # IF RED (2): hold the plugin release; agents would work without the skill
    # SEEN RED: fleet-plugin/scripts/commit_guard.py: `    found = lex(text)` -> `    found = split(text)`
    def test_quoting_it_cannot_follow_still_asks_for_the_skill(self):
        reason, _ = self.bash(f"{NESTED}; git status; echo x > roku/components/A.brs")
        self.assertIn(f"needs `{ROKU}`", reason or "")
        self.assertEqual(self.errors(), "", "the guard crashed")

    # MEASURES (function): running the guard by hand does not report a broken guard in the next brief
    # IF RED (1): fix; the brief would report an error that happened to no session
    # SEEN RED: fleet-plugin/scripts/skill_guard.py: `    mode = MODES.get(sys.argv[1] if len(sys.argv) > 1 else "")` -> `    mode = MODES[sys.argv[1]]`
    def test_a_run_by_hand_with_no_moment_is_not_a_crash(self):
        self.assertEqual(self.script("skill_guard.py", {"hook_event_name": "UserPromptSubmit", "session_id": "s1",
                                                        "prompt": "make the buttons on this screen look better"}), "")
        self.assertEqual(self.errors(), "")

    # MEASURES (function): the guard adds little to each write
    # IF RED (2): make it faster; every write on the machine would drag
    # SEEN RED: fleet-plugin/scripts/skill_guard.py: `    tool, ti = data.get("tool_name"), data.get("tool_input") or {}` -> `    tool, ti = time.sleep(0.4) or data.get("tool_name"), data.get("tool_input") or {}`
    def test_it_is_quick(self):
        def median(run):
            times = []
            for _ in range(20):
                start = time.perf_counter()
                run()
                times.append(time.perf_counter() - start)
            return statistics.median(times)
        bare = median(lambda: subprocess.run([sys.executable, "-c", "pass"], check=True))
        self.assertLess(median(lambda: self.edit("roku/components/A.brs")) - bare, 0.15)


if __name__ == "__main__":
    unittest.main()
