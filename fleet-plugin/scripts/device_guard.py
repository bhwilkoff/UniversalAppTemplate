#!/usr/bin/env python3
"""PreToolUse guard for Bash: the device rules are enforced here, not remembered.

Generalized from Ear Drama's .claude/hooks/device-guard.py. It reads what a command
runs (each program and its arguments), so a commit message or a search that only
mentions a simulator or a device is not a command that uses one.

  * config.json "simulators": "never"  -> no booting or creating a simulator or
    emulator, and no xcodebuild aimed at a simulator.
  * config.json "browser_sound": "muted" -> no automated browser without --mute-audio.
  * A command that addresses a device in ~/.device-bench.json needs this session's
    lease; a device marked never-touch is always refused. A device the guard cannot
    read out of the command (a variable, a transport number, an id not on the bench)
    is refused too: it may be one of those.
  * An app-only device (the owner's phone) may be installed to, have this app opened,
    be screenshotted, and have this app stopped. The template's tools/apple_device.py
    enforces the same list, for what happens inside a script. The one other way in is this
    plugin's `shots.py run --lane duo` and `shots.py lend duo`, alone on its line (DUO_SHOTS).
  * Before a device command, the matching section of the app's
    docs/DEVICE-HARNESSES.md is added as context, once per section per session.
"""
from __future__ import annotations

import os
import plistlib
import re
import shlex
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import common  # noqa: E402

PUNCT = "();<>|&\n"
SHELLS = {"sh", "bash", "zsh", "dash"}
KEYWORDS = {"then", "do", "else", "elif", "if", "while", "until", "!", "{", "}", "time", "done", "fi"}
# Programs that run another program; the value is how many leading operands are theirs.
WRAPPERS = {"sudo": 0, "env": 0, "nohup": 0, "nice": 0, "command": 0, "exec": 0, "xargs": 0, "arch": 0,
            "time": 0, "caffeinate": 0, "stdbuf": 0, "sandbox-exec": 0, "taskpolicy": 0, "timeout": 1, "gtimeout": 1}
WRAPPER_VALUE_FLAGS = {"-c", "-f", "-n", "-u", "-I", "-P", "-s", "-k", "-t", "-w", "-o", "-arch"}
# Python tools that run another program: `uv run [flags] CMD`. uvx has no verb.
TOOL_RUNNERS = {"uv": "run", "poetry": "run", "pipenv": "run", "pdm": "run", "hatch": "run", "pipx": "run", "uvx": ""}
TOOL_RUNNER_VALUES = {"--with", "--with-editable", "--with-requirements", "--python", "-p", "--project", "-P",
                      "--directory", "-C", "--extra", "--group", "--only-group", "--no-group", "--env-file", "--index",
                      "--index-url", "-i", "--default-index", "--extra-index-url", "--find-links", "-f",
                      "--package", "--from", "--spec", "--cache-dir", "--config-file", "--color", "-e", "--env",
                      "--refresh-package", "--upgrade-package", "--reinstall-package", "--no-extra", "-w"}
# Programs that only carry text: what they are handed is not run.
TEXT_PROGRAMS = {"echo", "printf", "grep", "egrep", "rg", "git", "gh", "cat", "ls", "sed", "awk",
                 "head", "tail", "less", "jq", "wc", "find", "diff", "tee", "cp", "mv", "code",
                 "sort", "uniq", "cut", "tr", "test", "[", "cd", "export", "read", "for", "case"}
BROWSERS = {"google chrome", "google chrome canary", "google-chrome", "google-chrome-stable", "chrome",
            "chromium", "chromium-browser", "chrome-headless-shell", "headless_shell", "$chrome", "${chrome}"}
BROWSER_AUTOMATION = ("--remote-debugging", "--headless", "--screenshot", "--user-data-dir")
# Programs that can reach a device when handed its identifier or address.
DRIVERS = {"adb", "fastboot", "devicectl", "xcodebuild", "xctrace", "atvremote", "atvscript", "ios-deploy",
           "cfgutil", "scrcpy", "ssh", "scp", "rsync", "sftp", "curl", "wget", "nc", "telnet", "open",
           "pymobiledevice3", "tidevice", "ios"}
ON_DEVICE = {"adb", "devicectl", "atvremote", "atvscript", "ios-deploy"}      # in a Makefile, where no id can be read
# adb's own verbs, which drive no device. Every other one does.
ADB_HOST_COMMANDS = {"", "devices", "version", "help", "start-server", "kill-server", "connect", "disconnect",
                     "pair", "mdns", "keygen", "host-features", "server-status", "reconnect"}
# All an app-only device may be asked to do: install, open the app, screenshot, stop.
APP_ONLY = {("device", "install", "app"), ("device", "process", "launch"), ("device", "process", "terminate"),
            ("device", "capture", "screenshot"), ("device", "info", "processes"), ("device", "info", "displays")}
