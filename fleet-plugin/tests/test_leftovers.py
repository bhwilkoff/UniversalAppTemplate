"""What sessions leave running. A stand-in for Claude Code (a plain process) runs commands the
way it does: each in its own process group, with its marks in the environment. Every real
process these tests stop is one they started: FLEET_ONLY_SESSIONS hides the machine's own."""
import json
import os
import pty
import shutil
import signal
import subprocess
import sys
import time
import unittest
import uuid

from helpers import PLUGIN, Case

SERVER = "import time; time.sleep(300)"


class Session(Case):
    def setUp(self):
        super().setUp()
        self.id = str(uuid.uuid4())
        self.claude = self.spawn([sys.executable, "-c", SERVER])
        self.env.update(FLEET_SESSION_PID=str(self.claude.pid), FLEET_ONLY_SESSIONS=self.id,
                        CLAUDE_CONFIG_DIR=str(self.home / ".claude"))
        self.marks = {"CLAUDE_CODE_SESSION_ID": self.id, "CLAUDE_PID": str(self.claude.pid)}
        self.env_file = self.tmp / "env.sh"
        self.env["CLAUDE_ENV_FILE"] = str(self.env_file)
        self.hook("--start", source="startup")

    def spawn(self, args, **kw):
        p = subprocess.Popen(args, start_new_session=True, stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL,
                             stderr=subprocess.DEVNULL, **kw)
        self.addCleanup(self.finish, p)
        return p

    @staticmethod
    def finish(p):
        if p.poll() is None:
            p.kill()
        p.wait()

    def hook(self, mode, **data):
        return self.script("leftovers.py", {"session_id": self.id, **data}, mode)

    def run_command(self, command, marks=True, note=True, shell="bash"):
        """A finished Bash call that leaves `command` behind. Returns its process number."""
        env = {**self.env, **(self.marks if marks else {})}
        first = self.env_file.read_text() if note else ""
        r = subprocess.run([shell, "-c", f"{first}{command} >/dev/null 2>&1 </dev/null & echo $!"], env=env,
                           capture_output=True, text=True, start_new_session=True, timeout=20, cwd=self.tmp)
        pid = int(r.stdout)
        self.addCleanup(self.kill, pid)
        time.sleep(0.3)
        self.assertTrue(self.alive(pid), "the command did not stay")
        return pid

    def server(self, **kw):
        return self.run_command(f"{sys.executable} -c '{SERVER}'", **kw)

    def orphan(self, args, env=None, terminal=None):
        """A process whose parent is gone, as a leftover's is: under a live Claude it would be kept for that."""
        code = ("import subprocess, sys; io = int(sys.argv[1]); print(subprocess.Popen(sys.argv[2:], start_new_session=True, "
                "stdin=io, stdout=io, stderr=io).pid)")
        fd = subprocess.DEVNULL if terminal is None else terminal
        r = subprocess.run([sys.executable, "-c", code, str(fd), *args], env=env or self.env, capture_output=True, text=True,
                           pass_fds=[] if terminal is None else [terminal], timeout=20)
        pid = int(r.stdout)
        self.addCleanup(self.kill, pid)
        time.sleep(0.4)
        self.assertTrue(self.alive(pid))
        return pid

    @staticmethod
    def kill(pid):
        try:
            os.kill(pid, signal.SIGKILL)
        except OSError:
            pass

    @staticmethod
    def alive(pid):
        try:
            os.kill(pid, 0)
        except ProcessLookupError:
            return False
        return True

    def gone(self, pid, within=5):
        end = time.time() + within
        while self.alive(pid) and time.time() < end:
            time.sleep(0.1)
        return not self.alive(pid)

    def end_claude(self):
        self.claude.kill()
        self.claude.wait()

    def list(self):
        return self.script("leftovers.py", "", "--list")

    def clean(self):
        return self.script("leftovers.py", "", "--clean")


