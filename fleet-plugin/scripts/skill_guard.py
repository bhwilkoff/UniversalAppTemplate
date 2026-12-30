#!/usr/bin/env python3
"""The skill guard: the skills a piece of work needs are named, and loaded before the first change.

routes.json says which (skill_routes.py reads it). One script, five moments:

  --prompt   UserPromptSubmit: name what a person's words call for
  --launch   PreToolUse Agent: note what the brief calls for (the prompt is never rewritten)
  --agent    SubagentStart: tell the agent
  --write    PreToolUse Bash, Write, Edit, NotebookEdit: a first write that needs a skill not
             loaded is refused once, or told about when the call is too long to throw away
  --loaded, --failed, --compact   keep the record of what is loaded

It adds context or denies, never allows. It writes only under ~/.humanshaped/fleet/skills/,
makes no network call, and writes no prompt text. A crash allows the call (common.run_guard),
and the owner's guards-off file turns it off.
"""
from __future__ import annotations

import ast
import json
import os
import re
import shlex
import shutil
import subprocess
import sys
import time
import warnings
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import commit_guard  # noqa: E402  how a shell line is read
import common  # noqa: E402
import screens  # noqa: E402
import skill_routes  # noqa: E402

LONG = 4000                     # a call longer than this is told, not thrown away
PARALLEL = 3                    # seconds in which a second refusal is the same one
CLAIM_TTL = 60
KEEP_DAYS = 30
ROTATE = 5_000_000
QUIET_AGENTS = {"web-fetch", "statusline-setup", "fleet:logs"}
DIFF_AGENTS = {"fleet:reviewer", "fleet:test-judge"}
HOLDS = ", which holds what this fleet already learned about this kind of file."

Q = r"""(?:"([^"\n]+)"|'([^'\n]+)'|([^\s;&|<>()'"`]+))"""
REDIR = re.compile(r"(?<![<>=\-0-9&])(?:1|&)?>>?\|?\s*" + Q)
TEE = re.compile(r"\btee\s+(?:-a\s+)?" + Q)
INPLACE = re.compile(r"\b(?:sed\s+(?:-\w+\s+)*-i|perl\s+-\w*i|gsed\s+-i)[^\n;|]*")
COPY = re.compile(r"(?:^|[;&|\n]\s*)(?:cp|mv|install)\s+([^\n;&|]+)")
SCRIPT = re.compile(r"write_text|write_bytes|writeFile|\.write\(|open\([^)\n]*,\s*['\"][wa]")
LIT = re.compile(r"""['"]((?:[\w.@+~ -]*/)*[\w.@+ -]+\.[A-Za-z]\w{0,11})['"]""")
DIFF = re.compile(r"^\+\+\+ (?:b/)?(\S+)|^\*\*\* (?:Update|Add) File: (.+)$", re.M)
HERE = re.compile(r"<<-?\s*(['\"]?)(\w+)\1([^\n]*)\n(.*?)\n[ \t]*\2(?=\s|$)", re.S)
FILE = re.compile(r"[\w)\]}-]\.[A-Za-z]\w{0,11}$|(?:^|/)manifest$")
INLINE = re.compile(r"(?:python3?|node)\s+(?:-I\s+)?-[ce]\s+(\"(?:\\.|[^\"\\])*\"|'[^']*')", re.S)
SKILL_MD = re.compile(r"(?:/skills/([\w.-]+)|/([\w-]+)/\d[\w.]*)/SKILL\.md$")
READERS = {"cat", "head", "tail", "sed", "less", "more", "bat", "nl", "awk"}


def pick(groups):
    return next(g for g in groups if g)


QUOTED = re.compile(r""""(?:\\.|[^"\\\n])*"|'[^'\n]*'""")


PLAIN = set("ast base64 collections csv datetime functools glob hashlib html io itertools json math os pathlib random re string struct sys "
            "textwrap time typing unicodedata".split())      # modules that write no file but through open() and Path
READS = {"path", "environ", "getcwd", "listdir", "walk", "makedirs", "stat", "sep", "linesep"}      # what of os writes no file