# Its options with a value, and those without. One not listed here is refused, because
# the guard could not tell the option's value from the app the command opens.
VALUE_FLAGS = {"--device", "-d", "--timeout", "-t", "--json-output", "-j", "--log-output", "-l", "-e",
               "--environment-variables", "--payload-url", "--destination", "--display-unique-id"}
BARE_FLAGS = {"--terminate-existing", "--activate", "--no-activate", "--console", "--start-stopped", "-q",
              "--quiet", "-v", "--verbose"}
# Harness scripts an app-only device may be handed, and tools that only read or write a list.
APP_ONLY_SCRIPTS = {"ios_run.py", "apple_device.py", "atv_shot.sh"}
LIST_TOOLS = {"lease.py", "devlease.py", "bench.py"}
ENFORCES = "APP_ONLY_VERBS"      # in a tools/apple_device.py that itself keeps to that list
DEVICE_CODE = re.compile(r"devicectl|apple_device|idevice|xcodebuild|xctrace|mobiledevice|subprocess|os\.system|child_process")
# Tools for iPhones that take whichever one is plugged in when no id is given.
NAMELESS = re.compile(r"idevice(?!_id$).*|tidevice|pymobiledevice3|ios-deploy")
# Harness scripts that drive a device whatever their command says: the newest guard is asked for first.
DEVICE_SCRIPTS = {"adb_run.py", "apple_device.py", "atv_run.py", "atv_scenario.py", "atv_shot.sh", "atv_teardown.sh",
                  "gtv_scenario.py", "ios_run.py", "ios_scenario.py", "qa_suite.py", "roku_playback_audit.py",
                  "roku_run.py", "roku_sweep.py", "verify_tv_focus.sh"}
MAX_SECTION, MAX_TOTAL = 3500, 9000
# The owner allowed the screen pictures' Duo mode on the phone (January 1, 2027): it installs our capture copy, opens it,
# takes pictures, and removes it. The whole line is matched, so nothing can ride along, and no session lease is asked
# for: the lane takes its own, and it runs only inside a loan.
_WORD = r"""(?:"[^"$`\\\n]*"|'[^'\n]*'|[\w./~+-]+)"""
DUO_SHOTS = re.compile(
    rf"(?:cd +(?P<cd>{_WORD}) *&& *)?(?:/usr/bin/|/opt/homebrew/bin/)?python3 +(?P<script>{_WORD}) +"
    rf"(?:run +--lane[ =]duo(?: +--again| +--max-minutes[ =]\d+| +--(?:only|root)[ =](?!-){_WORD})*"
    r"|lend +duo(?: +--minutes[ =]\d+| +--end)?)"
    r"(?: +2>&1)?(?: *\| *(?:tail|head)(?: +-n)?(?: *-?\d+)?)?")
OUR_SHOTS = Path(__file__).resolve().with_name("shots.py")


def heredocs(command: str):
    """(command without heredoc bodies, [(line that opened it, body)])."""
    lines, kept, bodies, i = command.split("\n"), [], [], 0
    while i < len(lines):
        line = lines[i]
        kept.append(line)
        i += 1
        for m in re.finditer(r"(?<!<)<<(?!<)-?\s*\\?(['\"]?)([A-Za-z_]\w*)\1", line):
            body = []
            while i < len(lines) and lines[i].strip() != m[2]:
                body.append(lines[i])
                i += 1
            i += 1
            bodies.append((line, "\n".join(body)))
    return "\n".join(kept), bodies


def scan(text: str):
    """Read quoting the way a shell does. Returns the text without comments and with
    each $( ) or backtick replaced by a placeholder, and what those would run.
    Nothing inside single quotes runs."""
    out, inner, i, quote, n = [], [], 0, "", len(text)
    while i < n:
        ch = text[i]
        if quote == "'":
            out.append(ch)
            quote = "" if ch == "'" else quote
        elif ch == "\\" and i + 1 < n:
            out.append(text[i:i + 2])
            i += 1
        elif ch == "$" and text[i + 1:i + 2] == "(" and text[i + 2:i + 3] != "(":
            depth, j, q = 1, i + 2, ""
            while j < n and depth:
                c = text[j]
                if q:
                    q = "" if c == q else q
                elif c in "'\"":
                    q = c
                elif c == "(":
                    depth += 1
                elif c == ")":
                    depth -= 1
                j += 1
            inner.append(text[i + 2:j - 1] if not depth else text[i + 2:])
            out.append("__SUB__")
            i = j - 1
        elif ch == "`":
            end = text.find("`", i + 1)
            end = n if end < 0 else end
            inner.append(text[i + 1:end])
            out.append("__SUB__")
            i = end
        elif ch == '"':
            out.append(ch)
            quote = "" if quote == '"' else '"'
        elif ch == "'" and not quote:
            out.append(ch)
            quote = "'"
        elif ch == "#" and not quote and (i == 0 or text[i - 1] in " \t\n;&|("):
            end = text.find("\n", i)
            i = (n if end < 0 else end) - 1
        else:
            out.append(ch)
        i += 1
    return "".join(out), inner


