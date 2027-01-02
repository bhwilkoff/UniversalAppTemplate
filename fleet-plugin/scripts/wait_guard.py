#!/usr/bin/env python3
"""PreToolUse guard for Bash: every wait has a deadline.

In a session somebody has open, Claude Code puts no time limit on a background command,
and a foreground one that reaches its timeout moves to the background (tools reference,
"Background commands"). So a wait that is never answered runs until the session ends.
Denied, in the foreground or the background:

  * a while/until loop that sleeps and has no counter, clock, or `timeout`;
  * a loop, a sleep, or a `timeout` that can wait longer than LIMIT;
  * a command that only ends when it is stopped (a dev server, `tail -f`, a watcher),
    unless `timeout` ends it or the same command line stops it with `kill`.

It reads what a command runs, not what it mentions, and a script it runs when that script
is in a temporary folder, where agents write theirs. A loop it cannot measure is allowed.
"""
from __future__ import annotations

import os
import re
import shutil
import sys
import tempfile
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import common  # noqa: E402
import device_guard as shell  # noqa: E402  the plugin's one shell reader
from commit_guard import session_env  # noqa: E402

LIMIT = 2 * 3600            # what Claude Code itself allows a background command in a session nobody watches
UNITS = {"": 1, "s": 1, "m": 60, "h": 3600, "d": 86400}
OPENERS = {"while", "until", "for", "select"}
COMPARE = {"-lt", "-le", "-gt", "-ge"}
CLOCK = re.compile(r"\b(SECONDS|EPOCHSECONDS|EPOCHREALTIME)\b|__DATE__")
NEXT_IS_COMMAND = shell.KEYWORDS | {"("}

PACKAGE_RUNNERS = {"npm", "pnpm", "yarn", "bun", "npx", "bunx"}
SERVERS = {"http-server", "live-server", "browser-sync", "uvicorn", "gunicorn", "hypercorn", "ngrok", "webpack-dev-server"}
# program -> subcommands that serve until stopped
SERVE_WORDS = {"wrangler": {"dev"}, "next": {"dev", "start"}, "astro": {"dev", "preview"}, "nuxt": {"dev"},
               "jekyll": {"serve", "server", "s"}, "hugo": {"server", "serve"}, "flask": {"run"},
               "rails": {"server", "s"}, "mkdocs": {"serve"}, "firebase": {"serve", "emulators:start"},
               "supabase": {"functions serve"}, "netlify": {"dev"}, "vercel": {"dev"}, "expo": {"start"}}


def seconds(word: str) -> float | None:
    m = re.fullmatch(r"(\d+(?:\.\d+)?|\.\d+)([smhd]?)", word or "")
    return float(m[1]) * UNITS[m[2]] if m else float("inf") if word in ("infinity", "inf") else None


def spoken(secs: float) -> str:
    return "without end" if secs == float("inf") else f"{secs / 3600:.3g} hours"


# ---------------------------------------------------------------- never-ending programs

def endless(argv: list[str]) -> tuple[str, str] | None:
    """("serves" or "watches", its name) for a program that ends only when stopped."""
    prog, args = shell.program(argv)
    words = [a for a in args if not a.startswith("-")]
    if {"--help", "-h", "--version"} & set(args):
        return None
    if prog in PACKAGE_RUNNERS and words:
        if words[0] in ("run", "exec", "x", "dlx"):
            words = words[1:]
        if prog in ("npx", "bunx") or (words and words[0] in SERVE_WORDS):
            return endless(words + [a for a in args if a.startswith("-")]) if words else None
        return ("serves", f"{prog} run {words[0]}") if words and re.fullmatch(r"(dev|serve|preview)(:\S+)?", words[0]) else None
    if re.fullmatch(r"python[\d.]*", prog):
        module = shell.values(args, "-m")
        if module[:1] == ["http.server"]:
            return "serves", "python3 -m http.server"
        if words and os.path.basename(words[0]) == "devserve.py":
            return "serves", "devserve.py"
        if words[1:2] == ["runserver"]:
            return "serves", "manage.py runserver"
        return None
    if prog == "devserve.py" or prog in SERVERS or (prog == "serve" and argv[0] == "serve"):
        return "serves", prog
    if prog in SERVE_WORDS and (words[:1] and words[0] in SERVE_WORDS[prog] or " ".join(words[:2]) in SERVE_WORDS[prog]):
        return "serves", f"{prog} {words[0]}"
    if prog == "wrangler" and words[:2] == ["pages", "dev"]:
        return "serves", "wrangler pages dev"
    if prog == "vite" and (not words or words[0] in ("dev", "serve", "preview")):
        return "serves", "vite"
    if prog == "php" and "-S" in args:
        return "serves", "php -S"
    if prog.lower() in shell.BROWSERS and any(a.startswith("--remote-debugging") for a in args):
        return "serves", "a browser with a debugging port"
    if prog == "tail" and any(re.fullmatch(r"-[a-zA-Z]*[fF]\d*|--follow(=.*)?|--retry", a) for a in args) \
            and not any(a.startswith("--pid") for a in args):
        return "watches", "tail -f"
    if prog == "log" and words[:1] == ["stream"] and not shell.values(args, "--timeout"):
        return "watches", "log stream"
    if prog == "gh":
        if words[:2] == ["run", "watch"] or (words[:2] == ["pr", "checks"] and "--watch" in args):
            return "watches", " ".join(["gh", *words[:2]])
        if words[:2] == ["event", "listen"] and not shell.values(args, "--timeout"):
            return "watches", "gh event listen"
    return None


