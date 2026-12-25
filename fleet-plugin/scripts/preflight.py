#!/usr/bin/env python3
"""Run here what GitHub would run for this branch, before you push. docs/BEFORE-YOU-PUSH.md is the page.

    python3 tools/preflight.py              # check the commit you are about to push
    python3 tools/preflight.py --list       # what it would run, without running it
    python3 tools/preflight.py --all        # ignore what this branch changed
    python3 tools/preflight.py --base REF   # compare with another branch
    python3 tools/preflight.py --verify     # only the rules every workflow keeps
    python3 tools/preflight.py --park       # unfinished work: let this commit be pushed unchecked
    python3 tools/preflight.py --hook       # what .githooks/pre-push runs

tools/preflight.json names each check once. A check's paths come from its workflow file, so the
two cannot drift. What passed is remembered, so a check runs again only when its files change.
A top-level "pip" list in the manifest is installed into one virtual environment kept beside that
record, and `python3` in a check is that one.
Exit 0: all passed or nothing to do. 1: something failed. 75: the computer stayed busy.
The fleet plugin keeps an identical copy (fleet-plugin/scripts/preflight.py) for its push guard.
"""
from __future__ import annotations

import argparse
import contextlib
import hashlib
import importlib.util
import json
import os
import re
import shutil
import signal
import subprocess
import sys
import tempfile
import time
from pathlib import Path

MANIFEST = "tools/preflight.json"
WORKFLOWS = ".github/workflows/"
KEEP = 500              # passes and parked commits remembered
BUSY = 75
MINUTES = 10
HEAVY_MINUTES = 25      # an app build can take over ten minutes on a busy computer
PIP_SECONDS = 300
HEAVY_WAIT = 600        # seconds to wait for a busy Mac
# Git sets these for a hook. A check that makes its own repository must not inherit them.
GIT_LOCAL = ("GIT_DIR", "GIT_WORK_TREE", "GIT_INDEX_FILE", "GIT_PREFIX", "GIT_COMMON_DIR", "GIT_OBJECT_DIRECTORY",
             "GIT_ALTERNATE_OBJECT_DIRECTORIES", "GIT_NAMESPACE", "GIT_CONFIG_PARAMETERS", "GIT_CONFIG_COUNT",
             "GIT_QUARANTINE_PATH")


class Error(Exception):
    """Something preflight cannot read or do. Never read as "no checks"."""


# ── Git ───────────────────────────────────────────────────────────────────

def clean_env() -> dict:
    return {k: v for k, v in os.environ.items() if k not in GIT_LOCAL}


def git(root, *args, check=False, data=None):
    """The command's output, or None when it fails (with check, an Error)."""
    r = subprocess.run(["git", *args], cwd=root, capture_output=True, input=data, env=clean_env(), timeout=60,
                       **({} if data is not None else {"stdin": subprocess.DEVNULL}))
    if r.returncode:
        if check:
            raise Error(f"git {args[0]} failed: {r.stderr.decode(errors='replace').strip()[:300]}")
        return None
    return r.stdout.decode(errors="surrogateescape")


def resolve(root, ref):
    if re.fullmatch(r"[0-9a-f]{40}", ref):
        return ref
    out = git(root, "rev-parse", "--verify", "--quiet", "--end-of-options", f"{ref}^{{commit}}")
    return out.strip() if out else None


def rows(root, commit) -> list:
    """(path, "mode type sha") for every file of the commit."""
    out = git(root, "ls-tree", "-r", "-z", "--full-tree", commit, check=True)
    return [(path, meta) for meta, _, path in (row.partition("\t") for row in out.split("\0") if row)]


# ── reading a workflow's `on:` and `concurrency:` ─────────────────────────

KEY = re.compile(r"""^(?P<k>"(?:\\.|[^"\\])*"|'(?:''|[^'])*'|[^\s\[\]{}'"#&*|>][^'"]*?)\s*:(?:\s+(?P<v>.*))?$""")


def uncomment(line: str) -> str:
    quote, before = "", ""          # a quote opens a string only where a value can start
    for i, c in enumerate(line):
        if quote:
            if c == quote:
                quote = ""
            continue
        if c in "\"'" and before in ("", ":", "-", "[", "{", ","):
            quote = c
        elif c == "#" and (i == 0 or line[i - 1] in " \t"):
            return line[:i].rstrip()
        if c not in " \t":
            before = c
    return line.rstrip()


def unquote(text: str) -> str:
    if len(text) > 1 and text[0] == text[-1] and text[0] in "\"'":
        return text[1:-1].replace("''", "'") if text[0] == "'" else re.sub(r"\\(.)", r"\1", text[1:-1])
    return text


def depth(text: str) -> int:
    bare = re.sub(r""""(?:\\.|[^"\\])*"|'[^']*'""", "", text)
    return bare.count("[") + bare.count("{") - bare.count("]") - bare.count("}")


