#!/usr/bin/env python3
"""Make a fresh copy of the template yours: remove what only the template needs.

Run once, in your copy, then commit:

    python3 tools/new_app.py            # --dry-run says what it would do

It removes the fleet plugin's source (your copy already turns the published
plugin on in .claude/settings.json), the template's research and building
notes, and itself. It turns on the Git hooks, so nothing is pushed before it
passed here (docs/BEFORE-YOU-PUSH.md). A link to a removed page is pointed at the template on
GitHub, so no link goes dead. It refuses to run in the template.
"""
import argparse
import json
import os
import re
import shutil
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
TEMPLATE = "bhwilkoff/universalapptemplate"
ONLINE = "https://github.com/bhwilkoff/UniversalAppTemplate/blob/main/"
REMOVE = ["fleet-plugin", ".github/workflows/fleet-plugin.yml", ".github/workflows/fleet-plugin-mac.yml", "docs/research", "docs/maintaining",
          ".github/workflows/release-kit.yml", "tools/release_kit.py", "tools/test_release_kit.py",
          "tools/new_app.py", "tools/test_new_app.py"]
# Working documents in docs/maintaining that an app still uses.
KEEP = ["docs/maintaining/WRITING.md", "docs/maintaining/OUTSIDE-SKILLS.md"]
LINK = re.compile(r"(\]\(\s*<?)([^)\s>]+)")


def is_template(root: Path) -> bool:
    r = subprocess.run(["git", "-C", str(root), "config", "--get", "remote.origin.url"], capture_output=True, text=True)
    return bool(re.search(rf"github\.com[:/]+{TEMPLATE}(\.git)?/?$", r.stdout.strip(), re.I))


def doomed(root: Path) -> list[str]:
    """Every file to delete, as paths from the top of the copy."""
    out = []
    for name in REMOVE:
        p = root / name
        for f in ([p] if p.is_file() else sorted(p.rglob("*")) if p.is_dir() else []):
            rel = f.relative_to(root).as_posix()
            if (f.is_file() or f.is_symlink()) and rel not in KEEP:
                out.append(rel)
    return out


def rewritten(root: Path, path: Path, gone: set[str]) -> str | None:
    """The page with its links to removed files pointed at the template, or None when unchanged."""
    def one(m):
        target, mark, anchor = m[2].partition("#")
        if not target or "://" in target or target.startswith("mailto:"):
            return m[0]
        rel = os.path.normpath((path.parent / target).relative_to(root).as_posix())
        if rel not in gone and not any(g.startswith(rel + "/") for g in gone):
            return m[0]
        return m[1] + ONLINE + rel + mark + anchor
    text = path.read_text(encoding="utf-8")
    new = LINK.sub(one, text)
    return None if new == text else new


def drop_checks(root: Path, gone: set[str]) -> None:
    """Take out of tools/preflight.json what belongs to the workflows this removes."""
    path = root / "tools/preflight.json"
    if not path.is_file():
        return
    names = {Path(g).name for g in gone if g.startswith(".github/workflows/")}
    data = json.loads(path.read_text(encoding="utf-8"))
    data["checks"] = [c for c in data.get("checks", []) if c.get("workflow") not in names]
    data["github_only"] = {k: v for k, v in data.get("github_only", {}).items() if k not in names}
    path.write_text(json.dumps(data, indent=2) + "\n", encoding="utf-8")


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("--dry-run", action="store_true")
    ap.add_argument("--root", type=Path, default=ROOT)
    args = ap.parse_args(argv)
    root = args.root.resolve()
    if is_template(root):
        print("This is the template itself. Make your own copy first (Use this template), then run it there.")
        return 1
    files = doomed(root)
    gone = set(files)
    pages = []
    for page in sorted(root.rglob("*.md")):
        rel = page.relative_to(root).as_posix()
        if rel in gone or rel.startswith(".git/") or page.is_symlink():
            continue
        text = rewritten(root, page, gone)
        if text is not None:
            pages.append((page, text))
    print(f"{'Would remove' if args.dry_run else 'Removing'} {len(files)} files and point "
          f"links in {len(pages)} pages at the template.")
    if args.dry_run:
        return 0
    for page, text in pages:
        page.write_text(text, encoding="utf-8")
    for name in REMOVE:
        p = root / name
        if p.is_dir() and not any(k.startswith(name + "/") for k in KEEP):
            shutil.rmtree(p)
    for rel in files:
        (root / rel).unlink(missing_ok=True)
    drop_checks(root, gone)
    hooks = subprocess.run(["git", "-C", str(root), "config", "core.hooksPath", ".githooks"], capture_output=True, text=True)
    if hooks.returncode:
        print("The Git hooks are not on. In your copy, run: git config core.hooksPath .githooks")
    else:
        print("Turned on the Git hooks (core.hooksPath is .githooks): a push waits until it passed here.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
