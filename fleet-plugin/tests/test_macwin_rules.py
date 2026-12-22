"""Which processes macwin may see or drive, and when it stops for a missing permission.

    python3 fleet-plugin/tests/test_macwin_rules.py

Compiles only macwin_src/rules.swift, which touches no window, event, or permission.
If one fails: an agent can photograph, click, or type into an app the owner has open, or
make macOS put a permission prompt in front of them.
"""
import json
import shutil
import subprocess
import tempfile
import unittest
from pathlib import Path

RULES = Path(__file__).resolve().parent.parent / "scripts" / "mac" / "macwin_src" / "rules.swift"
ASK = """
import Foundation
struct Question: Decodable { let command: String, pid: Int32, text: String?, jobs: [Job], ps: String, have: [Bool] }
let q = try JSONDecoder().decode(Question.self, from: FileHandle.standardInput.readDataToEndOfFile())
switch authorize(q.command, q.pid, text: q.text, jobs: q.jobs, table: parseProcesses(q.ps),
                 have: Permissions(screen: q.have[0], accessibility: q.have[1], events: q.have[2])) {
case .success(let t): print("0 allowed \\(t.pid)")
case .failure(let r): print("\\(r.code) \\(r.why)")
}
"""
THEN, NOW = "Mon Dec 21 09:00:00 2026", "Tue Dec 22 11:00:00 2026"
# 50 is a live macjob, 60 its job, 61 a helper of the job; 70 is the owner's Chrome.
PS = f"""    1     0 {THEN}
   50     1 {NOW}
   60    50 {NOW}
   61    60 {NOW}
   70     1 {THEN}
"""
JOB = {"macjob": 50, "macjob_started": NOW, "root": 60, "task": "t", "seen": {"60": NOW}}
EVERY = ["list", "shot", "tree", "press", "set", "focus", "type", "click", "scroll"]


@unittest.skipUnless(shutil.which("swiftc"), "swiftc is not installed")
class Rules(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        tmp = tempfile.TemporaryDirectory()
        cls.addClassCleanup(tmp.cleanup)
        cls.tmp = Path(tmp.name)
        (cls.tmp / "main.swift").write_text(ASK)
        subprocess.run(["swiftc", str(cls.tmp / "main.swift"), str(RULES), "-o", str(cls.tmp / "ask")], check=True)

    def ask(self, command, pid, jobs=(JOB,), ps=PS, have=(True, True, True), text="x"):
        r = subprocess.run([self.tmp / "ask"], text=True, capture_output=True, check=True, input=json.dumps(
            {"command": command, "pid": pid, "text": text, "jobs": list(jobs), "ps": ps, "have": list(have)}))
        code, why = r.stdout.strip().split(" ", 1)
        return int(code), why

    def test_the_owners_apps_are_refused_for_every_command(self):
        for command in EVERY:
            with self.subTest(command):
                code, why = self.ask(command, 70)
                self.assertEqual(code, 3)
                self.assertIn("not started by macjob", why)

    def test_a_jobs_process_and_its_children_are_allowed(self):
        self.assertEqual(self.ask("press", 60), (0, "allowed 60"))
        self.assertEqual(self.ask("press", 61), (0, "allowed 61"))

    def test_a_reused_number_is_refused(self):
        """The job's process ended and the owner opened an app that got its number."""
        self.assertEqual(self.ask("press", 60, ps=PS.replace(f"60    50 {NOW}", f"60     1 {THEN}"))[0], 3)

    def test_the_record_of_a_dead_macjob_allows_nothing(self):
        self.assertEqual(self.ask("press", 60, jobs=[{**JOB, "macjob_started": THEN}])[0], 3)
        self.assertEqual(self.ask("press", 60, jobs=[])[0], 3)

    def test_a_missing_permission_stops_the_command_by_name(self):
        for command, have, name in [("shot", (False, True, True), "Screen Recording"),
                                    ("tree", (True, False, True), "Accessibility"),
                                    ("press", (True, False, True), "Accessibility"),
                                    ("set", (True, False, True), "Accessibility"),
                                    ("focus", (True, False, True), "Accessibility"),
                                    ("type", (True, True, False), "sending events"),
                                    ("click", (True, True, False), "sending events"),
                                    ("scroll", (True, True, False), "sending events")]:
            with self.subTest(command):
                code, why = self.ask(command, 60, have=have)
                self.assertEqual(code, 4)
                self.assertIn(name, why)

    def test_typing_nothing_is_not_reported_as_typing(self):
        self.assertEqual(self.ask("type", 60, text="")[0], 2)

    def test_no_code_outside_the_rules_can_name_a_target(self):
        """What makes the checks unavoidable: main.swift would not compile without them."""
        (self.tmp / "forge").mkdir(exist_ok=True)
        forged = self.tmp / "forge" / "main.swift"
        forged.write_text("print(Target(70).pid)")
        r = subprocess.run(["swiftc", "-typecheck", str(forged), str(RULES)], capture_output=True, text=True)
        self.assertNotEqual(r.returncode, 0)
        self.assertIn("fileprivate", r.stderr)


if __name__ == "__main__":
    unittest.main()
