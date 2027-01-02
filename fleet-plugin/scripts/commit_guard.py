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


def expand(word, env):
    return re.sub(r"\$\{?([A-Za-z_]\w*)\}?", lambda m: env.get(m[1], m[0]), word)


# A comment, or a quoted string, which may hold a `#`.
COMMENT = re.compile(r"""('[^']*'|"(?:\\.|[^"\\])*"|\\.)|(?<![^\s;&|()])#[^\n]*""", re.S)
BINDS = re.compile(r"\b(?:for|select|read|local|declare|typeset|readonly|unset|mapfile|readarray|getopts|printf[ \t]+-v)\b"
                   r"""((?:'[^']*'|"(?:\\.|[^"\\])*"|[^;&|<>\n'"])*)""")
SOURCES = re.compile(r"(?:^|[;&|({\n]|\bthen|\bdo)\s*(?:source|eval|\.)\s")


def session_env(command):
    """What of the session's environment still holds inside this line. A name the line rebinds by
    other than an assignment is left out, as are `PWD` and `OLDPWD`, which move with `cd`; after
    `source` or `eval` any name may have changed."""
    if SOURCES.search(command):
        return {}
    bound = {"PWD", "OLDPWD", *re.findall(r"(?<![\w$])([A-Za-z_]\w*)\+=", command)}
    for rest in BINDS.findall(command):
        bound.update(re.findall(r"(?<!\S)([A-Za-z_]\w*)(?![^\s=])", rest))
    return {k: v for k, v in os.environ.items() if k not in bound}


def split(text):
    lex = shlex.shlex(text, posix=True, punctuation_chars=";&|()\n")
    lex.whitespace, lex.whitespace_split, lex.commenters = " \t\r", True, ""
    return list(lex)


# A program that runs the command after it: the options of its own that take a value.
WRAPPERS = {"command": (), "exec": ("-a",), "time": (), "nohup": (), "env": ("-u", "-C", "--unset", "--chdir"),
            "nice": ("-n", "--adjustment"), "timeout": ("-s", "-k", "--signal", "--kill-after"),
            "gtimeout": ("-s", "-k", "--signal", "--kill-after")}


def unwrap(words):
    """The words a wrapper runs; none for `command -v`, which only looks a name up."""
    wrapper, rest = words[0], words[1:]
    while rest and rest[0].startswith("-"):
        if wrapper == "command" and rest[0] in ("-v", "-V"):
            return []
        rest = rest[2 if rest[0] in WRAPPERS[wrapper] else 1:]
    return rest[1:] if wrapper.endswith("timeout") else rest       # its first word is the time limit


def lex(text):
    """`split`, taking out a comment's apostrophe if need be; None when the quotes still do not pair.
    Only then: COMMENT can misread nested quotes."""
    for comments in (False, True):
        try:
            return split(COMMENT.sub(lambda m: m[1] or "", text) if comments else text)
        except ValueError:
            pass
    return None


def words_of(text):
    """The words of a shell line, and never an error: a guard that stops here lets the whole line by.
    A quote inside `$( )` inside quotes is more than `shlex` follows, so then each substitution is
    read on its own, after the rest. Quotes that still do not pair are split plainly: a shell runs
    the lines before a syntax error, so they are still read."""
    found = lex(text)
    if found is not None:
        return found
    from device_guard import scan
    outer, inner = scan(text)
    found = lex(outer)
    if found is None:
        found = [w for w in re.split(r"([;&|\n()])|[ \t]+", outer) if w]
    for body in inner:
        found += ["\n", *words_of(body)]
    return found


def commands(text, env=None):
    """The simple commands in a shell line, as words. Quoted text stays one word, so it is never a command.
    With `env`, variables it holds or the line sets are filled in, and `env` follows the line."""
    filling, env = env is not None, {} if env is None else env
    text = re.sub(r"\\\n", " ", HEREDOC.sub(r"\3", text))
    text = re.sub(r"^[ \t]*#.*$", "", text, flags=re.M)
    out = [[]]
    for word in words_of(text):
        if word and not word.strip(";&|()\n"):
            out.append([])
        else:
            out[-1].append(word)
    for words in out:
        local = {}
        while words and (re.fullmatch(r"\w+=.*|then|do|else|if|!|\{", words[0], re.S) or words[0] in WRAPPERS):
            name, eq, value = words[0].partition("=")
            if eq:
                local[name] = expand(value, env)
            words = unwrap(words) if words[0] in WRAPPERS else words[1:]
        kept, skip = [], False
        for w in words:
            if not skip and not re.match(r"\d*[<>]", w):
                kept.append(w)
            skip = bool(re.fullmatch(r"\d*[<>]+", w))
        if not kept:
            env.update(local)               # a bare assignment stays in the shell
            continue
        if kept[0] == "export":
            env.update(local)
            env.update({k: expand(v, env) for k, eq, v in (w.partition("=") for w in kept[1:]) if eq})
        yield [expand(w, env) for w in kept] if filling else kept


