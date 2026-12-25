#!/usr/bin/env python3
"""Merge a pull request only when its checks have finished and passed and nobody holds it.

`gh pr merge` asks neither on a repository without branch protection, so a session that chained it
after a failed check merged anyway. merge_guard.py sends every merge here. Reads through REST with
the signed-in `gh`, then squash-merges the exact commit it read. Nothing merges onto a red base: while
a workflow's last run on the base branch failed, only a pull request that passes that workflow may
merge, or one let through by name with --fixes for a workflow that runs only after a merge.
"""
import argparse
import datetime as dt
import json
import re
import subprocess
import sys
from urllib.parse import quote

PASSED = {"success", "neutral", "skipped"}
SETTLE = 120    # seconds a new head may take to start its workflows
INSIDERS = {"OWNER", "MEMBER", "COLLABORATOR"}
RED = {"failure", "timed_out", "startup_failure"}
HARNESS = {"Set up job", "Complete job"}     # steps GitHub adds itself
RERUN_DAYS = 30                              # GitHub cannot run an older run again


def gh(path, *args):
    r = subprocess.run(["gh", "api", path, *args], capture_output=True, text=True, timeout=30, stdin=subprocess.DEVNULL)
    if r.returncode:
        raise RuntimeError((r.stderr or r.stdout).strip()[:300])
    return json.loads(r.stdout or "null")


def pages(path, key=None):
    out, page = [], 1
    while True:
        got = gh(f"{path}{'&' if '?' in path else '?'}per_page=100&page={page}")
        rows = got[key] if key else got
        out += rows
        if len(rows) < 100:
            return out
        page += 1


def this_repository():
    r = subprocess.run(["git", "config", "--get", "remote.origin.url"], capture_output=True, text=True, timeout=5)
    m = re.search(r"github\.com[:/]([^/\s]+/[^/\s]+?)(?:\.git)?/?$", r.stdout.strip())
    if not m:
        raise RuntimeError("name the repository with -R owner/name")
    return m[1]


def held(comments):
    """The reason of a hold that stands, or None. The latest "Held" or "Released" from an insider decides."""
    reason = None
    for c in comments:
        body = (c.get("body") or "").strip()
        if c.get("author_association") in INSIDERS and re.match(r"(Held|Released)\b", body):
            reason = body.split("\n")[0][:200] if body.startswith("Held") else None
    return reason


def ran_a_step(repo, run):
    """False for a run GitHub never started: nothing of ours ran, so it says nothing about the code."""
    if run.get("conclusion") == "startup_failure":      # the workflow file itself could not be run
        return True
    jobs = gh(f"repos/{repo}/actions/runs/{run['id']}/jobs?per_page=100")["jobs"]
    return any(s.get("name") not in HARNESS and s.get("conclusion") not in (None, "skipped")
               for j in jobs for s in j.get("steps") or [])


def files_on(repo, branch):
    try:
        return {f["path"] for f in gh(f"repos/{repo}/contents/.github/workflows?ref={quote(branch, safe='')}")}
    except RuntimeError as err:
        if "404" not in str(err):
            raise
        return set()


def passed_since(repo, flow, branch, when):
    """A run of this workflow on the branch, however it was started, has succeeded since."""
    runs = gh(f"repos/{repo}/actions/workflows/{flow}/runs?branch={quote(branch, safe='')}&status=success&per_page=20")
    return any((r.get("created_at") or "") > when and not str(r.get("event")).startswith("pull_request")
               for r in runs["workflow_runs"])


def red_on(repo, branch, now):
    """The runs that leave the branch red: per workflow that is on the branch and turned on, the newest
    push run that says anything, unless a later run passed."""
    oldest = (now - dt.timedelta(days=RERUN_DAYS)).strftime("%Y-%m-%dT%H:%M:%SZ")
    runs = [r for r in gh(f"repos/{repo}/actions/runs?branch={quote(branch, safe='')}&event=push&per_page=100")
            ["workflow_runs"] if (r.get("created_at") or "") >= oldest]
    if not runs:
        return []
    there = files_on(repo, branch)                  # GitHub still calls a deleted workflow active
    active = {w["id"]: w["name"] for w in pages(f"repos/{repo}/actions/workflows", "workflows")
              if w.get("state") == "active" and w.get("path") in there}
    decided, red = set(), []
    for run in sorted(runs, key=lambda r: r["created_at"], reverse=True):
        flow, result = run.get("workflow_id"), run.get("conclusion")
        if flow not in active or flow in decided or run.get("status") != "completed":
            continue
        if result == "success" or (result in RED and ran_a_step(repo, run)):
            decided.add(flow)
            if result in RED and not passed_since(repo, flow, branch, run["created_at"]):
                red.append({"workflow_id": flow, "name": active[flow], "url": run.get("html_url")})
    return sorted(red, key=lambda r: r["name"])


