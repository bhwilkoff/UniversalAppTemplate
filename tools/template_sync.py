#!/usr/bin/env python3
"""Reads tools/template_sync.json: which template paths are synced to apps,
seeded once, or never touched. Standard library only.

  python3 tools/template_sync.py classify PATH [PATH ...]
  python3 tools/template_sync.py summary

The fleet repository's tools/sync_apps.py holds a second copy of `glob_regex`
and `classify`; both check the manifest's `examples` so they cannot drift.
"""
from __future__ import annotations

import json
import re
import subprocess
import sys
from functools import lru_cache
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
MANIFEST = ROOT / "tools" / "template_sync.json"
CLASSES = ("synced", "seeded", "never")


@lru_cache(maxsize=None)
def glob_regex(pattern: str) -> re.Pattern:
    out, i = [], 0
    while i < len(pattern):
        c = pattern[i]
        if pattern.startswith("**", i):
            out.append(".*")
            i += 2
            continue
        out.append("[^/]*" if c == "*" else "[^/]" if c == "?" else re.escape(c))
        i += 1
    return re.compile("^" + "".join(out) + "$")


def load(path: Path = MANIFEST) -> dict:
    return json.loads(path.read_text())


def entry_matches(entry: dict, path: str) -> bool:
    if not any(glob_regex(p).match(path) for p in entry["patterns"]):
        return False
    return not any(glob_regex(p).match(path) for p in entry.get("exclude", []))


def matches(manifest: dict, path: str) -> list[tuple[str, int]]:
    """Every (class, entry index) that names the path."""
    return [(c, i) for c in CLASSES for i, e in enumerate(manifest["classes"][c]) if entry_matches(e, path)]


def classify(manifest: dict, path: str) -> str:
    """The one class of a path; a path nothing names is never."""
    found = {c for c, _ in matches(manifest, path)}
    if len(found) > 1:
        raise ValueError(f"{path} is in more than one class: {sorted(found)}")
    return next(iter(found), "never")


def adds_missing(manifest: dict, path: str) -> bool:
    return any(manifest["classes"]["synced"][i].get("add_missing", False) for c, i in matches(manifest, path) if c == "synced")


def is_shared(manifest: dict, path: str) -> bool:
    s = manifest["shared"]
    low = "/" + path.lower()
    if not path or ".." in path.split("/") or any(m in low for m in s["owner_marks"]):
        return False
    return path in s["files"] or path.startswith(tuple(s["folders"]))


def is_guard(manifest: dict, path: str) -> bool:
    """A file the merge policy always has read before it merges, so the sync never carries it."""
    g = manifest["guards"]
    return path.startswith(g["plugin_folder"]) or path == g["settings_file"] or path in g["replaced_hooks"]


def tracked(root: Path = ROOT) -> list[str]:
    return subprocess.run(["git", "ls-files", "--cached", "--others", "--exclude-standard"], cwd=root, capture_output=True, text=True, check=True).stdout.splitlines()


def main(argv: list[str]) -> int:
    m = load()
    if argv[:1] == ["classify"]:
        for p in argv[1:]:
            print(f"{classify(m, p):7s} {p}")
        return 0
    if argv[:1] == ["summary"]:
        counts = {c: 0 for c in CLASSES}
        for p in tracked():
            counts[classify(m, p)] += 1
        print(json.dumps(counts))
        return 0
    print(__doc__)
    return 2


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
