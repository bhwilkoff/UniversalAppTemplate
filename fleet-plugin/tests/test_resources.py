"""This Mac's limits, its one build slot, and the guards that hold sessions to them.

No test here builds anything, and none signals a process: the one about stopping a build is
given a made-up process table and a list in place of os.kill.
"""
import contextlib
import importlib.util
import io
import json
import os
import shlex
import signal
import subprocess
import sys
import unittest
from unittest import mock

from helpers import PLUGIN, SCRIPTS, Case, decision, facts

LEASE = SCRIPTS / "mac" / "devlease.py"
GRADLE = "cd android && ./gradlew :app:compileDebugKotlin --rerun-tasks"


class Mac(Case):
    def setUp(self):
        super().setUp()
        spec = importlib.util.spec_from_file_location("lease_under_test", LEASE)
        self.d = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(self.d)
        self.d.DIR = self.leases
        clean = {k: v for k, v in os.environ.items() if not k.startswith(("DEVICE_", "MAC_")) and k != "GRADLE_OPTS"}
        patch = mock.patch.dict(os.environ, {**clean, "MAC_FACTS": facts()}, clear=True)
        patch.start()
        self.addCleanup(patch.stop)

    def has(self, **changes):
        self.env["MAC_FACTS"] = os.environ["MAC_FACTS"] = facts(**changes)

    def bash(self, command):
        return decision(self.script("build_guard.py", {
            "hook_event_name": "PreToolUse", "tool_name": "Bash", "cwd": str(self.tmp),
            "tool_input": {"command": command}}))[0]

    def built(self, *args, **env):
        """`devlease.py build` run for real, on a command that is not a build."""
        r = subprocess.run([sys.executable, str(LEASE), "build", *args], env={**self.env, **env}, cwd=self.tmp,
                           capture_output=True, text=True, timeout=60)
        return r.returncode, r.stdout.strip(), r.stderr


class Limits(Mac):
    # MEASURES (function): a build is refused when the Mac is short of any one thing, and the reason names it
    # IF RED (3): stop; builds would pile onto a Mac that is already swapping, as on December 25, 2026
    # SEEN RED: fleet-plugin/scripts/mac/devlease.py: `if most["swap"] and facts.get("swap", 0) > most["swap"]:` -> `if False:`
    # RUN: python3 -m unittest discover -s fleet-plugin/tests -p test_resources.py -k test_each_shortage_is_named
    def test_each_shortage_is_named(self):
        self.assertEqual(self.d.mac_busy(), "")
        for word, change in {"load": {"load": 220}, "memory": {"free": 12}, "swap": {"swap": 7},
                             "disk": {"disk": 9}, "critical": {"pressure": 4}}.items():
            self.has(**change)
            self.assertIn(word, self.d.mac_busy(), change)

    # MEASURES (function): the limits grow with the Mac: what stops an 8 GB Mac does not stop a 64 GB one
    # IF RED (2): fix the limits; a big Mac would refuse work it has ample room for
    # SEEN RED: fleet-plugin/scripts/mac/devlease.py: `free = min(20, 400 / ram) if ram else 20` -> `free = 20`
    # RUN: python3 -m unittest discover -s fleet-plugin/tests -p test_resources.py -k test_limits_follow_the_size_of_the_mac
    def test_limits_follow_the_size_of_the_mac(self):
        for change in ({"load": 12}, {"free": 12}, {"swap": 7}):
            self.has(**change)
            self.assertTrue(self.d.mac_busy(), change)
            self.has(**change, cpus=16, ram=64)
            self.assertEqual(self.d.mac_busy(), "", change)

    # MEASURES (function): a Mac that cannot be measured holds nothing back
    # IF RED (2): fix it; one missing system tool would stop every build and agent
    # SEEN RED: fleet-plugin/scripts/mac/devlease.py: `return short_of(measure(), work, max_load, min_free) if shared_mac() else ""` -> `return (short_of(measure(), work, max_load, min_free) if "free" in measure() else "not measured") if shared_mac() else ""`
    # RUN: python3 -m unittest discover -s fleet-plugin/tests -p test_resources.py -k test_what_cannot_be_measured_is_allowed
    def test_what_cannot_be_measured_is_allowed(self):
        os.environ["MAC_FACTS"] = "{}"
        self.assertEqual((self.d.mac_busy(), self.d.mac_busy(work="agent")), ("", ""))
        del os.environ["MAC_FACTS"]
        with mock.patch.object(self.d.subprocess, "run", side_effect=OSError), \
                mock.patch.object(self.d.os, "getloadavg", side_effect=OSError), \
                mock.patch.object(self.d.shutil, "disk_usage", side_effect=OSError):
            self.assertEqual(self.d.short_of(self.d.measure()), "")