def tokens(command: str) -> list[str]:
    try:
        lex = shlex.shlex(command, posix=True, punctuation_chars=PUNCT)
        lex.whitespace, lex.whitespace_split, lex.commenters = " \t\r", True, ""
        return list(lex)
    except ValueError:                       # unbalanced quotes: split plainly
        return [t for t in re.split(r"([;&|\n()])|[ \t]+", command) if t]


def segments(command: str) -> list[list[str]]:
    out, current = [], []
    for t in tokens(command):
        if t and all(c in PUNCT for c in t):
            if current:
                out.append(current)
            current = []
        else:
            current.append(t)
    if current:
        out.append(current)
    return out


def tool_runner(words: list[str]) -> list[str] | None:
    """What `uv run ...` and its like run; None when this is not one."""
    verb = TOOL_RUNNERS.get(os.path.basename(words[0]))
    if verb is None:
        return None
    rest = words[1:]

    def flags():
        while rest and rest[0].startswith("-"):
            flag = rest.pop(0)
            if flag in ("-m", "--module"):
                rest[:0] = ["python3", "-m"]
                return
            if flag in TOOL_RUNNER_VALUES and rest:
                rest.pop(0)
    flags()
    if verb:
        if rest[:1] != [verb]:
            return None
        rest.pop(0)
        flags()
    return rest


HELD = "__BUILD_SLOT__"          # set for what `devlease.py build` runs, so build_guard.py lets it be


def slot_runner(words: list[str]) -> list[str] | None:
    """What `python3 .../devlease.py build -- ...` runs; None when this is not one."""
    rest = words[1:] if re.match(r"python[\d.]*$", os.path.basename(words[0])) else words
    if [os.path.basename(w) for w in rest[:2]] != ["devlease.py", "build"]:
        return None
    rest = rest[2:]
    while rest and re.match(r"--(minutes|wait)\b", rest[0]):
        rest = rest[1 if "=" in rest[0] else 2:]
    return (rest[1:] if rest[:1] == ["--"] else rest) or None


ASSIGN = re.compile(r"^([A-Za-z_]\w*)=(.*)$", re.S)


def expand(word: str, env: dict) -> str:
    return re.sub(r"\$\{?([A-Za-z_]\w*)\}?", lambda m: env.get(m[1], m[0]), word)


def commands(command: str, env: dict | None = None, depth: int = 0) -> list[tuple[list[str], dict]]:
    """Every program run, as (argv, the variables it sees from this command line),
    looking inside bash -c, eval, $( ), backticks, find -exec, and heredocs fed to a
    shell. What ssh runs happens on another machine, so only the ssh call is listed."""
    env = dict(env or {})
    command = command.replace("\\\n", " ")
    text, bodies = heredocs(command)
    text, nested = scan(text)
    nested += [body for opener, body in bodies
               if any(s and os.path.basename(s[0]) in SHELLS for s in segments(opener))]
    # Code fed to Python or node that reaches for a device is read as an inline script.
    inline = [(["python3", "-c", body], env) for opener, body in bodies
              if re.search(r"(^|[\s/;&|])(python[\d.]*|node)\b[^;&|]*$", opener.split("<<")[0]) and DEVICE_CODE.search(body)]
    out = []
    for words in segments(text):
        local = {}
        while words:
            m = ASSIGN.match(words[0])
            if m:
                local[m[1]] = expand(m[2], env)
                words.pop(0)
            elif words[0] in KEYWORDS:
                words.pop(0)
            elif os.path.basename(words[0]) in WRAPPERS:
                operands = WRAPPERS[os.path.basename(words.pop(0))]
                while words and (words[0].startswith("-") or ASSIGN.match(words[0])):
                    flag = words.pop(0)
                    m = ASSIGN.match(flag)
                    if m:
                        local[m[1]] = expand(m[2], env)
                    elif flag in WRAPPER_VALUE_FLAGS and words:
                        words.pop(0)
                del words[:operands]
            elif tool_runner(words) is not None:
                words = tool_runner(words)
            elif slot_runner(words):
                words = slot_runner(words)
                local[HELD] = "1"
            else:
                break
        if not words:
            env.update(local)                 # a bare assignment stays in the shell
            continue
        prog = os.path.basename(words[0])
        if prog == "export":
            env.update(local)
            for w in words[1:]:
                m = ASSIGN.match(w)
                if m:
                    env[m[1]] = expand(m[2], env)
        seen = {**env, **local}
        words = [expand(w, seen) for w in words]
        if prog in SHELLS:
            for k, w in enumerate(words[1:-1], 1):
                if re.match(r"^-[a-z]*c$", w):
                    nested.append((f"{HELD}=1\n" if HELD in seen else "") + words[k + 1])
                    break
        elif prog == "eval":
            nested.append(" ".join(words[1:]))
        elif prog == "find":
            for k, w in enumerate(words):
                if w in ("-exec", "-execdir") and words[k + 1:]:
                    out.append((words[k + 1:], seen))
        out.append((words, seen))
    out += inline                             # after the line's own commands, so that a `cd` before it counts
    if depth < 3:
        for body in nested:
            out += commands(body, env, depth + 1)
    return out


