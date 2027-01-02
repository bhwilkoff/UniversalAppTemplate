"""models.py over made-up transcripts in a temporary Claude folder."""
import json
import subprocess
import sys
import unittest

from helpers import PLUGIN, SCRIPTS, Case

PROMPT = "Job: mechanical, rename the files\nThe zebra sentence nobody may keep."


class Models(Case):
    def setUp(self):
        super().setUp()
        self.env["CLAUDE_CONFIG_DIR"] = str(self.tmp / "claude")
        self.folder = self.tmp / "claude" / "projects" / "p" / "s1" / "subagents"
        self.folder.mkdir(parents=True)

    def transcript(self, agent, kind, model, title, replies=1):
        usage = {"input_tokens": 10, "output_tokens": 10, "cache_read_input_tokens": 0, "cache_creation_input_tokens": 100}
        lines = [{"type": "user", "timestamp": "2027-01-01T00:00:00Z", "message": {"content": PROMPT}}]
        lines += [{"type": "assistant", "timestamp": "2027-01-01T00:00:01Z",
                   "message": {"id": "m1", "model": model, "usage": usage, "content": []}}] * replies
        path = self.folder / f"agent-{agent}.jsonl"
        path.write_text("".join(json.dumps(l) + "\n" for l in lines))
        path.with_suffix(".meta.json").write_text(json.dumps({"agentType": kind, "description": title}))
        return path

    def run_models(self, *args, stdin=""):
        return subprocess.run([sys.executable, str(SCRIPTS / "models.py"), *args], env=self.env, cwd=self.tmp,
                              input=stdin, capture_output=True, text=True, timeout=60)

    def kept(self):
        return [json.loads(l) for l in (self.state / "models" / "rows.jsonl").read_text().splitlines()]

    # MEASURES (feature): the report names the job on the wrong model and no other, and --check fails for it
    # IF RED (2): fix before merging; wrong models would pass unseen
    # SEEN RED: fleet-plugin/scripts/models.py: `if fam == "opus" and kind not in agent_guard.OPUS_AGENTS:` -> `if False:`
    def test_a_builder_on_opus_is_named_and_a_designer_is_not(self):
        path = self.transcript("a", "general-purpose", "claude-opus-5", "Rename the files")
        self.transcript("b", "fleet:designer", "claude-opus-5", "Plan the screen")
        self.run_models("--stop", stdin=json.dumps({"agent_transcript_path": str(path), "agent_type": "general-purpose"}))
        r = self.run_models("report", "--days", "3650", "--check")
        self.assertEqual(r.returncode, 1, r.stdout + r.stderr)
        self.assertIn("Jobs on the wrong model: 1", r.stdout)
        self.assertIn("Rename the files (general-purpose on claude-opus-5)", r.stdout)
        self.assertNotIn("Plan the screen (", r.stdout)

    # MEASURES (function): --check does not pass on no data, and counts a wrong job no stop recorded
    # IF RED (2): fix before merging; "always" could be claimed with nothing looked at
    # SEEN RED: fleet-plugin/scripts/models.py: `return 2` -> `return 0`
    def test_check_does_not_pass_on_no_data(self):
        r = self.run_models("report", "--days", "3650", "--check")
        self.assertEqual(r.returncode, 2, r.stdout + r.stderr)
        self.assertIn("Not checked", r.stdout)
        path = self.transcript("a", "general-purpose", "claude-opus-5", "Rename the files")
        path.write_text(path.read_text().replace("2027-01-01T00:00", "2099-01-01T00:00"))
        r = self.run_models("report", "--days", "3650", "--check")
        self.assertEqual(r.returncode, 1, r.stdout + r.stderr)

    # MEASURES (function): a reply written as three lines is counted once
    # IF RED (2): fix before merging; every price share would be inflated
    # SEEN RED: fleet-plugin/scripts/models.py: `key = msg.get("id") or d.get("uuid")` -> `key = len(replies)`
    def test_one_reply_in_three_lines_counts_once(self):
        self.transcript("a", "fleet:builder", "claude-sonnet-5", "t", replies=3)
        self.run_models("report", "--days", "3650")
        self.assertEqual((self.kept()[0]["turns"], self.kept()[0]["tokens"]["write"]), (1, 100))

    # MEASURES (function): a row keeps no sentence of the prompt
    # IF RED (3): stop; briefs would be copied into a second file
    # SEEN RED: fleet-plugin/scripts/models.py: `"job": job[1].lower() if job else "",` -> `"job": prompt,`
    def test_no_row_holds_the_prompt(self):
        self.transcript("a", "fleet:builder", "claude-sonnet-5", "t")
        self.run_models("report", "--days", "3650")
        self.assertNotIn("zebra", (self.state / "models" / "rows.jsonl").read_text())

    # MEASURES (function): a refusal is recorded with its guard and rule, and not the command
    # IF RED (2): fix before merging; refusals could not be counted
    # SEEN RED: fleet-plugin/scripts/common.py: `note_denial(reason, rule)` -> `pass`
    def test_a_refusal_is_written_without_the_command(self):
        self.script("wait_guard.py", {"hook_event_name": "PreToolUse", "tool_name": "Bash", "session_id": "s1",
                                      "cwd": str(self.tmp), "tool_input": {"command": "while true; do sleep 7; done"}})
        record = self.state / "denials.jsonl"
        self.assertTrue(record.exists(), "the refusal was not written down")
        said = record.read_text()
        self.assertEqual(json.loads(said)["guard"], "wait guard")
        self.assertNotIn("sleep 7", said)

    # MEASURES (function): the agents that never use a connector carry none, and can still load a deferred tool
    # IF RED (1): restore the line; every turn would carry hundreds of tool names again
    # SOURCE RULE
    # SEEN RED: fleet-plugin/agents/builder.md: `disallowedTools: mcp__*` -> `disallowedTools: mcp__x`
    def test_four_agents_carry_no_connector_tools(self):
        for name in ("builder", "designer", "debugger", "device"):
            head = (PLUGIN / "agents" / f"{name}.md").read_text().split("---")[1]
            self.assertIn("\ndisallowedTools: mcp__*\n", head, name)
            self.assertNotIn("\ntools:", head, name)


if __name__ == "__main__":
    unittest.main()
