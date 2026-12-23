#!/usr/bin/env python3
"""What sessions leave running: proven, listed, and stopped.

Claude Code stops its own background tasks when it exits. It does not stop a program that a
finished command left behind (`server &`): that one belongs to nobody and runs for days.

A process counts as a session's only on one of these proofs, and only while its start time
still matches (a process number alone is reused):

  1. its environment holds the CLAUDE_CODE_SESSION_ID and CLAUDE_PID that Claude Code gives
     every command it runs, which stay when the parent is gone;
  2. it was recorded in the process group of a command this session ran (macOS hides the
     environment of its own programs and of Chrome, so --start has each shell note its own
     number, and --ran records what is left in that group right after the command);
  3. it is a child of one of those.

Never touched, whatever the proof: anything in a terminal, an installed app with a window, a
shared daemon, Git, Claude itself, and anything started from one of those (see `kept`).

  --start        SessionStart: have each shell note its process number
  --ran          PostToolUse and PostToolUseFailure, Bash: record what the command left, and which agent ran it
  --agent-start  SubagentStart: one line on waiting
  --agent-stop   SubagentStop: ask once about what it left; then stop what nobody tracks
  --turn         Stop: name background work that has been listed for over an hour
  --end          SessionEnd: when Claude Code has really exited, stop what it left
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

SLACK = 2                     # seconds; `ps` gives start times to the second
EXIT_WAIT, SETTLE = 30, 4     # how long --end waits for Claude Code to go, and for a hand-over
STALE = float(os.environ.get("FLEET_STALE_SECONDS") or 3600)                  # a background task listed this long is worth a look
IDLE = 3600                   # a worktree changed more recently than this is in use
MARK = re.compile(r" CLAUDE_CODE_SESSION_ID=([0-9a-zA-Z-]{8,64})(?= |$)")
OWNER = re.compile(r" CLAUDE_PID=(\d+)(?= |$)")

# Shared by every session and by the owner, whoever happened to start them.
DAEMONS = {"claude", "adb", "sdb", "tmux", "screen", "zellij", "mosh-server", "ssh-agent", "gpg-agent", "dirmngr", "scdaemon", "watchman",
           "git", "docker", "dockerd", "com.docker.backend", "colima", "limactl", "qemu-system-aarch64", "bazel",
           "sccache", "ccache", "buildkitd", "XCBBuildService", "SourceKitService", "sourcekit-lsp", "postgres",
           "mysqld", "redis-server", "mongod", "ollama", "Simulator", "launchd", "login", "sshd", "sudo"}
DAEMON_LINE = re.compile(r"GradleDaemon|KotlinCompileDaemon|kotlin-daemon|org\.gradle\.launcher\.daemon|fsmonitor--daemon")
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


# -------------------------------------------------------------------- reading processes

def ps(columns: str, *flags) -> list[str]:
    return subprocess.run(["ps", "-axww", *flags, "-o", columns], capture_output=True, text=True, errors="replace",
                          timeout=3, env={**os.environ, "LC_ALL": "C", "TZ": "UTC"}).stdout.splitlines()


def environment(pid: int, line: str, both: str | None) -> str:
    """" NAME=value NAME=value" for one process, or "" when it cannot be read."""
    if sys.platform == "darwin":        # `ps -E` prints the command line, then the environment
        return both[len(line):] if both and both.startswith(line) else ""
    try:
        return " " + Path(f"/proc/{pid}/environ").read_bytes().decode(errors="replace").replace("\0", " ")
    except OSError:
        return ""


def processes() -> dict[int, Proc]:
    """This user's processes."""
    both = {}
    if sys.platform == "darwin":
        for row in ps("pid=,command=", "-E"):
            pid, _, rest = row.strip().partition(" ")
            both[pid] = rest.strip()
    out = {}
    for row in ps("pid=,ppid=,pgid=,uid=,tty=,lstart=,command="):
        f = row.split(None, 10)
        if len(f) < 11 or f[3] != str(os.getuid()):
            continue
        try:
            start = calendar.timegm(time.strptime(" ".join(f[5:10]), "%a %b %d %H:%M:%S %Y"))
        except ValueError:
            continue
        line = f[10].strip()
        env = environment(int(f[0]), line, both.get(f[0]))
        session, claude = MARK.search(env), OWNER.search(env)
        out[int(f[0])] = Proc(int(f[0]), int(f[1]), int(f[2]), f[4], start, line,
                              session[1] if session and claude else "", int(claude[1]) if session and claude else 0)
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