# ------------------------------------------------------------------------------- loops

def spans(toks: list[str]) -> list[tuple[int, int]]:
    """(first, last) token of each outermost loop."""
    out, stack, command = [], [], True
    for i, t in enumerate(toks):
        if command and t in OPENERS:
            stack.append(i)
        elif command and t == "done" and stack:
            start = stack.pop()
            if not stack:
                out.append((start, i))
        command = t in NEXT_IS_COMMAND or (bool(t) and all(c in shell.PUNCT for c in t))
    return out


def measure(toks: list[str]) -> float | None:
    """How long one loop can wait, in seconds: inf when nothing ends it but the thing it
    waits for, 0 when it does not sleep, None when that cannot be read from the text."""
    try:
        body = toks.index("do", 1) + 1
    except ValueError:
        return None
    inner, rest, at = [], [], 1
    for a, b in spans(toks[1:-1]):
        inner.append(measure(toks[1 + a:2 + b]))
        rest += toks[at:1 + a]
        at = 2 + b
    rest += toks[at:-1]
    naps, unknown = 0.0, None in inner
    for i, t in enumerate(rest):
        if t == "sleep" and (i == 0 or rest[i - 1] in NEXT_IS_COMMAND or all(c in shell.PUNCT for c in rest[i - 1])):
            s = seconds(rest[i + 1]) if i + 1 < len(rest) else None
            unknown |= s is None
            naps += s or 0
    naps += sum(x for x in inner if x)
    if not naps and not unknown:
        return 0
    head = toks[:body - 1]
    if toks[0] == "for":
        turns = for_turns(head)
        return None if turns is None or unknown else turns * naps
    if toks[0] == "select" or "read" in head:
        return None                          # ends with its input
    # What the loop asks the outside world for is not a counter: `until [ $(…) -gt 0 ]`.
    asked = {m[1] for t in toks if (m := re.fullmatch(r"(\w+)=.*__SUB__.*", t, re.S))}
    text, counted, turns = " ".join(toks), False, None
    if CLOCK.search(text):
        limits = [int(b) for a, op, b in zip(toks, toks[1:], toks[2:])
                  if op in COMPARE and re.search(r"SECONDS", a) and b.isdigit()]
        return min(limits) if limits else None
    for a, op, b in zip(toks, toks[1:], toks[2:]):
        if op in COMPARE and "__SUB__" not in a + b and not {re.sub(r"\W", "", a), re.sub(r"\W", "", b)} & asked:
            counted = True
            turns = int(b) if b.isdigit() and turns is None else turns
    steps = re.search(r"\w\s*(\+\+|--|\+=|-=)|(\+\+|--)\w|=\$ ?\(\(", text)
    if not counted and steps and (re.search(r"[<>]", text) or {"=", "==", "-eq", "-ne"} & set(toks)):
        counted = True
    if not counted:
        return float("inf")
    return None if turns is None or unknown else turns * naps