def targets(body):
    """The files a Python script writes, or None unless every one of them can be told from its text."""
    try:
        with warnings.catch_warnings():
            warnings.simplefilter("ignore")             # about the script's own backslashes
            nodes = list(ast.walk(ast.parse(body)))
    except (SyntaxError, ValueError, RecursionError):
        return None
    called = {id(n.func) for n in nodes if isinstance(n, ast.Call)}
    given, hidden = {}, set()

    def give(target, values):
        if isinstance(target, ast.Name) and values is not None:
            given.setdefault(target.id, []).extend(values)
        else:
            hidden.update(n.id for n in ast.walk(target) if isinstance(n, ast.Name))

    for n in nodes:
        if isinstance(n, (ast.Import, ast.ImportFrom)):
            names = [n.module or ""] if isinstance(n, ast.ImportFrom) else [a.name for a in n.names]
            if any(x.split(".")[0] not in PLAIN for x in names) or isinstance(n, ast.ImportFrom) and n.module == "os":
                return None
            hidden.update((a.asname or a.name).split(".")[0] for a in n.names)
            if any(a.asname for a in n.names):
                return None
        elif isinstance(n, ast.Assign):
            for target in n.targets:
                give(target, [n.value])
        elif isinstance(n, (ast.For, ast.comprehension)):
            give(n.target, n.iter.elts if isinstance(n.iter, (ast.Tuple, ast.List)) else None)
        elif isinstance(n, ast.arg):
            hidden.add(n.arg)
        elif isinstance(n, (ast.FunctionDef, ast.AsyncFunctionDef, ast.ClassDef)):
            hidden.add(n.name)
        elif isinstance(n, ast.Name) and not isinstance(n.ctx, ast.Load):
            given.setdefault(n.id, [])
        if isinstance(n, (ast.AugAssign, ast.AnnAssign, ast.NamedExpr, ast.withitem)):
            hidden.update(x.id for x in ast.walk(n) if isinstance(x, ast.Name) and not isinstance(x.ctx, ast.Load))

    def said(n, deep=0):
        """Every text an expression can be, or None."""
        if deep > 9:
            return None
        if isinstance(n, ast.Constant):
            return {n.value} if isinstance(n.value, str) else None
        if isinstance(n, ast.Name):
            found = None if n.id in hidden or not given.get(n.id) else [said(v, deep + 1) for v in given[n.id]]
            return None if found is None or None in found else set().union(*found)
        if isinstance(n, ast.Call) and not n.keywords and len(n.args) == 1 and ast.unparse(n.func) in ("Path", "pathlib.Path"):
            return said(n.args[0], deep + 1)
        if isinstance(n, ast.BinOp) and isinstance(n.op, (ast.Div, ast.Add)):
            left, right = said(n.left, deep + 1), said(n.right, deep + 1)
            join = os.path.join if isinstance(n.op, ast.Div) else str.__add__
            return None if left is None or right is None else {join(a, b) for a in left for b in right}
        return None

    out = []
    for n in nodes:
        name = n.id if isinstance(n, ast.Name) else n.attr if isinstance(n, ast.Attribute) else ""
        if name in ("open", "write_text", "write_bytes") and id(n) not in called and isinstance(n.ctx, ast.Load):
            return None                                 # passed on under another name
        if name in ("exec", "eval", "compile", "getattr", "globals", "vars", "__import__", "rename", "fdopen", "chdir", "modules"):
            if not (name == "compile" and isinstance(n, ast.Attribute)):
                return None
        if isinstance(n, ast.Attribute) and isinstance(n.value, ast.Name) and n.value.id == "os" and n.attr not in READS:
            return None
        if not isinstance(n, ast.Call):
            continue
        way = n.func.attr if isinstance(n.func, ast.Attribute) else n.func.id if isinstance(n.func, ast.Name) else ""
        if way.startswith("writeFile") or way == "replace" and len(n.args) + len(n.keywords) == 1:     # JavaScript, and Path.replace
            return None
        if way in ("write_text", "write_bytes"):
            out.append(said(n.func.value))
        elif way == "open":
            alone = isinstance(n.func, ast.Name) or ast.unparse(n.func) == "io.open"
            args = n.args[1:] if alone else n.args
            mode = next((k.value for k in n.keywords if k.arg == "mode"), args[0] if args else ast.Constant("r"))
            if any(k.arg in (None, "file", "opener") for k in n.keywords) or any(isinstance(a, ast.Starred) for a in n.args) or not isinstance(mode, ast.Constant):
                return None
            if set(str(mode.value)) & set("wax+"):
                out.append((said(n.args[0]) if n.args else None) if alone else said(n.func.value))
    if not out or None in out or any(set("$`") & set(x) for found in out for x in found):
        return None
    return sorted(set().union(*out))