# ------------------------------------------------------------------------------- proof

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


def kept(p: Proc, table: dict[int, Proc]) -> bool:
    """Not ours to stop, even with proof: it, or something it was started from, is the owner's
    to use. A terminal inside an editor that a session opened still carries the session's marks."""
    for _ in range(64):
        app = p.line.startswith(APPS) and ".app/" in p.line and "--headless" not in p.line
        if p.tty not in ("?", "??", "-") or app or name(p) in DAEMONS or DAEMON_LINE.search(p.line) \
                or "leftovers.py" in p.line:
            return True
        if p.parent not in table:
            return False
        p = table[p.parent]
    return True


def owned(table: dict[int, Proc], books: list[dict]) -> dict[int, Owned]:
    """Every process some session provably started."""
    out = {p.pid: Owned(p.claude, p.session, None) for p in table.values() if p.session}
    for book in books:
        groups = {}
        for pid, rec in (book.get("procs") or {}).items():
            p = table.get(int(pid))
            if p and same(p.start, rec.get("start")) and p.claude in (0, book["claude"]):
                out[p.pid] = Owned(book["claude"], book.get("session") or "", rec.get("agent"))
                if p.group == rec.get("group"):
                    groups[p.group] = out[p.pid]
        # While a recorded member lives, its group number cannot belong to anybody else.
        for p in table.values():
            if p.group in groups and str(p.pid) not in (book.get("procs") or {}) and p.claude in (0, book["claude"]):
                out[p.pid] = groups[p.group]
    todo = list(out)
    while todo:
        parent = todo.pop()
        for p in table.values():
            if p.parent == parent and p.pid not in out:
                out[p.pid] = out[parent]
                todo.append(p.pid)
    only = os.environ.get("FLEET_ONLY_SESSIONS")     # the tests', so that they never see this machine's own
    return {pid: o for pid, o in out.items() if pid != os.getpid() and not kept(table[pid], table)
            and (only is None or o.session in only.split(","))}


def claude_home() -> Path:
    return Path(os.environ.get("CLAUDE_CONFIG_DIR") or Path.home() / ".claude")


def still_open(o: Owned, started: float, table: dict[int, Proc]) -> bool:
    """Whether the session that started a process at `started` is still there: its Claude Code
    process, or another one that carried it on (a background session). Unsure means yes."""
    p = table.get(o.claude)
    if p and p.start <= started + SLACK:
        return True
    for folder, key in ((claude_home() / "sessions", "sessionId"), (common.state_dir() / "sessions", "session_id")):
        for path in folder.glob("*.json") if folder.is_dir() else []:
            rec = common.read_json(path)
            if isinstance(rec, dict) and rec.get(key) == o.session and rec.get("pid") in table:
                return True
    for path in (claude_home() / "jobs").glob("*/state.json"):
        rec = common.read_json(path)
        if not isinstance(rec, dict) or o.session in (rec.get("sessionId"), rec.get("resumeSessionId")):
            return True
    return False


def leftovers(table: dict[int, Proc] | None = None) -> list[Proc]:
    """What sessions that are over left running."""
    table = table or processes()
    return sorted((table[pid] for pid, o in owned(table, ledgers()).items()
                   if not still_open(o, table[pid].start, table)), key=lambda p: p.start)


MOST = 40                     # more than this at once means a rule is wrong, not that much was left
PLATFORM = ("/System/", "/usr/", "/bin/", "/sbin/", "/Library/")


