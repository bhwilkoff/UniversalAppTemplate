#!/usr/bin/env python3
"""What sessions leave running: listed when it seems so, stopped only when it is certain.

Claude Code stops its own background tasks when it exits. It does not stop a program that a
finished command left behind (`server &`): that one belongs to nobody and runs for days.

LISTED (`owned`): a process seems to be a session's when its environment holds the
CLAUDE_CODE_SESSION_ID and CLAUDE_PID that Claude Code gives every command, when it is in the
process group of a command the session ran, or when it is a child of one of those.

STOPPED (`proven`): only a process whose number, start time, and group were written down right
after the command that left it, by the session that ran it. Then a second, separate proof: its
environment names that session too. macOS hides the environment of some programs, Chrome among
them; those need the record, and must not be Apple's own. launchd's services never qualify.
More than MOST at once stops nothing, and each signal checks everything again, guards-off too.

Neither listed nor stopped: anything in a terminal, an installed app with a window, a shared
daemon, Git, and Claude itself (see `theirs`). What a shared daemon runs is listed, never stopped.

Every process is read and signalled through MACHINE (machine.py), which the tests replace.

  --start        SessionStart: have each shell note its process number
  --ran          PostToolUse and PostToolUseFailure, Bash: record what the command left, and which agent ran it
  --agent-start  SubagentStart: one line on waiting
  --agent-stop   SubagentStop: ask once about what it left; then stop what is proven to be its own
  --turn         Stop: name background work that has been listed for over an hour
  --end          SessionEnd: when Claude Code has really exited, stop what it is proven to have left
  --list, --clean   what /fleet:cleanup runs
  --brief        the session brief's one line
"""
from __future__ import annotations

import calendar
import json
import os
import re
import shlex
import signal
import subprocess
import sys
import time
from pathlib import Path
from typing import NamedTuple

sys.path.insert(0, str(Path(__file__).resolve().parent))
import common  # noqa: E402
import machine  # noqa: E402

MACHINE = machine.Machine()      # the tests put their own here

SLACK = 2                     # seconds; `ps` gives start times to the second
EXIT_WAIT, SETTLE = 30, 4     # how long --end waits for Claude Code to go, and for a hand-over
STALE = float(os.environ.get("FLEET_STALE_SECONDS") or 3600)                  # a background task listed this long is worth a look
MOST = 5                      # more proven at once means a rule is wrong, not that much was left
IDLE = 3600                   # a worktree changed more recently than this is in use
MARK = re.compile(r" CLAUDE_CODE_SESSION_ID=([0-9a-zA-Z-]{8,64})(?= |$)")
OWNER = re.compile(r" CLAUDE_PID=(\d+)(?= |$)")

# Shared by every session and by the owner, whoever happened to start them.
DAEMONS = {"claude", "adb", "sdb", "tmux", "screen", "zellij", "mosh-server", "ssh-agent", "gpg-agent", "dirmngr", "scdaemon", "watchman",
           "git", "docker", "dockerd", "com.docker.backend", "colima", "limactl", "qemu-system-aarch64", "bazel",
           "sccache", "ccache", "buildkitd", "XCBBuildService", "SourceKitService", "sourcekit-lsp", "postgres",
           "mysqld", "redis-server", "mongod", "ollama", "Simulator", "launchd", "login", "sshd", "sudo"}
DAEMON_LINE = re.compile(r"GradleDaemon|KotlinCompileDaemon|kotlin-daemon|org\.gradle\.launcher\.daemon|fsmonitor--daemon")
PLATFORM = ("/System/", "/usr/", "/bin/", "/sbin/", "/Library/")
APPS = ("/Applications/", "/System/", str(Path.home() / "Applications") + "/")
REBUILT = {"node_modules", "__pycache__", ".build", "build", "dist", "DerivedData", ".gradle", ".DS_Store", ".venv",
           ".pytest_cache", ".wrangler", ".next", "xcuserdata", ".swiftpm"}


