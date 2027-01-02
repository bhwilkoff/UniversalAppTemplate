"""fresh.py against stand-ins for `claude` and `gh`, and the device guard that asks it."""
import base64
import functools
import http.server
import json
import os
import shutil
import subprocess
import sys
import threading
import time
import unittest
from pathlib import Path

from helpers import PLUGIN, SCRIPTS, Case, decision

FAKE_GH = r"""#!/usr/bin/env python3
import base64, json, os, sys
world = json.load(open(os.environ["WORLD"]))
if world.get("offline"):
    sys.exit(1)
if world.get("slow"):
    import time
    time.sleep(world["slow"])
if sys.argv[1:3] == ["workflow", "run"]:
    world["ran"] = True
    if world.get("main_moves"):
        world["published"] = world["next"]
    elif not world.get("never_publishes"):
        world["files"], world["published"] = [], world["next"]
    json.dump(world, open(os.environ["WORLD"], "w"))
    sys.exit(0)
path = sys.argv[2].split("?")[0]
if path.endswith("universal-app-skills/commits"):
    print(json.dumps([{"commit": {"message": "Sync from UniversalAppTemplate abc1234\n\nfleet"}}]))
elif "/compare/" in path:
    print(json.dumps({"files": [{"filename": f} for f in world["files"]]}))
elif path.endswith("plugin.json"):
    print(json.dumps({"content": base64.b64encode(json.dumps({"version": world["published"]}).encode()).decode()}))
elif "/contents/tools/" in path:
    print(json.dumps({"content": base64.b64encode(b"the template's").decode()}))
else:
    sys.exit(1)
"""

FAKE_CLAUDE = r"""#!/usr/bin/env python3
import json, os, sys
world = json.load(open(os.environ["WORLD"]))
claude = os.environ["CLAUDE_CONFIG_DIR"]
cache = f"{claude}/plugins/cache/universal-app-skills/fleet"
if sys.argv[1:4] == ["plugin", "marketplace", "update"]:
    folder = f"{claude}/plugins/marketplaces/universal-app-skills/plugins/fleet/.claude-plugin"
    os.makedirs(folder, exist_ok=True)
    json.dump({"version": world["published"]}, open(f"{folder}/plugin.json", "w"))
elif sys.argv[1:3] == ["plugin", "update"]:
    book = f"{claude}/plugins/installed_plugins.json"
    data = json.load(open(book))
    for i in data["plugins"]["fleet@universal-app-skills"]:
        if i["scope"] == sys.argv[5] and i.get("projectPath", os.environ["HOME"]) == os.getcwd():
            i["version"] = world["published"]
            i["installPath"] = f"{cache}/{world['published']}"
            os.makedirs(i["installPath"] + "/scripts", exist_ok=True)
    json.dump(data, open(book, "w"))
"""

SYSTEM = ("/usr/bin", "/bin")


class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


class Machine(Case):
    def setUp(self):
        super().setUp()
        self.claude = self.tmp / "claude"
        binaries = self.tmp / "bin"
        binaries.mkdir()
        for name, body in (("gh", FAKE_GH), ("claude", FAKE_CLAUDE)):
            (binaries / name).write_text(body)
            (binaries / name).chmod(0o755)
        self.world_file = self.tmp / "world.json"
        self.env.update(PATH=f"{binaries}{os.pathsep}{self.env['PATH']}", CLAUDE_CONFIG_DIR=str(self.claude),
                        WORLD=str(self.world_file), FLEET_PUBLISH_POLL="0.05")
        self.projects = [self.tmp / "one", self.tmp / "two"]
        for p in self.projects:
            p.mkdir()
        self.world(files=[], published="1.0.1", next="1.0.2")
        root = self.claude / "plugins" / "cache" / "universal-app-skills" / "fleet" / "1.0.1"
        (root / "scripts").mkdir(parents=True)
        rows = [{"scope": "user", "version": "1.0.1", "installPath": str(root)}]
        rows += [{"scope": "project", "version": "1.0.1", "installPath": str(root), "projectPath": str(p)}
                 for p in [*self.projects, self.tmp / "gone"]]
        (self.claude / "plugins" / "installed_plugins.json").write_text(
            json.dumps({"plugins": {"fleet@universal-app-skills": rows}}))

    def world(self, **facts):
        old = json.loads(self.world_file.read_text()) if self.world_file.exists() else {}
        self.world_file.write_text(json.dumps({**old, **facts}))

    def installed(self):
        book = json.loads((self.claude / "plugins" / "installed_plugins.json").read_text())
        return {i.get("projectPath", "user"): i["version"] for i in book["plugins"]["fleet@universal-app-skills"]}

    def device_command(self):
        self.bench(pixel={"platform": "android", "serial": "ABC1234567"})
        self.lease("pixel", session="s1")
        data = {"session_id": "s1", "tool_name": "Bash", "cwd": str(self.tmp),
                "tool_input": {"command": "adb -s ABC1234567 shell input tap 1 1"}}
        return decision(self.script("device_guard.py", data))[0] or ""       # "" when it is let through