def system_jobs() -> set[int] | None:
    """Processes macOS's own launchd runs as services, or None when it cannot say."""
    if sys.platform != "darwin":
        return set()
    try:
        r = subprocess.run(["launchctl", "list"], capture_output=True, text=True, timeout=3)
    except (OSError, subprocess.TimeoutExpired):
        return None
    pids = {int(l.split()[0]) for l in r.stdout.splitlines() if l.split()[:1] and l.split()[0].isdigit()}
    return pids if r.returncode == 0 and pids else None


def may_stop(targets: list[Proc]) -> list[Proc]:
    """The last check before any signal. It shares nothing with the proof above, so one wrong
    rule there cannot reach the rest of the machine (on December 22, 2026, a test that broke the
    proof on purpose stopped 247 of this Mac's own services)."""
    jobs = system_jobs()
    if jobs is None or len(targets) > MOST:
        common.log_error("leftovers", f"stopped nothing: {len(targets)} processes named, and "
                         + ("launchd did not answer" if jobs is None else f"the most at once is {MOST}"))
        return []
    recorded = {int(pid): r.get("start") for book in ledgers() for pid, r in (book.get("procs") or {}).items()}
    out, passed, size = [], set(), -1
    while size != len(passed):               # again, until no child is added to a parent that passed
        size = len(passed)
        for p in targets:
            # Not Apple's own programs, unless a session's command was seen to leave them.
            ours = p.parent in passed or (p.pid in recorded and same(p.start, recorded[p.pid]))
            if p.pid > 1 and p.pid not in jobs and p.pid not in passed and (
                    ours or p.session or not p.line.startswith(PLATFORM)):
                passed.add(p.pid)
                out.append(p)
    listed = os.environ.get("FLEET_MAY_STOP")            # the tests' own processes, and no others
    if listed is not None:
        allowed = set(Path(listed).read_text().split()) if Path(listed).is_file() else set()
        out = [p for p in out if str(p.pid) in allowed]
    return out


def stop(targets: list[Proc]) -> list[Proc]:
    """Ask each to stop, then make it. Each is checked again right before each signal.
    Returns the ones still running."""
    named, targets = targets, may_stop(targets)
    held = [p for p in named if p not in targets]
    for sig, patience in ((signal.SIGTERM, 3.0), (signal.SIGKILL, 1.0)):
        end = time.time() + patience
        table = processes()
        targets = [p for p in targets if p.pid in table and same(table[p.pid].start, p.start)]
        for p in targets:
            try:
                os.kill(p.pid, sig)
            except OSError:
                pass
        while targets and time.time() < end:
            time.sleep(0.1)
            targets = [p for p in targets if common.pid_alive(p.pid)]
    return held + targets


# ------------------------------------------------------------------------------- hooks

def on_start(data: dict) -> None:
    """Each Bash shell of this session makes an empty file named by its process number."""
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
        common.write_json(ledger_path(claude), {
            **({} if fresh else old), "claude": claude, "claude_start": now.start if now else None,
            "session": data.get("session_id") or ""})
    env_file = os.environ.get("CLAUDE_ENV_FILE")
    if env_file:
        with open(env_file, "a") as f:
            f.write(f'{{ printf "" >> {shlex.quote(str(shells))}/"$$"; }} 2>/dev/null || true\n')


def forget(claude: int) -> None:
    shells = ledger_dir() / f"{claude}.shells"
    for path in shells.glob("*") if shells.is_dir() else []:
        path.unlink(missing_ok=True)
    if shells.is_dir():
        shells.rmdir()
    ledger_path(claude).unlink(missing_ok=True)


