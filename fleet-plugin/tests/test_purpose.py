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


def tap(first, then="nothing", near="", then_near=""):
    return {"tap": first, "near": near, "then": then, "then_near": then_near}


def on_file(reading, section=SECTION, picture="pic"):
    """One of the real readings, or one that a test has changed, as purpose.py files it: {the log: its rows}."""
    mine = {"picture": picture, "app": "", "section": section["sha"], "of": purpose.of(reading["seen"])}
    return {"readers": [{**mine, "seen": reading["seen"], "from": "open"}], "judged": [{**mine, "said": reading["said"]}],
            "goals": [{**mine, "goal": g, "seen": seen} for g, seen in reading["goals"].items()], "placed": [{**mine, "rows": reading["placed"]}]}


def faults(reading, section=SECTION):
    """The findings for a reading."""
    rows = on_file(reading, section)
    with mock.patch.object(purpose.screens, "rows", lambda name: rows.get(name, [])):
        return [purpose.told(f) for f in purpose.findings(section, "pic", "")]


def recorded(old, new):
    """The example's section with something in it changed."""
    assert old in TEMPLATE, old
    return purpose.parse(TEMPLATE.replace(old, new))["sing"]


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
                "TOOLS": '["StructuredOutput"]', "SEEN": json.dumps(after["seen"][0]), "TAP": json.dumps(tap("Enter code")),
                "HERE": '{"here": "yes"}', "PLACED": '{"taps": []}',
                "SAID": json.dumps({"items": [{**i, "reader": n} for n in (1, 2, 3) for i in after["said"]["items"] if i["reader"] == 1],
                                    "main": after["said"]["main"], "doubts": [], "giveaways": []})}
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
        (self.app / "js").mkdir()
        (self.app / "js/sing.js").write_text("const tabs = ['Library', 'Sing'];\n// 'Friends join by code'\n")
        self.git("add", "manifest.json", "js")
        self.git("commit", "-qm", "app")
        self.git("remote", "add", "origin", "https://github.com/o/r.git")
        self.git("update-ref", "refs/remotes/origin/main", "HEAD")
        self.commit()

    def read(self, *more, picture="home.png", screen="Sing, phone"):
        done = subprocess.run([sys.executable, str(PLUGIN / "scripts/purpose.py"), "read", picture, "--screen", screen, *more],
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
    # SEEN RED: fleet-plugin/scripts/purpose.py: `if plain < MOST and main` -> `if main`
    def test_a_standard_symbol_needs_no_reading(self):
        reading = copy.deepcopy(REAL["after"])
        reading["goals"][INVITED] = [tap("nothing")] * 3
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
            reader.update(first_act="Enter code", first_number=1)
        self.assertIn("the screen is mainly for Today's song, and readers would start with Enter code", " ".join(faults(last)))

    def only_on(self, on):
        """The example, with its code and Join on some platforms only."""
        return "\n".join(line + (" On |" if "| Owner" in line else " --- |" if "| --- |" in line else f" {on} |" if "Enter code" in line else " |")
                         if line.startswith("|") else line for line in TEMPLATE.replace("The code, and Join", "Enter code, and Join").split("\n"))

    # MEASURES (feature): a thing only the web has is not asked of the iPhone, and still is on the web
    # IF RED (2): fix before release; an app would be held for a footer it never had, or get a second section for every small difference
    # SEEN RED: fleet-plugin/scripts/purpose.py: `if here and not here & (platforms(r["on"]) or here)}}` -> `if False}}`
    def test_a_row_applies_where_the_thing_is(self):
        self.start()
        os.environ.update(TAP=json.dumps(tap("Sing this now")), SAID=json.dumps({**json.loads(os.environ["SAID"]), "items": [
            {**i, "row": -1 if i["row"] == 3 else i["row"]} for i in json.loads(os.environ["SAID"])["items"]]}))
        (self.app / "js/sing.js").write_text("const tabs = ['Library', 'Sing', 'Enter code'];\n")
        (self.app / "js/Sing.swift").write_text('Button("Sing this now")\n// "Enter code"\n')
        self.git("add", "js")
        self.commit(self.only_on("web").replace("Files: js/sing.js", "Files: js/sing.js, js/Sing.swift"))
        out = self.read(screen="Sing, iPhone")[1]
        self.assertNotIn("Enter code, and Join. Readers", out)
        self.assertFalse([w for w in self.asked("TAP") if INVITED in w])
        self.assertIn("Not asked about here, because their On leaves this platform out: Enter code, and Join.", out)
        for screen in ("Sing, web", "Sing, phone"):
            self.assertIn("would not find Enter code, and Join", self.read(screen=screen)[1], screen)

    # MEASURES (function): a real control cannot be left out by its On: not when readers see it, when the screen's code there has its label, when it names no
    # label that can be checked, or when the word is no platform
    # IF RED (3): stop the release; "On: web" would pass any control that people on an iPhone cannot find
    # SEEN RED: fleet-plugin/scripts/purpose.py: `wrong = left_out(section, a.screen) if section["off"] else []` -> `wrong = []`
    # SEEN RED: fleet-plugin/scripts/purpose.py: `            if len(mine) >= MOST:\n                out.append((n, f"{row['element']} is on` -> `            if False:\n                out.append((n, f"{row['element']} is on`
    # SEEN RED: fleet-plugin/scripts/purpose.py: `        if platforms(row["on"]) is None:` -> `        if False:`
    # SEEN RED: fleet-plugin/scripts/purpose.py: `        if not any(draws(file, platforms(row["on"])) for _, file in found):` -> `        if False:`
    def test_a_real_control_is_not_left_out(self):
        self.start()
        (self.app / "js/sing.js").write_text("const tabs = ['Library', 'Sing', 'Enter code'];\n")
        (self.app / "js/Sing.swift").write_text('Button("Sing this now")\n')
        self.git("add", "js")
        text = self.only_on("web").replace("Files: js/sing.js", "Files: js/sing.js, js/Sing.swift")
        self.commit(text)
        self.assertIn("Enter code, and Join is on this screen, and its row says it is on web only. Its On is wrong", self.read(screen="Sing, iPhone")[1])
        self.commit(text.replace("| Enter code, and Join |", "| The way in for a friend |"))
        self.assertIn("nothing it names is a label in the code there", self.read(screen="Sing, iPhone")[1])
        self.commit(text.replace("| web |", "| elsewhere |"))
        self.assertIn("On is empty, or names those that have it", self.read(screen="Sing, iPhone")[1])
        (self.app / "js/Sing.swift").write_text('Button("Enter Code")\n')
        self.git("add", "js")
        self.commit(text)
        code, out = self.read(screen="Sing, iPhone")
        self.assertEqual(code, 1, out)
        self.assertIn("js/Sing.swift has Enter code. Correct its On.", out)

    # MEASURES (function): the magnifying glass an iPad draws beside the tabs, for the app's own Search tab, needs no row; a search button of the screen's own does
    # IF RED (2): fix before release; every iPad screen would need a row for the system's tab, or a search button could go without one
    # SEEN RED: fleet-plugin/scripts/purpose.py: `    right = lambda said: search_tab(seen, said) if system_search else said` -> `    right = lambda said: said`
    # SEEN RED: fleet-plugin/scripts/purpose.py: `and len(names) > 1 and not any(` -> `and True or any(`
    # SEEN RED: fleet-plugin/scripts/purpose.py: `system_search=bool(platforms_of(a.screen) & {"iPhone", "iPad"}) and SEARCH_TAB.search(` -> `system_search=bool(`
    def test_the_systems_search_tab_needs_no_row(self):
        self.start()
        seen, said = json.loads(os.environ["SEEN"]), json.loads(os.environ["SAID"])
        tabs, own = ["Home", "Library"], ["search icon"]
        for swift, before, holds in (('Tab("Search", value: 2, role: .search) {', tabs + own, False), ('// Tab(role: .search)', tabs + own, True),
                                     ('Tab("Search", value: 2, role: .search) {', ["X"] + own, True),
                                     ('Tab("Search", value: 2, role: .search) {', ["Home, Library", "Magnifying glass"] + own, True),
                                     ('Tab("Search", value: 2, role: .search) {', ["Home, Library, Search"] + own, True)):
            (self.app / "App.swift").write_text(swift + "\n")
            (self.app / "home.png").write_bytes(f"{swift}{before}".encode())
            self.git("add", "App.swift")
            self.git("commit", "-qm", "tabs", "--allow-empty")
            os.environ["SEEN"] = json.dumps({**seen, "first_number": 0, "controls": [{"label": x, "place": "bar", "purpose": "Go there."} for x in before] + seen["controls"]})
            moved = [{**i, "item": i["item"] + len(before)} for i in said["items"]]
            os.environ["SAID"] = json.dumps({**said, "items": moved + [
                {"reader": n, "item": i, "row": 0 if "search icon" == x or "Magn" in x else -1, "agrees": True, "standard": False} for n in (1, 2, 3) for i, x in enumerate(before, 1)]})
            for _ in range(2):                  # the second time from what is on file
                self.assertEqual("search icon has no row" in self.read(screen="Sing, iPad")[1], holds, (swift, before))

    # MEASURES (function): something with no row, and a frequency nobody believes, are each refused
    # IF RED (2): fix before release; the record could leave out, or talk up, whatever does not belong
    # SEEN RED: fleet-plugin/scripts/purpose.py: `for d in said["doubts"] if d["row"] in has(section)]` -> `for d in []]`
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
        wide = recorded(INVITED, "enter what a friend sent")
        lost, odd = copy.deepcopy(REAL["after"]), copy.deepcopy(REAL["before"])
        for reader in lost["seen"]:
            reader.update(first_act="Enter code", first_number=1)
        lost["goals"] = {goal: [tap("nothing")] * 3 for goal in lost["goals"]}
        for item in odd["said"]["items"]:
            item["agrees"] = False
        said = (faults(REAL["before"]) + faults(lost) + faults(odd) + faults(REAL["after"], wide)
                + faults(REAL["relay"]) + faults({**REAL["after"], "said": {**REAL["after"]["said"], "items": []}}))
        ways = {way for finding in said for way, words in purpose.WAYS.items() if finding.endswith(words)}
        self.assertEqual(ways, set(purpose.WAYS) - {"doubt", "record", "there"})
        for finding in said:
            self.assertRegex(finding, r"\b([Mm]ove|[Rr]ename|[Ss]ay what they want|quiet|off the screen)\b")
            self.assertNotRegex(finding, r"(?i)\b(larger|bigger|explains? what|add a|caption|subtitle|hint)\b")

    # MEASURES (function): a goal that uses the words on the button, or says where to look, is refused, whatever form the word takes
    # IF RED (3): stop the release; "enter a code" would find Enter code every time, and every reading would pass
    # SEEN RED: fleet-plugin/scripts/purpose.py: `    return leaks(section["rows"][n - 1], things.get(n, {})) or [` -> `    return [`
    def test_a_goal_does_not_give_the_answer(self):
        words = lambda goal, label="Enter code": purpose.leaks({"element": "The invitation, and Join", "came to": goal}, {1: [{"label": label}]})
        for goal, said in (("use the codes a friend sent", ["codes"]), ("see who is joining", ["joining"]), ("tap what is in the corner", ["tap", "corner"]),
                           ("use the thing at the top right", ["top"]), ("open what is on the right", ["right"]), ("type the passcode", ["passcode"]),
                           ("read out the codewords", ["codewords"]),
                           ("find the right song without choosing", []), ("sing with a friend tonight", [])):
            self.assertEqual(words(goal), said, goal)
        self.assertEqual(words("hear something new", "New"), ["new"])
        self.assertEqual((words("find songs for you", "For you"), words("sing something for a friend", "For you")), (["for", "you"], []))
        self.start()
        self.commit(TEMPLATE.replace(INVITED, "enter the code a friend sent"))
        code, out = self.read()
        self.assertEqual(code, 1, out)
        self.assertIn("gives the answer away (enter, code)", out)
        self.assertFalse([w for w in self.asked("TAP") if "the code a friend sent" in w])

    # MEASURES (function): a goal that names the button in other words, which no word list would catch, is refused too, and no reader hears it
    # IF RED (3): stop the release; "put in the letters they were sent" would lead every reader to Enter code
    # SEEN RED: fleet-plugin/scripts/purpose.py: `or [g["words"] for g in said.get("giveaways", []) if g["row"] == n]` -> `or []`
    def test_other_words_for_the_button_are_caught(self):
        self.start()
        said = json.loads(os.environ["SAID"])
        os.environ["SAID"] = json.dumps({**said, "giveaways": [{"row": 3, "words": "the letters they were sent"}]})
        self.commit(TEMPLATE.replace(INVITED, "put in the letters they were sent"))
        code, out = self.read()
        self.assertEqual(code, 1, out)
        self.assertIn("gives the answer away (the letters they were sent). Say what they want as they would to a friend", out)
        self.assertFalse([w for w in self.asked("TAP") if "letters" in w])

    # MEASURES (function): something as frequent as the main thing is put to readers when they would not start with it, and not when they would
    # IF RED (3): stop the release; a control marked "most visits" would never be tested
    # SEEN RED: fleet-plugin/scripts/purpose.py: `and main != [n] and not (n in main and begun(section, seen, things, [n]) >= MOST):` -> `and n not in main:`
    def test_a_frequent_thing_is_tested_too(self):
        often = recorded(TEMPLATE[TEMPLATE.index("| Songs |"):], f"| The code, and Join | someone invited | {INVITED} | most visits | |\n")
        reading = copy.deepcopy(REAL["after"])
        reading["said"]["items"] = [{**i, "row": {3: 2, 2: 1}.get(i["row"], i["row"])} for i in reading["said"]["items"]]
        reading["goals"][INVITED] = [tap("nothing")] * 3
        self.assertIn("would not find The code, and Join. Readers would see no way to do it", " ".join(faults(reading, often)))
        for reader in reading["seen"]:
            reader.update(first_act="Enter code", first_number=1)
        reading["goals"]["sing something without choosing"] = [tap("Sing this now")] * 3
        self.assertNotIn("would not find The code, and Join", " ".join(faults(reading, often)))

    # MEASURES (function): a control in the record that no reader noticed is still asked about, and holds the screen until readers who want it find it
    # IF RED (3): stop the release; a button too faint to see would pass because nobody saw it
    # SEEN RED: fleet-plugin/scripts/purpose.py: `        if plain < MOST and main` -> `        if things.get(n) and plain < MOST and main`
    def test_a_thing_nobody_noticed_is_tested(self):
        reading = copy.deepcopy(REAL["after"])
        for reader in reading["seen"]:
            reader["controls"].pop(0)
            reader["first_number"] = 1
        reading["said"]["items"] = [{**i, "item": i["item"] - 1} for i in reading["said"]["items"] if i["item"] > 1]
        reading["placed"] = {purpose.spot("Enter code", "Sing", {}): 3}
        reading["goals"][INVITED] = [tap("nothing")] * 3
        self.assertIn("would not find The code, and Join. Readers would see no way to do it. Read a picture that has it: further down", " ".join(faults(reading)))
        reading["goals"][INVITED] = [tap("Enter code", near="Sing")] * 3
        self.assertEqual(faults(reading), [])

    # MEASURES (function): when two things have the same label, a tap counts only for the one it is beside, and a first act only for the one it names
    # IF RED (3): stop the release; one tap on Play would pass every button called Play
    # SEEN RED: fleet-plugin/scripts/purpose.py: `return key(label) if len(own.get(key(label), ())) == 1 else f"{key(label)} near {key(near)}"` -> `return key(label)`
    # SEEN RED: fleet-plugin/scripts/purpose.py: `for row, at in named if at == reading.get("first_number")} or {row for row, _ in named}` -> `for row, at in named[:1]}`
    def test_a_shared_label_counts_for_one_thing(self):
        self.start()
        play = lambda what: {"label": "Play", "place": "content", "purpose": what}
        seen = {"controls": [play("Start today's song."), play("Hear what a friend sang.")], "screen_for": "Singing.", "first_act": "Play", "first_number": 1}
        items = [{"reader": n, "item": i, "row": row, "agrees": True, "standard": True} for n in (1, 2, 3) for i, row in ((1, 1), (2, 2))]
        said = {"items": items, "main": [{"reader": n, "agrees": True} for n in (1, 2, 3)], "doubts": [], "giveaways": []}
        rows = TEMPLATE[TEMPLATE.index("| Today's song |"):]
        self.commit(TEMPLATE.replace(rows, "| Today's song | someone alone | sing without choosing | most visits | |\n| The other voices | a friend | hear a friend | many visits | |\n"))
        os.environ.update(SEEN=json.dumps(seen), SAID=json.dumps(said), TAP=json.dumps(tap("Play", "Play", "Today", "From friends")),
                          PLACED='{"taps": [{"tap": 1, "row": 1}, {"tap": 2, "row": 2}]}')
        self.assertIn("someone who came to hear a friend would not find The other voices. Readers would tap Play", self.read()[1])
        self.assertIn('{"tap": 1, "said": "Play", "near": "Today"}, {"tap": 2, "said": "Play", "near": "From friends"}', self.asked("PLACED")[0])
        (self.app / "home.png").write_bytes(b"another picture")
        os.environ.update(TAP=json.dumps(tap("Play", near="From friends")), PLACED='{"taps": [{"tap": 1, "row": 2}]}')
        self.assertEqual(self.read()[0], 0)
        (self.app / "home.png").write_bytes(b"a third")
        os.environ.update(SEEN=json.dumps({**seen, "first_number": 2}))
        self.assertIn("the screen is mainly for Today's song, and readers would start with Play", self.read()[1])

    # MEASURES (function): a goal that readers failed cannot be reworded until they pass with it, whatever the section is called by then
    # IF RED (3): stop the release; a builder could change the question and leave the screen as it is
    # SEEN RED: fleet-plugin/scripts/purpose.py: `if not kept and (holds_it or now - old) and not any(goal in r["won"] for r in later):` -> `if False:`
    # SEEN RED: fleet-plugin/scripts/purpose.py: `        if miss["screen"] == name:` -> `        if miss["screen"] != name:\n            continue\n        if True:`
    def test_a_failed_goal_is_not_reworded(self):
        self.start()
        found, easier = os.environ["TAP"], TEMPLATE.replace(INVITED, "answer an invitation")
        songs = TEMPLATE.replace(INVITED, "PLACE").replace("pick something that four friends can sing", INVITED).replace("PLACE", "pick a tune")
        os.environ.update(TAP=json.dumps(tap("Sing this now")), PLACED='{"taps": []}')
        self.assertIn("would not find The code, and Join", self.read()[1])
        os.environ["TAP"] = found
        (self.app / "home.png").write_bytes(b"another picture")
        for text, screen in ((easier, "Sing"), (songs, "Sing"), (easier.replace("## Sing", "## Singing"), "Singing"),
                             (TEMPLATE + easier[easier.index("## Sing"):].replace("## Sing", "\n## Singing"), "Singing")):
            self.commit(text)
            code, out = self.read(screen=f"{screen}, phone")
            self.assertEqual(code, 1, out)
            self.assertRegex(out, 'readers of sing who came to ".*" did not find .*, and that goal was then changed')
        self.commit()
        self.assertNotIn("then changed", self.read()[1])
        self.commit(easier)
        self.assertNotIn("then changed", self.read()[1])

    # MEASURES (function): a second screen of the same app is not held for the first one's goals, and neither is a row that went, which is named
    # IF RED (2): fix before release; one unfinished screen would stop work on every other
    # SEEN RED: fleet-plugin/scripts/purpose.py: `              or not (now & old or set(section["files"]) & set(miss["files"]) and miss["branch"] in (branch, ""))):` -> `              or False):`
    # SEEN RED: fleet-plugin/scripts/purpose.py: `    if gone:` -> `    if False:`
    def test_other_screens_are_left_alone(self):
        self.start()
        found = os.environ["TAP"]
        os.environ["TAP"] = json.dumps(tap("Sing this now"))
        self.read()
        os.environ["TAP"] = found
        (self.app / "js/map.js").write_text("draw()")
        self.git("add", "js")
        section = "\n" + TEMPLATE[TEMPLATE.index("## Sing"):].replace("## Sing", "## Map").replace("js/sing.js", "js/map.js")
        for old, new in ((INVITED, "meet that friend"), ("sing something without choosing", "start"), ("pick something that four friends can sing", "look around")):
            section = section.replace(old, new)
        self.commit(TEMPLATE + section)
        (self.app / "home.png").write_bytes(b"another picture")
        self.assertNotIn("then changed", self.read(screen="Map, phone")[1])
        self.commit(TEMPLATE[:TEMPLATE.index("| The code, and Join |")])
        out = self.read()[1]
        self.assertNotIn("then changed", out)
        self.assertIn("Readers did not find these, and their rows then went: The code, and Join.", out)

    # MEASURES (function): a screen that shares a style sheet with one readers failed, and has none of its things, is not held for it
    # IF RED (2): fix before release; one unfinished screen would hold every change to the app
    # SEEN RED: fleet-plugin/scripts/purpose.py: `not theirs & set(miss["lost"]) and all(` -> `False and all(`
    # RUN: python3 -m unittest discover -s fleet-plugin/tests -p test_purpose.py -k test_a_shared_style_sheet
    def test_a_shared_style_sheet_does_not_make_two_screens_one(self):
        self.start()
        os.environ.update(TAP=json.dumps(tap("Sing this now")), PLACED='{"taps": []}')
        self.assertIn("would not find The code, and Join", self.read()[1])
        section = "\n" + TEMPLATE[TEMPLATE.index("## Sing"):].replace("## Sing", "## Map").replace("The code, and Join", "The map").replace("| Songs |", "| Places |")
        for old, new in ((INVITED, "meet that friend"), ("sing something without choosing", "start"), ("pick something that four friends can sing", "look around")):
            section = section.replace(old, new)
        self.commit(TEMPLATE + section)
        (self.app / "home.png").write_bytes(b"another picture")
        self.assertNotIn("then changed", self.read(screen="Map, phone")[1])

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
    # SEEN RED: fleet-plugin/scripts/purpose.py: `(opened or {"seen": {}})["seen"].get(str(i)) == "yes"` -> `False`
    def test_what_it_opens_can_speak_for_it(self):
        self.start()
        os.environ.update(TAP=json.dumps(tap("Sing this now", "Enter code")), HERE='{"here": "no"}')
        then = ("--then", "The code, and Join", "code.png")
        self.assertIn("would not find The code, and Join", self.read()[1])
        self.assertIn("would not find The code, and Join", self.read(*then)[1])
        self.assertIn(f'You came to do this: {INVITED}. You were not sure where to go, tapped "Enter code", and this opened.', self.asked("HERE")[0])
        os.environ["HERE"] = '{"here": "yes"}'
        self.assertIn("would not find The code, and Join", self.read(*then)[1])
        (self.app / "code.png").write_bytes(b"what it opens, made plain")
        self.assertNotIn("would not find The code, and Join", self.read(*then)[1])

    # MEASURES (feature): something further down is found by the readers who would scroll, once they are shown what is there
    # IF RED (2): fix before release; whatever is below the first screenful would have to be moved up, or made larger
    # SEEN RED: fleet-plugin/scripts/purpose.py: `or below and known.get(spot(below["tap"], below["near"], own)) == n):` -> `or False):`
    def test_further_down_is_still_on_the_screen(self):
        self.start()
        os.environ["TAP"] = json.dumps(tap("scroll"))
        self.assertIn("would not find The code, and Join. Readers would scroll away from it", self.read()[1])
        os.environ["TAP"] = json.dumps(tap("Enter code"))
        out = self.read("--further", "code.png")[1]
        self.assertNotIn("would not find The code, and Join", out)
        self.assertIn(f"scrolled down, and this is what you see. You came here to do this: {INVITED}.", " ".join(self.asked("TAP")))

    # MEASURES (function): a thing that is not in the first screenful is asked about where it is, also of readers who would not have scrolled
    # IF RED (2): fix before release; whoever tapped the first scene they saw would fail every shelf below it
    # SEEN RED: fleet-plugin/scripts/purpose.py: `if len(things.get(n, {})) < MOST or "scroll" in` -> `if "scroll" in`
    def test_what_is_only_further_down_is_asked_about_there(self):
        self.start()
        said = json.loads(os.environ["SAID"])
        os.environ.update(SAID=json.dumps({**said, "items": [{**i, "row": -1 if i["row"] == 3 else i["row"]} for i in said["items"]]}),
                          TAP=json.dumps(tap("Sing this now")), PLACED='{"taps": [{"tap": 1, "row": 3}]}')
        self.assertIn("would not find The code, and Join", self.read()[1])
        os.environ["TAP"] = json.dumps(tap("Join a friend"))
        self.assertNotIn("would not find The code, and Join", self.read("--further", "code.png")[1])


    # MEASURES (function): the way to a screen is made of labels in the app's code, so it has no room for a hint
    # IF RED (2): fix before release; the brief could say what to look for
    # SEEN RED: fleet-plugin/scripts/purpose.py: `for s in not_labels(section["from"])]` -> `for s in []]`
    # SEEN RED: fleet-plugin/scripts/purpose.py: `len(s.split()) <= 4 for s in names)` -> `True for s in names)`
    def test_the_way_here_is_labels_only(self):
        held = lambda path: any("`From:`" in g for g in purpose.gaps({**SECTION, "from": path}))
        self.assertEqual([held(p) for p in ("open", "Library > Enter code", "", "Where friends join by code")], [False, False, True, True])
        self.start()
        self.commit(TEMPLATE.replace("From: open", "From: Library > Friends join by code".replace(" by code", " by")))
        self.assertIn("its `From:` line says Friends join by, and that is no label", self.read()[1])
        self.commit(TEMPLATE.replace("From: open", "From: Library > an item"))
        self.assertNotIn("is no label", self.read()[1])
        self.assertIn('You opened it and tapped "Library", then one of the things on it, and this is what you see.', self.asked("SEEN")[0])

    # MEASURES (function): once readers failed a screen, the way here cannot be changed for a new picture until it passes as it was
    # IF RED (3): stop the release; the brief could be adjusted, picture after picture, until the readers pass
    # SEEN RED: fleet-plugin/scripts/purpose.py: `        if (miss["from"] != section["from"] and not miss["clean"]` -> `        if (False`
    def test_the_way_here_is_not_adjusted_after_a_failure(self):
        self.start()
        text = "".join(line for line in TEMPLATE.splitlines(True) if not line.startswith("| Songs |"))
        said = json.loads(os.environ["SAID"])
        os.environ["SAID"] = json.dumps({**said, "items": [{**i, "row": {3: 2, 2: 1}.get(i["row"], 1)} for i in said["items"]]})
        found, moved = os.environ["TAP"], text.replace("From: open", "From: Library")
        os.environ["TAP"] = json.dumps(tap("Sing this now"))
        self.commit(text)
        self.assertEqual(self.read()[0], 1)
        os.environ["TAP"] = found
        self.commit(moved)
        (self.app / "home.png").write_bytes(b"another picture")
        self.assertIn("told the way here is `open` failed the screen, and From was then changed", self.read()[1])
        self.commit(text)
        self.assertEqual(self.read()[0], 0)
        self.commit(moved)
        (self.app / "home.png").write_bytes(b"a third")
        self.assertEqual(self.read()[0], 0)

    # MEASURES (function): readers told another line about the app are matched to the record afresh, not by what was made of the first ones
    # IF RED (3): stop the release; the new readers' answers would be read as other people's, item by item
    # SEEN RED: fleet-plugin/scripts/purpose.py: `"judged", picture=sha, section=section["sha"], of=of(seen))` -> `"judged", picture=sha, section=section["sha"])`
    # SEEN RED: fleet-plugin/scripts/purpose.py: `latest("judged", picture=sha, section=section["sha"], of=of(read["seen"]))` -> `latest("judged", picture=sha, section=section["sha"])`
    def test_new_readings_are_matched_afresh(self):
        self.start()
        self.read()
        (self.app / "manifest.json").write_text('{"description": "Old songs, in parts."}')
        self.git("add", "manifest.json")
        self.commit(main=True)
        seen = json.loads(os.environ["SEEN"])
        os.environ["SEEN"] = json.dumps({**seen, "controls": seen["controls"][::-1]})
        self.read()
        self.assertEqual((len(self.asked("SEEN")), len(self.asked("SAID"))), (6, 2))
        rows = {name: purpose.screens.rows(name) for name in ("readers", "judged", "goals", "placed")}
        rows["judged"].pop()
        with mock.patch.object(purpose.screens, "rows", lambda name: rows.get(name, [])):
            self.assertIsNone(purpose.findings(SECTION, rows["readers"][-1]["picture"], "Old songs, in parts."))

    # MEASURES (function): the builder is told when the readers had no line about the app, and where to write one
    # IF RED (1): file it; readers would know less than a newcomer does, and nobody would know why they were puzzled
    # SEEN RED: fleet-plugin/scripts/purpose.py: `        print(untold(main_branch))` -> `        pass`
    def test_an_app_with_no_line_is_named(self):
        self.start(line="")
        self.assertIn("origin/main has no description in manifest.json or index.html. Give it one", self.read()[1])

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
    # SEEN RED: fleet-plugin/scripts/purpose.py: `    if main and len(first) >= MOST: ` -> `    if len(first) >= MOST and first[0]: `
    def test_a_screen_with_nothing_on_it_is_held(self):
        nothing = {"seen": [{"controls": [], "screen_for": "", "first_act": "", "first_number": 0}] * 3, "goals": {g: [tap("nothing")] * 3 for g in REAL["after"]["goals"]},
                   "said": {"items": [], "main": [], "doubts": [], "giveaways": []}, "placed": {}}
        self.assertIn("the screen is mainly for Today's song, and readers would start with nothing they could see", " ".join(faults(nothing)))

    # MEASURES (function): the same picture is read once, so nobody can ask again until the answer suits them, and a second look is free
    # IF RED (2): fix before release; a builder could retry a refusal away
    # SEEN RED: fleet-plugin/scripts/purpose.py: `if not latest("goals", picture=read["picture"], app=read["app"], goal=g)]` -> `if g]`
    def test_the_first_readings_stand(self):
        self.start()
        os.environ["TAP"] = json.dumps(tap("Sing this now"))
        first = self.read()
        os.environ.update(SEEN=json.dumps(REAL["before"]["seen"][0]), TAP=json.dumps(tap("Enter code")))
        again = self.read()
        self.assertIn("would not find The code, and Join", first[1])
        self.assertEqual(again[1].replace("$0.000", ""), first[1].replace("$0.010", ""))
        self.assertEqual((len(self.asked("SEEN")), len(self.asked("TAP"))), (3, 6))


if __name__ == "__main__":
    unittest.main()
