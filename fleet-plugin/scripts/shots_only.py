"""What of an app is only in its screenshot copy (Decision 079).

The owner, December 30, 2026: "Only code proven to exist just in the screenshot copy of an app skips screen review. Normal
tests and builds still run." The proof comes from the build configuration, never from what an author says:

- Swift: what a build without the SHOTS condition does not compile. Good only while no committed build setting defines SHOTS
  except on a command line that also builds the app under its `.shots` id.
- Android: a file in `src/shots/`, where the module declares `shots` and nothing wires that folder into another build.

Anything else is reviewed as before: a web hook, a changed access level, a file that cannot be read for certain."""
from __future__ import annotations

import functools
import re
import subprocess

# -- Swift ----------------------------------------------------------------

DIRECTIVE = re.compile(r"\s*#(if|elseif|else|endif)\b(.*)$")
TOKEN = re.compile(r"\s*(&&|\|\||!|\(|\)|[A-Za-z_]\w*)")


class Unsure(Exception):
    pass


def string(line, i, hashes):
    """The position after a string on one line that opened before `i`, reading what is filled into it."""
    close, escape = '"' + "#" * hashes, "\\" + "#" * hashes
    while i < len(line):
        if line.startswith(close, i):
            return i + len(close)
        if line.startswith(escape + "(", i):
            i = filled(line, i + len(escape) + 1)
        elif line.startswith(escape, i):
            i += len(escape) + 1
        else:
            i += 1
    raise Unsure


def filled(line, i):
    depth = 1
    while i < len(line):
        opens = re.compile(r'(#*)"').match(line, i)
        if opens:
            if line.startswith('""', opens.end()):
                raise Unsure
            i = string(line, opens.end(), len(opens[1]))
            continue
        if line.startswith("//", i) or line.startswith("/*", i):
            raise Unsure
        depth += {"(": 1, ")": -1}.get(line[i], 0)
        i += 1
        if not depth:
            return i
    raise Unsure


def lines_of(text):
    """(line, is it inside a comment or a long string where it starts, is it inside a long string) for each line."""
    if "#/" in text:                                    # a regular expression could hold anything
        raise Unsure
    comment, long = 0, None
    for line in text.split("\n"):
        yield line, bool(comment) or long is not None, long is not None
        i = 0
        while i < len(line):
            if comment:
                if line.startswith("*/", i):
                    comment, i = comment - 1, i + 2
                elif line.startswith("/*", i):
                    comment, i = comment + 1, i + 2
                else:
                    i += 1
            elif long is not None:
                escape = "\\" + "#" * long
                if line.startswith('"""' + "#" * long, i):
                    i, long = i + 3 + long, None
                elif line.startswith(escape + "(", i):
                    i = filled(line, i + len(escape) + 1)
                elif line.startswith(escape, i):
                    i += len(escape) + 1
                else:
                    i += 1
            elif line.startswith("//", i):
                break
            elif line.startswith("/*", i):
                comment, i = 1, i + 2
            else:
                opens = re.compile(r'(#*)"("")?').match(line, i)
                if not opens:
                    i += 1
                elif opens[2]:
                    long, i = len(opens[1]), opens.end()
                else:
                    i = string(line, opens.end(), len(opens[1]))


def value(condition):
    """False, True, or None (not known) for a compile condition in a build without SHOTS."""
    text = condition.split("//")[0].strip()
    tokens, at = [], 0
    while at < len(text):
        found = TOKEN.match(text, at)
        if not found:
            return None
        tokens.append(found[1])
        at = found.end()

    def either():
        out = both()
        while tokens and tokens[0] == "||":
            tokens.pop(0)
            right = both()
            out = True if True in (out, right) else False if out is right is False else None
        return out

    def both():
        out = one()
        while tokens and tokens[0] == "&&":
            tokens.pop(0)
            right = one()
            out = False if False in (out, right) else True if out is right is True else None
        return out

    def one():
        if not tokens:
            raise Unsure
        token = tokens.pop(0)
        if token == "!":
            out = one()
            return None if out is None else not out
        if token == "(":
            out = either()
            if not tokens or tokens.pop(0) != ")":
                raise Unsure
            return out
        if not re.match(r"\w", token):
            raise Unsure
        if tokens and tokens[0] == "(":                     # os(iOS), canImport(x): not known
            depth = 0
            while tokens:
                depth += {"(": 1, ")": -1}.get(tokens.pop(0), 0)
                if not depth:
                    break
            return None
        return {"SHOTS": False, "true": True, "false": False}.get(token)
    try:
        out = either()
    except Unsure:
        return None
    return None if tokens else out


