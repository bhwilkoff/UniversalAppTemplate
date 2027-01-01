#!/usr/bin/env python3
"""The session brief: what this checkout is, who else is here, and what is next.

SessionStart prints it (plain stdout becomes context), inside 4 seconds: register
the session, fetch if the last fetch is older than 5 minutes (3 seconds at most),
fast-forward a clean checkout of the default branch, and print at most 40 lines and
2,500 characters (8 lines after a compaction). --end removes the registry entry,
--model records a model switch, --refresh fetches again whatever the age.

The next-work lines come from kit/tools/live.py, the one reader of state files,
run on the fleet checkout named in ~/.humanshaped/fleet/config.json: a folder
with a fleet.json. Without one the brief prints the state file's current-state
section and nothing about a fleet.
"""
from __future__ import annotations

import datetime as dt
import hashlib
import json
import os
import re
import signal
import subprocess
import sys
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import common  # noqa: E402
import models  # noqa: E402

BUDGET, FETCH_LIMIT, FETCH_AGE = 4.0, 3.0, 300
MAX_LINES, COMPACT_LINES, MAX_CHARS = 40, 8, 2500
LIVE = Path(__file__).resolve().parent.parent / "kit" / "tools" / "live.py"
STATE_FILES = ("SCRATCHPAD.md", "AUTONOMOUS_PROGRESS.md")
TEMPLATE = "bhwilkoff/universalapptemplate"


JOB_LINE = ("A builder's or general agent's brief has one line: `Job: build, from <where it was decided>`, `Job: fix, "
            "tried none|<commits>`, `Job: mechanical, <what>`, or `Job: research, <question>`.")


def clock(t: float, now: float | None = None) -> str:
    when = dt.datetime.fromtimestamp(t)        # this machine's own time zone
    text = when.strftime("%I:%M %p").lstrip("0")
    return text if when.date() == dt.datetime.fromtimestamp(now or time.time()).date() \
        else f"{when.strftime('%a %b')} {when.day}, {text}"


DEADLINE = [float("inf")]     # one clock for the whole brief (time.monotonic)


def left() -> float:
    return DEADLINE[0] - time.monotonic()


def run(args, timeout: float, cwd=None, env=None, text: str | None = None) -> str | None:
    """Standard output, or None when it failed or there was no time: never a guess.
    At the limit the whole process group is asked to stop and then killed, so no
    helper outlives the hook."""
    timeout = min(timeout, left())
    if timeout <= 0.02:
        return None
    try:
        p = subprocess.Popen(args, cwd=cwd, env=env, stdout=subprocess.PIPE,
                             stdin=subprocess.DEVNULL if text is None else subprocess.PIPE,
                             stderr=subprocess.DEVNULL, text=True, errors="replace", start_new_session=True)
    except OSError:
        return None
    try:
        out, _ = p.communicate(text, timeout=timeout)
    except subprocess.TimeoutExpired:
        # TERM lets git remove its lock files; KILL then takes whatever ignored it.
        for sig, grace in ((signal.SIGTERM, 0.2), (signal.SIGKILL, 0.2)):
            try:
                os.killpg(p.pid, sig)
                p.communicate(timeout=grace)
            except (subprocess.TimeoutExpired, OSError):
                pass
        return None
    return out if p.returncode == 0 else None


def git(root, *args, timeout: float = 2.0, text: str | None = None) -> str | None:
    # No background maintenance: nothing git starts may outlive the brief. No lazy fetch:
    # only fetch() uses the network, and reading a partial clone must not.
    return run(["git", "-C", str(root), "-c", "gc.auto=0", "-c", "maintenance.auto=false", *args], timeout,
               env={**os.environ, "GIT_NO_LAZY_FETCH": "1"}, text=text)


# ------------------------------------------------------------ the fast-forward

