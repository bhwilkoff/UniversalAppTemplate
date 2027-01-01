"""mac-runner's rules: who may reach the owner's Mac, and what a job may do there."""
import io
import os
import re
import signal
import subprocess
import sys
import tempfile
import time
import unittest
from contextlib import redirect_stderr, redirect_stdout
from unittest import mock
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "fleet-plugin/scripts/mac"))
import mac_runner as m  # noqa: E402

OWNER, REPO = "me", "me/app"


def run_info(**changes):
    base = {"id": 7, "event": "push", "run_attempt": 1, "actor": {"login": OWNER},
            "triggering_actor": {"login": OWNER}, "head_repository": {"full_name": REPO}}
    return {**base, **changes}


def hook_env(**changes):
    base = {"GITHUB_REPOSITORY": REPO, "GITHUB_RUN_ID": "7", "GITHUB_ACTOR": OWNER,
            "GITHUB_TRIGGERING_ACTOR": OWNER, "GITHUB_EVENT_NAME": "push"}
    return {**base, **changes}


EXPECT = {"repo": REPO, "run_id": 7, "owner": OWNER}


class NoKeychainDialog(unittest.TestCase):
    # MEASURES (function): a Mac test run whose app would touch a keychain never starts on the owner's screen
    # IF RED (1): stop the release; a dialog with "Reset To Defaults" can reach the owner again
    # SEEN RED: fleet-plugin/scripts/mac/devlease.py: `if KEYCHAIN_CALL.search(text) and KEYCHAIN_GUARD not in text:` -> `if False:`
    # RUN: python3 -m unittest discover -s fleet-plugin/tests -p test_mac_runner.py
    def test_unguarded_keychain_code_stops_a_test_run_and_a_guard_lets_it_through(self):
        test = ["test", "-destination", "platform=macOS"]
        with tempfile.TemporaryDirectory() as app:
            source = Path(app) / "app/Store.swift"
            source.parent.mkdir()
            source.write_text("func save() { SecItemAdd(query as CFDictionary, nil) }\n")
            subprocess.run(["git", "init", "-q", app], check=True, timeout=60)
            subprocess.run(["git", "-C", app, "add", "-A"], check=True, timeout=60)
            self.assertIn("app/Store.swift", m.keychain_refusal("xcodebuild", test, app) or "")
            self.assertTrue(m.keychain_refusal("xcrun", ["xcodebuild", *test], app))
            self.assertIsNone(m.keychain_refusal("xcodebuild", ["build", "-destination", "platform=macOS"], app))
            source.write_text('let underTests = env["XCTestConfigurationFilePath"] != nil\n'
                              "func save() { SecItemAdd(query as CFDictionary, nil) }\n")
            self.assertIsNone(m.keychain_refusal("xcodebuild", test, app))