def program(argv: list[str]) -> tuple[str, list[str]]:
    """The program and its arguments, looking through xcrun."""
    prog, args = os.path.basename(argv[0]), argv[1:]
    if prog == "xcrun":
        while args and args[0].startswith("-"):
            args = args[2:] if args[0] in ("--sdk", "-sdk", "--toolchain") else args[1:]
        if args:
            prog, args = os.path.basename(args[0]), args[1:]
    return prog, args


def values(args: list[str], *flags: str) -> list[str]:
    out = [b for a, b in zip(args, args[1:]) if a in flags]
    return out + [a.split("=", 1)[1] for a in args if "=" in a and a.split("=", 1)[0] in flags]


def simulator_use(argv: list[str]) -> str | None:
    if not argv:
        return None
    prog, args = program(argv)
    if prog == "simctl":
        sub = next((a for a in args if not a.startswith("-")), "")
        if sub in ("boot", "create", "clone") or (sub == "bootstatus" and "-b" in args):
            return "boots or creates a simulator"
    if "Simulator.app" in argv[0] or (prog == "open" and any(
            a.endswith("Simulator.app") or a in ("Simulator", "com.apple.iphonesimulator") for a in args)):
        return "opens the Simulator app"
    if (prog == "emulator" and any(a == "-avd" or a.startswith("@") for a in args)) \
            or (prog == "avdmanager" and "create" in args):
        return "starts or creates an Android emulator"
    if prog == "xcodebuild":
        if any("simulator" in v.lower() for v in values(args, "-destination")):
            return "aims xcodebuild at a simulator destination"
        asks = {"-showBuildSettings", "-list", "-version", "-showsdks", "-showdestinations"}
        if any("simulator" in v.lower() for v in values(args, "-sdk")) and not asks & set(args):
            return "builds or tests for a simulator (-sdk)"
    return None


def loud_browser(argv: list[str]) -> bool:
    if not argv:
        return False
    prog = os.path.basename(argv[0]).lower()
    browser = prog in BROWSERS or (prog == "open" and any(a.lower().removesuffix(".app").split("/")[-1] in BROWSERS
                                                          for a in argv[1:4]))
    return browser and any(a.startswith(BROWSER_AUTOMATION) for a in argv) \
        and not any("--mute-audio" in a for a in argv)


def mentions(group: dict, words) -> bool:
    for ident, prefix in group["ids"]:
        rx = re.compile(r"(?<![\w.])" + re.escape(ident) + ("" if prefix else r"(?!\w|\.\d)"), re.I)
        if any(rx.search(w) for w in words):
            return True
    return False


def called(groups: list, name: str) -> list:
    return [g for g in groups if name.lower() in g["called"]]


def adb_parts(args: list[str]):
    """(serial named, whether by transport number, subcommand after any wait-for-...)."""
    serial, transport, i = None, False, 0
    while i < len(args) and args[i].startswith("-"):
        flag, value = args[i][:2], args[i][2:]
        if flag in ("-s", "-t", "-H", "-P", "-L") and not args[i].startswith("--"):
            if not value:
                i += 1
                value = args[i] if i < len(args) else ""
            serial = value if flag == "-s" else serial
            transport = transport or flag == "-t"
        i += 1
    while i < len(args) and args[i].startswith("wait-for"):
        i += 1
    return serial, transport, args[i] if i < len(args) else ""


def unread(value: str) -> bool:
    """A value only the shell will know: an unset variable or a command's output."""
    return "$" in value or "__SUB__" in value


XCTEST = {"test", "test-without-building"}


