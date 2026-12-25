#!/usr/bin/env python3
"""PreToolUse, Bash: a push waits until what it pushes has passed here.

Where a repository has tools/preflight.json, this denies `git push` of a commit whose checks have
not passed and that is not parked, and says what to run (docs/BEFORE-YOU-PUSH.md). It reads Git
and the record preflight.py keeps, with the plugin's own copy of preflight.py: it runs nothing
from the repository, uses no network, and writes nothing. --no-verify does not get past it.
The repository's pre-push hook does the same for every person and tool; this covers a clone where
the hook is off.
"""
import os
import re
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

SEPARATOR = re.compile(r"[;&|()\n]+")
REDIRECT = re.compile(r"\d*>&\d*-?|&>>?")            # `2>&1` is not two commands
TAKES_VALUE = {"-o", "--push-option", "--repo", "--receive-pack", "--exec"}
NOT_A_RUN = {"--list", "--verify", "--hook", "--help", "-h"}


def chains(text):
    """The command line cut wherever `&&` is not what joins two commands."""
    from commit_guard import HEREDOC, split
    text = REDIRECT.sub(" ", re.sub(r"\\\n", " ", HEREDOC.sub(r"\3", text)))
    text = re.sub(r"^[ \t]*#.*$", "", text, flags=re.M)
    try:
        words = split(text)
    except ValueError:
        from commit_guard import COMMENT
        words = split(COMMENT.sub(lambda m: m[1] or "", text))
    out, part, joint = [], [], ""

    def close():
        nonlocal part
        if part:
            out.append(part)
        part = []

    for word in words:
        if word and SEPARATOR.fullmatch(word):
            joint += word
            continue
        if joint:
            if joint.strip("\n") == "&&":
                part.append("&&")
            else:
                close()
            joint = ""
        part.append(word)
    close()
    return out


def simple_commands(chain, env):
    """The commands of one `&&` chain, as commit_guard reads them."""
    from commit_guard import commands
    piece = []
    for word in [*chain, "&&"]:
        if word != "&&":
            piece.append(word)
            continue
        if piece:
            line = " ".join(w if re.fullmatch(r"[\w@%+=:,./~$\{\}<>-]+", w) else "'" + w.replace("'", "'\\''") + "'"
                            for w in piece)
            yield from commands(line, env)
        piece = []


def switched(verb, rest, folder, git, now):
    """(commit, branch) after a `git switch` or `git checkout` earlier in the line, or `now` unchanged."""
    if "--" in rest:
        return now                                  # files are being restored, not a branch
    head = now[0] if now else git(folder, "rev-parse", "HEAD")
    plain = [w for w in rest if w == "-" or not w.startswith("-")]
    if any(w in ("-b", "-B", "-c", "-C", "--orphan") for w in rest):
        if not plain:
            return now
        start = plain[1:] and git(folder, "rev-parse", "--verify", "--quiet", f"{plain[1]}^{{commit}}")
        return start or head, plain[0]
    if len(plain) != 1 or "$" in plain[0]:
        return now
    name = "@{-1}" if plain[0] == "-" else plain[0]
    for ref in (f"refs/heads/{name}", f"refs/remotes/origin/{name}", name):
        commit = git(folder, "rev-parse", "--verify", "--quiet", f"{ref}^{{commit}}")
        if commit:
            return commit, "" if ref == name and name != "@{-1}" else name
    return now


def pushed(rest, folder, git, now=None):
    """[(commit, destination branch)] of one `git push`, from the words after `push`. `now` is the
    (commit, branch) an earlier switch in the same line leaves checked out."""
    plain, flags, i = [], set(), 0
    while i < len(rest):
        w = rest[i]
        if w.startswith("-") and len(w) > 1:
            flags.add(w.split("=")[0])
            if w in TAKES_VALUE:
                i += 1
            elif not w.startswith("--"):
                flags.update("-" + c for c in w[1:])
        else:
            plain.append(w)
        i += 1
    if flags & {"--dry-run", "-n", "--delete", "-d", "--help", "-h"}:
        return []
    head, branch = now or (git(folder, "rev-parse", "HEAD"), git(folder, "symbolic-ref", "--quiet", "--short", "HEAD"))
    every = flags & {"--all", "--branches", "--mirror"}
    refs = [] if every else (plain if "--repo" in flags else plain[1:])
    if not refs:
        return [] if "--tags" in flags and not every else [(head, branch)]
    out, tag = [], False
    for ref in refs:
        if ref == "tag":
            tag = True
            continue
        source, colon, target = ref.lstrip("+").partition(":")
        if tag or (colon and not source) or any(r.startswith("refs/tags/") for r in (source, target)):
            tag = False
            continue
        known = "$" not in source and "`" not in source
        if known and not git(folder, "show-ref", "--verify", f"refs/heads/{source}") \
                and git(folder, "show-ref", "--verify", f"refs/tags/{source}"):
            continue
        # A branch this same command makes is not there yet, so it is HEAD that will be pushed.
        known = known and source not in ("HEAD", "@") and not (now and source == branch)
        commit = known and git(folder, "rev-parse", "--verify", "--quiet", f"{source}^{{commit}}")
        name = target or (branch if source == "HEAD" else source)
        out.append((commit or head, name.removeprefix("refs/heads/")))
    return out


