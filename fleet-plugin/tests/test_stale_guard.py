"""stale_guard.py: old copies of the shared tools, and old cached copies of the plugin."""
import hashlib
import json
import shutil
import subprocess
import unittest

from helpers import PLUGIN, Case, decision


class Guard(Case):
    def setUp(self):
        super().setUp()
        self.plugin = self.tmp / "plugin"
        shutil.copytree(PLUGIN / "scripts", self.plugin / "scripts", ignore=shutil.ignore_patterns("__pycache__"))
        (self.plugin / "shared.json").write_text(json.dumps(
            {f"tools/{n}": hashlib.sha256(b"current").hexdigest() for n in ("adb_run.py", "devlease.py")}))
        self.app = self.tmp / "app"
        (self.app / "tools").mkdir(parents=True)

    def tools(self, **files):
        for name, body in files.items():
            (self.app / "tools" / f"{name}.py").write_text(body)

    def reason(self, command, cwd=None):
        import subprocess as sp, sys
        r = sp.run([sys.executable, str(self.plugin / "scripts" / "stale_guard.py")], env=self.env,
                   input=json.dumps({"tool_name": "Bash", "cwd": str(cwd or self.app), "tool_input": {"command": command}}),
                   capture_output=True, text=True, timeout=60)
        return decision(r.stdout)[0]

    # MEASURES (function): an app's tool from before a device rule does not run, and the template's current one does
    # IF RED (3): hold the release; an old runner can drive a device that does a job
    # SEEN RED: fleet-plugin/scripts/stale_guard.py: `if beside.is_file() and hashlib.sha256(beside.read_bytes()).hexdigest() != digest:` -> `if False:`
    def test_an_old_copy_is_refused_and_the_current_one_runs(self):
        self.tools(adb_run="older", devlease="current")
        self.assertIn("fresh.py tools", self.reason("python3 tools/adb_run.py --shot") or "")
        self.tools(adb_run="current")
        self.assertIsNone(self.reason("python3 tools/adb_run.py --shot"))

    # MEASURES (function): a current tool that loads an old one beside it does not run
    # IF RED (3): hold the release; the old lease rules would run under a current name
    # SEEN RED: fleet-plugin/scripts/stale_guard.py: `beside = folder / Path(name).name` -> `beside = folder / path.name`
    def test_an_old_neighbor_is_refused_too(self):
        self.tools(adb_run="current", devlease="older")
        self.assertIn("devlease.py", self.reason(f"python3 {self.app}/tools/adb_run.py", cwd=self.tmp) or "")

    # MEASURES (function): another project's own script of the same name is left alone
    # IF RED (2): fix before merging; unrelated work would be refused
    # SEEN RED: fleet-plugin/scripts/stale_guard.py: `or folder.name != "tools" or not (folder / "devlease.py").is_file():` -> `:`
    def test_a_project_with_its_own_bench_script_is_not_ours(self):
        self.tools(bench="mine")
        (self.plugin / "shared.json").write_text(json.dumps({"tools/bench.py": "0" * 64}))
        self.assertIsNone(self.reason("python3 tools/bench.py"))

    # MEASURES (function): the template's own branch holds main's last change to the tools before running them
    # IF RED (2): fix before merging; a branch behind main would drive devices with the old rule
    # SEEN RED: fleet-plugin/scripts/stale_guard.py: `if sha and git(root, "merge-base", "--is-ancestor", sha, "HEAD").returncode == 1:` -> `if False:`
    def test_the_template_behind_main_is_refused(self):
        self.tools(adb_run="mine", devlease="mine")
        (self.app / "fleet-plugin").mkdir()

        def git(*args):
            subprocess.run(["git", "-C", str(self.app), *args], env=self.env, check=True, capture_output=True)
        git("init", "-q", "-b", "main")
        git("add", "-A")
        git("commit", "-qm", "one")
        git("branch", "work")
        self.tools(devlease="the fix")
        git("commit", "-qam", "two")
        git("update-ref", "refs/remotes/origin/main", "HEAD")
        self.assertIsNone(self.reason("python3 tools/adb_run.py"))
        git("checkout", "-q", "work")
        self.assertIn("merge origin/main", self.reason("python3 tools/adb_run.py") or "")

    # MEASURES (function): an agent told an old path is sent to the installed one
    # IF RED (2): fix before merging; agents loaded earlier would keep running old scripts
    # SEEN RED: fleet-plugin/scripts/stale_guard.py: `if common.version_key(found["version"]) >= common.version_key(newest.name):` -> `if True:`
    def test_a_script_of_an_older_cached_version_is_refused_with_the_newest_path(self):
        cache = self.tmp / "claude" / "plugins" / "cache" / "m" / "fleet"
        (cache / "1.0.9" / "scripts").mkdir(parents=True)
        (cache / "1.0.10" / "scripts").mkdir(parents=True)
        (self.tmp / "claude" / "plugins" / "installed_plugins.json").write_text(json.dumps(
            {"plugins": {"fleet@universal-app-skills": [{"installPath": str(cache / "1.0.10")}]}}))
        self.env["CLAUDE_CONFIG_DIR"] = str(self.tmp / "claude")
        why = self.reason(f"python3 {cache}/1.0.9/scripts/lease.py status") or ""
        self.assertIn(str(cache / "1.0.10" / "scripts" / "lease.py"), why)
        self.assertIsNone(self.reason(f"python3 {cache}/1.0.10/scripts/lease.py status"))
        self.assertIsNone(self.reason(f"cat {cache}/1.0.9/scripts/lease.py"))


if __name__ == "__main__":
    unittest.main()
