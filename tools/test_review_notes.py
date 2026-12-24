#!/usr/bin/env python3
"""A note to the team is never page text: humanshaped.org renders these files.

Fails when "awaiting Ben", "written by Claude", or "Generated from `" shows
outside an HTML comment in docs/stuck, docs/path, or docs/teaching.
"""
import pathlib
import re
import sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
NOTE = re.compile(r"awaiting\s+Ben|written\s+by\s+Claude,|were written by Claude|Generated from \[?`", re.I)


def shown(text):
    """The text with comments blanked, line numbers kept."""
    return re.sub(r"<!--.*?-->", lambda m: "\n" * m.group(0).count("\n"), text, flags=re.S)


def main():
    bad = []
    for folder in ("docs/stuck", "docs/path", "docs/teaching"):
        for f in sorted((ROOT / folder).rglob("*.md")):
            text = shown(f.read_text())
            for m in NOTE.finditer(text):
                bad.append(f"{f.relative_to(ROOT)}:{text.count(chr(10), 0, m.start()) + 1}: {m.group(0)!r}")
    print("\n".join(bad) if bad else "PASS: no team notes show on a page.")
    return 1 if bad else 0


if __name__ == "__main__":
    sys.exit(main())