def targets(prog: str, args: list[str], env: dict, groups: list):
    """(groups this command reaches, a refusal when it reaches an unnamed one)."""
    words = [*args, *(v for k, v in env.items() if k == "ANDROID_SERIAL")]
    hit = [g for g in groups if mentions(g, words)]
    names, refusal = [], None
    if prog == "adb":
        serial, transport, sub = adb_parts(args)
        serial = serial or env.get("ANDROID_SERIAL") or ""
        android = [g for g in groups if g["platforms"] & {"android", "androidtv", "firetv"}]
        why = None
        if transport:
            why = "a transport number (-t) does not say which device it is"
        elif not serial:
            why = "adb names no device, so it would drive whichever one is connected"
        elif unread(serial):
            why = f"the guard cannot read which device {serial.replace('__SUB__', 'a command substitution')} is"
        elif not mentions_any(android, serial):
            why = f"'{serial}' is not a device on the bench, so no lease can be checked"
        if why and android and (sub not in ADB_HOST_COMMANDS or args[-1:] == ["-s"]):    # xargs adds the rest
            refusal = f"{why}. Name the leased one, written out: adb -s <serial>."
    elif prog == "devicectl":
        names = values(args, "--device", "-d")
        if groups and not names and (args[:1] == ["device"] or args[-1:] == ["--device"]) and not {"-h", "--help"} & set(args):
            refusal = "this devicectl command names no device the guard can read. Write it out: --device <UDID>."
    elif prog == "xcodebuild":
        for dest in values(args, "-destination"):
            if not re.search(r"generic/|platform=(macOS|[^,]*Simulator)", dest, re.I):
                names += re.findall(r"(?:^|,)\s*(?:name|id)=([^,]+)", dest) or (
                    [dest] if unread(dest) and XCTEST & set(args) else [])
    elif prog in ("atvremote", "atvscript"):
        names = values(args, "-n", "--name")
    elif prog in ("xctrace", "cfgutil"):
        names = values(args, "--device", "--id", "-i")
    elif NAMELESS.fullmatch(prog):
        apple = any(g["platforms"] & {"ios", "ipados"} for g in groups)
        names = values(args, "-u", "--udid", *(("-i", "--id") if prog == "ios-deploy" else ()))
        if apple and not names and not hit and not {"-h", "--help", "-v", "--version"} & set(args):
            refusal = (f"{prog} names no device, so it would act on whichever iPhone is connected, and that may be "
                       "the owner's. Name the leased one, written out: -u <UDID>.")
    for name in names:
        found = called(groups, name)
        hit += [g for g in found if g not in hit]
        if not found and not mentions_any(groups, name) and groups:
            refusal = ("the guard cannot read which device this is. Write its UDID or bench name out."
                       if unread(name) else
                       f"'{name}' is not a device on the bench, so no lease can be checked. Use the UDID or a "
                       "bench name; if this is another id of a bench device, add it to that row's identifiers.")
    return hit, refusal


def mentions_any(groups: list, word: str) -> bool:
    return any(mentions(g, [word]) for g in groups)


def harness(argv: list[str]) -> tuple[str, list[str]] | None:
    """(script, its arguments) for a Python, node, or shell script; None for anything else.
    The script is "" when the code is on the command line or standard input."""
    prog, args = os.path.basename(argv[0]), argv[1:]
    if prog.endswith((".py", ".mjs", ".sh")):
        return argv[0], args
    if prog in SHELLS:                       # what -c runs is listed on its own
        at = next((i for i, a in enumerate(args) if not a.startswith("-")), None)
        return (args[at], args[at + 1:]) if at is not None and args[at].endswith(".sh") else None
    if not re.match(r"(python[\d.]*|node)$", prog):
        return None
    for i, a in enumerate(args):
        if a == "-m" and args[i + 1:]:
            return args[i + 1].replace(".", "/") + ".py", args[i + 2:]
        if a in ("-c", "-e", "-"):
            break
        if a.endswith((".py", ".mjs", ".js")):
            return a, args[i + 1:]
    return "", args


def drives(script: str, args: list[str]) -> bool:
    """Whether this run of a harness script reaches a device."""
    if {"-h", "--help"} & set(args):
        return False
    name = os.path.basename(script)
    return name in DEVICE_SCRIPTS or (name == "shots.py" and "run" in args)


def make_drives(argv: list[str], cwd: str) -> bool:
    """Whether `make <target>` runs a harness script or a device's own tool, read from the Makefile's
    recipes for those targets and the ones they need. A target named for a device counts by its name."""
    if os.path.basename(argv[0]) not in ("make", "gmake") or {"-n", "--dry-run", "--help"} & set(argv[1:]):
        return False
    args, wanted, folder, named = argv[1:], [], Path(cwd or "."), ""
    for i, a in enumerate(args):
        before = args[i - 1] if i else ""
        if before in ("-C", "--directory"):
            folder = folder / os.path.expanduser(a)
        elif before in ("-f", "--file"):
            named = a
        elif not a.startswith("-") and "=" not in a and before not in ("-j", "-l"):
            wanted.append(a)
    if any(re.search(r"(?:^|[-_])devices?(?:$|[-_])", w) for w in wanted):
        return True
    book = next((p for n in ([named] if named else ["GNUmakefile", "makefile", "Makefile"]) if (p := folder / n).is_file()), None)
    if not book:
        return False
    rules, at = {}, []
    for line in book.read_text(errors="replace").replace("\\\n", " ").splitlines():
        if line.startswith("\t"):
            for name in at:
                rules[name][1].append(line.strip().lstrip("@-+"))
        elif m := re.match(r"([^\s:#=][^:#=]*):(?!=)([^=#]*)", line):
            at = m[1].split()
            for name in at:
                rules.setdefault(name, ([], []))[0].extend(m[2].split())
        elif line.strip() and not line.startswith("#"):
            at = []
    todo, seen = wanted or [n for n in rules if not n.startswith(".")][:1], set()
    while todo:
        name = todo.pop()
        if name in seen or name not in rules:
            continue
        seen.add(name)
        todo += rules[name][0]
        for ran, _ in commands("\n".join(rules[name][1])):
            script = harness(ran) if ran else None
            if script and drives(*script) or ran and program(ran)[0] in ON_DEVICE:
                return True
    return False


