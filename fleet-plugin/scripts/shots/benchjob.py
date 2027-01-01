"""`shots.py bench`: take what the bench iPhone, iPad, and other test devices owe, by itself. It runs only from 9 AM to 9 PM Mountain while the Mac runner
is on and the Mac has room, and it leaves within seconds when any of those is not so. A device leased elsewhere is a skip.

~/.humanshaped/shots/bench.json: {"apps": ["owner/repo"], "devices": ["ios", "ipad"]} (those two when not said; also mac,
android, androidtv, roku, tvos). The owner's own Duo is never taken by this job, whatever the file says. When the owner allows a night, add
"any_hour_until": "2027-01-02T09:00:00-07:00": the hours are not checked before that moment, and are again after it,
with nothing to undo. Everything else still holds. The job works in clones of its own under
~/.humanshaped/shots/src, never in a checkout anyone works in. The iPhone and iPad use the capture build the app's GitHub
job made for the same commit when there is one, and otherwise build it here, through the Mac's one build slot."""
from __future__ import annotations

import contextlib
import json
import os
import plistlib
import shutil
import subprocess
import sys
import tempfile
from datetime import datetime
from pathlib import Path
from zoneinfo import ZoneInfo

from shots import store

LABEL = "org.humanshaped.shots"
ZONE, OPENS, CLOSES, SWAP_GB = "America/Denver", 9, 21, 6.0
ARTIFACT = "shots-ios"
LANES = ("ios", "ipad", "mac", "tvos", "android", "androidtv", "roku")      # never duo: it is the owner's own phone


def lanes_wanted(wanted):
    return [lane for lane in wanted.get("devices") or ("ios", "ipad") if lane in LANES]


def say(line):
    print(f"{datetime.now(ZoneInfo(ZONE)):%b %-d %-I:%M %p} {line}")


def runner_on():
    command = shutil.which("mac-runner") or str(Path.home() / ".local/bin/mac-runner")
    with contextlib.suppress(OSError, subprocess.SubprocessError):
        done = subprocess.run([command, "status"], capture_output=True, text=True, timeout=30)
        return done.stdout.split("\n", 1)[0].strip() == "On"
    return False


def swap_gb():
    said = subprocess.run(["sysctl", "-n", "vm.swapusage"], capture_output=True, text=True, timeout=10).stdout
    with contextlib.suppress(IndexError, ValueError):
        return float(said.split("used = ")[1].split("M")[0]) / 1024
    return 0.0


def any_hour_until():
    """The moment the owner's exception to the hours ends, or None. One that cannot be read is no exception."""
    with contextlib.suppress(OSError, ValueError, KeyError, TypeError):
        until = datetime.fromisoformat(json.loads((store.home() / "bench.json").read_text())["any_hour_until"])
        return until if until.tzinfo else None
    return None


def closed(now=None, on=runner_on, swap=swap_gb, load=os.getloadavg, until=any_hour_until):
    """Why the bench is not to be touched now, or None. The cheapest question first."""
    now = now or datetime.now(ZoneInfo(ZONE))
    allowed = until()
    if not OPENS <= now.hour < CLOSES and not (allowed and now < allowed):
        return f"it is outside {OPENS} AM to {CLOSES - 12} PM Mountain"
    if not on():
        return "the Mac runner is off"
    if swap() > SWAP_GB:
        return "the Mac is swapping too much"
    if load()[0] > (os.cpu_count() or 8):
        return "the Mac is busy"
    return None


def run(*cmd, timeout=300, **kw):
    done = subprocess.run([str(c) for c in cmd], capture_output=True, text=True, timeout=timeout, stdin=subprocess.DEVNULL, **kw)
    if done.returncode:
        raise RuntimeError(f"{cmd[0]} {cmd[1]} failed: {done.stderr.strip()[-300:]}")
    return done.stdout.strip()