class OneSlot(Mac):
    # MEASURES (function): a second build does not start while another repository's is running
    # IF RED (3): stop; two builds at once is what filled this Mac's memory
    # SEEN RED: fleet-plugin/scripts/mac/devlease.py: `ok, holder = try_lease(SLOT, "build")` -> `ok, holder = True, ""`
    # RUN: python3 -m unittest discover -s fleet-plugin/tests -p test_resources.py -k test_a_second_build_waits_its_turn
    def test_a_second_build_waits_its_turn(self):
        self.lease("mac-heavy", pid=os.getppid(), owner="other-app")
        with contextlib.redirect_stderr(io.StringIO()), mock.patch.object(self.d, "hold") as hold:
            hold.side_effect = AssertionError("the second build started beside the first")
            self.assertEqual(self.d.build(["true"], wait=0), 75)
        self.assertEqual(json.loads((self.leases / "mac-heavy.json").read_text())["owner"], "other-app")

    def ticket(self, rank, pid, at=1.0, owner="pictures"):
        """Somebody else's place in line for the build slot."""
        (self.leases / "queue").mkdir(parents=True, exist_ok=True)
        (self.leases / "queue" / f"{pid}.json").write_text(json.dumps(
            {"pid": pid, "rank": rank, "at": at, "owner": owner, "task": "waiting"}))

    # MEASURES (function): while a picture build waits, no other build or check takes the free slot
    # IF RED (2): fix it; somebody waits through every preflight on the Mac to see one picture
    # SEEN RED: fleet-plugin/scripts/mac/devlease.py: `            ahead = _before_me() if dev == SLOT and not held else []` -> `            ahead = []`
    # RUN: python3 -m unittest discover -s fleet-plugin/tests -p test_resources.py -k test_a_picture_build_goes_first
    def test_a_picture_build_goes_first(self):
        self.ticket(self.d.PICTURE, os.getppid())
        ok, holder = self.d.try_lease(self.d.SLOT, "preflight")
        self.assertFalse(ok)
        self.assertIn("a picture build", holder)

    # MEASURES (function): a picture build passes a check that has waited longer
    # IF RED (2): fix it; pictures wait behind every check already in line
    # SEEN RED: fleet-plugin/scripts/mac/devlease.py: `    return sorted(line, key=lambda t: (t["rank"], t["at"]))` -> `    return sorted(line, key=lambda t: t["at"])`
    # RUN: python3 -m unittest discover -s fleet-plugin/tests -p test_resources.py -k test_a_picture_build_passes_an_older_check
    def test_a_picture_build_passes_an_older_check(self):
        self.ticket(self.d.OTHER, os.getppid(), owner="an-app")
        with self.d.in_line(self.d.PICTURE, "pictures"):
            ok, holder = self.d.try_lease(self.d.SLOT, "build")
        self.addCleanup(self.d.release, self.d.SLOT)
        self.assertTrue(ok, holder)

    # MEASURES (function): a build that waits says its place in line
    # IF RED (1): fix it; a waiting session cannot tell whether it is next or fifth
    # SEEN RED: fleet-plugin/scripts/mac/devlease.py: `                print(f"waiting up to {wait:g} s for room to build, {said}: {why}", file=sys.stderr, flush=True)` -> `                pass`
    # RUN: python3 -m unittest discover -s fleet-plugin/tests -p test_resources.py -k test_a_waiting_build_says_its_place
    def test_a_waiting_build_says_its_place(self):
        self.ticket(self.d.PICTURE, os.getppid())
        said = io.StringIO()
        with contextlib.redirect_stderr(said):
            self.assertEqual(self.d.build(["true"], wait=0.2), 75)
        self.assertIn("place 2 of 2 in line", said.getvalue())

    # MEASURES (function): a build whose holder died does not keep the slot, and one that ended gives it back
    # IF RED (2): fix it; after one crash nothing could build on this Mac for 15 minutes
    # SEEN RED: fleet-plugin/scripts/mac/devlease.py: `if not _alive(d.get("pid")):` -> `if False:`
    # RUN: python3 -m unittest discover -s fleet-plugin/tests -p test_resources.py -k test_a_dead_holder_frees_the_slot
    def test_a_dead_holder_frees_the_slot(self):
        gone = subprocess.Popen([sys.executable, "-c", ""])
        gone.wait()
        self.lease("mac-heavy", pid=gone.pid)
        code, out, err = self.built("--wait", "0", "--", sys.executable, "-c", "print('ran'); raise SystemExit(3)")
        self.assertEqual((code, out), (3, "ran"), err)
        self.assertFalse((self.leases / "mac-heavy.json").exists(), "the slot outlived the build")

    # MEASURES (function): a check that already holds the slot can build inside it, even though its own work loads the Mac
    # IF RED (2): fix the hand-down; preflight's own app builds would wait on themselves until they gave up
    # SEEN RED: fleet-plugin/scripts/mac/devlease.py: `if not _ours(read(SLOT)):` -> `if True:`
    # RUN: python3 -m unittest discover -s fleet-plugin/tests -p test_resources.py -k test_a_build_inside_a_held_slot_goes_ahead
    def test_a_build_inside_a_held_slot_goes_ahead(self):
        self.lease("mac-heavy")
        self.has(load=60)
        code, out, err = self.built("--wait", "0", "--", sys.executable, "-c", "print('ran')",
                                    DEVICE_LEASE_HOLDER_PID=str(os.getpid()))
        self.assertEqual((code, out), (0, "ran"), err)