class WhoReachesTheMac(unittest.TestCase):
    # MEASURES (function): a fork's or an outsider's code is never given a runner on the owner's Mac
    # IF RED (3): stop the release; a stranger's code could run on the Mac
    # SEEN RED: fleet-plugin/scripts/mac/mac_runner.py: `return "code from a fork"` -> `return None`
    # RUN: python3 -m unittest discover -s fleet-plugin/tests -p test_mac_runner.py
    def test_a_fork_or_outsider_is_refused(self):
        self.assertIsNone(m.refusal(run_info(), OWNER, REPO))
        self.assertTrue(m.refusal(run_info(head_repository={"full_name": "them/app"}), OWNER, REPO))
        self.assertTrue(m.refusal(run_info(actor={"login": "them"}), OWNER, REPO))
        self.assertTrue(m.refusal(run_info(triggering_actor={"login": "dependabot[bot]"}), OWNER, REPO))
        self.assertTrue(m.refusal(run_info(event="pull_request_target"), OWNER, REPO))

    # MEASURES (function): a job that reaches the runner without being the expected one never starts
    # IF RED (3): stop the release; a hand-written `runs-on` could use the Mac
    # SEEN RED: fleet-plugin/scripts/mac/mac_runner.py: `        if environ.get(key) != value:` -> `        if False:`
    # RUN: python3 -m unittest discover -s fleet-plugin/tests -p test_mac_runner.py
    def test_the_hook_starts_only_the_expected_job(self):
        self.assertIsNone(m.hook_refusal(hook_env(), EXPECT, {}))
        self.assertTrue(m.hook_refusal(hook_env(GITHUB_RUN_ID="8"), EXPECT, {}))
        self.assertTrue(m.hook_refusal(hook_env(GITHUB_REPOSITORY="them/app"), EXPECT, {}))
        self.assertTrue(m.hook_refusal(hook_env(), None, {}))

    # MEASURES (function): a pull request from a fork is stopped on the Mac itself
    # IF RED (3): stop the release; the last check on the Mac would pass a stranger's code
    # SEEN RED: fleet-plugin/scripts/mac/mac_runner.py: `            return "pull request from a fork"` -> `            return None`
    # RUN: python3 -m unittest discover -s fleet-plugin/tests -p test_mac_runner.py
    def test_the_hook_refuses_a_fork_pull_request(self):
        env = hook_env(GITHUB_EVENT_NAME="pull_request")
        fork = {"pull_request": {"head": {"repo": {"full_name": "them/app"}}}}
        ours = {"pull_request": {"head": {"repo": {"full_name": REPO}}}}
        self.assertIsNone(m.hook_refusal(env, EXPECT, ours))
        self.assertTrue(m.hook_refusal(env, EXPECT, fork))


    # MEASURES (function): a refused job runs none of its steps, not even `if: always()` ones
    # IF RED (3): stop the release; a refused job's steps would still run on the Mac
    # SEEN RED: fleet-plugin/scripts/mac/mac_runner.py: `        os.killpg(os.getpgrp(), signal.SIGKILL)` -> `        pass`
    # RUN: python3 -m unittest discover -s fleet-plugin/tests -p test_mac_runner.py
    def test_a_refusal_stops_the_runner(self):
        with mock.patch.object(m.os, "killpg") as kill, mock.patch.object(m, "EXPECT", Path("/nonexistent")), \
                redirect_stdout(io.StringIO()):
            m.hook()
        self.assertTrue(kill.called)


class OneBadRepository(unittest.TestCase):
    # MEASURES (function): a renamed repository is offered once, under its new name
    # IF RED (2): hold; turning the runner on would stop it at the first write
    # SEEN RED: fleet-plugin/scripts/mac/mac_runner.py: `return list(dict.fromkeys(n for n in names if n))` -> `return list(repos)`
    # RUN: python3 -m unittest discover -s fleet-plugin/tests -p test_mac_runner.py
    def test_old_names_are_resolved(self):
        def github(method, path, body=None, missing=None):
            return {"full_name": "me/new"}
        self.assertEqual(m.current_names(github, ["me/old", "me/new"]), ["me/new"])

    # MEASURES (function): one repository that refuses writes does not stop the others
    # IF RED (2): hold; the runner would stop taking every job
    # SEEN RED: fleet-plugin/scripts/mac/mac_runner.py: `except (RuntimeError, OSError) as refused:` -> `except KeyError as refused:`
    # RUN: python3 -m unittest discover -s fleet-plugin/tests -p test_mac_runner.py
    def test_the_others_are_still_offered(self):
        def github(method, path, body=None, missing=None):
            if "me/bad" in path:
                raise RuntimeError("307")
            return {}
        renewed = {}
        with redirect_stdout(io.StringIO()):
            try:
                m.offer(github, ["me/bad", "me/good"], renewed)
            except RuntimeError:
                self.fail("one repository's refusal stopped the rest")
        self.assertEqual(list(renewed), ["me/good"])


class QueuedHostedJobs(unittest.TestCase):
    # MEASURES (function): a queued store build is never taken onto the owner's Mac
    # IF RED (3): stop the release; signing would run against the owner's keychain
    # SEEN RED: fleet-plugin/scripts/mac/mac_runner.py: `and not NEVER.search(name)` -> `and True`
    # RUN: python3 -m unittest discover -s fleet-plugin/tests -p test_mac_runner.py
    def test_store_builds_stay_on_github(self):
        jobs = [{"status": "queued", "labels": ["xcode-27"]}]
        def github(method, path, body=None, missing=None):
            if "/jobs" in path:
                return {"jobs": jobs}
            name = "App Store build (cloud)" if "me/store" in path else "Tests"
            return {"workflow_runs": [{"id": 1, "name": name}] if "queued" in path else []}
        found = list(m.waiting(github, ["me/store", "me/app"], ("xcode-27",)))
        self.assertEqual([f[0] for f in found], ["me/app"])