def inline(quoted):
    """The script in a `python3 -c` argument, without its quotes."""
    return re.sub(r'\\(["\\$`])', r"\1", quoted[1:-1]) if quoted[0] == '"' else quoted[1:-1]


def writes(cmd):
    """The files a shell command writes, as it names them. A guess: it reads the line, it does not run it."""
    out = []
    bodies = [m[4] for m in HERE.finditer(cmd)]
    shell = HERE.sub(lambda m: ' ' + m[3] + '\n', cmd)
    quoted = [m.span() for m in QUOTED.finditer(shell)]
    for rx in (REDIR, TEE):                       # a `>` inside quotes is words, not a redirect
        out += [pick(m.groups()) for m in rx.finditer(shell)
                if not any(a < m.start() < b - 1 for a, b in quoted)]
    for m in INPLACE.finditer(shell):
        try:
            w = shlex.split(m[0])
        except ValueError:
            w = m[0].split()
        out += [x for x in w[2:] if FILE.search(x) and not re.match(r's[/|#,]', x)]
    for m in COPY.finditer(shell):
        w = [x for x in m[1].split() if not x.startswith('-')]
        if len(w) > 1:
            d = w[-1]
            out += [d] if FILE.search(d) else [d.rstrip('/') + '/' + x.rsplit('/', 1)[-1] for x in w[:-1]]
    for b, script in [(b, b) for b in bodies] + [(b, inline(b)) for b in INLINE.findall(shell)]:
        out += [a or c for a, c in DIFF.findall(b)]
        if SCRIPT.search(b):                      # a file it only names, in a record or a table, is not one it writes
            sure = targets(script)
            out += LIT.findall(b) if sure is None else sure
    return list(dict.fromkeys(x.strip() for x in out                     # a name with a variable is not known
                              if FILE.search(x) and not x.startswith(('/dev/', '&')) and not set('$`') & set(x)))


# -- state ----------------------------------------------------------------

def clean(value) -> str:
    return re.sub(r"[^A-Za-z0-9_-]", "", str(value or ""))


def base() -> Path:
    return common.state_dir() / "skills"


def state_file(session, agent=None) -> Path:
    return base() / (clean(session) or "none") / f"{clean(agent) or 'main'}.json"


def read_state(path) -> dict:
    found = common.read_json(path, {})
    found = found if isinstance(found, dict) else {}
    return {"loaded": {}, "named": [], "refused": [], "hinted": [], "failed": [], **found}


def main_checkout(root) -> str:
    """The folder name of the repository's main checkout; a worktree's `.git` file points there."""
    if not root:
        return ""
    pointer = Path(root) / ".git"
    try:
        if pointer.is_file():
            found = re.match(r"gitdir:\s*(.+?)/\.git/worktrees/", pointer.read_text())
            if found:
                return Path(found[1]).name
    except OSError:
        pass
    return Path(root).name


def event(data, kind, skills, repo=None, path=""):
    """One line in events.jsonl. Call it inside common.locked("skills"). Never any prompt text."""
    file = base() / "events.jsonl"
    file.parent.mkdir(parents=True, exist_ok=True)
    if file.is_file() and file.stat().st_size > ROTATE:
        os.replace(file, base() / "events.1.jsonl")
    with open(file, "a") as f:
        f.write(json.dumps({"at": round(time.time(), 1), "session": clean(data.get("session_id")),
                            "agent": clean(data.get("agent_id")), "type": data.get("agent_type") or "",
                            "repo": main_checkout(repo or skill_routes.repository(data.get("cwd") or ".")),
                            "event": kind, "skills": skills, "path": path}) + "\n")