class Yaml:
    """The part of YAML a workflow's trigger uses. Anything else raises Error."""

    def __init__(self, lines):
        self.lines, self.i, self.anchors = list(lines), 0, {}

    def peek(self):
        while self.i < len(self.lines):
            s = uncomment(self.lines[self.i])
            if s.strip():
                if s.lstrip(" ").startswith("\t"):
                    raise Error("a tab indents a line")
                return len(s) - len(s.lstrip(" ")), s.strip()
            self.i += 1
        return None

    def block(self, ind):
        p = self.peek()
        if p[1] == "-" or p[1].startswith("- "):
            return self.sequence(p[0])
        if KEY.match(p[1]):
            return self.mapping(p[0])
        self.i += 1
        return self.value(p[1], ind)

    def sequence(self, ind):
        out = []
        while (p := self.peek()) and p[0] == ind and (p[1] == "-" or p[1].startswith("- ")):
            rest = p[1][1:].lstrip()
            if rest and KEY.match(rest):
                at = ind + len(p[1]) - len(rest)
                self.lines[self.i] = " " * at + rest
                out.append(self.mapping(at))
                continue
            self.i += 1
            if rest:
                out.append(self.value(rest, ind))
            else:
                nxt = self.peek()
                out.append(self.block(ind) if nxt and nxt[0] > ind else None)
        if p and p[0] > ind:
            raise Error(f"unexpected indentation at {p[1]!r}")
        return out

    def mapping(self, ind):
        out = {}
        while (p := self.peek()) and p[0] == ind and not (p[1] == "-" or p[1].startswith("- ")):
            m = KEY.match(p[1])
            if not m:
                raise Error(f"cannot read {p[1]!r}")
            self.i += 1
            rest, anchor = (m["v"] or "").strip(), None
            if rest.startswith("&"):
                anchor, _, rest = rest[1:].partition(" ")
                rest = rest.strip()
            if rest:
                value = self.value(rest, ind)
            else:
                nxt = self.peek()
                inside = nxt and (nxt[0] > ind or (nxt[0] == ind and (nxt[1] == "-" or nxt[1].startswith("- "))))
                value = self.block(ind) if inside else None
            if anchor:
                self.anchors[anchor] = value
            out[unquote(m["k"])] = value
        if p and p[0] > ind:
            raise Error(f"unexpected indentation at {p[1]!r}")
        return out

    def value(self, text, ind):
        """The value that starts with `text`, on a line indented `ind`."""
        if text.startswith("&"):
            anchor, _, rest = text[1:].partition(" ")
            self.anchors[anchor] = value = self.value(rest.strip(), ind)
            return value
        if text.startswith("*"):
            if text[1:] not in self.anchors:
                raise Error(f"unknown alias {text}")
            return self.anchors[text[1:]]
        if text[0] in "|>":
            body = []
            while self.i < len(self.lines):
                line = self.lines[self.i]
                if line.strip() and len(line) - len(line.lstrip(" ")) <= ind:
                    break
                body.append(line.strip())
                self.i += 1
            return "\n".join(body).strip()
        if text[0] in "[{":
            while depth(text) > 0:
                p = self.peek()
                if not p:
                    raise Error("a list or map is never closed")
                text, self.i = f"{text} {p[1]}", self.i + 1
            value, at = self.flow(text, 0)
            if text[at:].strip():
                raise Error(f"text after a list or map: {text!r}")
            return value
        if text[0] in "\"'":
            whole = re.compile(r""""(?:\\.|[^"\\])*"|'(?:''|[^'])*'""")
            while not whole.fullmatch(text):
                p = self.peek()
                if not p or whole.match(text):
                    raise Error(f"cannot read the quoted text {text!r}")
                text, self.i = f"{text} {p[1]}", self.i + 1
            return unquote(text)
        while (p := self.peek()) and p[0] > ind:
            if KEY.match(p[1]):
                raise Error(f"unexpected indentation at {p[1]!r}")
            text, self.i = f"{text} {p[1]}", self.i + 1
        return text

    def flow(self, s, i):
        i = len(s) - len(s[i:].lstrip())
        if i >= len(s):
            raise Error(f"cannot read {s!r}")
        if s[i] in "[{":
            end, out = ("]", []) if s[i] == "[" else ("}", {})
            i += 1
            while True:
                i = len(s) - len(s[i:].lstrip(" ,"))
                if i >= len(s):
                    raise Error(f"cannot read {s!r}")
                if s[i] == end:
                    return out, i + 1
                value, i = self.flow(s, i)
                if end == "]":
                    out.append(value)
                    continue
                i = len(s) - len(s[i:].lstrip())
                inner = None
                if s[i:i + 1] == ":":
                    inner, i = self.flow(s, i + 1)
                out[value] = inner
        m = re.compile(r""""(?:\\.|[^"\\])*"|'(?:''|[^'])*'""").match(s, i)
        if m:
            return unquote(m[0]), m.end()
        m = re.compile(r"&([^\s,\[\]{}]+)\s*").match(s, i)
        if m:
            value, at = self.flow(s, m.end())
            self.anchors[m[1]] = value
            return value, at
        m = re.compile(r"(?:(?!:(?:\s|$))[^,\[\]{}])+").match(s, i)
        if not m:
            raise Error(f"cannot read {s!r}")
        word = m[0].strip()
        if word.startswith("*"):
            if word[1:] not in self.anchors:
                raise Error(f"unknown alias {word}")
            return self.anchors[word[1:]], m.end()
        return word, m.end()