def for_turns(head: list[str]) -> float | None:
    text = " ".join(head)
    m = re.search(r"__SEQ_(\d+)_(\d+)__|\{(\d+)\.\.(\d+)\}", text)
    if m:
        a, b = (int(x) for x in m.groups() if x is not None)
        return abs(b - a) + 1
    if len(head) > 1 and head[1].startswith("("):          # for ((i = 0; i < N; i++))
        parts = re.sub(r"\s+", "", text).split(";")
        if len(parts) > 2 and not parts[1]:
            return float("inf")
        m = re.search(r"<\s*=?\s*(\d+)", text)
        return int(m[1]) if m else None
    if "in" in head[:3]:
        words = [w for w in head[head.index("in") + 1:] if not all(c in shell.PUNCT for c in w)]
        return None if any(re.search(r"[$*?\[]|__SUB__", w) for w in words) else len(words)
    return None


# ----------------------------------------------------------------------- the whole line

def prepared(command: str) -> str:
    command = command.replace("\\\n", " ")
    command = re.sub(r"\$\(\s*seq\s+(\d+)\s*\)", r"__SEQ_1_\1__", command)
    command = re.sub(r"\$\(\s*seq\s+(\d+)\s+(\d+)\s*\)", r"__SEQ_\1_\2__", command)
    return re.sub(r"\$\(\s*date\s+[^()]*%s[^()]*\)|`date\s+[^`]*%s[^`]*`", "__DATE__", command)


def deadline(words: list[str]) -> tuple[list[str], float | None]:
    """The program under assignments, keywords, and wrappers, and the time limit they set."""
    limit = None
    while words:
        name = os.path.basename(words[0])
        if shell.ASSIGN.match(words[0]) or words[0] in shell.KEYWORDS:
            words = words[1:]
        elif name in ("timeout", "gtimeout"):
            words = words[1:]
            while words and words[0].startswith("-"):
                words = words[2 if words[0] in ("-k", "-s", "--kill-after", "--signal") else 1:]
            limit = seconds(words[0]) if words else None
            limit = float("inf") if limit == 0 else -1 if limit is None else limit     # -1: a limit in a variable
            words = words[1:]
        elif name in shell.WRAPPERS and name != "xargs":
            words = words[1:]
            while words and (words[0].startswith("-") or shell.ASSIGN.match(words[0])):
                words = words[2 if words[0] in shell.WRAPPER_VALUE_FLAGS else 1:]
        elif shell.tool_runner(words):
            words = shell.tool_runner(words)
        elif name == "perl" and any(re.search(r"\balarm\b", w) for w in words[1:4]):
            return words, -1
        else:
            break
    return words, limit


def temporary(path: str, cwd: str) -> Path | None:
    p = Path(os.path.realpath(os.path.join(cwd or ".", os.path.expanduser(path))))
    roots = {os.path.realpath(r) for r in ("/tmp", "/private/tmp", tempfile.gettempdir())}
    try:
        return p if any(str(p).startswith(r + os.sep) for r in roots) and p.is_file() and p.stat().st_size < 65536 else None
    except OSError:
        return None


def variables(segments: list[list[str]], env: dict) -> dict:
    """`env` with what the line assigns, so a script named through a variable is found."""
    env = dict(env)
    for words in segments:
        for w in words[1:] if words[:1] == ["export"] else words:
            m = shell.ASSIGN.match(w)
            if not m:
                break
            env[m[1]] = shell.expand(m[2], env)
    return env


def fed(bodies: list[tuple[str, str]], text: str = "", background: bool = False) -> list[tuple[str, float | None]]:
    """[(heredoc text that a shell runs, the time limit on that shell)]: what is handed to a shell, or
    written to a file that `text`, the same command line, then runs and waits for (background: or does
    not). Text only written to a file waits for nobody."""
    out = []
    lines = [deadline(words) for words, end in parts(shell.tokens(text)) if background or end != "&"]
    for opener, body in bodies:
        shells = [limit for words, limit in map(deadline, shell.segments(opener))
                  if words and os.path.basename(words[0]) in shell.SHELLS]
        files = {os.path.basename(f) for f in re.findall(r">>?[ \t]*[\"']?([^\s\"'<>|;&]+)|\btee[ \t]+(?:-a[ \t]+)?[\"']?([^\s\"'<>|;&]+)", opener)
                 for f in f if f}
        shells += [limit for words, limit in lines if words and files and (
            os.path.basename(words[0]) in shell.SHELLS and any(os.path.basename(w) in files for w in words[1:])
            or "/" in words[0] and os.path.basename(words[0]) in files and re.match(r"#!.*\b(ba|z|da)?sh\b", body))]
        out += [(body, None if None in shells else shells[0])] if shells else []
    return out


