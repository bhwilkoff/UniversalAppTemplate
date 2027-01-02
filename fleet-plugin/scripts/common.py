"""Shared by every script in the fleet plugin. Standard library only, no network.

State lives under ~/.humanshaped/fleet (FLEET_STATE_DIR overrides it, for tests).
A guard built on run_guard() can add context or deny; if it crashes it exits 0,
logs one line, and the next session brief reports it.
"""
from __future__ import annotations

import contextlib
import json
import os
import re
import subprocess
import sys
import time
from pathlib import Path


def state_dir() -> Path:
    return Path(os.environ.get("FLEET_STATE_DIR") or Path.home() / ".humanshaped" / "fleet")


def claude_dir() -> Path:
    """Where Claude Code keeps a person's own agents and plugins."""
    return Path(os.environ.get("CLAUDE_CONFIG_DIR") or Path.home() / ".claude")


def version_key(version) -> tuple:
    return tuple(int(n) for n in re.findall(r"\d+", str(version)))


def newest_root(own: Path) -> Path:
    """The newest installed copy of the plugin that `own` is a copy of: a session keeps the
    hooks it loaded, and this is how they reach what was installed since. `own` itself when it
    is not in the plugin cache (.../plugins/cache/<marketplace>/<plugin>/<version>), or
    nothing there is newer."""
    own = Path(own).resolve()
    if len(own.parents) < 4 or own.parents[2].name != "cache":
        return own
    plugin, market = own.parent.name, own.parents[1].name
    installed = read_json(claude_dir() / "plugins" / "installed_plugins.json", {}) or {}
    best = own
    for install in (installed.get("plugins") or {}).get(f"{plugin}@{market}") or []:
        path = Path(str(install.get("installPath") or "/")).resolve()
        if path.parent == own.parent and (path / "scripts").is_dir() and version_key(path.name) > version_key(best.name):
            best = path
    return best


def lease_dir() -> Path:
    return Path(os.environ.get("DEVICE_LEASE_DIR") or Path.home() / ".device-lease")


def read_json(path, default=None):
    try:
        return json.loads(Path(path).read_text())
    except (OSError, ValueError):
        return default


def write_json(path, data) -> None:
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_name(f"{path.name}.{os.getpid()}.tmp")
    tmp.write_text(json.dumps(data))
    os.replace(tmp, path)


# A config that exists but cannot be read keeps the strict rules of the machine it is on.
STRICT = {"simulators": "never", "browser_sound": "muted", "mac_focus": "never"}


def guards_off() -> bool:
    """The owner's kill switch: while this file exists every fleet guard allows."""
    return (state_dir() / "guards-off").exists()


SWITCH = ("The owner can turn every fleet guard off with `touch ~/.humanshaped/fleet/guards-off` in their "
          "own terminal, and back on by removing that file.")


def config() -> dict:
    """~/.humanshaped/fleet/config.json: this machine's facts. Absent means none
    of the machine rules apply. Broken is logged and read as the strict rules with
    default limits, never as no rules."""
    path = state_dir() / "config.json"
    if not path.exists():
        return {}
    try:
        data = json.loads(path.read_text())
        if not isinstance(data, dict):
            raise ValueError("it is not an object")
    except (OSError, ValueError) as err:
        log_error("config.json", f"unreadable, strict rules and default limits apply: {err}")
        return dict(STRICT)
    return data


def bench(cwd: str = "") -> list:
    """[(name, entry)] from the machine's bench (~/.device-bench.json) and from the
    repository's tools/bench.json above `cwd` (both in tools/bench.py's format). Both
    count: a repository's file never hides a device the machine knows."""
    paths = [Path(os.environ.get("DEVICE_BENCH") or Path.home() / ".device-bench.json")]
    here = Path(cwd or ".")
    paths += [p / "tools" / "bench.json" for p in (here, *here.parents) if (p / "tools" / "bench.json").is_file()][:1]
    out = []
    for path in paths:
        if not path.is_file():
            continue
        try:
            data = json.loads(path.read_text())
            out += [(k, v) for k, v in data.get("devices", data).items() if isinstance(v, dict)]
        except (OSError, ValueError, AttributeError) as err:
            log_error("bench", f"{path.name} unreadable: {err}")
    return out