class NothingIsLeftWaiting(unittest.TestCase):
    # MEASURES (function): a job routed to the Mac that it will not serve is run again on GitHub
    # IF RED (2): hold; a job would sit queued for a day
    # SEEN RED: fleet-plugin/scripts/mac/mac_runner.py: `if not any(j["status"] == "queued"` -> `if True or not any(j["status"] == "queued"`
    # RUN: python3 -m unittest discover -s fleet-plugin/tests -p test_mac_runner.py
    def test_a_queued_job_is_sent_to_github(self):
        def github(method, path, body=None, missing=None):
            if "/jobs" in path:
                return {"jobs": [{"status": "queued", "labels": ["hsmac-7-1"]}]}
            return {"status": "in_progress"}
        with tempfile.TemporaryDirectory() as d, mock.patch.object(m, "CLAIMED", Path(d) / "c.json"), \
                mock.patch.object(m, "RERUN", Path(d) / "r.json"), mock.patch.object(m, "send_to_github") as send:
            m.write_json(m.CLAIMED, {"7": REPO})
            m.sweep(github)
        send.assert_called_once_with(github, REPO, 7)


class WhatAJobMayDo(unittest.TestCase):
    # MEASURES (function): no simulator, test run, keychain command, or sudo happens on the owner's Mac
    # IF RED (3): stop the release; the Mac could be taken over by a simulator or lose a keychain
    # SEEN RED: fleet-plugin/scripts/mac/mac_runner.py: `        if "simulator" in text or ` -> `        if False and `
    # RUN: python3 -m unittest discover -s fleet-plugin/tests -p test_mac_runner.py
    @mock.patch.object(m, "CONFIG", Path("/nonexistent"))       # not this Mac's own setup
    def test_refused_commands(self):
        for tool, args in (("xcodebuild", ["build", "-destination", "generic/platform=iOS Simulator"]),
                           ("xcodebuild", ["test", "-destination", "platform=macOS"]),
                           ("xcrun", ["simctl", "list"]), ("xcrun", ["--sdk", "iphonesimulator", "--show-sdk-path"]),
                           ("xcrun", ["xcodebuild", "test"]), ("open", ["-a", "Simulator"]), ("brew", ["upgrade"]),
                           ("xcodebuild", ["build", "-destination", "name=iPhone 17"]),
                           ("xcodebuild", ["-downloadPlatform", "iOS"]),
                           ("security", ["default-keychain"]), ("sudo", ["true"])):
            with redirect_stderr(io.StringIO()):
                self.assertEqual(m.shim(tool, args) if m.command_refusal(tool, args) else 0, 1, (tool, args))
        for destination in ("generic/platform=iOS", "platform=macOS,arch=arm64"):
            self.assertIsNone(m.command_refusal("xcodebuild", ["build", "-destination", destination]))
        self.assertEqual(m.limited_xcrun(["--find", "xcodebuild"]), ["--find", "xcodebuild"])

    # MEASURES (function): a build on the Mac leaves cores free for the owner
    # IF RED (2): hold; a build would take every core
    # SEEN RED: fleet-plugin/scripts/mac/mac_runner.py: `return list(args) + ["-jobs", str(BUILD_JOBS)]` -> `return list(args)`
    # RUN: python3 -m unittest discover -s fleet-plugin/tests -p test_mac_runner.py
    def test_builds_are_limited(self):
        self.assertEqual(m.limited(["build"]), ["build", "-jobs", "2"])
        self.assertEqual(m.limited(["-version"]), ["-version"])


