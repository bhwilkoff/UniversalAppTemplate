#!/usr/bin/env python3
"""Wait for GitHub without a model: merge a pull request when its checks pass, or quote the failure.

  python3 land.py 12 [-R owner/name] [--no-merge] [--fixes WORKFLOW] [--delete-branch] [--minutes 90]
  python3 land.py --run 123456 [-R owner/name]

Reads the head commit's checks once a minute and prints nothing until the end, then at most 60
lines. Run it in the background: the session is woken once. Exit 0 merged or green, 1 red, held,
or refused, 75 out of time (a line starting "pending:" says what had not finished).
"""
from __future__ import annotations

import argparse
import contextlib
import io
import os
import re
import subprocess
import sys
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import merge  # noqa: E402

POLL = float(os.environ.get("FLEET_LAND_POLL") or 60)
MOST_LINES, MOST_JOBS, AROUND = 60, 3, 15
ERROR = re.compile(r"##\[error\]|\bTraceback\b|\b[A-Z]\w*Error\b|\berror(\[\w+\])?:|\bFAIL(ED)?\b|^E\s", re.M)
STAMP = re.compile(r"^\ufeff?\d{4}-\d\d-\d\dT[\d:.]+Z ", re.M)


def log_of(repo: str, job: int) -> str:
    r = subprocess.run(["gh", "api", f"repos/{repo}/actions/jobs/{job}/logs"], capture_output=True, text=True,
                       errors="replace", timeout=60, stdin=subprocess.DEVNULL)
    return STAMP.sub("", r.stdout) if r.returncode == 0 else ""