class Proof(Session):
    def test_an_orphan_is_found_and_stopped_after_its_session_is_gone_and_a_twin_is_not(self):
        mine, twin = self.server(), self.server(marks=False, note=False)
        self.end_claude()
        self.assertIn(f"process {mine}", self.list())
        self.assertTrue(self.alive(mine), "--list stopped it")
        out = self.clean()
        self.assertIn("Stopped", out)
        self.assertNotIn(str(twin), out)
        self.assertTrue(self.gone(mine))
        self.assertTrue(self.alive(twin), "stopped a process nothing ties to a session")

    def test_nothing_of_an_open_session_is_a_leftover(self):
        pid = self.server()
        self.assertNotIn(str(pid), self.clean())
        self.assertTrue(self.alive(pid))

    def test_a_program_that_hides_its_environment_is_known_by_the_command_that_left_it(self):
        recorded = self.server(marks=False)
        self.hook("--ran", tool_response={})
        unrecorded = self.server(marks=False)
        self.end_claude()
        out = self.clean()
        self.assertIn(f"process {recorded}", out)
        self.assertNotIn(str(unrecorded), out)
        self.assertTrue(self.gone(recorded))
        self.assertTrue(self.alive(unrecorded))

    def test_a_reused_process_number_is_not_proof(self):
        pid = self.server(marks=False)
        self.hook("--ran", tool_response={})
        book = self.state / "started" / f"{self.claude.pid}.json"
        data = json.loads(book.read_text())
        data["procs"][str(pid)]["start"] -= 60
        book.write_text(json.dumps(data))
        self.end_claude()
        self.assertNotIn(str(pid), self.clean())
        self.assertTrue(self.alive(pid))

    def test_children_of_a_leftover_go_with_it(self):
        note = self.tmp / "child"
        self.run_command(f"{sys.executable} -c 'import subprocess, time; p = subprocess.Popen([\"/usr/bin/env\", \"-i\", "
                         f"\"/bin/sh\", \"-c\", \"/bin/sleep 300; true\"], start_new_session=True); open(\"{note}\", \"w\").write(str(p.pid)); time.sleep(300)'")
        child = int(note.read_text())
        self.addCleanup(self.kill, child)
        table = subprocess.run(["ps", "-axo", "pid=,ppid="], capture_output=True, text=True).stdout.split("\n")
        grandchild = next(int(r.split()[0]) for r in table if r.split()[1:] == [str(child)])
        self.addCleanup(self.kill, grandchild)
        self.end_claude()
        self.clean()
        self.assertTrue(self.gone(child))
        self.assertTrue(self.gone(grandchild))

    def test_marks_in_a_command_line_are_not_marks_in_the_environment(self):
        text = f" CLAUDE_CODE_SESSION_ID={self.id} CLAUDE_PID={self.claude.pid} "
        pid = self.orphan([sys.executable, "-c", SERVER, text])
        self.end_claude()
        self.assertNotIn(str(pid), self.clean())
        self.assertTrue(self.alive(pid))

    def test_a_program_in_a_terminal_is_the_owners(self):
        main, side = pty.openpty()
        self.addCleanup(os.close, main)
        self.addCleanup(os.close, side)
        pid = self.orphan([sys.executable, "-c", "import fcntl, termios, time; fcntl.ioctl(0, termios.TIOCSCTTY, 0); " + SERVER],
                          env={**self.env, **self.marks}, terminal=side)
        self.end_claude()
        self.assertNotIn(str(pid), self.clean())
        self.assertTrue(self.alive(pid))

    def test_a_shared_daemon_stays_and_so_does_what_it_runs(self):
        pid = self.run_command("exec -a adb /bin/sleep 300")
        self.hook("--ran", tool_response={})
        self.end_claude()
        self.assertNotIn(str(pid), self.clean())
        self.assertTrue(self.alive(pid))

    def test_a_session_carried_on_by_another_process_is_open(self):
        pid = self.server()
        self.end_claude()
        for folder, name, rec in (("sessions", "1.json", {"sessionId": self.id, "pid": os.getpid()}),
                                  ("jobs/ab12", "state.json", {"sessionId": self.id})):
            with self.subTest(folder):
                path = self.home / ".claude" / folder / name
                path.parent.mkdir(parents=True)
                path.write_text(json.dumps(rec))
                self.assertNotIn(str(pid), self.clean())
                self.assertTrue(self.alive(pid))
                path.unlink()
        self.assertIn(str(pid), self.list())

    def test_a_newer_process_with_claudes_old_number_is_not_the_session(self):
        # `claude` stands for an unrelated program that was given the number Claude Code used to have:
        # it is alive, and younger than the server the old session left.
        env, self.early = {**self.env, **self.marks}, self.orphan([sys.executable, "-c", SERVER])
        time.sleep(3)                        # start times are to the second, with two of slack
        reused = self.spawn([sys.executable, "-c", SERVER])
        old = self.server_marked_before(reused.pid)
        newer = self.orphan([sys.executable, "-c", SERVER], env={**env, "CLAUDE_PID": str(reused.pid)})
        out = self.list()
        self.assertIn(str(old), out)
        self.assertNotIn(str(newer), out)

    def server_marked_before(self, claude):
        """A recorded process older than `claude`: the stand-in session itself, which has no parent of Claude's."""
        pid = self.early
        book = {"claude": claude, "session": self.id, "procs": {str(pid): {"start": self.start_of(pid), "group": 0}}}
        (self.state / "started" / f"{claude}.json").write_text(json.dumps(book))
        return pid

    @staticmethod
    def start_of(pid):
        sys.path.insert(0, str(PLUGIN / "scripts"))
        import leftovers
        return leftovers.processes()[pid].start

    def test_the_note_each_shell_makes_never_breaks_a_command(self):
        line = self.env_file.read_text()
        shutil.rmtree(self.state / "started")
        for shell in filter(shutil.which, ("bash", "zsh", "sh")):
            r = subprocess.run([shell, "-ec", line + "echo ran"], capture_output=True, text=True)
            self.assertEqual((r.stdout, r.stderr, r.returncode), ("ran\n", "", 0), shell)