def waiting(repo, pr, now, fixes=()):
    """Why the pull request may not merge yet, or None."""
    sha = pr["head"]["sha"]
    hold = held(pages(f"repos/{repo}/issues/{pr['number']}/comments"))
    if hold:
        return f"it is held: {hold}"
    checks = pages(f"repos/{repo}/commits/{sha}/check-runs?filter=latest", "check_runs")
    statuses = gh(f"repos/{repo}/commits/{sha}/status").get("statuses") or []
    latest = {}
    for run in pages(f"repos/{repo}/actions/runs?head_sha={sha}", "workflow_runs"):
        key = (run.get("workflow_id"), run.get("event"))
        if key not in latest or run.get("run_number", 0) > latest[key].get("run_number", 0):
            latest[key] = run
    seen = ([(c["name"], c.get("status") == "completed", c.get("conclusion")) for c in checks]
            + [(r.get("name") or "workflow", r.get("status") == "completed", r.get("conclusion")) for r in latest.values()]
            + [(s["context"], s["state"] != "pending", s["state"]) for s in statuses])
    failed = sorted({n for n, done, result in seen if done and result not in PASSED})
    if failed:
        return f"checks failed: {', '.join(failed)}. Read them, fix, and push; re-run one that never got a runner"
    running = sorted({n for n, done, _ in seen if not done})
    if running:
        return f"checks are still running: {', '.join(running)}"
    if not seen and gh(f"repos/{repo}/actions/workflows?per_page=1").get("total_count"):
        pushed = dt.datetime.fromisoformat(pr["updated_at"].replace("Z", "+00:00"))
        if (now - pushed).total_seconds() < SETTLE:
            return "no check has started yet. Try again in two minutes"
    passed = {r.get("workflow_id") for r in latest.values() if r.get("conclusion") == "success"}
    base = pr["base"]["ref"]
    blocking = []
    for run in red_on(repo, base, now):
        if run["workflow_id"] in passed:
            continue
        if run["name"] in fixes:
            print(f"Letting through the red {run['name']} on {base}, named with --fixes: {run['url']}")
            continue
        blocking.append(run)
    if blocking:
        return (f"{base} is red: {', '.join(r['name'] for r in blocking)} ({', '.join(r['url'] for r in blocking)}). "
                "Fix that first; a pull request that passes the same workflow may merge. If this one fixes a "
                f'workflow no pull request runs, merge it with --fixes "{blocking[0]["name"]}"')
    return None


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("number", type=int)
    ap.add_argument("-R", "--repo")
    ap.add_argument("--delete-branch", action="store_true")
    ap.add_argument("--fixes", action="append", default=[], metavar="WORKFLOW",
                    help="this pull request fixes a red workflow that cannot show it here, because it runs only "
                         "after a merge, on a schedule, or by hand; repeat for more")
    a = ap.parse_args(argv)
    try:
        repo = a.repo or this_repository()
        pr = gh(f"repos/{repo}/pulls/{a.number}")
        if pr["state"] != "open" or pr.get("draft"):
            why = "it is a draft" if pr["state"] == "open" else "it is not open"
        else:
            why = waiting(repo, pr, dt.datetime.now(dt.timezone.utc), a.fixes)
        if why:
            print(f"Not merged: {repo}#{a.number}: {why}.")
            return 1
        gh(f"repos/{repo}/pulls/{a.number}/merge", "-X", "PUT", "-f", "merge_method=squash",
           "-f", f"sha={pr['head']['sha']}")
        print(f"Merged {repo}#{a.number} at {pr['head']['sha'][:8]}.")
        head = pr["head"]
        if a.delete_branch and (head.get("repo") or {}).get("full_name") == repo:
            gh(f"repos/{repo}/git/refs/heads/{head['ref']}", "-X", "DELETE")
            print(f"Deleted the branch {head['ref']}.")
        return 0
    except (RuntimeError, OSError, subprocess.TimeoutExpired, KeyError, ValueError) as err:
        print(f"Not done: {err}")
        return 1


if __name__ == "__main__":
    sys.exit(main())
