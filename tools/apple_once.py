#!/usr/bin/env python3
"""Does this run need a Mac? Apple jobs build a change once: on its pull request.

A push to the default branch skips them only when the commit is what merging a pull
request made, and this same workflow passed on that pull request's last commit.
Everything else builds: a direct push, a dispatch, a pull request, a check that failed
or was still running, and any question GitHub does not answer (fail open).
The owner, December 22, 2026: "Once per change".

Run by .github/workflows/reusable-apple-once.yml. Writes build=true|false.
"""
import json
import os
import subprocess


def gh_api(path):
    out = subprocess.run(["gh", "api", path], check=True, capture_output=True, text=True, timeout=60)
    return json.loads(out.stdout)


def decide(env, api=gh_api):
    """Return (build, why)."""
    try:
        branch = env["DEFAULT_BRANCH"]
        if env["EVENT"] != "push" or env["REF"] != f"refs/heads/{branch}":
            return True, f"not a push to {branch}"
        repo, sha = env["GITHUB_REPOSITORY"], env["SHA"]
        merged = [p for p in api(f"repos/{repo}/commits/{sha}/pulls")
                  if p.get("merged_at") and p.get("merge_commit_sha") == sha and p["base"]["ref"] == branch]
        if not merged:
            return True, "no merged pull request made this commit"
        pr = merged[0]
        # owner/repo/.github/workflows/x.yml@ref -> .github/workflows/x.yml
        workflow = env["WORKFLOW_REF"].split("@")[0].split("/", 2)[2]
        runs = api(f"repos/{repo}/actions/runs?head_sha={pr['head']['sha']}&event=pull_request&per_page=100")
        mine = [r for r in runs["workflow_runs"] if r["path"].split("@")[0] == workflow]
        if not mine:
            return True, f"{workflow} did not run on pull request #{pr['number']}"
        latest = max(mine, key=lambda r: r["id"])
        if latest["conclusion"] != "success":
            return True, f"{workflow} on pull request #{pr['number']} is {latest['conclusion'] or 'unfinished'}"
        return False, f"checked on pull request #{pr['number']}: {latest['html_url']}"
    except Exception as e:  # any surprise means build
        return True, f"could not tell ({type(e).__name__}: {e})"


def main():
    build, why = decide(os.environ)
    print(f"{'Build' if build else 'Skip the Mac jobs'}: {why}")
    with open(os.environ["GITHUB_OUTPUT"], "a") as f:
        f.write(f"build={'true' if build else 'false'}\n")


if __name__ == "__main__":
    main()
