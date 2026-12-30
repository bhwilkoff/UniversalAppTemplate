#!/usr/bin/env python3
"""The owner says "ship" once per version. This guards against mistakes; it is not proof.

  (no argument)  PreToolUse, Bash|Write|Edit: denies a store submission or release while the
                 version has no ship record, or while the screens hold it (grid.py: what
                 changed has not passed, a picture is not current, or a finding is open),
                 and denies writing a record by hand.
  --question     Prints the one dialog that can make a record (/fleet:ship runs this).
  --answer       PostToolUse, AskUserQuestion: writes the record when every check in
                 why_not() holds.
  --settings     SessionStart: remembers the hooks in the settings files.
                 ConfigChange: blocks a reload that would change them mid-session.

The checks stop accidents: a dialog that timed out, a subagent, a `claude -p` run, a question in
other words. An agent that sets out to fake the answer can (a hook on disk before the session
began, a key press in a terminal it started, a record written in a way this does not read).

What counts as submission is a short list: the fleet's own store tools, and `gh workflow run` of
the workflows that call them, with inputs that submit or release. Both are read as commands and not
as text. Anything else is allowed: builds, uploads to TestFlight, Play's test tracks, git, and the
rest of gh. Not seen: a workflow started another way (`gh api`, a tag), or inputs given as --json.
"""
from __future__ import annotations

import json
import os
import re
import shlex
import subprocess
import sys
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import common  # noqa: E402

VERSION_FILE = "AppVersion.xcconfig"
WRITERS = {"touch", "tee", "cp", "mv", "ln", "install", "dd", "truncate"}
# Scripts that only set up credentials and then run the rest of their command line.
CARRIERS = {"with_asc.sh", "with_signing.sh"}


# Which commands submit or release.

def has(args: list, *names: str) -> bool:
    """Whether an option was given; argparse takes the beginning of its name too."""
    return any(a == n or (len(a) > 4 and n.startswith(a)) for a in args for n in names)


def last(args: list, flag: str, default: str) -> str:
    out = default
    for i, a in enumerate(args):
        if a == flag and i + 1 < len(args):
            out = args[i + 1]
        elif a.startswith(flag + "="):
            out = a.split("=", 1)[1]
    return out


def to_production(args: list, flag: str, default: str) -> bool:
    """Play: production, or a form factor's own (tv:production). A draft is not live."""
    return last(args, flag, default).split(":")[-1] == "production" and not has(args, "--draft")


# Script name -> whether these arguments submit or release. The defaults are the scripts' own.
SUBMITS = {
    "asc_release.py": lambda a: "ship" in a and has(a, "--submit") and not has(a, "--dry-run"),
    # Its --dry-run only skips the screenshots: it still submits.
    "asc_submit.py": lambda a: has(a, "--submit") and not has(a, "--status", "--audit", "--list"),
    "play_promote.py": lambda a: to_production(a, "--to", "production"),
    "play-publish.py": lambda a: to_production(a, "--track", "production"),
    "submit-play.sh": lambda a: to_production(a, "--track", "production"),
    "submit-amazon.py": lambda a: has(a, "--commit") and has(a, "--apk") and not has(a, "--status", "--check"),
}
# What an input the guard cannot read might hold: the value that would submit.
AT_WORST = {"submit": "true", "commit": "true", "dry_run": "", "mode": "", "flight": "", "promote_to": "production",
            "track": "production"}
# The only commands worth parsing; every other one returns at once.
WORTH_READING = re.compile("|".join(map(re.escape, SUBMITS)) + r"|msstore|workflow\s+run|fleet/ship|ship_guard")


def msstore_submits(args: list) -> bool:
    words = [a for a in args if not a.startswith("-")]
    return (words[:1] == ["publish"] or words[:2] == ["submission", "publish"]) and not has(
        args, "-nc", "--noCommit", "-f", "--flightId")


def released_by_play(i: dict) -> bool:
    return (i.get("promote_to") or "production" if i.get("promote") else i.get("track")) == "production"


