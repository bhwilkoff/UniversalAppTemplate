#!/usr/bin/env python3
"""One GitHub issue for the runs that are failing now.

The owner, December 24, 2026, approved this so failure email can be turned off. The retry sweep
runs it after each sweep. A run is listed when:

  * a step of ours failed (a real failure), or
  * GitHub never started it and it has now failed twice.

and it still matters: the same workflow has not succeeded since (on the same branch, for a push
or pull request), and a push or pull request is on the default branch, a tag, or a branch with
an open pull request. A fork's runs are never listed.

The issue is opened once, edited in place while anything is failing, and closed when nothing
is. Only opening it notifies anyone. It names workflows, branches, and run links, never a log
line: the repository may be public.

Env:
  GH_TOKEN           auth for gh
  GITHUB_REPOSITORY  owner/name
  ISSUE_DAYS         how far back a failure still counts (default 14)
  DRY_RUN            set to 1 to print the list and change nothing

    python3 tools/report_failures.py
"""
from __future__ import annotations

import json
import os
import re
import sys
from datetime import datetime, timedelta, timezone
from urllib.parse import quote

import retry_infra_failures as sweep

TITLE = "CI: a run is failing"
DAYS = int(os.environ.get("ISSUE_DAYS", "14"))
DRY_RUN = os.environ.get("DRY_RUN", "") not in ("", "0", "false")
BRANCHED = ("push", "pull_request")


def waiting(repo: str, run: dict) -> bool:
    """True when someone is still waiting on this branch: it has an open pull request, or it is a tag.

    A branch with neither is work in progress or left over, and whoever pushed it watches it.
    """
    branch = run.get("head_branch") or ""
    owner = repo.split("/")[0]
    if sweep.gh_json("api", f"repos/{repo}/pulls?state=open&per_page=1&head={quote(owner)}:{quote(branch)}"):
        return True
    try:
        sweep.gh_json("api", f"repos/{repo}/git/ref/tags/{quote(branch, safe='')}")
    except RuntimeError as exc:
        if "404" not in str(exc):
            raise
        return False
    return True


def failed_runs(repo: str, since: datetime) -> list[dict]:
    """Every failed run since then. The API stops at 1,000 results."""
    runs = []
    for page in range(1, 11):
        rows = sweep.gh_json("api", f"repos/{repo}/actions/runs?status=failure&created=%3E%3D{since:%Y-%m-%d}"
                                    f"&per_page=100&page={page}")["workflow_runs"]
        runs += rows
        if len(rows) < 100:
            break
    return runs


def failing(repo: str) -> list[tuple[dict, str]]:
    """(run, what happened) for the newest failed run of each workflow and branch that still counts."""
    main = sweep.gh_json("api", f"repos/{repo}")["default_branch"]
    cutoff = datetime.now(timezone.utc) - timedelta(days=DAYS)
    runs = failed_runs(repo, cutoff)
    seen, found = set(), []
    for run in sorted(runs, key=lambda r: r["created_at"], reverse=True):
        if sweep.parse_ts(run["created_at"]) < cutoff:
            continue
        if ((run.get("head_repository") or {}).get("full_name") or repo) != repo:
            continue
        branched = run.get("event") in BRANCHED
        key = (run["workflow_id"], run.get("head_branch") if branched else "")
        if key in seen:
            continue
        seen.add(key)
        if branched and run.get("head_branch") != main and not waiting(repo, run):
            continue
        if sweep.healed_since(repo, run):
            continue
        if sweep.never_ran_our_code(repo, run["id"]):
            tries = run.get("run_attempt", 1)
            if tries < 2:
                seen.discard(key)   # no verdict yet: an older failure of this one still counts
                continue
            found.append((run, f"never started, {tries} tries"))
        else:
            found.append((run, "failed"))
    return found


def cell(text: str) -> str:
    """A name as inert table text: no mention, link, or extra column."""
    return "`" + re.sub(r"[`|\r\n]", " ", text or "") + "`"


def body(found: list[tuple[dict, str]]) -> str:
    lines = ["| Workflow | Branch | What happened | Run |", "|---|---|---|---|"]
    for run, what in sorted(found, key=lambda f: (f[0]["name"], f[0].get("head_branch") or "")):
        lines.append(f"| {cell(run['name'])} | {cell(run.get('head_branch'))} | {what} | "
                     f"[#{run['run_number']}]({run['html_url']}) |")
    lines += ["", f"_The retry sweep keeps this current and closes it when none of these is failing. "
                  f"Failures older than {DAYS} days drop off._"]
    return "\n".join(lines)


def rerunning(repo: str, text: str) -> bool:
    """True when a run the issue lists is being tried again, so it is too soon to close."""
    for run_id in re.findall(r"/actions/runs/(\d+)", text or ""):
        try:
            run = sweep.gh_json("api", f"repos/{repo}/actions/runs/{run_id}")
        except RuntimeError as exc:
            if "404" in str(exc):
                continue
            raise
        if run.get("status") != "completed":
            return True
    return False


def open_issues() -> list[dict]:
    """The open issues with this title, oldest first. Listed, not searched: search lags."""
    rows = sweep.gh_json("issue", "list", "--state", "open", "--limit", "200",
                         "--json", "number,title,body") or []
    return sorted((r for r in rows if r["title"] == TITLE), key=lambda r: r["number"])


def main() -> int:
    repo = sweep.repo_slug()
    found = failing(repo)
    text = body(found) if found else ""
    print(f"{len(found)} failing run(s) in {repo}.")
    for run, what in found:
        print(f"  {run['name']} #{run['run_number']} on {run.get('head_branch')}: {what}")
    if DRY_RUN:
        return 0

    issues = open_issues()
    for extra in issues[1:]:   # two sweeps opened one each
        sweep.gh("issue", "close", str(extra["number"]), "--comment", f"Same as #{issues[0]['number']}.")
    issue = issues[0] if issues else None

    if found and not issue:
        sweep.gh("issue", "create", "--title", TITLE, "--body", text)
        print("opened the issue")
    elif found and issue["body"].replace("\r\n", "\n").strip() != text.strip():
        sweep.gh("issue", "edit", str(issue["number"]), "--body", text)
        print(f"updated #{issue['number']}")
    elif not found and issue:
        if rerunning(repo, issue["body"]):
            print(f"left #{issue['number']} open: a listed run is being tried again")
        else:
            sweep.gh("issue", "close", str(issue["number"]), "--comment", "Nothing listed here is failing now.")
            print(f"closed #{issue['number']}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