def identifiers(entry: dict) -> list:
    """(identifier, whether it is only the start of one)."""
    out = [(str(entry[k]), False) for k in ("udid", "serial", "address", "pyatv_id") if entry.get(k)]
    out += [(str(x), False) for x in entry.get("identifiers") or []]
    starts = [entry.get("mdns_prefix"), *(entry.get("identifier_prefixes") or [])]
    out += [(str(x), True) for x in starts if x]
    return [(i, p) for i, p in out if len(i) >= 7]


def device_groups(cwd: str = "") -> list:
    """One record per physical device. Rows are the same device when they share a
    lease name, an alias, or an identifier, whichever file they come from."""
    groups: list = []
    rows = bench(cwd)
    for name, entry in rows:
        g = {"names": {name, entry.get("lease") or name, *(entry.get("aliases") or [])},
             "ids": set(identifiers(entry)), "entries": [entry]}
        g["names"] |= {{"atv": "appletv", "appletv": "atv"}.get(n, n) for n in g["names"]}
        for other in [o for o in groups if o["names"] & g["names"] or o["ids"] & g["ids"]]:
            groups.remove(other)
            g = {"names": g["names"] | other["names"], "ids": g["ids"] | other["ids"],
                 "entries": other["entries"] + g["entries"]}
        g["name"] = next((n for n, _ in rows if n in g["names"]), name)
        groups.append(g)
    for g in groups:
        g["never"] = any(is_never(e) for e in g["entries"])
        g["app_only"] = any(e.get("use") == "app-only" for e in g["entries"])
        g["apps"] = [a for e in g["entries"] for a in e.get("apps") or []]
        g["platforms"] = {e.get("platform") for e in g["entries"]}
        g["called"] = {str(x).lower() for x in g["names"]} | {
            str(x).lower() for e in g["entries"] for x in [*(e.get("names") or []), e.get("model")] if x}
    return groups


def is_never(entry: dict) -> bool:
    return bool(entry.get("never")) or entry.get("role") == "owner-personal-never-touch"


def log_error(where: str, message: str) -> None:
    with contextlib.suppress(OSError):
        state_dir().mkdir(parents=True, exist_ok=True)
        line = f"{int(time.time())}\t{where}\t{' '.join(str(message).split())[:300]}\n"
        with open(state_dir() / "guard-errors.log", "a") as f:
            f.write(line)


HOOK: dict = {}     # this run's hook input, for the record of a refusal


def rule_of(reason: str) -> str:
    """A refusal's rule: its first clause, without anything quoted from a command or a prompt."""
    plain = re.sub(r"`[^`]*`|\"[^\"]*\"|'[^']*'|\S*/\S*", "", reason)
    return " ".join(re.sub(r"\d+", "N", re.split(r"[.:;(\n]", plain)[0]).split())[:60]


def note_denial(reason: str, rule: str) -> None:
    try:
        said = re.search(r"Blocked by the fleet ([\w ]+?) guard: ", reason)
        guard = f"{said[1]} guard" if said else Path(sys.argv[0]).stem
        state_dir().mkdir(parents=True, exist_ok=True)
        with open(state_dir() / "denials.jsonl", "a") as f:
            f.write(json.dumps({"guard": guard, "rule": rule or rule_of(reason[said.end():] if said else reason),
                                "session": HOOK.get("session_id"), "agent_type": HOOK.get("agent_type"),
                                "at": time.time()}) + "\n")
    except OSError as err:
        log_error("denials", str(err))


def note_doubt(guard: str, rule: str) -> None:
    """Something a guard let through because it could not tell. models.py report counts these."""
    try:
        state_dir().mkdir(parents=True, exist_ok=True)
        with open(state_dir() / "doubts.jsonl", "a") as f:
            f.write(json.dumps({"guard": guard, "rule": rule, "session": HOOK.get("session_id"),
                                "agent_type": HOOK.get("agent_type"), "at": time.time()}) + "\n")
    except OSError as err:
        log_error("doubts", str(err))


