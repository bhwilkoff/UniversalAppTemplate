"""What a screen is for: the readers who see only the picture, and what their answers come to.

purpose-readings.json is what the models really answered about docs/images/judge/purpose-before.png and purpose-after.png."""
import copy
import json
import os
import sys
import unittest
from pathlib import Path
from unittest import mock

from helpers import PLUGIN, Case

sys.path.insert(0, str(PLUGIN / "scripts"))
import purpose  # noqa: E402

REAL = json.loads((Path(__file__).parent / "purpose-readings.json").read_text())
SECTION = purpose.parse((PLUGIN.parent / "docs/templates/SCREENS-template.md").read_text())["sing"]
FAKE = """#!/usr/bin/env python3
import json, os, sys
open(os.environ["ASKED"], "a").write("x")
json.dump({"args": sys.argv[1:], "env": dict(os.environ), "sent": json.loads(sys.stdin.readline())}, open(os.environ["ASKED"] + ".json", "w"))
print(json.dumps({"type": "system", "subtype": "init", "tools": json.loads(os.environ["TOOLS"]), "mcp_servers": []}))
print(json.dumps({"type": "result", "structured_output": json.loads(os.environ["ANSWER"]), "total_cost_usd": 0.001}))
"""


def said(reading):
    return [why for _, why in purpose.faults(SECTION, reading["seen"], reading["said"])]