class ABotRetryComesBackAsTheOwner(unittest.TestCase):
    # MEASURES (function): with the Mac lent, a retry the bot started runs again under the owner's name, once; a
    # stranger's run or a store build is never started again from here
    # IF RED (3): stop; jobs would wait on GitHub while the Mac sits idle, or someone else's code would be run again
    # SEEN RED: fleet-plugin/scripts/mac/mac_runner.py: `if str(info["id"]) in done:` -> `if False:`
    # RUN: python3 -m unittest discover -s fleet-plugin/tests -p test_mac_runner.py
    def test_once_as_the_owner_and_only_the_owners(self):
        posts = []
        class Hub:
            cache = {}
            def __call__(self, method, path, body=None, missing=None):
                if method == "POST":
                    posts.append(path.rsplit("/", 1)[-1])
                return {"jobs": [{"status": "queued"}], "status": "completed"}
        bot = run_info(triggering_actor={"login": "github-actions[bot]"}, name="Apple plays check")
        stranger = run_info(id=8, actor={"login": "x"}, triggering_actor={"login": "github-actions[bot]"}, name="Tests")
        store = run_info(id=9, triggering_actor={"login": "github-actions[bot]"}, name="App Store build (cloud)")
        with tempfile.TemporaryDirectory() as tmp, mock.patch.object(m, "TAKEN_BACK", Path(tmp) / "t.json"), \
                redirect_stdout(io.StringIO()):
            self.assertTrue(m.take_back(Hub(), REPO, bot, OWNER, {}))
            for other in (bot, stranger, store, run_info(id=10)):
                self.assertFalse(m.take_back(Hub(), REPO, other, OWNER, {}))
        self.assertEqual(posts, ["cancel", "rerun"])


class TheSetupIsRemembered(unittest.TestCase):
    last = {"repos": ["me/app"], "named": True, "hosted": True, "tests": True, "skip": ["Docs"], "order": ["fix/a"]}

    def words(self, **given):
        base = dict(reset=False, repo=None, hosted=None, tests=None, skip=None, first=None)
        return mock.Mock(**{**base, **given})

    # MEASURES (function): a bare `mac-runner on` does what the owner last set up, and reset forgets it
    # IF RED (2): hold; turning the runner on would silently change what it takes
    # SEEN RED: fleet-plugin/scripts/mac/mac_runner.py: `return last.get(key, default) if given is None else given` -> `return given or default`
    # RUN: python3 -m unittest discover -s fleet-plugin/tests -p test_mac_runner.py
    def test_bare_on_keeps_the_last_setup(self):
        self.assertEqual(m.setup_from(self.words(), self.last), self.last)
        self.assertEqual(m.setup_from(self.words(tests=False), self.last), {**self.last, "tests": False})
        self.assertEqual(m.setup_from(self.words(reset=True), self.last),
                         {"repos": None, "named": False, "hosted": False, "tests": False, "skip": [], "order": []})

    # MEASURES (function): turning tests off refuses them, even for a job already on the Mac
    # IF RED (2): hold; an app could still open on the owner's screen after they said no
    # SEEN RED: fleet-plugin/scripts/mac/mac_runner.py: `if not read_json(CONFIG, {}).get("tests"):` -> `if False:`
    # RUN: python3 -m unittest discover -s fleet-plugin/tests -p test_mac_runner.py
    def test_tests_follow_the_setting(self):
        args = ["test", "-destination", "platform=macOS"]
        with tempfile.TemporaryDirectory() as d, mock.patch.object(m, "CONFIG", Path(d) / "config.json"):
            m.write_json(m.CONFIG, {"tests": True})
            self.assertIsNone(m.command_refusal("xcodebuild", args))
            for elsewhere in (["test", "-scheme", "x"], ["test", "-destination", "generic/platform=iOS"]):
                self.assertTrue(m.command_refusal("xcodebuild", elsewhere), elsewhere)
            m.write_json(m.CONFIG, {"tests": False})
            self.assertTrue(m.command_refusal("xcodebuild", args))


