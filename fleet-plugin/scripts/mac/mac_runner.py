#!/usr/bin/env python3
"""mac-runner: lend this Mac to your own GitHub Actions jobs, one at a time.

  mac-runner on              take eligible jobs, set up as last time (also installs and updates itself)
  mac-runner on --reset      forget the last setup
  mac-runner off [--now]     take no new job; --now also stops the running one and sends it to GitHub
  mac-runner status          on or off, the setup, why it is waiting, and what it is doing

How a job gets here:
  1. reusable-apple-runner.yml (on a Linux runner) asks this Mac only when the job opted in
     (`local: true`), the owner started it from the repository itself, and the repository
     variable MAC_RUNNER_UNTIL is in the future. That variable is a short heartbeat: a Mac
     that is asleep, busy, or off stops renewing it, and jobs go to GitHub's Macs.
  2. This daemon sees the question, checks the run again, registers a just-in-time runner
     that exists for exactly one job, and answers by creating refs/mac-runner/claim-<label>.
  3. No answer within 90 seconds and the job goes to GitHub's Macs.

What keeps other people's code off this Mac: the workflow condition, the repository's
"require approval for all outside contributors" setting (checked before every job), a label
made for one run, and a job-started hook that refuses anything else. Nothing here needs sudo.
Credentials come from `gh auth token` and are never written by this file.
"""
import argparse
import base64
import datetime
import hashlib
import json
import os
import plistlib
import re
import secrets
import shutil
import signal
import subprocess
import sys
import tarfile
import time
import urllib.error
import urllib.request
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))     # `python3 -I` leaves it out
import devlease  # noqa: E402  this Mac's limits and its one build slot

devlease.OWNER = "mac-runner"
HOME = Path(os.environ.get("MAC_RUNNER_REAL_HOME") or Path.home())
ROOT = Path(os.environ.get("MAC_RUNNER_ROOT") or HOME / ".mac-runner")
BIN = ROOT / "bin"
SHIMS = ROOT / "shims"
JOB = ROOT / "work" / "job"
JOB_HOME = ROOT / "work" / "home"
ON = ROOT / "on"                    # present while the Mac is offered
STOP_NOW = ROOT / "stop-now"
BLOCKED = ROOT / "blocked"          # why the runner could not connect; nothing is offered while it is here
CONFIG = ROOT / "config.json"
CLAIMED = ROOT / "claimed.json"     # runs that were routed here and have not finished
RERUN = ROOT / "rerun.json"         # runs still owed a rerun on GitHub
STATE = ROOT / "state.json"
EXPECT = ROOT / "expect.json"       # what the one job may be; read by the hook
ASSIGNED = ROOT / "assigned.json"   # which run the hook let in, or turned away
REFUSED = ROOT / "refused.json"     # runs whose job was turned away, owed a rerun of that job
GAVE_UP = ROOT / "gave-up.json"     # queued GitHub jobs not to take again
TAKEN_BACK = ROOT / "taken-back.json"   # runs the bot ran again, since run again as the owner
LOG = ROOT / "mac-runner.log"
LABEL = "org.humanshaped.mac-runner"
PLIST = HOME / "Library" / "LaunchAgents" / (LABEL + ".plist")
COMMAND = HOME / ".local" / "bin" / "mac-runner"
API = "https://api.github.com"

VARIABLE = "MAC_RUNNER_UNTIL"
HEARTBEAT = 600                     # seconds the variable stays valid after a renewal
RENEW_BELOW = 420
POLL = 15
ASK_STEP = "Ask the Mac runner"     # the step name in reusable-apple-runner.yml
PREFIX = "hsmac-"
EVENTS = ("push", "pull_request", "workflow_dispatch", "schedule")
POLICY = "all_external_contributors"
MAX_LOAD_PER_CPU = 2.0      # the owner, 2026-12-25; one build slot keeps repositories from stacking
CLAIM_WAIT = 240                    # a registered runner that gets no job is withdrawn
CONNECT_WAIT = 90                   # a runner that has not connected by then is being blocked
JOB_LIMIT = 2 * 60 * 60
BUILD_JOBS = 2
HOSTED = ("xcode-27", "macos-latest", "macos-26")   # with `on --hosted`, queued jobs for these run here
NEVER = re.compile(r"app ?store|play (store|release)|release|submit|fleet plugin", re.I)
                                    # store builds sign with secrets; the fleet tests send real signals
COOL_OFF = 15 * 60                  # a queued job that never arrived is left alone this long
UNHEALTHY_WAIT = 300                # then jobs already routed here are sent to GitHub


def say(*words):
    print(datetime.datetime.now().strftime("%b %d %I:%M:%S %p"), *words, flush=True)


def read_json(path, default):
    try:
        return json.loads(Path(path).read_text())
    except (OSError, ValueError):
        return default


def write_json(path, value):
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix(".tmp")
    tmp.write_text(json.dumps(value, indent=1))
    tmp.replace(path)


def run(*command, **more):
    return subprocess.run(command, capture_output=True, text=True, timeout=more.pop("timeout", 60), **more)


# ---------------------------------------------------------------- GitHub

class GitHub:
    """The REST API with the token `gh` already holds, kept in memory only. Reads are
    conditional, so an unchanged answer costs nothing against the hourly limit."""

    def __init__(self):
        self._token = None
        self.cache = {}

    def token(self):
        if not self._token:
            gh = shutil.which("gh") or "/opt/homebrew/bin/gh"
            out = run(gh, "auth", "token")
            if out.returncode:
                raise RuntimeError("gh is not signed in: run `gh auth login`")
            self._token = out.stdout.strip()
        return self._token

    def __call__(self, method, path, body=None, missing=None):
        headers = {"Authorization": "Bearer " + self.token(), "Accept": "application/vnd.github+json",
                   "X-GitHub-Api-Version": "2022-11-28", "User-Agent": "mac-runner"}
        cached = self.cache.get(path) if method == "GET" else None
        if cached:
            headers["If-None-Match"] = cached[0]
        request = urllib.request.Request(API + path, method=method, headers=headers,
                                         data=json.dumps(body).encode() if body is not None else None)
        try:
            with urllib.request.urlopen(request, timeout=30) as response:
                raw = response.read()
                value = json.loads(raw) if raw else {}
                if method == "GET" and response.headers.get("ETag"):
                    self.cache[path] = (response.headers["ETag"], value)
                return value
        except urllib.error.HTTPError as error:
            if error.code == 304 and cached:
                return cached[1]
            if error.code == 401:
                self._token = None
            if error.code in (404, 409, 422) and missing is not None:
                return missing
            raise RuntimeError(f"GitHub {method} {path}: {error.code}") from None


# ---------------------------------------------------------------- the rules