def problem(command: str, cwd: str = "", depth: int = 0, env: dict | None = None) -> tuple[str, str] | None:
    """("loop" | "long" | "serves" | "watches", what) for the first wait with no fair deadline."""
    text, bodies = shell.heredocs(prepared(command))
    text, nested = shell.scan(text)
    nested += [body for body, limit in fed(bodies) if limit is None]
    toks = shell.tokens(text)
    for a, b in spans(toks):
        wait = measure(toks[a:b + 1])
        if wait == float("inf"):
            return "loop", " ".join(toks[a:b + 1]).replace("\n", ";")[:90]
        if wait and wait > LIMIT:
            return "long", f"this loop can wait {spoken(wait)}"
    raw = shell.segments(text)
    env = variables(raw, session_env(command) if env is None else env)
    segs = [deadline(s) for s in raw]
    stops = any(w and (os.path.basename(w[0]) in ("pkill", "killall", "trap") or
                       (os.path.basename(w[0]) == "kill" and "-0" not in w)) for w, _ in segs)
    for words, limit in segs:
        if not words:
            continue
        prog = os.path.basename(words[0])
        runs_shell = prog in shell.SHELLS or prog == "eval"
        never = endless(words)
        if limit is not None:
            if limit > LIMIT and (runs_shell or prog == "sleep" or (never and never[0] == "watches")):
                return "long", f"`timeout` lets this wait {spoken(limit)}"
            if limit != float("inf"):
                continue                     # ended by its own deadline
        if prog == "sleep" and len(words) > 1 and (seconds(words[1]) or 0) > LIMIT:
            return "long", f"this sleeps {spoken(seconds(words[1]))}"
        if never and not stops:
            return never
        if runs_shell:
            code = next((words[k + 1] for k, w in enumerate(words[:-1]) if k and re.fullmatch(r"-[a-z]*c", w)), None)
            if prog == "eval":
                nested.append(" ".join(words[1:]))
            elif code is not None:
                nested.append(code)
            elif script := next((w for w in words[1:] if not w.startswith("-")), None):
                nested += read(shell.expand(script, env), cwd)
        elif "/" in words[0]:
            nested += [body for body in read(shell.expand(words[0], env), cwd) if re.match(r"#!.*\b(ba|z|da)?sh\b", body)]
    if depth < 3:
        for body in nested:
            found = problem(body, cwd, depth + 1, env)
            if found:
                return found
    return None


def read(script: str, cwd: str) -> list[str]:
    path = temporary(script, cwd)
    return [path.read_text(errors="replace")] if path else []


RULES = common.model_rules()
PAUSE = RULES.get("agent_pause_seconds", 280)
DURATION = re.compile(r"(\d+(?:\.\d+)?)([smhd]?)")


IDLE = {"sleep", "echo", "printf", "date", "test", "[", "[[", "((", "true", "false", ":", "gh", "cat", "tail", "head", "ls",
        "grep", "wc", "continue", "fi", "done", "jq", "awk", "sed", "ps", "pgrep", "kill", "stat", "du", "df", "ping", "nc", "cd",
        "egrep", "rg", "cut", "tr", "sort", "uniq", "find", "tee", "export", "local", "set"}
ASKS = {"curl", "wget", "git"}         # a request that changes nothing asks how things stand
SENDS = re.compile(r"-[a-zA-Z]*[dFT]|--(data|form|json|upload-file|post-)\S*|-X(?!GET|HEAD)\w+")
GIT_ASKS = {"fetch", "pull", "ls-remote", "log", "status", "rev-parse", "show", "diff", "branch", "remote"}


def only_asks(run: list[str], item: str) -> bool:
    """Whether a step of a loop looks at something and does nothing. Fetching a different thing at
    each turn (`for f in a b; do curl $f`) is work: `item` is the loop's own variable."""
    prog, args = shell.program(run)
    if prog in IDLE:
        return True
    if prog not in ASKS or item and any(re.search(rf"\$\{{?{item}\b", a) for a in args):
        return False
    if prog == "git":
        words = [a for i, a in enumerate(args) if not a.startswith("-") and (not i or args[i - 1] not in ("-C", "-c"))]
        return bool(words) and words[0] in GIT_ASKS
    sent = [v for v in shell.values(args, "-X", "--request") if v.upper() not in ("GET", "HEAD")]
    return not sent and not any(SENDS.fullmatch(a) for a in args)