# Workflow file -> whether these inputs submit or release, and its defaults when the file is not here.
WORKFLOWS = [
    # With no What's New, a build run only uploads, whatever `submit` says.
    (r"appstore-build[\w-]*", lambda i: i.get("submit") == "true" and bool(i.get("notes")), {"submit": "true"}),
    (r"appstore-submit", lambda i: i.get("submit") == "true" and i.get("dry_run") != "true"
     and i.get("mode") not in ("status", "audit", "list"), {}),
    (r"play-release", released_by_play, {}),
    (r"windows-store", lambda i: i.get("submit") == i.get("commit") == "true" and not i.get("flight"), {}),
]


def input_defaults(text: str) -> dict:
    """The default of each workflow_dispatch input, as written."""
    out, name, depth = {}, "", None
    for line in text.partition("\n    inputs:\n")[2].splitlines():
        m = re.match(r"( *)([\w-]+):\s*(.*)$", line)
        if not m:
            continue
        depth = len(m[1]) if depth is None else depth
        if len(m[1]) < depth:
            break
        if len(m[1]) == depth:
            name = m[2]
        elif m[2] == "default":
            out[name] = re.sub(r"\s+#.*", "", m[3]).strip("'\"")
    return out


def could_submit(submits, inputs: dict) -> bool:
    """Whether these inputs submit, reading a variable or a command's output as whatever would."""
    import device_guard as shell
    worst = {k: AT_WORST.get(k, v) if shell.unread(v) else v for k, v in inputs.items()}
    either = ("true", "") if shell.unread(inputs.get("promote", "")) else (worst.get("promote"),)
    return any(submits({**worst, "promote": p}) for p in either)


def workflow_submission(args: list, cwd: str, start: str):
    """(folder, version, repository) when `gh workflow run` starts a store submission or release.
    `cwd` is "" when it cannot be read; `start` is the session's folder, beside which a named
    repository is still looked for."""
    import device_guard as shell
    given, plain, repo, i = {}, [], "", 0
    while i < len(args):
        flag, eq, value = args[i].partition("=")
        if re.match(r"-[fFrR]", flag) and len(flag) > 2 and not flag.startswith("--"):   # -fname=value
            flag, value, eq = flag[:2], args[i][2:], "="
        if flag in ("-f", "-F", "--field", "--raw-field", "-r", "--ref", "-R", "--repo"):
            if not eq:
                i += 1
                value = args[i] if i < len(args) else ""
            if flag in ("-R", "--repo"):
                repo = value.rstrip("/").split("/")[-1]
            elif flag not in ("-r", "--ref"):
                given.update([value.partition("=")[::2]])
        elif not flag.startswith("-"):
            plain.append(args[i])
        i += 1
    if plain[:2] != ["workflow", "run"] or len(plain) < 3:
        return None
    root = git(cwd or (repo and start), "rev-parse", "--show-toplevel") or cwd
    if repo and app_and_version(root)[0] != repo:        # a checkout beside this one, when there is one
        root = str(Path(root or start).parent / repo)
        root = root if Path(root).is_dir() and app_and_version(root)[0] == repo else ""
    files = {f.name: f.read_text(errors="replace") for f in Path(root, ".github/workflows").glob("*.y*ml")} if root else {}
    wanted = os.path.basename(plain[2])                  # gh takes the workflow's name too
    wanted = next((n for n, text in files.items() if re.search(rf"^name:\s*['\"]?{re.escape(plain[2])}['\"]?\s*$", text, re.M)), wanted)
    for name, submits, unknown in WORKFLOWS:
        named = re.fullmatch(name + r"\.ya?ml", wanted)
        # A workflow named by a variable could be a store's, so the inputs given are judged as each one's.
        if named or shell.unread(wanted):
            inputs = {**(input_defaults(files[wanted]) if wanted in files else unknown if named else {}), **given}
            # `-f "$PAIR"` could be any input at all.
            if could_submit(submits, inputs) or named and any(shell.unread(k) for k in given):
                return root, inputs.get("version") or inputs.get("create_version") or "", repo
    return None