def device_words(args: list[str]) -> tuple[list[str], list[str]]:
    """(what a script's --device or --devices was given, its words that follow no option).
    argparse takes any beginning of an option's name."""
    given, plain, i = [], [], 0
    while i < len(args):
        name, eq, value = args[i].partition("=")
        if len(name) > 2 and "--devices".startswith(name):
            if not eq:
                i += 1
                value = args[i] if i < len(args) else "$"      # xargs adds it
            given += [v.strip() for v in value.split(",") if v.strip()]
        elif not name.startswith("-") and (i == 0 or not args[i - 1].startswith("-")):
            plain.append(args[i])
        i += 1
    return given, plain


def restricted_script(script: str, args: list[str], env: dict, groups: list, cwd: str):
    """(restricted groups this script is handed, why it may not be, or None)."""
    name = os.path.basename(script)
    limited = [g for g in groups if g["never"] or g["app_only"]]
    if name in LIST_TOOLS or not limited:
        return [], None
    given, plain = device_words(args)
    if name == "shots.py":
        given += shots_devices(args)
    lent = [g for g in limited if g["app_only"]]
    if name == "qa_suite.py" and lent and not given and not {"-h", "--help"} & set(args):
        others = ",".join(sorted(g["name"] for g in groups if g not in limited)) or "<names>"
        return [], (f"with no --devices, qa_suite.py takes the whole bench, and {lent[0]['name']} on it is the "
                    f"owner's personal phone. Name the ones to run: --devices {others}.")
    hit = [g for g in limited if mentions(g, [*args, *env.values()])
           or any(g in called(limited, w) for w in given + plain)]
    if lent and not hit and any(unread(w) for w in given) and not self_limiting(script, cwd):
        return [], (f"the guard cannot read which device {name or 'this script'} is given, and it may be "
                    "the owner's personal phone. Write the bench name out.")
    return hit, None


def shots_devices(args: list[str]) -> list[str]:
    """The devices shots.py is given by its own words: a --lane (argparse takes any beginning of it), or a loan."""
    out = [w for w in args if "lend" in args]
    for i, a in enumerate(args):
        flag, eq, value = a.partition("=")
        if len(flag) > 2 and "--lane".startswith(flag):
            out += (value if eq else "".join(args[i + 1:i + 2]) or "$").split(",")
    return out


def self_limiting(script: str, cwd: str) -> bool:
    """Whether this script's own copy of the device code keeps to what the phone is for.
    A repository that has not had the template's update would reboot it after two crashes."""
    try:
        return ENFORCES in (Path(cwd or ".") / os.path.expanduser(script)).with_name("apple_device.py").read_text()
    except (OSError, ValueError):
        return False


def duo_shots(command: str, cwd: str) -> bool:
    """Whether the whole line is this plugin's own Duo pictures or its loan, and nothing else."""
    m = DUO_SHOTS.fullmatch(command.strip())
    if not m:
        return False
    at, script = (os.path.expanduser((m[g] or "").strip("\"'")) for g in ("cd", "script"))
    return (Path(cwd or ".") / at / script).resolve() == OUR_SHOTS


def script_refusal(script: str, args: list[str], cwd: str) -> str | None:
    """Why this script may not be handed an app-only device."""
    name = os.path.basename(script)
    if name == "shots.py":
        return ("of shots.py, only these are for it, each alone on its line: "
                f"python3 {OUR_SHOTS} run --lane duo, and python3 {OUR_SHOTS} lend duo --minutes 60 (or --end)")
    if name not in APP_ONLY_SCRIPTS:
        return f"{name or 'an inline script'} does more than that"
    if name == "apple_device.py" and not {"teardown", "processes"} & set(args[:1] + args[-1:]):
        return "of apple_device.py, only teardown and processes are for it"
    if name != "atv_shot.sh" and not self_limiting(script, cwd):
        return (f"the apple_device.py beside {script} is missing or older than this rule and could reboot the "
                "phone. Update the repository's tools/ from the template first")
    return None