class Fresh(Machine):
    # MEASURES (function): after a sync no repository on the machine is left on an older plugin
    # IF RED (2): fix before merging; some repositories would keep running old guards
    # SEEN RED: fleet-plugin/scripts/fresh.py: `folder = install.get("projectPath") or str(Path.home())` -> `folder = str(Path.home())`
    def test_every_install_ends_at_the_newest(self):
        self.world(published="1.0.2")
        self.script("fresh.py", "{}", "sync")
        now = self.installed()
        self.assertEqual([now[k] for k in ("user", str(self.projects[0]), str(self.projects[1]))], ["1.0.2"] * 3)
        self.assertEqual(now[str(self.tmp / "gone")], "1.0.1")

    # MEASURES (function): something merged without merge.py is published by the next session
    # IF RED (2): fix before merging; a merge made on GitHub would wait for the slow schedule
    # SEEN RED: fleet-plugin/scripts/fresh.py: `if template_ahead():` -> `if False:`
    def test_a_template_that_is_ahead_is_published_by_a_sync(self):
        self.world(files=["fleet-plugin/scripts/run.py"])
        self.script("fresh.py", "{}", "sync")
        self.assertEqual(self.installed()["user"], "1.0.2")

    # MEASURES (function): no device is touched while a merged guard is known to be missing here
    # IF RED (3): hold the release; a phone that does a job could be driven by a rule already replaced
    # SEEN RED: fleet-plugin/scripts/fresh.py: `if record and record.get("ahead"):` -> `if False:`
    def test_a_device_command_waits_for_a_merged_guard(self):
        self.assertEqual(self.device_command(), "")
        (self.state / "fresh.json").unlink()
        self.world(files=["fleet-plugin/scripts/device_guard.py"])
        self.assertIn("fresh.py publish", self.device_command())

    # MEASURES (function): a published guard this machine has not installed counts as missing
    # IF RED (2): fix before merging; a scheduled publish would go unnoticed here
    # SEEN RED: fleet-plugin/scripts/fresh.py: `"ahead": ahead or behind,` -> `"ahead": ahead,`
    def test_a_published_version_not_installed_here_holds_a_device(self):
        self.world(published="1.0.2")
        self.assertIn("newer fleet guard", self.device_command())

    # MEASURES (function): a change to the plugin's tests or a doc holds no device
    # IF RED (2): fix before merging; devices would be refused after every merge
    # SEEN RED: fleet-plugin/scripts/fresh.py: `return path.startswith("fleet-plugin/") and not path.startswith("fleet-plugin/tests/")` -> `return True`
    def test_tests_and_docs_are_not_a_new_guard(self):
        self.world(files=["docs/TESTING.md", "fleet-plugin/tests/test_run.py"])
        self.assertEqual(self.device_command(), "")

    # MEASURES (function): offline work goes on for a day on the last good look, and no longer
    # IF RED (2): fix before merging; either a train ride stops all device work, or a week offline passes unnoticed
    # SEEN RED: fleet-plugin/scripts/fresh.py: `if age >= OFFLINE_OK:` -> `if False:`
    def test_offline_allows_for_a_day(self):
        self.world(offline=True)
        import time
        (self.state / "fresh.json").write_text(json.dumps({"looked": time.time() - 2 * 3600, "ahead": False}))
        self.assertEqual(self.device_command(), "")
        (self.state / "fresh.json").write_text(json.dumps({"looked": time.time() - 30 * 3600, "ahead": False}))
        self.assertIn("has not answered for a day", self.device_command())

    # MEASURES (function): a GitHub that answers slowly is no answer, and the refusal comes before the guard is stopped for its time
    # IF RED (3): hold the release; on a slow connection a phone that does a job could be driven by a rule already replaced
    # SEEN RED: fleet-plugin/scripts/fresh.py: `left = 20 if _until is None else _until - time.monotonic()` -> `left = 20`
    def test_a_slow_github_does_not_open_the_gate(self):
        row = next(h for g in json.loads((PLUGIN / "hooks" / "table.json").read_text())["hooks"]["PreToolUse"]
                   for h in g["hooks"] if h["args"][0].endswith("device_guard.py"))
        self.world(slow=30)
        (self.state / "fresh.json").write_text(json.dumps({"looked": time.time() - 72 * 3600, "ahead": False}))
        began = time.monotonic()
        said = self.device_command()
        self.assertIn("has not answered for a day", said)
        self.assertLess(time.monotonic() - began, row["timeout"] - 5)

    # MEASURES (function): a machine without gh asks GitHub over the web, and is held like any other
    # IF RED (3): hold the release; a hook with a short PATH would never see a newer guard
    # SEEN RED: fleet-plugin/scripts/fresh.py: `    if not installs():` -> `    if not installs() or not shutil.which("gh"):`
    def test_without_gh_the_web_is_asked(self):
        answers = self.tmp / "web"
        for path, body in (("repos/bhwilkoff/universal-app-skills/commits", [{"commit": {"message": "Sync from UniversalAppTemplate abc1234"}}]),
                           ("repos/bhwilkoff/UniversalAppTemplate/compare/abc1234...main", {"files": [{"filename": "fleet-plugin/scripts/run.py"}]}),
                           ("repos/bhwilkoff/universal-app-skills/contents/plugins/fleet/.claude-plugin/plugin.json",
                            {"content": base64.b64encode(b'{"version": "1.0.1"}').decode()})):
            (answers / path).parent.mkdir(parents=True, exist_ok=True)
            (answers / path).write_text(json.dumps(body))
        web = http.server.ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(Quiet, directory=str(answers)))
        self.addCleanup(web.server_close)
        self.addCleanup(web.shutdown)
        threading.Thread(target=web.serve_forever, daemon=True).start()
        (self.tmp / "bin" / "gh").unlink()
        without = self.tmp / "without-gh"          # a GitHub runner keeps gh in /usr/bin
        without.mkdir()
        for program in (p for folder in SYSTEM for p in Path(folder).iterdir() if p.name != "gh"):
            if not (without / program.name).is_symlink():
                (without / program.name).symlink_to(program)
        self.env.update(PATH=str(without), FLEET_GH_PLACES="/nowhere/gh",
                        FLEET_GITHUB_API=f"http://127.0.0.1:{web.server_address[1]}")
        self.assertIn("newer fleet guard", self.device_command())

    # MEASURES (feature): taking a device publishes a waiting guard and then takes it
    # IF RED (2): fix before merging; a session would be stuck holding no device
    # SEEN RED: fleet-plugin/scripts/lease.py: `ok, line = fresh.publish()` -> `ok, line = True, ""`
    def test_taking_a_device_publishes_first(self):
        self.world(files=["fleet-plugin/scripts/device_guard.py"])
        self.bench(pixel={"platform": "android", "serial": "ABC1234567"})
        out = self.script("lease.py", "", "take", "pixel", "--task", "t")
        self.assertIn("Running here: fleet 1.0.2", out)
        self.assertTrue((self.leases / "pixel.json").exists())

    # MEASURES (function): a second merge landing during a publish does not leave the first uninstalled
    # IF RED (2): fix before merging; on a busy day no merge would ever be installed
    # SEEN RED: fleet-plugin/scripts/fresh.py: `if published_version() != before or not template_ahead():` -> `if not template_ahead():`
    def test_a_publish_installs_although_main_moved_again(self):
        self.world(files=["fleet-plugin/scripts/device_guard.py"], main_moves=True)
        subprocess.run([sys.executable, "-c", "import sys; sys.path.insert(0, sys.argv[1]); import fresh; "
                        "fresh.publish(0.02)", str(SCRIPTS)], env=self.env, cwd=self.tmp, check=True, timeout=50)
        self.assertEqual(self.installed()["user"], "1.0.2")

    # MEASURES (function): an app's old copy of a shared tool is replaced with the template's
    # IF RED (2): fix before merging; the refusal's own command would not clear it
    # SEEN RED: fleet-plugin/scripts/fresh.py: `path.write_bytes(fresh)` -> `pass`
    def test_tools_replaces_what_the_repository_has(self):
        folder = self.tmp / "app" / "tools"
        folder.mkdir(parents=True)
        (folder / "adb_run.py").write_text("old")
        self.script("fresh.py", "", "tools", str(self.tmp / "app"))
        self.assertEqual((folder / "adb_run.py").read_text(), "the template's")
        self.assertEqual([p.name for p in folder.iterdir()], ["adb_run.py"])