def refusal(run_info, owner, repo):
    """Why this workflow run may not use the Mac, or None."""
    if run_info.get("event") not in EVENTS:
        return f"event {run_info.get('event')}"
    for key in ("actor", "triggering_actor"):
        if (run_info.get(key) or {}).get("login") != owner:
            return f"started by someone other than {owner}"
    if (run_info.get("head_repository") or {}).get("full_name") != repo:
        return "code from a fork"
    return None


def hook_refusal(environ, expect, event):
    """Why the job that reached the runner may not start, or None. Run on this Mac, after
    GitHub assigns a job and before any of its steps."""
    if not expect:
        return "no job was expected"
    runs = [str(i) for i in expect.get("run_ids") or [expect.get("run_id")]]
    if environ.get("GITHUB_RUN_ID") not in runs:
        return f"GITHUB_RUN_ID is {environ.get('GITHUB_RUN_ID')!r}, not a run that was checked"
    wanted = {"GITHUB_REPOSITORY": expect.get("repo"),
              "GITHUB_ACTOR": expect.get("owner"), "GITHUB_TRIGGERING_ACTOR": expect.get("owner")}
    for key, value in wanted.items():
        if environ.get(key) != value:
            return f"{key} is {environ.get(key)!r}, expected {value!r}"
    name = environ.get("GITHUB_EVENT_NAME")
    if name not in EVENTS:
        return f"event {name}"
    if name == "pull_request":
        head = (((event or {}).get("pull_request") or {}).get("head") or {}).get("repo") or {}
        if head.get("full_name") != expect.get("repo"):
            return "pull request from a fork"
    return None


def command_refusal(tool, args):
    """Why a job on this Mac may not run `tool args`, or None."""
    text = " ".join(args).lower()
    if tool == "sudo" and args[:2] == ["xcode-select", "-s"]:
        return None                                  # answered without running anything
    if tool == "sudo":
        return "no job on this Mac uses sudo"
    if tool == "security":
        return "no job on this Mac touches a keychain"
    if tool == "open":
        return "no job opens anything on this Mac"
    if tool == "brew":
        return None if args[:1] in (["install"], ["list"], ["info"], ["--version"], ["--prefix"]) else \
            "a job may not change the software here"
    if tool == "xcrun":
        if "simctl" in args or "simulator" in text:
            return "no simulator runs on this Mac"
        for at, word in enumerate(args):
            if os.path.basename(word) == "xcodebuild":
                return command_refusal("xcodebuild", args[at + 1:])
    if tool == "xcodebuild":
        destinations = [args[i + 1] for i, a in enumerate(args[:-1]) if a == "-destination"]
        if "simulator" in text or "-downloadPlatform" in args or "-downloadAllPlatforms" in args:
            return "no simulator runs on this Mac"
        if any(not (d.startswith("generic/") or d.split(",")[0] == "platform=macOS") for d in destinations):
            return "only a generic or macOS destination: a named device can be a simulator"
        if "test" in args or "test-without-building" in args:
            if not read_json(CONFIG, {}).get("tests"):
                return "tests open the app on this Mac: run them on GitHub"
            if not destinations or any(d.split(",")[0] != "platform=macOS" for d in destinations):
                return "a test names `-destination platform=macOS`: otherwise it can start a simulator"
    return None


def runs_tests(tool, args):
    """Whether `tool args` is an xcodebuild test run, through xcrun or not."""
    if tool == "xcrun":
        for at, word in enumerate(args):
            if os.path.basename(word) == "xcodebuild":
                return runs_tests("xcodebuild", args[at + 1:])
    return tool == "xcodebuild" and bool({"test", "test-without-building"}.intersection(args))


def keychain_refusal(tool, args, folder):
    """Why this test run could raise a keychain dialog here, or None. A job's HOME has no keychain."""
    if not runs_tests(tool, args):
        return None
    bare = devlease.unguarded_keychain(folder)
    return f"{', '.join(bare)} {devlease.KEYCHAIN_FIX}" if bare else None


def limited(args):
    """xcodebuild's arguments with its parallelism capped."""
    info = {"-version", "-showsdks", "-list", "-showBuildSettings", "-downloadComponent", "-showdestinations"}
    if info.intersection(args) or "-jobs" in args:
        return list(args)
    return list(args) + ["-jobs", str(BUILD_JOBS)]


def limited_xcrun(args):
    """`xcrun xcodebuild ...` is capped too; `xcrun --find xcodebuild` only asks where it is."""
    if not {"--find", "-f", "--show-sdk-path"}.intersection(args):
        for at, word in enumerate(args):
            if os.path.basename(word) == "xcodebuild":
                return args[:at + 1] + limited(args[at + 1:])
    return list(args)


def never_connected(output, seconds):
    """A runner that cannot reach GitHub will not reach it on a second try either."""
    return "Listening for Jobs" not in output and seconds > CONNECT_WAIT


def unhealthy(facts):
    """Why the Mac is needed for something else right now, or None. The limits are the ones every
    local build keeps (devlease.py)."""
    if facts.get("battery"):
        return "on battery"
    if facts.get("building"):
        return "a build is running here: " + facts["building"]
    return devlease.short_of(facts, max_load=MAX_LOAD_PER_CPU * facts.get("cpus", 8)) or None


def measure():
    return {**devlease.measure(), "battery": "Battery Power" in run("pmset", "-g", "batt").stdout,
            "building": devlease.slot_holder()}


# ---------------------------------------------------------------- shims and hook

def shim(tool, args):
    """What `xcodebuild`, `brew`, and the rest mean inside a job on this Mac."""
    why = command_refusal(tool, args) or keychain_refusal(tool, args, os.getcwd())
    if tool == "sudo" and not why:
        return 0                                     # this Mac's Xcode is already the one selected
    if tool == "brew" and not why:
        if args[:1] == ["install"]:
            brew = "/opt/homebrew/bin/brew"
            wanted = [a for a in args[1:] if not a.startswith("-")]
            if all(run(brew, "list", "--versions", a).stdout.strip() for a in wanted):
                return 0
            why = "a job may not install software here: " + " ".join(wanted)
        else:
            os.execv("/opt/homebrew/bin/brew", ["brew", *args])
    if why:
        print(f"::error::mac-runner refused `{tool}`: {why}", file=sys.stderr)
        return 1
    real = "/usr/bin/" + tool
    if tool == "xcodebuild":
        args = limited(args)
    if tool == "xcrun":
        args = limited_xcrun(args)
    os.execv(real, [real, *args])