def app_only_refusal(prog: str, args: list[str], group: dict, cwd: str) -> str | None:
    """Why this command is more than install, open the app, screenshot, or stop."""
    if prog == "xcodebuild":
        return "XCUITest can drive any app on it" if XCTEST & set(args) else None
    if prog != "devicectl":
        return f"{prog} is not one of the four things it is for"
    verb, words, i = tuple(args[:3]), [], 3
    removing = verb in (("device", "uninstall", "app"), ("device", "info", "apps"))
    if verb not in APP_ONLY and not removing:
        return f"devicectl {' '.join(verb)} is not one of them"
    if verb[2] == "terminate":           # a number does not say whose process it is
        return ("a process number does not say which app it is. To stop this app: "
                f"python3 tools/apple_device.py teardown --device {group['name']}")
    asked = []
    while i < len(args):
        flag, eq, value = args[i].partition("=")
        if flag == "--bundle-id" and removing:
            asked.append(value if eq else "".join(args[i + 1:i + 2]))
            i += not eq
        elif not flag.startswith("-"):
            words.append(args[i])
        elif flag in VALUE_FLAGS:
            i += not eq
        elif flag not in BARE_FLAGS:
            return f"the guard does not know the option {flag}"
        i += 1
    apps = set(group["apps"]) or set(filter(None, [repo_bundle(cwd)]))
    ours = ", ".join(sorted(apps)) or "none is named"
    if removing:        # a capture build of this app, and nothing else: never the app itself
        named = words if verb[1] == "uninstall" else asked
        theirs = apps | {f"{a}.shots" for a in apps}
        if len(named) != 1 or not named[0].endswith(".shots") or named[0] not in theirs:
            return f"only a capture build of this app (its id ending .shots) may be removed from it or asked about ({ours})"
        return None
    # Only the first word is the app; the rest are handed to it.
    if verb[2] == "launch" and not (words and words[0] in apps):
        return f"only this app may be opened on it ({ours})"
    if verb[2] == "app":
        for path in words or [""]:
            found = app_bundle(path, cwd)
            if found not in apps:
                return (f"only this app may be installed on it ({ours}), and {path or 'no path'} "
                        + (f"is {found}" if found else "cannot be read as a built .app yet; build it in a "
                                                       "command of its own first"))
    return None


def app_bundle(path: str, cwd: str) -> str | None:
    """The bundle identifier inside a built .app."""
    try:
        info = Path(cwd or ".") / os.path.expanduser(path) / "Info.plist"
        return plistlib.loads(info.read_bytes()).get("CFBundleIdentifier")
    except (OSError, ValueError, AttributeError, plistlib.InvalidFileException):
        return None


def repo_bundle(cwd: str) -> str | None:
    here = Path(cwd or ".")
    for p in (here, *here.parents):
        config = p / "tools" / "app_config.py"
        if config.is_file():
            m = re.search(r'^APPLE_BUNDLE_ID\s*=\s*["\']([\w.-]+)["\']', config.read_text(errors="replace"), re.M)
            return m[1] if m else None
    return None


def held_by_us(group: dict, session_id: str) -> tuple[bool, dict | None]:
    """(this session holds it, someone else's lease when another does)."""
    other, ours, pid = None, False, None
    for key in sorted(group["names"]):
        lease = common.live_lease(key)
        if not lease:
            continue
        pid = pid or common.session_pid()
        if (session_id and lease.get("session") == session_id) or common.descends_from(lease.get("pid"), pid):
            ours = True
        else:
            other = lease
    return ours and not other, other


def device_rules(data: dict, cmds) -> str | None:
    """The refusal for the first bench-device rule a command breaks."""
    from commit_guard import session_env
    cwd, command = data.get("cwd") or "", (data.get("tool_input") or {}).get("command") or ""
    groups = common.device_groups(cwd)
    lease_tool = Path(__file__).resolve().parent / "lease.py"
    touched = False
    pictures = duo_shots(command, cwd)
    for argv, env in cmds:
        if not argv:
            continue
        prog, args = program(argv)
        if prog == "cd":                         # what follows is read from there
            to = expand(next((a for a in args if a != "--"), "~"), session_env(command))
            cwd = str(Path(cwd or ".") / os.path.expanduser(to))
            groups = common.device_groups(cwd)
            continue
        if make_drives(argv, cwd):               # what it runs takes its own lease; only the newest guard is asked for here
            touched = True
            continue
        ran = harness(argv)
        if ran:
            hit, refusal = restricted_script(*ran, env, groups, cwd)
            touched = touched or drives(*ran)
        elif prog in DRIVERS or prog.startswith("idevice"):
            hit, refusal = targets(prog, args, env, groups)
        else:
            continue
        touched = touched or bool(hit)
        for g in hit:
            name = g["name"]
            if g["never"]:
                return f"{name} is a personal device that is never touched. There is no override."
            if g["app_only"]:
                if pictures and "duo" in g["called"]:
                    continue
                why = script_refusal(*ran, cwd) if ran else app_only_refusal(prog, args, g, cwd)
                if why:
                    return (f"{name} is the owner's personal phone, on the bench only for its own layout and "
                            f"features: install, open the app, screenshot, stop. No other apps, data, or "
                            f"settings; {why}.")
            mine, other = held_by_us(g, data.get("session_id") or "")
            if not mine:
                who = f" {other.get('owner', 'another session')} holds it; wait or use another device." if other else ""
                return (f"this command addresses {name} and this session holds no lease for it.{who} Take one "
                        f"first: python3 {shlex.quote(str(lease_tool))} take {shlex.quote(name)} --task '<what for>'")
        if refusal:
            return refusal
    if touched:                          # every rule above passed: is it the newest rule?
        import fresh
        return fresh.gate()
    return None