def cannot_move(root: Path, target: str) -> str | None:
    """Why this update might not run straight through once started, or None. Everything
    that could stop it half way is looked for here, before the first file changes."""
    slow = "too little time to do it safely; `git merge --ff-only` by hand"
    raw = git(root, "diff-tree", "-r", "--raw", "-z", "--no-abbrev", "--no-renames", "HEAD", target)
    if raw is None:
        return slow
    fields = raw.split("\0")
    rows = list(zip(fields[::2], fields[1::2]))      # ":oldmode newmode oldid newid status", path
    if len(rows) > 500:
        return slow
    blobs = [r[0].split()[3] for r in rows if r[0].split()[1] not in ("000000", "160000")]
    have = git(root, "cat-file", "--batch-check", text="".join(b + "\n" for b in blobs)) if blobs else ""
    if have is None:
        return slow
    if any(l.endswith(" missing") for l in have.splitlines()):
        return "this partial clone does not have the new files yet; `git merge --ff-only` by hand"
    # A smudge filter (Git LFS) runs a program for each file, and may download it.
    paths = "".join(r[1] + "\0" for r in rows)
    for source in ([], ["--source", target]):        # the rules now, and the ones arriving
        found = git(root, "check-attr", "-z", "--stdin", *source, "filter", text=paths)
        if found is None:
            return slow
        if set(found.split("\0")[2::3]) - {"unspecified", "unset"}:
            return "it changes files that go through a filter such as Git LFS; `git merge --ff-only` by hand"
    return slow if left() < 1.5 else None


def fast_forward(root: Path, target: str) -> tuple[bool | None, int]:
    """(moved, git's process number). None: still running when the time was up. A merge
    is never signalled: stopped half way it leaves some files new and some old. It has its
    own process group and holds none of our pipes, so it also outlives the hook."""
    try:
        # Hooks are off: nothing just fetched runs merely because a session opened.
        p = subprocess.Popen(["git", "-C", str(root), "-c", "gc.auto=0", "-c", "maintenance.auto=false",
                              "-c", "core.hooksPath=/dev/null", "-c", "submodule.recurse=false",
                              "merge", "--ff-only", "-q", target],
                             env={**os.environ, "GIT_NO_LAZY_FETCH": "1", "GIT_TERMINAL_PROMPT": "0"},
                             stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
                             start_new_session=True)
    except OSError:
        return False, 0
    try:
        return p.wait(timeout=max(left() - 0.5, 0.1)) == 0, p.pid
    except subprocess.TimeoutExpired:
        p.returncode = 0            # ours no longer; keeps Popen from warning about it
        return None, p.pid


# ------------------------------------------------------------------- registry

def sessions_dir() -> Path:
    return common.state_dir() / "sessions"


def record_path(session_id: str) -> Path:
    return sessions_dir() / (re.sub(r"[^A-Za-z0-9_-]", "", session_id or "") or "unknown")


def live_sessions(but: str) -> list[dict]:
    """Every other live session: the plugin's registry, then Claude Code's own records."""
    out = []
    for path in sessions_dir().glob("*.json") if sessions_dir().is_dir() else []:
        rec = common.read_json(path)
        if not isinstance(rec, dict) or not common.record_alive(rec):
            path.unlink(missing_ok=True)
        elif rec.get("session_id") != but:
            out.append(rec)
    for rec in out:
        if not rec.get("root"):
            rec["root"] = root_of(rec.get("folder"))
    # Claude Code's record is dropped only when the registry already puts that session in the
    # same folder: the two can differ, and either one in this folder holds its files still.
    known = {(who, r["root"]) for r in out for who in (r.get("session_id"), r.get("pid"))}
    mine = common.session_pid()
    for rec in common.claude_sessions():
        if (but and rec["session_id"] == but) or rec["pid"] == mine:
            continue
        rec["root"] = root_of(rec["folder"])
        if not {(rec["session_id"], rec["root"]), (rec["pid"], rec["root"])} & known:
            out.append(rec)
    return sorted(out, key=lambda r: r.get("started", 0))


def root_of(folder: str | None) -> str:
    """The checkout a folder is in, found without git, so that no slow git can hide a
    session in this folder."""
    if not folder:
        return ""
    start = Path(os.path.realpath(folder))
    return str(next((p for p in (start, *start.parents) if (p / ".git").exists()), ""))


