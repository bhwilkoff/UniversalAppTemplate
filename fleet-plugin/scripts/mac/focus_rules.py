"""Commands that would take the owner's screen, keyboard, or browser. No side effects.

For device_guard.py, which already splits a Bash command into the programs it runs:

    from mac import focus_rules                       # scripts/ is on sys.path
    if cfg.get("mac_focus") == "never":               # this Mac only, never cloud CI
        why = focus_rules.reason(cmds, command, front_held=held_by_us("mac-front", {}, session))
        if why:
            return common.deny(why)

`cmds` is device_guard.commands(command): [(argv, {variable: value}), ...].
`command` is the text as typed, needed for an AppleScript fed through a heredoc.
`front_held` lifts the rules that only bring something forward, for the times the owner
asked to see it. It never lifts the ones about the owner's Chrome or a real-window browser.

A command run inside a script file is not seen here. macjob's focus watch is for that.
"""
from __future__ import annotations

import os
import re

HERE = os.path.dirname(os.path.abspath(__file__))
WEB = f"python3 {HERE}/agentweb.py URL [size:375x812] [click:CSS] shot:FILE.png"
WIN = f"{HERE}/macwin"
IF_ASKED = (" If the owner asked to see this, take the mac-front lease first, with their words as the task.")

OWNERS_CHROME = "/Google Chrome.app/"
CHROME = re.compile(r"chrome|chromium", re.I)
URL = re.compile(r"^https?://", re.I)
SCRIPT_TAKES_FOCUS = [
    (re.compile(r"\bactivate\b", re.I), "activates an app"),
    (re.compile(r"\bAXRaise\b"), "raises a window"),
    (re.compile(r"\bset\s+(the\s+)?frontmost\b|\.frontmost\s*=\s*true|\.frontmost\.set\(", re.I), "brings an app to the front"),
    (re.compile(r"\bkeystroke\b|\bkey code\b|\bkeyCode\s*\(", re.I), "types into whatever app the owner is using"),
    (re.compile(r"\bclick at\b", re.I), "clicks at a place on the owner's screen"),
    (re.compile(r"\bopen location\b|\bopenLocation\s*\(", re.I), "opens a page in the owner's browser"),
    (re.compile(r"\bdisplay (dialog|alert)\b|\bdisplay(Dialog|Alert)\s*\(|\bchoose (file|folder|from list)\b", re.I),
     "puts a dialog in front of the owner"),
]


def _open(args: list[str]) -> tuple[str, bool] | None:
    """(what is wrong, whether the mac-front lease lifts it) for macOS `open`."""
    background, apps, targets, i = False, [], [], 0
    while i < len(args):
        a = args[i]
        if a == "--args":
            break
        if a in ("--background",):
            background = True
        elif re.fullmatch(r"-[A-Za-z]+", a):
            background = background or "g" in a
            if a[-1] in "ab" and i + 1 < len(args):          # -a NAME, -b BUNDLE, also as -ga NAME
                i += 1
                apps.append(args[i])
            elif "R" in a:
                return "opens a Finder window in front of the owner", True
        elif a in ("--env", "--stdin", "--stdout", "--stderr", "--arch"):
            i += 1
        elif not a.startswith("-"):
            targets.append(a)
        i += 1
    if any(CHROME.search(x) for x in apps + [t for t in targets if t.rstrip("/").endswith(".app")]):
        return (f"opens a Chrome window. Even with -g it came to the front for 7 seconds when tested. Use: {WEB}", False)
    if any(URL.match(t) for t in targets):
        return f"opens a page in the owner's own browser. Use: {WEB}", True
    if not background:
        return "brings an app to the front. Add -g to open it behind the owner's work", True
    return None


def _osascript(args: list[str], command: str) -> str | None:
    text, files, i = [], [], 0
    while i < len(args):
        if args[i] == "-e" and i + 1 < len(args):
            text.append(args[i + 1])
            i += 1
        elif args[i] in ("-l", "-s") and i + 1 < len(args):
            i += 1
        elif not args[i].startswith("-") and not text and not files:
            files.append(args[i])
        i += 1
    for f in files:
        try:
            with open(os.path.expanduser(f), errors="replace") as fh:
                text.append(fh.read(200_000))
        except OSError:
            pass
    if not text:                                             # the script arrives on standard input
        text.append(command)
    whole = "\n".join(text)
    return next((what for rx, what in SCRIPT_TAKES_FOCUS if rx.search(whole)), None)


def _screencapture(args: list[str]) -> bool:
    """True when it names one window: -l123, -l 123, -xol 123."""
    return any(re.fullmatch(r"-[A-Za-z]*l\d+", a) or (re.fullmatch(r"-[A-Za-z]*l", a) and b.isdigit())
               for a, b in zip(args, args[1:] + [""]))


def _browser(argv: list[str], env: dict) -> str | None:
    if any(OWNERS_CHROME in v for v in env.values()):
        return "hands the owner's own Chrome to a tool. Install the agent's: agentweb.py install"
    if not argv:
        return None
    if OWNERS_CHROME in argv[0] and argv[1:] != ["--version"]:
        return ("runs the owner's own Chrome. A second copy of it, even headless, can stop them opening theirs. "
                f"Use: {WEB}")
    if "Google Chrome for Testing" in argv[0] and argv[1:] != ["--version"] \
            and not any(a.startswith("--headless") for a in argv):
        return f"opens a browser window on the owner's screen. Use: {WEB}"
    if any(os.path.basename(a) == "playwright" or a.startswith("playwright@") for a in argv[:3]) \
            and ({"--headed", "--ui", "--debug", "codegen", "open"} & set(argv)):
        return "opens a browser window on the owner's screen. Run Playwright headless"
    return None


def _one(argv: list[str], env: dict, command: str) -> tuple[str, bool] | None:
    found = _browser(argv, env)
    if found:
        return found, False
    if not argv:
        return None
    prog, args = os.path.basename(argv[0]), argv[1:]
    if prog == "cliclick":
        return f"moves the owner's pointer. Use: {WIN} press PID LABEL, or {WIN} click PID WINDOW X Y", False
    if prog == "osascript":
        what = _osascript(args, command)
        return (f"{what}. To act on a window where it is: {WIN} press|set|type PID ...", True) if what else None
    if prog == "open":
        return _open(args)
    if prog == "screencapture" and not _screencapture(args):
        return (f"captures the owner's screen, including whatever they have open. Use: {WIN} list PID, "
                f"then {WIN} shot PID WINDOW FILE.png", False)
    if prog == "xed" and not {"-b", "--background"} & set(args):
        return "brings Xcode to the front. Add --background", True
    if re.fullmatch(r"python[\d.]*", prog) and args[:2] == ["-m", "webbrowser"]:
        return f"opens a page in the owner's own browser. Use: {WEB}", True
    return None


def reason(cmds, command: str = "", front_held: bool = False) -> str | None:
    """Why this command must not run on the owner's Mac, with what to use instead; or None."""
    for argv, env in cmds:
        found = _one(argv, env, command)
        if found and not (found[1] and front_held):
            return (f"Blocked by the fleet device guard: this command {found[0]}. The owner is working on this Mac."
                    + (IF_ASKED if found[1] else ""))
    return None