class Sized(Mac):
    # MEASURES (function): a local build is told to use this Mac's share of cores and to start no Kotlin daemon
    # IF RED (2): fix the settings; Kotlin's daemon takes 2 GB more and was left spinning for two hours
    # SEEN RED: fleet-plugin/scripts/mac/devlease.py: `"-Dorg.gradle.project.kotlin.compiler.execution.strategy=in-process"` -> `""`
    # RUN: python3 -m unittest discover -s fleet-plugin/tests -p test_resources.py -k test_a_build_is_sized_to_the_mac
    def test_a_build_is_sized_to_the_mac(self):
        show = "import os; print(os.environ['GRADLE_OPTS'], os.environ['MAC_BUILD_JOBS'])"
        code, out, err = self.built("--", sys.executable, "-c", show, GRADLE_OPTS="-Dmine=1")
        self.assertEqual(code, 0, err)
        for want in ("-Dmine=1", "-Dorg.gradle.daemon=false", "-Dorg.gradle.workers.max=2",
                     "-Dorg.gradle.project.kotlin.compiler.execution.strategy=in-process"):
            self.assertIn(want, out.split())
        self.assertEqual(out.split()[-1], "2")
        self.assertEqual(self.d._sized(["xcodebuild", "build"], "2"), ["xcodebuild", "build", "-jobs", "2"])

    # MEASURES (function): when time runs out, what the build started is stopped, and another build's daemon is not
    # IF RED (3): stop; it would leave a build running, or kill something of the owner's
    # SEEN RED: fleet-plugin/scripts/mac/devlease.py: `mine |= {p for p, row in table.items() if row[0] in mine}` -> `mine |= set(table)`
    # RUN: python3 -m unittest discover -s fleet-plugin/tests -p test_resources.py -k test_only_its_own_daemons_are_stopped
    def test_only_its_own_daemons_are_stopped(self):
        job, daemon, owners = 900_000_001, 900_000_002, 900_000_003
        table = {job: (os.getpid(), 1, "t1"), daemon: (job, daemon, "t2"), owners: (1, owners, "t0")}
        killed = []

        def kill(pid, sig):
            killed.append((pid, sig))
            table.pop(pid, None)
        family = self.d.Family(job, {job: "t1"})
        with mock.patch.object(self.d, "processes", lambda: dict(table)), mock.patch.object(self.d.os, "kill", kill):
            family.alive()
            table.pop(job)                          # the build ended; its daemon was handed to launchd
            table[daemon] = (1, daemon, "t2")
            family.stop()
        self.assertEqual(killed, [(daemon, signal.SIGTERM)])

    # MEASURES (function): a build still running at its deadline is ended, and says so
    # IF RED (2): fix it; a stuck build would hold the slot and the Mac all day
    # SEEN RED: fleet-plugin/scripts/mac/devlease.py: `if time.time() > end:` -> `if False:`
    # RUN: python3 -m unittest discover -s fleet-plugin/tests -p test_resources.py -k test_a_build_has_a_deadline
    def test_a_build_has_a_deadline(self):
        # The command ends by itself after 5 seconds, so a broken deadline leaves nothing behind.
        with mock.patch.object(self.d.Family, "stop") as stop, mock.patch.object(self.d.signal, "signal"), \
                contextlib.redirect_stderr(io.StringIO()):
            self.assertEqual(self.d.build([sys.executable, "-c", "import time; time.sleep(5)"], minutes=0.01), 77)
            stop.assert_called_once()