class Proc(NamedTuple):
    pid: int
    parent: int
    group: int
    tty: str
    start: float
    line: str                 # its command line, never its environment
    session: str              # from its environment, or ""
    claude: int               # from its environment, or 0
    hidden: bool              # its environment cannot be read


# -------------------------------------------------------------------- reading processes

def environment(pid: int, line: str, both: str | None) -> str | None:
    """" NAME=value NAME=value" for one process, or None when it cannot be read."""
    if not MACHINE.mac:
        return MACHINE.environ(pid)
    # `ps -E` prints the command line, then the environment, or nothing more when macOS hides it.
    return both[len(line):] if both and both.startswith(line) and len(both) > len(line) else None


def processes() -> dict[int, Proc]:
    """This user's processes."""
    both = {}
    if MACHINE.mac:
        for row in MACHINE.ps("pid=,command=", "-E"):
            pid, _, rest = row.strip().partition(" ")
            both[pid] = rest.strip()
    out = {}
    for row in MACHINE.ps("pid=,ppid=,pgid=,uid=,tty=,lstart=,command="):
        f = row.split(None, 10)
        if len(f) < 11 or f[3] != str(os.getuid()):
            continue
        try:
            start = calendar.timegm(time.strptime(" ".join(f[5:10]), "%a %b %d %H:%M:%S %Y"))
        except ValueError:
            continue
        line = f[10].strip()
        env = environment(int(f[0]), line, both.get(f[0]))
        session, claude = MARK.search(env or ""), OWNER.search(env or "")
        out[int(f[0])] = Proc(int(f[0]), int(f[1]), int(f[2]), f[4], start, line,
                              session[1] if session and claude else "", int(claude[1]) if session and claude else 0,
                              env is None)
    return out


def same(a: float, b) -> bool:
    return isinstance(b, (int, float)) and abs(a - b) <= SLACK


def name(p: Proc) -> str:
    """The program's file name. Paths may hold spaces, so a path is cut at its first option."""
    first = re.split(r" -", p.line, maxsplit=1)[0] if p.line.startswith("/") else p.line.split(" ")[0]
    first = first if os.path.exists(first) else p.line.split(" ")[0]
    return os.path.basename(first)


def label(p: Proc) -> str:
    """Program, and the script or port that tells it apart. Not the rest: arguments can hold a secret."""
    words = p.line[p.line.find(name(p)) + len(name(p)):].split()
    keep = [os.path.basename(w) for w in words if re.fullmatch(r"[\w./-]*\.(py|js|mjs|sh|ts)|http\.server|dev|\d{4,5}", w)]
    return " ".join([name(p), *keep[:3]])


# ------------------------------------------------------------------- what seems left (listed)

def ledger_dir() -> Path:
    return common.state_dir() / "started"


def ledger_path(claude: int) -> Path:
    return ledger_dir() / f"{claude}.json"


def ledgers() -> list[dict]:
    found = [common.read_json(p) for p in ledger_dir().glob("*.json")] if ledger_dir().is_dir() else []
    return [l for l in found if isinstance(l, dict) and isinstance(l.get("claude"), int)]


class Owned(NamedTuple):
    claude: int
    session: str
    agent: str | None


def ancestry(p: Proc, table: dict[int, Proc]) -> list[Proc]:
    """It, what started it, what started that, and so on."""
    out = [p]
    while out[-1].parent in table and len(out) < 64:
        out.append(table[out[-1].parent])
    return out


def daemon(p: Proc) -> bool:
    return name(p) in DAEMONS or bool(DAEMON_LINE.search(p.line))


def theirs(p: Proc, table: dict[int, Proc]) -> bool:
    """The owner's to use, or everybody's. A terminal inside an editor that a session opened
    still carries the session's marks."""
    for a in ancestry(p, table):
        app = a.line.startswith(APPS) and ".app/" in a.line and "--headless" not in a.line
        if a.tty not in ("?", "??", "-") or app or "leftovers.py" in a.line:
            return True
    return daemon(p)


