#!/usr/bin/env python3
"""PreToolUse guard for Bash: no build starts on this Mac outside its limits.

On December 25, 2026, a session ran `./gradlew ... --rerun-tasks` by itself while two agents
and mac-runner were compiling: load 220, swap full, and a Kotlin daemon left spinning for
hours. `mac/devlease.py build` waits for room, takes the one build slot this Mac has, keeps
the build to the Mac's size, and stops it at a deadline. So on a shared Mac this refuses a
gradlew, gradle, or xcodebuild command that compiles or tests, and hands back the same
command behind that. It reads what a command runs, and the shell scripts agents write in
temporary folders.

A run on a real device (`xcodebuild test` on a named device, gradlew install or connected
tests) is allowed as written, unless the Mac is short or another build has the slot. A
question (`-list`, `tasks`, `--stop`) is always allowed. On a CI machine this does nothing.
"""
from __future__ import annotations

import os
import re
import shlex
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import common  # noqa: E402
import device_guard as shell  # noqa: E402  the plugin's one shell reader
from wait_guard import read  # noqa: E402

XCODE_ASKS = {"-version", "-list", "-showsdks", "-showBuildSettings", "-showdestinations", "-showTestPlans", "-help",
              "-usage", "-license", "-checkFirstLaunchStatus", "-runFirstLaunch", "-downloadComponent",
              "-downloadPlatform", "-exportArchive", "-resolvePackageDependencies", "-create-xcframework"}
XCODE_WORK = {"build", "build-for-testing", "analyze", "archive", "test", "test-without-building", "install", "docbuild"}
GRADLE_ASKS = {"help", "tasks", "projects", "properties", "dependencies", "dependencyInsight", "buildEnvironment",
               "components", "signingReport", "wrapper", "clean", "init"}
GRADLE_FLAGS = {"-h", "--help", "-?", "-v", "--version", "--stop", "--status", "-m", "--dry-run"}
GRADLE_VALUES = {"-p", "--project-dir", "-b", "--build-file", "-c", "--settings-file", "-x", "--exclude-task", "-g",
                 "--gradle-user-home", "-I", "--init-script", "--tests", "--max-workers", "--console", "--priority",
                 "--warning-mode", "--include-build", "--project-cache-dir", "-D", "-P"}
ON_A_DEVICE = re.compile(r"(un)?install|connected")


def kind(argv: list[str]) -> str | None:
    """"build", "device", or None for a command that compiles nothing."""
    if not argv:
        return None
    prog, args = shell.program(argv)
    if prog in shell.SHELLS:                 # sh android/gradlew
        while args and args[0].startswith("-"):
            args = args[1:]
        prog, args = (os.path.basename(args[0]), args[1:]) if args else ("", [])
    if prog == "xcodebuild":
        work = XCODE_WORK & set(args)
        if XCODE_ASKS & set(args) or (not work and "clean" in args):
            return None
        aimed = shell.values(args, "-destination")
        real = aimed and not any(re.search(r"generic/|platform=(macOS|[^,]*Simulator)", d, re.I) for d in aimed)
        return "device" if real and work and work <= shell.XCTEST else "build"
    if prog in ("gradlew", "gradle"):
        if GRADLE_FLAGS & set(args):
            return None
        tasks = [a.split(":")[-1] for before, a in zip(["", *args], args)
                 if not a.startswith("-") and before not in GRADLE_VALUES]
        tasks = [t for t in tasks if t not in GRADLE_ASKS]
        return None if not tasks else "device" if all(ON_A_DEVICE.match(t) for t in tasks) else "build"
    return None


def builds(command: str, cwd: str, depth: int = 0) -> list[tuple[str, list[str]]]:
    """Every (kind, argv) this command line starts."""
    out = []
    for argv, env in shell.commands(command):
        if shell.HELD in env:                # already behind `devlease.py build`
            continue
        found = kind(argv)
        if found:
            out.append((found, argv))
        elif depth < 2 and argv:
            script = argv[0] if "/" in argv[0] else next((a for a in argv[1:] if not a.startswith("-")), "") \
                if argv[0] in shell.SHELLS else ""
            for body in read(script, cwd) if script else []:
                if argv[0] in shell.SHELLS or re.match(r"#!.*\b(ba|z|da)?sh\b", body):
                    out += builds(body, cwd, depth + 1)
    return out


def main(data: dict) -> None:
    lease = common.devlease()
    if data.get("tool_name") != "Bash" or common.guards_off() or not lease.shared_mac():
        return
    found = builds(str((data.get("tool_input") or {}).get("command") or ""), data.get("cwd") or "")
    direct = next((argv for what, argv in found if what == "build"), None)
    if direct:
        return common.deny(
            f"Blocked by the fleet build guard: `{shlex.join(direct)[:200]}` would build with no check of this Mac's "
            "memory or load, beside whatever else is building. Run it in the same folder, with the same variables, as:\n"
            f"python3 {shlex.quote(lease.__file__)} build -- {shlex.join(direct)}\n"
            "It waits for room and for this Mac's one build slot, up to 10 minutes, so give the call a 10-minute "
            "timeout or run it in the background. Exit 75 means the Mac stayed busy and nothing was built. "
            f"`tools/preflight.py` keeps the same limits. {common.SWITCH}")
    if found:
        why = lease.mac_busy() or lease.slot_holder()
        if why:
            common.deny(f"Blocked by the fleet build guard: a device run compiles too, and this Mac has no room for one "
                        f"now ({why}). Try again in a few minutes. {common.SWITCH}")


if __name__ == "__main__":
    common.run_guard("build_guard", main)