def hook():
    event = read_json(os.environ.get("GITHUB_EVENT_PATH", ""), {})
    expect = read_json(EXPECT, None)
    run_id = os.environ.get("GITHUB_RUN_ID", "")
    if expect and expect.get("hosted") and run_id.isdigit() and int(run_id) not in expect.get("run_ids", []):
        expect = ask_about(int(run_id)) or expect    # queued since the last look
    why = hook_refusal(os.environ, expect, event)
    write_json(ASSIGNED, {"refused" if why else "run_id": int(run_id) if run_id.isdigit() else None, "why": why})
    if why:
        # A failed hook still lets `if: always()` steps run, so the runner itself is stopped.
        print(f"::error::mac-runner refused this job: {why}", flush=True)
        os.killpg(os.getpgrp(), signal.SIGKILL)
        return 1
    print("mac-runner: this job is the one it expected")
    use_local_tool_cache(JOB / "_work" / "_actions", ROOT / "tools")
    return 0


def ask_about(run_id, seconds=30):
    """Ask the daemon, which can reach GitHub, to judge a run it has not seen yet."""
    write_json(ASSIGNED, {"asking": run_id})
    for _ in range(seconds):
        expect = read_json(EXPECT, None)
        if expect and run_id in expect.get("judged", []):
            return expect
        time.sleep(1)
    return None


def use_local_tool_cache(actions, tools):
    """actions/setup-python sets the tool cache to /Users/runner on every Mac, a folder only
    GitHub's Macs have and nobody can make without sudo. The downloaded copy this job is about
    to run is pointed at this runner's own folder instead. The hook runs after the download."""
    for script in Path(actions).glob("actions/setup-*/*/dist/setup/index.js"):
        text = script.read_text()
        if "'/Users/runner/hostedtoolcache'" in text:
            script.write_text(text.replace("'/Users/runner/hostedtoolcache'", json.dumps(str(tools))))
            print(f"mac-runner: {script.parents[2].parent.name} uses this Mac's tool folder")


def write_shims():
    python = sys.executable
    SHIMS.mkdir(parents=True, exist_ok=True)
    me = BIN / "mac_runner.py"
    for tool in ("xcodebuild", "xcrun", "brew", "security", "sudo", "open"):
        script(SHIMS / tool, f'#!/bin/sh\nexec "{python}" -I "{me}" shim {tool} "$@"\n')
    script(BIN / "job-started.sh", f'#!/bin/sh\nexec "{python}" -I "{me}" hook\n')


def script(path, text):
    """Swapped whole: a running job may be about to call it."""
    fresh = path.with_name(path.name + ".new")
    fresh.write_text(text)
    fresh.chmod(0o755)
    fresh.replace(path)


# ---------------------------------------------------------------- installing

def install_self():
    BIN.mkdir(parents=True, exist_ok=True)
    me, target = Path(__file__).resolve(), BIN / "mac_runner.py"
    if me != target.resolve():
        for name in ("devlease.py", me.name):        # what this file imports goes first
            fresh = BIN / (name + ".new")            # a running job reads these: swap them whole
            shutil.copy2(me.with_name(name), fresh)
            fresh.replace(BIN / name)
    write_shims()
    COMMAND.parent.mkdir(parents=True, exist_ok=True)
    COMMAND.write_text(f'#!/bin/sh\nexec "{sys.executable}" "{target}" "$@"\n')
    COMMAND.chmod(0o755)


def checksum_of(release, name):
    """The SHA-256 GitHub publishes for a release file: the asset's digest, and the line in
    the release notes. They must agree."""
    asset = next(a for a in release["assets"] if a["name"] == name)
    digest = (asset.get("digest") or "").removeprefix("sha256:")
    noted = re.search(r"BEGIN SHA osx-arm64 -->\s*([0-9a-f]{64})", release.get("body") or "")
    values = {v for v in (digest, noted.group(1) if noted else "") if v}
    if len(values) != 1:
        raise RuntimeError(f"no single published checksum for {name}; not installing")
    return asset["browser_download_url"], values.pop()


def digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest() if path.exists() else ""


def install_runner(github):
    """The current official actions/runner archive. It is checked against GitHub's published
    checksum every time, and each job runs a fresh copy unpacked from it."""
    release = github("GET", "/repos/actions/runner/releases/latest")
    version = release["tag_name"].lstrip("v")
    name = f"actions-runner-osx-arm64-{version}.tar.gz"
    url, expected = checksum_of(release, name)
    archive = ROOT / name
    if digest(archive) == expected:
        return archive
    if not url.startswith("https://github.com/actions/runner/releases/download/"):
        raise RuntimeError("unexpected download address; not installing")
    ROOT.mkdir(parents=True, exist_ok=True)
    say("downloading", name)
    with urllib.request.urlopen(url, timeout=60) as response, open(archive, "wb") as out:
        shutil.copyfileobj(response, out)
    if digest(archive) != expected:
        archive.unlink()
        raise RuntimeError(f"checksum mismatch for {name}; deleted")
    for old in ROOT.glob("actions-runner-*"):
        if old != archive:
            old.unlink()
    say("installed runner", version, "sha256 verified")
    return archive


def eligible_repositories(github, owner):
    """The owner's public repositories whose workflows can send a job here."""
    found = []
    page = 1
    while True:
        repos = github("GET", f"/user/repos?affiliation=owner&visibility=public&per_page=100&page={page}")
        for repo in repos:
            if repo["fork"] or repo["archived"]:
                continue
            name = repo["full_name"]
            files = github("GET", f"/repos/{name}/contents/.github/workflows", missing=[])
            for item in files:
                if not item["name"].endswith((".yml", ".yaml")) or item["name"].startswith("reusable-"):
                    continue
                with urllib.request.urlopen(item["download_url"], timeout=30) as response:
                    if opted_in(response.read().decode("utf-8", "replace")):
                        found.append(name)
                        break
        if len(repos) < 100:
            return sorted(found)
        page += 1


def opted_in(workflow):
    if re.search(r"reusable-apple-runner\.yml\S*\s*\n\s+with:\s*\n\s+local:\s*true", workflow):
        return True
    calls = re.search(r"reusable-apple-check\.yml", workflow)
    return bool(calls) and len(re.findall(r'"destination"', workflow)) == 1 and "Simulator" not in workflow


def require_approval(github, repo):
    """Every outside contributor's workflow waits for approval. True when it is so."""
    path = f"/repos/{repo}/actions/permissions/fork-pr-contributor-approval"
    github.cache.pop(path, None)
    if github("GET", path).get("approval_policy") != POLICY:
        github("PUT", path, {"approval_policy": POLICY})
        say(repo, "now requires approval for all outside contributors")
    github.cache.pop(path, None)
    return github("GET", path).get("approval_policy") == POLICY


# ---------------------------------------------------------------- the heartbeat