def deny(reason: str, rule: str = "") -> None:
    note_denial(reason, rule)
    print(json.dumps({"hookSpecificOutput": {
        "hookEventName": "PreToolUse", "permissionDecision": "deny",
        "permissionDecisionReason": reason}}))


def add_context(text: str) -> None:
    print(json.dumps({"hookSpecificOutput": {
        "hookEventName": "PreToolUse", "additionalContext": text}}))


# The events whose input names the model (hooks reference; SessionStart's mostly does not).
MODEL_EVENTS = {"PreToolUse", "PostToolUse", "PostToolUseFailure", "PermissionRequest", "Stop"}


def note_model(data: dict) -> None:
    """Keep the session's model in the registry, for the model guard's Fable count."""
    model, sid = data.get("model"), re.sub(r"[^A-Za-z0-9_-]", "", str(data.get("session_id") or ""))
    if not model or not sid or data.get("agent_id") or data.get("hook_event_name") not in MODEL_EVENTS:
        return
    path = state_dir() / "sessions" / f"{sid}.json"
    record = read_json(path)
    if isinstance(record, dict) and record.get("model") == model:
        return
    if not isinstance(record, dict):
        pid = session_pid()
        record = {"session_id": sid, "folder": data.get("cwd") or "", "pid": pid, "started": time.time(),
                  "proc_start": processes_started([pid]).get(pid, ("", ""))[0]}
    write_json(path, {**record, "model": model})


def processes_started(pids: list) -> dict:
    """{pid: (start time in UTC as `ps` writes it, command name)}; empty when ps does not say."""
    out = {}
    try:
        text = subprocess.run(["ps", "-o", "pid=,lstart=,comm=", "-p", ",".join(str(p) for p in pids)],
                              capture_output=True, text=True, timeout=0.5,
                              env={**os.environ, "TZ": "UTC", "LC_ALL": "C"}).stdout
        for line in text.splitlines():
            parts = line.split(None, 6)
            if len(parts) == 7:
                out[int(parts[0])] = (" ".join(parts[1:6]), os.path.basename(parts[6]))
    except (OSError, ValueError, subprocess.TimeoutExpired):
        pass
    return out


def record_alive(record: dict) -> bool:
    """Whether a registry entry's process is still the one that wrote it."""
    pid = record.get("pid")
    if not pid_alive(pid):
        return False
    then = record.get("proc_start")
    now = processes_started([pid]).get(int(pid), ("", ""))[0] if then else ""
    return not now or now == then


def claude_sessions() -> list:
    """The live sessions Claude Code itself records (~/.claude/sessions/<pid>.json), which
    include those started before this plugin was installed. Read only, and only the .json
    files: the others beside them are keys. Unsure whether one is live means it is."""
    folder = Path(os.environ.get("CLAUDE_CONFIG_DIR") or Path.home() / ".claude") / "sessions"
    found = []
    for path in folder.glob("*.json") if folder.is_dir() else []:
        rec = read_json(path)
        for _ in range(3):              # it may be being written this instant
            if isinstance(rec, dict):
                break
            time.sleep(0.02)
            rec = read_json(path)
        if not isinstance(rec, dict):   # unreadable: the file is named for its process
            rec = {"pid": int(path.stem), "unreadable": True} if path.stem.isdigit() else {}
        if isinstance(rec.get("pid"), int) and pid_alive(rec["pid"]):
            found.append(rec)
    if not found:
        return []
    started = processes_started([r["pid"] for r in found])
    live = []
    for r in found:
        lstart, name = started.get(r["pid"], ("", ""))
        if r.get("unreadable") and name not in ("", "claude"):
            continue
        # procStart is `ps -o lstart=` in UTC; a different one means the number was reused
        if lstart and r.get("procStart") and " ".join(str(r["procStart"]).split()) != lstart and name != "claude":
            continue
        at = r.get("startedAt")
        live.append({"session_id": r.get("sessionId"), "pid": r["pid"], "folder": str(r.get("cwd") or ""),
                     "started": at / 1000 if isinstance(at, (int, float)) else 0,
                     "unreadable": bool(r.get("unreadable"))})
    return live


