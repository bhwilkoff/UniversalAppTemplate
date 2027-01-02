import json
import os
import shutil
import subprocess
import sys
import time
import unittest
from pathlib import Path

from helpers import PLUGIN, Case


class Repo(Case):
    """A bare remote, this session's checkout, and a second clone that moves the remote."""

    def git(self, *args, cwd):
        return subprocess.run(["git", "-C", str(cwd), *args], env=self.env, check=True,
                              capture_output=True, text=True).stdout.strip()

    def commit(self, clone, text, push=True):
        (clone / "SCRATCHPAD.md").write_text(f"# Pad\n\n## Current state\n\n{text}\n\n## Next actions\n\n- {text}\n")
        self.git("add", "-A", cwd=clone)
        self.git("commit", "-qm", text, cwd=clone)
        if push:
            self.git("push", "-q", "origin", "main", cwd=clone)

    def setUp(self):
        super().setUp()
        self.remote, self.work, self.other = (self.tmp / n for n in ("remote.git", "work", "other"))
        self.git("init", "-q", "--bare", "-b", "main", str(self.remote), cwd=self.tmp)
        self.git("clone", "-q", str(self.remote), str(self.other), cwd=self.tmp)
        self.commit(self.other, "Old item.")
        self.git("clone", "-q", str(self.remote), str(self.work), cwd=self.tmp)

    def advance(self):
        self.commit(self.other, "New item from the remote.")

    def brief(self, session="s1", source="startup", model="claude-sonnet-5-6", **extra):
        return self.script("brief.py", {"session_id": session, "cwd": str(self.work), "source": source,
                                        "model": model, "hook_event_name": "SessionStart", **extra})

    def head(self):
        return self.git("rev-parse", "HEAD", cwd=self.work)