def current_names(github, repos):
    """Each repository once, under the name it has now: an old name answers reads and then
    refuses every write with a redirect."""
    names = [github("GET", f"/repos/{repo}", missing={}).get("full_name") for repo in repos]
    return list(dict.fromkeys(n for n in names if n))


def withdraw(github, repos):
    """Stop offering the Mac: without the variable, new jobs go straight to GitHub."""
    for repo in repos:
        try:
            github("DELETE", f"/repos/{repo}/actions/variables/{VARIABLE}", missing={})
        except (RuntimeError, OSError) as error:
            say(repo, "skipped:", error)


def offer(github, repos, renewed):
    now = time.time()
    for repo in repos:
        if renewed.get(repo, 0) - now > RENEW_BELOW:
            continue
        until = int(now + HEARTBEAT)
        body = {"name": VARIABLE, "value": str(until)}
        path = f"/repos/{repo}/actions/variables"
        try:
            if github("PATCH", f"{path}/{VARIABLE}", body, missing=False) is False:
                github("POST", path, body)
            renewed[repo] = until
        except (RuntimeError, OSError) as refused:
            say(repo, "skipped:", refused)


# ---------------------------------------------------------------- finding work

def waiting(github, repos, hosted=(), skip=()):
    """(repo, run, label, asked) for jobs that want this Mac now."""
    for repo in repos:
        try:
            runs = []
            for status in ("in_progress", "queued"):
                runs += github("GET", f"/repos/{repo}/actions/runs?status={status}&per_page=20")["workflow_runs"]
            matches = []
            for info in runs:
                jobs = github("GET", f"/repos/{repo}/actions/runs/{info['id']}/jobs?per_page=50")["jobs"]
                name = info.get("name") or ""
                found = wanted(info, jobs, hosted if name not in skip and not NEVER.search(name) else ())
                if found:
                    matches.append((repo, info, found[0], found[1]))
        except (RuntimeError, OSError) as error:
            say(repo, "skipped:", error)
            continue
        yield from matches


def wanted(info, jobs, hosted=()):
    """The label a run is waiting on, and whether its router is still asking for an answer."""
    label = f"{PREFIX}{info['id']}-{info.get('run_attempt', 1)}"
    for job in jobs:
        if job["status"] == "queued":
            for name in job.get("labels", []):
                if name.startswith(f"{PREFIX}{info['id']}-"):
                    return name, False
    for job in jobs:
        if job["status"] == "queued":
            for name in job.get("labels", []):
                if name in hosted:
                    return name, False
    for job in jobs:
        for step in job.get("steps") or []:
            if step["name"].startswith(ASK_STEP) and step["status"] == "in_progress":
                return label, True
    return None


# ---------------------------------------------------------------- queued GitHub jobs

def workflow_refusal(text, pythons, called=False):
    """Why a queued GitHub job from this workflow file may not be taken, or None. A file that
    cannot be judged is left to GitHub."""
    code = "\n".join(line for line in text.splitlines() if not line.strip().startswith("#"))
    if not code.strip():
        return "its workflow cannot be read"
    if re.search(r"\bsecrets\b(?!\.GITHUB_TOKEN\b)|^\s*environment:", code, re.M | re.I):
        return "it reads a secret"
    if not called and re.search(r"simctl|simulator", code, re.I):   # shared workflows only mention them
        return "it uses a simulator"
    limits = re.findall(r"timeout-minutes:[ \t]*([^\n#]*)", code)
    if any(not v.strip().isdigit() or int(v) > JOB_LIMIT / 60 for v in limits):
        return "it may run longer than a job may here"
    if "actions/setup-python" in code:
        # a version that is not here is installed with sudo, after removing the one that is
        asked = [v.strip().strip("'\"") for v in re.findall(r"python-version:[ \t]*([^\n#]*)", code)]
        if not asked or any(not any(have == a or have.startswith(a + ".") for have in pythons) for a in asked):
            return "it needs a Python that is not on this Mac"
    return None


def not_taken(github, repo, info, owner, settings):
    """Why this run's queued GitHub jobs may not come here, or None."""
    name = info.get("name") or ""
    no = refusal(info, owner, repo)
    if no:
        return no
    if NEVER.search(name) or name in settings.get("skip", ()):
        return "a workflow never taken"
    if str(info["id"]) in read_json(GAVE_UP, {}):
        return "it was tried here already"
    pythons = [p.name for p in (ROOT / "tools" / "Python").glob("*")]
    files = [(repo, (info.get("path") or "").split("@")[0], info.get("head_sha"), False)]
    for used in info.get("referenced_workflows") or []:     # the shared workflows this run calls
        owner_name, name_, rest = used["path"].split("/", 2)
        files.append((f"{owner_name}/{name_}", rest.split("@")[0], used.get("sha"), True))
    for where, path, sha, called in files:
        found = github("GET", f"/repos/{where}/contents/{path}?ref={sha}", missing={})
        text = base64.b64decode(found.get("content", "")).decode("utf-8", "replace")
        no = workflow_refusal(text, pythons, called)
        if no:
            return no
    return None


def takeable(github, repo, label, owner, settings):
    """GitHub gives a runner labeled `xcode-27` any queued job with that label. So: (the runs
    that may come, and whether every job now waiting for the label is one of them)."""
    ids, safe, runs = [], True, []
    for state in ("in_progress", "queued"):
        page = github("GET", f"/repos/{repo}/actions/runs?status={state}&per_page=50")
        runs += page["workflow_runs"]
        safe = safe and page.get("total_count", 0) <= len(page["workflow_runs"])   # unseen is unsafe
    for info in runs:
        page = github("GET", f"/repos/{repo}/actions/runs/{info['id']}/jobs?per_page=50")
        jobs = page["jobs"]
        safe = safe and page.get("total_count", 0) <= len(jobs)
        waits = any(j["status"] == "queued" and label in j.get("labels", []) for j in jobs)
        if not_taken(github, repo, info, owner, settings) is None:
            ids.append(info["id"])
        elif waits:
            safe = False
    return ids, safe


def give_up(run_id):
    write_json(GAVE_UP, {**read_json(GAVE_UP, {}), str(run_id): int(time.time())})


def rerun_refused(github):
    """A job turned away at the door failed without running: once its run ends, run it again.
    Only the owner's own; five tries, then it is reported and dropped."""
    owed = read_json(REFUSED, {})
    for run_id, entry in list(owed.items()):
        if isinstance(entry, str):                    # written by an earlier version
            entry = [entry, read_json(CONFIG, {}).get("owner"), 0]
        repo, owner, tries = entry
        path = f"/repos/{repo}/actions/runs/{run_id}"
        try:
            github.cache.pop(path, None)
            info = github("GET", path, missing={})
            if info and info.get("status") != "completed":
                continue
            if info and refusal(info, owner, repo) is None:
                if github("POST", path + "/rerun-failed-jobs", missing=False) is False:
                    say("could not run the refused job again:", repo, run_id)
                else:
                    say("ran the refused job again on GitHub:", repo, run_id)
        except RuntimeError as error:
            say("could not run it again:", error)
            if tries < 4:
                owed[run_id] = [repo, owner, tries + 1]
                write_json(REFUSED, owed)
                continue
        del owed[run_id]
        write_json(REFUSED, owed)