def section(text: str, key: str):
    """The value of one top-level key, or (False, None)."""
    lines = text.lstrip("\ufeff").split("\n")
    start = re.compile(rf"""^(?:{key}|"{key}"|'{key}')\s*:(?:\s|$)""")
    for i, line in enumerate(lines):
        if start.match(line):
            end = i + 1
            while end < len(lines) and not re.match(r"""^[A-Za-z_"'][^:]*:(\s|$)""", lines[end]):
                end += 1
            doc = Yaml(lines[i:end])
            found = doc.mapping(0)
            if doc.peek():
                raise Error(f"cannot read all of {key}:")
            return True, found[key]
    return False, None


class Workflow:
    def __init__(self, name: str, text: str):
        self.name = name
        try:
            found, on = section(text, "on")
            if not found or not on:
                raise Error("it has no on: that can be read")
            if isinstance(on, str):
                on = {on: None}
            elif isinstance(on, list):
                on = {event: None for event in on}
            if not isinstance(on, dict):
                raise Error("its on: is not a name, a list, or a map")
            self.on = {}
            for event, value in on.items():
                if event in ("push", "pull_request", "pull_request_target"):
                    if value is not None and not isinstance(value, dict):
                        raise Error(f"cannot read the filters of {event}")
                    self.on[event] = {k: [v] if isinstance(v, str) else v for k, v in (value or {}).items()}
                    if any(not isinstance(v, list) for k, v in self.on[event].items()
                           if k.startswith(("branches", "tags", "paths"))):
                        raise Error(f"cannot read the filters of {event}")
                else:
                    self.on[event] = value
            self.concurrency = section(text, "concurrency")[1]
        except (Error, TypeError, IndexError, RecursionError) as err:
            raise Error(f"{WORKFLOWS}{name}: {err}") from None

    def tags_only(self) -> bool:
        push = self.on.get("push") or {}
        return bool({"tags", "tags-ignore"} & push.keys()) and not {"branches", "branches-ignore"} & push.keys()

    def starts_on_changes(self) -> bool:
        """A push of a branch, or a pull request."""
        return bool({"pull_request", "pull_request_target"} & self.on.keys()) or ("push" in self.on and not self.tags_only())

    def filter(self) -> dict:
        event = next((self.on[e] for e in ("pull_request", "pull_request_target", "push") if e in self.on), None) or {}
        return {k: event[k] for k in ("paths", "paths-ignore") if k in event}


# ── which files a filter matches, as GitHub does ──────────────────────────

def glob(pattern: str):
    out, i = "", 0
    while i < len(pattern):
        c = pattern[i]
        if pattern.startswith("**/", i) and (i == 0 or pattern[i - 1] == "/"):
            out, i = out + "(?:.*/)?", i + 3
            continue
        if pattern.startswith("**", i):
            out, i = out + ".*", i + 2
            continue
        if c == "*":
            out += "[^/]*"
        elif c in "?+" and out:         # zero or one, and one or more, of what came before
            out += c
        elif c == "[" and "]" in pattern[i + 1:]:
            end = pattern.index("]", i + 1)
            out, i = out + pattern[i:end + 1], end
        elif c == "\\" and i + 1 < len(pattern):
            out, i = out + re.escape(pattern[i + 1]), i + 1
        else:
            out += re.escape(c)
        i += 1
    return re.compile(out, re.S)


def matcher(patterns):
    """True for a path the last matching pattern includes; `!` takes one back out."""
    rules = [(not p.startswith("!"), glob(p.removeprefix("!"))) for p in patterns]

    def match(path):
        for wanted, rx in reversed(rules):
            if rx.fullmatch(path):
                return wanted
        return False
    return match


def reads(filters: dict):
    """Whether a path is one a filter starts for. No filter: every path."""
    if "paths" in filters:
        return matcher(filters["paths"])
    if "paths-ignore" in filters:
        ignored = matcher(filters["paths-ignore"])
        return lambda path: not ignored(path)
    return lambda path: True


# ── the manifest and the shape rules ──────────────────────────────────────