def on_ran(data: dict) -> None:
    claude = common.session_pid()
    response = data.get("tool_response") if isinstance(data.get("tool_response"), dict) else {}
    task, agent = response.get("backgroundTaskId"), data.get("agent_id")
    shells = ledger_dir() / f"{claude}.shells"
    noted = {int(p.name): p for p in shells.glob("*") if p.name.isdigit()} if shells.is_dir() else {}
    if not noted and not task:
        return
    table = processes()
    with common.locked("started"):
        book = common.read_json(ledger_path(claude))
        if not isinstance(book, dict):
            return
        procs = {pid: r for pid, r in (book.get("procs") or {}).items()
                 if int(pid) in table and same(table[int(pid)].start, r.get("start"))}
        # This command's shell is gone unless it is a background task; one that is still
        # there otherwise belongs to a command running beside this one, and waits its turn.
        mine = [g for g in noted if (g in table) == bool(task)]
        for g in mine:
            for p in table.values():
                if p.group == g and p.claude in (0, claude):
                    # Two commands that ended together cannot be told apart: then no agent is named.
                    procs[str(p.pid)] = {"start": p.start, "group": g, "agent": agent if len(mine) == 1 else None,
                                         "task": task if len(mine) == 1 else None}
            noted[g].unlink(missing_ok=True)
        tasks = book.get("tasks") or {}
        if task:
            tasks[task] = {**tasks.get(task, {}), "agent": agent, "since": time.time()}
        common.write_json(ledger_path(claude), {**book, "procs": procs, "tasks": tasks})


WAITING = ("Never wait idle. Give every wait a deadline (`timeout`, a counted loop, `gh event listen --timeout`). If the result "
           "is not in by then, stop what you started and hand back what you have, with a line that begins \"pending:\" and "
           "says what is missing and how to check it. Stop every server, browser, and loop you started before you report.")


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
    loose = [table[pid] for pid, o in owned(table, [book]).items() if o.agent == agent and o.claude == claude
             and not in_task(table[pid], book, table, running)]
    if not tasks and not loose:
        return
    if not data.get("stop_hook_active"):
        lines = [f"- background task {t['id']}: {t.get('description') or t.get('command') or ''}"[:160] for t in tasks]
        lines += [f"- process {p.pid}: {label(p)}" for p in loose[:8]]
        print(json.dumps({"decision": "block", "reason": (
            "Fleet: you are finishing with these still running:\n" + "\n".join(lines) +
            "\nStop what you no longer need (TaskStop for a task, `kill` for a process). Do not sit waiting for a result that "
            "may never come: hand back what you have and say what is \"pending:\". If a task has a deadline and you need its "
            "result, finish your turn again and you will be told when it ends. Processes that are not tasks are stopped "
            "when you finish.")}))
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
    subprocess.Popen([sys.executable, str(Path(__file__).resolve()), "--reap", str(common.session_pid())],
                     stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, start_new_session=True)


def reap(claude: int) -> None:
    end = time.time() + EXIT_WAIT
    while common.pid_alive(claude):
        if time.time() > end:
            return                           # it did not exit; the next brief lists what is left
        time.sleep(0.25)
    time.sleep(SETTLE)                       # a session moved to the background is picked up by another process
    if common.guards_off():
        return
    table = processes()
    mine = owned(table, ledgers())
    left = stop([p for p in leftovers(table) if mine[p.pid].claude == claude])
    if left:
        common.log_error("leftovers", f"{len(left)} process(es) of an ended session would not stop: {label(left[0])}")
    elif claude not in table:
        forget(claude)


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
    left = {p.pid for p in stop(old)} if act else set()
    verb = "Stopped" if act else "Would stop"
    for p in old:
        said = "Could not stop" if p.pid in left else verb
        lines.append(f"{said} {label(p)} (process {p.pid}, running since "
                     f"{time.strftime('%b %d %I:%M %p', time.localtime(p.start))}), left by an ended session.")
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
    return "\n".join(lines) or "Nothing left over: no processes of ended sessions and no temporary worktrees."


def brief_line() -> str:
    found = leftovers()
    if not found:
        return ""
    names = ", ".join(dict.fromkeys(label(p) for p in found))
    names = names if len(names) <= 130 else names[:127] + "..."
    return (f"Left running by ended sessions: {len(found)} ({names}), the oldest since "
            f"{time.strftime('%b %d', time.localtime(found[0].start))}. /fleet:cleanup stops them.")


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