class EveryEntryPoint(Machine):
    AHEAD = ["fleet-plugin/scripts/device_guard.py"]

    def guard(self, command):
        data = {"session_id": "s1", "tool_name": "Bash", "cwd": str(self.tmp), "tool_input": {"command": command}}
        return decision(self.script("device_guard.py", data))[0] or ""

    # MEASURES (function): a harness script on an ordinary device waits for a merged guard too
    # IF RED (3): hold the release; every runner in every app would go on with a rule already replaced
    # SEEN RED: fleet-plugin/scripts/device_guard.py: `touched = touched or drives(*ran)` -> `pass`
    def test_a_harness_script_waits_for_a_merged_guard(self):
        self.bench(pixel={"platform": "android", "serial": "ABC1234567"})
        commands = ["python3 tools/adb_run.py home", "python3 tools/gtv_scenario.py doctor",
                    "python3 tools/qa_suite.py --devices pixel", "python3 /x/scripts/shots.py run",
                    "python3 tools/roku_run.py shot", "bash tools/verify_tv_focus.sh home"]
        self.assertEqual([self.guard(c) for c in commands], [""] * len(commands))
        (self.state / "fresh.json").unlink(missing_ok=True)
        self.world(files=self.AHEAD)
        for command in commands:
            self.assertIn("newer fleet guard", self.guard(command), command)
        self.assertEqual(self.guard("python3 /x/scripts/shots.py status"), "")

    # MEASURES (function): a `make` target that runs a device waits for a merged guard, and an ordinary one does not
    # IF RED (3): hold the release; one word in a Makefile would drive a device on a rule already replaced
    # SEEN RED: fleet-plugin/scripts/device_guard.py: `if make_drives(argv, cwd):` -> `if False:`
    def test_a_make_target_waits_for_a_merged_guard(self):
        (self.tmp / "Makefile").write_text("all:\n\techo hi\nsweep: build\n\t@python3 tools/qa_suite.py --devices pixel\nbuild:\n\techo b\n")
        self.world(files=self.AHEAD)
        for command in ("make device-test", "make sweep"):
            self.assertIn("newer fleet guard", self.guard(command), command)
        for command in ("make build", "make", "make test-evidence"):
            self.assertEqual(self.guard(command), "", command)

    # MEASURES (function): the TV focus check takes its device like every other runner, so it stops on an old guard or another's lease
    # IF RED (3): hold the release; started from a script, it would press keys on a TV another session is using
    # SEEN RED: tools/verify_tv_focus.sh: `if [ -z "${TV_FOCUS_HELD:-}" ]; then` -> `if false; then`
    def test_the_focus_check_holds_its_device(self):
        adb = self.tmp / "bin" / "adb"
        adb.write_text('#!/bin/sh\necho "$@" >> "$ADB_LOG"\necho null\n')
        adb.chmod(0o755)
        self.bench(tv={"platform": "androidtv", "serial": "ABC1234567"})
        self.lease("tv", session="another", owner="another")
        r = subprocess.run(["bash", str(PLUGIN.parent / "tools" / "verify_tv_focus.sh"), "none"], capture_output=True, text=True, timeout=60,
                           cwd=self.tmp, env={**self.env, "SERIAL": "ABC1234567", "ADB_LOG": str(self.tmp / "adb.log")})
        self.assertEqual(r.returncode, 2, r.stdout + r.stderr)
        self.assertIn("covers nothing", r.stderr)
        self.assertFalse((self.tmp / "adb.log").exists(), "a key was sent")

    def hold(self, device):
        """What tools/devlease.py says to a runner, with a plugin installed on this machine."""
        scripts = self.claude / "plugins" / "cache" / "universal-app-skills" / "fleet" / "1.0.1" / "scripts"
        for name in ("fresh.py", "common.py"):
            (scripts / name).write_bytes((SCRIPTS / name).read_bytes())
        shutil.copytree(SCRIPTS / "mac", scripts / "mac", dirs_exist_ok=True)
        code = ("import sys; sys.path.insert(0, sys.argv[1]); import devlease\n"
                "try:\n    with devlease.hold([sys.argv[2]]): print('held')\n"
                "except RuntimeError as err: print('refused:', err)")
        r = subprocess.run([sys.executable, "-c", code, str(PLUGIN.parent / "tools"), device], env=self.env,
                           cwd=self.tmp, capture_output=True, text=True, timeout=60)
        self.assertEqual(r.returncode, 0, r.stderr)
        return r.stdout.strip()

    # MEASURES (function): a runner takes no device while a merged guard is missing, however it was started
    # IF RED (3): hold the release; a runner started by a script or a timer would skip the guard
    # SEEN RED: tools/devlease.py: `why = old_guard()` -> `why = ""`
    def test_a_runner_takes_no_device_on_an_old_guard(self):
        self.assertEqual(self.hold("pixel"), "held")
        (self.state / "fresh.json").unlink(missing_ok=True)
        self.world(files=self.AHEAD)
        self.assertIn("newer fleet guard", self.hold("pixel"))
        self.assertEqual(self.hold("mac-heavy"), "held")