class Project:
    """The manifest and workflows of the folder (commit=None) or of one commit."""

    def __init__(self, root, commit=None):
        self.root, self.commit, self._rows, self.digests = str(root), commit, None, {}
        if commit is None:
            folder = Path(self.root) / WORKFLOWS
            texts = {p.name: p.read_text(errors="replace") for p in sorted(folder.glob("*.y*ml")) if p.is_file()}
            path = Path(self.root) / MANIFEST
            manifest = path.read_text() if path.is_file() else None
        else:
            wanted = [p for p, _ in self.rows if p == MANIFEST
                      or (p.startswith(WORKFLOWS) and p.endswith((".yml", ".yaml")) and p.count("/") == 2)]
            blobs = self.blobs(wanted)
            manifest = blobs.pop(MANIFEST, None)
            texts = {p[len(WORKFLOWS):]: text for p, text in blobs.items()}
        self.texts = texts
        self.manifest = None
        if manifest is not None:
            self.manifest = self.parse(manifest)
            self.workflows = {name: Workflow(name, text) for name, text in texts.items()}

    @property
    def rows(self):
        if self._rows is None:
            self._rows = rows(self.root, self.commit)
        return self._rows

    def blobs(self, paths) -> dict:
        if not paths:
            return {}
        meta = dict(self.rows)
        data = "".join(meta[p].split()[2] + "\n" for p in paths).encode()
        r = subprocess.run(["git", "cat-file", "--batch"], cwd=self.root, input=data, capture_output=True,
                           env=clean_env(), timeout=60)
        out, at, found = r.stdout, 0, {}
        for p in paths:
            end = out.index(b"\n", at)
            size = int(out[at:end].split()[2])
            found[p] = out[end + 1:end + 1 + size].decode(errors="replace")
            at = end + 2 + size
        return found

    @staticmethod
    def parse(text: str) -> dict:
        try:
            data = json.loads(text)
            checks, only = data.get("checks", []), data.get("github_only", {})
            names = [c["name"] for c in checks]
            for c in checks:
                if not (isinstance(c["name"], str) and isinstance(c["run"], str) and c["run"].strip()
                        and isinstance(c["workflow"], str)):
                    raise ValueError(f"check {c.get('name')!r} needs a name, a workflow, and a run command")
                if not all(isinstance(x, str) for x in [*c.get("needs", []), *c.get("paths", [])]):
                    raise ValueError(f"check {c['name']!r}: needs and paths are lists of text")
                float(c.get("minutes", MINUTES))
            if not all(isinstance(x, str) and re.fullmatch(r"[A-Za-z0-9][\w.\[\],<>=!~-]*", x) for x in data.get("pip", [])):
                raise ValueError("pip is a list of package names")
            if len(set(names)) != len(names):
                raise ValueError("two checks share a name")
            if not isinstance(only, dict) or not all(isinstance(v, str) for v in only.values()):
                raise ValueError("github_only is a map of a workflow file to its reason")
        except (ValueError, KeyError, TypeError, AttributeError) as err:
            raise Error(f"{MANIFEST} cannot be read: {err}") from None
        return {**data, "checks": checks, "github_only": only}

    def filters(self, check: dict) -> dict:
        if "paths" in check:
            return {"paths": check["paths"]}
        workflow = self.workflows.get(check["workflow"])
        return workflow.filter() if workflow else {}

    def findings(self) -> list:
        """The shape rules. Each message is one sentence with the fix."""
        out = []
        checked = {c["workflow"] for c in self.manifest["checks"]}
        only = self.manifest["github_only"]
        for name in sorted(checked | set(only)):
            if name not in self.workflows:
                out.append(f"{MANIFEST} names {name}, which is not in {WORKFLOWS}, so remove or rename that entry.")
        for name, reason in sorted(only.items()):
            if len(reason.split()) < 4:
                out.append(f"{name} is in github_only without a real reason, so say in at least four words why it "
                           "cannot run here.")
        for name, w in sorted(self.workflows.items()):
            if w.starts_on_changes() and name not in checked and name not in only:
                out.append(f"{name} runs on a push or pull request with no local check, so add it to checks or to "
                           f"github_only in {MANIFEST}.")
            push = w.on.get("push")
            if "push" in w.on and not w.tags_only() and (
                    not {"branches", "tags"} & push.keys() or {"*", "**"} & set(push.get("branches", []))):
                out.append(f"{name} runs on a push to every branch, so it runs on unfinished work and twice beside a "
                           "pull request; give push the default branch only (branches: [main]).")
            if {"pull_request", "pull_request_target"} & w.on.keys():
                cancel = w.concurrency.get("cancel-in-progress") if isinstance(w.concurrency, dict) else None
                if str(cancel).lower() in ("none", "false"):
                    out.append(f"{name} lets a replaced pull request run finish, so add a top-level concurrency group "
                               "with cancel-in-progress: true.")
        return out


# ── what changed, what is needed, what passed ─────────────────────────────

def base_ref(project, override=None):
    if override:
        return override
    base = (project.manifest or {}).get("base")
    if not base:
        head = git(project.root, "symbolic-ref", "--quiet", "--short", "refs/remotes/origin/HEAD")
        base = head.strip().removeprefix("origin/") if head else "main"
    return next((r for r in (f"origin/{base}", base) if resolve(project.root, r)), None)