def sweep():
    for folder in base().glob("*") if base().is_dir() else []:
        if folder.is_dir() and time.time() - folder.stat().st_mtime > KEEP_DAYS * 86400:
            shutil.rmtree(folder, ignore_errors=True)


# -- naming ---------------------------------------------------------------

def project(data):
    return os.environ.get("CLAUDE_PROJECT_DIR") or str(skill_routes.repository(data.get("cwd") or ".") or "")


def context(data, root=None):
    """(router, where) for the repository at `root`, else the session's own."""
    root = root or skill_routes.repository(data.get("cwd") or ".")
    router = skill_routes.load(root=root)
    return router, skill_routes.Where(router, project(data), root)


def called(where, skill):
    """How to write a skill's name: by its call name, else by its file."""
    name, path = where(skill)
    return f"`{name}`" if name else f"`{path}`"


def known(router):
    return {r["skill"] for r in router.rows} | set(router.home) | set(router.same)


def names(items):
    return " and ".join(items) if len(items) < 3 else ", ".join(items[:-1]) + ", and " + items[-1]


def brief_text(where, skills):
    """The paragraph an agent is told at its start, from [(skill, why)]."""
    found = [(s, why, where(s)) for s, why in skills]
    found = [(s, why, at) for s, why, at in found if at]
    if not found:
        return ""
    listed = "; ".join(f"{called(where, s)} ({', '.join(why[:3])})" for s, why, _ in found)
    paths = "; ".join(f"`{at[1]}`" for _, _, at in found if at[1])
    return (f"Skills this work needs, from the fleet's routing table: {listed}. Loading each with the Skill tool "
            "before the first change is part of the task."
            + (f" Where there is no Skill tool, or it does not list one, the skill is its file: {paths}." if paths else "")
            + " A commit message here ends with a line `Skills: ` and the ones used.")


def bind(data, claim_file):
    """Give an agent the claim its launch wrote. The text to tell it, or an empty string."""
    claim = common.read_json(claim_file)
    if not isinstance(claim, dict):
        return ""
    claim_file.unlink(missing_ok=True)
    router, where = context(data)
    found = [(s, why) for s, why in claim.get("skills") or [] if where(s)]
    path = state_file(data.get("session_id"), data.get("agent_id"))
    state = read_state(path)
    state["named"] = [s for s, _ in found]
    common.write_json(path, state)
    if found:
        event(data, "named", state["named"])
    return brief_text(where, found)


def second_chance(data) -> str:
    """For an agent SubagentStart could not tell apart: its meta file names the launch."""
    agent, transcript = clean(data.get("agent_id")), data.get("transcript_path")
    if not agent or not transcript or state_file(data.get("session_id"), agent).exists():
        return ""
    meta = common.read_json(Path(transcript).with_suffix("") / "subagents" / f"agent-{agent}.meta.json")
    use = clean(meta.get("toolUseId")) if isinstance(meta, dict) else ""
    if not use:
        return ""
    with common.locked("skills"):
        return bind(data, base() / clean(data.get("session_id")) / "claims" / f"{use}.json")


def say(name, told="", deny=""):
    out = {"hookEventName": name}
    if deny:
        out.update(permissionDecision="deny", permissionDecisionReason=deny)
    if told:
        out["additionalContext"] = told
    if len(out) > 1:
        print(json.dumps({"hookSpecificOutput": out}))


# -- the moments ----------------------------------------------------------