class DirectBuilds(Mac):
    # MEASURES (feature): a session's own gradlew or xcodebuild is refused, and told the command that works
    # IF RED (3): stop; this is the command that ran beside three other builds for over two hours
    # SEEN RED: fleet-plugin/scripts/build_guard.py: `    if direct:` -> `    if False:`
    # RUN: python3 -m unittest discover -s fleet-plugin/tests -p test_resources.py -k test_a_direct_build_is_refused_with_the_command_to_use
    def test_a_direct_build_is_refused_with_the_command_to_use(self):
        script = self.tmp / "go.sh"
        script.write_text("#!/bin/sh\n./gradlew lintRelease\n")
        for c in (GRADLE, "sh android/gradlew -p android :app:testDebugUnitTest", "nice -n 5 ./gradlew assembleDebug &",
                  "taskpolicy -c utility ./gradlew lintRelease", f"bash {script}",
                  "xcodebuild -project A.xcodeproj -scheme A -destination 'generic/platform=iOS' build | tail -3",
                  "xcrun xcodebuild test -scheme A -destination platform=macOS",
                  "xcodebuild build -scheme A -destination id=00008101-000A1B2C3D4E001E"):
            with self.subTest(c):
                self.assertIn("devlease.py build -- ", self.bash(c) or "allowed")
        offered = next(l for l in self.bash(GRADLE).splitlines() if l.startswith("python3 "))
        self.assertEqual(shlex.split(offered)[1:], [str(LEASE), "build", "--", "./gradlew", ":app:compileDebugKotlin",
                                                    "--rerun-tasks"])
        self.assertIsNone(self.bash(f"cd android && {offered}"), "it refuses the command it offers")

    # MEASURES (function): questions, text about builds, the repository's guarded checks, and device runs are left alone
    # IF RED (3): hold; ordinary work, and every test on a real device, would be refused in every session
    # SEEN RED: fleet-plugin/scripts/build_guard.py: `return "device" if real and work and work <= shell.XCTEST else "build"` -> `return "build"`
    # RUN: python3 -m unittest discover -s fleet-plugin/tests -p test_resources.py -k test_what_does_not_build_here_is_allowed
    def test_what_does_not_build_here_is_allowed(self):
        for c in ("./gradlew --stop", "./gradlew tasks --all", "./gradlew -p android :app:dependencies", "xcodebuild -list",
                  "xcodebuild -showBuildSettings -scheme A", "git add android/gradlew", "grep -rn xcodebuild docs",
                  "git commit -m 'run ./gradlew assembleDebug'", "bash tools/localcheck.sh android",
                  "python3 tools/preflight.py", "adb -s X install -r app.apk", "xcrun devicectl device install app a.app",
                  "xcodebuild test-without-building -destination id=00008101-000A1B2C3D4E001E",
                  "xcodebuild test -scheme A -destination 'platform=iOS,name=iphone'", "./gradlew :app:installDebug",
                  "./gradlew connectedDebugAndroidTest"):
            with self.subTest(c):
                self.assertIsNone(self.bash(c))

    # MEASURES (function): a device run waits while another build has the slot
    # IF RED (2): fix it; a device run compiles the app first, beside the build already running
    # SEEN RED: fleet-plugin/scripts/build_guard.py: `why = lease.mac_busy() or lease.slot_holder()` -> `why = ""`
    # RUN: python3 -m unittest discover -s fleet-plugin/tests -p test_resources.py -k test_a_device_run_waits_for_the_slot
    def test_a_device_run_waits_for_the_slot(self):
        self.lease("mac-heavy", owner="other-app")
        self.assertIn("other-app", self.bash("./gradlew installDebug") or "allowed")

    # MEASURES (function): on a CI machine, and with the owner's switch off, builds run as written
    # IF RED (3): stop; cloud builds would be refused, or the owner could not turn the guard off
    # SEEN RED: fleet-plugin/scripts/mac/devlease.py: `(sys.platform == "darwin" and not os.environ.get("CI"))` -> `True`
    # RUN: python3 -m unittest discover -s fleet-plugin/tests -p test_resources.py -k test_the_cloud_and_the_switch_are_left_alone
    def test_the_cloud_and_the_switch_are_left_alone(self):
        self.env.update(CI="true", MAC_FACTS="")
        self.assertIsNone(self.bash(GRADLE))
        self.lease("mac-heavy")
        self.assertEqual(self.built("--wait", "0", "--", sys.executable, "-c", "print('ran')")[:2], (0, "ran"))
        self.env.pop("CI")
        self.has()
        self.assertIsNotNone(self.bash(GRADLE))
        (self.state / "guards-off").touch()
        self.assertIsNone(self.bash(GRADLE))

    # MEASURES (function): a device command behind `devlease.py build` still needs that device's lease
    # IF RED (3): stop; the build command would be a way around the never-touch rule
    # SEEN RED: fleet-plugin/scripts/device_guard.py: `            elif slot_runner(words):` -> `            elif False:`
    # RUN: python3 -m unittest discover -s fleet-plugin/tests -p test_resources.py -k test_the_build_command_hides_nothing
    def test_the_build_command_hides_nothing(self):
        self.bench(phone={"udid": "00008101-000A1B2C3D4E001E", "platform": "ios", "never": True})
        reason = decision(self.script("device_guard.py", {
            "hook_event_name": "PreToolUse", "tool_name": "Bash", "cwd": str(self.tmp), "tool_input": {
                "command": f"python3 {LEASE} build -- xcodebuild test -destination id=00008101-000A1B2C3D4E001E"}}))[0]
        self.assertIn("never touched", reason or "allowed")

    # MEASURES (function): the plugin runs the build guard before every shell command
    # IF RED (2): hold the plugin release; the guard would never be asked
    # SEEN RED: fleet-plugin/hooks/table.json: `/scripts/build_guard.py"` -> `/scripts/nothing.py"`
    # RUN: python3 -m unittest discover -s fleet-plugin/tests -p test_resources.py -k test_the_plugin_starts_it
    # SOURCE RULE: Claude Code reads table.json; nothing else shows which guard it starts.
    def test_the_plugin_starts_it(self):
        groups = json.loads((PLUGIN / "hooks/table.json").read_text())["hooks"]["PreToolUse"]
        self.assertTrue([h for g in groups if g.get("matcher", "") == "Bash" for h in g["hooks"]
                         if h["args"][0].endswith("/build_guard.py")])


