#!/usr/bin/env python3
"""The SHA-256 of each shared tool, for the fleet plugin's stale guard (fleet-plugin/shared.json).

  python3 tools/shared_hashes.py --write    after changing one of the tools
"""
import hashlib
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
LISTED = ["adb_run.py", "apple_device.py", "bench.py", "devharness.py", "devlease.py", "gtv_scenario.py",
          "ios_run.py", "qa_suite.py", "verify_tv_focus.sh"]
OUT = ROOT / "fleet-plugin" / "shared.json"


def hashes():
    return {f"tools/{n}": hashlib.sha256((ROOT / "tools" / n).read_bytes()).hexdigest() for n in LISTED}


if __name__ == "__main__":
    if "--write" in sys.argv:
        OUT.write_text(json.dumps(hashes(), indent=2) + "\n")
    elif json.loads(OUT.read_text()) != hashes():
        sys.exit("fleet-plugin/shared.json does not match tools/. Run: python3 tools/shared_hashes.py --write")