def base_name(project) -> str:
    base = (project.manifest or {}).get("base")
    if base:
        return base
    head = git(project.root, "symbolic-ref", "--quiet", "--short", "refs/remotes/origin/HEAD")
    return head.strip().removeprefix("origin/") if head else "main"


def changed_files(project, base=None):
    """(merge base, files changed since it), or (None, None) when there is nothing to compare with."""
    ref = base_ref(project, base)
    if base and not resolve(project.root, base):
        raise Error(f"there is no commit called {base}")
    found = git(project.root, "merge-base", ref, project.commit) if ref else None
    if not found:
        return None, None
    since = found.strip()
    out = git(project.root, "diff-tree", "-r", "-z", "--no-renames", "--name-only", since, project.commit, check=True)
    return since, [p for p in out.split("\0") if p]


class State:
    """<git common dir>/preflight/passed.json."""

    def __init__(self, root):
        common = git(root, "rev-parse", "--git-common-dir", check=True).strip()
        self.path = (Path(root) / common / "preflight" / "passed.json").resolve()

    def read(self) -> dict:
        try:
            data = json.loads(self.path.read_text())
            return {"passed": dict(data.get("passed", {})), "parked": dict(data.get("parked", {}))}
        except (OSError, ValueError, AttributeError, TypeError):
            return {"passed": {}, "parked": {}}

    def add(self, kind: str, key: str) -> None:
        self.path.parent.mkdir(parents=True, exist_ok=True)
        with open(self.path.with_name("lock"), "w") as lock:
            with contextlib.suppress(ImportError):
                import fcntl
                fcntl.flock(lock, fcntl.LOCK_EX)
            data = self.read()
            data[kind][key] = time.time()
            data[kind] = dict(sorted(data[kind].items(), key=lambda kv: kv[1])[-KEEP:])
            tmp = self.path.with_name(f"passed.{os.getpid()}.tmp")
            tmp.write_text(json.dumps(data))
            os.replace(tmp, self.path)


def key_of(project, check) -> str:
    filters = project.filters(check)
    seen = json.dumps(filters, sort_keys=True)
    if seen not in project.digests:         # checks that read the same files share one pass over them
        match = reads(filters)
        files = "".join(f"{meta}\t{path}\n" for path, meta in project.rows if match(path))
        project.digests[seen] = hashlib.sha256(files.encode(errors="surrogateescape")).hexdigest()
    return hashlib.sha256(json.dumps([check, filters, project.digests[seen]], sort_keys=True).encode()).hexdigest()


def select(project, base=None, everything=False):
    """(checks needed, GitHub-only workflows that would run, merge base)."""
    since, files = changed_files(project, base)
    everything = everything or files is None

    def touched(filters):
        if everything or not filters:
            return True
        match = reads(filters)
        return any(match(f) for f in files)

    checks = [c for c in project.manifest["checks"] if touched(project.filters(c))]
    only = [(name, why) for name, why in sorted(project.manifest["github_only"].items())
            if name in project.workflows and touched(project.workflows[name].filter())]
    return checks, only, since


# ── the manifest's Python packages ────────────────────────────────────────

class Venv:
    """One virtual environment for the manifest's "pip" list, beside the record of what passed."""

    def __init__(self, project):
        self.wanted = (project.manifest or {}).get("pip") or []
        self.path = State(project.root).path.parent / "venv"
        self.bin = self.path / ("Scripts" if os.name == "nt" else "bin")
        self.stamp, self.failed = self.path / "preflight-pip.json", self.path / "preflight-failed"

    def ready(self) -> bool:
        try:
            return json.loads(self.stamp.read_text()) == self.wanted and (self.bin / "python").exists()
        except (OSError, ValueError):
            return False

    def make(self) -> bool:
        """True when there is nothing to install or it is installed. A failure is said, not raised."""
        if not self.wanted or self.ready():
            return bool(self.wanted)
        print(f"  installing {', '.join(self.wanted)} for the checks", flush=True)
        shutil.rmtree(self.path, ignore_errors=True)
        self.path.parent.mkdir(parents=True, exist_ok=True)
        try:
            for command in ([sys.executable, "-m", "venv", "--system-site-packages", str(self.path)],
                            [str(self.bin / "python"), "-m", "pip", "install", "--quiet", *self.wanted]):
                code, text = bounded(command, self.path.parent, clean_env(), PIP_SECONDS)
                if code != 0:
                    raise OSError(text[-1] if code is not None else f"not done after {PIP_SECONDS / 60:g} minutes")
        except OSError as err:
            print(f"warning: the Python packages did not install ({err}). Checks that need them are not run here.")
            self.path.mkdir(parents=True, exist_ok=True)
            self.failed.write_text(json.dumps(self.wanted))
            return False
        self.stamp.write_text(json.dumps(self.wanted))
        return True

    def python(self):
        """The Python a check gets, for asking what it can import; None when it is not made yet."""
        if self.wanted and self.ready():
            return str(self.bin / "python")
        if self.wanted and not self.failed.exists():
            return None
        return shutil.which("python3")

    def env(self) -> dict:
        if not (self.wanted and self.ready()):
            return {}
        return {"VIRTUAL_ENV": str(self.path), "PATH": f"{self.bin}{os.pathsep}{os.environ.get('PATH', '')}"}


