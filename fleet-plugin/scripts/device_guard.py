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
WRAPPERS = {"sudo": 0, "env": 0, "nohup": 0, "nice": 0, "command": 0, "exec": 0, "xargs": 0,
            "caffeinate": 0, "stdbuf": 0, "timeout": 1, "gtimeout": 1}
WRAPPER_VALUE_FLAGS = {"-n", "-u", "-I", "-P", "-s", "-k", "-t", "-w"}
# Programs that only carry text: naming a device to them does not touch it.
TEXT_PROGRAMS = {"echo", "printf", "grep", "egrep", "rg", "git", "gh", "cat", "ls", "sed", "awk",
                 "head", "tail", "less", "jq", "wc", "find", "diff", "tee", "cp", "mv", "code",
                 "sort", "uniq", "cut", "tr", "test", "[", "cd", "export", "read", "for", "case"}
BROWSERS = re.compile(r"chrome|chromium|headless[-_]shell", re.I)
BROWSER_AUTOMATION = ("--remote-debugging", "--headless", "--screenshot", "--user-data-dir")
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


def tokens(command: str) -> list[str]:
    try:
        lex = shlex.shlex(command, posix=True, punctuation_chars=PUNCT)
        lex.whitespace, lex.whitespace_split, lex.commenters = " \t\r", True, ""
        return list(lex)
    except ValueError:                       # unbalanced quotes: split plainly
        return [t for t in re.split(r"([;&|\n()])|[ \t]+", command) if t]


def segments(command: str) -> list[list[str]]:
    out, current, comment = [], [], False
    for t in tokens(command):
        if t and all(c in PUNCT for c in t):
            if comment and "\n" not in t:
                continue
            comment = False
            if current:
                out.append(current)
            current = []
        elif not comment:
            if t.startswith("#"):
                comment = True
            else:
                current.append(t)
    if current:
        out.append(current)
    return out


def commands(command: str, depth: int = 0) -> list[tuple[list[str], list[str]]]:
    """Every program run, as (argv, its variable assignments), looking inside
    bash -c, eval, $( ), backticks, and heredocs fed to a shell. What ssh runs
    happens on another machine, so only the ssh call itself is listed."""
    command = command.replace("\\\n", " ")
    text, bodies = heredocs(command)
    out = []
    nested = [body for opener, body in bodies
              if any(s and os.path.basename(s[0]) in SHELLS for s in segments(opener))]
    unquoted = re.sub(r"'[^']*'", "''", text)
    nested += re.findall(r"\$\(([^()]*)\)", unquoted) + re.findall(r"`([^`]*)`", unquoted)
    for words in segments(text):
        assigns = []
        while words:
            if re.match(r"^[A-Za-z_]\w*=", words[0]):
                assigns.append(words.pop(0))
            elif words[0] in KEYWORDS:
                words.pop(0)
            elif os.path.basename(words[0]) in WRAPPERS:
                operands = WRAPPERS[os.path.basename(words.pop(0))]
                while words and (words[0].startswith("-") or "=" in words[0]):
                    flag = words.pop(0)
                    if flag in WRAPPER_VALUE_FLAGS and words:
                        words.pop(0)
                del words[:operands]
            else:
                break
        if not words:
            if assigns:
                out.append(([], assigns))
            continue
        prog = os.path.basename(words[0])
        if prog in SHELLS:
            for k, w in enumerate(words[1:-1], 1):
                if re.match(r"^-[a-z]*c$", w):
                    nested.append(words[k + 1])
                    break
        elif prog == "eval":
            nested.append(" ".join(words[1:]))
        out.append((words, assigns))
    if depth < 3:
        for inner in nested:
            out += commands(inner, depth + 1)
    return out


def simulator_use(argv: list[str]) -> str | None:
    if not argv:
        return None
    prog, args = os.path.basename(argv[0]), argv[1:]
    if prog == "xcrun":
        while args and args[0].startswith("-"):
            args = args[2:] if args[0] in ("--sdk", "-sdk", "--toolchain") else args[1:]
        if not args:
            return None
        prog, args = os.path.basename(args[0]), args[1:]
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
    if prog == "xcodebuild" and any(a == "-destination" and "simulator" in b.lower() for a, b in zip(args, args[1:])):
        return "aims xcodebuild at a simulator destination"
    return None