def preflight_root(words, folder, git, enter):
    """The repository a command runs the checks of, or None when it does not run them."""
    at = next((i for i, w in enumerate(words[:3]) if os.path.basename(w) == "preflight.py"), None)
    if at is None or (at and not os.path.basename(words[0]).startswith("python")) or set(words[at + 1:]) & NOT_A_RUN:
        return None
    if any(w.split("=")[0] == "--base" for w in words[at + 1:]):       # such a run records no pass
        return None
    script = Path(words[at]).expanduser()
    script = script if script.is_absolute() else Path(folder or "/nowhere") / script
    after = words[at + 1:]
    named = [w[7:] for w in after if w.startswith("--root=")]
    if "--root" in after:
        named = after[after.index("--root") + 1:][:1] or [""]
    if named:
        where = enter(folder, named[0]) if named[0] else None
        return git(where, "rev-parse", "--show-toplevel") or None
    if script.parent.name == "tools" and (script.parent.parent / ".git").exists():
        return os.path.realpath(script.parent.parent)
    return git(folder, "rev-parse", "--show-toplevel")


def main(data):
    command = (data.get("tool_input") or {}).get("command") or ""
    if "push" not in command:
        return
    import common
    from commit_guard import enter, git, git_call, session_env
    if common.guards_off():
        return
    cwd = enter(os.getcwd(), data.get("cwd") or ".")
    env = {**session_env(command), "PWD": cwd or ""}
    committed, checked_out, unbuilt = set(), {}, []
    for chain in chains(command):
        checked = set()                 # repositories the checks run for, earlier in this chain
        for words in simple_commands(chain, env):
            if words[0] == "cd":
                to = next((w for w in words[1:] if w == "-" or not w.startswith("-")), None)
                if to is not None:
                    cwd = enter(cwd, to)
                    env["PWD"] = cwd or "$PWD"
                continue
            ran = preflight_root(words, cwd, git, enter)
            if ran:
                checked.add(ran)
                committed.discard(ran)
                continue
            call = git_call(words, cwd)
            if not call or call[1] not in ("commit", "push", "switch", "checkout"):
                continue
            folder, verb, rest, _ = call
            # A folder that cannot be known (a variable set elsewhere, a folder this command makes) cannot be
            # judged, so the push is allowed here and left to the repository's .githooks/pre-push hook.
            root = folder and git(folder, "rev-parse", "--show-toplevel")
            if not root or not (Path(root) / "tools/preflight.json").is_file():
                continue
            if verb == "commit":
                if "--dry-run" not in rest:
                    committed.add(root)
                    checked.discard(root)
                continue
            if verb != "push":
                checked_out[root] = switched(verb, rest, folder, git, checked_out.get(root))
                continue
            if root in checked:
                continue
            refs = pushed(rest, folder, git, checked_out.get(root))
            reason = refused(root, refs, root in committed)
            if reason:
                common.deny(f"{reason}\n{common.SWITCH}")
                return
            unbuilt += left_to_github(root, refs)
    if unbuilt:
        note = (f"Not built here, because mac-runner is off: {', '.join(dict.fromkeys(unbuilt))}. GitHub will find "
                "any build error, so read that run after the push.")
        common.add_context(note)


def left_to_github(root, refs):
    """The app builds these pushes leave to GitHub."""
    import preflight
    out = []
    for commit, branch in refs:
        if commit and not (preflight.parked(root, commit) and branch != base_of(root)):
            try:
                project = preflight.Project(root, commit)
                out += preflight.unbuilt(project) if project.manifest else []
            except preflight.Error:
                pass                        # `refused` has already said what cannot be read
    return out


def base_of(root):
    import preflight
    return preflight.base_name(preflight.Project(root))


def refused(root, refs, committed):
    """Why these commits may not be pushed yet, or an empty string."""
    import preflight
    if not refs:
        return ""
    script = "tools/preflight.py" if (Path(root) / "tools/preflight.py").is_file() \
        else str(Path(__file__).resolve().parent / "preflight.py")
    run = f"python3 {script}"
    if committed:
        return (f"Commit first, then check, then push: this command commits and pushes at once, so nothing can have "
                f"checked the new commit. After the commit, run `{run}` as its own step, in the background or with "
                f"a 10 minute timeout.")
    for commit, branch in refs:
        if not commit or (preflight.parked(root, commit) and branch != preflight.base_name(preflight.Project(root))):
            continue
        try:
            findings, names = preflight.verdict(root, commit)
        except preflight.Error as err:
            return f"Not checked: {err}. Fix that, commit, and run `{run}` before the push."
        if findings:
            return (f"The workflows in {commit[:8]} break these rules: {' '.join(findings[:4])} Fix, commit, run "
                    f"`{run}`, and then push.")
        if names:
            return (f"Not checked yet: {commit[:8]} has not passed {', '.join(names)}. Run `{run}` as its own step, "
                    f"in the background or with a 10 minute timeout, because an app build takes many minutes; if it "
                    f"is cut off, run it again and it continues from what already passed. Then push. A fix goes in "
                    f"the same push. GitHub tests your commit merged with {base_of(root)}, so bring that in first if "
                    f"it moved. For unfinished work on a branch with no pull request: `{run} --park`.")
    return ""


if __name__ == "__main__":
    import common
    common.run_guard("push_guard", main)