class Agents(Mac):
    # MEASURES (feature): no agent is launched onto a Mac in trouble, and an ordinary build does not stop one
    # IF RED (3): stop; a third agent was launched at a load over 100
    # SEEN RED: fleet-plugin/scripts/agent_guard.py: `    if short:` -> `    if False:`
    # RUN: python3 -m unittest discover -s fleet-plugin/tests -p test_resources.py -k test_no_agent_is_launched_onto_a_short_mac
    def test_no_agent_is_launched_onto_a_short_mac(self):
        def launch():
            return decision(self.script("agent_guard.py", {
                "hook_event_name": "PreToolUse", "tool_name": "Agent", "tool_use_id": "t1", "session_id": "s1",
                "tool_input": {"subagent_type": "general-purpose", "model": "sonnet",
                               "prompt": "Job: mechanical, rename the files"}}))[0]
        self.has(load=11, free=15)
        self.assertIsNone(launch())
        for change, says in (({"load": 110}, "load 110"), ({"free": 6}, "memory 6%"), ({"swap": 9}, "swap")):
            self.has(**change)
            self.assertIn(says, launch() or "allowed")


class Brief(Mac):
    # MEASURES (feature): a session starts knowing what this Mac and GitHub have left
    # IF RED (2): fix the line; sessions would plan builds and polling with no idea what is left
    # SEEN RED: fleet-plugin/scripts/brief.py: `(2, resource_line(not c or c["online"])),` -> `(2, []),`
    # RUN: python3 -m unittest discover -s fleet-plugin/tests -p test_resources.py -k test_the_brief_says_what_is_left
    def test_the_brief_says_what_is_left(self):
        gh = self.tmp / "bin" / "gh"
        gh.parent.mkdir()
        gh.write_text("#!/bin/sh\nprintf '4812\\t5000\\t1893456000\\n4990\\t5000\\t1893456000\\n'\n")
        gh.chmod(0o755)
        self.env["PATH"] = f"{gh.parent}:{self.env['PATH']}"
        self.has(load=9.5)
        self.lease("mac-heavy", owner="other-app")
        out = self.script("brief.py", {"session_id": "s1", "cwd": str(self.tmp), "source": "startup"})
        line = next((l for l in out.splitlines() if l.startswith("This Mac: ")), "")
        for want in ("load 9.5 of 8", "memory 40% free", "No room for a build", "other-app", "4,812 of 5,000"):
            self.assertIn(want, line)


if __name__ == "__main__":
    unittest.main()
