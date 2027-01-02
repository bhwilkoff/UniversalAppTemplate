#!/usr/bin/env python3
"""Keep the guards on this machine the ones that were merged. Nothing else decides this.

  python3 fresh.py sync               every install on this machine moves to the newest version
                                      (SessionStart, in the background)
  python3 fresh.py publish            start the marketplace's sync, wait for it, then sync here
  python3 fresh.py tools REPOSITORY   replace a repository's old copies of the shared tools

"Published" means no file under fleet-plugin/ outside tests/ differs between the commit in the
marketplace's last "Sync from UniversalAppTemplate" message and the template's main. gate() is
what a device command asks: is a merged guard known to be missing here?
"""
from __future__ import annotations

import base64
import json
import os
import re
import shutil
import subprocess
import sys
import time
import urllib.request
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))


def _another_copy() -> None:
    """This copy will not load, so it cannot even update itself: become the newest other copy
    in the plugin cache (cache/<marketplace>/<plugin>/<version>/scripts/) that does load."""
    own = Path(__file__).resolve()
    if len(own.parents) < 5 or own.parents[4].name != "cache":
        return
    number = lambda root: [int(n) for n in re.findall(r"\d+", root.name)]
    for root in sorted((p for p in own.parents[2].iterdir() if p != own.parents[1]), key=number, reverse=True):
        script = root / "scripts" / own.name
        if script.is_file() and subprocess.run(
                [sys.executable, "-c", "import sys; sys.path.insert(0, sys.argv[1]); import common, " + own.stem,
                 str(script.parent)], capture_output=True, timeout=20, stdin=subprocess.DEVNULL).returncode == 0:
            os.execv(sys.executable, [sys.executable, str(script), *sys.argv[1:]])


try:
    import common  # noqa: E402
except Exception:  # noqa: BLE001  a syntax error in common.py
    if __name__ == "__main__":
        _another_copy()
    raise

PLUGIN_NAME, MARKET = "fleet", "universal-app-skills"
KEY = f"{PLUGIN_NAME}@{MARKET}"
PUBLISHER, TEMPLATE = "bhwilkoff/universal-app-skills", "bhwilkoff/UniversalAppTemplate"
API = os.environ.get("FLEET_GITHUB_API") or "https://api.github.com"
WORKFLOW = "sync-from-template.yml"
STALE, OFFLINE_OK = 15 * 60, 24 * 3600
SYNC_LIMIT, PUBLISH_LIMIT = 3 * 60, 10 * 60
POLL = float(os.environ.get("FLEET_PUBLISH_POLL") or 20)
# What gate() may spend on GitHub: less than the device guard's row in hooks/table.json, because a guard
# that runs out of its time is stopped, and the command it was asked about then runs.
LOOK_LIMIT = float(os.environ.get("FLEET_LOOK_LIMIT") or 9)
ROOT = Path(__file__).resolve().parent.parent
_until: float | None = None          # when the look going on now has to be over


def command(args: list[str], timeout: float, cwd=None) -> subprocess.CompletedProcess:
    return subprocess.run(args, cwd=cwd, capture_output=True, text=True, timeout=max(timeout, 1),
                          stdin=subprocess.DEVNULL)


def gh_program() -> str | None:
    """gh, also where a hook's short PATH does not reach it."""
    places = [shutil.which("gh"), *(os.environ.get("FLEET_GH_PLACES") or "/opt/homebrew/bin/gh:/usr/local/bin/gh").split(":")]
    return next((p for p in places if p and os.access(p, os.X_OK)), None)


def gh(path: str):
    left = 20 if _until is None else _until - time.monotonic()
    if left <= 0:
        raise RuntimeError("GitHub took too long")
    program = gh_program()
    if not program:                      # both repositories are public
        asked = urllib.request.Request(f"{API}/{path}", headers={"Accept": "application/vnd.github+json", "User-Agent": "fleet"})
        with urllib.request.urlopen(asked, timeout=left) as said:
            return json.load(said)
    r = command([program, "api", path], left)
    if r.returncode:
        raise RuntimeError((r.stderr or r.stdout).strip()[:200])
    return json.loads(r.stdout or "null")


def content(repo: str, path: str, ref: str = "main") -> bytes:
    return base64.b64decode(gh(f"repos/{repo}/contents/{path}?ref={ref}")["content"])