class Checkout(Repo):
    def test_clean_checkout_fast_forwards_and_shows_the_new_state(self):
        self.advance()
        before = self.head()
        out = self.brief()
        self.assertNotEqual(self.head(), before)
        self.assertIn("Fast-forwarded 1 commit", out)
        self.assertIn("New item from the remote.", out)
        self.assertNotIn("Old item.", out)

    def test_dirty_tree_is_not_moved_and_state_is_read_from_origin(self):
        self.advance()
        before = self.head()
        (self.work / "SCRATCHPAD.md").write_text("local edit\n")
        out = self.brief()
        self.assertEqual(self.head(), before)
        self.assertIn("behind main by 1", out)
        self.assertIn("1 uncommitted", out)
        self.assertIn("New item from the remote.", out)
        self.assertEqual((self.work / "SCRATCHPAD.md").read_text(), "local edit\n")

    def fake_git(self, body):
        """Put a `git` first on PATH that runs `body` and then the real one."""
        import shutil
        real = shutil.which("git")
        folder = self.tmp / "fakebin"
        folder.mkdir(exist_ok=True)
        (folder / "git").write_text(f"#!/bin/sh\n{body}\nexec {real} \"$@\"\n")
        (folder / "git").chmod(0o755)
        self.env["PATH"] = f"{folder}:{self.env['PATH']}"

    def test_a_status_that_never_answers_moves_nothing(self):
        self.advance()
        before = self.head()
        (self.work / "SCRATCHPAD.md").write_text("local edit\n")
        self.fake_git('case "$*" in *" status "*) sleep 30;; esac')
        out = self.brief()
        self.assertEqual(self.head(), before)
        self.assertIn("nothing was moved", out)

    def test_a_status_that_fails_moves_nothing(self):
        self.advance()
        before = self.head()
        self.fake_git('case "$*" in *" status "*) exit 128;; esac')
        self.assertIn("nothing was moved", self.brief())
        self.assertEqual(self.head(), before)

    def test_only_a_new_session_moves_files(self):
        self.advance()
        before = self.head()
        for source in ("compact", "resume", "fork", "clear"):
            self.brief(source=source)
            self.assertEqual(self.head(), before, source)
        self.script("brief.py", {"session_id": "s1", "cwd": str(self.work)}, "--refresh")
        self.assertEqual(self.head(), before)
        self.brief()
        self.assertNotEqual(self.head(), before)

    def test_another_session_in_the_folder_stops_the_fast_forward(self):
        self.brief("first")
        self.advance()
        (self.state / "fetched").rename(self.state / "fetched-old")
        (self.work / ".git" / "FETCH_HEAD").unlink(missing_ok=True)
        before = self.head()
        out = self.brief("second")
        self.assertEqual(self.head(), before)
        self.assertIn("another session is in this folder", out)

    def stuck(self, pattern):
        """git that ignores TERM and hangs, with its helper, on commands matching pattern."""
        pids = self.tmp / "pids"
        self.fake_git(f'case "$*" in {pattern}) trap "" TERM; sleep 30 & echo $! >> {pids}; '
                      f'echo $$ >> {pids}; wait;; esac')
        start = time.monotonic()
        out = self.brief()
        self.assertLess(time.monotonic() - start, 5.5, out)
        time.sleep(0.3)
        for pid in pids.read_text().split():
            alive = subprocess.run(["ps", "-o", "stat=", "-p", pid], capture_output=True, text=True).stdout.strip()
            self.assertIn(alive[:1], ("", "Z"), f"process {pid} outlived the brief")
        return out

    def test_every_git_call_hanging_still_ends_in_time(self):
        self.assertIn("did not answer in time", self.stuck("*"))

    def test_slow_later_calls_print_what_was_read(self):
        out = self.stuck('*" status "*|*" worktree "*|*" show "*|*" rev-list "*')
        self.assertIn("branch main", out)

    def test_a_hung_fetch_and_merge_leave_nothing_running(self):
        self.advance()
        self.assertIn("Offline", self.stuck('*" fetch "*'))

    def test_a_merge_past_the_deadline_is_left_to_finish(self):
        """Fails when: opening a session can leave half the files new and half old."""
        self.advance()
        before, stopped = self.head(), self.tmp / "stopped"
        self.fake_git(f"""case "$*" in *" merge "*) trap 'touch {stopped}; exit 1' TERM INT HUP; sleep 5;; esac""")
        start = time.monotonic()
        out = self.brief()
        self.assertLess(time.monotonic() - start, 4.5)
        self.assertIn("Still updating", out)
        self.assertNotIn("Fast-forwarded", out)
        self.assertIn("New item from the remote.", out)      # read from origin, not the folder
        self.assertEqual(self.head(), before)
        pid = out.split("kill -0 ")[1].split()[0]
        wait = subprocess.run(["sh", "-c", f"while kill -0 {pid} 2>/dev/null; do sleep 0.1; done"], timeout=20)
        self.assertEqual(wait.returncode, 0)
        self.assertFalse(stopped.exists(), "the merge was signalled")
        self.assertNotEqual(self.head(), before)
        self.assertEqual(self.git("status", "--porcelain", cwd=self.work), "")

    def test_files_that_go_through_a_filter_are_left_to_the_person(self):
        """Fails when: Git LFS downloads run inside a four-second hook."""
        ran = self.tmp / "filter-ran"
        self.git("config", "filter.big.smudge", f"sh -c 'touch {ran}; cat'", cwd=self.work)
        self.advance()
        self.assertIn("Fast-forwarded", self.brief())        # a filter nothing uses is no reason to stop
        for arriving in (True, False):                       # the rule comes with the update, then is here already
            if arriving:
                (self.other / ".gitattributes").write_text("*.bin filter=big\n")
            (self.other / "a.bin").write_text(f"{arriving}\n")
            self.commit(self.other, f"Binary {arriving}.")
            before = self.head()
            out = self.script("brief.py", {"session_id": "s1", "cwd": str(self.work)}, "--refresh")
            self.assertIn("behind main by 1", out)
            self.assertIn("filter", self.brief())
            self.assertEqual(self.head(), before)
            self.assertFalse(ran.exists())
            self.git("merge", "-q", "--ff-only", "origin/main", cwd=self.work)
            ran.unlink()

    def test_a_partial_clone_missing_the_new_files_is_not_moved(self):
        """Fails when: git runs out of files half way, or goes to the network for them."""
        self.git("config", "uploadpack.allowFilter", "true", cwd=self.remote)
        shutil.rmtree(self.work)
        self.git("clone", "-q", "--filter=blob:none", f"file://{self.remote}", str(self.work), cwd=self.tmp)
        self.advance()
        before = self.head()
        out = self.brief()
        self.assertIn("partial clone", out)
        self.assertEqual(self.head(), before)
        self.assertEqual(self.git("status", "--porcelain", cwd=self.work), "")
        new = self.git("rev-parse", "origin/main:SCRATCHPAD.md", cwd=self.work)
        self.env["GIT_NO_LAZY_FETCH"] = "1"
        have = subprocess.run(["git", "-C", str(self.work), "cat-file", "-e", new], env=self.env, capture_output=True)
        self.assertNotEqual(have.returncode, 0, "the brief downloaded it")

    def test_another_branch_is_not_moved(self):
        self.git("checkout", "-qb", "feature", cwd=self.work)
        self.advance()
        before = self.head()
        self.assertIn("behind main by 1", self.brief())
        self.assertEqual(self.head(), before)

    def test_fast_forward_runs_no_git_hook(self):
        hook = self.work / ".git" / "hooks" / "post-merge"
        hook.write_text(f"#!/bin/sh\ntouch '{self.tmp}/hook-ran'\n")
        hook.chmod(0o755)
        self.advance()
        self.assertIn("Fast-forwarded", self.brief())
        self.assertFalse((self.tmp / "hook-ran").exists())

    def test_a_recent_fetch_is_not_repeated_and_refresh_repeats_it(self):
        self.brief()
        self.advance()
        self.assertNotIn("New item", self.brief())
        self.assertIn("New item", self.script("brief.py", {"session_id": "s1", "cwd": str(self.work)}, "--refresh"))

    def test_unroutable_origin_returns_in_time_and_says_offline(self):
        for url in ("http://10.255.255.1/x/y.git", "ssh://git@10.255.255.1/x/y.git"):
            self.git("remote", "set-url", "origin", url, cwd=self.work)
            start = time.monotonic()
            out = self.brief()
            self.assertLess(time.monotonic() - start, 4.0, url)
            self.assertIn("Offline", out)

    def test_folder_that_is_not_a_repository(self):
        out = self.script("brief.py", {"session_id": "s", "cwd": str(self.tmp)})
        self.assertIn("not a git repository", out)


