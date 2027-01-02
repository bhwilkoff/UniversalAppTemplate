#!/usr/bin/env python3
"""PreToolUse, Bash: no old copy of a shared tool, and no old copy of this plugin, runs.

The template's device tools are copied into apps, and an app's copy can be weeks behind the
rule that keeps a phone that does a job alone. shared.json holds the template's current
SHA-256 for each. In the template itself, the branch must hold the last change main made to
them. A command that names a script in an older cached version of the plugin is sent to the
newest: an agent loaded earlier still has the old path in its instructions.
"""
from __future__ import annotations

import hashlib
import json
import os
import re
import subprocess
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import common  # noqa: E402
import device_guard as shell  # noqa: E402  the plugin's one shell reader
import fresh  # noqa: E402

PLUGIN = Path(__file__).resolve().parent.parent
CACHED = re.compile(r"(?P<root>.*/plugins/cache/[^/]+/fleet/(?P<version>[\d.]+))/scripts/(?P<rest>\S+)")


def old_cache_path(word: str) -> str | None:
    found = CACHED.search(os.path.expandvars(os.path.expanduser(word)))
    newest = fresh.newest_install()
    if not found or not newest or Path(found["root"]).parent != newest.parent:
        return None
    if common.version_key(found["version"]) >= common.version_key(newest.name):
        return None
    return (f"this runs fleet {found['version']}, and {newest.name} is installed. Use "
            f"{newest / 'scripts' / found['rest']}")


def git(root: Path, *args: str):
    return subprocess.run(["git", "-C", str(root), *args], capture_output=True, text=True, timeout=8)


def behind_main(root: Path, listed: dict) -> str | None:
    """The template itself: its own tools are the source, so main's changes must be in the branch."""
    r = git(root, "log", "-1", "--format=%H", "origin/main", "--", *listed, "fleet-plugin/scripts/shots*")
    sha = r.stdout.strip()
    if sha and git(root, "merge-base", "--is-ancestor", sha, "HEAD").returncode == 1:
        return "main has changed the device or screenshot tools since this branch left it; merge origin/main first."
    return None


def old_tool(script: str, cwd: str, listed: dict) -> str | None:
    path = (Path(cwd or ".") / os.path.expandvars(os.path.expanduser(script))).resolve()
    names = {Path(n).name for n in listed}
    folder = path.parent
    # A project's own bench.py elsewhere is not ours: every copy of these tools has devlease.py beside it.
    if path.name not in names or not path.is_file() or folder.name != "tools" or not (folder / "devlease.py").is_file():
        return None
    root = folder.parent
    if (root / "fleet-plugin").is_dir():
        return behind_main(root, listed)
    for name, digest in listed.items():
        beside = folder / Path(name).name
        if beside.is_file() and hashlib.sha256(beside.read_bytes()).hexdigest() != digest:
            newest = fresh.newest_install() or PLUGIN
            return (f"`{beside.relative_to(root)}` here is not the template's current copy. Run "
                    f"`python3 {newest / 'scripts' / 'fresh.py'} tools {root}`, then run it again, and commit the "
                    "files with your change.")
    return None


# How a command names the folder it is in, and its repository's top: read as paths, not run.
HERE = re.compile(r"\$\(\s*pwd\s*\)|`pwd`|\$\{PWD\}|\$PWD\b")
TOP = re.compile(r"\$\(\s*git rev-parse --show-toplevel\s*\)|`git rev-parse --show-toplevel`")
IMPORTS = re.compile(r"(?:^|[;\n:])[ \t]*(?:from[ \t]+([\w.]+)[ \t]+import[ \t]+([\w, \t]+)|import[ \t]+([\w., \t]+))")
PATHS = re.compile(r"sys\.path\.(?:insert\(\s*\d+\s*,|append\()\s*[rf]?['\"]([^'\"]+)['\"]")


def top_of(cwd: str) -> str:
    here = Path(cwd or ".").resolve()
    return str(next((p for p in (here, *here.parents) if (p / ".git").exists()), here))


def imported(args: list[str], env: dict, listed: dict) -> list[str]:
    """The shared tools that `python -c` code would load, as paths it may load them from."""
    code = next((args[i + 1] for i, a in enumerate(args[:-1]) if a == "-c"), "")
    names = set()
    for found in IMPORTS.finditer(code):
        words = [found[1], *(found[2] or "").split(",")] if found[1] else (found[3] or "").split(",")
        names |= {w.split()[0].split(".")[-1] for w in words if w and w.split()}
    wanted = [n for n in (Path(p).name for p in listed) if n.endswith(".py") and n[:-3] in names]
    folders = [*PATHS.findall(code), *filter(None, env.get("PYTHONPATH", "").split(":")), ".", "tools"]
    return [str(Path(f) / n) for f in folders for n in wanted]


def refusal(command: str, cwd: str) -> str | None:
    from commit_guard import session_env
    listed = common.read_json(PLUGIN / "shared.json", {}) or {}
    command = TOP.sub("__TOP__", HERE.sub("__PWD__", command))
    folders = []                                                     # what pushd left behind
    for argv, env in shell.commands(command):
        if not argv:
            continue
        real = lambda word, env=env: shell.expand(word, env).replace("__PWD__", cwd or ".").replace("__TOP__", top_of(cwd))
        prog, args = shell.program(argv)
        if prog in ("cd", "pushd"):
            if prog == "pushd":
                folders.append(cwd)
            to = shell.expand(next((a for a in args if a != "--"), "~"), session_env(command))
            cwd = str(Path(cwd or ".") / os.path.expanduser(real(to)))
            continue
        if prog == "popd":
            cwd = folders.pop() if folders else cwd
            continue
        ran = shell.harness(argv)
        # Only what is run: a `stat` or an `rm` of an old copy's file runs nothing of it.
        run = [argv[0]] if "/" in argv[0] else []
        run += [ran[0]] if ran and ran[0] else args[:1] if prog in ("source", ".") else []
        for word in run:
            why = old_cache_path(str(Path(cwd or ".") / os.path.expanduser(real(word))))
            if why:
                return why
        scripts = [ran[0]] if ran and ran[0] else imported(args, env, listed) if ran else []
        for script in scripts:
            why = old_tool(real(script), cwd, listed)
            if why:
                return why
    return None


def main(data: dict) -> None:
    if data.get("tool_name") != "Bash" or common.guards_off():
        return
    why = refusal(str((data.get("tool_input") or {}).get("command") or ""), data.get("cwd") or "")
    if why:
        common.deny(f"Blocked by the fleet stale guard: {why} {common.SWITCH}")


if __name__ == "__main__":
    common.run_guard("stale_guard", main)
