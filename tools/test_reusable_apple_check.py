#!/usr/bin/env python3
"""The shared Apple compile check builds every platform in one job and fails when any of them does.

    python3 tools/test_reusable_apple_check.py

Runs the workflow's own "Build" script with a stand-in xcodebuild. A failure means a broken
platform could pass an app's pull request, or one break would hide the next.
"""
import json
import os
import subprocess
import tempfile
import textwrap
from pathlib import Path

TEXT = (Path(__file__).resolve().parent.parent / ".github/workflows/reusable-apple-check.yml").read_text()
STEP = TEXT[TEXT.index("      - name: Build\n"):]
SCRIPT = textwrap.dedent(STEP[STEP.index("        run: |\n") + len("        run: |\n"):])
BUILDS = [{"name": n, "scheme": f"App {n}", "destination": f"generic/platform={n}"} for n in ("iOS", "tvOS", "macOS")]
# The fifth argument is the destination; BREAK and SILENT name the ones that fail.
FAKE = """#!/bin/sh
echo "$7" >> "$ASKED"
case " $BREAK " in *" $7 "*) echo "x.swift:1: error: no"; echo "** BUILD FAILED **"; exit 65 ;; esac
case " $SILENT " in *" $7 "*) exit 0 ;; esac
echo "** BUILD SUCCEEDED **"
"""


def run(builds=BUILDS, broken="", silent=""):
    with tempfile.TemporaryDirectory() as tmp:
        fake = Path(tmp) / "xcodebuild"
        fake.write_text(FAKE)
        fake.chmod(0o755)
        asked = Path(tmp) / "asked"
        env = dict(os.environ, PATH=f"{tmp}:{os.environ['PATH']}", ASKED=str(asked), BREAK=broken, SILENT=silent,
                   PROJECT="App.xcodeproj", BUILDS=json.dumps(builds), RUNNER_TEMP=tmp)
        r = subprocess.run(["bash", "-e", "-c", SCRIPT], cwd=tmp, env=env, capture_output=True, text=True)
        return r.returncode, asked.read_text().splitlines() if asked.exists() else [], r.stdout


def expect(what, code, names, **kw):
    got, asked, out = run(**kw)
    assert got == code, f"{what}: exit {got}\n{out}"
    assert asked == [f"generic/platform={n}" for n in ("iOS", "tvOS", "macOS")][:names], \
        f"{what}: built {asked}\n{out}"
    return out


NAMES = ("iOS", "tvOS", "macOS")
expect("every platform builds", 0, 3)
for name in NAMES:
    out = expect(f"{name} is broken", 1, 3, broken=f"generic/platform={name}")
    assert f"::error::{name} did not build" in out and "error: no" in out, out
out = expect("two are broken", 1, 3, broken="generic/platform=iOS generic/platform=macOS")
assert "Did not build: iOS macOS" in out, out
expect("a build that never says it succeeded", 1, 3, silent="generic/platform=tvOS")
expect("an empty list", 1, 0, builds=[])
print("ok: one job builds every platform and fails on any")