class Endings(Session):
    def agent_stop(self, agent, again=False, tasks=()):
        out = self.hook("--agent-stop", agent_id=agent, stop_hook_active=again, background_tasks=list(tasks))
        return json.loads(out)["reason"] if out.strip() else None

    def test_an_agent_is_asked_once_and_then_what_it_left_is_stopped(self):
        mine = self.server()
        self.hook("--ran", agent_id="a1", tool_response={})
        other = self.server()
        self.hook("--ran", agent_id="a2", tool_response={})
        reason = self.agent_stop("a1")
        self.assertIn(str(mine), reason)
        self.assertIn("pending:", reason)
        self.assertNotIn(str(other), reason)
        self.assertTrue(self.alive(mine))
        self.assertIsNone(self.agent_stop("a1", again=True))
        self.assertTrue(self.gone(mine))
        self.assertTrue(self.alive(other), "stopped another agent's process")

    def test_an_agent_with_a_background_task_is_asked_and_what_the_task_may_need_stays(self):
        task = {"id": "b1", "type": "shell", "status": "running", "description": "Ear Drama checks"}
        server = self.server()
        self.hook("--ran", agent_id="a1", tool_response={})
        self.hook("--ran", agent_id="a1", tool_response={"backgroundTaskId": "b1"})
        self.assertIn("background task b1: Ear Drama checks", self.agent_stop("a1", tasks=[task]))
        self.assertIsNone(self.agent_stop("a2", tasks=[task]))
        self.assertIsNone(self.agent_stop("a1", again=True, tasks=[task]))
        self.assertTrue(self.alive(server))

    def test_an_agent_that_left_nothing_is_not_held(self):
        self.assertIsNone(self.agent_stop("a1", tasks=[{"id": "x", "type": "shell"}]))

    def test_every_agent_is_told_not_to_wait_idle(self):
        said = json.loads(self.hook("--agent-start", agent_id="a1"))["hookSpecificOutput"]
        self.assertEqual(said["hookEventName"], "SubagentStart")
        self.assertIn("pending:", said["additionalContext"])
        for path in (PLUGIN / "agents").glob("*.md"):
            self.assertIn("pending:", path.read_text(), path.name)

    def test_when_claude_code_exits_what_it_left_is_stopped(self):
        pid = self.server()
        self.hook("--end", reason="prompt_input_exit")
        time.sleep(6)
        self.assertTrue(self.alive(pid), "stopped while Claude Code was still running")
        self.end_claude()
        self.assertTrue(self.gone(pid, within=15))

    def test_clear_stops_nothing(self):
        pid = self.server()
        self.hook("--end", reason="clear")
        self.end_claude()
        time.sleep(6)
        self.assertTrue(self.alive(pid))

    def test_the_kill_switch_stops_nothing_and_asks_nothing(self):
        pid = self.server()
        self.hook("--ran", agent_id="a1", tool_response={})
        (self.state / "guards-off").touch()
        self.assertIsNone(self.agent_stop("a1"))
        self.assertIsNone(self.agent_stop("a1", again=True))
        self.end_claude()
        self.assertIn("off", self.clean())
        self.assertTrue(self.alive(pid))

    def test_work_listed_for_hours_is_named_once_and_again_after_twice_as_long(self):
        agent = {"id": "a9", "type": "subagent", "status": "running", "description": "Ear Drama checks, tests, Duo script"}
        turn = lambda: self.hook("--turn", background_tasks=[agent])
        self.assertEqual(turn(), "")
        book = self.state / "started" / f"{self.claude.pid}.json"

        def age(hours):
            data = json.loads(book.read_text())
            data["tasks"]["a9"]["since"] = time.time() - hours * 3600
            book.write_text(json.dumps(data))
        age(4.2)
        said = json.loads(turn())["hookSpecificOutput"]["additionalContext"]
        self.assertIn("subagent a9, 4.2 hours: Ear Drama checks", said)
        self.assertIn("TaskStop", said)
        self.assertEqual(turn(), "")
        age(8.5)
        self.assertNotEqual(turn(), "")

    def test_broken_input_stops_nothing(self):
        for mode in ("--start", "--ran", "--agent-stop", "--turn", "--end"):
            self.assertEqual(self.script("leftovers.py", "[]", mode), "")
        self.assertIn("leftovers", self.errors())