def take_back(github, repo, info, owner, settings):
    """A run GitHub's bot started again (a retry after GitHub handed out no Mac) is refused here:
    only the owner's runs come to this Mac, and here they run as the owner. So the owner's own
    change is run again as the owner, the whole run, once, so its router asks this Mac first.
    True when it was. GitHub's own retries elsewhere are left as they are."""
    if (info.get("triggering_actor") or {}).get("login") != "github-actions[bot]":
        return False
    name = info.get("name") or ""
    if refusal({**info, "triggering_actor": {"login": owner}}, owner, repo) \
            or NEVER.search(name) or name in settings.get("skip", ()):
        return False
    done = read_json(TAKEN_BACK, {})
    if str(info["id"]) in done:
        return False
    path = f"/repos/{repo}/actions/runs/{info['id']}"
    if any(j["status"] == "in_progress" for j in github("GET", path + "/jobs?per_page=50")["jobs"]):
        return False                                  # not while part of it is working
    write_json(TAKEN_BACK, {**done, str(info["id"]): int(time.time())})
    github("POST", path + "/cancel", missing={})
    for _ in range(40):
        github.cache.pop(path, None)
        if github("GET", path).get("status") == "completed":
            break
        time.sleep(3)
    github("POST", path + "/rerun", missing={})
    say("run again as", owner + ":", repo, name, info["id"])
    return True


# ---------------------------------------------------------------- one job

def job_environment():
    JOB_HOME.mkdir(parents=True, exist_ok=True)
    apps = ROOT / "apps"                             # select-xcode looks for Xcode_*.app
    apps.mkdir(parents=True, exist_ok=True)
    if not (apps / "Xcode_local.app").exists():
        (apps / "Xcode_local.app").symlink_to("/Applications/Xcode.app")
    return {"XCODE_APPS_DIR": str(apps), "AGENT_TOOLSDIRECTORY": str(ROOT / "tools"), "HOME": str(JOB_HOME), "USER": os.environ.get("USER", ""), "LOGNAME": os.environ.get("USER", ""),
            "PATH": f"{SHIMS}:/opt/homebrew/bin:/usr/bin:/bin:/usr/sbin:/sbin",
            "LANG": "en_US.UTF-8", "SHELL": "/bin/bash", "TMPDIR": os.environ.get("TMPDIR", "/tmp"),
            "HOMEBREW_NO_AUTO_UPDATE": "1",
            # no credential helper: git in a job never asks the keychain
            "GIT_CONFIG_COUNT": "1", "GIT_CONFIG_KEY_0": "credential.helper", "GIT_CONFIG_VALUE_0": "", "MAC_RUNNER_ROOT": str(ROOT)}


def stop_group(process, grace=20):
    """Stop the job's runner and everything it started. The runner ending does not end its
    children: cancelled jobs left xcodebuild and xctest running on this Mac for hours."""
    for sig, wait in ((signal.SIGINT, grace), (signal.SIGKILL, 10)):
        try:
            os.killpg(process.pid, sig)
        except (ProcessLookupError, PermissionError):    # macOS says the second of only zombies
            return
        end = time.monotonic() + wait
        while time.monotonic() < end:
            process.poll()                               # a dead runner is reaped, not counted
            try:
                os.killpg(process.pid, 0)
            except (ProcessLookupError, PermissionError):
                return
            time.sleep(0.1)