def parts(toks: list[str]):
    """(words, the punctuation that ends them) for each command."""
    words = []
    for t in toks:
        if t and all(c in shell.PUNCT for c in t):
            if words:
                yield words, t.replace("\n", "") or ";"
            words = []
        else:
            words.append(t)
    if words:
        yield words, ""


def works(loop: list[str]) -> bool:
    """Whether a loop runs a fixed number of steps and does something at each (driving a Roku
    with its remote), which is work and not a wait: nothing in it can end it early."""
    if "do" not in loop or {"break", "exit", "return"} & set(loop):
        return False
    head = loop[1:loop.index("do")]
    if loop[0] != "for" and not (head and head[0] in ("[", "[[", "((", "test") and COMPARE & set(head)):
        return False
    item = loop[1] if loop[0] == "for" and re.fullmatch(r"[A-Za-z_]\w*", loop[1]) else ""
    body, adding = [], False                 # without what is inside (( )), which is a sum and not a command
    for t in loop[loop.index("do") + 1:-1]:
        if "((" in t and all(c in shell.PUNCT for c in t):
            adding = True
        elif adding and "))" in t:
            adding, t = False, t.split("))", 1)[1] or ";"
        if not adding:
            body.append(t)
    for words, _ in parts(body):
        run = deadline(words)[0]
        if run and not shell.ASSIGN.match(run[0]) and not only_asks(run, item):
            return True
    return False


PIECES = r"&&|\|\||;;|[<>]+&?|&>+|[();|&\n]"


def foreground(toks: list[str]) -> list[str]:
    """The tokens without each `( ... ) &` and `{ ...; } &`, which whoever runs the line does not wait for."""
    flat, adding = [], False
    for n, t in enumerate(toks):
        if not t or not all(c in shell.PUNCT for c in t):
            flat.append(t)
            continue
        if t.endswith("((") and "))" in next((u for u in toks[n + 1:] if u and ")" in u and all(c in shell.PUNCT for c in u)), ""):
            adding, t = True, t[:-2]         # (( )) is a sum: its brackets stay together
            flat += re.findall(PIECES, t) + ["(("]
            continue
        if adding and "))" in t:
            adding, t = False, t.split("))", 1)[1]
            flat.append("))")
        flat += re.findall(PIECES, t)
    out, opened = [], []
    command, i = True, 0
    while i < len(flat):
        t = flat[i]
        if t == "(" or t == "{" and command:
            opened.append((t, len(out)))
        elif opened and (t == ")" and opened[-1][0] == "(" or t == "}" and command and opened[-1][0] == "{"):
            began = opened.pop()[1]
            if backgrounded(flat, i):
                del out[began:]
                while flat[i] != "&":
                    i += 1
                i, command = i + 1, True
                continue
        out.append(t)
        command = t in NEXT_IS_COMMAND or t == "{" or (bool(t) and all(c in shell.PUNCT for c in t) and not set(t) & set("<>"))
        i += 1
    return out


def backgrounded(toks: list[str], done: int) -> bool:
    for t in toks[done + 1:]:
        if t and all(c in shell.PUNCT for c in t):
            if t.replace("\n", "") == "&":
                return True
            if set(t) & set(";\n|") or t == "&&":
                return False
    return False


