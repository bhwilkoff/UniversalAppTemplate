"""What a screen is for: the readers who know what a newcomer knows, and what their answers come to.

purpose-readings.json is what the models really answered about docs/images/judge/purpose-before.png and purpose-after.png, and
about purpose-relay.png, the second with a bar button whose name says nothing."""
import copy
import json
import os
import subprocess
import sys
import unittest
from pathlib import Path
from unittest import mock

from helpers import PLUGIN, Case

sys.path.insert(0, str(PLUGIN / "scripts"))
import purpose  # noqa: E402

REAL = json.loads((Path(__file__).parent / "purpose-readings.json").read_text())
TEMPLATE = (PLUGIN.parent / "docs/templates/SCREENS-template.md").read_text()
SECTION = purpose.parse(TEMPLATE)["sing"]
INVITED = "sing with a friend who invited them"
FAKE = """#!/usr/bin/env python3
import json, os, sys
sent = json.loads(sys.stdin.readline())
schema = json.loads(sys.argv[sys.argv.index("--json-schema") + 1])["required"]
kind = {"controls": "SEEN", "items": "SAID", "tap": "TAP", "here": "HERE", "taps": "PLACED"}[schema[0]]
with open(os.environ["ASKED"], "a") as log:
    log.write(json.dumps({"kind": kind, "args": sys.argv[1:], "env": dict(os.environ), "sent": sent}) + "\\n")
print(json.dumps({"type": "system", "subtype": "init", "tools": json.loads(os.environ["TOOLS"]), "mcp_servers": []}))
print(json.dumps({"type": "result", "structured_output": json.loads(os.environ[kind]), "total_cost_usd": 0.001}))
"""


def faults(reading, section=SECTION, found=None):
    """The findings for one of the real readings, or for one that a test has changed."""
    things = purpose.rows_of(section, reading["seen"], reading["said"])
    known = {**{purpose.key(t["label"]): {n} for n, mine in things.items() for ts in mine.values() for t in ts}}
    known.update({k: {v} for k, v in reading["placed"].items()})
    if found is None:
        found = {}
        for n in purpose.sought(section, things):
            taps = reading["goals"].get(section["rows"][n - 1]["came to"], [])
            hits = [t for t in taps if n in known.get(purpose.key(t["tap"]), ())]
            found[n] = (len(hits), [f"tap {t['tap']}" for t in taps if t not in hits])
    return [purpose.told(f) for f in purpose.faults(section, reading["seen"], reading["said"], found)]