def serve(github, owner, repo, info, label, asked, archive, runs=()):
    """Register a runner for one job, answer the router, and wait for the job to end."""
    hosted = not label.startswith(PREFIX)
    allowed = list(runs) or [info["id"]]
    write_json(STATE, {"pid": os.getpid(), "phase": "waiting for the job"})   # `on` leaves it alone
    ASSIGNED.unlink(missing_ok=True)
    shutil.rmtree(ROOT / "work", ignore_errors=True)
    JOB.mkdir(parents=True)
    with tarfile.open(archive) as tar:
        tar.extractall(JOB, filter="tar")
    expect = {"repo": repo, "run_ids": allowed, "owner": owner, "hosted": hosted, "judged": []}
    write_json(EXPECT, expect)
    write_json(CLAIMED, {**read_json(CLAIMED, {}), str(info["id"]): repo})
    jit = github("POST", f"/repos/{repo}/actions/runners/generate-jitconfig",
                 {"name": PREFIX + secrets.token_hex(4), "runner_group_id": 1, "labels": [label], "work_folder": "_work"})
    runner_id = jit["runner"]["id"]
    env = job_environment()
    # .env reaches every step; the tool cache must, or setup-python asks for /Users/runner
    lines = {"ACTIONS_RUNNER_HOOK_JOB_STARTED": BIN / "job-started.sh"}
    lines.update({k: env[k] for k in ("AGENT_TOOLSDIRECTORY", "XCODE_APPS_DIR", "MAC_RUNNER_ROOT", "PATH")})
    lines["RUNNER_TOOL_CACHE"] = env["AGENT_TOOLSDIRECTORY"]
    (JOB / ".env").write_text("".join(f"{k}={v}\n" for k, v in lines.items()))
    env["ACTIONS_RUNNER_INPUT_JITCONFIG"] = jit["encoded_jit_config"]   # not in the argument list
    out = JOB.parent / "runner.log"
    ref = f"mac-runner/claim-{label}"
    ran = interrupted = False
    run_id = info["id"]                              # until the hook says which run really came
    process = None
    try:
        with open(out, "w") as sink:
            process = subprocess.Popen(["/bin/bash", str(JOB / "run.sh")], cwd=JOB, env=env, stdout=sink,
                                       stderr=subprocess.STDOUT, start_new_session=True)
        subprocess.Popen(["caffeinate", "-i", "-w", str(process.pid)])     # no idle sleep during a job
        started = last = looked = time.time()
        answered = False
        state = {"pid": os.getpid(), "repo": repo, "run_id": info["id"], "label": label, "workflow": info.get("name"),
                 "url": info.get("html_url"), "since": int(started), "runner_pid": process.pid}
        write_json(STATE, {**state, "phase": "waiting for the job"})
        while process.poll() is None:
            text = out.read_text(errors="replace")
            if asked and not answered and "Listening for Jobs" in text:
                github("POST", f"/repos/{repo}/git/refs", {"ref": "refs/" + ref, "sha": info["head_sha"]})
                answered = True
                say("claimed", repo, info.get("name"), label)
            if not ran and "Running job:" in text:
                ran = True
                write_json(STATE, {**state, "phase": "running a job"})
            now = time.time()
            if hosted and not ran and now - looked > POLL:     # runs queued since are judged too
                looked = now
                try:
                    more = takeable(github, repo, label, owner, read_json(CONFIG, {}))[0]
                    allowed = sorted(set(allowed) | set(more))
                    write_json(EXPECT, {**expect, "run_ids": allowed})
                except (RuntimeError, OSError) as error:       # a job may have just started
                    say("could not look again:", error)
            asking = read_json(ASSIGNED, {}).get("asking")
            if asking and asking not in expect["judged"]:
                try:
                    asked_run = github("GET", f"/repos/{repo}/actions/runs/{asking}", missing={})
                    if asked_run and not not_taken(github, repo, asked_run, owner, read_json(CONFIG, {})):
                        allowed = sorted({*allowed, asking})
                except (RuntimeError, OSError) as error:
                    say("could not judge run", asking, error)
                expect["judged"].append(asking)
                write_json(EXPECT, {**expect, "run_ids": allowed})
            came = read_json(ASSIGNED, {}).get("run_id")
            if came and came != run_id:
                claimed = read_json(CLAIMED, {})
                claimed.pop(str(run_id), None)
                write_json(CLAIMED, {**claimed, str(came): repo})
                run_id = came
                state.update(run_id=came, workflow=f"run {came}",
                             url=f"https://github.com/{repo}/actions/runs/{came}")
                write_json(STATE, {**state, "phase": "running a job"})
            if now - last > 120:
                say("the Mac slept during the job")
                interrupted = True
            last = now
            if STOP_NOW.exists():
                interrupted = True
            if never_connected(text, now - started):
                BLOCKED.write_text("the runner could not connect to GitHub. If a firewall such as LuLu is asking "
                                   "about Runner.Listener, allow it, then run `mac-runner on`.\n")
                say("blocked:", BLOCKED.read_text().strip())
                break
            if not ran and (now - started > CLAIM_WAIT or not ON.exists()):
                say("no job came; withdrawing the runner")
                break
            if now - started > JOB_LIMIT:
                say("over the time limit; sending it to GitHub")
                interrupted = True
            if interrupted:
                for _ in range(10):                      # let the hook say which run this is
                    if not (hosted and ran) or ASSIGNED.exists():
                        break
                    time.sleep(1)
                break
            time.sleep(3)
        for line in out.read_text(errors="replace").splitlines():
            if "Running job" in line or "completed with result" in line:
                say("runner:", line.strip())
                ran = True
    except BaseException:                            # told to quit: the next start owes it a rerun
        came = read_json(ASSIGNED, {}).get("run_id")
        if ran or came or (out.exists() and "Running job:" in out.read_text(errors="replace")):
            write_json(RERUN, {**read_json(RERUN, {}), str(came or run_id): repo})
        raise
    finally:
        if process:
            stop_group(process)
        for path in (f"/repos/{repo}/actions/runners/{runner_id}", f"/repos/{repo}/git/refs/{ref}"):
            try:
                github("DELETE", path, missing={})
            except (RuntimeError, OSError) as error:       # offline: the folder still goes
                say("could not remove", path, error)
        EXPECT.unlink(missing_ok=True)
        shutil.rmtree(ROOT / "work", ignore_errors=True)
        write_json(STATE, {"pid": os.getpid(), "phase": "idle"})
    door = read_json(ASSIGNED, {})
    run_id = door.get("run_id") or run_id
    if door.get("refused"):
        say("refused at the door", repo, door["refused"], door.get("why"))
        write_json(REFUSED, {**read_json(REFUSED, {}), str(door["refused"]): [repo, owner, 0]})
        give_up(door["refused"])
        return False
    if interrupted and (ran or not hosted):          # a queued job that never came is left alone
        if hosted:
            give_up(run_id)
        send_to_github(github, repo, run_id)
    return ran


def forget_rerun(run_id):
    owed = read_json(RERUN, {})
    owed.pop(str(run_id), None)
    write_json(RERUN, owed)


def send_to_github(github, repo, run_id):
    """Cancel the run and run all of it again. With no heartbeat variable, the router
    now chooses GitHub's Macs."""
    path = f"/repos/{repo}/actions/runs/{run_id}"
    write_json(RERUN, {**read_json(RERUN, {}), str(run_id): repo})   # kept until it is done
    github.cache.pop(path, None)
    info = github("GET", path, missing={})
    if not info or info.get("conclusion") == "success":      # deleted, or nothing to redo
        forget_rerun(run_id)
        return
    withdraw(github, [repo])
    github("POST", path + "/cancel", missing={})
    for _ in range(40):
        github.cache.pop(path, None)
        if github("GET", path).get("status") == "completed":
            break
        time.sleep(3)
    try:
        github("POST", path + "/rerun", missing={})
        say("sent to GitHub's Macs:", f"https://github.com/{path.removeprefix('/repos/')}")
        forget_rerun(run_id)
    except RuntimeError as error:
        say("could not run it again:", error)


TRIES = {}                                          # run id: (failed reruns, not before)


def rerun_owed(github):
    """Each owed rerun on its own, backing off; after five refusals it is reported and dropped."""
    for run_id, repo in read_json(RERUN, {}).items():
        failed, after = TRIES.get(run_id, (0, 0))
        if time.time() < after:
            continue
        try:
            send_to_github(github, repo, int(run_id))
        except RuntimeError as error:
            say("could not send to GitHub:", repo, run_id, error)
        if run_id not in read_json(RERUN, {}):
            TRIES.pop(run_id, None)
        elif failed >= 4:
            say("giving up on the rerun; run it again by hand:", f"https://github.com/{repo}/actions/runs/{run_id}")
            forget_rerun(run_id)
        else:
            TRIES[run_id] = (failed + 1, time.time() + 60 * 2 ** failed)


def sweep(github, repos=()):
    """A job routed here that this Mac will not now serve is run again on GitHub. A run is
    remembered until it finishes, because its build may not be queued yet."""
    rerun_owed(github)
    for repo, info in stranded(github, repos):       # such as "re-run failed jobs" on an old label
        send_to_github(github, repo, info["id"])
    claimed = read_json(CLAIMED, {})
    for run_id, repo in list(claimed.items()):
        path = f"/repos/{repo}/actions/runs/{run_id}"
        if github("GET", path, missing={"status": "completed"}).get("status") != "completed":
            jobs = github("GET", path + "/jobs?per_page=50")["jobs"]
            if not any(j["status"] == "queued" and any(n.startswith(PREFIX) for n in j.get("labels", []))
                       for j in jobs):
                continue
            send_to_github(github, repo, int(run_id))
        del claimed[run_id]
        write_json(CLAIMED, claimed)