FELL = 70     # a guard under run.py that raised, so that the loaded copy's is asked


def model_rules() -> dict:
    """models.json: this copy's, or the loaded copy's when this one cannot be read, which is logged."""
    for root in (Path(__file__).resolve().parent.parent, os.environ.get("FLEET_LOADED_ROOT")):
        if not root:
            continue
        try:
            rules = json.loads((Path(root) / "models.json").read_text())
            if isinstance(rules, dict) and rules.get("job_agents"):
                return rules
            log_error("models.json", f"{root}: it names no job_agents")
        except (OSError, ValueError) as err:
            log_error("models.json", f"{root}: {err}")
    return {}


def run_guard(name: str, main) -> None:
    """Run main(input). Never exits non-zero, so a broken guard never stops work."""
    try:
        data = json.load(sys.stdin)
        if not isinstance(data, dict):
            raise ValueError("hook input is not an object")
        HOOK.clear()
        HOOK.update(data)
        try:
            note_model(data)
        except Exception as err:  # noqa: BLE001  a full disk must not switch the guard off
            log_error(name, f"model not recorded: {err}")
        main(data)
    except Exception as err:  # noqa: BLE001
        log_error(name, f"{type(err).__name__}: {err}")
        if os.environ.get("FLEET_FALLBACK"):     # run.py then asks the loaded copy
            sys.exit(FELL)
    sys.exit(0)


def pid_alive(pid) -> bool:
    try:
        os.kill(int(pid), 0)
    except ProcessLookupError:
        return False
    except (PermissionError, OSError):
        return True
    except (TypeError, ValueError):
        return False
    return True


def process_table(timeout: float = 2) -> dict:
    """{pid: (parent pid, command name)}."""
    out = subprocess.run(["ps", "-axo", "pid=,ppid=,comm="], capture_output=True, text=True, timeout=timeout).stdout
    table = {}
    for line in out.splitlines():
        parts = line.split(None, 2)
        if len(parts) == 3:
            table[int(parts[0])] = (int(parts[1]), parts[2])
    return table


def session_pid() -> int:
    """The Claude Code process this script runs under."""
    for var in ("FLEET_SESSION_PID", "CLAUDE_PID"):
        if (os.environ.get(var) or "").isdigit():
            return int(os.environ[var])
    try:
        table, pid = process_table(1), os.getppid()
    except subprocess.TimeoutExpired:
        return os.getppid()
    while pid in table:
        parent, name = table[pid]
        if os.path.basename(name) == "claude":
            return pid
        pid = parent
    return os.getppid()


def descends_from(pid, ancestor) -> bool:
    try:
        pid, ancestor = int(pid), int(ancestor)
    except (TypeError, ValueError):
        return False
    if pid == ancestor:
        return True
    table = process_table()
    for _ in range(64):
        if pid not in table:
            return False
        pid = table[pid][0]
        if pid == ancestor:
            return True
    return False


def devlease():
    """The lease rules, one copy for the plugin and the repositories (tools/devlease.py)."""
    from mac import devlease as module
    module.DIR = lease_dir()
    return module


def live_lease(name: str) -> dict | None:
    """The lease on a device, or None when free, expired, or its holder is gone."""
    if not (lease_dir() / f"{name}.json").is_file():
        return None
    try:
        return devlease().read(name)
    except (AttributeError, TypeError, ValueError):     # not a lease
        return None


@contextlib.contextmanager
def locked(name: str):
    """One writer at a time: parallel tool calls run their hooks in parallel."""
    import fcntl
    state_dir().mkdir(parents=True, exist_ok=True)
    with open(state_dir() / f".{name}.lock", "w") as f:
        fcntl.flock(f, fcntl.LOCK_EX)
        try:
            yield
        finally:
            fcntl.flock(f, fcntl.LOCK_UN)
