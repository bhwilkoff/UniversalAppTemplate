"""kit/new_fleet.py on a made-up GitHub: a fake `gh` that logs what it is asked."""
import fnmatch
import json
import os
import re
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
    print("HTTP/2.0 200 OK\nX-Oauth-Scopes: repo, workflow\n\n" + json.dumps({"login": "someone", "id": 4242}))
elif args[:2] == ["repo", "list"]:
    row = lambda n, private: {"nameWithOwner": "someone/" + n, "isPrivate": private, "isArchived": False,
                              "isFork": False, "defaultBranchRef": {"name": "main"}, "description": ""}
    print(json.dumps([row("first-app", False), row("second-app", False), row("secret-app", True)]))
elif args[:2] == ["repo", "create"]:
    subprocess.run(["git", "init", "-q", "--bare", "-b", "main", str(bare)], check=True)
elif args[:2] == ["repo", "clone"]:
    subprocess.run(["git", "clone", "-q", str(bare), args[3]], check=True, capture_output=True)
elif args[0] == "api" and "-X" in args:
    if not (home / "no-pages").exists():
        (home / "pages").write_text("on")
    else:
        sys.exit(1)
elif args[0] == "api":
    path = args[1]
    def has(spec):
        return bare.exists() and subprocess.run(["git", "-C", str(bare), "cat-file", "-e", spec],
                                                capture_output=True).returncode == 0
    if "reusable-fleet.yml?ref=" in path:
        sys.exit(1 if (home / "unreleased").exists() else 0)
    if path == "repos/someone/first-app":
        print(json.dumps({"template_repository": {"full_name": "bhwilkoff/UniversalAppTemplate"}}))
        sys.exit(0)
    if path.startswith("repos/someone/second-app"):
        if path.endswith("template_sync.json"):
            sys.exit(1)
        print(json.dumps({"template_repository": None}))
        sys.exit(0)
    if path == "repos/other/fleet":
        print(json.dumps({"owner": {"login": "other", "type": "User"}, "permissions": {"admin": True}}))
    elif path.endswith("/contents/data/fleet.json"):
        sys.exit(0 if (home / "collected").exists() else 1)
    elif path.endswith("/contents/fleet.json"):
        sys.exit(0 if has("main:fleet.json") else 1)
    elif path.endswith("/commits?per_page=1"):
        if not has("main"):
            print("gh: Git Repository is empty. (HTTP 409)", file=sys.stderr)
            sys.exit(1)
    elif path.endswith("/pages"):
        sys.exit(0 if (home / "pages").exists() else 1)
    elif bare.exists():
        print(json.dumps({"owner": {"login": "someone", "type": "User"}}))
    else:
        sys.exit(1)