def owned(table: dict[int, Proc], books: list[dict]) -> dict[int, Owned]:
    """Every process that seems to be some session's. Good enough to name it, never to stop it."""
    out = {p.pid: Owned(p.claude, p.session, None) for p in table.values() if p.session}
    for book in books:
        sure = recorded(table, [book])
        out.update(sure)
        groups = {table[pid].group: o for pid, o in sure.items()}
        for p in table.values():
            if p.group in groups and p.pid not in sure and p.claude in (0, book["claude"]):
                out[p.pid] = groups[p.group]
    todo = list(out)
    while todo:
        parent = todo.pop()
        for p in table.values():
            if p.parent == parent and p.pid not in out:
                out[p.pid] = out[parent]
                todo.append(p.pid)
    only = os.environ.get("FLEET_ONLY_SESSIONS")     # the tests', so that they never see this machine's own
    return {pid: o for pid, o in out.items() if pid != os.getpid() and not theirs(table[pid], table)
            and (only is None or o.session in only.split(","))}


def claude_home() -> Path:
    return Path(os.environ.get("CLAUDE_CONFIG_DIR") or Path.home() / ".claude")


def still_open(o: Owned, started: float, table: dict[int, Proc]) -> bool:
    """Whether the session that started a process at `started` is still there: its Claude Code
    process, or another one that carried it on (a background session). Unsure means yes, so a
    session file that cannot be read means yes."""
    p = table.get(o.claude)
    if p and p.start <= started + SLACK:
        return True
    try:
        for folder, key in ((claude_home() / "sessions", "sessionId"), (common.state_dir() / "sessions", "session_id")):
            for path in files(folder, ".json"):
                rec = common.read_json(path)
                live = not isinstance(rec, dict) or (rec.get(key) == o.session and (
                    not isinstance(rec.get("pid"), int) or rec["pid"] in table))
                if live:
                    return True
        for job in files(claude_home() / "jobs"):
            if (job / "state.json").exists():
                rec = common.read_json(job / "state.json")
                if not isinstance(rec, dict) or o.session in (rec.get("sessionId"), rec.get("resumeSessionId")):
                    return True
    except OSError:
        return True
    return False


def files(folder: Path, ending: str = "") -> list[Path]:
    """What is in a folder; nothing when there is no such folder. One that cannot be read raises."""
    try:
        return [folder / n for n in os.listdir(folder) if n.endswith(ending)]
    except (FileNotFoundError, NotADirectoryError):
        return []


def leftovers(table: dict[int, Proc] | None = None) -> list[Proc]:
    """What sessions that are over seem to have left running."""
    table = table or processes()
    return sorted((table[pid] for pid, o in owned(table, ledgers()).items()
                   if not still_open(o, table[pid].start, table)), key=lambda p: p.start)


# ------------------------------------------------------------------- what is certain (stopped)

def recorded(table: dict[int, Proc], books: list[dict]) -> dict[int, Owned]:
    """The processes a session wrote down after its command: same number, start time, and group."""
    out = {}
    for book in books:
        for pid, rec in (book.get("procs") or {}).items():
            p = table.get(int(pid))
            if p and same(p.start, rec.get("start")) and p.group == rec.get("group") and p.claude in (0, book["claude"]):
                out[p.pid] = Owned(book["claude"], rec.get("session") or "", rec.get("agent"))
    return out


def proven(p: Proc, table: dict[int, Proc], jobs: set[int]) -> bool:
    """Whether this process may be signalled."""
    if p.pid in jobs or p.group in jobs or theirs(p, table) or any(daemon(a) for a in ancestry(p, table)):
        return False
    own = recorded(table, ledgers()).get(p.pid)
    if own is None:
        return False
    if p.hidden:                             # then the record is the only proof there can be
        return not p.line.startswith(PLATFORM)
    return p.session == own.session and p.claude == own.claude