# ── what a check needs from this computer ─────────────────────────────────

def android_sdk():
    places = [os.environ.get("ANDROID_HOME"), os.environ.get("ANDROID_SDK_ROOT"),
              Path.home() / "Library/Android/sdk", Path.home() / "Android/Sdk",
              Path(os.environ.get("LOCALAPPDATA") or Path.home() / "AppData/Local") / "Android/Sdk"]
    return next((str(p) for p in places if p and Path(p).is_dir()), None)


def fleet_checkout():
    """The fleet repository this computer works with: FLEET_REPO, or the fleet plugin's config."""
    path = os.environ.get("FLEET_REPO")
    if not path:
        state = Path(os.environ.get("FLEET_STATE_DIR") or Path.home() / ".humanshaped" / "fleet")
        try:
            path = json.loads((state / "config.json").read_text()).get("fleet_checkout")
        except (OSError, ValueError, AttributeError):
            path = None
    found = Path(path).expanduser() if path else None
    return str(found) if found and (found / "tests").is_dir() else None


def missing(need: str, venv=None) -> str:
    """Why this computer cannot give what a check needs, or ""."""
    if need == "mac":
        return "" if sys.platform == "darwin" else "needs a Mac"
    if need == "android-sdk":
        return "" if android_sdk() else "no Android SDK"
    if need == "fleet-checkout":
        return "" if fleet_checkout() else "no fleet repository here; set FLEET_REPO to check against one"
    if need == "java":
        found = shutil.which("java")
        if found == "/usr/bin/java" and sys.platform == "darwin":       # a stub until a JDK is installed
            found = subprocess.run(["/usr/libexec/java_home"], capture_output=True, timeout=20).returncode == 0
        return "" if found or os.environ.get("JAVA_HOME") else "no Java"
    if need.startswith("python:"):
        module = need[7:]
        python = venv.python() if venv else shutil.which("python3")
        if python is None and re.fullmatch(r"\w+", module):
            return ""                   # the packages are not installed yet; a run installs them first
        # Asked from the root of the disk, so that no file in the repository can answer.
        if python and re.fullmatch(r"\w+", module) and subprocess.run(
                [python, "-c", f"import {module}"], cwd=os.path.abspath(os.sep), capture_output=True,
                timeout=30).returncode == 0:
            return ""
        return f"no Python module {module}"
    return "" if shutil.which(need) else f"no {need}"


def not_here(check, venv=None) -> str:
    return ", ".join(filter(None, (missing(n, venv) for n in check.get("needs", []))))


# ── for the push guard: reads only ────────────────────────────────────────

def needed(root, commit) -> list:
    """Names of the checks this commit needs."""
    project = Project(root, resolve(root, commit) or commit)
    return [c["name"] for c in select(project)[0]] if project.manifest else []


def unproved(root, commit) -> list:
    """Names of checks this commit needs, that can run here, and have not passed."""
    project = Project(root, resolve(root, commit) or commit)
    if not project.manifest:
        return []
    passed, venv = State(root).read()["passed"], Venv(project)
    return [c["name"] for c in select(project)[0] if key_of(project, c) not in passed and not not_here(c, venv)]


def parked(root, commit) -> bool:
    return (resolve(root, commit) or commit) in State(root).read()["parked"]


# ── running ───────────────────────────────────────────────────────────────

def stop_group(proc) -> None:
    """Everything the check started, whether or not the check itself has ended."""
    if not hasattr(os, "killpg"):
        proc.kill()
        return
    for sig in (signal.SIGTERM, signal.SIGKILL):
        try:
            os.killpg(proc.pid, sig)
        except (ProcessLookupError, PermissionError):
            return
        with contextlib.suppress(subprocess.TimeoutExpired):
            proc.wait(timeout=5 if sig == signal.SIGTERM else 1)
        time.sleep(0.05)


def bounded(command, cwd, env, seconds):
    """(exit code, or None when it was stopped for time; the last lines of output). Nothing it started
    outlives it, even when preflight itself is told to stop."""
    with tempfile.TemporaryFile() as out:
        proc = subprocess.Popen(command, cwd=cwd, env=env, stdin=subprocess.DEVNULL, stdout=out,
                                stderr=subprocess.STDOUT, start_new_session=True)
        try:
            code = proc.wait(timeout=seconds)
        except subprocess.TimeoutExpired:
            code = None
        finally:
            stop_group(proc)
        out.seek(max(0, out.seek(0, os.SEEK_END) - 100_000))
        return code, out.read().decode(errors="replace").rstrip().split("\n")[-40:]


