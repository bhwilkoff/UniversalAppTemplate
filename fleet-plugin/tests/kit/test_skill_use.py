"""The count of who loaded the skills their work needed, and what of it may be published."""
import datetime as dt
import json
import os
import sys
import tempfile
import time
import unittest
from pathlib import Path
from unittest import mock
from zoneinfo import ZoneInfo

PLUGIN = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(PLUGIN / "kit" / "tools" / "local"))
sys.path.insert(0, str(PLUGIN / "kit" / "tools"))
sys.path.insert(0, str(PLUGIN / "scripts"))
import digest  # noqa: E402
import skill_guard  # noqa: E402
import skill_routes  # noqa: E402
import skill_use  # noqa: E402

SECRET = "PRIVATE-WORDS"


def call(name, **given):
    return json.dumps({"type": "assistant", "cwd": "/Users/x/Documents/GitHub/SecretSide",
                       "message": {"content": [{"type": "tool_use", "name": name, "input": given}]}})


class Count(unittest.TestCase):
    def setUp(self):
        self.tmp = Path(tempfile.mkdtemp())
        self.addCleanup(lambda: __import__("shutil").rmtree(self.tmp, ignore_errors=True))
        self.claude = self.tmp / "claude"
        patch = mock.patch.object(skill_use, "CLAUDE", self.claude)
        patch.start()
        self.addCleanup(patch.stop)

    def agent(self, name, kind, *calls):
        folder = self.claude / "projects" / "-GitHub-Ear-Drama" / "session-1" / "subagents"
        folder.mkdir(parents=True, exist_ok=True)
        filler = [call("Bash", command="ls " + SECRET)] * 5
        (folder / f"agent-{name}.jsonl").write_text("\n".join([*filler, *calls]) + "\n")
        (folder / f"agent-{name}.meta.json").write_text(json.dumps({"agentType": kind}))

    def counts(self, apps=None):
        return skill_use.measure(skill_routes.load(), skill_guard.writes, self.tmp / "state",
                                 apps or {"Ear-Drama": "Ear Drama"}, now=time.time() + 1)

    def work(self):
        page = "/Users/x/Documents/GitHub/Ear-Drama/roku/components/Home.brs"
        self.agent("a", "fleet:builder", call("Skill", skill="app-tv:roku-brightscript-app"),
                   call("Write", file_path=page, content=SECRET))
        self.agent("b", "my-private-agent", call("Write", file_path=page, content=SECRET))
        self.agent("c", "fork", call("Write", file_path=page, content="x"))
        self.agent("d", "fleet:reviewer", call("Read", file_path="/p/skills/roku-brightscript-app/SKILL.md"))
        skill = self.claude / "plugins/cache/universal-app-skills/app-tv/1.0.0/skills/roku-brightscript-app"
        skill.mkdir(parents=True)
        (skill / "SKILL.md").write_text("x")

    # MEASURES (feature): a writing agent counts as served only when it loaded a skill its files need
    # IF RED (2): fix before the day-14 check; the fleet would act on a wrong number
    # SEEN RED: fleet-plugin/kit/tools/local/skill_use.py: `total["writers_loaded"] += bool(met)` -> `total["writers_loaded"] += 1`
    # RUN: python3 -m unittest discover -s fleet-plugin/tests/kit -p test_skill_use.py -k test_who_loaded_what_they_needed
    def test_who_loaded_what_they_needed(self):
        self.work()
        got = self.counts()
        self.assertEqual((got["writers"], got["writers_loaded"], got["agents"]), (2, 1, 3))
        self.assertEqual((got["reviewers"], got["reviewers_read"]), (1, 1))
        self.assertEqual(got["by_app"], {"Ear Drama": [1, 2]})
        self.assertEqual(got["by_skill"]["roku-brightscript-app"], [1, 2])

    # MEASURES (feature): what is published holds no prompt, path, session id, or private agent or project name
    # IF RED (3): do not publish; the fleet repository is public
    # SEEN RED: fleet-plugin/kit/tools/local/skill_use.py: `kind.startswith("fleet:") else "other"` -> `kind.startswith("fleet:") else kind`
    # RUN: python3 -m unittest discover -s fleet-plugin/tests/kit -p test_skill_use.py -k test_only_counts_and_known_names_leave
    def test_only_counts_and_known_names_leave(self):
        self.work()
        self.agent("e", "fleet:builder",
                   call("Write", file_path="/Users/x/Documents/GitHub/SecretSide/roku/components/A.brs", content="x"),
                   call("Skill", skill="my-private-skill"))
        sent = json.dumps(skill_use.public(self.counts(), skill_routes.load()))
        for private in (SECRET, "SecretSide", "my-private-agent", "my-private-skill", "session-1", "Home.brs", "/Users"):
            self.assertNotIn(private, sent)

    # MEASURES (function): nothing is sent unless fleet.json asks for it
    # IF RED (3): stop the release; counts would be published without the owner's switch
    # SEEN RED: fleet-plugin/kit/tools/local/skill_use.py: `if not config.get("publish_skills") or not repo:` -> `if not repo:`
    # RUN: python3 -m unittest discover -s fleet-plugin/tests/kit -p test_skill_use.py -k test_publishing_needs_the_switch
    def test_publishing_needs_the_switch(self):
        (self.tmp / "fleet.json").write_text(json.dumps({"fleet_repository": "o/r", "apps": []}))
        with mock.patch.object(skill_use, "ROOT", self.tmp), mock.patch.object(skill_use, "publish") as sent, \
                mock.patch.dict(os.environ, {"FLEET_STATE_DIR": str(self.tmp / "state")}), mock.patch("builtins.print"):
            self.assertEqual(skill_use.main(["--publish"]), 1)
            sent.assert_not_called()
            (self.tmp / "fleet.json").write_text(json.dumps(
                {"fleet_repository": "o/r", "apps": [], "publish_skills": True}))
            self.assertEqual(skill_use.main(["--publish"]), 0)
            sent.assert_called_once()

    # MEASURES (feature): the weekly digest says how often a needed skill was loaded
    # IF RED (2): fix before merging; the owner would not see whether skills are being used
    # SEEN RED: fleet-plugin/kit/tools/digest.py: `if read and read.get("writers"):` -> `if False:`
    # RUN: python3 -m unittest discover -s fleet-plugin/tests/kit -p test_skill_use.py -k test_the_digest_says_it
    def test_the_digest_says_it(self):
        now = dt.datetime(2026, 12, 23, tzinfo=ZoneInfo("UTC"))
        data = {"collected_at": "2026-12-23T00:00:00Z", "apps": [], "weeks": []}
        read = {"date": "2026-12-22", "days": 14, "writers": 20, "writers_loaded": 17, "no_row": ["x", "y"]}
        text = digest.build(data, None, "2026-W52", now - dt.timedelta(days=2), now, ZoneInfo("UTC"), [], 0, "o/r", read)
        self.assertIn("17 of 20 agents (85%) that wrote a file needing a skill loaded one, in the 14 days to December 22", text)
        self.assertIn("2 skills have no row in the routing table", text)


if __name__ == "__main__":
    unittest.main()