def may_stop(targets: list[Proc], table: dict[int, Proc]) -> tuple[list[Proc], str]:
    """The ones that may be signalled, or none and why."""
    jobs = MACHINE.launchd()
    if jobs is None:
        return [], "launchd did not say which services are its own, so nothing was stopped."
    sure = [p for p in targets if proven(p, table, jobs)]
    if len(sure) > MOST:
        return [], f"{len(sure)} processes at once is more than the limit of {MOST}, so none was stopped."
    return sure, ""


def stop(targets: list[Proc]) -> set[int]:
    """Ask each proven one to stop, then make it. Returns the ones that stopped."""
    sure, why = may_stop(targets, processes())
    if why:
        common.log_error("leftovers", why)
    left = list(sure)
    for sig, patience in ((signal.SIGTERM, 3.0), (signal.SIGKILL, 1.0)):
        for p in left:
            table, jobs = processes(), MACHINE.launchd()
            halted = common.guards_off()     # read last, right before the signal
            if halted or jobs is None:
                return {p.pid for p in sure if not MACHINE.alive(p.pid)}
            if p.pid in table and proven(table[p.pid], table, jobs):
                try:
                    MACHINE.send(p.pid, sig)
                except machine.Refused as err:
                    common.log_error("leftovers", f"stopped nothing: {err}")
                    return set()
                except OSError:
                    pass                     # it has just ended
        end = MACHINE.clock() + patience
        while left and MACHINE.clock() < end:
            MACHINE.sleep(0.1)
            left = [p for p in left if MACHINE.alive(p.pid)]
    return {p.pid for p in sure} - {p.pid for p in left}


# ------------------------------------------------------------------------------- hooks

def on_start(data: dict) -> None:
    """Each Bash shell of this session writes a file named by its process number, whose time is
    then the time the shell started."""
    claude, table = common.session_pid(), processes()
    for book in ledgers():                   # forget sessions that are over and left nothing
        procs = book.get("procs") or {}
        if book["claude"] not in table and not any(
                int(pid) in table and same(table[int(pid)].start, r.get("start")) for pid, r in procs.items()):
            forget(book["claude"])
    shells = ledger_dir() / f"{claude}.shells"
    shells.mkdir(parents=True, exist_ok=True)
    with common.locked("started"):
        old, now = common.read_json(ledger_path(claude), {}) or {}, table.get(claude)
        fresh = not now or not same(now.start, old.get("claude_start"))
        for note in shells.glob("*") if fresh else []:
            note.unlink(missing_ok=True)     # from an older session whose number this one was given
        common.write_json(ledger_path(claude), {
            **({} if fresh else old), "claude": claude, "claude_start": now.start if now else None,
            "session": data.get("session_id") or ""})
    env_file = os.environ.get("CLAUDE_ENV_FILE")
    if env_file:
        with open(env_file, "a") as f:
            f.write(f'{{ printf x >| {shlex.quote(str(shells))}/"$$"; }} 2>/dev/null || true\n')


def forget(claude: int) -> None:
    shells = ledger_dir() / f"{claude}.shells"
    for path in shells.glob("*") if shells.is_dir() else []:
        path.unlink(missing_ok=True)
    if shells.is_dir():
        shells.rmdir()
    ledger_path(claude).unlink(missing_ok=True)


def shell_notes(claude: int) -> dict[int, float]:
    """{a shell's process number: when it started}."""
    out = {}
    for path in (ledger_dir() / f"{claude}.shells").glob("*"):
        if path.name.isdigit():
            try:
                out[int(path.name)] = path.stat().st_mtime
            except OSError:
                pass                         # a command that ended beside this one took it
    return out