class TheWrongJobNeverComes(unittest.TestCase):
    # MEASURES (function): a queued job that reads a secret, needs a simulator, or a missing Python is left to GitHub
    # IF RED (3): stop the release; a signing job or its secrets could reach the owner's Mac
    # SEEN RED: fleet-plugin/scripts/mac/mac_runner.py: `        return "it reads a secret"` -> `        pass`
    # RUN: python3 -m unittest discover -s fleet-plugin/tests -p test_mac_runner.py
    def test_workflows_left_to_github(self):
        py = "uses: actions/setup-python@v5\nwith:\n  python-version: '{}'"
        for text in ("run: x ${{ secrets.KEY }}", "secrets: inherit", "  environment: store", "run: xcrun simctl list",
                     py.format("3.11"), "timeout-minutes: 240", "",
                     "timeout-minutes: ${{ inputs.t }}", "x: ${{ toJSON(secrets) }}", "secrets: 'inherit'",
                     py.format("3.12") + "\n  python-version: ${{ matrix.p }}"):
            self.assertTrue(m.workflow_refusal(text, ["3.12.11"]), text)
        for text in ("run: x ${{ secrets.GITHUB_TOKEN }}", py.format("3.12")):
            self.assertIsNone(m.workflow_refusal(text, ["3.12.11"]), text)

    # MEASURES (function): no runner is offered while a job it must not have waits for the same label
    # IF RED (2): hold; GitHub would hand that job to the Mac, which would kill it
    # SEEN RED: fleet-plugin/scripts/mac/mac_runner.py: `            safe = False` -> `            pass`
    # RUN: python3 -m unittest discover -s fleet-plugin/tests -p test_mac_runner.py
    def test_a_waiting_refused_job_stops_the_offer(self):
        def github(method, path, body=None, missing=None):
            if "/jobs" in path:
                return {"jobs": [{"status": "queued", "labels": ["xcode-27"]}]}
            return {"workflow_runs": [run_info(id=1, name="Tests"), run_info(id=2, name="App Store build")]
                    if "queued" in path else []}
        with mock.patch.object(m, "workflow_refusal", return_value=None), \
                mock.patch.object(m, "GAVE_UP", Path("/nonexistent")):
            self.assertEqual(m.takeable(github, REPO, "xcode-27", OWNER, {}), ([1], False))


class ARunningJobSurvives(unittest.TestCase):
    # MEASURES (function): `mac-runner on` never restarts a live background program, so it cannot kill a job
    # IF RED (3): stop the release; updating the runner would kill the job on the Mac
    # SEEN RED: fleet-plugin/scripts/mac/mac_runner.py: `return not (is_loaded and alive(state))` -> `return True`
    # RUN: python3 -m unittest discover -s fleet-plugin/tests -p test_mac_runner.py
    def test_on_leaves_a_live_program_running(self):
        with mock.patch.object(m, "alive", return_value=True):
            self.assertFalse(m.needs_start({"pid": 1}, True))
            self.assertTrue(m.needs_start({"pid": 1}, False))
        with mock.patch.object(m, "alive", return_value=False):
            self.assertTrue(m.needs_start({}, True))


class NothingAJobStartedOutlivesIt(unittest.TestCase):
    # MEASURES (function): a cancelled job leaves no xcodebuild or xctest running on the owner's Mac
    # IF RED (2): hold the release; each cancelled test job would leave processes behind
    # SEEN RED: fleet-plugin/scripts/mac/mac_runner.py: `    for sig, wait in ((signal.SIGINT, grace), (signal.SIGKILL, 10)):` -> `    for sig, wait in ((signal.SIGINT, grace), (signal.SIGKILL, 10)) if process.poll() is None else ():`
    # RUN: python3 -m unittest discover -s fleet-plugin/tests -p test_mac_runner.py -k test_a_child_left_by_an_ended_runner
    def test_a_child_left_by_an_ended_runner_is_stopped(self):
        runner = subprocess.Popen(["/bin/sh", "-c", "sleep 60 >/dev/null 2>&1 & echo $!"],
                                  stdout=subprocess.PIPE, text=True, start_new_session=True)
        with runner.stdout:
            child = int(runner.stdout.readline())
        runner.wait(10)                                      # as a canceled job's runner ends
        m.stop_group(runner, grace=0.5)

        def alive():
            state = subprocess.run(["ps", "-o", "stat=", "-p", str(child)], capture_output=True, text=True).stdout
            return bool(state.strip()) and not state.startswith("Z")
        for _ in range(50):
            if not alive():
                break
            time.sleep(0.1)
        left = alive()
        if left:
            os.kill(child, signal.SIGKILL)
        self.assertFalse(left)