class Contents(Repo):
    def test_second_session_in_the_folder_is_said_plainly_and_ending_removes_it(self):
        self.brief("first")
        out = self.brief("second")
        self.assertIn("IN THIS FOLDER", out)
        self.script("brief.py", {"session_id": "first", "reason": "other"}, "--end")
        self.assertNotIn("Another session", self.brief("second"))

    def test_worktrees_are_listed(self):
        self.git("worktree", "add", "-qb", "side", str(self.tmp / "sidecar"), cwd=self.work)
        self.assertIn("sidecar (side)", self.brief())

    def test_leases_and_free_devices(self):
        self.bench(ipad={"udid": "x"}, pixel={"serial": "y"}, mine={"udid": "z", "never": True})
        self.lease("ipad", owner="tidbits")
        out = self.brief()
        self.assertIn("Leased: ipad by tidbits", out)
        self.assertIn("Free bench devices (yours to lease): pixel", out)
        self.assertNotIn("mine", out)

    def test_usage_and_model_note(self):
        (self.state / "usage-latest.json").write_text(json.dumps(
            {"used_percentage": 64.0, "resets_at": time.time() + 3600, "read_at": time.time()}))
        out = self.brief()
        self.assertIn("64% of the week used", out)
        self.assertNotIn("not Sonnet", out)
        self.assertIn("not Sonnet", self.brief(model="claude-opus-5-6"))

    def test_model_switch_updates_the_registry(self):
        self.brief()
        self.script("brief.py", {"session_id": "s1", "to_model": "claude-opus-5-6"}, "--model")
        self.assertEqual(json.loads((self.state / "sessions" / "s1.json").read_text())["model"], "claude-opus-5-6")

    def test_guard_errors_are_reported_once(self):
        self.script("agent_guard.py", "junk")
        self.assertIn("Guard errors since the last brief: 1", self.brief())
        self.assertNotIn("Guard errors", self.brief())

    def flood(self):
        self.bench(**{f"device-with-a-long-name-{i}": {"udid": "x"} for i in range(200)})
        for i in range(60):
            self.lease(f"leased-{i}", owner="o" * 100)

    def test_size_limits_keep_the_header_and_next_work(self):
        self.flood()
        out = self.brief().rstrip("\n")
        self.assertLessEqual(len(out), 2500)
        self.assertLessEqual(len(out.splitlines()), 40)
        self.assertIn("branch main", out)
        self.assertIn("Old item.", out)

    def test_after_compaction_eight_lines(self):
        self.flood()
        out = self.brief(source="compact").rstrip("\n")
        self.assertLessEqual(len(out.splitlines()), 8)
        self.assertIn("branch main", out)


