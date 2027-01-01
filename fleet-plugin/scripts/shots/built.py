"""Which commit a capture build was made from, written with the build and read before it is opened.

A build handed over in SHOTS_APP, or downloaded from GitHub, was once recorded at the commit of the checkout that took the
pictures, whatever it was built from. Now the engine stamps every build it makes, and a lane refuses one it cannot vouch for:
no stamp, or code that differs from the checkout's. An .app holds the commit in its Info.plist; a file (an APK, an .exe) has
`NAME.commit` beside it, bound to its bytes."""
from __future__ import annotations

import os
import plistlib
import subprocess
from pathlib import Path

from shots import store

KEY = "ShotsCommit"
# What no platform's build is made from, and what another platform's alone is.
UNBUILT = ("docs", "ops", "pulse", ".github", "*.md")
PLATFORM_FOLDERS = {"apple": ("android", "windows", "roku"), "windows": ("android", "roku")}
CODE = ("*.swift", "*.kt", "*.java", "*.xml", "*.cs", "*.axaml", "*.brs")


def git(root, *args):
    return subprocess.run(["git", "-C", str(root), *args], capture_output=True, text=True, timeout=120, stdin=subprocess.DEVNULL)


def head(root):
    """The commit checked out, or "" when there is none."""
    said = git(root, "rev-parse", "HEAD")
    return said.stdout.strip() if said.returncode == 0 else ""


def plist_of(app):
    inner = Path(app) / "Contents" / "Info.plist"
    return inner if inner.is_file() else Path(app) / "Info.plist"


def stamp(product, commit):
    product = Path(product)
    if not commit:
        return
    if product.is_dir():
        path = plist_of(product)
        if path.is_file():
            data = plistlib.loads(path.read_bytes())
            data[KEY] = commit
            path.write_bytes(plistlib.dumps(data, fmt=plistlib.FMT_BINARY))
    elif product.is_file():
        product.with_name(product.name + ".commit").write_text(f"{commit} {store.digest(product)}\n")


def stamped(product):
    """The commit the build says it is from, or ""."""
    product = Path(product)
    if product.is_dir():
        path = plist_of(product)
        return plistlib.loads(path.read_bytes()).get(KEY, "") if path.is_file() else ""
    beside = product.with_name(product.name + ".commit")
    said = beside.read_text().split() if beside.is_file() else []
    return said[0] if len(said) == 2 and product.is_file() and said[1] == store.digest(product) else ""


def differs(root, commit, platform="apple", folder=None):
    """Why a build of `commit` is not a build of this checkout, or None. With `folder`, only that folder is built from."""
    if git(root, "cat-file", "-e", f"{commit}^{{commit}}").returncode:
        git(root, "fetch", "-q", "--depth=1", "origin", commit)
        if git(root, "cat-file", "-e", f"{commit}^{{commit}}").returncode:
            return f"this checkout has no commit {commit[:9]}"
    paths = [folder] if folder else [".", *(f":(exclude){p}" for p in (*UNBUILT, *PLATFORM_FOLDERS.get(platform, ())))]
    if git(root, "diff", "--quiet", commit, "HEAD", "--", *paths).returncode:
        return f"it is from {commit[:9]}, and the checkout is at {head(root)[:9]} with other code"
    # A GitHub job's checkout holds only what its commit does, and a prepare step may have rewritten files for the build.
    if not os.environ.get("GITHUB_ACTIONS") and git(root, "diff", "--quiet", "HEAD", "--", *([folder] if folder else CODE)).returncode:
        return "the checkout has screen code that is not committed, which no build of a commit holds"
    return None


def checked(root, product, platform="apple", folder=None):
    """The commit the build is from, which is what its pictures are recorded at. Raises, using up no try, when the build
    does not say or is of other code."""
    commit = stamped(product)
    why = differs(root, commit, platform, folder) if commit else "it does not say which commit it was built from"
    if why:
        err = RuntimeError(f"{Path(product).name} is not photographed: {why}. Build it for this checkout with `shots.py build`")
        err.away = True
        raise err
    return commit