def shipped(text):
    """The Swift a build without SHOTS compiles, as far as that is certain. The text itself when it is not."""
    if not re.search(r"\bSHOTS\b", text):
        return text
    out, frames = [], []                # a frame: "keep" (not known), "dead" (not yet taken), "live", or "done" (taken, past it)
    try:
        for line, hidden, _ in lines_of(text):
            found = None if hidden else DIRECTIVE.match(line)
            off = any(f in ("dead", "done") for f in frames)
            if not found:
                if not off:
                    out.append(line)
                continue
            word, rest = found[1], found[2]
            if word == "if":
                known = None if off else value(rest)
                frames.append("done" if off else "keep" if known is None else "live" if known else "dead")
                if frames[-1] == "keep":
                    out.append(line)
                continue
            if not frames:
                return text
            if frames[-1] == "keep":
                out.append(line)
            if word == "endif":
                frames.pop()
            elif frames[-1] == "live":
                frames[-1] = "done"
            elif frames[-1] == "dead":
                known = True if word == "else" else value(rest)
                if known is None:
                    frames[-1] = "keep"
                    out.append(line.replace("#elseif", "#if", 1))
                elif known:
                    frames[-1] = "live"
    except Unsure:
        return text
    return text if frames else "\n".join(out)


def plain(text):
    """Swift with what cannot change the build taken out: indents and empty lines, outside long strings."""
    try:
        return [line if long else line.strip() for line, _, long in lines_of(text) if long or line.strip()]
    except Unsure:
        return text.split("\n")


# -- the build configuration ---------------------------------------------

BUILDS = re.compile(r"\.(?:pbxproj|xcconfig|xcscheme|sh|ya?ml|rb|py|gradle|kts)$|(?:^|/)(?:Package\.swift|Makefile|Podfile|"
                    r"Fastfile|project\.json|preflight\.json)$")
GRADLE = re.compile(r"(?:^|/)[^/]*\.gradle(?:\.kts)?$")


SAID = re.compile(r"""\becho\s+(?:"[^"$`]*"|'[^']*')(?=\s*(?:;|&&|\|\||\}|$))""")       # a message: it sets nothing


def git(root, *args, data=None):
    done = subprocess.run(["git", "-C", str(root), *args], capture_output=True, input=data, timeout=60)
    if done.returncode:
        raise RuntimeError(f"git {args[0]} failed: {done.stderr.decode(errors='replace')[:200]}")
    return done.stdout


def bare(path, text):
    """The commands of a build file: comments out, and lines that run on joined."""
    if re.search(r"\.(?:sh|ya?ml|rb|py)$|(?:^|/)(?:Makefile|Podfile|Fastfile)$", path):
        text = re.sub(r"(?m)(^|\s)#.*$", r"\1", text)
    else:
        text = re.sub(r"(?s)/\*.*?\*/", " ", text)
        text = re.sub(r"(?m)(^|\s)//.*$", r"\1", text)
    return re.sub(r"\\\n", " ", text).split("\n")


@functools.lru_cache(maxsize=16)
def proof(root, ref):
    """(is SHOTS only ever set for the `.shots` app, the Android module folders whose `src/shots/` ships in no build)."""
    listed = [line.partition("\t") for line in git(root, "ls-tree", "-r", "-z", ref).decode().split("\0") if line]
    files = {path: meta.split()[2] for meta, _, path in listed if BUILDS.search(path) and meta.startswith("100")}
    read = {path: git(root, "cat-file", "blob", blob).decode(errors="replace") for path, blob in files.items()}
    swift, declares, wired = True, set(), False
    for path, text in read.items():
        commands = bare(path, text)
        if path.endswith(".py") and "xcodebuild" not in text:
            continue
        if not GRADLE.search(path):
            swift = swift and all("APP_ID_SUFFIX=.shots" in line for line in commands
                                  if re.search(r"(?:\b|-D)SHOTS\b", SAID.sub("echo", line)))
        if any(re.search(r"\b(?:bundle|publish)\w*Shots\b", line) for line in commands):
            wired = True
        if GRADLE.search(path):
            if any("src/shots" in line for line in commands):
                wired = True
            if any(re.search(r"""(?:create|register|maybeCreate)\(\s*["']shots["']""", line) or re.match(r"\s*shots\s*\{", line)
                   for line in commands):
                declares.add(path.rpartition("/")[0])
    return swift, frozenset() if wired else frozenset(declares)


def in_shots_folder(path, modules):
    found = re.match(r"(?:(.*)/)?src/shots/", path)
    return bool(found) and (found[1] or "") in modules


def hidden(root, base, head, paths):
    """The changed paths that are proven to differ in the screenshot copy alone. None of them when that cannot be read."""
    try:
        swift_head, modules_head = proof(str(root), head)
        swift_base, modules_base = proof(str(root), base)

        def text(ref, path):
            if not git(root, "ls-tree", ref, "--", path):
                return ""
            return git(root, "show", f"{ref}:{path}").decode(errors="replace")
        out = set()
        for path in paths:
            if in_shots_folder(path, modules_head):
                out.add(path)
            elif path.endswith(".swift") and swift_head and swift_base:
                before, after = text(base, path), text(head, path)
                if (re.search(r"\bSHOTS\b", before + after) and plain(shipped(before)) == plain(shipped(after))):
                    out.add(path)
        return out
    except (RuntimeError, OSError, ValueError, IndexError, subprocess.TimeoutExpired):
        return set()