def shipped(path: str) -> bool:
    """Whether a template file is part of what the plugin publishes."""
    return path.startswith("fleet-plugin/") and not path.startswith("fleet-plugin/tests/")


def template_ahead() -> bool:
    commits = gh(f"repos/{PUBLISHER}/commits?per_page=30")
    sha = next((m[1] for c in commits if (m := re.match(r"Sync from UniversalAppTemplate ([0-9a-f]{7,40})",
                                                      c["commit"]["message"]))), None)
    if not sha:
        raise RuntimeError(f"no sync commit is among the last 30 of {PUBLISHER}")
    files = gh(f"repos/{TEMPLATE}/compare/{sha}...main").get("files") or []
    return any(shipped(f["filename"]) or shipped(f.get("previous_filename") or "") for f in files)


def installs() -> list:
    found = common.read_json(common.claude_dir() / "plugins" / "installed_plugins.json", {}) or {}
    return (found.get("plugins") or {}).get(KEY) or []


def newest_install() -> Path | None:
    roots = [Path(i["installPath"]) for i in installs() if i.get("installPath")]
    return max((r for r in roots if (r / "scripts").is_dir()), key=lambda r: common.version_key(r.name), default=None)


def record_path() -> Path:
    return common.state_dir() / "fresh.json"


def published_version() -> str:
    return json.loads(content(PUBLISHER, f"plugins/{PLUGIN_NAME}/.claude-plugin/plugin.json"))["version"]


def look() -> dict:
    """Ask GitHub, and write down the answer."""
    ahead = template_ahead()
    published = published_version()
    newest = newest_install()
    here = newest.name if newest else ""
    behind = common.version_key(published) > common.version_key(here)
    old = common.read_json(record_path(), {}) or {}
    record = {"looked": time.time(), "template_ahead": ahead, "ahead": ahead or behind, "published": published,
              "installed": here, "since": (old.get("since") or time.time()) if ahead or behind else None}
    common.write_json(record_path(), record)
    return record


def gate() -> str | None:
    """Why no device may be touched, or None. A machine with no install of the plugin has nothing to
    compare and is not held. The whole look has LOOK_LIMIT seconds; a slow answer is no answer."""
    global _until
    if not installs():
        return None
    record = common.read_json(record_path())
    if not isinstance(record, dict) or time.time() - record.get("looked", 0) > STALE:
        _until = time.monotonic() + LOOK_LIMIT
        try:
            record = look()
        except (RuntimeError, OSError, ValueError, KeyError, TypeError, subprocess.TimeoutExpired) as err:
            age = time.time() - (record or {}).get("looked", 0)
            if age >= OFFLINE_OK:
                return (f"GitHub cannot be asked whether a newer guard exists ({str(err)[:100]}), and it has not "
                        f"answered for a day. Run this again when it does: python3 {ROOT / 'scripts' / 'fresh.py'} publish")
        finally:
            _until = None
    if record and record.get("ahead"):
        return ("a newer fleet guard has been merged and is not running here yet, so no device is touched. Run "
                f"`python3 {ROOT / 'scripts' / 'fresh.py'} publish` (a few minutes; give the command 10), "
                "then run this again.")
    return None


def publish(minutes: float = PUBLISH_LIMIT / 60) -> tuple[bool, str]:
    """Start the marketplace's sync, wait until main or a newer version is published, then move
    every install. A newer version is enough: the sync took main as it was when it started, and
    another merge since then publishes itself."""
    again = f"python3 {Path(__file__).resolve()} publish"
    deadline = time.monotonic() + minutes * 60
    try:
        before = published_version()
        r = command(["gh", "workflow", "run", WORKFLOW, "-R", PUBLISHER], 30)
        if r.returncode:
            return False, f"pending: the marketplace's sync did not start ({(r.stderr or '').strip()[:150]}). Run `{again}`"
        while True:
            time.sleep(POLL)
            if published_version() != before or not template_ahead():
                break
            if time.monotonic() > deadline:
                return False, f"pending: main was not published in {minutes:.0f} minutes. Run `{again}`"
        sync(publish_if_ahead=False)
        record = look()
    except (RuntimeError, OSError, ValueError, KeyError, subprocess.TimeoutExpired) as err:
        return False, f"pending: could not publish ({str(err)[:150]}). Run `{again}`"
    if common.version_key(record["published"]) > common.version_key(record["installed"]):
        return False, f"pending: {record['published']} is published and {record['installed'] or 'nothing'} is installed. Run `{again}`"
    return True, f"Running here: fleet {record['installed']}"