def runs(command: str):
    """Every (argv, environment) in the command, looking through the credential scripts."""
    import device_guard as shell
    todo = shell.commands(command)
    while todo:
        argv, env = todo.pop(0)
        if not argv:
            continue
        ran = shell.harness(argv)
        if ran and os.path.basename(ran[0]) in CARRIERS:
            todo[:0] = shell.commands(shlex.join(ran[1]), env)
        else:
            yield argv, ran


def submission(command: str, cwd: str):
    """(folder of the app, version named on the command line, repository named) of the first submission.
    The folder is "" when it cannot be read: no other app is judged in its place."""
    import device_guard as shell
    from commit_guard import session_env
    env, start = session_env(command), cwd
    for argv, ran in runs(command):
        # What the line itself sets is filled in already; this is what the session's environment holds.
        held = {**env, "PWD": cwd} if cwd else env
        argv = [shell.expand(w, held) for w in argv]
        ran = ran and (shell.expand(ran[0], held), [shell.expand(w, held) for w in ran[1]])
        prog = os.path.basename(argv[0])
        if prog == "cd":
            to = os.path.expanduser(next((a for a in argv[1:] if a == "-" or not a.startswith("-")), "~"))
            full = to if os.path.isabs(to) else os.path.join(cwd, to) if cwd else ""
            if to == "-" or shell.unread(to):
                cwd = ""
            elif os.path.isdir(full):                    # else it is not there, and the shell stays put
                cwd = full
            continue
        if not ran and shell.unread(argv[0]):            # `$PY tools/asc_submit.py`
            ran = next(((w, argv[i + 1:]) for i, w in enumerate(argv) if i and os.path.basename(w) in SUBMITS), None)
        script, args = ran or (prog, argv[1:])
        if {"-h", "--help"} & set(args):
            continue
        if ran and prog in ("sh", "bash", "zsh", "dash") and "-n" in argv[1:argv.index(script)]:
            continue                                     # a syntax check runs nothing
        if prog == "gh":
            found = workflow_submission(args, cwd, start)
            if found:
                return found
            continue
        rule = SUBMITS.get(os.path.basename(script)) if ran else msstore_submits if prog == "msstore" else None
        full = os.path.expanduser(script)
        path = Path(full if os.path.isabs(full) else os.path.join(cwd, full)) if cwd or os.path.isabs(full) else None
        if rule and os.path.basename(script) == "submit-play.sh" and path and path.is_file():
            m = re.search(r'^TRACK="(\w+)"', path.read_text(errors="replace"), re.M)   # some apps' copies say internal
            args = args if not m or has(args, "--track") else [*args, "--track", m[1]]
        if rule and rule(args):
            # A script in a folder that cannot be read may be any app's copy.
            folder = "" if shell.unread(script) else str(path.resolve().parent) if ran and path and path.is_file() else cwd
            return folder, last(args, "--version", ""), ""
    return None


# The app, its version, and its record.

def git(cwd: str, *args: str) -> str:
    if not cwd:                 # `git -C ""` would answer for whatever folder the guard is in
        return ""
    r = subprocess.run(["git", "-C", cwd, *args], capture_output=True, text=True, timeout=3, stdin=subprocess.DEVNULL)
    return r.stdout.strip() if r.returncode == 0 else ""


def app_and_version(cwd: str) -> tuple[str, str]:
    """The repository's name (the same in every worktree) and its version in this checkout."""
    root = git(cwd, "rev-parse", "--show-toplevel")
    if not root:
        return "", ""
    url = git(cwd, "config", "--get", "remote.origin.url") or root
    app = re.sub(r"[^A-Za-z0-9_.-]", "-", re.sub(r"\.git$", "", re.split(r"[/:]", url.rstrip("/"))[-1]))
    files = sorted(git(root, "ls-files", "--", VERSION_FILE, f"*/{VERSION_FILE}").splitlines(), key=len)
    path = Path(root) / (files[0] if files else VERSION_FILE)
    m = re.search(r"^\s*MARKETING_VERSION\s*=\s*([\w.-]+)", path.read_text(errors="replace"), re.M) if path.is_file() else None
    return app, m[1] if m else ""