def longest(command: str, cwd: str = "", cap: float = float("inf"), depth: int = 0, env: dict | None = None) -> float:
    """How long the loops, sleeps, and watchers in this line keep whoever runs it waiting, in
    seconds, one after another. A `timeout` around a loop or a sleep ends it; a `timeout` around
    work is no wait and counts nothing. Work, and what is put in the background, are no wait."""
    text, here = shell.heredocs(prepared(command))
    written = text
    text, nested = shell.scan(text)
    toks = shell.tokens(text)
    joins = any(words[0] == "wait" for words, _ in parts(toks))       # `... & wait` waits after all
    toks = toks if joins else foreground(toks)
    given = fed(here, written, background=joins)
    total = best = 0.0
    for a, b in spans(toks):
        if works(toks[a:b + 1]) or (backgrounded(toks, b) and not joins):
            continue
        wait = measure(toks[a:b + 1])
        if wait == 0:
            continue
        if wait is None or wait == float("inf"):
            wait = cap if cap != float("inf") else 0
        total += min(wait, cap)
    raw = shell.segments(text)
    env = variables(raw, session_env(command) if env is None else env)
    inside = 0
    commands = list(parts(toks))
    for n in range(len(commands) - 2, -1, -1):                        # `a && b &` puts both in the background
        if commands[n][1] in ("&&", "||", "|") and commands[n + 1][1] == "&":
            commands[n] = (commands[n][0], "&")
    for words, end in commands:
        for w in words:
            inside += w in OPENERS
            if w not in shell.KEYWORDS:
                break
        closing = words[0] == "done"
        words, limit = deadline(words)
        if closing:
            inside -= 1
        if not words:
            continue
        under = min(cap, limit) if limit is not None and limit > 0 else cap
        prog = os.path.basename(words[0])
        if prog == "sleep" and len(words) > 1 and inside <= 0 and (end != "&" or joins):
            total += min(seconds(words[1]) or 0, under)
        never = endless(words)
        name, args = shell.program(words)
        if name == "gh" and args[:2] == ["event", "listen"]:      # its own deadline is the wait
            stated = [m for v in shell.values(args, "--timeout") if (m := DURATION.fullmatch(v))]
            own = float(stated[0][1]) * UNITS[stated[0][2]] if stated else float("inf")
            best = max(best, min(own, under)) if min(own, under) != float("inf") else best
        elif never and never[0] == "watches" and under != float("inf") and end != "&":
            best = max(best, under)
        if depth < 3 and (prog in shell.SHELLS or prog == "eval"):
            code = next((words[k + 1] for k, w in enumerate(words[:-1]) if k and re.fullmatch(r"-[a-z]*c", w)), None)
            if prog == "eval":
                nested.append(" ".join(words[1:]))
            elif code is not None:
                nested.append(code)
            elif named := next((w for w in words[1:] if not w.startswith("-")), None):
                nested += read(shell.expand(named, env), cwd)
            if end != "&" or joins:
                total += max([0.0, *(longest(n, cwd, under, depth + 1, env) for n in nested)])
            nested = []
    if depth < 3:
        best = max([best, *(longest(n, cwd, cap, depth + 1, env) for n in nested),
                    *(longest(body, cwd, min(cap, limit) if limit and limit > 0 else cap, depth + 1, env) for body, limit in given)])
    return max(best, min(total, cap))


def a_look(command: str) -> tuple[str, str] | None:
    """(pull request number, repository) when this command asks GitHub how checks or runs stand;
    ("", "") when it does not say. A log being read is not a look, and neither is a state question on
    the line that opened, merged, or pushed: refusing that would refuse the work with it."""
    acted = False
    for argv, _ in shell.commands(command):
        if not argv:
            continue
        prog, args = shell.program(argv)
        acted = acted or prog == "git" and "push" in args or prog == "gh" and "pr" in args[:1] and bool(ACTS & set(args[1:2]))
        if prog in ("curl", "wget"):
            url = next((a for a in args if "api.github.com/" in a), "")
            if not url or {"-d", "--data", "-X", "--request"} & set(args) or "/logs" in url \
                    or not (STANDS.search(url) or PULL.search(url) or url.endswith("/graphql")):
                continue
            found = re.search(r"repos/([^/\s]+/[^/\s]+)/", url)
            number = PULL.search(url)
            return (number[1] if number else ""), (found[1] if found else "")
        if prog != "gh" or any(a.startswith("--log") for a in args):
            continue
        repo = next(iter(shell.values(args, "-R", "--repo")), "")
        words, skip = [], False
        for a in args:
            if not skip and not a.startswith("-"):
                words.append(a)
            skip = a in ("-R", "--repo")
        api = words[:1] == ["api"]
        shown = " ".join(shell.values(args, "--jq", "-q"))
        sent = {"-X", "--method"} & set(args)
        looks = (words[:1] == ["run"] and words[1:2] in (["list"], ["view"], ["watch"])
                 or words[:1] == ["pr"] and words[1:2] in (["checks"], ["status"])
                 or words[:2] == ["pr", "view"] and asks_state(args) and not confirms(acted, args, command)
                 or words[:2] == ["event", "listen"]
                 or api and any(STANDS.search(a) and "/logs" not in a for a in words[1:])
                 or api and not sent and any(PULL.search(a) for a in words[1:]) and (not shown or "merge" in shown or "state" in shown)
                 or api and "graphql" in words and any(FIELDS.search(a) for a in args))
        if looks:
            number = next((w for w in words[2:3] if w.isdigit()), "")
            found = re.search(r"repos/([^/\s]+/[^/\s]+)/", " ".join(words))
            if not number and (pull := PULL.search(" ".join(words))):
                number = pull[1]
            return number, repo or (found[1] if found else "")
    return None