def execute(root, check, since, venv, quiet_cpu=False):
    """(passed, what happened, the last lines of output)."""
    env = {**clean_env(), **venv.env(), "PREFLIGHT": "1", "PREFLIGHT_BASE": since or "HEAD"}
    if "android-sdk" in check.get("needs", []):
        env["ANDROID_HOME"] = android_sdk()
    if "fleet-checkout" in check.get("needs", []):
        env["FLEET_REPO"] = fleet_checkout()
    command = ["sh", "-c", check["run"]]
    if shutil.which("nice"):
        command = ["nice", "-n", "10", *command]
    if quiet_cpu and sys.platform == "darwin" and shutil.which("taskpolicy"):
        command = ["taskpolicy", "-c", "utility", *command]
    minutes = float(check.get("minutes", HEAVY_MINUTES if check.get("heavy") else MINUTES))
    started = time.monotonic()
    code, tail = bounded(command, root, env, minutes * 60)
    took = time.monotonic() - started
    what = f"{took:.0f} s" if code == 0 else f"stopped after {minutes:g} minutes" if code is None else f"exit {code}"
    return code == 0, what, tail


def load_devlease(root):
    """The lease rules: the repository's copy, else the plugin's beside this file."""
    for path in (Path(root) / "tools/devlease.py", Path(__file__).resolve().parent / "mac/devlease.py"):
        if path.is_file():
            try:
                spec = importlib.util.spec_from_file_location("preflight_devlease", path)
                module = importlib.util.module_from_spec(spec)
                spec.loader.exec_module(module)
                module.OWNER = Path(root).name.lower()
                return module
            except Exception as err:  # noqa: BLE001
                print(f"warning: {path.name} did not load, so no lease is taken: {err}")
    return None


@contextlib.contextmanager
def heavy_turn(root):
    """One heavy check at a time on a shared Mac. Yields why it could not be had, or ""."""
    lease = load_devlease(root) if sys.platform == "darwin" else None
    if not lease:
        yield ""
        return
    deadline = time.monotonic() + HEAVY_WAIT
    while True:
        why = lease.mac_busy()
        if not why:
            held = lease.hold(["mac-heavy"], task="preflight", wait=max(0, deadline - time.monotonic()))
            try:
                held.__enter__()
            except (RuntimeError, TimeoutError) as err:
                why = str(err)
            else:
                break
        if time.monotonic() >= deadline:
            yield why
            return
        time.sleep(min(15, max(0, deadline - time.monotonic())))
    try:
        yield ""
    finally:
        held.__exit__(None, None, None)


def dirty(root) -> list:
    out = git(root, "status", "--porcelain", "-z", "--untracked-files=no", check=True)
    return [row[3:] for row in out.split("\0") if len(row) > 3]


def some(names) -> str:
    return ", ".join(names[:10]) + (f", and {len(names) - 10} more" if len(names) > 10 else "")


def line(name, status):
    print(f"  {name:<34} {status}", flush=True)


def run(root, base=None, everything=False, listing=False) -> int:
    head = resolve(root, "HEAD")
    if not head:
        print("There is no commit yet. Commit first: GitHub tests the commit.")
        return 1
    changed = dirty(root)
    if changed and not listing:
        print(f"Commit first: GitHub tests the commit, and these files are changed and not committed: {some(changed)}")
        return 1
    project = Project(root, head)
    if not project.manifest:
        print(f"Commit {MANIFEST} first." if (Path(root) / MANIFEST).is_file()
              else f"This repository has no {MANIFEST}, so there is nothing to check (docs/BEFORE-YOU-PUSH.md).")
        return 0
    findings = project.findings()
    if findings:
        print("The workflows break these rules:")
        for finding in findings:
            print(f"  - {finding}")
        return 1
    others = git(root, "ls-files", "-z", "--others", "--exclude-standard", check=True)
    others = [p for p in others.split("\0") if p]
    if others:
        print(f"warning: not in this commit, so GitHub will not see them: {some(others)}")
    checks, only, since = select(project, base, everything)
    state = State(root)
    passed = state.read()["passed"]
    failed = busy = 0
    spoiled, venv = [], Venv(project)
    if not listing and any(key_of(project, c) not in passed for c in checks):
        venv.make()
    if not checks and not only:
        print("Nothing this branch changes needs a check.")
    for check in sorted(checks, key=lambda c: bool(c.get("heavy"))):
        name, key = check["name"], key_of(project, check)
        if key in passed:
            line(name, "already passed")
            continue
        why = not_here(check, venv)
        if why:
            line(name, f"not here ({why})")
            continue
        if listing:
            line(name, "would run" + (" (heavy)" if check.get("heavy") else ""))
            continue
        if spoiled:
            line(name, "not run (an earlier check changed the files)")
            continue
        heavy = bool(check.get("heavy"))
        if heavy and failed:
            line(name, "not run (fix the light checks first)")
            continue
        with heavy_turn(root) if heavy else contextlib.nullcontext("") as waiting:
            if waiting:
                busy += 1
                line(name, f"not run (busy: {waiting})")
                continue
            line(name, "running")
            ok, what, tail = execute(root, check, since, venv, heavy)
        spoiled = dirty(root)
        if spoiled:
            ok, what = False, f"it changed tracked files: {some(spoiled)}"
        if ok:
            state.add("passed", key)
            line(name, f"ok ({what})")
        else:
            failed += 1
            line(name, f"FAIL ({what})")
            for text in tail:
                print(f"      {text}", flush=True)
    for name, why in only:
        line(name, f"GitHub only ({why})")
    if failed:
        print(f"{failed} failed. Fix, commit, and run this again. Do not push.")
        return 1
    if busy:
        print("The computer stayed busy. Run this again later.")
        return BUSY
    return 0


