"""What sessions leave running. leftovers.py runs here on a made-up machine (fake_machine.py), so
no rule, broken or not, can reach a real process. ci_real_stop.py tries the real one, in CI only."""
import contextlib
import io
import json
import os
import shutil
import signal
import subprocess
import sys
import time
import unittest
import uuid
from unittest import mock

from fake_machine import FakeMachine
from helpers import PLUGIN, SCRIPTS, Case

sys.path.insert(0, str(SCRIPTS))
import brief  # noqa: E402
import leftovers  # noqa: E402

SERVER = "/opt/homebrew/bin/python3 -m http.server 8123"
CHROME = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome --headless"


class Inside(Case):
    def inside(self, machine):
        """Run leftovers.py in this process, on `machine`, with the test's own folders."""
        self.path = os.environ["PATH"]
        for patch in (mock.patch.dict(os.environ, self.env, clear=True), mock.patch.object(leftovers, "MACHINE", machine)):
            patch.start()
            self.addCleanup(patch.stop)

    def run_main(self, module, argv, data):
        out = io.StringIO()
        with mock.patch.object(sys, "stdin", io.StringIO(data if isinstance(data, str) else json.dumps(data))), \
                contextlib.redirect_stdout(out), contextlib.suppress(SystemExit):
            module.main(argv)
        return out.getvalue()


class Session(Inside):
    mac = True

    def setUp(self):
        super().setUp()
        self.id = str(uuid.uuid4())
        self.m = FakeMachine(self.mac)
        self.claude = self.m.add("claude", start=self.m.now - 600)
        self.marks = f" CLAUDE_CODE_SESSION_ID={self.id} CLAUDE_PID={self.claude}"
        self.env_file = self.tmp / "env.sh"
        del self.env["FLEET_ONLY_SESSIONS"]
        self.env.update(FLEET_SESSION_PID=str(self.claude), CLAUDE_CONFIG_DIR=str(self.home / ".claude"),
                        CLAUDE_ENV_FILE=str(self.env_file))
        self.inside(self.m)
        self.shells = self.state / "started" / f"{self.claude}.shells"
        self.book = self.state / "started" / f"{self.claude}.json"
        self.hook("--start", source="startup")

    def hook(self, mode, **data):
        return self.run_main(leftovers, [mode], {"session_id": self.id, **data})

    def command(self, line=SERVER, note_age=0, marked=True, **kw):
        """A Bash call has just left `line` behind. Its shell made its note `note_age` seconds ago."""
        shell = self.m.number()
        (self.shells / str(shell)).write_text("x")
        os.utime(self.shells / str(shell), (self.m.now - note_age,) * 2)
        return self.m.add(line, group=shell, marks=self.marks if marked else "", **kw)

    def ran(self, **data):
        self.hook("--ran", **{"tool_response": {}, "duration_ms": 1000, **data})

    def server(self, line=SERVER, agent=None, **kw):
        """The same, and the hook after the command has written it down."""
        pid = self.command(line, **kw)
        self.ran(**({"agent_id": agent} if agent else {}))
        return pid

    def written_down(self):
        return set(map(int, json.loads(self.book.read_text()).get("procs") or {}))

    def end_claude(self):
        self.m.procs.pop(self.claude, None)

    def list(self):
        return self.run_main(leftovers, ["--list"], "")

    def clean(self):
        return self.run_main(leftovers, ["--clean"], "")

    def signalled(self):
        return {pid for pid, _ in self.m.sent}