def record(app: str, version: str) -> Path:
    return common.state_dir() / "ship" / f"{app}-{re.sub(r'[^A-Za-z0-9_.-]', '-', version)}.json"


def recorded(app: str, version: str) -> bool:
    return record(app, version).is_file()


def question(app: str, version: str) -> dict:
    return {"question": f"Ship {app} {version}? This covers submitting and releasing {version} on every store, "
                        "and no later version.",
            "header": "Ship",
            "options": [{"label": f"Ship {version}", "description": "Submit it for review and release it."},
                        {"label": "Not yet", "description": "Submit nothing."}],
            "multiSelect": False}


# Each mode.

def writes_record(tool: str, ti: dict) -> bool:
    ours = (str(common.state_dir() / "ship") + "/", ".humanshaped/fleet/ship/")
    if tool != "Bash":
        path = os.path.abspath(os.path.expanduser(ti.get("file_path") or ""))
        return any(o in path for o in ours)
    import device_guard as shell
    command = ti.get("command") or ""
    text = shell.scan(shell.heredocs(command)[0])[0]
    if any(re.search(r">\s*['\"]?[^\s'\"<>|;&]*" + re.escape(o), text) for o in ours):
        return True
    for argv, ran in runs(command):
        prog = os.path.basename(argv[0])
        if ran and os.path.basename(ran[0]) == "ship_guard.py" and "--answer" in ran[1]:
            return True
        targets = argv[-1:] if prog in ("cp", "mv", "ln", "install") else argv[1:]
        if prog in WRITERS and any(o in w + "/" for o in ours for w in targets):
            return True
    return False


def guard(data: dict) -> None:
    tool, ti = data.get("tool_name"), data.get("tool_input") or {}
    if common.guards_off() or tool not in ("Bash", "Write", "Edit"):
        return
    command = ti.get("command") or ""
    if tool == "Bash" and not WORTH_READING.search(command) and str(common.state_dir()) not in command:
        return

    def deny(why):
        common.deny(f"Blocked by the fleet ship guard: {why} {common.SWITCH}")
    if writes_record(tool, ti):
        return deny("a ship record comes only from the owner's answer to the /fleet:ship dialog.")
    found = submission(command, data.get("cwd") or os.getcwd()) if tool == "Bash" else None
    if not found:
        return
    folder, named, repo = found
    if not folder and not repo:     # refused and not let by: a store submission cannot be taken back
        return deny("this command submits or releases on a store, and the guard cannot read which app: the folder, "
                    "script, or workflow is a variable set elsewhere or a command's output. Write the path out, and "
                    "send it again.")
    app, version = app_and_version(folder) if folder else (repo, "")
    version = named or version
    if version and recorded(app, version):
        why = unseen(folder)
        return deny(f"this submits or releases {app} {version}, and its screens hold it. {why}. Each is a screen on a device the app is for, "
                    "from its code. What changed must pass, every screen needs a current picture, and no finding may be open. The "
                    "owner's yes covers the version, and not a screen nobody saw.") if why else None
    what = f"{app} {version}" if version else f"an app whose version cannot be read ({VERSION_FILE} in {folder or repo})"
    deny(f"this command submits or releases {what} on a store, and the owner has not said to ship it. Run "
         "/fleet:ship in that repository, which asks them. Preparing a version without submitting it, a dry "
         "run, TestFlight, and Play's test tracks need no record.")


def unseen(folder: str) -> str | None:
    """Why the screens of an app hold it back from a store, or None."""
    import grid
    root = git(folder, "rev-parse", "--show-toplevel") if folder else ""
    if not root:
        return "Its code is not on this computer, so nothing can say which screens it has. Run this in its checkout"
    return grid.in_time(root, 60)           # the hook itself has 90 seconds