def sweep_finished(github):
    """Forget runs that have ended."""
    claimed = read_json(CLAIMED, {})
    left = {i: r for i, r in claimed.items() if github("GET", f"/repos/{r}/actions/runs/{i}",
            missing={"status": "completed"}).get("status") != "completed"}
    if left != claimed:
        write_json(CLAIMED, left)


def stranded(github, repos):
    """Jobs queued for this Mac's labels: (repo, run)."""
    return [(repo, info) for repo, info, label, asked in waiting(github, repos)
            if not asked and label.startswith(PREFIX)]


# ---------------------------------------------------------------- the daemon

def tidy_up():
    """After a crash or a reboot: stop a runner left behind and remove its folder."""
    pid = read_json(STATE, {}).get("runner_pid")
    if pid and str(JOB) in run("ps", "-o", "command=", "-p", str(pid)).stdout:
        try:
            os.killpg(pid, signal.SIGKILL)
        except ProcessLookupError:
            pass
    EXPECT.unlink(missing_ok=True)
    shutil.rmtree(ROOT / "work", ignore_errors=True)

def daemon():
    config = read_json(CONFIG, {})
    owner, repos = config["owner"], config["repos"]
    github, renewed, served, reason, cooling = GitHub(), {}, set(), None, {}
    signal.signal(signal.SIGTERM, lambda *_: sys.exit(143))
    say("started for", ", ".join(repos))
    offered, since = True, None
    me = Path(__file__).resolve()

    def code():
        return digest(me), digest(me.with_name("devlease.py"))
    started_as = code()
    tidy_up()
    while ON.exists() or read_json(CLAIMED, {}) or read_json(RERUN, {}) or read_json(REFUSED, {}):
        if "" not in code() and code() != started_as:         # between jobs only: `serve` blocks this loop
            say("updated; restarting")
            os.execv(sys.executable, [sys.executable, "-u", str(me), "daemon"])
        try:
            repos = read_json(CONFIG, config)["repos"]     # `on --repo` takes effect without a restart
            rerun_refused(github)
            if not ON.exists():                      # off: only see that nothing is left waiting
                withdraw(github, repos)
                write_json(STATE, {"pid": os.getpid(), "phase": "off, watching a run that was routed here"})
                sweep(github, repos)
                time.sleep(POLL)
                continue
            why = BLOCKED.read_text().strip() if BLOCKED.exists() else unhealthy(measure())
            if why != reason:
                say("waiting: " + why if why else "ready")
                reason = why
            since = (since or time.time()) if why else None
            if why:
                if BLOCKED.exists() or time.time() - since > UNHEALTHY_WAIT:
                    sweep(github, repos)
                if offered:
                    withdraw(github, repos)
                    renewed.clear()
                    offered = False
                write_json(STATE, {"pid": os.getpid(), "phase": "waiting: " + why})
            else:
                rerun_owed(github)
                sweep_finished(github)
                offer(github, repos, renewed)
                offered = True
                write_json(STATE, {"pid": os.getpid(), "phase": "idle"})
                settings = read_json(CONFIG, {})
                found = list(waiting(github, repos, HOSTED if settings.get("hosted") else (),
                                     settings.get("skip", ())))
                order = settings.get("order", [])
                found.sort(key=lambda f: order.index(f[1].get("head_branch")) if f[1].get("head_branch") in order
                           else len(order))
                for repo, info, label, asked in found:
                    key = (repo, label, asked, info["id"])
                    no = refusal(info, owner, repo) or (None if require_approval(github, repo) else "approval setting")
                    if no and take_back(github, repo, info, owner, settings):
                        break
                    if no:
                        if key not in served:
                            say("refused", repo, info["id"], no)
                            served.add(key)
                        continue
                    if label.startswith(PREFIX) and asked and key in served:
                        continue
                    runs = ()
                    if not label.startswith(PREFIX):
                        if time.time() < cooling.get(key, 0) or not_taken(github, repo, info, owner, settings):
                            continue
                        runs, safe = takeable(github, repo, label, owner, settings)
                        if not safe:                 # GitHub could hand this runner a job it must not have
                            continue
                    with devlease.hold([devlease.SLOT], task=f"job in {repo}"):
                        served.add(key)
                        withdraw(github, repos)      # busy: others go straight to GitHub
                        renewed.clear()
                        offered = False
                        cooling[key] = time.time() + COOL_OFF     # stands if it fails or nothing comes
                        if serve(github, owner, repo, info, label, asked, install_runner(github), runs):
                            del cooling[key]
                    break
        except Exception as error:                   # one bad answer never ends the daemon
            say("error:", type(error).__name__, error)
            time.sleep(60)
        time.sleep(POLL)
    try:
        withdraw(github, repos)
    finally:
        write_json(STATE, {"phase": "off"})
        STOP_NOW.unlink(missing_ok=True)
        if not ON.exists():
            PLIST.unlink(missing_ok=True)            # nothing starts at the next login
        say("off")
    return 0


# ---------------------------------------------------------------- the commands

def loaded():
    return run("launchctl", "print", f"gui/{os.getuid()}/{LABEL}").returncode == 0


def alive(state):
    pid = state.get("pid")
    if not pid:
        return False
    return "mac_runner.py" in run("ps", "-o", "command=", "-p", str(pid)).stdout


def busy(state):
    return alive(state) and state.get("phase") == "running a job"


def write_plist():
    PLIST.parent.mkdir(parents=True, exist_ok=True)
    with open(PLIST, "wb") as out:
        plistlib.dump({"Label": LABEL, "ProgramArguments": [sys.executable, "-u", str(BIN / "mac_runner.py"), "daemon"],
                       "RunAtLoad": True, "KeepAlive": {"SuccessfulExit": False}, "ThrottleInterval": 30,
                       "Nice": 10, "LowPriorityIO": True,
                       "EnvironmentVariables": {"PATH": "/opt/homebrew/bin:/usr/bin:/bin:/usr/sbin:/sbin"},
                       "StandardOutPath": str(LOG), "StandardErrorPath": str(LOG)}, out)


def start_daemon():
    domain = f"gui/{os.getuid()}"
    if loaded():
        run("launchctl", "bootout", f"{domain}/{LABEL}")
        time.sleep(2)
    out = run("launchctl", "bootstrap", domain, str(PLIST))
    if out.returncode:
        raise RuntimeError("launchctl could not start it: " + out.stderr.strip())