class Certain(Session):
    # MEASURES (feature): a server an ended session wrote down is stopped; one that only looks like its own is named and left running
    # IF RED (3): hold; the owner's own programs could be stopped
    # SEEN RED: fleet-plugin/scripts/leftovers.py: `own = recorded(table, ledgers()).get(p.pid)` -> `own = owned(table, ledgers()).get(p.pid)`
    def test_only_what_was_written_down_is_stopped_and_what_seems_left_is_listed(self):
        mine = self.server()
        seems = self.m.add(SERVER, marks=self.marks)
        other = self.m.add(SERVER)
        self.end_claude()
        self.assertIn(f"Would stop python3 http.server 8123 (process {mine}", self.list())
        self.assertEqual(self.m.sent, [], "--list sent a signal")
        out = self.clean()
        self.assertEqual(self.m.sent, [(mine, signal.SIGTERM)])
        self.assertIn(f"Stopped python3 http.server 8123 (process {mine}", out)
        self.assertIn(f"Not stopped: python3 http.server 8123 (process {seems}", out)
        self.assertNotIn(str(other), out)

    # MEASURES (function): work of a session that is still open is never stopped by another
    # IF RED (3): hold; one session would stop another's servers
    # SEEN RED: fleet-plugin/scripts/leftovers.py: `if p and p.start <= started + SLACK:` -> `if False:`
    def test_nothing_of_an_open_session_is_a_leftover(self):
        pid = self.server()
        self.assertNotIn(str(pid), self.clean())
        self.assertEqual(self.m.sent, [])

    # MEASURES (function): a browser that hides its environment is stopped on the record alone; Apple's own programs never are
    # IF RED (3): hold; the Mac's own services could be stopped, as on December 22
    # SEEN RED: fleet-plugin/scripts/leftovers.py: `return not p.line.startswith(PLATFORM)` -> `return True`
    def test_a_hidden_environment_needs_the_record_and_a_program_that_is_not_apples(self):
        chrome = self.server(CHROME, hidden=True)
        apple = self.server("/usr/libexec/some-agent", hidden=True)
        self.end_claude()
        out = self.clean()
        self.assertEqual(self.signalled(), {chrome})
        self.assertIn(f"Not stopped: some-agent (process {apple}", out)

    # MEASURES (function): a process whose own environment does not name the session is left alone, even when the record names it
    # IF RED (3): hold; one wrong record would be enough to stop a stranger
    # SEEN RED: fleet-plugin/scripts/leftovers.py: `return p.session == own.session and p.claude == own.claude` -> `return True`
    def test_the_record_alone_is_not_enough_when_the_environment_can_be_read(self):
        pid = self.server(marked=False)
        self.assertIn(pid, self.written_down())
        self.end_claude()
        self.assertIn(f"Not stopped: python3 http.server 8123 (process {pid}", self.clean())
        self.assertEqual(self.m.sent, [])

    # MEASURES (function): a program that was given an old process number is left alone
    # IF RED (3): hold; an unrelated program could be stopped
    # SEEN RED: fleet-plugin/scripts/leftovers.py: `return isinstance(b, (int, float)) and abs(a - b) <= SLACK` -> `return True`
    def test_a_reused_process_number_is_not_proof(self):
        pid = self.server(CHROME, hidden=True)
        self.end_claude()
        self.m.procs[pid]["start"] += 60
        self.assertNotIn(str(pid), self.clean())
        self.assertEqual(self.m.sent, [])

    # MEASURES (function): a process that has moved to another group since it was written down is left alone
    # IF RED (3): hold; a program that made itself independent could be stopped
    # SEEN RED: fleet-plugin/scripts/leftovers.py: `p.group == rec.get("group") and` -> ``
    def test_another_group_is_not_what_was_written_down(self):
        pid = self.server()
        self.m.procs[pid]["group"] = pid
        self.end_claude()
        self.assertIn(f"Not stopped: python3 http.server 8123 (process {pid}", self.clean())
        self.assertEqual(self.m.sent, [])

    # MEASURES (function): a shell's note from before this command claims nothing, and without the command's time none does
    # IF RED (3): hold; a reused number would put strangers on the list to stop
    # SEEN RED: fleet-plugin/scripts/leftovers.py: `if at >= began and (` -> `if (`
    def test_an_old_note_is_discarded(self):
        old = self.command(CHROME, note_age=600, hidden=True)
        self.ran()
        self.assertNotIn(old, self.written_down())
        fresh = self.command(CHROME, hidden=True)
        self.ran(duration_ms=None)
        self.assertNotIn(fresh, self.written_down())
        self.end_claude()
        self.clean()
        self.assertEqual(self.m.sent, [])

    # MEASURES (function): a process older than the shell that shares its group number is not the command's
    # IF RED (3): hold; a reused number would put strangers on the list to stop
    # SEEN RED: fleet-plugin/scripts/leftovers.py: ` and p.start >= notes[g] - SLACK:` -> `:`
    def test_a_process_older_than_the_shell_is_not_written_down(self):
        young, old = self.command(), self.command(start=self.m.now - 60)
        self.ran()
        self.assertEqual(self.written_down(), {young})
        self.assertNotEqual(young, old)

    # MEASURES (function): past five at once nothing is stopped, and the person is told why
    # IF RED (3): hold; one mistake could stop the whole machine's services
    # SEEN RED: fleet-plugin/scripts/leftovers.py: `if len(sure) > MOST:` -> `if False:`
    def test_a_rule_that_names_too_much_stops_nothing(self):
        pids = [self.server() for _ in range(6)]
        self.end_claude()
        self.assertIn("6 processes at once is more than the limit of 5, so none was stopped.", self.clean())
        self.assertEqual(self.m.sent, [])
        self.m.procs.pop(pids[0])
        self.clean()
        self.assertEqual(self.signalled(), set(pids[1:]))

    # MEASURES (function): a service launchd runs is never stopped, and when launchd does not answer nothing is
    # IF RED (3): hold; the Mac's own services could be stopped, as on December 22
    # SEEN RED: fleet-plugin/scripts/leftovers.py: `if p.pid in jobs or p.group in jobs or` -> `if`
    def test_launchds_services_are_never_stopped(self):
        pid = self.server()
        self.end_claude()
        for jobs in ({pid}, {self.m.procs[pid]["group"]}, None):
            self.m.jobs = jobs
            self.clean()
            self.assertEqual(self.m.sent, [], jobs)

    # MEASURES (function): turning the guards off half way stops the next signal
    # IF RED (3): hold; the owner could not stop it once it had begun
    # SEEN RED: fleet-plugin/scripts/leftovers.py: `halted = common.guards_off()` -> `halted = False`
    def test_the_off_switch_is_read_before_each_signal(self):
        self.server(), self.server()
        self.end_claude()
        self.m.on_send = lambda pid, sig: (self.state / "guards-off").touch()
        self.clean()
        self.assertEqual(len(self.m.sent), 1)

    # MEASURES (function): a process number that changes hands between two signals gets no second one
    # IF RED (3): hold; an unrelated program could be killed
    # SEEN RED: fleet-plugin/scripts/leftovers.py: `if p.pid in table and proven(table[p.pid], table, jobs):` -> `if True:`
    def test_each_signal_checks_the_process_again(self):
        pid = self.server(stubborn=True)
        self.end_claude()

        def change_hands(*_):
            self.m.add("/opt/homebrew/bin/node other.js", pid=pid, start=self.m.now + 30)
        self.m.on_send = change_hands
        self.clean()
        self.assertEqual(self.m.sent, [(pid, signal.SIGTERM)])

    # MEASURES (function): what a leftover started is named and left running
    # IF RED (2): fix; the person would not hear about half of a dev server
    # SEEN RED: fleet-plugin/scripts/leftovers.py: `todo.append(p.pid)` -> `pass`
    def test_children_of_a_leftover_are_listed(self):
        top = self.server()
        child = self.m.add("/opt/homebrew/bin/node a.js", parent=top)
        grandchild = self.m.add("/opt/homebrew/bin/node b.js", parent=child)
        self.end_claude()
        out = self.clean()
        self.assertIn(f"Not stopped: node a.js (process {child}", out)
        self.assertIn(f"Not stopped: node b.js (process {grandchild}", out)
        self.assertEqual(self.signalled(), {top})

    # MEASURES (function): a program that only mentions a session in its arguments is left alone
    # IF RED (3): hold; a search or an editor would be called a leftover
    # SEEN RED: fleet-plugin/scripts/leftovers.py: `env = environment(int(f[0]), line, both.get(f[0]))` -> `env = line + " "`
    def test_marks_in_a_command_line_are_not_marks_in_the_environment(self):
        pid = self.m.add(f"/opt/homebrew/bin/rg{self.marks} notes")
        self.end_claude()
        self.assertNotIn(str(pid), self.clean())

    # MEASURES (function): a program in a terminal is never touched, even when a session opened the terminal
    # IF RED (3): hold; the owner's terminal work could be stopped
    # SEEN RED: fleet-plugin/scripts/leftovers.py: `a.tty not in ("?", "??", "-") or` -> ``
    def test_a_program_in_a_terminal_is_the_owners(self):
        pid = self.server(tty="ttys004")
        self.end_claude()
        self.assertNotIn(str(pid), self.clean())
        self.assertEqual(self.m.sent, [])

    # MEASURES (function): a daemon other sessions share, such as adb, is left alone, and what it runs is only listed
    # IF RED (3): hold; device work in other sessions would break
    # SEEN RED: fleet-plugin/scripts/leftovers.py: `or any(daemon(a) for a in ancestry(p, table)):` -> `:`
    def test_a_shared_daemon_stays_and_so_does_what_it_runs(self):
        adb = self.server("adb -L tcp:5037 fork-server server")
        child = self.server(parent=adb)
        self.end_claude()
        out = self.clean()
        self.assertEqual(self.m.sent, [])
        self.assertNotIn(f"process {adb}", out)
        self.assertIn(f"Not stopped: python3 http.server 8123 (process {child}", out)