def marketplace_version() -> str:
    path = (common.claude_dir() / "plugins" / "marketplaces" / MARKET / "plugins" / PLUGIN_NAME
            / ".claude-plugin" / "plugin.json")
    return (common.read_json(path, {}) or {}).get("version") or ""


def replace_runner(newest: Path, timeout: float) -> None:
    """The Mac runner's own copy in ~/.mac-runner/bin, when it differs from the newest."""
    bin_dir = Path.home() / ".mac-runner" / "bin"
    mac = newest / "scripts" / "mac"
    if not (bin_dir / "mac_runner.py").is_file() or not mac.is_dir():
        return
    if all((bin_dir / n).is_file() and (mac / n).read_bytes() == (bin_dir / n).read_bytes()
           for n in ("devlease.py", "mac_runner.py")):
        return
    command([sys.executable, "-c", "import sys; sys.path.insert(0, sys.argv[1]); import mac_runner; "
             "mac_runner.install_self()", str(mac)], timeout)


def sync(publish_if_ahead: bool = True) -> None:
    """Every install on this machine to the marketplace's newest. Keeps its own time limit:
    Claude Code puts none on a background hook."""
    deadline = time.monotonic() + SYNC_LIMIT
    left = lambda: deadline - time.monotonic()
    claude = shutil.which("claude")
    if not claude or not installs():
        return
    with common.locked("fresh"):
        if publish_if_ahead:                  # something merged without merge.py
            try:
                if template_ahead():
                    command(["gh", "workflow", "run", WORKFLOW, "-R", PUBLISHER], 30)
                    while left() > 60 + POLL and template_ahead():
                        time.sleep(POLL)
            except (RuntimeError, OSError, ValueError, KeyError, subprocess.TimeoutExpired) as err:
                common.log_error("fresh", f"publish: {err}")
        command([claude, "plugin", "marketplace", "update", MARKET], min(left(), 60))
        newest = common.version_key(marketplace_version())
        for install in installs():
            if common.version_key(install.get("version")) >= newest or left() <= 0:
                continue
            folder = install.get("projectPath") or str(Path.home())
            if not Path(folder).is_dir():
                continue
            r = command([claude, "plugin", "update", KEY, "--scope", install.get("scope") or "user"],
                        min(left(), 60), cwd=folder)
            if r.returncode:
                common.log_error("fresh", f"update in {folder}: {(r.stderr or r.stdout).strip()[:150]}")
        root = newest_install()
        if root:
            replace_runner(root, min(left(), 20))
    try:
        look()
    except (RuntimeError, OSError, ValueError, KeyError, subprocess.TimeoutExpired) as err:
        common.log_error("fresh", f"look: {err}")


def tools(repository: str) -> int:
    """Replace the shared tools a repository already has with the template's main."""
    root = Path(repository).resolve()
    listed = json.loads((ROOT / "shared.json").read_text())
    changed = []
    for name in listed:
        path = root / name
        if path.is_file():
            fresh = content(TEMPLATE, name)
            if path.read_bytes() != fresh:
                path.write_bytes(fresh)
                changed.append(name)
    print(f"Replaced: {', '.join(changed)}. Commit them with your change." if changed
          else "Every shared tool here is already the template's.")
    return 0


def loads(scripts: Path) -> bool:
    return command([sys.executable, "-c", "import sys; sys.path.insert(0, sys.argv[1]); import common, fresh",
                    str(scripts)], 20).returncode == 0


def main(argv: list[str]) -> int:
    action = argv[0] if argv else ""
    if action == "sync":
        newest = common.newest_root(ROOT)
        if newest != ROOT and loads(newest / "scripts"):  # the loaded copy hands over to the newest, unless it is broken
            os.execv(sys.executable, [sys.executable, str(newest / "scripts" / "fresh.py"), "sync"])
        if not common.guards_off():
            try:
                sync()
            except Exception as err:  # noqa: BLE001  a background hook has nobody to read a traceback
                common.log_error("fresh", f"{type(err).__name__}: {err}")
        return 0
    if action == "publish":
        ok, line = publish()
        print(line)
        return 0 if ok else 1
    if action == "tools" and len(argv) > 1:
        return tools(argv[1])
    print(__doc__, file=sys.stderr)
    return 2


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