class FleetCheckout(Repo):
    """With a fleet checkout configured, the next-work lines are the kit's live.py's."""

    def fleet(self, folder, **more):
        folder.mkdir(parents=True, exist_ok=True)
        (folder / "fleet.json").write_text(json.dumps({"template": "someone/template", "apps": [
            {"id": "demo", "name": "Demo App", "repository": "o/demo", "branch": "main", "local_dir": "work"}], **more}))
        self.env["FLEET_GITHUB_API"] = "http://127.0.0.1:9"
        self.env["GH_TOKEN"] = "unused"

    def point_at_demo(self):
        self.git("config", f"url.{self.remote}.insteadOf", "https://github.com/o/demo.git", cwd=self.work)
        self.git("remote", "set-url", "origin", "https://github.com/o/demo.git", cwd=self.work)

    # MEASURES (feature): a session in an app of the fleet opens with that app's newest next item
    # IF RED (2): hold the merge; every session would start from old or no work
    # SEEN RED: fleet-plugin/scripts/brief.py: `env={**os.environ, "FLEET_ROOT": str(fleet)}` -> `env=None`
    # RUN: python3 -m unittest discover -s fleet-plugin/tests -p test_brief.py -k test_the_first_next_line_is_the_new_commits
    def test_the_first_next_line_is_the_new_commits(self):
        self.fleet(self.tmp / "fleet")
        self.config(fleet_checkout=str(self.tmp / "fleet"))
        self.point_at_demo()
        self.advance()
        lines = self.brief().splitlines()
        self.assertTrue(lines[lines.index("Next:") + 1].startswith("- New item from the remote."), lines)

    # MEASURES (feature): a session in someone's own fleet repository opens with their apps
    # IF RED (2): hold the merge
    # SEEN RED: fleet-plugin/scripts/brief.py: `elif is_fleet(c["root"]):` -> `elif here.endswith("/humanshapedfleet"):`
    # RUN: python3 -m unittest discover -s fleet-plugin/tests -p test_brief.py -k test_a_fleet_repository_of_any_name_lists_its_apps
    def test_a_fleet_repository_of_any_name_lists_its_apps(self):
        app = self.tmp / "work"
        mine = self.tmp / "my-fleet"
        self.git("clone", "-q", str(self.remote), str(mine), cwd=self.tmp)
        self.fleet(mine)
        self.config(fleet_checkout=str(mine))
        self.assertTrue(app.is_dir())
        out = self.script("brief.py", {"session_id": "s1", "cwd": str(mine), "source": "startup",
                                       "model": "claude-sonnet-5-6", "hook_event_name": "SessionStart"})
        self.assertIn("Demo App", out)

    # MEASURES (function): on a machine that names no fleet, nothing about a fleet is printed
    # IF RED (2): fix before merging; a stranger would be told about work that is not theirs to run
    # SEEN RED: fleet-plugin/scripts/brief.py: `if not fleet:` -> `if False:`
    # RUN: python3 -m unittest discover -s fleet-plugin/tests -p test_brief.py -k test_with_no_config_nothing_about_a_fleet_is_printed
    def test_with_no_config_nothing_about_a_fleet_is_printed(self):
        self.fleet(self.work)
        self.point_at_demo()
        out = self.brief()
        self.assertNotIn("Demo App", out)
        self.assertNotIn("Next:", out)
        self.assertNotIn("brief failed", out)

    # MEASURES (feature): times in the brief are in the time zone of the machine reading them
    # IF RED (1): fix when the brief is next touched
    # SEEN RED: fleet-plugin/scripts/brief.py: `when = dt.datetime.fromtimestamp(t)` -> `when = dt.datetime.fromtimestamp(t, dt.timezone.utc)`
    # RUN: python3 -m unittest discover -s fleet-plugin/tests -p test_brief.py -k test_the_clock_is_the_machines_own
    def test_the_clock_is_the_machines_own(self):
        r = subprocess.run([sys.executable, "-c",
                            f"import sys; sys.path.insert(0, {str(PLUGIN / 'scripts')!r}); import brief; print(brief.clock(0, 1))"],
                           env={**self.env, "TZ": "Asia/Tokyo"}, capture_output=True, text=True, timeout=30)
        self.assertEqual(r.stdout.strip(), "9:00 AM", r.stderr)