def why_not(data: dict, app: str, version: str) -> str | None:
    """Why this answer may not be recorded. Each line is one of the owner's checks."""
    asked, said = data.get("tool_input") or {}, data.get("tool_response")
    said = said if isinstance(said, dict) else {}
    want = question(app, version)
    got = asked.get("questions") or []
    if data.get("agent_id"):
        return "a subagent asked it, not the main session"
    if os.environ.get("CLAUDE_CODE_ENTRYPOINT") == "sdk-cli":
        return "this is a `claude -p` run, where no one sees the dialog"
    if "afkTimeoutMs" in said:
        return "the dialog timed out"
    if not version:
        return f"no version can be read from {VERSION_FILE} here"
    if len(got) != 1 or {"multiSelect": False, **got[0]} != want:
        return "the question was not word for word the one /fleet:ship prints for this repository and version"
    if (said.get("answers") or {}).get(want["question"]) != f"Ship {version}":
        return f"the answer was not exactly \"Ship {version}\""
    return None


def answer(data: dict) -> None:
    if data.get("tool_name") != "AskUserQuestion":
        return
    asked = (data.get("tool_input") or {}).get("questions") or []
    if not any(str(o.get("label", "")).startswith("Ship ") for q in asked for o in q.get("options") or []):
        return                                           # some other question
    app, version = app_and_version(data.get("cwd") or os.getcwd())
    why = why_not(data, app, version)
    if why:
        text = f"Fleet ship guard: no ship record was written, because {why}."
    else:
        common.write_json(record(app, version), {"app": app, "version": version, "on": time.strftime("%Y-%m-%d"),
                                                 "commit": git(data.get("cwd") or os.getcwd(), "rev-parse", "HEAD"),
                                                 "at": int(time.time()), "session": data.get("session_id")})
        text = f"Fleet ship guard: recorded. {app} {version} may be submitted and released on every store."
    print(json.dumps({"hookSpecificOutput": {"hookEventName": "PostToolUse", "additionalContext": text}}))


def print_question() -> None:
    app, version = app_and_version(os.getcwd())
    if not version:
        print(f"No version can be read here: this folder has no {VERSION_FILE} with MARKETING_VERSION in Git.")
    elif recorded(app, version):
        print(f"{app} {version} already has the owner's ship record. Do not ask again.")
    elif why := unseen(os.getcwd()):
        print(f"{app} {version} is not ready, so do not ask the owner yet. {why}")
    else:
        print(json.dumps({"questions": [question(app, version)]}, indent=1))


def hooks_in(path: Path):
    """The part of a settings file that decides which hooks run; None when it cannot be read."""
    if not path.exists():
        return {}
    data = common.read_json(path)
    return {k: data[k] for k in ("hooks", "disableAllHooks") if data.get(k)} if isinstance(data, dict) else None


def settings(data: dict) -> None:
    folder = common.state_dir() / "hooks-at-start"
    mine = folder / f"{common.session_pid()}.json"
    if data.get("hook_event_name") == "SessionStart":
        for old in folder.glob("*.json"):
            if not common.pid_alive(old.stem):
                old.unlink(missing_ok=True)
        # After /clear or a compaction the process still runs the hooks it started with.
        if data.get("source") in ("clear", "compact") and mine.exists():
            return
        user = Path(os.environ.get("CLAUDE_CONFIG_DIR") or Path.home() / ".claude")
        project = Path(os.environ.get("CLAUDE_PROJECT_DIR") or data.get("cwd") or ".") / ".claude"
        files = [user / "settings.json", project / "settings.json", project / "settings.local.json"]
        common.write_json(mine, {os.path.realpath(f): hooks_in(f) for f in files})
    elif data.get("hook_event_name") == "ConfigChange" and not common.guards_off():
        path = os.path.realpath(data.get("file_path") or "")
        before, now = (common.read_json(mine) or {}).get(path), hooks_in(Path(path))
        if before is not None and now is not None and before != now:     # not known: let it through
            print(json.dumps({"decision": "block", "reason": "Fleet ship guard: hooks do not change in the middle "
                              "of a session. This file takes effect in the next one."}))


if __name__ == "__main__":
    mode = sys.argv[1] if len(sys.argv) > 1 else ""
    if mode == "--question":
        print_question()
    else:
        common.run_guard("ship_guard", {"--answer": answer, "--settings": settings}.get(mode, guard))