class Purpose(Case):
    def setUp(self):
        super().setUp()
        (self.tmp / "claude").write_text(FAKE)
        (self.tmp / "claude").chmod(0o755)
        (self.tmp / "home.png").write_bytes(b"a picture")
        more = {**self.env, "PATH": f"{self.tmp}{os.pathsep}{os.environ['PATH']}", "ASKED": str(self.tmp / "asked"),
                "TOOLS": '["StructuredOutput"]', "ANSWER": json.dumps(REAL["before"]["seen"][0])}
        self.enterContext(mock.patch.dict(os.environ, more, clear=True))

    # MEASURES (feature): a code box with no word on whose code, first on the screen, is refused for both reasons, and the same screen put right is not
    # IF RED (3): stop the release; a control nobody understands would reach people again
    # SEEN RED: fleet-plugin/scripts/purpose.py: `if thing["clear"] == "no" and thing["bring"]:` -> `if False:`
    def test_the_real_case(self):
        found = " ".join(said(REAL["before"]))
        self.assertIn("a newcomer cannot tell what The code, and Join needs", found)
        self.assertIn("The code, and Join (rarely) stands above Today's song", found)
        self.assertEqual(said(REAL["after"]), [])

    # MEASURES (function): one reader of three who is puzzled holds nothing, and two do
    # IF RED (2): fix before release; one odd answer would stop good work
    # SEEN RED: fleet-plugin/scripts/purpose.py: `READERS, MOST = 3, 2 ` -> `READERS, MOST = 3, 1 `
    def test_most_readers_must_agree(self):
        for puzzled, holds in ((1, False), (2, True)):
            reading = copy.deepcopy(REAL["after"])
            for reader in reading["seen"][:puzzled]:
                reader["controls"][0].update(clear="no", bring="a ticket", missing="which ticket")
            self.assertEqual(bool(said(reading)), holds, puzzled)

    # MEASURES (function): something with no row, a main thing nobody would start with, and a frequency nobody believes are each refused
    # IF RED (2): fix before release; the record could leave out, or talk up, whatever does not belong
    # SEEN RED: fleet-plugin/scripts/purpose.py: `for d in said["doubts"] if 1 <= d["row"] <= len(rows)]` -> `for d in []]`
    def test_the_record_must_match_the_screen(self):
        extra, last = copy.deepcopy(REAL["after"]), copy.deepcopy(REAL["after"])
        for reader in extra["seen"]:
            reader["controls"].append({**reader["controls"][0], "label": "Tip jar"})
        self.assertIn("Tip jar has no row", " ".join(said(extra)))
        for reader in last["seen"]:
            reader["first_act"] = reader["controls"][-1]["label"]
        self.assertIn("the screen is mainly for Today's song, and readers would start with", " ".join(said(last)))
        doubted = {**REAL["after"], "said": {**REAL["after"]["said"], "doubts": [{"row": 3, "why": "Only guests have a code."}]}}
        self.assertIn('"rarely" is not believable. Only guests have a code.', " ".join(said(doubted)))

    # MEASURES (function): a reader that was given a tool saw more than the picture, and its reading is not kept
    # IF RED (3): stop the release; a reader who could open the code or the brief is not a stranger
    # SEEN RED: fleet-plugin/scripts/purpose.py: `if set(start.get("tools") or []) - {"StructuredOutput"} or start.get("mcp_servers"):` -> `if False:`
    def test_a_reader_sees_only_the_picture(self):
        os.environ["TOOLS"] = '["StructuredOutput", "Read"]'
        try:
            purpose.readers(self.tmp / "home.png")
            refused = ""
        except RuntimeError as err:
            refused = str(err)
        self.assertIn("was given more than the picture", refused)
        self.assertIsNone(purpose.latest("readers"))

    # MEASURES (function): a reader is sent the picture and the question alone: no settings, whose rules name repositories, no folder, and no date
    # IF RED (3): stop the release; a reader would learn what it is looking at, and the owner's rules would leave with the picture
    # SEEN RED: fleet-plugin/scripts/purpose.py: `ALONE = ("--safe-mode", "--setting-sources", "", "--permission-mode", "manual")` -> `ALONE = ("--safe-mode",)`
    def test_a_reader_is_sent_nothing_else(self):
        with mock.patch.object(purpose, "READERS", 1):
            purpose.readers(self.tmp / "home.png")
        asked = json.loads((self.tmp / "asked.json").read_text())
        given = dict(zip(asked["args"], asked["args"][1:]))
        self.assertEqual([given.get(k) for k in ("--setting-sources", "--permission-mode", "--tools")], ["", "manual", ""])
        self.assertEqual({k: asked["env"].get(k) for k in purpose.QUIET}, {k: "1" for k in purpose.QUIET})
        self.assertEqual([part["type"] for part in asked["sent"]["message"]["content"]], ["image", "text"])
        self.assertEqual(asked["sent"]["message"]["content"][1]["text"], purpose.QUESTION)
        self.assertNotIn("home.png", json.dumps([asked["args"], asked["sent"]]))

    # MEASURES (function): readers who see nothing to use, or name a first step that is not there, hold the screen
    # IF RED (3): stop the release; a blank or unreadable screen would pass as a clear one
    # SEEN RED: fleet-plugin/scripts/purpose.py: `    if sum(starts.values()) < MOST: ` -> `    if first and sum(starts.values()) < MOST: `
    def test_a_screen_with_nothing_on_it_is_held(self):
        nothing = [{"controls": [], "screen_for": "", "first_act": ""}] * 3
        self.assertEqual([why for _, why in purpose.faults(SECTION, nothing, {"items": [], "doubts": []})],
                         ["the screen is mainly for Today's song, and readers would start with nothing they could see"])

    # MEASURES (function): the same picture is read once, so nobody can ask again until the answer suits them, and a second look is free
    # IF RED (2): fix before release; a builder could retry a refusal away
    # SEEN RED: fleet-plugin/scripts/purpose.py: `        return found["seen"], 0` -> `        pass`
    def test_the_first_readings_stand(self):
        first, _ = purpose.readers(self.tmp / "home.png")
        os.environ["ANSWER"] = json.dumps(REAL["after"]["seen"][0])
        self.assertEqual(purpose.readers(self.tmp / "home.png"), (first, 0))
        self.assertEqual(len((self.tmp / "asked").read_text()), 3)


if __name__ == "__main__":
    unittest.main()