class WhenTheMacIsNeeded(unittest.TestCase):
    # MEASURES (function): no job starts on battery, short of memory or disk, or with the Mac loaded
    # IF RED (2): hold; a job would start while the owner needs the Mac
    # SEEN RED: fleet-plugin/scripts/mac/mac_runner.py: `    return devlease.short_of(facts, max_load=MAX_LOAD_PER_CPU * facts.get("cpus", 8)) or None` -> `    return None`
    # RUN: python3 -m unittest discover -s fleet-plugin/tests -p test_mac_runner.py
    def test_each_limit_holds_the_job(self):
        fine = {"battery": False, "pressure": 2, "free": 40, "disk": 90, "load": 6, "cpus": 8, "ram": 8, "swap": 1}
        self.assertIsNone(m.unhealthy(fine))
        self.assertIsNone(m.unhealthy({**fine, "load": 12}))   # the runner takes jobs up to two per core
        for change in ({"battery": True}, {"pressure": 4}, {"free": 10}, {"disk": 5}, {"load": 17}, {"swap": 7},
                       {"building": "ear-drama (pid 9)"}):
            self.assertTrue(m.unhealthy({**fine, **change}), change)

    # MEASURES (function): a job from GitHub holds this Mac's one build slot for as long as it runs
    # IF RED (3): stop; a session's build would start beside the runner's, as on December 25, 2026
    # SEEN RED: fleet-plugin/scripts/mac/mac_runner.py: `with devlease.hold([devlease.SLOT], task=f"job in {repo}"):` -> `if True:`
    # RUN: python3 -m unittest discover -s fleet-plugin/tests -p test_mac_runner.py -k test_a_job_holds_the_build_slot
    def test_a_job_holds_the_build_slot(self):
        with tempfile.TemporaryDirectory() as tmp:
            root, seen = Path(tmp), []
            (root / "config.json").write_text('{"owner": "me", "repos": ["me/app"]}')
            (root / "on").touch()

            def serve(*_):
                seen.append((m.devlease.read("mac-heavy") or {}).get("task"))
                (root / "on").unlink()                       # one job, then the program ends
                return True
            fakes = {name: mock.DEFAULT for name in ("GitHub", "offer", "withdraw", "rerun_refused", "rerun_owed",
                                                     "sweep", "sweep_finished", "tidy_up", "install_runner", "say")}
            paths = {name: root / name.lower() for name in ("STATE", "CLAIMED", "RERUN", "REFUSED", "BLOCKED",
                                                            "STOP_NOW", "PLIST")}
            with mock.patch.multiple(m, **fakes), mock.patch.multiple(
                    m, **paths, CONFIG=root / "config.json", ON=root / "on", serve=serve, POLL=0,
                    waiting=lambda *_: [(REPO, run_info(), "hsmac-7-1", True)], require_approval=lambda *_: True,
                    measure=lambda: {}), \
                    mock.patch.object(m.devlease, "DIR", root / "leases"), mock.patch.object(m.signal, "signal"):
                m.daemon()
                self.assertEqual(seen, ["job in me/app"])
                self.assertIsNone(m.devlease.read("mac-heavy"), "the slot outlived the job")

    # MEASURES (function): the installed runner starts: what it needs is installed with it
    # IF RED (3): stop the release; after an update the background program would crash at every start
    # SEEN RED: fleet-plugin/scripts/mac/mac_runner.py: `for name in ("devlease.py", me.name):` -> `for name in (me.name,):`
    # RUN: python3 -m unittest discover -s fleet-plugin/tests -p test_mac_runner.py -k test_the_installed_copy_runs
    def test_the_installed_copy_runs(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            with mock.patch.multiple(m, BIN=root / "bin", SHIMS=root / "shims", COMMAND=root / "mac-runner"):
                m.install_self()
            r = subprocess.run([sys.executable, "-I", str(root / "bin/mac_runner.py"), "--help"], capture_output=True, text=True)
            self.assertEqual((r.returncode, "status" in r.stdout), (0, True), r.stderr)


class ABlockedRunner(unittest.TestCase):
    # MEASURES (function): a Mac whose runner cannot connect stops taking jobs instead of failing each one
    # IF RED (2): hold; every job would wait for a runner that never connects
    # SEEN RED: fleet-plugin/scripts/mac/mac_runner.py: `and seconds > CONNECT_WAIT` -> `and False`
    # RUN: python3 -m unittest discover -s fleet-plugin/tests -p test_mac_runner.py
    def test_no_connection_counts_as_blocked(self):
        self.assertTrue(m.never_connected("", 100))
        self.assertFalse(m.never_connected("", 10))
        self.assertFalse(m.never_connected("Listening for Jobs", 100))


class Software(unittest.TestCase):
    # MEASURES (function): runner software is installed only when GitHub's published checksums agree
    # IF RED (3): stop the release; an altered download could run on the Mac
    # SEEN RED: fleet-plugin/scripts/mac/mac_runner.py: `    if len(values) != 1:` -> `    if not values:`
    # RUN: python3 -m unittest discover -s fleet-plugin/tests -p test_mac_runner.py
    def test_checksums_must_agree(self):
        def release(digest, noted):
            return {"assets": [{"name": "r.tar.gz", "digest": "sha256:" + digest, "browser_download_url": "u"}],
                    "body": f"<!-- BEGIN SHA osx-arm64 -->{noted}<!-- END SHA osx-arm64 -->"}
        self.assertEqual(m.checksum_of(release("a" * 64, "a" * 64), "r.tar.gz"), ("u", "a" * 64))
        with self.assertRaises(RuntimeError):
            m.checksum_of(release("a" * 64, "b" * 64), "r.tar.gz")


class Routing(unittest.TestCase):
    workflows = ROOT / ".github/workflows"

    # MEASURES (function): the shared workflow asks the Mac only for the owner's own, opted-in runs
    # IF RED (3): stop the release; fork or outsider runs could be routed to the Mac
    # SEEN RED: .github/workflows/reusable-apple-runner.yml: `head.repo.full_name == github.repository)` -> `head.repo.full_name != '')`
    # SOURCE RULE: the condition is a GitHub expression that nothing here can run
    # RUN: python3 -m unittest discover -s fleet-plugin/tests -p test_mac_runner.py
    def test_the_router_keeps_outsiders_out(self):
        text = " ".join((self.workflows / "reusable-apple-runner.yml").read_text().split())
        for clause in ("inputs.local && vars.MAC_RUNNER_UNTIL != ''", "github.actor == github.repository_owner",
                       "github.triggering_actor == github.repository_owner",
                       "github.event.pull_request.head.repo.full_name == github.repository)"):
            self.assertIn(clause, text)

    # MEASURES (function): a workflow that opts a job in to the Mac holds no simulator, test, signing, or secret
    # IF RED (3): stop the merge; such a job must stay on GitHub's Macs
    # SEEN RED: .github/workflows/reusable-apple-check.yml: `CODE_SIGNING_ALLOWED=NO < /dev/null` -> `CODE_SIGNING_ALLOWED=NO "${{ secrets.KEY }}" < /dev/null`
    # SOURCE RULE: the rule is about what a workflow file says
    # RUN: python3 -m unittest discover -s fleet-plugin/tests -p test_mac_runner.py
    def test_opted_in_workflows_need_no_simulator_or_secret(self):
        checked = []
        for path in self.workflows.glob("*.yml"):
            text = path.read_text()
            if path.name == "reusable-apple-runner.yml" or not re.search(r"^\s+local:\s", text, re.M):
                continue
            checked.append(path.name)
            code = "\n".join(line for line in text.splitlines() if not line.strip().startswith(("#", "local:")))
            for banned in ("secrets.", "Simulator", "simctl", "xcodebuild test", "security "):
                self.assertNotIn(banned, code, path.name)
        self.assertIn("reusable-apple-check.yml", checked)


if __name__ == "__main__":
    unittest.main()