class CertainOnLinux(Certain):
    """The same rules where the environment comes from /proc."""
    mac = False


class StillOpen(Session):
    def session_file(self, folder, name, text):
        path = self.home / ".claude" / folder / name
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(text)
        self.addCleanup(path.unlink, missing_ok=True)
        return path

    # MEASURES (function): a session moved to the background keeps its servers
    # IF RED (3): hold; moved sessions would lose running work
    # SEEN RED: fleet-plugin/scripts/leftovers.py: `rec.get(key) == o.session` -> `False`
    def test_a_session_carried_on_by_another_process_is_open(self):
        self.server()
        self.end_claude()
        next_claude = self.m.add("claude")
        for folder, name, rec in (("sessions", "1.json", {"sessionId": self.id, "pid": next_claude}),
                                  ("jobs/ab12", "state.json", {"sessionId": self.id})):
            path = self.session_file(folder, name, json.dumps(rec))
            self.clean()
            self.assertEqual(self.m.sent, [], folder)
            path.unlink()

    # MEASURES (function): a session file that cannot be read counts as an open session
    # IF RED (3): hold; a half-written file would cost a session its servers
    # SEEN RED: fleet-plugin/scripts/leftovers.py: `live = not isinstance(rec, dict) or (` -> `live = isinstance(rec, dict) and (`
    def test_an_unreadable_session_file_means_open(self):
        pid = self.server()
        self.end_claude()
        for folder, name in (("sessions", "1.json"), ("jobs/ab12", "state.json")):
            path = self.session_file(folder, name, '{"sessionId": ')
            self.clean()
            self.assertEqual(self.m.sent, [], folder)
            path.unlink()
        self.clean()
        self.assertEqual(self.signalled(), {pid})

    # MEASURES (function): leftovers are found even after Claude Code's old process number is used again
    # IF RED (1): fix with the next change to leftovers.py
    # SEEN RED: fleet-plugin/scripts/leftovers.py: `if p and p.start <= started + SLACK:` -> `if p:`
    def test_a_newer_process_with_claudes_old_number_is_not_the_session(self):
        pid = self.server()
        self.m.now += 60
        self.m.add("/opt/homebrew/bin/node other.js", pid=self.claude)
        self.assertIn(f"process {pid}", self.list())

    # MEASURES (function): every command still runs, silently, when the record of shells is missing
    # IF RED (3): hold; every Bash call in every session would fail or complain
    # SEEN RED: fleet-plugin/scripts/leftovers.py: `2>/dev/null || true\n` -> `\n`
    def test_the_note_each_shell_makes_never_breaks_a_command(self):
        line = self.env_file.read_text()
        for shell in filter(shutil.which, ("bash", "zsh", "sh")):
            r = subprocess.run([shell, "-c", line + "echo $$"], capture_output=True, text=True)
            self.assertTrue((self.shells / r.stdout.strip()).is_file(), f"{shell} made no note: {r.stderr}")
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
        mine, other = self.server(agent="a1"), self.server(agent="a2")
        reason = self.agent_stop("a1")
        self.assertIn(str(mine), reason)
        self.assertIn("pending:", reason)
        self.assertNotIn(str(other), reason)
        self.assertEqual(self.m.sent, [])
        self.assertIsNone(self.agent_stop("a1", again=True))
        self.assertEqual(self.signalled(), {mine})

    # MEASURES (function): an agent still waiting for its tests keeps the server they use
    # IF RED (2): hold; test runs would fail half way
    # SEEN RED: fleet-plugin/scripts/leftovers.py: `elif not tasks:` -> `elif True:`
    def test_an_agent_with_a_background_task_is_asked_and_what_the_task_may_need_stays(self):
        task = {"id": "b1", "type": "shell", "status": "running", "description": "Ear Drama checks"}
        self.server(agent="a1")
        self.ran(agent_id="a1", tool_response={"backgroundTaskId": "b1"})
        self.assertIn("background task b1: Ear Drama checks", self.agent_stop("a1", tasks=[task]))
        self.assertIsNone(self.agent_stop("a2", tasks=[task]))
        self.assertIsNone(self.agent_stop("a1", again=True, tasks=[task]))
        self.assertEqual(self.m.sent, [])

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
    # SEEN RED: fleet-plugin/scripts/leftovers.py: `while MACHINE.alive(claude):` -> `while False:`
    def test_when_claude_code_exits_what_it_left_is_stopped(self):
        pid = self.server()
        self.hook("--end", reason="prompt_input_exit")
        self.assertEqual(self.m.helpers[0][-2:], ["--reap", str(self.claude)])
        leftovers.main(["--reap", str(self.claude)])
        self.assertEqual(self.m.sent, [], "stopped while Claude Code was still running")
        self.m.later.append((self.m.now + 10, self.end_claude))
        leftovers.main(["--reap", str(self.claude)])
        self.assertEqual(self.signalled(), {pid})

    # MEASURES (function): /clear and /resume leave running work alone
    # IF RED (3): hold; clearing a conversation would stop the owner's servers
    # SEEN RED: fleet-plugin/scripts/leftovers.py: `if data.get("reason") in ("clear", "resume"):` -> `if False:`
    def test_clear_stops_nothing(self):
        self.server()
        for reason in ("clear", "resume"):
            self.hook("--end", reason=reason)
            self.assertEqual(self.m.helpers, [], reason)

    # MEASURES (function): the owner's off switch turns all of this off
    # IF RED (3): hold; the owner could not turn it off
    # SEEN RED: fleet-plugin/scripts/leftovers.py: `lambda data: None if common.guards_off() else HOOKS[mode](data)` -> `lambda data: HOOKS[mode](data)`
    def test_the_kill_switch_stops_nothing_and_asks_nothing(self):
        self.server(agent="a1")
        (self.state / "guards-off").touch()
        self.assertIsNone(self.agent_stop("a1"))
        self.assertIsNone(self.agent_stop("a1", again=True))
        self.end_claude()
        self.assertIn("off", self.clean())
        self.assertEqual(self.m.sent, [])

    # MEASURES (feature): an agent listed as waiting for four hours is named, without nagging every turn
    # IF RED (2): hold; the four-hour wait of December 22 would go unseen again
    # SEEN RED: fleet-plugin/scripts/leftovers.py: `rec["next"] = 2 * (now - rec["since"])` -> `pass`
    def test_work_listed_for_hours_is_named_once_and_again_after_twice_as_long(self):
        agent = {"id": "a9", "type": "subagent", "status": "running", "description": "Ear Drama checks, tests, Duo script"}
        turn = lambda: self.hook("--turn", background_tasks=[agent])
        self.assertEqual(turn(), "")

        def age(hours):
            data = json.loads(self.book.read_text())
            data["tasks"]["a9"]["since"] = time.time() - hours * 3600
            self.book.write_text(json.dumps(data))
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
            self.assertEqual(self.run_main(leftovers, [mode], "[]"), "")
        self.assertIn("leftovers", self.errors())