def describe(others: list[dict]) -> None:
    """Repository and branch of the sessions the registry did not describe, all inside
    one short limit: a label is never worth the fetch."""
    end, seen = time.monotonic() + 0.4, {}
    for rec in others:
        root = rec.get("root")
        if not root or "repo" in rec:
            continue
        if root not in seen:
            seen[root] = {"repo": slug(git(root, "config", "--get", "remote.origin.url",
                                           timeout=max(end - time.monotonic(), 0)) or ""),
                          "branch": (git(root, "branch", "--show-current",
                                         timeout=max(end - time.monotonic(), 0)) or "").strip()}
        rec.update(seen[root])


# ------------------------------------------------------------------- checkout

def slug(url: str) -> str:
    m = re.search(r"github\.com[:/]+([^/]+/[^/]+?)(?:\.git)?/?$", url.strip())
    return m[1] if m else ""


def fetch(root: Path, force: bool) -> tuple[bool, float | None]:
    """(whether the refs are as of the last fetch that worked and it is recent, its time)."""
    common_dir = (git(root, "rev-parse", "--path-format=absolute", "--git-common-dir") or "").strip()
    mark = common.state_dir() / "fetched" / (hashlib.sha1(common_dir.encode()).hexdigest()[:16] + ".json")
    last = (common.read_json(mark, {}) or {}).get("at")
    head = Path(common_dir) / "FETCH_HEAD"
    if head.is_file() and head.stat().st_size:      # a failed fetch leaves it empty
        last = max(last or 0, head.stat().st_mtime)
    if not force and last and time.time() - last < FETCH_AGE:
        return True, last
    env = {**os.environ, "GIT_TERMINAL_PROMPT": "0", "GIT_ASKPASS": "true",
           "GIT_SSH_COMMAND": "ssh -o BatchMode=yes -o ConnectTimeout=3"}
    limit = min(FETCH_LIMIT, left() - 1.0)          # leave time to say what was found
    if run(["git", "-C", str(root), "-c", "gc.auto=0", "-c", "maintenance.auto=false", "fetch", "--quiet",
            "origin"], limit, env=env) is None:
        return False, last
    common.write_json(mark, {"at": time.time()})
    return True, time.time()


def checkout(cwd: str, force: bool, app_branches, may_move: str | None) -> dict | None:
    """Fetch, fast-forward when safe, and describe the checkout. `may_move` is None
    when it may be moved, else why not. What git did not answer stays unknown, and
    nothing moves on an unknown."""
    top = git(cwd, "rev-parse", "--show-toplevel")
    if not top:
        return None
    root = Path(top.strip())
    url = git(root, "config", "--get", "remote.origin.url")
    branch = git(root, "branch", "--show-current")
    c = {"root": root, "repo": slug(url or ""), "name": root.name, "branch": (branch or "").strip(),
         "online": True, "fetched": None, "moved": 0, "ahead": None, "behind": None, "base": None,
         "origin": bool(url), "uncommitted": None, "changed": None, "why": may_move, "cut": False,
         "updating": 0}
    if url:
        c["online"], c["fetched"] = fetch(root, force)
    head = git(root, "symbolic-ref", "--short", "refs/remotes/origin/HEAD")
    default = head.strip().split("/", 1)[1] if head else next(
        (b for b in ("main", "master") if git(root, "rev-parse", "--verify", "-q", f"origin/{b}")), "main")
    # An app may live on a branch of its own (fleet.json), and that branch is its default.
    base = c["branch"] if c["branch"] in app_branches(c["repo"]) else default
    if git(root, "rev-parse", "--verify", "-q", f"origin/{base}") is not None:
        c["base"] = base
    status = git(root, "status", "--porcelain")
    if status is not None:
        rows = [l for l in status.splitlines() if l]
        c["uncommitted"], c["changed"] = len(rows), any(not l.startswith("??") for l in rows)
    if c["base"]:
        counts = git(root, "rev-list", "--left-right", "--count", f"HEAD...origin/{base}")
        if counts:
            c["ahead"], c["behind"] = (int(x) for x in counts.split())
    on_base = branch is not None and c["base"] is not None and c["branch"] == c["base"]
    if c["why"] is None and on_base and c["changed"] is False and c["ahead"] == 0 and c["behind"]:
        c["why"] = cannot_move(root, f"origin/{base}")
        if c["why"] is None:
            moved, pid = fast_forward(root, f"origin/{base}")
            if moved:
                c["moved"], c["behind"] = c["behind"], 0
            elif moved is None:
                c["updating"] = pid
            else:
                c["cut"] = True
    current = on_base and c["changed"] is False and c["behind"] == 0
    c["ref"] = "HEAD" if current or not c["base"] else f"origin/{c['base']}"
    return c


