#!/usr/bin/env python3
"""Recover the days a Pulse file has already forgotten, from the app's own commits.

A Pulse file keeps about a month of most series, and every reading is a commit. This walks those
commits oldest first and folds each into data/series/<app>.json. Run it once when an app joins;
running it again changes nothing. It reads a local checkout and writes only that one file.

  python3 tools/readings_backfill.py <app id> <checkout> [--file ops/pulse.json] [--ref origin/main]
"""
from __future__ import annotations

import argparse
import json
import os
import subprocess
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import readings  # noqa: E402

ROOT = Path(os.environ.get("FLEET_ROOT") or Path(__file__).resolve().parent.parent).resolve()


def versions(checkout: str, file: str, ref: str):
    """Every version of the file, oldest first."""
    def git(*args):
        return subprocess.run(["git", "-C", checkout, *args], check=True, capture_output=True, text=True, timeout=120).stdout
    for sha in git("log", "--reverse", "--format=%H", ref, "--", file).split():
        try:
            yield sha, json.loads(git("show", f"{sha}:{file}"))
        except (subprocess.CalledProcessError, ValueError):
            print(f"skipped {sha[:10]}: it holds no readable reading", file=sys.stderr)


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("app")
    ap.add_argument("checkout")
    ap.add_argument("--file", default="ops/pulse.json")
    ap.add_argument("--ref", default="origin/main")
    args = ap.parse_args()
    entry = next((e for e in json.loads((ROOT / "fleet.json").read_text())["apps"] if e["id"] == args.app), None)
    if not entry:
        print(f"fleet.json has no app {args.app}", file=sys.stderr)
        return 1
    past: dict = {}
    n = 0
    for _, raw in versions(args.checkout, args.file, args.ref):
        if isinstance(raw, dict):
            past = readings.merge(past, readings.extract(raw, entry))
            n += 1
    # What the fleet already holds was read later, so it wins.
    days = readings.merge(past, readings.unpack(readings.load_series(ROOT, args.app)))
    path = ROOT / "data" / "series" / f"{args.app}.json"
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(readings.dump_series(args.app, readings.pack(days)))
    print(f"{n} readings, {len(days)} series")
    for sid, d in sorted(days.items()):
        print(f"  {sid}: {min(d)} to {max(d)}, {len(d)} days")
    return 0


if __name__ == "__main__":
    sys.exit(main())