def park(root) -> int:
    branch = (git(root, "symbolic-ref", "--quiet", "--short", "HEAD") or "").strip()
    head = resolve(root, "HEAD")
    if not branch or not head:
        print("Not parked: you are not on a branch with a commit.")
        return 1
    if branch == base_name(Project(root)):
        print(f"Not parked: {branch} is the branch everyone builds from, so only checked work goes there.")
        return 1
    try:
        r = subprocess.run(["gh", "pr", "list", "--head", branch, "--state", "open", "--json", "url"], cwd=root,
                           capture_output=True, text=True, timeout=30, stdin=subprocess.DEVNULL, env=clean_env())
        if r.returncode:
            raise ValueError(r.stderr.strip()[:200] or f"exit {r.returncode}")
        found = [p["url"] for p in json.loads(r.stdout)]
    except (OSError, ValueError, KeyError, TypeError, subprocess.TimeoutExpired) as err:
        print(f"Not parked: gh could not say whether {branch} has an open pull request ({err}). "
              "Run the checks instead.")
        return 1
    if found:
        print(f"Not parked: {branch} has an open pull request ({found[0]}), so a push there runs the checks on GitHub. "
              "Run them here first: python3 tools/preflight.py")
        return 1
    State(root).add("parked", head)
    print(f"Parked {head[:8]}: it may be pushed to {branch} unchecked. Check before you open a pull request.")
    return 0


def hook(root, lines) -> int:
    """Git's pre-push lines: <local ref> <local sha> <remote ref> <remote sha>."""
    for text in lines:
        parts = text.split()
        if len(parts) != 4 or not parts[1].strip("0") or parts[2].startswith("refs/tags/"):
            continue
        commit = resolve(root, parts[1])
        if not commit:
            continue
        project = Project(root, commit)
        if not project.manifest:
            continue
        if parked(root, commit) and parts[2] != f"refs/heads/{base_name(project)}":
            continue
        if not project.findings() and not unproved(root, commit):
            continue
        if commit == resolve(root, "HEAD"):
            code = run(root)
            if code:
                return code
            continue
        print(f"Not pushed: {parts[0]} ({commit[:8]}) has not been checked. Check it out and run "
              "python3 tools/preflight.py, or park it with --park.")
        return 1
    return 0


def find_root(explicit=None) -> str:
    if explicit:
        return str(Path(explicit).resolve())
    here = Path(__file__).resolve().parent
    if here.name == "tools" and (here.parent / ".git").exists():
        return str(here.parent)
    top = git(os.getcwd(), "rev-parse", "--show-toplevel")
    if not top:
        raise Error("run this inside a Git repository")
    return top.strip()


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("--root", help="the repository (default: the one this file or folder is in)")
    ap.add_argument("--base", help="compare with this branch or commit")
    ap.add_argument("--all", action="store_true", help="every check, whatever changed")
    verb = ap.add_mutually_exclusive_group()
    for name in ("--list", "--verify", "--park", "--hook"):
        verb.add_argument(name, action="store_true")
    a, rest = ap.parse_known_args(argv)
    if rest and not a.hook:         # Git hands a hook the remote's name and address
        ap.error(f"unknown argument {rest[0]}")

    def interrupt(*_):
        raise KeyboardInterrupt
    with contextlib.suppress(ValueError, AttributeError):
        signal.signal(signal.SIGTERM, interrupt)
        signal.signal(signal.SIGHUP, interrupt)
    try:
        root = find_root(a.root)
        if a.hook:
            return hook(root, sys.stdin.read().splitlines())
        if a.park:
            return park(root)
        if a.verify:
            project = Project(root)
            if not project.manifest:
                print(f"ok: this repository has no {MANIFEST}, so it has not set up the checks yet.")
                return 0
            findings = project.findings()
            for finding in findings:
                print(finding)
            if not findings:
                print(f"ok: {len(project.workflows)} workflows keep the rules.")
            return 1 if findings else 0
        return run(root, a.base, a.all, a.list)
    except Error as err:
        print(f"preflight: {err}")
        return 1
    except KeyboardInterrupt:
        print("preflight: stopped.")
        return 130


if __name__ == "__main__":
    sys.exit(main())