def checkout_lines(c: dict) -> list[str]:
    bits = [c["repo"] or c["name"], f"branch {c['branch'] or '(unknown or detached)'}"]
    where = [f"ahead {c['ahead']}"] if c["ahead"] else []
    where += [f"behind {c['base']} by {c['behind']}"] if c["behind"] else []
    known = c["behind"] is not None
    bits.append(", ".join(where) or ("up to date" if known else "ahead/behind not read" if c["base"]
                                     else "no remote branch"))
    bits.append("changes not read" if c["uncommitted"] is None else f"{c['uncommitted']} uncommitted")
    if c["origin"] and c["online"] and c["fetched"]:
        bits.append(f"fetched {clock(c['fetched'])}")
    lines = [" · ".join(bits)]
    if not c["origin"]:
        lines.append("No origin remote: local state only.")
    elif not c["online"]:
        since = f"state as of {clock(c['fetched'])}" if c["fetched"] else "no earlier fetch is known"
        lines.append(f"Offline: {since} (the fetch did not finish). /fleet:brief tries again.")
    if c["moved"]:
        lines.append(f"Fast-forwarded {c['moved']} commit(s) to origin/{c['base']}.")
    elif c["updating"]:
        lines.append(f"Still updating: git is bringing in {c['behind']} commit(s) and was left to finish. Read and change "
                     f"nothing here until it ends: for i in $(seq 300); do kill -0 {c['updating']} 2>/dev/null || break; sleep 1; done")
        lines.append(f"State below is read from origin/{c['base']}.")
    elif c["cut"]:
        lines.append("Git refused the fast-forward. Check `git status` before doing anything else.")
    elif c["uncommitted"] is None:
        lines.append("Git did not answer in time, so nothing was moved. Check `git status` yourself.")
    elif c["behind"]:
        why = "uncommitted changes" if c["changed"] else "local commits" if c["ahead"] else \
            f"on {c['branch'] or 'a detached head'}" if c["branch"] != c["base"] else c["why"] or "unknown state"
        lines.append(f"Not moved ({why}): behind {c['base']} by {c['behind']}. State below is read from origin/{c['base']}.")
    return lines


# ------------------------------------------------------------- other sections

def session_lines(c: dict | None, others: list[dict]) -> list[str]:
    root = str(c["root"]) if c else ""
    lines, elsewhere, said = [], [], set()
    describe(others)
    # A session recorded in two folders is said once, and this folder wins.
    for rec in sorted(others, key=lambda r: r.get("root") != root):
        if rec.get("unreadable"):
            lines.append("A session record could not be read: that session may be in this folder.")
            continue
        who = rec.get("session_id") or rec.get("pid")
        if who in said:
            continue
        said.add(who)
        same_repo = c and (rec.get("root") == root or (c["repo"] and rec.get("repo") == c["repo"]))
        if not same_repo:
            elsewhere.append(rec.get("repo", "").split("/")[-1] or Path(rec.get("folder") or "?").name)
            continue
        where = "IN THIS FOLDER: two sessions share these files" if rec.get("root") == root \
            else f"in {Path(rec.get('root') or '?').name}"
        lines.append(f"Another session {where}, branch {rec.get('branch') or '?'}, "
                     f"since {clock(rec.get('started', 0))}.")
    if c:
        trees, path = [], None
        for line in (git(c["root"], "worktree", "list", "--porcelain") or "").splitlines():
            if line.startswith("worktree "):
                path = line[9:]
            elif line.startswith("branch ") and path and Path(path) != c["root"]:
                trees.append(f"{Path(path).name} ({line.split('refs/heads/')[-1]})")
        if trees:
            lines.append(f"Worktrees: {', '.join(trees[:5])}" + (f" and {len(trees) - 5} more" if len(trees) > 5 else ""))
    if elsewhere:
        lines.append("Sessions elsewhere: " + ", ".join(sorted(set(elsewhere))))
    return lines