def prompt(data):
    text = data.get("prompt") or ""
    if len(text) < 15 or text.startswith(("<", "/", "!")):     # reports, schedules, and commands
        return
    path = state_file(data.get("session_id"))
    if not path.exists():
        sweep()
    router, where = context(data)
    with common.locked("skills"):
        state = read_state(path)
        state["refused"] = []                                  # a new stretch of work
        found = router.for_brief(text if len(text) <= 700 else "", text, prompt=True, limit=2)
        found = [(s, why) for s, why in found if s not in state["loaded"] and s not in state["named"] and where(s)]
        state["named"] += [s for s, _ in found]
        common.write_json(path, state)
        if found:
            event(data, "named", [s for s, _ in found])
    if found:
        listed = names([f"{called(where, s)} ({', '.join(why[:3])})" for s, why in found])
        many = len(found) > 1
        say("UserPromptSubmit", f"This prompt calls for {listed}, from the fleet's routing table. "
            f"{'They are' if many else 'It is'} loaded before the work starts, and named in any agent's brief "
            "that does the work.")


def launch(data):
    if data.get("tool_name") != "Agent":
        return
    ti, cwd = data.get("tool_input") or {}, data.get("cwd") or "."

    def relative(found):
        full = Path(os.path.expanduser(found))
        absolute = full.is_absolute()
        full = full if absolute else Path(cwd) / full
        root = skill_routes.repository(full.parent)
        if root:
            return os.path.relpath(full, root)
        return None if absolute or found.startswith("~") else found

    router, _ = context(data)
    skills = router.for_brief(ti.get("description") or "", ti.get("prompt") or "", relative=relative)
    use = clean(data.get("tool_use_id")) or f"claim-{time.time_ns()}"
    claims = base() / clean(data.get("session_id")) / "claims"
    with common.locked("skills"):
        for old in claims.glob("*.json"):
            if time.time() - old.stat().st_mtime > 3600:
                old.unlink(missing_ok=True)
        common.write_json(claims / f"{use}.json", {"agent_type": ti.get("subagent_type") or "general-purpose",
                                                   "skills": skills, "at": time.time()})


def agent(data):
    kind, session = data.get("agent_type") or "", data.get("session_id")
    path = state_file(session, data.get("agent_id"))
    if not clean(data.get("agent_id")) or path.exists() or kind in QUIET_AGENTS:    # a file: a resumed agent
        return
    text = ""
    with common.locked("skills"):
        if kind == "fork":
            state = read_state(path)
            state["loaded"] = read_state(state_file(session))["loaded"]
            common.write_json(path, state)
            return
        waiting = []
        for claim in (base() / clean(session) / "claims").glob("*.json"):
            found = common.read_json(claim, {})
            if found.get("agent_type") == kind and time.time() - found.get("at", 0) < CLAIM_TTL:
                waiting.append(claim)
        if len(waiting) == 1:       # several of one type cannot be told apart, and another's skills are worse than none
            text = bind(data, waiting[0])
    if kind in DIFF_AGENTS:
        command = Path(__file__).resolve().parent / "skill_routes.py"
        text = f"{text}\nThe skills for a diff: `python3 {command} for-diff`.".strip()
    say("SubagentStart", text)


def record(data, skills, kind="loaded"):
    """Mark skills loaded (or failed) for this agent."""
    path = state_file(data.get("session_id"), data.get("agent_id"))
    with common.locked("skills"):
        state = read_state(path)
        for skill in skills:
            if kind == "loaded":
                state["loaded"][skill] = time.time()
            elif skill not in state["failed"]:
                state["failed"].append(skill)
        common.write_json(path, state)
        event(data, kind, skills)


def loaded(data, failed=False):
    told = second_chance(data)
    name, ti = data.get("hook_event_name") or "PostToolUse", data.get("tool_input") or {}
    router, _ = context(data)
    if name == "UserPromptExpansion":                       # a typed /skill; other commands are not skills
        skill = router.name(str(data.get("command_name") or "").lstrip("/"))
        skills = [skill] if skill in known(router) else []
    elif data.get("tool_name") == "Skill":
        skills = [router.name(str(ti.get("skill")))] if ti.get("skill") else []
    else:
        found = SKILL_MD.search(str(ti.get("file_path") or ""))
        skills = [router.name(found[1] or found[2])] if found else []
    if skills:
        record(data, skills, "failed" if failed else "loaded")
    say(name, told)