def clone(repo):
    folder = store.home() / "src" / repo.split("/")[-1]
    if not (folder / ".git").is_dir():
        folder.parent.mkdir(parents=True, exist_ok=True)
        run("git", "clone", "-q", "--depth=1", f"https://github.com/{repo}.git", folder, timeout=600)
    run("git", "-C", folder, "fetch", "-q", "--depth=1", "origin", "HEAD")
    run("git", "-C", folder, "checkout", "-q", "--force", "FETCH_HEAD")
    return folder


def build_for(repo, commit, into):
    """The capture build a GitHub job made for this commit, or None."""
    runs = json.loads(run("gh", "run", "list", "-R", repo, "--commit", commit, "--json", "databaseId", "-L", "10", timeout=60) or "[]")
    for found in runs:
        with contextlib.suppress(RuntimeError):
            run("gh", "run", "download", str(found["databaseId"]), "-R", repo, "-n", ARTIFACT, "-D", into, timeout=300)
            for zipped in Path(into).glob("*.zip"):
                run("ditto", "-x", "-k", zipped, into)
            apps = list(Path(into).glob("*.app"))
            if apps:
                return apps[0]
    return None


def plist(script):
    return {"Label": LABEL, "StartInterval": 1800, "ProcessType": "Background", "Nice": 10,
            "ProgramArguments": ["/bin/bash", "-c", script],
            "EnvironmentVariables": {"PATH": f"{Path.home()}/.local/bin:/opt/homebrew/bin:/usr/bin:/bin:/usr/sbin:/sbin"},
            "StandardOutPath": str(store.home() / "bench.log"), "StandardErrorPath": str(store.home() / "bench.log")}


def install(remove=False):
    path = Path.home() / "Library/LaunchAgents" / f"{LABEL}.plist"
    domain = f"gui/{os.getuid()}"
    subprocess.run(["launchctl", "bootout", f"{domain}/{LABEL}"], capture_output=True, timeout=60)
    if remove:
        path.unlink(missing_ok=True)
        print("The bench job is removed.")
        return 0
    # The newest installed engine each time, so that a plugin update needs no second install.
    script = ('s=$(ls -d "$HOME"/.claude/plugins/cache/universal-app-skills/fleet/*/scripts/shots.py | sort -t/ -k9 -V | tail -1); '
              'exec /usr/bin/env python3 "$s" bench')
    store.home().mkdir(parents=True, exist_ok=True)
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(plistlib.dumps(plist(script)))
    run("launchctl", "bootstrap", domain, path, timeout=60)
    print(f"Installed {path}. It asks every 30 minutes, and its log is {store.home() / 'bench.log'}.")
    return 0


def main(add, remove, cli):
    if add or remove:
        return install(remove)
    why = closed()
    if why:
        say(f"nothing taken: {why}")
        return 0
    settings = store.home() / "bench.json"
    if not settings.is_file():
        say(f"nothing taken: {settings} names no app")
        return 0
    wanted = json.loads(settings.read_text())
    cli.with_pillow()
    lanes = lanes_wanted(wanted)
    for repo in wanted["apps"]:
        try:
            app = cli.App(clone(repo))
            store.pull(app.folder, app.url, cli.this_code(app))
            set_ = store.Set(app.folder)
            if not any(cli.owed(app, set_, lane) for lane in lanes):
                say(f"{app.name}: the bench owes nothing")
                continue
            with tempfile.TemporaryDirectory(prefix="shots-build-") as into:
                found = build_for(repo, app.git("rev-parse", "HEAD"), into)
                if found:
                    os.environ["SHOTS_APP_IOS"] = str(found)
                for lane, said in cli.devices(app, max_minutes=20, lanes=lanes).items():
                    say(f"{app.name} {lane}: {said}")
        except (RuntimeError, ValueError, OSError, subprocess.SubprocessError) as err:
            say(f"{repo}: {str(err)[:300]}")
        finally:
            os.environ.pop("SHOTS_APP_IOS", None)
    return 0