def lease_lines(cwd: str) -> list[str]:
    lines, held = [], set()
    for path in sorted(common.lease_dir().glob("*.json")) if common.lease_dir().is_dir() else []:
        lease = common.live_lease(path.stem)
        if lease:
            held.add(path.stem)
            lines.append(f"Leased: {path.stem} by {lease.get('owner', '?')} ({lease.get('task') or 'unnamed work'}) "
                         f"until {clock(lease['expires'])}")
    free = [g["name"] for g in common.device_groups(cwd) if not (g["never"] or g["app_only"] or g["names"] & held)]
    if free:
        lines.append("Free bench devices (yours to lease): " + ", ".join(free))
    return lines


def leftover_lines() -> list[str]:
    out = run([sys.executable, str(Path(__file__).with_name("leftovers.py")), "--brief"], 1.0) if left() > 1 else None
    return [l for l in (out or "").splitlines() if l.strip()]


def usage_line() -> list[str]:
    u = common.read_json(common.state_dir() / "usage-latest.json")
    if not isinstance(u, dict) or "used_percentage" not in u:
        return []
    if u.get("resets_at", 0) < time.time():
        return ["Usage: the week has reset since the last reading."]
    return [f"Usage: {u['used_percentage']:g}% of the week used (read {clock(u.get('read_at', 0))}), "
            f"resets {clock(u['resets_at'])}."]


def resource_line(online: bool) -> list[str]:
    """What this Mac and GitHub have left. Reading the GitHub quota costs none of it."""
    bits = [common.devlease().described()] if left() > 1 else []
    out = run(["gh", "api", "rate_limit", "--jq", "[.resources.core, .resources.graphql][] | "
               "[.remaining, .limit, .reset] | @tsv"], 1.0) if online and left() > 1.5 else None
    try:
        (rest, most, reset), (graph, *_) = ([int(n) for n in l.split()] for l in (out or "").splitlines())
        bits.append(f"GitHub API: {rest:,} of {most:,} requests left (GraphQL {graph:,}), resets {clock(reset)}.")
    except ValueError:
        pass                                # signed out, offline, or slow: say nothing
    return [" ".join(b for b in bits if b)] if any(bits) else []


def model_line(model: str | None) -> list[str]:
    if not model:
        return []
    note = "" if "sonnet" in model.lower() else " — not Sonnet; the owner's rule is that Sonnet runs sessions."
    return [f"Session model: {model}{note}"]


def jobs_line() -> list[str]:
    try:
        line = models.summary()
    except (OSError, KeyError, TypeError, ValueError) as err:
        common.log_error("brief", f"models: {err}")
        return []
    return [line] if line else []


def error_lines(session_id: str) -> list[str]:
    path, mark = common.state_dir() / "guard-errors.log", common.state_dir() / "errors-seen.json"
    try:
        rows = [l.split("\t") for l in path.read_text().splitlines()]
    except OSError:
        return []
    seen = (common.read_json(mark, {}) or {}).get("count", 0)
    fresh = rows[seen if seen <= len(rows) else 0:]
    if not fresh:
        return []
    common.write_json(mark, {"count": len(rows)})
    last = fresh[-1]
    return [f"Guard errors since the last brief: {len(fresh)}. Latest: {last[1]}: {last[-1][:120]}. "
            "A crashed guard allows the call; fix it."]


