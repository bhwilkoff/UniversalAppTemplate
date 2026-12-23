#!/usr/bin/env python3
"""Merge a pull request only when its checks have finished and passed and nobody holds it.

`gh pr merge` asks neither on a repository without branch protection, so a session that chained it
after a failed check merged anyway. merge_guard.py sends every merge here. Reads through REST with
the signed-in `gh`, then squash-merges the exact commit it read.
"""
import argparse
import datetime as dt
import json
import re
import subprocess
import sys

PASSED = {"success", "neutral", "skipped"}
SETTLE = 120    # seconds a new head may take to start its workflows
INSIDERS = {"OWNER", "MEMBER", "COLLABORATOR"}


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


def waiting(repo, pr, now):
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
    return None


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("number", type=int)
    ap.add_argument("-R", "--repo")
    ap.add_argument("--delete-branch", action="store_true")
    a = ap.parse_args(argv)
    try:
        repo = a.repo or this_repository()
        pr = gh(f"repos/{repo}/pulls/{a.number}")
        if pr["state"] != "open" or pr.get("draft"):
            why = "it is a draft" if pr["state"] == "open" else "it is not open"
        else:
            why = waiting(repo, pr, dt.datetime.now(dt.timezone.utc))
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
