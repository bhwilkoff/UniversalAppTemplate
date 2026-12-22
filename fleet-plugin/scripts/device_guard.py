#!/usr/bin/env python3
"""PreToolUse guard for Bash: the device rules are enforced here, not remembered.

Generalized from Ear Drama's .claude/hooks/device-guard.py. It reads what a command
runs (each program and its arguments), so a commit message or a search that only
mentions a simulator or a device is not a command that uses one.

  * config.json "simulators": "never"  -> no booting or creating a simulator or
    emulator, and no xcodebuild aimed at a simulator.
  * config.json "browser_sound": "muted" -> no automated browser without --mute-audio.
  * A command that addresses a device in ~/.device-bench.json needs this session's
    lease; a device marked never-touch is always refused.
  * Before a device command, the matching section of the app's
    docs/DEVICE-HARNESSES.md is added as context, once per section per session.
"""
from __future__ import annotations

import os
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
            "time": 0, "caffeinate": 0, "stdbuf": 0, "timeout": 1, "gtimeout": 1}
WRAPPER_VALUE_FLAGS = {"-n", "-u", "-I", "-P", "-s", "-k", "-t", "-w", "-o", "-arch"}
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
           "pymobiledevice3", "ideviceinstaller", "idevicescreenshot", "idevicedebug", "idevicebackup2",
           "idevicesyslog", "idevicediagnostics"}
ADB_DEVICE_COMMANDS = {"shell", "install", "install-multiple", "uninstall", "logcat", "push", "pull", "reboot",
                       "exec-out", "exec-in", "forward", "reverse", "root", "remount", "sideload", "emu",
                       "bugreport", "tcpip", "sync", "backup", "restore", "jdwp"}
# All an app-only device may be asked to do: install, open the app, screenshot, stop.
APP_ONLY = {("device", "install", "app"), ("device", "process", "launch"), ("device", "process", "terminate"),
            ("device", "capture", "screenshot"), ("device", "info", "processes"), ("device", "info", "displays")}
MAX_SECTION, MAX_TOTAL = 3500, 9000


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
                    nested.append(words[k + 1])
                    break
        elif prog == "eval":
            nested.append(" ".join(words[1:]))
        elif prog == "find":
            for k, w in enumerate(words):
                if w in ("-exec", "-execdir") and words[k + 1:]:
                    out.append((words[k + 1:], seen))
        out.append((words, seen))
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
    """(serial named, subcommand)."""
    serial, i = None, 0
    while i < len(args) and args[i].startswith("-"):
        if args[i] == "-s" and i + 1 < len(args):
            serial = args[i + 1]
        i += 2 if args[i] in ("-s", "-t", "-H", "-P", "-L") else 1
        if args[i - 2:i - 1] == ["-t"]:
            serial = "transport"
    return serial, args[i] if i < len(args) else ""


def looks_like_id(value: str) -> bool:
    return bool(re.fullmatch(r"[0-9A-Fa-f]{8}-[0-9A-Fa-f-]{8,}|[0-9A-Fa-f]{40}|__SUB__|.*\$.*", value))


def targets(prog: str, args: list[str], env: dict, groups: list):
    """(groups this command reaches, a refusal when it reaches an unnamed one)."""
    words = [*args, *(v for k, v in env.items() if k == "ANDROID_SERIAL")]
    hit = [g for g in groups if mentions(g, words)]
    names, refusal = [], None
    if prog == "adb":
        serial, sub = adb_parts(args)
        android = [g for g in groups if g["platforms"] & {"android", "androidtv", "firetv"}]
        if sub in ADB_DEVICE_COMMANDS and not (serial or env.get("ANDROID_SERIAL")) and android:
            refusal = ("adb names no device, so it would drive whichever one is connected. "
                       "Name the leased one: adb -s <serial>.")
    elif prog == "devicectl":
        names = values(args, "--device", "-d")
    elif prog == "xcodebuild":
        for dest in values(args, "-destination"):
            m = re.search(r"(?:^|,)\s*name=([^,]+)", dest)
            if m and not re.search(r"generic/|platform=(macOS|[^,]*Simulator)", dest, re.I):
                names.append(m[1])
    elif prog in ("atvremote", "atvscript"):
        names = values(args, "-n", "--name")
    elif prog in ("xctrace", "ios-deploy", "cfgutil"):
        names = values(args, "--device", "--id", "-i")
    for name in names:
        found = called(groups, name)
        hit += [g for g in found if g not in hit]
        if not found and not mentions_any(groups, name) and not looks_like_id(name) and groups:
            refusal = (f"'{name}' is not a device on the bench, so no lease can be checked. "
                       "Use the UDID or a bench name.")
    return hit, refusal


def mentions_any(groups: list, word: str) -> bool:
    return any(mentions(g, [word]) for g in groups)


def runner(argv: list[str], groups: list):
    """A python or node harness handed a restricted device: (script, groups)."""
    prog = os.path.basename(argv[0])
    if not re.match(r"(python[\d.]*|node)$", prog) and not prog.endswith((".py", ".mjs")):
        return None, []
    script = os.path.basename(argv[0] if prog.endswith((".py", ".mjs")) else
                              next((a for a in argv[1:] if not a.startswith("-")), ""))
    hit = [g for g in groups if (g["never"] or g["app_only"]) and script != "lease.py" and (
        mentions(g, argv[1:]) or any(g in called(groups, v) for v in values(argv[1:], "--device")))]
    return script, hit


def app_only_refusal(prog: str, args: list[str], group: dict, cwd: str) -> str | None:
    """Why this command is more than install, open the app, screenshot, or stop."""
    if prog == "xcodebuild":
        return "XCUITest can drive any app on it" if {"test", "test-without-building"} & set(args) else None
    if prog != "devicectl":
        return f"{prog} is not one of the four things it is for"
    plain, skip = [], False
    for a in args:
        if not skip and not a.startswith("-"):
            plain.append(a)
        skip = a in ("--device", "-d", "--timeout", "-t", "--json-output", "-j", "--log-output", "-l")
    if tuple(plain[:3]) not in APP_ONLY:
        return f"devicectl {' '.join(plain[:3])} is not one of them"
    if tuple(plain[:3]) == ("device", "process", "launch"):
        apps = set(group["apps"]) or set(filter(None, [repo_bundle(cwd)]))
        if not apps & set(plain[3:]):
            return f"only this app may be opened on it ({', '.join(sorted(apps)) or 'none is named'})"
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
    cwd = data.get("cwd") or ""
    groups = common.device_groups(cwd)
    if not groups:
        return None
    lease_tool = Path(__file__).resolve().parent / "lease.py"
    for argv, env in cmds:
        if not argv:
            continue
        prog, args = program(argv)
        script, hit = runner(argv, groups)
        refusal = None
        if script is None:
            if prog not in DRIVERS:
                continue
            hit, refusal = targets(prog, args, env, groups)
        for g in hit:
            name = g["name"]
            if g["never"]:
                return f"{name} is a personal device that is never touched. There is no override."
            if g["app_only"]:
                why = (None if script == "ios_run.py" else f"{script} does more than that") if script is not None \
                    else app_only_refusal(prog, args, g, cwd)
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