def on_ran(data: dict) -> None:
    claude = common.session_pid()
    response = data.get("tool_response") if isinstance(data.get("tool_response"), dict) else {}
    task, agent = response.get("backgroundTaskId"), data.get("agent_id")
    notes = shell_notes(claude)
    if not notes and not task:
        return
    # A number is used again and again, so a note from before this call says nothing about it.
    # Without the time the call took there is no telling, and nothing is recorded.
    took = data.get("duration_ms")
    began = MACHINE.clock() - took / 1000 - SLACK if isinstance(took, (int, float)) else float("inf")
    table = processes()
    with common.locked("started"):
        book = common.read_json(ledger_path(claude))
        if not isinstance(book, dict):
            return
        procs = {pid: r for pid, r in (book.get("procs") or {}).items()
                 if int(pid) in table and same(table[int(pid)].start, r.get("start"))}
        mine = []
        for g, at in notes.items():
            running = g in table and same(table[g].start, at)
            # This command's shell is gone unless it is a background task; one that is still
            # there otherwise belongs to a command running beside this one, and waits its turn.
            if at >= began and (running if task else g not in table):
                mine.append(g)
            elif at < began - 3600 and not running:
                (ledger_dir() / f"{claude}.shells" / str(g)).unlink(missing_ok=True)
        for g in mine:
            for p in table.values():
                if p.group == g and p.claude in (0, claude) and p.start >= notes[g] - SLACK:
                    # Two commands that ended together cannot be told apart: then no agent is named.
                    procs[str(p.pid)] = {"start": p.start, "group": g, "shell_start": notes[g],
                                         "session": data.get("session_id") or book.get("session"),
                                         "agent": agent if len(mine) == 1 else None, "task": task if len(mine) == 1 else None}
            (ledger_dir() / f"{claude}.shells" / str(g)).unlink(missing_ok=True)
        tasks = book.get("tasks") or {}
        if task:
            tasks[task] = {**tasks.get(task, {}), "agent": agent, "since": time.time()}
        common.write_json(ledger_path(claude), {**book, "procs": procs, "tasks": tasks})


WAITING = ("Never wait idle. Give every wait a deadline (`timeout`, a counted loop), and no single wait over 270 seconds. If "
           "the result is not in by then, stop what you started and hand back what you have, with a line that begins "
           "\"pending:\" and says what is missing and how to check it. For a check on GitHub, push, hand back "
           "`pending: land <repo>#<n>`, and end. Stop every server, browser, and loop you started before you report.")


def on_agent_start(data: dict) -> None:
    print(json.dumps({"hookSpecificOutput": {"hookEventName": "SubagentStart", "additionalContext": WAITING}}))


def on_agent_stop(data: dict) -> None:
    agent, claude = data.get("agent_id"), common.session_pid()
    book = common.read_json(ledger_path(claude))
    if not agent or not isinstance(book, dict):
        return
    running = {t.get("id"): t for t in data.get("background_tasks") or [] if isinstance(t, dict)}
    tasks = [running[i] for i, t in (book.get("tasks") or {}).items() if t.get("agent") == agent and i in running]
    table = processes()
    # Only what the ledger ties to this agent: the environment says which session, not which agent.
    # While a group's own shell is there, its command is still running, perhaps for another agent.
    loose = [table[pid] for pid, o in owned(table, [book]).items() if o.agent == agent and o.claude == claude
             and table[pid].group not in table and not in_task(table[pid], book, table, running)]
    if not tasks and not loose:
        return
    if not data.get("stop_hook_active"):
        lines = [f"- background task {t['id']}: {t.get('description') or t.get('command') or ''}"[:160] for t in tasks]
        lines += [f"- process {p.pid}: {label(p)}" for p in loose[:8]]
        print(json.dumps({"decision": "block", "reason": (
            "Fleet: you are finishing with these still running:\n" + "\n".join(lines) +
            "\nStop what you no longer need (TaskStop for a task, `kill` for a process). Do not sit waiting for a result that "
            "may never come: hand back what you have and say what is \"pending:\". If a task has a deadline and you need its "
            "result, finish your turn again and you will be told when it ends. Processes recorded as yours are stopped "
            "when you finish; nothing else is.")}))
    elif not tasks:                          # an agent that waits for its task may still need them
        stop(loose)


