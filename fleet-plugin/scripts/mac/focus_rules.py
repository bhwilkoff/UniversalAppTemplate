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
IF_ASKED = (" If the owner asked to see or hear this, take the mac-front lease first, with their words as the task.")

OWNERS_CHROME = "/Google Chrome.app/"
OWNERS_PROFILE = re.compile(r"/Google/Chrome( Beta| Dev| Canary)?(/|$)")
CHROME = re.compile(r"chrome|chromium", re.I)
BROWSER = re.compile(r"chrome|chromium|safari|firefox|edge|brave|\barc\b|opera", re.I)
URL = re.compile(r"^https?://", re.I)
PAGE = re.compile(r"^file:|\.(x?html?|webloc|url)$", re.I)
# What the owner's apps look like to pkill -f. Killing one closes their windows.
OWNERS_APPS = ["/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
               "/Applications/Safari.app/Contents/MacOS/Safari",
               "/System/Library/CoreServices/Finder.app/Contents/MacOS/Finder",
               "/System/Library/CoreServices/Dock.app/Contents/MacOS/Dock"]
# A Mac app's own program, run by its path. Unlike `open -g`, it comes to the front.
APP_PROGRAM = re.compile(r"(^|/)Contents/MacOS/[^/]+$")
# Asked for this, such a program shows no window: Chrome, Blender, LibreOffice, Godot.
NO_WINDOW = re.compile(r"--(headless(=.*)?|background|version|help|convert-to)|-[bh]")
# Dev servers, and what runs one from a package. --open (or -o) shows the page in the default browser.
JS_RUNNERS = {"npx", "npm", "pnpm", "yarn", "bun", "bunx", "pnpx", "node", "deno", "corepack"}
INSTALLS = {"install", "i", "ci", "add", "remove", "uninstall", "rm", "update", "up", "why", "view", "info", "ls"}
DEV_SERVERS = {"vite", "vitest", "webpack", "webpack-dev-server", "ng", "nx", "astro", "nuxt", "nuxi", "vue-cli-service",
               "parcel", "rsbuild", "rspack", "svelte-kit", "gatsby", "http-server", "docusaurus", "slidev", "farm", "wmr"}
SHORT_O = {"ng", "http-server", "slidev", "nuxt", "nuxi"}
# These open it unless told not to: what tells them.
OPENS_BY_DEFAULT = {"live-server": {"--no-browser"}, "browser-sync": {"--no-open"}, "storybook": {"--no-open", "--ci"},
                    "jupyter": {"--no-browser"}, "jupyter-lab": {"--no-browser"}, "jupyter-notebook": {"--no-browser"}}
OPENING_VERBS = {"live-server": None, "browser-sync": {"start"}, "storybook": {"dev"}, "jupyter": {"lab", "notebook"},
                 "jupyter-lab": None, "jupyter-notebook": None}
TEXT_PROGRAMS = {"echo", "printf", "grep", "egrep", "rg", "git", "cat", "sed", "awk"}
TELLS_A_BROWSER = re.compile(
    r"\b(application|app|process)\s*\(?\s*(id\s+)?[\"'](Google Chrome|Safari|Firefox|Arc|Microsoft Edge|Brave Browser|"
    r"com\.google\.Chrome|com\.apple\.Safari)[\"'](?!\s+is running)", re.I)