class BrokenNewest(Machine):
    # MEASURES (function): a published copy that will not compile does not stop a session from fetching the fix
    # IF RED (3): hold the release; one syntax error would stay on the machine until someone updated by hand
    # SEEN RED: fleet-plugin/scripts/fresh.py: `os.execv(sys.executable, [sys.executable, str(script), *sys.argv[1:]])` -> `pass`
    def test_a_sync_from_a_copy_that_will_not_compile_still_updates(self):
        cache = self.claude / "plugins" / "cache" / "universal-app-skills" / "fleet"
        for version in ("1.0.0", "1.0.1"):
            shutil.copytree(SCRIPTS, cache / version / "scripts", dirs_exist_ok=True,
                            ignore=shutil.ignore_patterns("__pycache__"))
        (cache / "1.0.1" / "scripts" / "common.py").write_text("def (:\n")
        self.world(published="1.0.2")
        r = subprocess.run([sys.executable, str(cache / "1.0.1" / "scripts" / "fresh.py"), "sync"], env=self.env,
                           cwd=self.tmp, capture_output=True, text=True, timeout=60)
        self.assertEqual(self.installed()["user"], "1.0.2", r.stderr)


class MergePublishes(Machine):
    def publish_after(self, *paths):
        sys.path.insert(0, str(SCRIPTS))
        code = ("import sys, json; sys.path.insert(0, sys.argv[1]); import merge; "
                "merge.pages = lambda *a, **k: [{'filename': p} for p in json.loads(sys.argv[2])]; "
                "merge.publish_after('bhwilkoff/UniversalAppTemplate', 1)")
        import subprocess
        self.world(ran=False)
        r = subprocess.run([sys.executable, "-c", code, str(SCRIPTS), json.dumps(paths)], env=self.env,
                           capture_output=True, text=True, timeout=60)
        self.assertEqual(r.returncode, 0, r.stderr)
        return r.stdout, json.loads(self.world_file.read_text())["ran"]

    # MEASURES (function): a merged plugin change is published and installed by the merge step itself
    # IF RED (2): fix before merging; guards would sit merged and running nowhere for hours
    # SEEN RED: fleet-plugin/scripts/merge.py: `print(fresh.publish()[1])` -> `pass`
    def test_a_plugin_change_is_published(self):
        out, ran = self.publish_after("fleet-plugin/scripts/run.py")
        self.assertTrue(ran)
        self.assertIn("Running here: fleet 1.0.2", out)

    # MEASURES (function): a merge of a document or a test starts no publish
    # IF RED (2): fix before merging; every merge would wait minutes for nothing
    # SEEN RED: fleet-plugin/scripts/merge.py: `if not publishes(repo, paths):` -> `if False:`
    def test_a_doc_or_test_change_is_not_published(self):
        self.assertFalse(self.publish_after("docs/TESTING.md", "fleet-plugin/tests/test_run.py")[1])


if __name__ == "__main__":
    unittest.main()