def setup_from(args, last):
    """What `on` should do: the words given now, and for the rest what it did last time.
    `repos` is None when the owner never named any: every repository that opts in."""
    if args.reset:
        last = {}

    def pick(given, key, default):
        return last.get(key, default) if given is None else given

    named = args.repo or (last.get("repos") if last.get("named", True) else None)
    return {"named": bool(named), "repos": named or None,
            "hosted": pick(args.hosted, "hosted", False), "tests": pick(args.tests, "tests", False),
            "skip": pick(args.skip, "skip", []), "order": pick(args.first, "order", [])}


def described(config):
    """The remembered setup, in the lines `status` and `on` print."""
    repos = ", ".join(config.get("repos") or []) or "none yet"
    lines = [f"Repositories: {repos}" + ("" if config.get("named", True) else " (all that opt in)"),
             "Queued GitHub Mac jobs: " + ("taken here too" if config.get("hosted") else "left to GitHub"),
             "App tests (xcodebuild test): " + ("ALLOWED. A job may open an app on your screen, take focus, and play sound. "
                          "`mac-runner on --no-tests` stops that." if config.get("tests") else "not allowed")]
    if config.get("skip"):
        lines.append("Never takes: " + ", ".join(config["skip"]))
    if config.get("order"):
        lines.append("Branches served first: " + ", ".join(config["order"]))
    return lines


def needs_start(state, is_loaded):
    """A live background program is never restarted, so no job of its can be killed: it reads
    the setup on every pass and restarts itself between jobs when this file changes."""
    return not (is_loaded and alive(state))


def turn_on(args):
    last = read_json(CONFIG, {})
    setup = setup_from(args, last)
    github = GitHub()
    owner = github("GET", "/user")["login"]
    install_self()
    install_runner(github)
    wanted_repos = setup["repos"] or eligible_repositories(github, owner)
    repos = [r for r in current_names(github, wanted_repos)
             if r.split("/")[0] == owner and require_approval(github, r)]
    if not repos:
        print("No repository to take jobs from. Opt one in (`local: true` on reusable-apple-runner.yml), "
              "name one with --repo, or start over with --reset.")
        return 1
    config = {"owner": owner, **setup, "repos": repos}
    write_json(CONFIG, config)
    withdraw(github, [r for r in last.get("repos", []) if r not in repos])
    STOP_NOW.unlink(missing_ok=True)
    BLOCKED.unlink(missing_ok=True)                  # the owner has had a chance to allow it
    ON.touch()
    write_plist()
    if needs_start(read_json(STATE, {}), loaded()):
        start_daemon()
    why = unhealthy(measure())
    print("On.")
    for line in described(config):
        print("  " + line)
    print(f"Waiting for now: {why}." if why else "Ready for the next job.")
    return 0


def turn_off(args):
    config, state = read_json(CONFIG, {}), read_json(STATE, {})
    repos = config.get("repos", [])
    ON.unlink(missing_ok=True)
    if args.now:
        ROOT.mkdir(parents=True, exist_ok=True)
        STOP_NOW.touch()
    github = GitHub()
    withdraw(github, repos)
    print("Off. New jobs go to GitHub's Macs.")
    if busy(state):
        if args.now:
            print(f"Stopping {state.get('workflow')} in {state.get('repo')}; it will run again on GitHub.")
        else:
            print(f"Still running {state.get('workflow')} in {state.get('repo')} ({state.get('url')}).")
            print("It will finish here. `mac-runner off --now` stops it and sends it to GitHub.")
            return 0
    for _ in range(60):                              # the daemon notices within one poll
        if not alive(read_json(STATE, {})):
            break
        time.sleep(3)
    if alive(read_json(STATE, {})):
        print("A run routed here is still going; the background program leaves once it is safe.")
        return 0
    sweep(github, repos)
    rerun_refused(github)
    if not (read_json(CLAIMED, {}) or read_json(RERUN, {}) or read_json(REFUSED, {})):
        PLIST.unlink(missing_ok=True)
        if loaded():
            run("launchctl", "bootout", f"gui/{os.getuid()}/{LABEL}")
    withdraw(github, repos)
    STOP_NOW.unlink(missing_ok=True)
    return 0


def status(_args):
    config, state = read_json(CONFIG, {}), read_json(STATE, {})
    print("On" if ON.exists() else "Off")
    if ON.exists() and not alive(state):
        print("  Starting." if loaded() and time.time() - ON.stat().st_mtime < 60 else "  The background program is not running. Run `mac-runner on` again.")
    elif alive(state):
        print("  " + state.get("phase", "starting"))
        if state.get("url"):
            print(f"  {state.get('repo')}: {state.get('workflow')}  {state.get('url')}")
    print("  Mac: " + (unhealthy(measure()) or "has room for a job"))
    if BLOCKED.exists():
        print("  Blocked: " + BLOCKED.read_text().strip())
    for line in described(config):
        print("  " + line)
    if config:
        print("  `mac-runner on` keeps this setup; `mac-runner on --reset` forgets it.")
    if config.get("repos"):
        for repo, info in stranded(GitHub(), config["repos"]):
            print(f"  Queued for this Mac: {info.get('html_url')}")
    print(f"  Log: {LOG}")
    return 0


def main(argv=None):
    argv = sys.argv[1:] if argv is None else argv
    if argv[:1] == ["shim"]:
        return shim(argv[1], argv[2:])
    parser = argparse.ArgumentParser(prog="mac-runner", description=__doc__.split("\n")[0])
    sub = parser.add_subparsers(dest="command", required=True)
    on = sub.add_parser("on", help="take eligible jobs")
    on.add_argument("--reset", action="store_true", help="forget the last setup before applying these words")
    on.add_argument("--repo", action="append", help="owner/name (default: as last time, else all that opt in)")
    on.add_argument("--hosted", action=argparse.BooleanOptionalAction,
                    help="also take jobs already queued for GitHub's Macs (default: as last time)")
    on.add_argument("--tests", action=argparse.BooleanOptionalAction,
                    help="let jobs run tests, which open apps on your screen (default: as last time)")
    on.add_argument("--skip", action="append", help="a workflow name never to take")
    on.add_argument("--first", action="append", help="a branch to serve before others (repeatable, in order)")
    off = sub.add_parser("off", help="take no new job")
    off.add_argument("--now", action="store_true", help="also stop the running job and send it to GitHub")
    sub.add_parser("status")
    sub.add_parser("daemon")
    sub.add_parser("hook")
    args = parser.parse_args(argv)
    if args.command == "daemon":
        return daemon()
    if args.command == "hook":
        return hook()
    return {"on": turn_on, "off": turn_off, "status": status}[args.command](args)


if __name__ == "__main__":
    sys.exit(main())