class Purpose(Case):
    def setUp(self):
        super().setUp()
        (self.tmp / "claude").write_text(FAKE)
        (self.tmp / "claude").chmod(0o755)
        self.app = self.tmp / "app"
        (self.app / "docs").mkdir(parents=True)
        (self.app / "home.png").write_bytes(b"a picture")
        (self.app / "code.png").write_bytes(b"what it opens")
        after = REAL["after"]
        more = {**self.env, "PATH": f"{self.tmp}{os.pathsep}{os.environ['PATH']}", "ASKED": str(self.tmp / "asked"),
                "TOOLS": '["StructuredOutput"]', "SEEN": json.dumps(after["seen"][0]), "TAP": '{"tap": "Enter code", "then": "scroll"}',
                "HERE": '{"here": "yes"}', "PLACED": '{"taps": []}',
                "SAID": json.dumps({"items": [{**i, "reader": n} for n in (1, 2, 3) for i in after["said"]["items"] if i["reader"] == 1],
                                    "main": after["said"]["main"], "doubts": []})}
        self.enterContext(mock.patch.dict(os.environ, more, clear=True))

    def git(self, *args):
        subprocess.run(["git", *args], cwd=self.app, check=True, capture_output=True)

    def commit(self, text=TEMPLATE, main=False):
        (self.app / "docs/SCREENS.md").write_text(text)
        self.git("add", "docs")
        self.git("commit", "-qm", "record")
        if main:
            self.git("update-ref", "refs/remotes/origin/main", "HEAD")

    def start(self, line="Songs to sing with other people."):
        """An app whose main branch says what it is in one line, and has no record yet."""
        self.git("init", "-q", "-b", "work")
        (self.app / "manifest.json").write_text(json.dumps({"description": line}))
        self.git("add", "manifest.json")
        self.git("commit", "-qm", "app")
        self.git("remote", "add", "origin", "https://github.com/o/r.git")
        self.git("update-ref", "refs/remotes/origin/main", "HEAD")
        self.commit()

    def read(self, *more, picture="home.png"):
        done = subprocess.run([sys.executable, str(PLUGIN / "scripts/purpose.py"), "read", picture, "--screen", "Sing, phone", *more],
                              cwd=self.app, capture_output=True, text=True, timeout=60, env=dict(os.environ))
        return done.returncode, done.stdout + done.stderr

    def asked(self, *kinds):
        file = self.tmp / "asked"
        rows = [json.loads(x) for x in file.read_text().splitlines()] if file.exists() else []
        return [r["sent"]["message"]["content"][-1]["text"] for r in rows if r["kind"] in kinds]

    # MEASURES (feature): a code box first on the screen, above what the screen is for, is refused, and a plain "Enter code" in the bar is not
    # IF RED (3): stop the release; the control the owner found would reach people again, or every quiet button would have to be explained
    # SEEN RED: fleet-plugin/scripts/purpose.py: `out.append((n, f"{row['element']} ({row['how often']}) stands above` -> `print((n, f"{row['element']} ({row['how often']}) stands above`
    def test_the_real_case(self):
        self.assertIn("The code, and Join (rarely) stands above Today's song", " ".join(faults(REAL["before"])))
        self.assertEqual(faults(REAL["after"]), [])

    # MEASURES (feature): the same button under a name that says nothing to a newcomer is refused, though it is as quiet and in the same place
    # IF RED (3): stop the release; a control nobody can recognize would pass because nobody recognized it
    # SEEN RED: fleet-plugin/scripts/purpose.py: `out.append((0, f"{next(iter(label.values()))} has no row, or` -> `print((0, f"{next(iter(label.values()))} has no row, or`
    def test_a_name_that_says_nothing_is_refused(self):
        self.assertIn("Relay has no row, or nobody can tell that it is one of these: The code, and Join. If it is, rename it", " ".join(faults(REAL["relay"])))

    # MEASURES (function): a thing two of three newcomers would tap for their goal passes, and one that only one of them would does not
    # IF RED (2): fix before release; one odd answer would stop good work, or a lucky one would pass a hidden control
    # SEEN RED: fleet-plugin/scripts/purpose.py: `READERS, MOST = 3, 2 ` -> `READERS, MOST = 3, 1 `
    def test_two_of_three_must_find_it(self):
        for lost, holds in ((1, False), (2, True)):
            reading = copy.deepcopy(REAL["after"])
            for reader in reading["goals"][INVITED][:lost]:
                reader["tap"] = "Sing this now"
            found = " ".join(faults(reading))
            self.assertEqual("someone who came to sing with a friend who invited them would not find The code, and Join. Readers would tap Sing this now"
                             in found, holds, lost)

    # MEASURES (function): a symbol everyone knows for its job is not put to the test, and one only the app's makers know is
    # IF RED (2): fix before release; a plain search or share icon would need words beside it
    # SEEN RED: fleet-plugin/scripts/purpose.py: `sum(any(t["standard"] for t in mine) for mine in things[n].values()) < MOST]` -> `True]`
    def test_a_standard_symbol_needs_no_reading(self):
        reading = copy.deepcopy(REAL["after"])
        for reader in reading["goals"][INVITED]:
            reader["tap"] = "nothing"
        self.assertIn("would not find The code, and Join", " ".join(faults(reading)))
        for item in reading["said"]["items"]:
            item["standard"] = item["row"] == 3
        self.assertEqual(faults(reading), [])

    # MEASURES (function): what the screen is mainly for is still judged cold: readers who take it for another job, or would start elsewhere, hold it
    # IF RED (3): stop the release; a screen could bury what it is for
    # SEEN RED: fleet-plugin/scripts/purpose.py: `    if len(off) >= MOST:` -> `    if False:`
    def test_the_main_job_is_judged_cold(self):
        other, last = copy.deepcopy(REAL["after"]), copy.deepcopy(REAL["after"])
        for told in other["said"]["main"][:2]:
            told["agrees"] = False
        self.assertIn("the screen is for this: pick a song and sing it with other people. Readers took it for this:", " ".join(faults(other)))
        for reader in last["seen"]:
            reader["first_act"] = "Enter code"
        self.assertIn("the screen is mainly for Today's song, and readers would start with Enter code", " ".join(faults(last)))

    # MEASURES (function): something with no row, and a frequency nobody believes, are each refused
    # IF RED (2): fix before release; the record could leave out, or talk up, whatever does not belong
    # SEEN RED: fleet-plugin/scripts/purpose.py: `for d in said["doubts"] if 1 <= d["row"] <= len(rows)]` -> `for d in []]`
    def test_the_record_must_match_the_screen(self):
        extra = copy.deepcopy(REAL["after"])
        for reader in extra["seen"]:
            reader["controls"].append({**reader["controls"][0], "label": "Tip jar"})
        self.assertIn("Tip jar has no row", " ".join(faults(extra)))
        doubted = {**REAL["after"], "said": {**REAL["after"]["said"], "doubts": [{"row": 3, "why": "Only guests have a code."}]}}
        self.assertIn('"rarely" is not believable. Only guests have a code.', " ".join(faults(doubted)))

    # MEASURES (copy): every finding ends with a way out that is neither more words on the screen nor a larger control
    # EXPECTS: docs/templates/SCREENS-template.md "Do not add a line that explains it, and do not"
    # IF RED (3): stop the release; builders would answer findings with rows of explanation, as they did on December 27, 2026
    # SEEN RED: fleet-plugin/scripts/purpose.py: `"place": "Move it below that, into the bar, or off the screen",` -> `"place": "Make it larger and add a line that says what it is for",`
    def test_no_finding_asks_for_more_words_or_size(self):
        self.assertIn("Do not add a line that explains it, and do not", TEMPLATE)
        wide = purpose.parse(TEMPLATE.replace(INVITED, "join that friend"))["sing"]
        lost, odd = copy.deepcopy(REAL["after"]), copy.deepcopy(REAL["before"])
        for reader in lost["seen"]:
            reader["first_act"] = "Enter code"
        for item in odd["said"]["items"]:
            item["agrees"] = False
        nobody = {n: (0, ["see no way to do it"]) for n in (2, 3)}
        said = (faults(REAL["before"]) + faults(lost, found=nobody) + faults(odd) + faults(REAL["after"], wide)
                + faults(REAL["relay"]) + faults({**REAL["after"], "said": {**REAL["after"]["said"], "items": []}}))
        ways = {way for finding in said for way, words in purpose.WAYS.items() if finding.endswith(words)}
        self.assertEqual(ways, set(purpose.WAYS) - {"doubt", "record"})
        for finding in said:
            self.assertRegex(finding, r"\b([Mm]ove|[Rr]ename|[Ss]ay what they want|quiet|off the screen)\b")
            self.assertNotRegex(finding, r"(?i)\b(larger|bigger|explains? what|add a|caption|subtitle|hint)\b")

    # MEASURES (function): a goal that uses the words on the button, or says where to look, is refused, whatever form the word takes
    # IF RED (3): stop the release; "enter a code" would find Enter code every time, and every reading would pass
    # SEEN RED: fleet-plugin/scripts/purpose.py: `(stem(w) in label or w in PLACES)]` -> `False]`
    def test_a_goal_does_not_give_the_answer(self):
        things = {1: [{"label": "Enter code"}]}
        row = lambda goal: {"element": "The invitation, and Join", "came to": goal}
        for goal, words in (("use the codes a friend sent", ["codes"]), ("see who is joining", ["joining"]), ("tap what is in the corner", ["tap", "corner"]),
                            ("sing with a friend tonight", [])):
            self.assertEqual(purpose.leaks(row(goal), things), words, goal)
        self.start()
        self.commit(TEMPLATE.replace(INVITED, "enter the code a friend sent"))
        code, out = self.read()
        self.assertEqual(code, 1, out)
        self.assertIn("uses its own words (enter, code)", out)
        self.assertFalse([w for w in self.asked("TAP") if "the code a friend sent" in w])

    # MEASURES (function): a goal that readers failed cannot be reworded until they pass, and put back it is read against a new picture
    # IF RED (3): stop the release; a builder could change the question and leave the screen as it is
    # SEEN RED: fleet-plugin/scripts/purpose.py: `miss["goal"] not in now and now - set(miss["all"]):` -> `False:`
    def test_a_failed_goal_is_not_reworded(self):
        self.start()
        os.environ["TAP"] = '{"tap": "Sing this now", "then": "nothing"}'
        self.assertIn("would not find The code, and Join", self.read()[1])
        os.environ["TAP"] = '{"tap": "Enter code", "then": "nothing"}'
        (self.app / "home.png").write_bytes(b"another picture")
        self.commit(TEMPLATE.replace(INVITED, "answer an invitation"))
        code, out = self.read()
        self.assertEqual(code, 1, out)
        self.assertIn(f'readers who came to "{INVITED}" did not find The code, and Join, and that goal was then changed', out)
        self.commit()
        self.assertNotIn("then changed", self.read()[1])

    # MEASURES (function): readers are asked what the commit says, so a goal cannot be tried out before it is written down
    # IF RED (2): fix before release; goals could be tried until one passes, and only that one committed
    # SEEN RED: fleet-plugin/scripts/purpose.py: `        if section != now:` -> `        if False:`
    def test_the_goal_is_the_committed_one(self):
        self.start()
        (self.app / "docs/SCREENS.md").write_text(TEMPLATE.replace(INVITED, "answer an invitation"))
        code, out = self.read()
        self.assertEqual((code, self.asked("SEEN")), (1, []), out)
        self.assertIn("commit the section Sing", out)

    # MEASURES (function): a reader is told the app's line from the main branch, the device, and the way here, and the change cannot reword that line
    # IF RED (3): stop the release; the builder could write the answer into the readers' brief
    # SEEN RED: fleet-plugin/scripts/purpose.py: `git("show", f"{main_branch}:{path}")` -> `Path(path).read_text()`
    def test_a_reader_knows_what_a_newcomer_knows(self):
        self.start()
        (self.app / "manifest.json").write_text('{"description": "Tap Enter code to sing with a friend."}')
        self.git("add", "manifest.json")
        self.commit(TEMPLATE.replace("From: open", "From: Library > Sing"))
        self.read()
        first = self.asked("SEEN")[0]
        self.assertTrue(first.startswith('You are using an app for the first time, on a phone. All you know of it is this line: "Songs to sing with other '
                                         'people." You opened it and tapped "Library", then "Sing", and this is what you see.'), first)
        self.assertNotIn("friend", first)

    # MEASURES (function): nobody hears a goal before the screen's main job is asked, and no reader hears two, or anything else from the record
    # IF RED (3): stop the release; the goals would explain the screen, and one would give another away
    # SEEN RED: fleet-plugin/scripts/purpose.py: `{WANT.format(goal=g)}", TAP)` -> `{WANT.format(goal=' and '.join(goals))}", TAP)`
    def test_each_goal_is_asked_alone(self):
        self.start()
        self.read()
        goals = [r["came to"] for r in SECTION["rows"]]
        self.assertEqual([g for w in self.asked("SEEN") for g in goals if g in w], [])
        self.assertEqual(sorted(g for w in self.asked("TAP") for g in goals if g in w), sorted(goals[1:] * 3))
        self.assertEqual([w for w in self.asked("SEEN", "TAP") for r in SECTION["rows"] if r["who"] in w or r["how often"] in w or SECTION["purpose"] in w], [])

    # MEASURES (feature): a button that was a reader's second choice passes when the screen it opens explains itself, and not when that screen does not
    # IF RED (2): fix before release; a quiet button would have to carry the explanation its own screen gives
    # SEEN RED: fleet-plugin/scripts/purpose.py: `opened["seen"].get(str(i)) == "yes"` -> `False`
    def test_what_it_opens_can_speak_for_it(self):
        self.start()
        os.environ["TAP"] = '{"tap": "Sing this now", "then": "Enter code"}'
        self.assertIn("would not find The code, and Join", self.read()[1])
        self.assertNotIn("would not find The code, and Join", self.read("--then", "The code, and Join", "code.png")[1])
        self.assertIn(f'You came to do this: {INVITED}. You were not sure where to go, tapped "Enter code", and this opened.', self.asked("HERE")[0])
        (self.app / "home.png").write_bytes(b"another picture")
        os.environ["HERE"] = '{"here": "no"}'
        self.assertIn("would not find The code, and Join", self.read("--then", "The code, and Join", "code.png")[1])

    # MEASURES (function): the way to a screen is a few short names, so it cannot be used to explain the screen
    # IF RED (2): fix before release; the brief could say what to look for
    # SEEN RED: fleet-plugin/scripts/purpose.py: `len(s.split()) <= 4 for s in names)` -> `True for s in names)`
    def test_the_way_here_is_names_only(self):
        held = lambda path: any("`From:`" in g for g in purpose.gaps({**SECTION, "from": path}))
        self.assertEqual([held(p) for p in ("open", "Library > Enter code", "", "Where friends join by code")], [False, False, True, True])

    # MEASURES (function): a reader that was given a tool saw more than the picture, and its reading is not kept
    # IF RED (3): stop the release; a reader who could open the code or the brief is not a newcomer
    # SEEN RED: fleet-plugin/scripts/purpose.py: `if set(start.get("tools") or []) - {"StructuredOutput"} or start.get("mcp_servers"):` -> `if False:`
    def test_a_reader_has_no_tools(self):
        os.environ["TOOLS"] = '["StructuredOutput", "Read"]'
        try:
            purpose.readers(self.app / "home.png")
            refused = ""
        except RuntimeError as err:
            refused = str(err)
        self.assertIn("was given more than the picture", refused)
        self.assertIsNone(purpose.latest("readers"))

    # MEASURES (function): a reader is sent the picture and the question alone: no settings, whose rules name repositories, no folder, and no date
    # IF RED (3): stop the release; a reader would learn what it is looking at, and the owner's rules would leave with the picture
    # SEEN RED: fleet-plugin/scripts/purpose.py: `ALONE = ("--safe-mode", "--setting-sources", "", "--permission-mode", "manual")` -> `ALONE = ("--safe-mode",)`
    def test_a_reader_is_sent_nothing_else(self):
        self.start()
        self.read()
        rows = [json.loads(x) for x in (self.tmp / "asked").read_text().splitlines()]
        self.assertEqual({r["kind"] for r in rows}, {"SEEN", "SAID", "TAP"})
        for asked in rows:
            given = dict(zip(asked["args"], asked["args"][1:]))
            self.assertEqual([given.get(k) for k in ("--setting-sources", "--permission-mode", "--tools")], ["", "manual", ""])
            self.assertEqual({k: asked["env"].get(k) for k in purpose.QUIET}, {k: "1" for k in purpose.QUIET})
            self.assertEqual([p["type"] for p in asked["sent"]["message"]["content"]], ["text"] if asked["kind"] == "SAID" else ["image", "text"])
            self.assertNotIn("home.png", json.dumps([asked["args"], asked["sent"]]))

    # MEASURES (function): readers who see nothing to use, or name a first step that is not there, hold the screen
    # IF RED (3): stop the release; a blank or unreadable screen would pass as a clear one
    # SEEN RED: fleet-plugin/scripts/purpose.py: `    if len(first) >= MOST: ` -> `    if len(first) >= MOST and first[0]: `
    def test_a_screen_with_nothing_on_it_is_held(self):
        nothing = {"seen": [{"controls": [], "screen_for": "", "first_act": ""}] * 3, "said": {"items": [], "main": [], "doubts": []}, "goals": {}, "placed": {}}
        self.assertIn("the screen is mainly for Today's song, and readers would start with nothing they could see", " ".join(faults(nothing)))

    # MEASURES (function): the same picture is read once, so nobody can ask again until the answer suits them, and a second look is free
    # IF RED (2): fix before release; a builder could retry a refusal away
    # SEEN RED: fleet-plugin/scripts/purpose.py: `if not latest("goals", picture=read["picture"], app=read["app"], goal=g)]` -> `if g]`
    def test_the_first_readings_stand(self):
        self.start()
        os.environ["TAP"] = '{"tap": "Sing this now", "then": "nothing"}'
        first = self.read()
        os.environ.update(SEEN=json.dumps(REAL["before"]["seen"][0]), TAP='{"tap": "Enter code", "then": "nothing"}')
        again = self.read()
        self.assertIn("would not find The code, and Join", first[1])
        self.assertEqual(again[1].replace("$0.000", ""), first[1].replace("$0.010", ""))
        self.assertEqual((len(self.asked("SEEN")), len(self.asked("TAP"))), (3, 6))


if __name__ == "__main__":
    unittest.main()