def loud_browser(argv: list[str]) -> bool:
    if not argv:
        return False
    prog = os.path.basename(argv[0])
    browser = bool(BROWSERS.search(prog)) or (prog == "open" and any(BROWSERS.search(a) for a in argv[1:4]))
    return browser and any(a.startswith(BROWSER_AUTOMATION) for a in argv) \
        and not any("--mute-audio" in a for a in argv)


def identifiers(entry: dict) -> list[tuple[str, bool]]:
    """(identifier, whether it is only the start of one)."""
    out = [(str(entry[k]), False) for k in ("udid", "serial", "address", "pyatv_id") if entry.get(k)]
    out += [(str(x), False) for x in entry.get("identifiers") or []]
    starts = [entry.get("mdns_prefix"), *(entry.get("identifier_prefixes") or [])]
    out += [(str(x), True) for x in starts if x]
    return [(i, p) for i, p in out if len(i) >= 7]


def addressed(cmds, devices: dict) -> list[str]:
    """Bench names whose identifiers a command hands to a program that could drive them."""
    words = []
    for argv, assigns in cmds:
        if argv and (os.path.basename(argv[0]) in TEXT_PROGRAMS or os.path.basename(argv[-1]) == "lease.py"
                     or any(os.path.basename(a) == "lease.py" for a in argv[1:3])):
            continue
        words += argv + assigns
    out = []
    for name, entry in devices.items():
        for ident, prefix in identifiers(entry):
            rx = re.compile(r"(?<![\w.])" + re.escape(ident) + ("" if prefix else r"(?!\w|\.\d)"), re.I)
            if any(rx.search(w) for w in words):
                out.append(name)
                break
    return out


def held_by_us(name: str, entry: dict, session_id: str) -> bool:
    keys = [entry.get("lease") or name]
    keys += {"atv": ["appletv"], "appletv": ["atv"]}.get(keys[0], [])
    ours = None
    for key in keys:
        lease = common.live_lease(key)
        if not lease:
            continue
        if session_id and lease.get("session") == session_id:
            return True
        ours = ours or common.session_pid()
        if common.descends_from(lease.get("pid"), ours):
            return True
    return False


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


def main(data: dict) -> None:
    if data.get("tool_name") != "Bash":
        return
    cmds = commands((data.get("tool_input") or {}).get("command") or "")
    cfg = common.config()

    if cfg.get("simulators") == "never":
        for argv, _ in cmds:
            what = simulator_use(argv)
            if what:
                return common.deny(f"Blocked by the fleet device guard: this command {what}. Owner rule: no "
                                   "simulator or emulator ever runs on this Mac. Use a bench device under a "
                                   "lease, build with -destination generic/platform=iOS (or the platform), "
                                   "or run the simulator in cloud CI.")
    if cfg.get("browser_sound") == "muted" and any(loud_browser(a) for a, _ in cmds):
        return common.deny("Blocked by the fleet device guard: a browser is being launched for automation "
                           "without --mute-audio, so it could play aloud on the owner's Mac. Add --mute-audio "
                           "--autoplay-policy=user-gesture-required.")

    devices = common.bench()
    lease_tool = Path(__file__).resolve().parent / "lease.py"
    for name in addressed(cmds, devices):
        if common.is_never(devices[name]):
            return common.deny(f"Blocked by the fleet device guard: {name} is a personal device that is never "
                               "touched. There is no override.")
        if not held_by_us(name, devices[name], data.get("session_id") or ""):
            holder = common.live_lease(devices[name].get("lease") or name)
            who = f" {holder.get('owner', 'another session')} holds it; wait or use another device." if holder else ""
            return common.deny(f"Blocked by the fleet device guard: this command addresses {name} and this "
                               f"session holds no lease for it.{who} Take one first: "
                               f"python3 {shlex.quote(str(lease_tool))} take {shlex.quote(name)} --task '<what for>'")

    context = runbook(data, cmds)
    if context:
        common.add_context(context)


if __name__ == "__main__":
    common.run_guard("device_guard", main)
