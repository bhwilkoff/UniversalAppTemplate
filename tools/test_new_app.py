#!/usr/bin/env python3
"""A fresh copy of the template, after tools/new_app.py. Run: python3 tools/test_new_app.py"""
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
# The tests that read the folders new_app.py changes.
AFTER = ["test_template_sync.py", "test_owners_browser.py", "test_runs_of_show.py", "test_agent_files.py",
         "test_outside_skills.py", "test_skill_licenses.py", "test_preflight.py"]


def copy_of_template(to: Path, origin: str) -> Path:
    names = subprocess.run(["git", "-C", str(ROOT), "ls-files", "-z", "--cached", "--others", "--exclude-standard"],
                           capture_output=True, text=True, check=True).stdout.split("\0")
    for name in filter(None, names):
        src = ROOT / name
        if src.is_file() or src.is_symlink():
            (to / name).parent.mkdir(parents=True, exist_ok=True)
            shutil.copy2(src, to / name, follow_symlinks=False)
    for args in (["init", "-q"], ["remote", "add", "origin", origin], ["add", "-A"]):
        subprocess.run(["git", "-C", str(to), *args], check=True, capture_output=True)
    return to


def dead_links(root: Path) -> set[tuple[str, str]]:
    out = set()
    for page in root.rglob("*.md"):
        for target in re.findall(r"\]\(\s*<?([^)\s>#]+)", page.read_text(encoding="utf-8", errors="replace")):
            if "://" not in target and not target.startswith("mailto:") and not (page.parent / target).exists():
                out.add((page.relative_to(root).as_posix(), target))
    return out


def run_new_app(root: Path, *args):
    return subprocess.run([sys.executable, str(root / "tools/new_app.py"), *args],
                          capture_output=True, text=True, timeout=60)


class FreshCopy(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.tmp = tempfile.TemporaryDirectory()
        cls.app = copy_of_template(Path(cls.tmp.name) / "app", "https://github.com/someone/my-app.git")
        cls.before = dead_links(cls.app)
        cls.done = run_new_app(cls.app)
        subprocess.run(["git", "-C", str(cls.app), "add", "-A"], check=True, capture_output=True)      # as its owner would commit it

    @classmethod
    def tearDownClass(cls):
        cls.tmp.cleanup()

    # MEASURES (feature): a new app does not carry the template's research, building notes, or plugin source
    # IF RED (2): hold the merge; every new app would publish the owner's building notes as its own
    # SEEN RED: tools/new_app.py: `"docs/research", "docs/maintaining",` -> `"docs/research",`
    # RUN: python3 tools/test_new_app.py FreshCopy.test_template_only_files_are_gone
    def test_template_only_files_are_gone(self):
        self.assertEqual(self.done.returncode, 0, self.done.stdout + self.done.stderr)
        self.assertFalse((self.app / "fleet-plugin").exists())
        self.assertFalse((self.app / "docs/research").exists())
        self.assertEqual(sorted(p.name for p in (self.app / "docs/maintaining").iterdir()),
                         ["OUTSIDE-SKILLS.md", "WRITING.md"])

    # MEASURES (feature): nobody who reads a new app's pages clicks a link to a page that was removed
    # IF RED (2): fix before merging
    # SEEN RED: tools/new_app.py: `return m[1] + ONLINE + rel + mark + anchor` -> `return m[0]`
    # RUN: python3 tools/test_new_app.py FreshCopy.test_no_link_goes_dead
    def test_no_link_goes_dead(self):
        self.assertEqual(sorted(dead_links(self.app) - self.before), [])

    # MEASURES (function): a new app's own checks pass on the day it is made
    # IF RED (2): hold the merge; every copy would start red
    # SEEN RED: tools/new_app.py: `KEEP = ["docs/maintaining/WRITING.md", "docs/maintaining/OUTSIDE-SKILLS.md"]` -> `KEEP = []`
    # RUN: python3 tools/test_new_app.py FreshCopy.test_the_copys_own_checks_pass
    def test_the_copys_own_checks_pass(self):
        self.assertTrue((self.app / "docs/maintaining/WRITING.md").is_file(), "the writing guide the checks read")
        # These are about the folders new_app.py changes; the browser's own tests run beside this file.
        env = {**{k: v for k, v in os.environ.items() if k != "AGENT_CHROME"}, "CI": "",
               "AGENT_CHROME_DIR": str(Path(self.tmp.name) / "no-browser")}
        for name in AFTER:
            r = subprocess.run([sys.executable, str(self.app / "tools" / name)], capture_output=True, text=True,
                               timeout=240, env=env)
            self.assertEqual(r.returncode, 0, f"{name}: {(r.stdout + r.stderr)[-600:]}")

    # MEASURES (feature): a new app opens with the fleet's brief, guards, and commands, with nothing to install by hand
    # IF RED (2): hold the merge
    # SEEN RED: .claude/settings.json: `"fleet@universal-app-skills": true,` -> `"fleet@universal-app-skills": false,`
    # RUN: python3 tools/test_new_app.py FreshCopy.test_the_copy_turns_the_fleet_plugin_on
    def test_the_copy_turns_the_fleet_plugin_on(self):
        settings = json.loads((self.app / ".claude/settings.json").read_text())
        self.assertIs(settings["enabledPlugins"].get("fleet@universal-app-skills"), True)
        self.assertIn("universal-app-skills", settings["extraKnownMarketplaces"])


    # MEASURES (feature): a new app's push waits for its checks, with nothing to turn on by hand
    # IF RED (2): hold the merge; copies would push unchecked work and be mailed a failure for it
    # SEEN RED: tools/new_app.py: `"config", "core.hooksPath", ".githooks"]` -> `"config", "--get", "core.hooksPath"]`
    # RUN: python3 tools/test_new_app.py FreshCopy.test_the_copy_turns_the_git_hooks_on
    def test_the_copy_turns_the_git_hooks_on(self):
        got = subprocess.run(["git", "-C", str(self.app), "config", "core.hooksPath"], capture_output=True, text=True)
        self.assertEqual(got.stdout.strip(), ".githooks")
        self.assertIn("core.hooksPath", self.done.stdout)

    # MEASURES (function): a new app's list of checks names no workflow the copy no longer has
    # IF RED (2): hold the merge; every push from a new app would be refused on day one
    # SEEN RED: tools/new_app.py: `    drop_checks(root, gone)` -> `    pass`
    # RUN: python3 tools/test_new_app.py FreshCopy.test_the_copys_checks_match_its_workflows
    def test_the_copys_checks_match_its_workflows(self):
        r = subprocess.run([sys.executable, str(self.app / "tools/preflight.py"), "--verify"],
                           capture_output=True, text=True, timeout=60, cwd=self.app)
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)


class InTheTemplate(unittest.TestCase):
    # MEASURES (function): running it in the template by mistake deletes nothing
    # IF RED (3): stop; it would delete the fleet plugin's source
    # SEEN RED: tools/new_app.py: `    if is_template(root):` -> `    if False:`
    # RUN: python3 tools/test_new_app.py InTheTemplate.test_it_refuses_in_the_template
    def test_it_refuses_in_the_template(self):
        with tempfile.TemporaryDirectory() as tmp:
            app = copy_of_template(Path(tmp) / "t", "https://github.com/bhwilkoff/UniversalAppTemplate.git")
            r = run_new_app(app)
            self.assertNotEqual(r.returncode, 0)
            self.assertTrue((app / "fleet-plugin").is_dir() and (app / "docs/research").is_dir())


if __name__ == "__main__":
    unittest.main()