elif args[:2] == ["workflow", "run"]:
    (home / "collected").write_text("yes")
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
                    "GIT_COMMITTER_NAME": "t", "GIT_COMMITTER_EMAIL": "t@example.org", "FLEET_KIT_REF": "",
                    "GIT_CONFIG_COUNT": "1", "GIT_CONFIG_KEY_0": f"url.{t / 'remote.git'}.insteadOf",
                    "GIT_CONFIG_VALUE_0": "https://github.com/someone/fleet.git"}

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
    # SEEN RED: fleet-plugin/kit/new_fleet.py: `if not yes:` -> `if False:`
    def test_nothing_is_created_before_the_yes(self):
        r = self.fleet(*self.APPS)
        self.assertIn("public", r.stdout, r.stdout + r.stderr)
        self.assertEqual(self.changes(), [])
        self.assertFalse(self.folder.exists())
        self.assertFalse((self.state / "config.json").exists())

    # MEASURES (feature): yes makes a fleet holding only their apps, and running it again changes nothing
    # IF RED (2): fix before merging; a second run could overwrite someone's fleet
    # SEEN RED: fleet-plugin/kit/new_fleet.py: `if there is not None and api(f"repos/{repo}/contents/fleet.json") is not None:` -> `if False:`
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

    # MEASURES (feature): a new fleet follows the released kit, never the template's main
    # IF RED (3): stop the release; an unreviewed push would run in a stranger's repository
    # SEEN RED: fleet-plugin/kit/new_fleet.py: `os.environ.get("FLEET_KIT_REF") or "v1"` -> `os.environ.get("FLEET_KIT_REF") or "main"`
    def test_the_callers_follow_v1(self):
        r = self.fleet(*self.APPS, "--yes")
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
        for name in ("collect.yml", "weekly.yml"):
            self.assertIn(".yml@v1\n", (self.folder / ".github/workflows" / name).read_text())

    # MEASURES (function): before the first release nobody is left with a fleet whose page cannot run
    # IF RED (2): fix before merging
    # SEEN RED: fleet-plugin/kit/new_fleet.py: `reusable-fleet.yml?ref={REF}") is None:` -> `reusable-fleet.yml?ref={REF}") == 0:`
    def test_nothing_is_made_before_the_kit_is_released(self):
        (self.gh / "unreleased").write_text("")
        r = self.fleet(*self.APPS, "--yes")
        self.assertIn("not released", r.stdout, r.stdout + r.stderr)
        self.assertEqual(self.changes(), [])

    # MEASURES (feature): without the yes, a fleet that already exists changes nothing on the machine either
    # IF RED (3): stop the release
    # SEEN RED: fleet-plugin/kit/new_fleet.py: `if yes is not True:` -> `if False:`
    def test_an_existing_fleet_is_not_set_up_without_the_yes(self):
        self.assertEqual(self.fleet(*self.APPS, "--yes").returncode, 0)
        (self.state / "config.json").unlink()
        r = self.fleet(*self.APPS)
        self.assertEqual(r.returncode, 2, r.stdout + r.stderr)
        self.assertFalse((self.state / "config.json").exists())

    # MEASURES (feature): a repository that is someone else's is never set up as yours
    # IF RED (3): stop the release
    # SEEN RED: fleet-plugin/kit/new_fleet.py: `if there is not None and not ours(there, login):` -> `if False:`
    def test_someone_elses_repository_is_refused(self):
        r = self.fleet(*self.APPS, "--repo", "other/fleet", "--yes")
        self.assertIn("someone else", r.stdout, r.stdout + r.stderr)
        self.assertEqual(self.changes(), [])

    # MEASURES (feature): a commit that cannot be made leaves nothing behind on GitHub
    # IF RED (2): fix before merging; the person is left with an empty repository
    # SEEN RED: fleet-plugin/kit/new_fleet.py: `run(["git", "commit", "-q", "-m", "My fleet"], cwd=folder, env=author())` -> `run(["git", "commit", "-q", "-m", "My fleet"], cwd=folder, env=author(), check=False)`
    def test_a_failed_commit_creates_nothing(self):
        self.env.update(GIT_CONFIG_COUNT="3", GIT_CONFIG_KEY_1="commit.gpgsign", GIT_CONFIG_VALUE_1="true",
                        GIT_CONFIG_KEY_2="gpg.program", GIT_CONFIG_VALUE_2="false")
        r = self.fleet(*self.APPS, "--yes")
        self.assertNotEqual(r.returncode, 0, r.stdout)
        self.assertEqual(self.changes(), [])
        self.assertFalse(self.folder.exists())

    # MEASURES (feature): the public first commit carries the GitHub account, never this machine's git name or address
    # IF RED (3): stop the release; a person's private address, or their computer's name, would be published
    # SEEN RED: fleet-plugin/kit/new_fleet.py: `run(["git", "commit", "-q", "-m", "My fleet"], cwd=folder, env=author())` -> `run(["git", "commit", "-q", "-m", "My fleet"], cwd=folder)`
    def test_the_public_commit_is_made_as_the_github_account(self):
        self.env.update(GIT_AUTHOR_NAME="Real Name", GIT_AUTHOR_EMAIL="private@home.example",
                        GIT_COMMITTER_NAME="Real Name", GIT_COMMITTER_EMAIL="me@my-laptop.local")
        r = self.fleet(*self.APPS, "--yes")
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
        who = subprocess.run(["git", "-C", str(self.gh / "remote.git"), "log", "--format=%an <%ae> %cn <%ce>", "main"],
                             capture_output=True, text=True).stdout.splitlines()
        self.assertEqual(who, ["someone <4242+someone@users.noreply.github.com> "
                               "someone <4242+someone@users.noreply.github.com>"])

    # MEASURES (feature): before the yes, the person is told what changes on their own machine and that their time zone is published
    # IF RED (2): hold the merge; skills would be installed and the brief repointed with no one told
    # SEEN RED: fleet-plugin/kit/new_fleet.py: `    print(ON_THIS_MACHINE.format(` -> `    str(ON_THIS_MACHINE.format(`
    # EXPECTS: docs/FLEET.md "says what will be public, and makes nothing until you say yes"
    def test_the_plan_says_what_changes_on_this_machine(self):
        r = self.fleet(*self.APPS)
        self.assertIn("time zone", r.stdout, r.stdout + r.stderr)
        self.assertIn("session brief will read that checkout", r.stdout)
        for skill in json.loads((KIT / "plugins.json").read_text())["core"]:
            self.assertIn(skill, r.stdout)

    # MEASURES (feature): machine settings that cannot be read stop the work before a public repository exists
    # IF RED (2): fix before merging; the person is left with a public repository, no page data, and a Python error
    # SEEN RED: fleet-plugin/kit/new_fleet.py: `_ = machine_config()` -> `_ = None`
    def test_unreadable_machine_settings_stop_it_before_anything_is_made(self):
        self.state.mkdir()
        (self.state / "config.json").write_text("{broken")
        r = self.fleet(*self.APPS, "--yes")
        self.assertEqual(r.returncode, 1, r.stdout + r.stderr)
        self.assertIn("cannot be read", r.stdout)
        self.assertNotIn("Traceback", r.stderr)
        self.assertEqual(self.changes(), [])
        self.assertFalse(self.folder.exists())

    # MEASURES (feature): a repository that was not made from the template is never offered the template's files as missing
    # IF RED (2): fix before merging; the page would call an unrelated project 68 files behind, and a sync would add them all
    # SEEN RED: fleet-plugin/kit/new_fleet.py: `**({} if a.get("from_template") else {"sync": {"add_new_files": False}})})` -> `})`
    def test_only_an_app_made_from_the_template_takes_new_files(self):
        r = self.fleet(*self.APPS, "--yes")
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
        made = {a["id"]: a for a in json.loads((self.folder / "fleet.json").read_text())["apps"]}
        self.assertNotIn("sync", made["first-app"])
        self.assertEqual(made["second-app"].get("sync"), {"add_new_files": False})

    # MEASURES (feature): a page that could not be turned on is said so, and running again finishes the fleet
    # IF RED (2): fix before merging
    # SEEN RED: fleet-plugin/kit/new_fleet.py: `        raise Stop(f"{repo} is made, but GitHub Pages` -> `        print(f"{repo} is made, but GitHub Pages`
    def test_a_failed_pages_step_is_not_silent(self):
        (self.gh / "no-pages").write_text("")
        r = self.fleet(*self.APPS, "--yes")
        self.assertEqual(r.returncode, 1, r.stdout + r.stderr)
        self.assertIn("Run this again", r.stdout)
        (self.gh / "no-pages").unlink()
        r = self.fleet(*self.APPS, "--yes")
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
        self.assertTrue((self.gh / "pages").exists())

    # MEASURES (function): the command runs unasked only to list, never to create or to run other Python
    # IF RED (3): hold the merge; a public repository could be made with no one asked
    # SEEN RED: fleet-plugin/commands/new.md: `/kit/new_fleet.py" list)` -> `/kit/new_fleet.py"*)`
    def test_only_the_list_is_preapproved(self):
        text = (KIT.parent / "commands/new.md").read_text()
        rules = re.findall(r"Bash\(((?:[^()]|\([^()]*\))*)\)", text.split("---")[1])
        self.assertTrue(rules)
        base = 'python3 "${CLAUDE_PLUGIN_ROOT}/kit/new_fleet.py"'
        for command in (base + " create --app a/b --app a/c --yes", base + " list --yes", "python3 x_new_fleet.py"):
            self.assertFalse([p for p in rules if fnmatch.fnmatchcase(command, p)], command)

    # MEASURES (feature): only the apps the person just confirmed are ever published
    # IF RED (3): stop the release; an app they left out would be made public
    # SEEN RED: fleet-plugin/kit/new_fleet.py: `if not written_for(folder, repo, chosen):` -> `if not (folder / "fleet.json").is_file():`
    def test_a_retry_with_other_apps_does_not_push_the_old_list(self):
        self.env["GIT_CONFIG_VALUE_0"] = "https://elsewhere.invalid/x.git"
        self.env["GIT_ALLOW_PROTOCOL"] = "file"
        self.assertEqual(self.fleet(*self.APPS, "--yes").returncode, 1)
        r = self.fleet("create", "--app", "someone/second-app", "--app", "someone/first-app", "--yes")
        self.assertIn("already has files", r.stdout, r.stdout + r.stderr)

    # MEASURES (feature): running again after a page that would not turn on also starts the first collection
    # IF RED (2): fix before merging; the page would stay empty for hours
    # SEEN RED: fleet-plugin/kit/new_fleet.py: `if api(f"repos/{repo}/contents/data/fleet.json") is None:` -> `if False:`
    def test_a_finishing_run_collects(self):
        (self.gh / "no-pages").write_text("")
        self.fleet(*self.APPS, "--yes")
        (self.gh / "no-pages").unlink()
        self.assertEqual(self.fleet(*self.APPS, "--yes").returncode, 0)
        self.assertIn(["workflow", "run", "collect.yml", "--repo", "someone/fleet"], self.asked())


if __name__ == "__main__":
    unittest.main()