def in_task(p: Proc, book: dict, table: dict[int, Proc], running: dict) -> bool:
    """Whether Claude Code itself still tracks this process, as part of a background task."""
    procs = book.get("procs") or {}
    live = {r.get("group") for pid, r in procs.items() if r.get("task") in running and int(pid) in table}
    for _ in range(64):
        if p.group in live:
            return True
        if p.parent not in table:
            return False
        p = table[p.parent]
    return False


def on_turn(data: dict) -> None:
    """A hook sees the list of background work, not whether an entry is alive, and it has no
    way to clear one. So it says what has been listed too long, at 1, 2, 4, 8... hours."""
    claude, now, late = common.session_pid(), time.time(), []
    if not isinstance(data.get("background_tasks"), list):
        return
    with common.locked("started"):
        book = common.read_json(ledger_path(claude))
        if not isinstance(book, dict):
            return
        known, seen = book.get("tasks") or {}, {}
        for t in data["background_tasks"]:
            if not isinstance(t, dict) or t.get("type") not in ("shell", "subagent", "monitor", "workflow"):
                continue
            rec = {"since": now, **known.get(t.get("id"), {})}
            if now - rec["since"] >= rec.get("next", STALE) and not data.get("stop_hook_active"):
                rec["next"] = 2 * (now - rec["since"])
                late.append(f"- {t['type']} {t.get('id')}, {(now - rec['since']) / 3600:.1f} hours: "
                            f"{(t.get('description') or t.get('command') or '')[:120]}")
            seen[t.get("id")] = rec
        common.write_json(ledger_path(claude), {**book, "tasks": seen})
    if late:
        print(json.dumps({"hookSpecificOutput": {"hookEventName": "Stop", "additionalContext": (
            "Fleet: this background work has been listed for a long time:\n" + "\n".join(late[:8]) +
            "\nLook at each one now (its output file, or its processes). If it is done, stuck, or waiting on nothing, stop it "
            "with TaskStop and its id: only you or the user can clear it. If it is still needed, say so in one line and until when.")}}))


def on_end(data: dict) -> None:
    """The time a plugin has here is 1.5 seconds and Claude Code is still running, so the work
    goes to a helper that ends by itself within a minute."""
    if data.get("reason") in ("clear", "resume"):
        return                               # Claude Code goes on, and so do its tasks
    MACHINE.helper([sys.executable, str(Path(__file__).resolve()), "--reap", str(common.session_pid())])


def reap(claude: int) -> None:
    end = MACHINE.clock() + EXIT_WAIT
    while MACHINE.alive(claude):
        if MACHINE.clock() > end:
            return                           # it did not exit; the next brief lists what is left
        MACHINE.sleep(0.25)
    MACHINE.sleep(SETTLE)                    # a session moved to the background is picked up by another process
    table = processes()
    mine = owned(table, ledgers())
    stop([p for p in leftovers(table) if mine[p.pid].claude == claude])      # the next brief lists the rest


# --------------------------------------------------------------------------- worktrees

def git(folder, *args) -> str | None:
    r = subprocess.run(["git", "-C", str(folder), *args], capture_output=True, text=True, errors="replace", timeout=30,
                       stdin=subprocess.DEVNULL, env={**os.environ, "GIT_TERMINAL_PROMPT": "0", "GIT_OPTIONAL_LOCKS": "0"})
    return r.stdout.strip() if r.returncode == 0 else None


