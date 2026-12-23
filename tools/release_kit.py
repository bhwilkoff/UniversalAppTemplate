#!/usr/bin/env python3
"""Move `v1`, the tag other people's fleets and new copies follow.

`v1` moves to a template commit only after the owner's own fleet has run it for a day
without a failure, and the template's checks passed on it. It only moves forward.

    python3 tools/release_kit.py             # the template's v1 (release-kit.yml runs this)
    python3 tools/release_kit.py --skills    # the skills repository's v1 follows the template's
    python3 tools/release_kit.py --dry-run   # says what would move

It reads public data with `gh` and writes one tag ref. Finding nothing to release is
not a failure; a read or write GitHub refused is.
"""
import argparse
import datetime as dt
import json
import re
import subprocess
import sys

TEMPLATE = "bhwilkoff/UniversalAppTemplate"
SKILLS = "bhwilkoff/universal-app-skills"
FLEET = "bhwilkoff/HumanShapedFleet"
# The owner's fleet keeps its digest and sync plan in two files.
FLEET_WORKFLOWS = ("collect.yml", "digest.yml", "template-sync.yml")
TAG = "v1"
SOAK = dt.timedelta(hours=24)
FAILED = {"failure", "timed_out", "startup_failure"}
PASSED = {"success", "neutral", "skipped"}
OWN_JOB = "release-kit"


def gh(path, *args):
    r = subprocess.run(["gh", "api", path, *args], capture_output=True, text=True, timeout=60)
    if r.returncode:
        raise RuntimeError(f"{path}: {(r.stderr or r.stdout).strip()[:200]}")
    return json.loads(r.stdout or "null")


def kit_sha(run):
    """The template commit a fleet run used, or None."""
    for used in run.get("referenced_workflows") or []:
        if used.get("path", "").lower().startswith(f"{TEMPLATE}/.github/workflows/reusable-fleet".lower()):
            return used.get("sha")
    return None


def ran_at(run):
    """When this attempt started: a re-run of an old run takes today's code."""
    return run.get("run_started_at") or run["created_at"]


def proven(runs, now):
    """The newest commit a fleet ran successfully a day ago or more, with no failure since."""
    done = sorted((r for r in runs if r.get("status") == "completed"), key=ran_at, reverse=True)
    broke = {kit_sha(r) for r in done if r.get("conclusion") in FAILED}
    for run in done:
        if run.get("conclusion") in FAILED:
            return None
        sha = kit_sha(run)
        age = now - dt.datetime.fromisoformat(ran_at(run).replace("Z", "+00:00"))
        if run.get("conclusion") == "success" and sha and sha not in broke and age >= SOAK:
            return sha
    return None


def checks_passed(sha):
    runs = gh(f"repos/{TEMPLATE}/commits/{sha}/check-runs?filter=latest&per_page=100")["check_runs"]
    seen = [c for c in runs if c["name"] != OWN_JOB]
    return bool(seen) and all(c["status"] == "completed" and c["conclusion"] in PASSED for c in seen)


def tagged(repo):
    return gh(f"repos/{repo}/git/ref/tags/{TAG}")["object"]["sha"]


def forward(repo, sha):
    return gh(f"repos/{repo}/compare/{tagged(repo)}...{sha}")["status"] == "ahead"


def template_candidate(now):
    runs = []
    for name in FLEET_WORKFLOWS:
        runs += gh(f"repos/{FLEET}/actions/workflows/{name}/runs?per_page=100")["workflow_runs"]
    sha = proven(runs, now)
    if not sha:
        return None, "the owner's fleet has no run a day old without a failure since"
    if not checks_passed(sha):
        return None, f"the template's checks did not all pass on {sha[:9]}"
    return sha, None


def skills_candidate():
    """The newest skills commit built from the template's released commit or an earlier one."""
    released = tagged(TEMPLATE)
    for c in gh(f"repos/{SKILLS}/commits?sha=main&per_page=100"):
        built = re.match(r"Sync from UniversalAppTemplate ([0-9a-f]{7,40})", c["commit"]["message"])
        if built and gh(f"repos/{TEMPLATE}/compare/{built[1]}...{released}")["status"] in ("ahead", "identical"):
            return c["sha"], None
    return None, f"no skills commit was built from the template at or before {released[:9]}"


def main(argv=None, now=None):
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("--skills", action="store_true")
    ap.add_argument("--dry-run", action="store_true")
    a = ap.parse_args(argv)
    repo = SKILLS if a.skills else TEMPLATE
    try:
        sha, why = skills_candidate() if a.skills else template_candidate(now or dt.datetime.now(dt.timezone.utc))
        if sha and not forward(repo, sha):
            sha, why = None, f"{sha[:9]} is not ahead of {TAG}"
        if not sha:
            print(f"{repo} {TAG} stays: {why}.")
            return 0
        if not a.dry_run:
            gh(f"repos/{repo}/git/refs/tags/{TAG}", "-X", "PATCH", "-f", f"sha={sha}", "-F", "force=true")
        print(f"{repo} {TAG} {'would move' if a.dry_run else 'moved'} to {sha[:9]}.")
        return 0
    except (RuntimeError, OSError, subprocess.TimeoutExpired, KeyError, ValueError) as err:
        print(f"Not released: {err}")
        return 1


if __name__ == "__main__":
    sys.exit(main())
