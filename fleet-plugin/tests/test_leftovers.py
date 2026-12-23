"""What sessions leave running. A stand-in for Claude Code (a plain process) runs commands the
way it does: each in its own process group, with its marks in the environment. Every real
process these tests stop is one they started: FLEET_ONLY_SESSIONS hides the machine's own, and
FLEET_MAY_STOP lists the only ones that can be signalled, whatever rule is broken."""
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
        self.own(p.pid)
        return p

    def own(self, pid):
        """This process and what it started are the test's to stop."""
        rows = [r.split() for r in subprocess.run(["ps", "-axo", "pid=,ppid="], capture_output=True, text=True).stdout.splitlines()]
        mine = [str(pid)]
        for one in mine:
            mine += [child for child, parent in rows if parent == one]
        with open(self.env["FLEET_MAY_STOP"], "a") as f:
            f.write(" ".join(mine) + "\n")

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
        self.own(pid)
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
        self.own(pid)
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
    # MEASURES (feature): a server an ended session left is stopped, and the same program started by somebody else is not
    # IF RED (3): hold; the owner's own programs could be stopped, or leftovers never
    # SEEN RED: fleet-plugin/scripts/leftovers.py: `session[1] if session and claude else ""` -> `""`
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

    # MEASURES (function): work of a session that is still open is never stopped by another
    # IF RED (3): hold; one session would stop another's servers
    # SEEN RED: fleet-plugin/scripts/leftovers.py: `if p and p.start <= started + SLACK:` -> `if False:`
    def test_nothing_of_an_open_session_is_a_leftover(self):
        pid = self.server()
        self.assertNotIn(str(pid), self.clean())
        self.assertTrue(self.alive(pid))

    # MEASURES (function): a browser or system program that hides its environment is still stopped, and only when it was recorded
    # IF RED (2): hold; overnight browsers would stay
    # SEEN RED: fleet-plugin/scripts/leftovers.py: `if p.group == g and p.claude in (0, claude):` -> `if False:`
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

    # MEASURES (function): a program that was given an old process number is left alone
    # IF RED (3): hold; an unrelated program could be stopped
    # SEEN RED: fleet-plugin/scripts/leftovers.py: `return isinstance(b, (int, float)) and abs(a - b) <= SLACK` -> `return True`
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

    # MEASURES (function): what a leftover started is stopped with it
    # IF RED (2): fix; half of a dev server would stay
    # SEEN RED: fleet-plugin/scripts/leftovers.py: `todo.append(p.pid)` -> `pass`
    def test_children_of_a_leftover_go_with_it(self):
        note = self.tmp / "child"
        self.run_command(f"{sys.executable} -c 'import subprocess, time; p = subprocess.Popen([\"/usr/bin/env\", \"-i\", "
                         f"\"/bin/sh\", \"-c\", \"/bin/sleep 300; true\"], start_new_session=True); open(\"{note}\", \"w\").write(str(p.pid)); time.sleep(300)'")
        child = int(note.read_text())
        self.addCleanup(self.kill, child)
        table = subprocess.run(["ps", "-axo", "pid=,ppid="], capture_output=True, text=True).stdout.split("\n")
        grandchild = next(int(r.split()[0]) for r in table if r.split()[1:] == [str(child)])
        self.addCleanup(self.kill, grandchild)
        self.own(child)
        self.end_claude()
        self.clean()
        self.assertTrue(self.gone(child))
        self.assertTrue(self.gone(grandchild))

    # MEASURES (function): a program that only mentions a session in its arguments is left alone
    # IF RED (3): hold; a search or an editor could be stopped
    # SEEN RED: fleet-plugin/scripts/leftovers.py: `env = environment(int(f[0]), line, both.get(f[0]))` -> `env = line + " "`
    def test_marks_in_a_command_line_are_not_marks_in_the_environment(self):
        text = f" CLAUDE_CODE_SESSION_ID={self.id} CLAUDE_PID={self.claude.pid} "
        pid = self.orphan([sys.executable, "-c", SERVER, text])
        self.end_claude()
        self.assertNotIn(str(pid), self.clean())
        self.assertTrue(self.alive(pid))

    # MEASURES (function): a program in a terminal is never stopped, even when a session opened the terminal
    # IF RED (3): hold; the owner's terminal work could be stopped
    # SEEN RED: fleet-plugin/scripts/leftovers.py: `p.tty not in ("?", "??", "-") or` -> ``
    def test_a_program_in_a_terminal_is_the_owners(self):
        main, side = pty.openpty()
        self.addCleanup(os.close, main)
        self.addCleanup(os.close, side)
        pid = self.orphan([sys.executable, "-c", "import fcntl, termios, time; fcntl.ioctl(0, termios.TIOCSCTTY, 0); " + SERVER],
                          env={**self.env, **self.marks}, terminal=side)
        self.end_claude()
        self.assertNotIn(str(pid), self.clean())
        self.assertTrue(self.alive(pid))

    # MEASURES (function): a daemon other sessions share, such as adb, is never stopped
    # IF RED (3): hold; device work in other sessions would break
    # SEEN RED: fleet-plugin/scripts/leftovers.py: `name(p) in DAEMONS or` -> ``
    def test_a_shared_daemon_stays_and_so_does_what_it_runs(self):
        pid = self.run_command("exec -a adb /bin/sleep 300")
        self.hook("--ran", tool_response={})
        self.end_claude()
        self.assertNotIn(str(pid), self.clean())
        self.assertTrue(self.alive(pid))

    # MEASURES (function): a wrong rule cannot stop the owner's Mac: past a limit, nothing is stopped
    # IF RED (3): hold; one mistake could stop the whole machine's services
    # SEEN RED: fleet-plugin/scripts/leftovers.py: `if jobs is None or len(targets) > MOST:` -> `if jobs is None:`
    def test_a_rule_that_names_too_much_stops_nothing(self):
        pids = [self.server() for _ in range(3)]
        self.end_claude()
        script = self.tmp / "few.py"
        script.write_text(f"import sys; sys.path.insert(0, {str(PLUGIN / 'scripts')!r})\nimport leftovers\n"
                          "leftovers.MOST = 2\nleftovers.stop(leftovers.leftovers())\n")
        subprocess.run([sys.executable, str(script)], env=self.env, check=True, timeout=30)
        self.assertIn("stopped nothing: 3 processes named", self.errors())
        for pid in pids:
            self.assertTrue(self.alive(pid))

    # MEASURES (function): a session moved to the background keeps its servers
    # IF RED (3): hold; moved sessions would lose running work
    # SEEN RED: fleet-plugin/scripts/leftovers.py: `rec.get(key) == o.session` -> `False`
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

    # MEASURES (function): leftovers are found even after Claude Code's old process number is used again
    # IF RED (1): fix with the next change to leftovers.py
    # SEEN RED: fleet-plugin/scripts/leftovers.py: `if p and p.start <= started + SLACK:` -> `if p:`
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

    # MEASURES (function): every command still runs, silently, when the record of shells is missing
    # IF RED (3): hold; every Bash call in every session would fail or complain
    # SEEN RED: fleet-plugin/scripts/leftovers.py: `2>/dev/null || true\n` -> `\n`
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

    # MEASURES (feature): an agent that finishes is asked about what it left, then only its own is stopped
    # IF RED (2): hold; servers would outlive agents, or one agent would stop another's
    # SEEN RED: fleet-plugin/scripts/leftovers.py: `stop(loose)` -> `pass`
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

    # MEASURES (function): an agent still waiting for its tests keeps the server they use
    # IF RED (2): hold; test runs would fail half way
    # SEEN RED: fleet-plugin/scripts/leftovers.py: `elif not tasks:` -> `elif True:`
    def test_an_agent_with_a_background_task_is_asked_and_what_the_task_may_need_stays(self):
        task = {"id": "b1", "type": "shell", "status": "running", "description": "Ear Drama checks"}
        server = self.server()
        self.hook("--ran", agent_id="a1", tool_response={})
        self.hook("--ran", agent_id="a1", tool_response={"backgroundTaskId": "b1"})
        self.assertIn("background task b1: Ear Drama checks", self.agent_stop("a1", tasks=[task]))
        self.assertIsNone(self.agent_stop("a2", tasks=[task]))
        self.assertIsNone(self.agent_stop("a1", again=True, tasks=[task]))
        self.assertTrue(self.alive(server))

    # MEASURES (function): an agent that left nothing finishes at once
    # IF RED (2): hold; every agent would be asked about other people's tasks
    # SEEN RED: fleet-plugin/scripts/leftovers.py: `t.get("agent") == agent and i in running]` -> `i in running] or list(running.values())`
    def test_an_agent_that_left_nothing_is_not_held(self):
        self.assertIsNone(self.agent_stop("a1", tasks=[{"id": "x", "type": "shell"}]))

    # MEASURES (feature): every agent is told to hand back what is pending instead of waiting
    # IF RED (2): fix; agents would sit waiting for hours again
    # SEEN RED: fleet-plugin/scripts/leftovers.py: `"is not in by then, stop what you started and hand back what you have, with a line that begins \"pending:\" and "` -> `"is not in by then, wait. "`
    def test_every_agent_is_told_not_to_wait_idle(self):
        said = json.loads(self.hook("--agent-start", agent_id="a1"))["hookSpecificOutput"]
        self.assertEqual(said["hookEventName"], "SubagentStart")
        self.assertIn("pending:", said["additionalContext"])
        for path in (PLUGIN / "agents").glob("*.md"):
            self.assertIn("pending:", path.read_text(), path.name)

    # MEASURES (feature): what a session left is stopped after it exits, and not before
    # IF RED (2): hold; servers would run for days again, or stop too early
    # SEEN RED: fleet-plugin/scripts/leftovers.py: `while common.pid_alive(claude):` -> `while False:`
    def test_when_claude_code_exits_what_it_left_is_stopped(self):
        pid = self.server()
        self.hook("--end", reason="prompt_input_exit")
        time.sleep(6)
        self.assertTrue(self.alive(pid), "stopped while Claude Code was still running")
        self.end_claude()
        self.assertTrue(self.gone(pid, within=15))

    # MEASURES (function): /clear and /resume leave running work alone
    # IF RED (3): hold; clearing a conversation would stop the owner's servers
    # SEEN RED: fleet-plugin/scripts/leftovers.py: `if data.get("reason") in ("clear", "resume"):` -> `if False:`
    def test_clear_stops_nothing(self):
        pid = self.server()
        self.hook("--end", reason="clear")
        self.end_claude()
        time.sleep(6)
        self.assertTrue(self.alive(pid))

    # MEASURES (function): the owner's off switch turns all of this off
    # IF RED (3): hold; the owner could not turn it off
    # SEEN RED: fleet-plugin/scripts/leftovers.py: `lambda data: None if common.guards_off() else HOOKS[mode](data)` -> `lambda data: HOOKS[mode](data)`
    def test_the_kill_switch_stops_nothing_and_asks_nothing(self):
        pid = self.server()
        self.hook("--ran", agent_id="a1", tool_response={})
        (self.state / "guards-off").touch()
        self.assertIsNone(self.agent_stop("a1"))
        self.assertIsNone(self.agent_stop("a1", again=True))
        self.end_claude()
        self.assertIn("off", self.clean())
        self.assertTrue(self.alive(pid))

    # MEASURES (feature): an agent listed as waiting for four hours is named, without nagging every turn
    # IF RED (2): hold; the four-hour wait of December 22 would go unseen again
    # SEEN RED: fleet-plugin/scripts/leftovers.py: `rec["next"] = 2 * (now - rec["since"])` -> `pass`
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

    # MEASURES (function): a broken hook call is reported and never blocks a session
    # IF RED (3): hold; a bad input could stop every session
    # SEEN RED: fleet-plugin/scripts/leftovers.py: `common.run_guard("leftovers",` -> `(lambda n, f: sys.exit(0))("leftovers",`
    def test_broken_input_stops_nothing(self):
        for mode in ("--start", "--ran", "--agent-stop", "--turn", "--end"):
            self.assertEqual(self.script("leftovers.py", "[]", mode), "")
        self.assertIn("leftovers", self.errors())