def shell_targets(data, command):
    """([(full path, the command)], the folders its git commit and push run in). A SKILL.md it reads is loaded."""
    cwd = data.get("cwd") or "."
    files, moved, first = writes(command), cwd, True
    read, repos = [], []
    if files or "SKILL.md" in command or "git" in command:
        for words in commit_guard.commands(command):
            if words[0] == "cd" and first and len(words) > 1:
                moved, first = commit_guard.enter(cwd, words[-1]), False
                continue
            if os.path.basename(words[0]) in READERS:
                for word in words[1:]:
                    found = SKILL_MD.search("/" + word)
                    if found and word not in files:
                        read.append(found[1] or found[2])
            call = commit_guard.git_call(words, moved)
            if call and call[1] in ("commit", "push") and call[0]:
                repos.append(call[0])
    out = []
    for name in files:
        full = os.path.expanduser(name)
        if not os.path.isabs(full):
            full = os.path.join(moved, full) if moved else None
        if full:
            out.append((full, command))
    return out, repos, read


def remember_commit(data, folders):
    """commits.jsonl: HEAD before a commit is its parent, so the push records the last one."""
    for folder in folders:
        try:
            head = subprocess.run(["git", "-C", folder, "rev-parse", "HEAD"], capture_output=True, text=True,
                                  timeout=1, stdin=subprocess.DEVNULL).stdout.strip()
        except (OSError, subprocess.TimeoutExpired):
            continue
        if not head:
            continue
        with common.locked("skills"):
            skills = set()
            for path in (base() / clean(data.get("session_id"))).glob("*.json"):
                skills |= set(read_state(path)["loaded"])
            base().mkdir(parents=True, exist_ok=True)
            with open(base() / "commits.jsonl", "a") as f:
                f.write(json.dumps({"at": round(time.time()), "session": clean(data.get("session_id")),
                                    "repo": main_checkout(skill_routes.repository(folder)), "head": head,
                                    "skills": sorted(skills)}) + "\n")