ACTS = {"create", "merge", "edit", "close", "reopen", "ready", "comment", "review", "update-branch"}


def confirms(acted: bool, args: list[str], command: str) -> bool:
    """Whether a state question only confirms what its own line did. One that waits first, or asks how
    the checks stand, is a look."""
    return acted and not any(FIELDS.search(a) for a in args) and not re.search(r"\bsleep\b", command)


def asks_state(args: list[str]) -> bool:
    """Whether a `gh pr view` asks how the pull request stands, and not what it says: fields that are
    read once (its text, its files) are not a look. With no --json it prints both (see `looked`)."""
    fields = {f.strip() for v in shell.values(args, "--json") for f in v.split(",")}
    if any(FIELDS.search(a) for a in args):
        return True
    if not fields:
        return not {"--comments", "-c", "--web", "-w", "--help"} & set(args)
    return bool(fields & STATE) and not fields - STATE - ABOUT


STATE = {"state", "mergedAt", "mergedBy", "mergeCommit", "closed", "closedAt", "reviewDecision"}
ABOUT = {"number", "title", "url", "id", "isDraft", "headRefName", "headRefOid", "baseRefName", "updatedAt", "createdAt", "author"}
STANDS = re.compile(r"actions/runs|check-runs|check-suites|/commits/[^/]+/status")
PULL = re.compile(r"repos/[^/\s]+/[^/\s]+/pulls/(\d+)(?:\?|$|\s)")
FIELDS = re.compile(r"statusCheckRollup|mergeStateStatus|mergeable|checkSuites|checkRuns")


def reads_it(command: str) -> bool:
    """Whether the look in this command is a `gh pr view` that prints the pull request's text."""
    views = [shell.program(argv)[1] for argv, _ in shell.commands(command) if argv and shell.program(argv)[0] == "gh"]
    return bool(views) and all(args[:2] == ["pr", "view"] and "--json" not in " ".join(args) for args in views)


def looked(data: dict, command: str) -> str | None:
    """Why this look at GitHub is refused, or None after writing it down."""
    found = a_look(command)
    if not found or (not data.get("agent_id") and (data.get("tool_input") or {}).get("run_in_background")):
        return None
    limits = RULES.get("looks") or {}
    model = str(data.get("model") or "").lower()
    family = next((f for f in ("fable", "opus", "sonnet", "haiku") if f in model), "sonnet")
    allowed = limits.get(data.get("agent_type") or "", limits.get(family, 3))
    window = RULES.get("looks_minutes", 30) * 60
    who = re.sub(r"[^A-Za-z0-9_-]", "", f"{data.get('session_id')}-{data.get('agent_id') or 'main'}")
    path = common.state_dir() / "looks" / f"{who}.json"
    target = f"{found[1]}#{found[0]}"
    with common.locked("looks"):
        now = time.time()
        if reads_it(command):                # `gh pr view 12` the first time is for what it says
            read = common.read_json(path.with_suffix(".read"), {}) or {}
            if now - read.get(target, 0) >= window:
                common.write_json(path.with_suffix(".read"), {**read, target: now})
                return None
        times = [t for t in common.read_json(path, []) or [] if now - t < window]
        if len(times) < allowed:
            common.write_json(path, times + [now])
            return None
    number, repo = found
    target = f"{repo}#{number or '<n>'}" if repo else f"<owner/name>#{number or '<n>'}"
    said = f"that is more than {allowed} look(s) at GitHub in {window // 60} minutes, and each one rereads the whole conversation."
    if data.get("agent_id"):
        return f"{said} Hand back now, with `pending: land {target}`. The session waits for free."
    script = Path(__file__).resolve().parent / "land.py"
    return (f"{said} Run `python3 {script} {number or '<n>'}" + (f" -R {repo}" if repo else " -R <owner/name>") +
            "` in the background. It merges or quotes the failure, and wakes you once.")


