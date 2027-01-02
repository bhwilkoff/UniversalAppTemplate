"""Only what a change brought holds a merge (compare.py), and what holds a store release (grid.py, Decisions 077 and 078).

The reader of pictures here is a stand-in: what it says of each picture is set by the test, so these measure what is made of its
answers, which pictures it is given, and when it is not asked at all."""
import base64
import json
import os
import subprocess
import sys
import unittest
from pathlib import Path
from unittest import mock

from helpers import PLUGIN

sys.path.insert(0, str(PLUGIN / "scripts"))
import compare  # noqa: E402
from shots import store  # noqa: E402
import grid  # noqa: E402
import layout  # noqa: E402
import purpose  # noqa: E402
import screens  # noqa: E402
import test_grid  # noqa: E402
from test_grid import APP, RECORD, png  # noqa: E402

PHONES = {"iPhone": (1170, 2532), "Duo open": (2853, 2007), "Duo closed": (1398, 2034), "iPad": (2064, 2752), "iPad sideways": (2752, 2064),
          "Mac": (2400, 1600)}
CONTROL = {n: compare.shown(layout.CONTROL / f"{n}.png")["source"]["data"] for n in ("right", "broken")}


def fault(what, before, device=1, plain="yes", kind="edge"):
    return {"device": device, "kind": kind, "where": "the card", "what": what, "plain": plain, "before": before}


class Reader:
    """Answers the control pages rightly, unless told to be blind, and the app's pictures with what the test says."""
    def __init__(self, faults=(), claims=None, blind=False):
        self.faults, self.claims, self.blind, self.asked = list(faults), claims or {}, blind, []

    def __call__(self, model, system, content, schema):
        pictures = [c["source"]["data"] for c in content if c["type"] == "image"]
        if pictures[-1] == CONTROL["broken"]:
            old = "yes" if pictures[0] == CONTROL["broken"] else "no"
            return {"faults": [] if self.blind else [fault("The words touch the edge", old)], "claims": []}, 0
        self.asked.append(content)
        told = json.loads(content[0]["text"].split("Claims: ", 1)[1])
        return {"faults": self.faults, "claims": [{"claim": c["claim"], "before": self.claims[c["what"]]} for c in told if c["what"] in self.claims]}, 0