def temp_roots() -> tuple:
    return tuple(os.path.realpath(r) + os.sep for r in (
        (os.environ["FLEET_TEMP_ROOTS"].split(os.pathsep)) if os.environ.get("FLEET_TEMP_ROOTS")
        else ("/tmp", "/private/tmp", os.environ.get("TMPDIR") or "/tmp")))


def repositories(cwd: str) -> list[Path]:
    """This repository and the ones beside it, by their main checkouts."""
    shared = git(cwd, "rev-parse", "--path-format=absolute", "--git-common-dir")
    if not shared:
        return []
    main = Path(shared).parent
    beside = {p.parents[1] for p in main.parent.glob("*/.git/worktrees") if p.is_dir()}
    return [main, *sorted(beside - {main})]


def temporary_worktrees(repo: Path) -> list[dict]:
    out, tree = [], {}
    for line in (git(repo, "worktree", "list", "--porcelain") or "").splitlines() + [""]:
        key, _, value = line.partition(" ")
        if line:
            tree[key] = value
        elif tree:
            if os.path.realpath(tree.get("worktree", "")).startswith(temp_roots()) and Path(tree["worktree"]) != repo:
                out.append({"repo": repo, "path": Path(tree["worktree"]), "head": tree.get("HEAD", ""),
                            "branch": tree.get("branch", "").removeprefix("refs/heads/"), "locked": "locked" in tree})
            tree = {}
    return out


def working_folders() -> list[str] | None:
    """Where this user's processes are working, or None when that cannot be read."""
    if sys.platform != "darwin":
        out = []
        for p in Path("/proc").glob("[0-9]*/cwd"):
            try:
                out.append(os.readlink(p))
            except OSError:
                pass                         # gone, or somebody else's
        return out or None
    try:
        out = subprocess.run(["lsof", "-a", "-u", str(os.getuid()), "-d", "cwd", "-Fn", "-w"], capture_output=True, text=True,
                             errors="replace", timeout=15).stdout
    except (OSError, subprocess.TimeoutExpired):
        return None
    return [os.path.realpath(l[1:]) for l in out.splitlines() if l.startswith("n/")] or None


def merged(tree: dict) -> bool:
    """Every commit here is on the remote's default branch, or is the exact head of a merged
    pull request (a squash merge leaves no other trace)."""
    head = git(tree["repo"], "symbolic-ref", "--short", "refs/remotes/origin/HEAD") or "origin/main"
    if git(tree["path"], "merge-base", "--is-ancestor", tree["head"], head) is not None:
        return True
    if not tree["branch"]:
        return False
    try:
        r = subprocess.run(["gh", "pr", "list", "--state", "merged", "--head", tree["branch"], "--json", "headRefOid"],
                           cwd=tree["path"], capture_output=True, text=True, timeout=20, stdin=subprocess.DEVNULL)
        return r.returncode == 0 and any(pr["headRefOid"] == tree["head"] for pr in json.loads(r.stdout))
    except (OSError, ValueError, KeyError, TypeError, subprocess.TimeoutExpired):
        return False


def why_keep(tree: dict, folders: list[str] | None) -> str | None:
    """Why a temporary worktree stays, or None when removing it loses nothing."""
    path = tree["path"]
    if tree["locked"]:
        return "locked"
    if not path.is_dir():
        return "its folder is gone (`git worktree prune` forgets it)"
    here = os.path.realpath(path)
    if folders is None or any(f == here or f.startswith(here + os.sep) for f in folders):
        return "in use" if folders is not None else "cannot tell whether it is in use"
    status = git(path, "status", "--porcelain", "--ignored", "--untracked-files=normal")
    if status is None:
        return "git could not read it"
    rows = status.splitlines()
    if any(not r.startswith("!!") for r in rows):
        return "uncommitted work"
    own = [r[3:] for r in rows if not REBUILT & set(r[3:].strip('"').rstrip("/").split("/")) and not r.endswith(".pyc")]
    if own:
        return f"ignored files that may be yours ({own[0]})"
    admin = Path(git(path, "rev-parse", "--absolute-git-dir") or path)
    if any((admin / n).exists() for n in ("MERGE_HEAD", "rebase-merge", "rebase-apply", "CHERRY_PICK_HEAD", "BISECT_LOG")):
        return "a merge or rebase is under way"
    touched = [p.stat().st_mtime for p in (path, admin / "HEAD", admin / "index", admin / "logs" / "HEAD") if p.exists()]
    if time.time() - max(touched) < IDLE:
        return "changed in the last hour"
    return None if merged(tree) else "not merged"