class Today(Session):
    """December 22, 2026: servers running five and nine days after their sessions, a wrangler with
    children of its own, and a headless browser left overnight."""

    # MEASURES (feature): the next session is told what a crash left running, and cleanup stops what the crashed session wrote down
    # IF RED (2): hold; December 22 would repeat
    # SEEN RED: fleet-plugin/scripts/brief.py: `(2, leftover_lines()),` -> ``
    def test_the_brief_names_them_and_cleanup_stops_them(self):
        left = [self.server(), self.server("/opt/homebrew/bin/python3 devserve.py 18773"),
                self.server("/opt/homebrew/bin/node wrangler.js dev"), self.server(CHROME, hidden=True)]
        worker = self.m.add("/opt/homebrew/bin/node worker.js", parent=left[2], marks=self.marks)
        self.end_claude()                    # it crashed: no SessionEnd was heard
        with mock.patch.object(brief, "leftover_lines", lambda: [leftovers.brief_line()]):
            out = self.run_main(brief, [], {"session_id": "next", "cwd": str(self.tmp), "source": "startup"})
        self.assertIn("Left running by ended sessions: 5", out)
        self.assertIn("devserve.py 18773", out)
        self.assertIn("/fleet:cleanup", out)
        self.clean()
        self.assertEqual(self.signalled(), set(left))
        self.assertIn(f"Not stopped: node worker.js (process {worker}", self.list())


class Worktrees(Inside):
    def git(self, *args, cwd=None):
        return subprocess.run(["git", "-C", str(cwd or self.main), *args], env=self.env, check=True,
                              capture_output=True, text=True).stdout.strip()

    def setUp(self):
        super().setUp()
        self.temp = self.tmp / "scratch"
        self.temp.mkdir()
        self.env["FLEET_TEMP_ROOTS"] = str(self.temp)
        self.inside(FakeMachine())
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
        self.env["PATH"] = os.environ["PATH"] = f"{folder}:{self.path}"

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
        return leftovers.cleanup(str(self.main), act=mode == "--clean")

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
        # A child of this test, which ends when its input does.
        p = subprocess.Popen([sys.executable, "-c", "import sys; print(1, flush=True); sys.stdin.read()"], cwd=used,
                             stdin=subprocess.PIPE, stdout=subprocess.PIPE)
        self.addCleanup(p.communicate)
        p.stdout.readline()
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