class Today(Session):
    """December 22, 2026: servers running five and nine days after their sessions, a wrangler with
    children of its own, and a headless browser left overnight."""

    def test_the_brief_names_them_and_cleanup_stops_them(self):
        web = self.tmp / "devserve.py"
        web.write_text(SERVER)
        wrangler = self.tmp / "wrangler.py"
        wrangler.write_text(f"import subprocess, sys\nsubprocess.run([sys.executable, '-c', '{SERVER}'])\n")
        browser = self.tmp / "Browser.app" / "Contents"
        browser.mkdir(parents=True)
        (browser / "chrome.py").write_text(SERVER)
        left = [self.run_command(f"{sys.executable} -m http.server 0 --bind 127.0.0.1"),
                self.run_command(f"{sys.executable} {web} 18773"),
                self.run_command(f"{sys.executable} {wrangler} dev")]
        # Chrome hides its environment, so only the ledger knows it.
        left.append(self.run_command(f"{sys.executable} '{browser}/chrome.py' --headless", marks=False))
        self.hook("--ran", tool_response={})
        self.end_claude()                    # it crashed: no SessionEnd was heard
        out = self.script("brief.py", {"session_id": "next", "cwd": str(self.tmp), "source": "startup"})
        self.assertIn("Left running by ended sessions: 5", out)
        self.assertIn("http.server", out)
        self.assertIn("devserve.py 18773", out)
        self.assertIn("/fleet:cleanup", out)
        self.clean()
        for pid in left:
            self.assertTrue(self.gone(pid), pid)
        self.assertIn("Nothing left over", self.list())