class Today(Session):
    """December 22, 2026: servers running five and nine days after their sessions, a wrangler with
    children of its own, and a headless browser left overnight."""

    # MEASURES (feature): the next session is told what a crash left running, and cleanup stops all of it
    # IF RED (2): hold; December 22 would repeat
    # SEEN RED: fleet-plugin/scripts/brief.py: `(2, leftover_lines()),` -> ``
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

    # MEASURES (feature): a finished temporary worktree is removed and its branch is kept
    # IF RED (2): fix; dozens would pile up again
    # SEEN RED: fleet-plugin/scripts/leftovers.py: `REBUILT & set(r[3:]` -> `set() & set(r[3:]`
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

    # MEASURES (function): commits added after a merge are never thrown away
    # IF RED (3): hold; work would be lost
    # SEEN RED: fleet-plugin/scripts/leftovers.py: `pr["headRefOid"] == tree["head"]` -> `True`
    def test_a_squash_merged_one_goes_only_at_the_exact_commit_that_was_merged(self):
        path = self.tree("squashed", commit=True)
        self.age(path)
        self.merged_heads(["0" * 40])
        self.assertIn("Kept, not merged", self.clean())
        self.assertTrue(path.exists())
        self.merged_heads([self.git("rev-parse", "HEAD", cwd=path)])
        self.clean()
        self.assertFalse(path.exists())

    # MEASURES (function): uncommitted, ignored, and unmerged work is kept, and the owner is told why
    # IF RED (3): hold; work would be lost
    # SEEN RED: fleet-plugin/scripts/leftovers.py: `return None if merged(tree) else "not merged"` -> `return None`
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

    # MEASURES (function): a worktree somebody is using or has just made is kept
    # IF RED (3): hold; a working agent would lose its folder
    # SEEN RED: fleet-plugin/scripts/leftovers.py: `if time.time() - max(touched) < IDLE:` -> `if False:`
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
    # MEASURES (function): each part runs at the moment it is for
    # IF RED (2): hold; the part would silently never run
    # SEEN RED: fleet-plugin/hooks/hooks.json: `"--turn"` -> `"--turned"`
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