def first_error(log: str) -> list[str]:
    lines = log.splitlines()
    at = next((i for i, line in enumerate(lines) if ERROR.search(line)), None)
    if at is None:
        return lines[-AROUND:]
    start = max(at - AROUND // 2, 0)
    return [line[:200] for line in lines[start:start + AROUND]]


def report(repo: str, jobs: list[dict]) -> list[str]:
    """For each failed job: the job, the step, its address, and the first error with lines around it."""
    out = []
    for job in jobs[:MOST_JOBS]:
        step = next((s.get("name") for s in job.get("steps") or [] if s.get("conclusion") == "failure"), "?")
        out.append(f"RED {job.get('name')}, step \"{step}\": {job.get('html_url')}")
        out += ["    " + line for line in first_error(log_of(repo, job["id"]))]
    if len(jobs) > MOST_JOBS:
        out.append(f"and {len(jobs) - MOST_JOBS} more failed job(s).")
    return out


def checks(repo: str, sha: str):
    """(unfinished names, failed (name, job or None, url), how many there are)."""
    runs = merge.pages(f"repos/{repo}/commits/{sha}/check-runs?filter=latest", "check_runs")
    statuses = merge.gh(f"repos/{repo}/commits/{sha}/status").get("statuses") or []
    workflows = {}
    for run in merge.pages(f"repos/{repo}/actions/runs?head_sha={sha}", "workflow_runs"):
        key = (run.get("workflow_id"), run.get("event"))
        if key not in workflows or run.get("run_number", 0) > workflows[key].get("run_number", 0):
            workflows[key] = run
    waiting = [c["name"] for c in runs if c.get("status") != "completed"]
    waiting += [r.get("name") or "workflow" for r in workflows.values() if r.get("status") != "completed"]
    waiting += [s["context"] for s in statuses if s["state"] == "pending"]
    failed = [(c["name"], c["id"] if (c.get("app") or {}).get("slug") == "github-actions" else None, c.get("html_url"))
              for c in runs if c.get("status") == "completed" and c.get("conclusion") not in merge.PASSED]
    failed += [(s["context"], None, s.get("target_url")) for s in statuses if s["state"] not in ("pending", "success")]
    for r in workflows.values():            # a workflow that failed before it made any check run
        if r.get("status") == "completed" and r.get("conclusion") not in merge.PASSED and not failed:
            failed.append((r.get("name") or "workflow", None, r.get("html_url")))
    return sorted(set(waiting)), failed, len(runs) + len(statuses) + len(workflows)


def red(repo: str, failed: list) -> list[str]:
    jobs, rest = [], []
    for name, job, url in failed:
        if job:
            jobs.append(merge.gh(f"repos/{repo}/actions/jobs/{job}"))
        else:
            rest.append(f"RED {name}: {url}")
    return report(repo, jobs) + rest


def young(pr: dict) -> bool:
    pushed = merge.dt.datetime.fromisoformat(pr["updated_at"].replace("Z", "+00:00"))
    return (merge.dt.datetime.now(merge.dt.timezone.utc) - pushed).total_seconds() < merge.SETTLE


def merge_it(a, repo: str) -> tuple[int, str]:
    args = [str(a.number), "-R", repo, *(["--delete-branch"] if a.delete_branch else [])]
    for name in a.fixes:
        args += ["--fixes", name]
    said = io.StringIO()
    with contextlib.redirect_stdout(said):
        code = merge.main(args)
    return code, said.getvalue().strip()


def pull(a, repo: str, deadline: float) -> tuple[int, list[str]]:
    waiting, trouble = ["the checks to start"], ""
    while True:
        try:
            pr = merge.gh(f"repos/{repo}/pulls/{a.number}")
            if pr.get("state") != "open":
                return 1, [f"{repo}#{a.number} is {'merged already' if pr.get('merged') else 'closed'}."]
            sha = pr["head"]["sha"]
            waiting, failed, count = checks(repo, sha)
            if not count and young(pr):
                waiting = ["the checks to start"]
            if not waiting and merge.gh(f"repos/{repo}/pulls/{a.number}")["head"]["sha"] == sha:
                if failed:
                    return 1, red(repo, failed)
                if a.no_merge:
                    return 0, [f"Green: {repo}#{a.number} at {sha[:8]}, not merged."]
                code, said = merge_it(a, repo)
                if code == 0 or not re.search(r"still running|no check has started", said):
                    return code, said.splitlines()
                waiting = [said]
            trouble = ""
        except (RuntimeError, OSError, subprocess.TimeoutExpired, KeyError, ValueError) as err:
            trouble = f" (GitHub last answered: {str(err)[:150]})"
        if time.monotonic() >= deadline:
            return 75, [f"pending: {repo}#{a.number}, not finished: {', '.join(waiting)[:300]}{trouble}. "
                        f"Run land.py {a.number} -R {repo} again."]
        time.sleep(POLL)


def one_run(run_id: int, repo: str, deadline: float) -> tuple[int, list[str]]:
    status = "unknown"
    while True:
        try:
            run = merge.gh(f"repos/{repo}/actions/runs/{run_id}")
            status = run.get("status")
            if status == "completed":
                if run.get("conclusion") in merge.PASSED:
                    return 0, [f"Green: {run.get('name')} run {run_id}."]
                jobs = merge.gh(f"repos/{repo}/actions/runs/{run_id}/jobs?per_page=100")["jobs"]
                failed = [j for j in jobs if j.get("conclusion") not in (None, "success", "skipped", "neutral")]
                return 1, report(repo, failed) or [f"RED {run.get('name')}: {run.get('html_url')}"]
        except (RuntimeError, OSError, subprocess.TimeoutExpired, KeyError, ValueError) as err:
            status = f"unknown, {str(err)[:150]}"
        if time.monotonic() >= deadline:
            return 75, [f"pending: run {run_id} in {repo} is {status}. Run land.py --run {run_id} -R {repo} again."]
        time.sleep(POLL)


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("number", type=int, nargs="?")
    ap.add_argument("--run", type=int)
    ap.add_argument("-R", "--repo")
    ap.add_argument("--no-merge", action="store_true")
    ap.add_argument("--fixes", action="append", default=[])
    ap.add_argument("--delete-branch", action="store_true")
    ap.add_argument("--minutes", type=float, default=90)
    a = ap.parse_args(argv)
    if (a.number is None) == (a.run is None):
        ap.error("name a pull request or --run <id>")
    try:
        repo = a.repo or merge.this_repository()
    except RuntimeError as err:
        print(f"Not done: {err}")
        return 1
    deadline = time.monotonic() + a.minutes * 60
    code, lines = one_run(a.run, repo, deadline) if a.run else pull(a, repo, deadline)
    if len(lines) > MOST_LINES:
        lines = lines[:MOST_LINES - 1] + ["(cut)"]
    print("\n".join(lines))
    return code


if __name__ == "__main__":
    sys.exit(main())