class ClaudesOwnRecords(Repo):
    """Sessions that started before the plugin are only in ~/.claude/sessions."""

    def other_session(self, pid=None, proc_start=None):
        if pid is None:
            sleeper = subprocess.Popen(["sleep", "60"])
            self.addCleanup(lambda: (sleeper.kill(), sleeper.wait()))
            pid = sleeper.pid
        started = proc_start or subprocess.run(
            ["ps", "-o", "lstart=", "-p", str(pid)], capture_output=True, text=True,
            env={**self.env, "TZ": "UTC", "LC_ALL": "C"}).stdout.strip()
        folder = self.home / ".claude" / "sessions"
        folder.mkdir(parents=True, exist_ok=True)
        (folder / f"{pid}.json").write_text(json.dumps(
            {"pid": pid, "sessionId": "older", "cwd": str(self.work), "procStart": started,
             "startedAt": int(time.time() * 1000)}))

    # MEASURES (feature): a session older than the plugin is named, and its files are not moved
    # IF RED (3): stop the release; files would change under a session that is working in them
    # SEEN RED: fleet-plugin/scripts/brief.py: `for rec in common.claude_sessions():` -> `for rec in []:`
    # RUN: python3 -m unittest discover -s fleet-plugin/tests -p test_brief.py -k test_a_session_only_claude_records_is_named_and_stops_the_fast_forward
    def test_a_session_only_claude_records_is_named_and_stops_the_fast_forward(self):
        self.other_session()
        self.advance()
        before = self.head()
        out = self.brief()
        self.assertEqual(self.head(), before)
        self.assertIn("IN THIS FOLDER", out)
        self.assertIn("another session is in this folder", out)

    # MEASURES (feature): an older session that a guard recorded from another folder still holds this one
    # IF RED (3): stop the release; files would change under a session that is working in them
    # SEEN RED: fleet-plugin/scripts/brief.py: `if not {(rec["session_id"], rec["root"]), (rec["pid"], rec["root"])} & known:` -> `if rec["session_id"] not in {w for w, _ in known}:`
    # RUN: python3 -m unittest discover -s fleet-plugin/tests -p test_brief.py -k test_a_guards_record_from_another_folder_does_not_hide_the_session
    def test_a_guards_record_from_another_folder_does_not_hide_the_session(self):
        self.other_session()
        pid = int(next((self.home / ".claude" / "sessions").glob("*.json")).stem)
        self.env["FLEET_SESSION_PID"] = str(pid)
        self.script("wait_guard.py", {"session_id": "older", "cwd": str(self.tmp), "tool_name": "Bash",
                                      "tool_input": {"command": "true"}, "hook_event_name": "PreToolUse",
                                      "model": "claude-sonnet-5-6"})
        self.env["FLEET_SESSION_PID"] = str(os.getpid())
        self.advance()
        before = self.head()
        self.assertIn("IN THIS FOLDER", self.brief())
        self.assertEqual(self.head(), before)

    # MEASURES (feature): a record caught half written still holds the files where they are
    # IF RED (3): stop the release; files would change under a session that is working in them
    # SEEN RED: fleet-plugin/scripts/brief.py: `elif any(r.get("unreadable") for r in others):` -> `elif False:`
    # RUN: python3 -m unittest discover -s fleet-plugin/tests -p test_brief.py -k test_an_unreadable_record_of_a_live_process_stops_the_fast_forward
    def test_an_unreadable_record_of_a_live_process_stops_the_fast_forward(self):
        folder = self.home / ".claude" / "sessions"
        folder.mkdir(parents=True)
        sleeper = subprocess.Popen(["sleep", "60"])
        self.addCleanup(lambda: (sleeper.kill(), sleeper.wait()))
        (folder / f"{sleeper.pid}.json").write_text("")
        self.fake_ps(sleeper.pid)
        self.advance()
        before = self.head()
        out = self.brief()
        self.assertEqual(self.head(), before)
        self.assertIn("could not be read", out)

    def fake_ps(self, pid):
        """`ps` that calls this process claude, as a real session's is."""
        folder = self.tmp / "fakebin"
        folder.mkdir(exist_ok=True)
        (folder / "ps").write_text(f"#!/bin/sh\ncase \"$*\" in *lstart*comm*{pid}*) "
                                   f"echo '{pid} Thu Jan 1 00:00:00 2026 claude'; exit;; esac\n"
                                   f"exec {shutil.which('ps')} \"$@\"\n")
        (folder / "ps").chmod(0o755)
        self.env["PATH"] = f"{folder}:{self.env['PATH']}"

    # MEASURES (feature): a record whose process number now belongs to another program holds nothing back
    # IF RED (2): fix before merging; one stale file would freeze a checkout for good
    # SEEN RED: fleet-plugin/scripts/common.py: `!= lstart and name != "claude":` -> `!= lstart and name == "nothing":`
    # RUN: python3 -m unittest discover -s fleet-plugin/tests -p test_brief.py -k test_a_reused_process_number_is_not_a_session
    def test_a_reused_process_number_is_not_a_session(self):
        self.other_session(proc_start="Thu Jan  1 00:00:00 2026")
        self.advance()
        before = self.head()
        out = self.brief()
        self.assertNotEqual(self.head(), before)
        self.assertNotIn("IN THIS FOLDER", out)

    # MEASURES (feature): in the template itself a new app's first steps are not listed as work
    # IF RED (2): fix before merging; a session would start on steps that are not the template's
    # SEEN RED: fleet-plugin/scripts/brief.py: `if not text or (template and` -> `if not text or (False and`
    # RUN: python3 -m unittest discover -s fleet-plugin/tests -p test_brief.py -k test_the_templates_unfilled_state_is_not_its_work
    def test_the_templates_unfilled_state_is_not_its_work(self):
        (self.other / "SCRATCHPAD.md").write_text(
            "# Project Scratchpad: [APP NAME]\n\n## Current state\n\nSeeded first step.\n")
        self.git("commit", "-qam", "seed", cwd=self.other)
        self.git("push", "-q", "origin", "main", cwd=self.other)
        self.assertIn("Seeded first step.", self.brief())
        url = "https://github.com/bhwilkoff/UniversalAppTemplate.git"
        self.git("config", f"url.{self.remote}.insteadOf", url, cwd=self.work)
        self.git("remote", "set-url", "origin", url, cwd=self.work)
        out = self.brief("s2", source="resume")
        self.assertIn("UniversalAppTemplate", out)
        self.assertNotIn("Seeded first step.", out)