def screen_line(root: str) -> list[str]:
    """How many of the app's screens have passed, from the last count: making a new one takes longer than a brief has."""
    if not root or not any(Path(root, f).is_file() for f in ("PARITY.md", "docs/SCREENS.md")):
        return []
    app = slug(git(root, "config", "--get", "remote.origin.url") or "").lower().split("/")[-1] or Path(root).name.lower()
    last = common.read_json(common.state_dir() / "screens" / "grid" / f"{re.sub(r'[^A-Za-z0-9_-]', '', app)}.json", {}) or {}
    how = f"  Each one, and why: `python3 {Path(__file__).resolve().parent / 'grid.py'}`"
    if not last.get("all"):
        return [f"Screens: never counted here. A store release waits until what changed has passed, each has a current picture, and no finding is open.", how]
    left = last["all"] - last["passed"]
    return [f"Screens: {left} of {last['all']} pairs of a screen and a device have not passed (counted {clock(last['at'])}), and nothing "
            f"goes to a store until they do.", how] if left else []


# ------------------------------------------------------------------ next work

def fleet_checkout() -> Path | None:
    try:
        path = common.config().get("fleet_checkout")
    except (OSError, ValueError) as err:
        common.log_error("brief", f"config.json: {err}")
        return None
    p = Path(path).expanduser() if path else None
    return p if p and (p / "fleet.json").is_file() else None


def is_fleet(root: Path) -> bool:
    """A fleet repository is one whose fleet.json lists apps and the template they came from."""
    try:
        found = common.read_json(root / "fleet.json", {}) or {}
    except (OSError, ValueError):
        return False
    return isinstance(found, dict) and "apps" in found and "template" in found


def app_branches_in(fleet: Path | None):
    apps = (common.read_json(fleet / "fleet.json", {}) if fleet else {}).get("apps", [])
    return lambda repo: {a.get("branch") for a in apps if a.get("repository") == repo}


def current_state(root: Path, ref: str, template: bool = False) -> list[str]:
    for name in STATE_FILES:
        text = git(root, "show", f"{ref}:{name}")
        # In the template itself an unfilled file is a new app's first steps, not work here.
        if not text or (template and "[APP NAME]" in text.split("\n", 1)[0]):
            continue
        out, level = [], 0
        for line in text.splitlines():
            m = re.match(r"^(#{1,6})\s+(.*)", line)
            if m and level and len(m[1]) <= level:
                break
            if m and not level and m[2].lower().startswith("current state"):
                level = len(m[1])
            if level and line.strip():
                out.append(line.strip()[:160])
            if len(out) >= 6:
                break
        if out:
            return [f"From {name}:"] + out
    return []


def work_lines(c: dict | None, fleet: Path | None) -> list[str]:
    if not c:
        return []
    template = c["repo"].lower() == TEMPLATE
    if not fleet:
        return current_state(c["root"], c["ref"], template)
    manifest = common.read_json(fleet / "fleet.json", {}) or {}
    here = c["repo"].lower()
    mine = [a for a in manifest.get("apps", []) if a.get("repository", "").lower() == here and here]
    app = next((a for a in mine if a.get("branch") == c["base"]), None) or next(
        (a for a in mine if a.get("local_dir") == c["name"]), None) or (mine[0] if mine else None)
    args = [sys.executable, str(LIVE)]
    if app:
        args += ["--app", app["id"], "--dir", str(c["root"]), "--ref", c["ref"]]
    elif is_fleet(c["root"]):
        args += ["--all"]
    else:
        return current_state(c["root"], c["ref"], template)
    args += ["--brief", "--budget", f"{max(left() - 0.3, 0):.2f}"] + ([] if c["online"] else ["--offline"])
    out = run(args, left(), env={**os.environ, "FLEET_ROOT": str(fleet)})
    if out is None:
        common.log_error("brief", "live.py failed or ran out of time")
        return current_state(c["root"], c["ref"], template)
    return [l for l in out.splitlines() if l.strip()]


# -------------------------------------------------------------------- the brief

def fit(sections: list[tuple[int, list[str]]], max_lines: int) -> str:
    """Join in order; while too long, drop the last line of the least needed section."""
    sections = [(rank, [l if len(l) <= 240 else l[:237] + "..." for l in lines]) for rank, lines in sections]
    while True:
        text = "\n".join(l for _, lines in sections for l in lines)
        if len(text) <= MAX_CHARS and text.count("\n") < max_lines:
            return text
        worst = max((i for i, (_, lines) in enumerate(sections) if lines),
                    key=lambda i: (sections[i][0], len(sections[i][1])))
        sections[worst][1].pop()


