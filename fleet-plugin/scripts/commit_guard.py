#!/usr/bin/env python3
"""PreToolUse, Bash: a commit waits until its new tests have been given a way to fail.

Runs testproof's `check` on what the commit will hold, when a session commits in a repository
with the test standard (it has tools/testproof.py), and denies with what is missing. The `git add` and
`git commit -a` in the same command have not run yet, so they are replayed on a scratch copy of
the index; the real one is never touched. It runs nothing from the repository: it uses the
plugin's own copy of testproof.py. Where the repository's Git hook will run the same check, it
stays out of the way. CI is the gate; this only says it sooner.
"""
import contextlib
import io
import json
import os
import re
import shlex
import shutil
import subprocess
import sys
import tempfile
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

HEREDOC = re.compile(r"<<-?[ \t]*(['\"]?)(\w+)\1([^\n]*)\n(?:.*?\n)??[ \t]*\2(?=\s|$)", re.S)
VALUE = {"--message", "--file", "--author", "--date", "--template", "--cleanup", "--trailer", "--fixup", "--squash",
         "--reuse-message", "--reedit-message", "--pathspec-from-file"}


def commands(text):
    """The simple commands in a shell line, as words. Quoted text stays one word, so it is never a command."""
    text = re.sub(r"\\\n", " ", HEREDOC.sub(r"\3", text))
    text = re.sub(r"^[ \t]*#.*$", "", text, flags=re.M)
    lex = shlex.shlex(text, posix=True, punctuation_chars=";&|()\n")
    lex.whitespace, lex.whitespace_split, lex.commenters = " \t\r", True, ""
    out = [[]]
    for word in lex:
        if word and not word.strip(";&|()\n"):
            out.append([])
        else:
            out[-1].append(word)
    for words in out:
        while words and re.fullmatch(r"\w+=.*|then|do|else|if|!|\{|command|env|exec|time", words[0], re.S):
            words = words[1:]
        kept, skip = [], False
        for w in words:
            if not skip and not re.match(r"\d*[<>]", w):
                kept.append(w)
            skip = bool(re.fullmatch(r"\d*[<>]+", w))
        if kept:
            yield kept


def git_call(words, cwd):
    """(folder, subcommand, its words, the -c settings), or None when this is not git."""
    if os.path.basename(words[0]) != "git":
        return None
    i, settings = 1, []
    while i < len(words) and words[i].startswith("-"):
        if words[i] in ("-C", "-c") and i + 1 < len(words):
            if words[i] == "-C":
                cwd = os.path.join(cwd, os.path.expanduser(words[i + 1]))
            else:
                settings.append(words[i + 1].lower())
            i += 1
        i += 1
    return (cwd, words[i], words[i + 1:], settings) if i < len(words) else None


def commit_options(words):
    """(flags, paths) of a git commit."""
    flags, paths, i = set(), [], 0
    while i < len(words):
        w = words[i]
        if w == "--":
            return flags, paths + words[i + 1:]
        if w.startswith("--"):
            flags.add(w.split("=")[0])
            i += w in VALUE
        elif w.startswith("-"):
            for n, letter in enumerate(w[1:], 2):
                flags.add("-" + letter)
                if letter in "mFCct":
                    i += n == len(w)
                    break
                if letter in "Su":
                    break
        else:
            paths.append(w)
        i += 1
    return flags, paths


def git(cwd, *args, env=None):
    r = subprocess.run(["git", *args], cwd=cwd, capture_output=True, text=True, timeout=5, stdin=subprocess.DEVNULL,
                       env={**os.environ, **(env or {})})
    return r.stdout.strip() if r.returncode == 0 else ""


def hook_checks(root, flags, settings):
    """Will the repository's own pre-commit hook run the same check?"""
    if flags & {"-n", "--no-verify"} or any(s.startswith("core.hookspath") for s in settings):
        return False
    hook = Path(root) / git(root, "rev-parse", "--git-path", "hooks/pre-commit")
    return hook.is_file() and os.access(hook, os.X_OK) and "testproof.py" in hook.read_text()


def refused(root, adds, flags, folder, paths):
    """What testproof says of the index as this commit would find it, or an empty string."""
    import testproof
    with tempfile.TemporaryDirectory(prefix="commit-guard-") as tmp:
        index = Path(root) / git(root, "rev-parse", "--git-path", "index")
        env = {"GIT_INDEX_FILE": f"{tmp}/index", "GIT_OBJECT_DIRECTORY": f"{tmp}/objects",
               "GIT_ALTERNATE_OBJECT_DIRECTORIES": str(Path(root) / git(root, "rev-parse", "--git-path", "objects"))}
        os.mkdir(f"{tmp}/objects")
        if index.is_file():
            shutil.copyfile(index, f"{tmp}/index")
        for where, words in adds:
            git(where, "add", *words, env=env)
        if flags & {"-a", "--all"}:
            git(root, "add", "-u", env=env)
        if paths:  # `git commit file` takes the file as it is on disk, and nothing else that is staged
            if not flags & {"-i", "--include"}:
                git(root, "read-tree", "HEAD", env=env)
            git(folder, "add", "--", *paths, env=env)
        out, kept = io.StringIO(), dict(os.environ)
        os.environ.update(env)
        try:
            with contextlib.redirect_stdout(out):
                code = testproof.main(["--root", root, "check", "--staged"])
        finally:
            os.environ.clear()
            os.environ.update(kept)
    return out.getvalue().strip() if code else ""


def main(data):
    command = (data.get("tool_input") or {}).get("command") or ""
    if "commit" not in command:
        return
    import common
    if common.guards_off():
        return
    cwd, adds = data.get("cwd") or os.getcwd(), []
    for words in commands(command):
        if words[0] == "cd" and len(words) > 1:
            cwd = os.path.join(cwd, os.path.expanduser(words[1]))
        call = git_call(words, cwd)
        if not call or call[1] not in ("add", "stage", "commit"):
            continue
        folder, verb, rest, settings = call
        if verb != "commit":
            if not set(rest) & {"-p", "-i", "-e", "--patch", "--interactive", "--edit"}:
                adds.append((folder, rest))
            continue
        flags, paths = commit_options(rest)
        root = git(folder, "rev-parse", "--show-toplevel")
        if not root or flags & {"--dry-run", "--help", "-h"} or not (Path(root) / "tools/testproof.py").is_file():
            continue
        if hook_checks(root, flags, settings):
            continue
        why = refused(root, adds, flags, folder, paths)
        if why:
            print(json.dumps({"hookSpecificOutput": {
                "hookEventName": "PreToolUse", "permissionDecision": "deny",
                "permissionDecisionReason": "New tests in this commit do not meet docs/TESTING.md yet:\n" + "\n".join(why.split("\n")[:12]) + "\n" + common.SWITCH}}))
            return


if __name__ == "__main__":
    try:
        main(json.load(sys.stdin))
    except (Exception, SystemExit) as err:  # a broken guard never stops work; the next brief reports it
        state = Path(os.environ.get("FLEET_STATE_DIR") or Path.home() / ".humanshaped" / "fleet")
        with contextlib.suppress(OSError):
            state.mkdir(parents=True, exist_ok=True)
            with open(state / "guard-errors.log", "a") as f:
                f.write(f"{int(time.time())}\tcommit_guard\t{type(err).__name__}: {' '.join(str(err).split())[:300]}\n")
    sys.exit(0)