class Wiring(unittest.TestCase):
    def test_every_hook_names_a_script_that_exists(self):
        hooks = json.loads((PLUGIN / "hooks" / "table.json").read_text())["hooks"]
        for event in ("SessionStart", "SessionEnd", "PreToolUse", "SubagentStart", "SubagentStop",
                      "PostToolUse", "PostModelSwitch"):
            self.assertIn(event, hooks)
        matchers = {g["matcher"]: g["hooks"][0]["args"][0] for g in hooks["PreToolUse"] if "matcher" in g}
        self.assertEqual(sorted(matchers), ["Agent", "Bash", "Bash|Monitor", "Bash|Write|Edit", "Bash|Write|Edit|NotebookEdit", "Read",
                                           "SendMessage", "SubagentHandback", "Workflow"])
        for groups in hooks.values():
            for g in groups:
                for h in g["hooks"]:
                    path = h["args"][0].replace("${CLAUDE_PLUGIN_ROOT}", str(PLUGIN))
                    self.assertTrue(Path(path).is_file(), path)

    def test_no_bin_folder_and_guards_use_no_network(self):
        self.assertFalse((PLUGIN / "bin").exists())
        for name in ("common.py", "agent_guard.py", "device_guard.py", "brief.py"):
            text = (PLUGIN / "scripts" / name).read_text()
            for banned in ("urllib.request", "import socket", "http.client"):
                self.assertNotIn(banned, text, name)


if __name__ == "__main__":
    unittest.main()
