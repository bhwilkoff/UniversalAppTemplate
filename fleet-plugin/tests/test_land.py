"""land.py against a stand-in `gh` that answers from a file, which the test may change midway."""
import json
import os
import subprocess
import sys
import unittest

from helpers import SCRIPTS, Case

FAKE_GH = r"""#!/usr/bin/env python3
import json, os, sys
world = json.load(open(os.environ["WORLD"]))
path = sys.argv[2].split("?")[0]
if "PUT" in sys.argv:
    open(os.environ["MERGED"], "w").write(" ".join(sys.argv[2:])); print("{}"); sys.exit(0)
if path.endswith("/logs"):
    print("\n".join(f"2027-01-01T00:00:00.0Z line {n}" for n in range(200)) + "\n##[error]the real cause\n"
          + "\n".join(f"cleanup {n}" for n in range(200)))
    sys.exit(0)
calls = os.environ["WORLD"] + ".calls"
seen = open(calls).read().count("pulls/7\n") if os.path.exists(calls) else 0
open(calls, "a").write(path.split("/", 3)[-1] + "\n")
head = world["heads"][min(seen, len(world["heads"]) - 1)]
if path.endswith("pulls/7"):
    print(json.dumps({"number": 7, "state": "open", "updated_at": "2020-01-01T00:00:00Z",
                      "head": {"sha": head, "ref": "b"}, "base": {"ref": "main"}}))
elif path.endswith("check-runs"):
    sha = path.split("/")[-2]
    state, result = world["checks"][sha]
    print(json.dumps({"check_runs": [{"id": 5, "name": "test", "status": state, "conclusion": result,
                                       "app": {"slug": "github-actions"}, "html_url": "u"}]}))
elif path.endswith("actions/jobs/5"):
    print(json.dumps({"id": 5, "name": "test", "html_url": "https://x/job/5",
                      "steps": [{"name": "Set up", "conclusion": "success"}, {"name": "Unit tests", "conclusion": "failure"}]}))
elif path.endswith("/status"):
    print(json.dumps({"statuses": []}))
elif path.endswith("actions/runs") and "head_sha" in sys.argv[2]:
    print(json.dumps({"workflow_runs": []}))
elif path.endswith("/files") or path.endswith("/commits") or path.endswith("/comments"):
    print("[]")
elif path.endswith("actions/runs"):
    print(json.dumps({"workflow_runs": []}))
elif path.endswith("actions/workflows"):
    print(json.dumps({"total_count": 0, "workflows": []}))
else:
    sys.exit(1)
"""


class Land(Case):
    def setUp(self):
        super().setUp()
        (self.tmp / "bin").mkdir()
        (self.tmp / "bin" / "gh").write_text(FAKE_GH)
        (self.tmp / "bin" / "gh").chmod(0o755)
        self.env.update(PATH=f"{self.tmp / 'bin'}{os.pathsep}{self.env['PATH']}", WORLD=str(self.tmp / "world.json"),
                        MERGED=str(self.tmp / "merged"), FLEET_LAND_POLL="0.05")

    def land(self, heads=("aaa",), checks=None, *args):
        (self.tmp / "world.json").write_text(json.dumps(
            {"heads": list(heads), "checks": checks or {"aaa": ["completed", "success"]}}))
        r = subprocess.run([sys.executable, str(SCRIPTS / "land.py"), "7", "-R", "o/r", *args], env=self.env,
                           cwd=self.tmp, capture_output=True, text=True, timeout=60)
        merged = self.tmp / "merged"
        return r.returncode, r.stdout, merged.read_text() if merged.exists() else ""

    # MEASURES (feature): green checks end in a merge and one line
    # IF RED (2): fix before merging; a session told to wait with land.py would never get its merge
    # SEEN RED: fleet-plugin/scripts/land.py: `code = merge.main(args)` -> `code = 0`
    def test_green_merges_and_prints_one_line(self):
        code, out, merged = self.land()
        self.assertIn("sha=aaa", merged)
        self.assertEqual((code, out.strip()), (0, "Merged o/r#7 at aaa."))

    # MEASURES (function): a failure is quoted at its first error, not as the whole log
    # IF RED (2): fix before merging; the session would have to read logs to learn what broke
    # SEEN RED: fleet-plugin/scripts/land.py: `at = next((i for i, line in enumerate(lines) if ERROR.search(line)), None)` -> `at = None`
    def test_red_quotes_the_failing_step_and_the_error(self):
        code, out, merged = self.land(checks={"aaa": ["completed", "failure"]})
        self.assertEqual((code, merged), (1, ""))
        self.assertIn('step "Unit tests": https://x/job/5', out)
        self.assertIn("##[error]the real cause", out)
        self.assertLess(len(out.splitlines()), 20)

    # MEASURES (function): a push while waiting is waited for, and the old result is not merged
    # IF RED (3): stop; an unchecked commit would reach main
    # SEEN RED: fleet-plugin/scripts/land.py: `if not waiting and merge.gh(f"repos/{repo}/pulls/{a.number}")["head"]["sha"] == sha:` -> `if not waiting:`
    def test_a_push_midway_waits_for_the_new_commit(self):
        code, out, merged = self.land(heads=("aaa", "bbb"), checks={"aaa": ["completed", "failure"],
                                                                    "bbb": ["completed", "success"]})
        self.assertEqual(code, 0, out)
        self.assertIn("sha=bbb", merged)

    # MEASURES (function): a wait that outlasts its time ends and says what is missing
    # IF RED (2): fix before merging; land.py would run until the session ended
    # SEEN RED: fleet-plugin/scripts/land.py: `return 75, [f"pending: {repo}#{a.number}` -> `return 0, [f"done: {repo}#{a.number}`
    def test_out_of_time_is_pending(self):
        code, out, merged = self.land(("aaa",), {"aaa": ["in_progress", None]}, "--minutes", "0.002")
        self.assertEqual((code, merged), (75, ""))
        self.assertTrue(out.startswith("pending: o/r#7"), out)


if __name__ == "__main__":
    unittest.main()