def enter(cwd, to):
    """The folder `to` names from `cwd`, or None when the guard cannot know it: a variable only
    the shell knows, a command's output, or a folder that is not there yet."""
    folder = os.path.expanduser(to)
    if not os.path.isabs(folder):
        folder = os.path.join(cwd, folder) if cwd else ""
    if not folder or not os.path.isdir(folder) or not os.access(folder, os.X_OK):
        return None
    return folder


def readable(words, folder):
    """The words that are not an unread variable or command output (a file may have a `$` in its name)."""
    return [w for w in words if not ("$" in w or "`" in w or "__SUB__" in w)
            or folder and os.path.exists(os.path.join(folder, w))]


def git_call(words, cwd):
    """(folder, subcommand, its words, the -c settings), or None when this is not git. The
    folder is None when it cannot be known."""
    if os.path.basename(words[0]) != "git":
        return None
    i, settings = 1, []
    while i < len(words) and words[i].startswith("-"):
        if words[i] in ("-C", "-c") and i + 1 < len(words):
            if words[i] == "-C":
                cwd = enter(cwd, words[i + 1])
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
    if not cwd:                 # never run in whatever folder the guard happens to be in
        return ""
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
    cwd, adds, unchecked = enter(os.getcwd(), data.get("cwd") or "."), [], False
    env = {**session_env(command), "PWD": cwd or ""}
    for words in commands(command, env):
        if words[0] == "cd":
            to = next((w for w in words[1:] if w == "-" or not w.startswith("-")), None)
            if to is not None:
                cwd = enter(cwd, to)
                env["PWD"] = cwd or "$PWD"
            continue
        call = git_call(words, cwd)
        if not call or call[1] not in ("add", "stage", "commit"):
            continue
        folder, verb, rest, settings = call
        if verb != "commit":
            known = readable(rest, folder)
            # `git add -A $X` without its $X would add everything, so it is left out whole.
            if folder and not set(rest) & {"-p", "-i", "-e", "--patch", "--interactive", "--edit"} \
                    and (known == rest or any(not w.startswith("-") for w in known)):
                adds.append((folder, known))
            continue
        flags, paths = commit_options(rest)
        if flags & {"--dry-run", "--help", "-h"}:
            continue
        if not folder:
            unchecked = True
            continue
        root = git(folder, "rev-parse", "--show-toplevel")
        if not root or not (Path(root) / "tools/testproof.py").is_file():
            continue
        if hook_checks(root, flags, settings):
            continue
        known = readable(paths, folder)
        unchecked |= known != paths
        if paths and not known and not flags & {"-i", "--include"}:    # the index alone is not what it commits
            continue
        why = refused(root, adds, flags, folder, known)
        if why:
            common.deny("New tests in this commit do not meet docs/TESTING.md yet:\n"
                        + "\n".join(why.split("\n")[:12]) + "\n" + common.SWITCH)
            return
    if unchecked:
        common.add_context("The commit guard did not check all of a commit in this command: it could not read "
                           "its folder or a file name (a variable set elsewhere, or a folder the command makes). "
                           "CI is still the gate.")


if __name__ == "__main__":
    try:
        main(json.load(sys.stdin))
    except (Exception, SystemExit) as err:  # a broken guard never stops work; the next brief reports it
        state = Path(os.environ.get("FLEET_STATE_DIR") or Path.home() / ".humanshaped" / "fleet")
        with contextlib.suppress(OSError):
            state.mkdir(parents=True, exist_ok=True)
            with open(state / "guard-errors.log", "a") as f:
                f.write(f"{int(time.time())}\tcommit_guard\t{type(err).__name__}: {' '.join(str(err).split())[:300]}\n")
        if os.environ.get("FLEET_FALLBACK") and not isinstance(err, SystemExit):
            sys.exit(70)                     # run.py then asks the loaded copy
    sys.exit(0)