class Worktrees(Case):
    def git(self, *args, cwd=None):
        return subprocess.run(["git", "-C", str(cwd or self.main), *args], env=self.env, check=True,
                              capture_output=True, text=True).stdout.strip()

    def setUp(self):
        super().setUp()
        self.temp = self.tmp / "scratch"
        self.temp.mkdir()
        self.env.update(FLEET_TEMP_ROOTS=str(self.temp), FLEET_ONLY_SESSIONS="none")
        self.main, remote = self.tmp / "repos" / "app", self.tmp / "remote.git"
        self.main.parent.mkdir()
        self.git("init", "-q", "--bare", "-b", "main", str(remote), cwd=self.tmp)
        self.git("clone", "-q", str(remote), str(self.main), cwd=self.tmp)
        (self.main / ".gitignore").write_text("node_modules/\n.env\n")
        self.git("add", ".")
        self.git("commit", "-qm", "start")
        self.git("push", "-q", "origin", "HEAD:main")
        self.git("remote", "set-head", "origin", "main")
        self.merged_heads([])

    def merged_heads(self, heads):
        """A `gh` that knows these merged pull requests."""
        folder = self.tmp / "bin"
        folder.mkdir(exist_ok=True)
        (folder / "gh").write_text(f"#!/bin/sh\necho '{json.dumps([{'headRefOid': h} for h in heads])}'\n")
        (folder / "gh").chmod(0o755)
        self.env["PATH"] = f"{folder}:{os.environ['PATH']}"

    def tree(self, name, commit=False, where=None):
        path = (where or self.temp) / name
        self.git("worktree", "add", "-q", "-b", name, str(path), "main")
        if commit:
            (path / "work.txt").write_text(name)
            self.git("add", ".", cwd=path)
            self.git("commit", "-qm", name, cwd=path)
        return path

    def age(self, path, hours=5):
        admin, then = self.main / ".git" / "worktrees" / path.name, time.time() - hours * 3600
        for p in (path, admin / "HEAD", admin / "index", admin / "logs" / "HEAD"):
            os.utime(p, (then, then))

    def clean(self, mode="--clean"):
        return self.script("leftovers.py", "", mode, cwd=self.main)

    def test_a_clean_merged_one_goes_and_its_branch_stays(self):
        path = self.tree("done")
        (path / "node_modules").mkdir()
        (path / "node_modules" / "x.js").write_text("x")
        self.age(path)
        self.assertIn("Would remove", self.clean("--list"))
        self.assertTrue(path.exists())
        self.clean()
        self.assertFalse(path.exists())
        self.assertIn("done", self.git("branch", "--list", "done"))

    def test_a_squash_merged_one_goes_only_at_the_exact_commit_that_was_merged(self):
        path = self.tree("squashed", commit=True)
        self.age(path)
        self.merged_heads(["0" * 40])
        self.assertIn("Kept, not merged", self.clean())
        self.assertTrue(path.exists())
        self.merged_heads([self.git("rev-parse", "HEAD", cwd=path)])
        self.clean()
        self.assertFalse(path.exists())

    def test_work_that_is_nowhere_else_is_never_removed(self):
        edited, new, ignored, unpushed = (self.tree(n) for n in ("edited", "new", "ignored", "unpushed"))
        (edited / ".gitignore").write_text("changed\n")
        (new / "note.txt").write_text("mine")
        (ignored / ".env").write_text("KEY=1")
        (unpushed / "work.txt").write_text("x")
        self.git("add", ".", cwd=unpushed)
        self.git("commit", "-qm", "only here", cwd=unpushed)
        for path in (edited, new, ignored, unpushed):
            self.age(path)
        out = self.clean()
        for path in (edited, new, ignored, unpushed):
            self.assertTrue(path.exists(), path.name)
        for why in ("uncommitted work: app/edited, app/new", "ignored files that may be yours (.env): app/ignored",
                    "not merged: app/unpushed"):
            self.assertIn(why, out)

    def test_one_in_use_or_just_made_or_outside_the_temporary_folders_stays(self):
        used, fresh, outside = self.tree("used"), self.tree("fresh"), self.tree("outside", where=self.tmp / "repos")
        self.age(used)
        self.age(outside)
        p = subprocess.Popen([sys.executable, "-c", SERVER], cwd=used)
        self.addCleanup(Session.finish, p)
        time.sleep(0.3)
        out = self.clean()
        self.assertIn("in use: app/used", out)
        self.assertIn("changed in the last hour: app/fresh", out)
        for path in (used, fresh, outside):
            self.assertTrue(path.exists(), path.name)


class Wiring(unittest.TestCase):
    def test_every_part_is_connected_to_its_event(self):
        hooks = json.loads((PLUGIN / "hooks" / "hooks.json").read_text())["hooks"]
        found = {(event, h["args"][0].split("/")[-1], *h["args"][1:]) for event, groups in hooks.items()
                 for g in groups for h in g["hooks"]}
        for need in (("SessionStart", "leftovers.py", "--start"), ("SessionEnd", "leftovers.py", "--end"),
                     ("PreToolUse", "wait_guard.py"), ("PostToolUse", "leftovers.py", "--ran"),
                     ("PostToolUseFailure", "leftovers.py", "--ran"), ("SubagentStart", "leftovers.py", "--agent-start"),
                     ("SubagentStop", "leftovers.py", "--agent-stop"), ("Stop", "leftovers.py", "--turn")):
            self.assertIn(need, found)


if __name__ == "__main__":
    unittest.main()