class Change(test_grid.Grid):
    # unittest would run a base class that is imported by name, so it is reached through its module
    """An app with a picture of each device of one pane before a change, and after it."""
    def setUp(self):
        super().setUp()
        self.bare = self.tmp / "o" / "sing.git"
        subprocess.run(["git", "init", "-q", "--bare", str(self.bare)], check=True, capture_output=True)
        self.git("remote", "set-url", "origin", str(self.bare))
        self.pictured = 0

    def sha(self):
        return subprocess.run(["git", "rev-parse", "HEAD"], cwd=self.app, capture_output=True, text=True).stdout.strip()

    def change(self, text="VStack(spacing: 9) {"):
        before = self.sha()
        self.commit({"apple/Part.swift": APP["apple/Part.swift"].replace("VStack {", text)})
        return before

    def picture(self, ref="HEAD", devices=PHONES, mark=None, surface="PartPane"):
        """File a picture of a screen as the code at a commit has it, on each device."""
        self.pictured += 1
        looks = {(p["surface"], p["shape"]): p["look"] for p in grid.survey(self.app, ref)}
        for device in devices:
            path = png(self.tmp / f"{surface}-{device}-{self.pictured}.png", *PHONES[device], (mark or f"{self.pictured}").encode() + device.encode())
            screens.add("cells", [{"app": "sing", "surface": surface, "shape": device, "look": looks[surface, device], "path": str(path),
                                   "picture": purpose.digest(path), "faults": [], "section": "part", "at": 0}])

    def held(self, base, reader, found=(), older=None):
        record = purpose.parse(RECORD)
        return compare.holds("o/sing", base, self.sha(), ["apple/Part.swift"], record, record, found, older, reader, self.app)

    # MEASURES (feature): a fault the change brought holds the merge, and one the screen had before does not: it goes on the fix list
    # IF RED (3): stop the release; either a broken change merges, or an old problem still blocks every fix
    # SEEN RED: fleet-plugin/scripts/compare.py: `if f["before"] == "yes" and look[k]["before"]:` -> `if False:`
    # SEEN RED: fleet-plugin/scripts/compare.py: `if f["before"] == "yes" and look[k]["before"]:` -> `if True:`
    # RUN: python3 -m unittest discover -s fleet-plugin/tests -p test_compare.py -k test_only_what_the_change_brought_holds
    def test_only_what_the_change_brought_holds(self):
        self.picture()
        base = self.change()
        self.picture()
        older = []
        said = self.held(base, Reader([fault("The button is cut", "no"), fault("The title is faint", "yes")]), older=older) or ""
        self.assertIn("The button is cut", said)
        self.assertNotIn("The title is faint", said)
        self.assertEqual({e["what"] for e in older}, {"The title is faint (the card)"})
        (self.state / "screens" / "compared.jsonl").unlink()
        self.assertIsNone(self.held(base, Reader([fault("The title is faint", "yes"), fault("The gap is odd", "no", plain="no")])))

    # MEASURES (function): the reader is given the picture of the code before and the picture of the code after, and a picture of neither passes for one:
    # with none from before, a fault counts as new, whatever anyone says
    # IF RED (3): stop the release; an author could choose a "before" that has the fault and merge it as old
    # SEEN RED: fleet-plugin/scripts/compare.py: `was_at = (*key, old["look"]) if old else None` -> `was_at = (*key, p["look"]) if old else None`
    # RUN: python3 -m unittest discover -s fleet-plugin/tests -p test_compare.py -k test_the_author_does_not_choose_the_before
    def test_the_author_does_not_choose_the_before(self):
        base = self.change()
        self.picture()
        said = self.held(base, Reader([fault("The title is faint", "yes")])) or ""
        self.assertIn("The title is faint", said)
        self.assertIn("no picture from before the change", said)

    # MEASURES (function): a changed screen with no picture of it as it is now holds, so nothing merges unseen
    # IF RED (3): stop the release; "not seen: the open Duo" would merge again
    # SEEN RED: fleet-plugin/scripts/compare.py: `    if unseen:` -> `    if False:`
    # RUN: python3 -m unittest discover -s fleet-plugin/tests -p test_compare.py -k test_a_changed_screen_needs_a_fresh_picture
    def test_a_changed_screen_needs_a_fresh_picture(self):
        self.picture()
        base = self.change()
        self.picture(devices=[d for d in PHONES if d != "Duo open"])
        self.assertIn("PartPane on Duo open: no picture of it as it is now", self.held(base, Reader()) or "")

    # MEASURES (function): pictures that are the same to the pixel cost no call, and what was found on them is old
    # IF RED (2): fix before release; a change that draws nothing new would spend the owner's usage, or be blocked for what was there
    # SEEN RED: fleet-plugin/scripts/compare.py: `if p["before"] and identical(p["before"], p["after"])}` -> `if False}`
    # RUN: python3 -m unittest discover -s fleet-plugin/tests -p test_compare.py -k test_the_same_picture_is_not_asked_about
    def test_the_same_picture_is_not_asked_about(self):
        self.picture(mark="same")
        base = self.change()
        self.picture(mark="same")
        reader, older = Reader(), []
        seen = purpose.digest(screens.rows("cells")[-1]["path"])
        self.assertIsNone(self.held(base, reader, found=[("Sing, Mac", "the box has no style", seen)], older=older))
        self.assertEqual((reader.asked, [e["what"] for e in older]), ([], ["the box has no style"]))

    # MEASURES (feature): a reviewer's finding holds when the old picture does not have it, and goes to the fix list when it does; the author's word is not taken
    # IF RED (3): stop the release; a finding could be waved off, or every old one would block
    # SEEN RED: fleet-plugin/scripts/compare.py: `if old.get(what) and look[k]["before"]:` -> `if True:`
    # RUN: python3 -m unittest discover -s fleet-plugin/tests -p test_compare.py -k test_a_reviewers_finding_is_checked_against_the_old_picture
    def test_a_reviewers_finding_is_checked_against_the_old_picture(self):
        self.picture()
        base = self.change()
        self.picture()
        seen = purpose.digest(screens.rows("cells")[-1]["path"])
        found = [("Part, Mac", "Finding: the box has no style", seen)]
        for answer, holds in (({}, True), ({"Finding: the box has no style": "no"}, True), ({"Finding: the box has no style": "yes"}, False)):
            (self.state / "screens" / "compared.jsonl").unlink(missing_ok=True)
            older = []
            self.assertEqual(bool(self.held(base, Reader(claims=answer), found, older)), holds, answer)
            self.assertEqual(bool(older), not holds, answer)

    # MEASURES (function): a reader that cannot tell a broken page from a right one judges nothing, and nobody can ask again for a better answer
    # IF RED (3): stop the release; a change would merge on the word of a reader that sees nothing
    # SEEN RED: fleet-plugin/scripts/compare.py: `        raise RuntimeError(wrong)` -> `        pass`
    # SEEN RED: fleet-plugin/scripts/compare.py: `if found and set(claims) <= set(found["claims"]):` -> `if False:`
    # RUN: python3 -m unittest discover -s fleet-plugin/tests -p test_compare.py -k test_the_reader_is_held_to_account
    def test_the_reader_is_held_to_account(self):
        self.picture()
        base = self.change()
        self.picture()
        with self.assertRaisesRegex(RuntimeError, "did not call the words against their cards a new fault"):
            self.held(base, Reader(blind=True))
        (self.state / "screens" / "comparing.jsonl").unlink()
        self.assertTrue(self.held(base, Reader([fault("The button is cut", "no")])))
        self.assertTrue(self.held(base, Reader()), "the first answer stands")

    # MEASURES (function): the pictures the app publishes on its screens branch are the old picture, for the code they were taken from
    # IF RED (3): stop the release; with no old picture every old problem would count as new again
    # SEEN RED: fleet-plugin/scripts/compare.py: `    if git("fetch", "-q", "--depth=1", "origin", store.BRANCH).returncode:` -> `    if True:`
    # RUN: python3 -m unittest discover -s fleet-plugin/tests -p test_compare.py -k test_the_published_picture_is_the_old_one
    def test_the_published_picture_is_the_old_one(self):
        looks = {(p["surface"], p["shape"]): p["look"] for p in grid.survey(self.app)}
        branch = self.tmp / "branch"
        branch.mkdir()
        rows = {}
        for device, size in PHONES.items():
            png(branch / f"{device}.png", *size, b"old" + device.encode())
            rows[device] = {"surface": "PartPane", "shape": device, "file": f"{device}.png", "key": f"{looks['PartPane', device]}.a.b.1"}
        (branch / "manifest.json").write_text(json.dumps({"pairs": rows}))
        for args in (["init", "-q", "-b", "screens"], ["add", "-A"], ["commit", "-qm", "s"], ["push", "-q", str(self.bare), "screens"]):
            subprocess.run(["git", *args], cwd=branch, check=True, capture_output=True)
        base = self.change()
        self.picture()
        self.assertIsNone(self.held(base, Reader([fault("The title is faint", "yes")])))

    def drawn(self, folder, system, text, ref="HEAD"):
        """File a set's picture of the screen as the code at a commit has it, drawn on a system."""
        kept = store.Set(folder)
        looks = {(p["surface"], p["shape"]): p["look"] for p in grid.survey(self.app, ref)}
        for device, size in PHONES.items():
            path = png(self.tmp / f"{system}-{text}-{device}.png", *size, text.encode() + device.encode())
            kept.keep("PartPane", device, path, key=f"{looks['PartPane', device]}.a.b.1", commit="c", source=f"headless Chrome 1 on {system}",
                      build="web:local", size=size, words="w", hashed="h")
        kept.save()

    # MEASURES (function): a picture one system drew is never compared with one another system drew, and the base taken where the branch was is
    # IF RED (3): stop the release; missing fonts would read as faults the change brought, and hold merges for what nobody changed
    # SEEN RED: fleet-plugin/scripts/compare.py: `(by is ANY or source[key].system == by)` -> `True`
    # RUN: python3 -m unittest discover -s fleet-plugin/tests -p test_compare.py -k test_two_systems
    def test_two_systems_pictures_are_not_compared(self):
        base = self.sha()
        with mock.patch.dict(os.environ, {"SHOTS_HOME": str(self.tmp / "sets")}):
            branch = self.tmp / "branch"                    # the published set, drawn on a Mac
            self.drawn(branch, "Darwin", "old")
            for args in (["init", "-q", "-b", "screens"], ["add", "-A"], ["commit", "-qm", "s"], ["push", "-q", str(self.bare), "screens"]):
                subprocess.run(["git", *args], cwd=branch, check=True, capture_output=True)
            self.change()
            self.drawn(store.home() / "sing", "Linux", "new")
            reader = Reader([fault("The title is faint", "yes")])
            self.assertIn("different systems", self.held(base, reader) or "")
            self.assertEqual(reader.asked, [])
            self.drawn(store.home() / "sing" / "before", "Linux", "old", base)
            self.assertIsNone(self.held(base, reader))
            self.assertTrue(reader.asked)

    # MEASURES (function): older findings are added to the fix list once, and the list is written to the base branch
    # IF RED (3): stop the release; an old problem would be let through and then forgotten
    # SEEN RED: fleet-plugin/scripts/compare.py: `        if key not in known:` -> `        if False:`
    # RUN: python3 -m unittest discover -s fleet-plugin/tests -p test_compare.py -k test_the_fix_list_keeps_each_once
    def test_the_fix_list_keeps_each_once(self):
        calls = []
        entry = {"screen": "PartPane", "device": "Mac", "what": "faint", "look": "abc"}

        def gh(path, *args):
            calls.append((path, args))
            if not args:
                raise RuntimeError("gh: Not Found (HTTP 404)")
            return {}
        self.assertEqual(compare.write(gh, "o/sing", "main", [entry, dict(entry)], 7), 1)
        sent = next(a for a in calls[-1][1] if a.startswith("content="))[8:]
        written = json.loads(base64.b64decode(sent))
        self.assertEqual([(e["what"], e["pr"]) for e in written], [("faint", 7)])
        self.assertIn("branch=main", calls[-1][1])
        self.assertIsNone(compare.added(json.dumps(written), [entry], 8, "2026-12-30"))

    def full(self, ref="HEAD", surface="PartPane", clean=True):
        """A screen that passed on every device: pictured, with no fault, and known by newcomers."""
        looks = {(p["surface"], p["shape"]): p["look"] for p in grid.survey(self.app, ref)}
        name, section = next((n, s) for n, s in purpose.parse(self.text()).items() if surface in s["views"])
        devices = {shape: size for shape, size in PHONES.items() if (surface, shape) in looks}
        self.pictured += 1
        for device in devices:
            path = png(self.tmp / f"{surface}-{device}-{self.pictured}.png", *PHONES[device], f"{surface}{device}{self.pictured}".encode())
            screens.add("cells", [{"app": "sing", "surface": surface, "shape": device, "look": looks[surface, device], "path": str(path),
                                   "picture": purpose.digest(path), "faults": [], "at": 0, "section": name}])
            screens.add("read", [{"repo": "o/sing", "picture": purpose.digest(path), "screen": name, "clean": clean, "lost": {},
                                  "section": section["sha"]}])

    def text(self):
        return (self.app / purpose.RECORD).read_text()

    # MEASURES (feature): a version goes to a store when what changed since the last one passed, every screen has a current picture, and no finding is open,
    # and not before; a screen that did not change need not have passed
    # IF RED (3): stop the release; a screen with an open finding, or unseen, would ship, or a release would wait for the whole backlog
    # SEEN RED: fleet-plugin/scripts/grid.py: `    if any(p["why"] for p in changed):` -> `    if False:`
    # SEEN RED: fleet-plugin/scripts/grid.py: `    if missing:` -> `    if False:`
    # SEEN RED: fleet-plugin/scripts/grid.py: `    if findings:` -> `    if False:`
    # SEEN RED: fleet-plugin/scripts/grid.py: `changed = [p for p in pairs if was.get((p["surface"], p["shape"])) != p["look"]]` -> `changed = pairs`
    # RUN: python3 -m unittest discover -s fleet-plugin/tests -p test_compare.py -k test_what_holds_a_release
    def test_what_holds_a_release(self):
        record = RECORD + "".join(f"\n## {name}\n\nFiles: apple/Songs.swift\nViews: {name}\nFrom: open\nFor: songs\n\n| Element | Who | Came to | How often | Owner |\n"
                                  "| --- | --- | --- | --- | --- |\n| Songs | a singer | find one | most visits | |\n"
                                  for name in sorted({p["surface"] for p in grid.survey(self.app)} - {"PartPane"}))
        self.commit({purpose.RECORD: record})
        out = self.sha()                                # 1.2.3 is out: this commit is where "changed" starts
        self.commit({"AppVersion.xcconfig": "MARKETING_VERSION = 1.2.4\n"})
        screens.base().mkdir(parents=True, exist_ok=True)
        (self.state / "ship").mkdir(exist_ok=True)
        (self.state / "ship" / "sing-1.2.3.json").write_text(json.dumps({"app": "sing", "version": "1.2.3", "commit": out, "at": 1}))
        for surface in sorted({p["surface"] for p in grid.survey(self.app)}):
            if surface != "PartPane":
                self.picture(devices=[d for d in PHONES if (surface, d) in {(p["surface"], p["shape"]) for p in grid.survey(self.app)}], surface=surface)
        self.assertIn("6 of", grid.holds_ship(self.app) or "")          # PartPane has no current picture
        self.full()
        self.assertIsNone(grid.holds_ship(self.app), "the others did not change, so a picture is enough")
        self.commit({"apple/Part.swift": APP["apple/Part.swift"].replace("VStack {", "VStack(spacing: 9) {")})
        self.assertIn("Changed since", grid.holds_ship(self.app) or "")
        self.full()
        self.assertIsNone(grid.holds_ship(self.app))
        look = next(p["look"] for p in grid.survey(self.app) if (p["surface"], p["shape"]) == ("PartPane", "Mac"))
        self.commit({compare.FIX_LIST: json.dumps([{"screen": "PartPane", "device": "Mac", "what": "The title is faint", "look": look, "pr": 7}])})
        self.assertIn("1 findings are open. First: PartPane on Mac (The title is faint, from #7)", grid.holds_ship(self.app) or "")
        self.commit({"apple/Part.swift": APP["apple/Part.swift"].replace("VStack {", "VStack(spacing: 12) {")})
        self.full()
        self.assertIsNone(grid.holds_ship(self.app), "it changed and passed since, so the entry is closed")
        (self.state / "ship" / "sing-1.2.3.json").unlink()      # with no record, the commit that first had the version before
        first = subprocess.run(["git", "rev-list", "--max-parents=0", "HEAD"], cwd=self.app, capture_output=True, text=True).stdout.strip()
        self.assertEqual(grid.baseline(self.app, "sing"), first)

    # MEASURES (function): a screen with nothing to tap says so and is not held for it, and saying so does not hide a control readers see
    # IF RED (2): fix before release; an idle TV page could never pass, or any screen could drop its controls with one line
    # SEEN RED: fleet-plugin/scripts/purpose.py: `if not section["rows"] and not section["idle"]:` -> `if not section["rows"]:`
    # SEEN RED: fleet-plugin/scripts/purpose.py: `    if main and len(first) >= MOST:` -> `    if len(first) >= MOST:`
    # RUN: python3 -m unittest discover -s fleet-plugin/tests -p test_compare.py -k test_a_screen_with_nothing_to_tap
    def test_a_screen_with_nothing_to_tap(self):
        section = purpose.parse("## Idle\n\nFiles: cast/index.html\nViews: page cast\nControls: none\nFrom: open\nFor: wait for a phone to send a film\n")["idle"]
        self.assertEqual(purpose.gaps(section), [])
        seen = [{"controls": [], "screen_for": "waiting for a film", "first_act": "", "first_number": 0}] * 3
        said = {"items": [], "main": [{"reader": n, "agrees": True} for n in (1, 2, 3)], "doubts": [], "giveaways": []}
        self.assertEqual(purpose.faults(section, seen, said, {}), [])
        control = {"label": "Play", "place": "content", "purpose": "plays"}
        seen = [{**s, "controls": [control], "first_act": "Play", "first_number": 1} for s in seen]
        said["items"] = [{"reader": n, "item": 1, "row": 0, "agrees": True, "standard": False} for n in (1, 2, 3)]
        self.assertEqual([f[1] for f in purpose.faults(section, seen, said, {})], ["Play has no row: who is it for, and what did they come to do?"])


for name in [n for n in vars(test_grid.Grid) if n.startswith("test_")]:
    setattr(Change, name, None)          # they run in their own file


if __name__ == "__main__":
    unittest.main()
