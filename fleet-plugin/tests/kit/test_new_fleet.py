"""kit/new_fleet.py on a made-up GitHub: a fake `gh` that logs what it is asked."""
import json
import os
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

KIT = Path(__file__).resolve().parents[2] / "kit"

FAKE = r'''#!/usr/bin/env python3
import json, os, subprocess, sys
from pathlib import Path
home = Path(os.environ["FAKE_GH"])
args = sys.argv[1:]
with open(home / "log", "a") as log:
    log.write(json.dumps(args) + "\n")
bare = home / "remote.git"
if args[:3] == ["api", "-i", "user"]:
    print("HTTP/2.0 200 OK\nX-Oauth-Scopes: repo, workflow\n\n" + json.dumps({"login": "someone"}))
elif args[:2] == ["repo", "list"]:
    row = lambda n, private: {"nameWithOwner": "someone/" + n, "isPrivate": private, "isArchived": False,
                              "isFork": False, "defaultBranchRef": {"name": "main"}, "description": ""}
    print(json.dumps([row("first-app", False), row("second-app", False), row("secret-app", True)]))
elif args[:2] == ["repo", "create"]:
    subprocess.run(["git", "init", "-q", "--bare", "-b", "main", str(bare)], check=True)
elif args[:2] == ["repo", "clone"]:
    subprocess.run(["git", "clone", "-q", str(bare), args[3]], check=True, capture_output=True)
elif args[0] == "api" and args[1].startswith("repos/") and "-X" not in args:
    sys.exit(0 if bare.exists() else 1)
elif args[:2] == ["run", "list"]:
    print(json.dumps([{"status": "completed", "conclusion": "success", "url": "u"}]))
'''


class NewFleet(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        t = Path(self.tmp.name).resolve()
        (t / "bin").mkdir()
        (t / "bin/gh").write_text(FAKE)
        (t / "bin/gh").chmod(0o755)
        (t / "bin/claude").write_text("#!/bin/sh\necho '[]'\n")
        (t / "bin/claude").chmod(0o755)
        self.gh, self.state, self.folder = t, t / "state", t / "my fleet"
        self.env = {**os.environ, "PATH": f"{t / 'bin'}{os.pathsep}{os.environ['PATH']}", "FAKE_GH": str(t),
                    "FLEET_STATE_DIR": str(self.state), "GIT_AUTHOR_NAME": "t", "GIT_AUTHOR_EMAIL": "t@example.org",
                    "GIT_COMMITTER_NAME": "t", "GIT_COMMITTER_EMAIL": "t@example.org"}

    def fleet(self, *args):
        return subprocess.run([sys.executable, str(KIT / "new_fleet.py"), *args, "--folder", str(self.folder),
                               "--wait", "5"], env=self.env, cwd=self.gh, capture_output=True, text=True, timeout=60)

    def asked(self):
        return [json.loads(l) for l in (self.gh / "log").read_text().splitlines()]

    def changes(self):
        return [a for a in self.asked() if a[:2] in (["repo", "create"], ["workflow", "run"]) or "-X" in a]

    APPS = ("create", "--app", "someone/first-app", "--app", "someone/second-app")

    # MEASURES (feature): a private repository is never offered as an app or written into a public fleet
    # IF RED (3): stop the release; a private project's name would be published
    # SEEN RED: fleet-plugin/kit/new_fleet.py: `if x.get("isPrivate") is False and` -> `if`
    def test_a_private_repository_is_never_listed(self):
        r = self.fleet("list")
        self.assertIn("someone/first-app", r.stdout, r.stdout + r.stderr)
        self.assertNotIn("secret-app", r.stdout)
        r = self.fleet(*self.APPS, "--app", "someone/secret-app", "--yes")
        self.assertNotEqual(r.returncode, 0)
        self.assertEqual(self.changes(), [])

    # MEASURES (feature): nothing is made until the person says yes, after being told it will be public
    # IF RED (3): stop the release
    # SEEN RED: fleet-plugin/kit/new_fleet.py: `    if not yes:` -> `    if False:`
    def test_nothing_is_created_before_the_yes(self):
        r = self.fleet(*self.APPS)
        self.assertIn("public", r.stdout, r.stdout + r.stderr)
        self.assertEqual(self.changes(), [])
        self.assertFalse(self.folder.exists())
        self.assertFalse((self.state / "config.json").exists())

    # MEASURES (feature): yes makes a fleet holding only their apps, and running it again changes nothing
    # IF RED (2): fix before merging; a second run could overwrite someone's fleet
    # SEEN RED: fleet-plugin/kit/new_fleet.py: `    if there:` -> `    if False:`
    def test_a_second_run_changes_nothing(self):
        r = self.fleet(*self.APPS, "--yes")
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
        made = json.loads((self.folder / "fleet.json").read_text())
        self.assertEqual([a["repository"] for a in made["apps"]], ["someone/first-app", "someone/second-app"])
        self.assertNotIn("bhwilkoff/Ear", json.dumps(made))
        config = json.loads((self.state / "config.json").read_text())
        self.assertEqual(config["fleet_checkout"], str(self.folder))
        before, snapshot = len(self.changes()), (self.folder / "fleet.json").read_text()
        r = self.fleet(*self.APPS, "--yes")
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
        self.assertEqual(len(self.changes()), before)
        self.assertEqual((self.folder / "fleet.json").read_text(), snapshot)

    # MEASURES (function): one app is not made into a fleet
    # IF RED (1): fix when next touched
    # SEEN RED: fleet-plugin/kit/new_fleet.py: `if len(chosen) < 2:` -> `if len(chosen) < 1:`
    def test_one_app_is_told_why_and_nothing_is_made(self):
        r = self.fleet("create", "--app", "someone/first-app", "--yes")
        self.assertIn("second app", r.stdout, r.stdout + r.stderr)
        self.assertEqual(self.changes(), [])


if __name__ == "__main__":
    unittest.main()