def busy(command: str) -> float:
    """How long the loops taken for work pause between their steps: a program the guard does not know
    (`python3 check.py`) may be a poll, which cannot be told from here, so it is allowed and written down."""
    text, _ = shell.scan(shell.heredocs(prepared(command))[0])
    toks = shell.tokens(text)
    return sum(measure(toks[a:b + 1]) or 0 for a, b in spans(toks) if works(toks[a:b + 1]))


def limiter(secs: int) -> str:
    """How this machine puts a deadline on a command."""
    name = next((n for n in ("timeout", "gtimeout") if shutil.which(n)), None)
    return f"{name} {secs}" if name else f"perl -e 'alarm shift; exec @ARGV' {secs}"


def advice(kind: str, what: str) -> str:
    after = "If the deadline passes, stop, and report what is pending instead of waiting again."
    waits = (f"Bound it: `{limiter(1200)} bash -c '<the loop>'`, or `for i in $(seq 40); do <check> && break; sleep 30; done`. "
             "For a check on GitHub, a session runs the fleet's `land.py <n>` in the background; an agent pushes, hands "
             "back `pending: land <repo>#<n>`, and ends. "
             f"The Monitor tool also ends by itself. {after}")
    if kind == "loop":
        return f"this loop has no deadline and runs until what it waits for happens, if ever: `{what}`. {waits}"
    if kind == "long":
        return f"{what}; the most is {spoken(LIMIT)}. {waits}"
    if kind == "watches":
        return f"`{what}` has no deadline. Start it with one: `{limiter(1200)} {what} ...`. {after}"
    return (f"`{what}` runs until something stops it, and has outlived sessions by days. Start it with a deadline: "
            f"`{limiter(3600)} {what} ...`, or stop it with `kill` in the same command line.")


def waits_in_land(command: str) -> bool:
    """land.py waits up to 90 minutes, which is a session's to do."""
    for argv, _ in shell.commands(command):
        ran = shell.harness(argv) if argv else None
        if ran and os.path.basename(ran[0]) == "land.py" and not {"-h", "--help"} & set(ran[1]):
            stated = shell.values(ran[1], "--minutes")
            if not stated or not re.fullmatch(r"[0-4](\.\d+)?", stated[-1]):
                return True
    return False


def monitor(data: dict) -> str | None:
    """A Monitor inside an agent is a wait like any other; a session's is how it is woken."""
    given = data.get("tool_input") or {}
    if not data.get("agent_id"):
        return None
    if a_look(str(given.get("command") or "")):
        return ("an agent does not watch GitHub. Hand back now, with `pending: land <repo>#<n>`. The session waits "
                "for free.")
    if given.get("persistent") or (given.get("timeout_ms") or 300000) > 300000:
        return "an agent's cache ends after 5 minutes. Give the Monitor `timeout_ms: 270000`, or hand back with `pending:`."
    return None


def main(data: dict) -> None:
    if data.get("tool_name") == "Monitor" and not common.guards_off():
        if why := monitor(data):
            common.deny(f"Blocked by the fleet wait guard: {why} {common.SWITCH}")
        return
    if data.get("tool_name") != "Bash" or common.guards_off():
        return
    command = str((data.get("tool_input") or {}).get("command") or "")
    found = problem(command, data.get("cwd") or "")
    why = advice(*found) if found else None
    background = (data.get("tool_input") or {}).get("run_in_background")
    if not why and data.get("agent_id") and waits_in_land(command):
        why = "land.py is the session's wait. Push, hand back `pending: land <repo>#<n>`, and end."
    if not why and data.get("agent_id") and not background and longest(command, data.get("cwd") or "") > PAUSE:
        why = ("an agent's cache ends after 5 minutes, and the next turn then pays for the whole conversation. Wait "
               "270 seconds at a time, or hand back with `pending:`. For a check on GitHub, push, hand back "
               "`pending: land <repo>#<n>`, and end.")
    elif not why and data.get("agent_id") and not background and PAUSE < busy(command) < float("inf"):
        common.note_doubt("wait guard", "a long loop that may be a poll")
    why = why or looked(data, command)
    if why:
        common.deny(f"Blocked by the fleet wait guard: {why} {common.SWITCH}")


if __name__ == "__main__":
    common.run_guard("wait_guard", main)