def brief(data: dict, force: bool = False) -> str:
    DEADLINE[0] = time.monotonic() + (8.0 if force else BUDGET)
    session_id = data.get("session_id") or ""
    cwd = data.get("cwd") or os.getcwd()
    source = data.get("source")
    fleet = fleet_checkout()
    old = common.read_json(f"{record_path(session_id)}.json", {}) or {}
    record = {"session_id": session_id, "folder": cwd, "pid": common.session_pid(),
              "started": old.get("started") or time.time(), "model": data.get("model") or old.get("model")}
    record["proc_start"] = common.processes_started([record["pid"]]).get(record["pid"], ("", ""))[0]
    top = (git(cwd, "rev-parse", "--show-toplevel") or "").strip()
    if top:
        record.update(root=top, repo=slug(git(top, "config", "--get", "remote.origin.url") or ""),
                      branch=(git(top, "branch", "--show-current") or "").strip())
    common.write_json(f"{record_path(session_id)}.json", record)   # first, so a slow fetch cannot hide it

    # Only a new session moves files: after a compaction, resume, or fork the session
    # has already read them, and another session in the folder is using them.
    may_move = None
    others = live_sessions(session_id)
    if source != "startup":
        may_move = f"only a new session moves files, and this is {source or 'a refresh'}"
    elif top and any(os.path.realpath(r.get("root") or "") == os.path.realpath(top) for r in others):
        may_move = "another session is in this folder"
    elif any(r.get("unreadable") for r in others):
        may_move = "a session record could not be read, so one may be in this folder"
    c = checkout(cwd, force, app_branches_in(fleet), may_move)
    none = f"{Path(cwd).name}: not a git repository." if not top and left() > 0 else \
        f"{Path(cwd).name}: git did not answer in time; nothing was read or moved."
    head = checkout_lines(c) if c else [none]
    if common.guards_off():
        head.append("Fleet guards are OFF (~/.humanshaped/fleet/guards-off exists).")
    work = work_lines(c, fleet)
    if work:
        work = ["Next:" if fleet else "Current state:"] + work
    compact = source == "compact"
    sections = [(0, head), (2, session_lines(c, others)), (2, leftover_lines()), (3, lease_lines(cwd)),
                (2, resource_line(not c or c["online"])),
                (4, usage_line()),
                (3, model_line(record["model"])), (2, [JOB_LINE]), (4, jobs_line()), (1, work[:4] if compact else work[:12]),
                (1, screen_line(top)), (2, error_lines(session_id))]
    if compact:
        sections = [(rank, lines if rank < 2 else lines[:1]) for rank, lines in sections if rank != 4]
    return fit(sections, COMPACT_LINES if compact else MAX_LINES)


def main(argv: list[str]) -> int:
    try:
        data = {} if sys.stdin.isatty() else json.loads(sys.stdin.read() or "{}")
        if "--end" in argv:
            Path(f"{record_path(data.get('session_id'))}.json").unlink(missing_ok=True)
        elif "--model" in argv:
            path = f"{record_path(data.get('session_id'))}.json"
            rec = common.read_json(path)
            if rec and data.get("to_model"):
                common.write_json(path, {**rec, "model": data["to_model"]})
        else:
            if "--refresh" in argv:
                data.setdefault("session_id", os.environ.get("CLAUDE_CODE_SESSION_ID", ""))
            print(brief(data, force="--refresh" in argv))
    except Exception as err:  # noqa: BLE001  a session must open even when the brief breaks
        common.log_error("brief", f"{type(err).__name__}: {err}")
        if os.environ.get("FLEET_FALLBACK"):     # run.py then asks the loaded copy
            return common.FELL
        if "--end" not in argv and "--model" not in argv:
            print(f"The session brief failed ({type(err).__name__}). Read the state files by hand.")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