# (pattern, what it does, whether to look inside quoted text too)
SCRIPT_TAKES_FOCUS = [
    (re.compile(r"\bactivate\b|miscactv", re.I), "activates an app", False),
    (re.compile(r"\bAXRaise\b"), "raises a window", True),
    (re.compile(r"\bset\s+(the\s+)?frontmost\b|\.frontmost\s*=\s*true|\.frontmost\.set\(", re.I), "brings an app to the front", False),
    (re.compile(r"\bkeystroke\b|\bkey code\b|\bkeyCode\s*\(", re.I), "types into whatever app the owner is using", False),
    (re.compile(r"\bclick at\b", re.I), "clicks at a place on the owner's screen", False),
    (re.compile(r"\bopen location\b|\bopenLocation\s*\(", re.I), "opens a page in the owner's browser", False),
    (re.compile(r"\bdisplay (dialog|alert)\b|\bdisplay(Dialog|Alert)\s*\(|\bchoose (file|folder|from list)\b", re.I),
     "puts a dialog in front of the owner", False),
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
    if any(URL.match(t) for t in targets) or (
            any(PAGE.search(t) for t in targets) and (not apps or any(BROWSER.search(x) for x in apps))):
        return f"opens a page in the owner's own browser. Use: {WEB}", True
    if not background:
        return "brings an app to the front. Add -g to open it behind the owner's work", True
    return None


def _piped(command: str, before: list[str]) -> str:
    """What reaches osascript on standard input. Only that: the rest of the line is not its script."""
    found = []
    for m in re.finditer(r"osascript[^\n]*?<<(?!<)-?\s*\\?['\"]?(\w+)['\"]?[^\n]*\n", command):
        found.append(re.split(rf"^\s*{m[1]}\s*$", command[m.end():], maxsplit=1, flags=re.M)[0])
    found += [m[1] for m in re.finditer(r"osascript[^\n]*?<<<\s*('[^']*'|\"(?:\\.|[^\"])*\"|\S+)", command)]
    if before and re.search(r"\|\s*(\S*/)?osascript\b", command):
        found.append(_files(before[1:]) if os.path.basename(before[0]) == "cat" else " ".join(before[1:]))
    return "\n".join(found)


def _files(names: list[str]) -> str:
    text = []
    for name in names:
        try:
            with open(os.path.expanduser(name), errors="replace") as fh:
                text.append(fh.read(200_000))
        except OSError:
            pass
    return "\n".join(text)


def _osascript(args: list[str], command: str, before: list[str]) -> tuple[str, bool] | None:
    text, files, javascript, i = [], [], False, 0
    while i < len(args):
        if args[i] == "-e" and i + 1 < len(args):
            text.append(args[i + 1])
            i += 1
        elif args[i] in ("-l", "-s") and i + 1 < len(args):
            javascript = javascript or args[i + 1] == "JavaScript"
            i += 1
        elif (not args[i].startswith("-") or args[i] == "-") and not text and not files:
            files.append(args[i])
        i += 1
    if text:
        whole = "\n".join(text)
    elif files and files != ["-"]:
        whole = _files(files)
    else:
        whole = _piped(command, before)
    if TELLS_A_BROWSER.search(whole):
        return f"controls the owner's own browser. Use: {WEB}", False
    if not javascript:
        whole = re.sub(r"--[^\n]*", "", whole)
    unquoted = re.sub(r"\"(?:\\.|[^\"\\])*\"" + (r"|'(?:\\.|[^'\\])*'" if javascript else ""), '""', whole)
    for rx, what, in_quotes in SCRIPT_TAKES_FOCUS:
        if rx.search(whole if in_quotes else unquoted):
            return f"{what}. To act on a window where it is: {WIN} press|set|type PID ...", True
    return None


def _screencapture(args: list[str]) -> bool:
    """True when it quietly captures one window by number: -l123, -l 123, -xol 123."""
    window, i = False, 0
    while i < len(args):
        if re.match(r"-[A-Za-z]", args[i]):
            for k, flag in enumerate(args[i][1:], 2):
                if flag in "iwWsUuvVPMIJDR":                  # choosing by hand, recording, showing, a region
                    return False
                if flag in "lTBtkGg":                          # takes a value: the rest, or the next word
                    value = args[i][k:]
                    if not value:
                        i += 1
                        value = args[i] if i < len(args) else ""
                    window = window or (flag == "l" and value.isdigit())
                    break
        i += 1
    return window


def _kills(argv: list[str]) -> bool:
    """Whether pkill, killall, or pgrep with these words picks one of the owner's apps."""
    prog, args = os.path.basename(argv[0]), argv[1:]
    words, i = [], 0
    while i < len(args):
        if args[i] in ("-u", "-U", "-g", "-G", "-P", "-t", "-F", "-c", "-s", "-signal"):
            i += 1
        elif not args[i].startswith("-"):
            words.append(args[i])
        i += 1
    if prog == "killall":
        return any(w == a.rsplit("/", 1)[1] or w.startswith("Google Chrome Helper") for w in words for a in OWNERS_APPS)
    for w in words[:1]:
        try:
            if any(re.search(w, a, re.I) for a in OWNERS_APPS):
                return True
        except re.error:
            return False
    return False


def _gh_opens_page(args: list[str]) -> bool:
    if args[:1] == ["browse"]:
        return not {"-n", "--no-browser"} & set(args)
    if "--web" in args:
        return True
    return "-w" in args and args[:2] not in (["run", "list"], ["run", "ls"])     # there -w is --workflow


def _playwright_window(argv: list[str]) -> bool:
    at = next((i for i, a in enumerate(argv[:6])
               if re.fullmatch(r"(@playwright/test|playwright)(@\S+)?", a if a.startswith("@") else os.path.basename(a))), None)
    if at is None or os.path.basename(argv[0]) in TEXT_PROGRAMS:
        return False
    rest = argv[at + 1:]
    verb = next((a for a in rest if not a.startswith("-")), "")
    return verb in ("codegen", "open", "show-report", "show-trace") or bool({"--headed", "--ui", "--debug"} & set(rest))


def _server_opens_page(argv: list[str], env: dict) -> bool:
    if env.get("BROWSER") == "none" or (os.path.basename(argv[0]) in JS_RUNNERS and INSTALLS & set(argv[1:3])):
        return False                                 # BROWSER is what these tools read
    # The server's own name: the program, or a word in the runner's first few.
    first = os.path.basename(argv[0])
    words = argv[:1] if first not in JS_RUNNERS else argv[:5]
    names = {re.sub(r"(?<=.)@.*$", "", os.path.basename(w)).removesuffix(".js") for w in words}
    if not names & (JS_RUNNERS | DEV_SERVERS | set(OPENS_BY_DEFAULT)):
        return False
    for name in names & set(OPENS_BY_DEFAULT):
        verbs = OPENING_VERBS[name]
        if (verbs is None or verbs & set(argv)) and not (OPENS_BY_DEFAULT[name] | {"--help", "--version"}) & set(argv):
            return True
    asked = [a for i, a in enumerate(argv) if a == "--open" and argv[i + 1:i + 2] != ["false"]
             or a.startswith("--open=") and a != "--open=false"]
    return bool(asked) or bool(names & SHORT_O and "-o" in argv)


def _owners_profile(argv: list[str], env: dict) -> bool:
    given = [b if a == "--user-data-dir" else a.split("=", 1)[1]
             for a, b in zip(argv, argv[1:] + [""]) if a == "--user-data-dir" or a.startswith("--user-data-dir=")]
    return any(OWNERS_PROFILE.search(v.strip("'\"")) for v in [*given, *env.values()])


def _browser(argv: list[str], env: dict) -> str | None:
    if any(OWNERS_CHROME in v for v in env.values()):
        return "hands the owner's own Chrome to a tool. Install the agent's: agentweb.py install"
    if not argv or os.path.basename(argv[0]) in TEXT_PROGRAMS:
        return None
    if _owners_profile(argv, env):
        return f"uses the owner's own Chrome profile, with their sign-ins. Use: {WEB} --profile NAME"
    if any(re.fullmatch(r"--(browser-)?channel=(chrome|msedge)(-\w+)?", f) for f in
           [*argv, *(f"{a}={b}" for a, b in zip(argv, argv[1:]))]):
        return "runs the owner's own browser. Leave the channel out, or use the agent's: agentweb.py path"
    if OWNERS_CHROME in argv[0] and argv[1:] != ["--version"]:
        return ("runs the owner's own Chrome. A second copy of it, even headless, can stop them opening theirs. "
                f"Use: {WEB}")
    if "Google Chrome for Testing" in argv[0] and argv[1:] != ["--version"] \
            and not any(a.startswith("--headless") for a in argv):
        return f"opens a browser window on the owner's screen. Use: {WEB}"
    if _playwright_window(argv):
        return "opens a browser window on the owner's screen. Run Playwright headless"
    return None


def _one(argv: list[str], env: dict, command: str, before: list[str]) -> tuple[str, bool] | None:
    found = _browser(argv, env)
    if found:
        return found, False
    if not argv:
        return None
    prog, args = os.path.basename(argv[0]), argv[1:]
    if APP_PROGRAM.search(argv[0]) and "/Python.app/" not in argv[0] and not any(NO_WINDOW.fullmatch(a) for a in args):
        return "starts a Mac app by its program, which brings it to the front. Use: open -g APP --args ...", True
    if _server_opens_page(argv, env):
        return f"opens a page in the owner's own browser. Leave out the open option, then use: {WEB}", True
    if prog == "cliclick":
        return f"moves the owner's pointer. Use: {WIN} press PID LABEL, or {WIN} click PID WINDOW X Y", False
    if prog == "osascript":
        return _osascript(args, command, before)
    if prog in ("pkill", "killall") and _kills(argv):
        return "ends one of the owner's own apps. Stop only what you started, by its process number", False
    if prog == "pgrep" and re.search(r"\bkill\b", command) and _kills(argv):
        return "finds one of the owner's own apps to end it. Stop only what you started, by its process number", False
    if prog == "gh" and _gh_opens_page(args):
        return "opens a page in the owner's own browser. Leave out --web; gh prints the same facts", True
    if prog == "afplay" or (prog == "say" and not any(a.startswith(("-o", "--output-file")) or a == "?" for a in args)):
        return "plays sound aloud on the owner's Mac. say -o FILE makes a recording instead", True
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
    before: list[str] = []
    for argv, env in cmds:
        found = _one(argv, env, command, before)
        before = argv
        if found and not (found[1] and front_held):
            return (f"Blocked by the fleet device guard: this command {found[0]}. The owner is working on this Mac."
                    + (IF_ASKED if found[1] else ""))
    return None