# Command pattern -> runbook headings to add.
CONTEXT = [
    (r"ios_uitest\.py|xcodebuild\s+test(-without-building)?\b.*-destination\s+['\"]?id=",
     ["### XCUITest is the tap tier", "### The arrangement"]),
    (r"ios_run\.py|ios_scenario\.py|devicectl", ["### The arrangement", "### The tools", "### devicectl recipes"]),
    (r"atv_run\.py|atv_scenario|atvremote|pyatv", ["### Wake, power and presses", "### Alive is not frontmost"]),
    (r"\badb\b|adb_run\.py", ["## Android phone"]),
    (r"gtv_scenario\.py", ["## Google TV and Fire TV"]),
    (r"roku_run\.py|roku_sweep\.py|:8060\b", ["## Roku"]),
    (r"qa_suite\.py", ["## The shared tools"]),
    (r"mac_run\.py|macapp\.py", ["## Mac"]),
]


def section(text: str, heading: str) -> str | None:
    lines = text.splitlines()
    start = next((i for i, l in enumerate(lines) if l.strip() == heading), None)
    if start is None:
        return None
    level, out = len(heading) - len(heading.lstrip("#")), [lines[start]]
    for line in lines[start + 1:]:
        m = re.match(r"^(#+)\s", line)
        if m and len(m[1]) <= level:
            break
        out.append(line)
    body = "\n".join(out).strip()
    return body if len(body) <= MAX_SECTION else body[:MAX_SECTION] + "\n[... read the rest in docs/DEVICE-HARNESSES.md]"


def runbook(data: dict, cmds) -> str | None:
    ran = "\n".join(" ".join(a) for a, _ in cmds if a and os.path.basename(a[0]) not in TEXT_PROGRAMS)
    headings = []
    for rx, wanted in CONTEXT:
        if re.search(rx, ran):
            headings += [h for h in wanted if h not in headings]
    if not headings:
        return None
    here = Path(data.get("cwd") or ".")
    book = next((p / "docs" / "DEVICE-HARNESSES.md" for p in (here, *here.parents)
                 if (p / "docs" / "DEVICE-HARNESSES.md").is_file()), None)
    if not book:
        return None
    sid = re.sub(r"[^A-Za-z0-9_-]", "", data.get("session_id") or "nosession")
    seen_path = common.state_dir() / "runbook-seen" / f"{sid}.json"
    seen = common.read_json(seen_path, [])
    text, parts, added, size = book.read_text(errors="replace"), [], [], 0
    for h in headings:
        key = f"{book}:{h}"
        body = None if key in seen else section(text, h)
        if body and size + len(body) <= MAX_TOTAL:
            parts.append(body)
            added.append(key)
            size += len(body)
    if not parts:
        return None
    common.write_json(seen_path, seen + added)
    return ("Runbook check (fleet device guard): read before acting on this device command; a failure "
            "it describes is already solved.\n\n" + "\n\n".join(parts))


SWITCH_WRITERS = {"touch", "tee", "cp", "mv", "ln", "install", "dd", "truncate"}


def writes_switch(text: str, cmds) -> bool:
    """Only the owner flips the kill switch; no agent command creates it."""
    return bool(re.search(r">\s*['\"]?[^\s'\"]*guards-off\b", text)) or any(
        a and os.path.basename(a[0]) in SWITCH_WRITERS and any(w.endswith("guards-off") for w in a[1:])
        for a, _ in cmds)


def main(data: dict) -> None:
    tool, ti = data.get("tool_name"), data.get("tool_input") or {}
    if common.guards_off():
        return
    def deny(why):
        common.deny(f"Blocked by the fleet device guard: {why} {common.SWITCH}")
    owners = "the kill switch is the owner's to flip, not an agent's."
    if tool in ("Write", "Edit"):
        if os.path.basename(ti.get("file_path") or "") == "guards-off":
            deny(owners)
        return
    if tool != "Bash":
        return
    command = ti.get("command") or ""
    cmds = commands(command)
    cfg = common.config()

    if writes_switch(scan(heredocs(command)[0])[0], cmds):
        return deny(owners)
    if cfg.get("simulators") == "never":
        for argv, _ in cmds:
            what = simulator_use(argv)
            if what:
                return deny(f"this command {what}. Owner rule: no simulator or emulator ever runs on this Mac. "
                            "Use a bench device under a lease, build with -destination generic/platform=iOS (or "
                            "the platform), or run the simulator in cloud CI.")
    if cfg.get("browser_sound") == "muted" and any(loud_browser(a) for a, _ in cmds):
        return deny("a browser is being launched for automation without --mute-audio, so it could play aloud "
                    "on the owner's Mac. Add --mute-audio --autoplay-policy=user-gesture-required.")
    refusal = device_rules(data, cmds)
    if refusal:
        return deny(refusal)
    if cfg.get("mac_focus") == "never":      # this Mac only, never cloud CI
        try:
            from mac import focus_rules
        except ImportError:                  # a plugin without the Mac harness
            pass
        else:
            front = held_by_us({"names": {"mac-front"}}, data.get("session_id") or "")[0]
            why = focus_rules.reason(cmds, command, front_held=front)
            if why:
                return common.deny(f"{why} {common.SWITCH}")

    context = runbook(data, cmds)
    if context:
        common.add_context(context)


if __name__ == "__main__":
    common.run_guard("device_guard", main)