def write(data):
    told = second_chance(data)
    tool, ti = data.get("tool_name"), data.get("tool_input") or {}
    if tool == "Bash":
        command = str(ti.get("command") or "")
        found, repos, read = shell_targets(data, command)
        size = len(command)
        remember_commit(data, repos)
    else:
        read = []
        target = ti.get("file_path") or ti.get("notebook_path")
        text = str(ti.get("content") or ti.get("new_string") or ti.get("new_source") or "")
        found = [(os.path.join(data.get("cwd") or ".", target), text)] if target else []
        size = len(text)
    scratch = data.get("scratchpad_dir")
    scratch = os.path.realpath(scratch) + os.sep if scratch else None
    need, hint, first, wheres, changed = [], [], {}, {}, []
    for full, text in found:
        full = os.path.realpath(full)
        root = skill_routes.repository(Path(full).parent)
        # A scratch file is left alone, but a checkout or worktree inside the scratchpad is real work.
        if not root or (scratch and full.startswith(scratch) and not str(root).startswith(scratch)):
            continue
        rel = os.path.relpath(full, root)
        changed.append((root, rel))
        if rel.endswith(".swift"):
            text = skill_routes.on_disk(full, text)
        if root not in wheres:
            wheres[root] = context(data, root)
        router, where = wheres[root]
        needed, hinted = router.for_path(rel, text)
        for skill, into in [(s, need) for s in needed] + [(s, hint) for s in hinted]:
            if skill not in first:
                first[skill] = (rel, router, where, root)
                into.append(skill)
    if not need and not hint:
        if read:
            record(data, read)
        screens.wrote(data, changed)
        return say("PreToolUse", told)

    long, now, verdict, asked = size > LONG, time.time(), "", []
    path = state_file(data.get("session_id"), data.get("agent_id"))
    with common.locked("skills"):
        state = read_state(path)

        def unmet(skill):
            router = first[skill][1]                  # a SKILL.md this same command reads counts for it
            have = set(state["loaded"]) | {router.name(s) for s in read}
            return not router.met(skill, have) and skill not in state["failed"]

        def log(kind, skills):
            event(data, kind, skills, first[skills[0]][3], first[skills[0]][0])

        live = []
        for skill in filter(unmet, need):
            if first[skill][2](skill):
                live.append(skill)
            else:
                log("missing", [skill])
        limits = first[(need or hint)[0]][1].limits
        covered = {s for r in state["refused"] for s in r["skills"]}
        fresh = [s for s in live if s not in covered][:limits["per_refusal"]]
        if fresh and len(state["refused"]) < limits["refusals"]:
            asked, verdict = fresh, "told" if long else "refused"
            state["refused"].append({"at": now, "skills": fresh, "told": long})
        else:
            for rec in state["refused"]:
                asked = [s for s in live if s in rec["skills"]]
                if not asked:
                    continue
                if rec["told"] and not long:                    # told once and still not loaded: refuse once
                    verdict, rec["told"], rec["at"] = "refused", False, now
                elif not rec["told"] and now - rec["at"] < PARALLEL:
                    verdict = "refused"                         # parallel calls, counted once
                if verdict:
                    break
        advised = []
        if not verdict and len(state["hinted"]) < limits["hints"]:
            advised = [s for s in filter(unmet, hint) if s not in state["hinted"] and first[s][2](s)][:1]
            state["hinted"] += advised
        common.write_json(path, state)
        if verdict:
            log(verdict, asked)
        if advised:
            log("hinted", advised)

    if verdict != "refused":                          # a refused command read and wrote nothing
        if read:
            record(data, read)
        screens.wrote(data, changed)
    deny = ""
    if verdict:
        wanted = {}
        for skill in asked:
            wanted.setdefault(first[skill][0], []).append(called(first[skill][2], skill))
        wants = names([f"`{path}` needs {names(skills)}" for path, skills in wanted.items()])
        them = "them" if len(asked) > 1 else "it"
        if verdict == "refused":
            how = []
            for skill in asked:
                name, file = first[skill][2](skill)
                how.append(f"`{name}` with the Skill tool (or read `{file}`)" if name and file else
                           f"`{name}` with the Skill tool" if name else f"{skill} by reading `{file}`")
            deny = (f"Refused: Nothing ran. {wants}{HOLDS} Load {'; '.join(how)}. Then send the same call again. "
                    f"End the commit message with `Skills: {', '.join(asked)}`. {common.SWITCH}")
        else:
            files = "; ".join(f"`{first[s][2](s)[1]}`" for s in asked if first[s][2](s)[1])
            told = (f"{told}\nThis guard let the change through. {wants}" + (f" (or read {files})" if files else "")
                    + f". {'They are' if len(asked) > 1 else 'It is'} not loaded yet. The next step is to load "
                    f"{them} and check what was just written against {them}.").strip()
    elif advised:
        skill = advised[0]
        told = f"{told}\n`{first[skill][0]}` has a skill: {called(first[skill][2], skill)}.".strip()
    say("PreToolUse", told, deny)


def compact(data):
    path = state_file(data.get("session_id"))
    with common.locked("skills"):
        if path.exists():
            state = read_state(path)
            recent = sorted(state["loaded"].items(), key=lambda x: -x[1])[:5]
            state.update(loaded=dict(recent), named=[], hinted=[], refused=[])
            common.write_json(path, state)
    sweep()


MODES = {"--prompt": prompt, "--launch": launch, "--agent": agent, "--write": write, "--loaded": loaded,
         "--failed": lambda data: loaded(data, failed=True), "--compact": compact}


def main(data):
    mode = MODES.get(sys.argv[1] if len(sys.argv) > 1 else "")
    if not mode:        # run by hand: every entry in hooks.json names its mode, so no real call is let by
        print(f"skill_guard: name the moment to check: {' '.join(MODES)}", file=sys.stderr)
    elif not common.guards_off():
        mode(data)


if __name__ == "__main__":
    common.run_guard("skill_guard", main)