def cleanup(cwd: str, act: bool) -> str:
    lines, table = [], processes()
    old = leftovers(table)
    sure, why = may_stop(old, table)
    stopped = stop(old) if act else set()
    for p in old:
        what = (f"{label(p)} (process {p.pid}, running since "
                f"{time.strftime('%b %d %I:%M %p', time.localtime(p.start))})")
        if p not in sure:
            lines.append(f"Not stopped: {what}. It looks like an ended session's, which is not proof.")
        elif not act:
            lines.append(f"Would stop {what}, left by an ended session.")
        else:
            lines.append(f"{'Stopped' if p.pid in stopped else 'Could not stop'} {what}, left by an ended session.")
    if why:
        lines.append(why)
    folders, stay = working_folders(), {}
    for repo in repositories(cwd):
        for tree in temporary_worktrees(repo):
            why = why_keep(tree, folders)
            if why is None and act and git(repo, "worktree", "remove", str(tree["path"])) is None:
                why = "git refused to remove it"
            if why:
                stay.setdefault(why, []).append(f"{repo.name}/{tree['path'].name}")
            else:
                lines.append(f"{'Removed' if act else 'Would remove'} worktree {tree['path']} "
                             f"({tree['branch'] or 'no branch'}): clean and merged. Its branch stays.")
    lines += [f"Kept, {why}: {', '.join(names)}" for why, names in sorted(stay.items())]
    lines += on_devices()
    return "\n".join(lines) or "Nothing left over: no processes of ended sessions and no temporary worktrees."


def on_devices() -> list[str]:
    """The capture builds the screenshot tools installed on a device and have not seen removed."""
    home = Path(os.environ.get("SHOTS_HOME") or Path.home() / ".humanshaped" / "shots")
    try:
        rows = json.loads((home / "installed.json").read_text())
        return [f"On a device: {r['build']} on {r['device']}. `shots.py tidy` removes it." for r in rows]
    except (OSError, ValueError, TypeError, KeyError):
        return []


def brief_line() -> str:
    found = leftovers()
    if not found:
        return ""
    names = ", ".join(dict.fromkeys(label(p) for p in found))
    names = names if len(names) <= 130 else names[:127] + "..."
    return (f"Left running by ended sessions: {len(found)} ({names}), the oldest since "
            f"{time.strftime('%b %d', time.localtime(found[0].start))}. /fleet:cleanup stops the ones it can prove.")


HOOKS = {"--start": on_start, "--ran": on_ran, "--agent-start": on_agent_start, "--agent-stop": on_agent_stop,
         "--turn": on_turn, "--end": on_end}


def main(argv: list[str]) -> int:
    mode = argv[0] if argv else "--list"
    if mode in HOOKS:
        common.run_guard("leftovers", lambda data: None if common.guards_off() else HOOKS[mode](data))
    if common.guards_off():
        if mode != "--brief":
            print("Fleet guards are off, so nothing was looked at or stopped.")
    elif mode == "--reap":
        try:
            reap(int(argv[1]))
        except Exception as err:  # noqa: BLE001  nobody is there to read a traceback
            common.log_error("leftovers", f"{type(err).__name__}: {err}")
    elif mode == "--brief":
        print(brief_line())
    elif mode in ("--list", "--clean"):
        print(cleanup(os.getcwd(), act=mode == "--clean"))
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
