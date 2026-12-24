#!/usr/bin/env python3
"""One issue names what is failing now, and closes when nothing is.

    python3 tools/test_report_failures.py

Each case hands main() a made-up GitHub and looks at what it asked for.
"""
import contextlib
import io
import os
import unittest
from datetime import datetime, timedelta, timezone
from unittest import mock

import report_failures as F
import retry_infra_failures as R

REAL = [{"conclusion": "failure", "steps": [{"name": "Set up job", "conclusion": "success"},
                                            {"name": "Build", "conclusion": "failure"}]}]
NEVER = [{"conclusion": "failure", "steps": []}]


def run(**over):
    then = (datetime.now(timezone.utc) - timedelta(hours=2)).strftime("%Y-%m-%dT%H:%M:%SZ")
    base = {"id": 1, "name": "Tests", "run_number": 7, "html_url": "https://x/actions/runs/1",
            "workflow_id": 9, "run_attempt": 1, "event": "push", "head_branch": "main",
            "created_at": then, "status": "completed"}
    return {**base, **over}


def report(failed, jobs=REAL, passed=(), issues=(), pulls=(), listed=None):
    """Run the report; return (the gh writes, what was printed)."""
    wrote = []

    def gh(*args):
        wrote.append(args)
        return ""

    def gh_json(*args):
        path = args[-1]
        if args[0] == "issue":
            return list(issues)
        if path == "repos/o/r":
            return {"default_branch": "main"}
        if "?status=failure" in path:
            page = int(path.rsplit("=", 1)[1])
            return {"workflow_runs": list(failed)[(page - 1) * 100:page * 100]}
        if "?status=success" in path:
            return {"workflow_runs": list(passed)}
        if "/jobs?" in path:   # jobs: one list for every run, or a list per run id
            return {"jobs": jobs[int(path.split("/runs/")[1].split("/")[0])] if isinstance(jobs, dict) else jobs}
        if "/pulls?" in path:
            return [{"number": n} for n in pulls]
        if "/git/ref/tags/" in path:
            if path.endswith("/v1"):
                return {}
            raise RuntimeError("gh api failed: Not Found (HTTP 404)")
        return listed

    out = io.StringIO()
    with mock.patch.object(R, "gh", gh), mock.patch.object(R, "gh_json", gh_json), \
            mock.patch.object(F, "DRY_RUN", False), \
            mock.patch.dict(os.environ, {"GITHUB_REPOSITORY": "o/r"}), \
            contextlib.redirect_stdout(out):
        F.main()
    return wrote, out.getvalue()


def issue(number=3, body="old"):
    return {"number": number, "title": F.TITLE, "body": body}


class Report(unittest.TestCase):
    # MEASURES (function): the owner hears of a failure in our own code at the first try
    # IF RED (3): fix the report; with failure email off, nobody would be told
    # SEEN RED: tools/report_failures.py: `found.append((run, "failed"))` -> `pass`
    def test_a_real_failure_opens_the_issue(self):
        wrote, _ = report([run()])
        self.assertEqual([w[:2] for w in wrote], [("issue", "create")])
        self.assertIn("| `Tests` | `main` | failed |", wrote[0][-1])

    # MEASURES (function): a run GitHub did not start is listed only after it has failed twice
    # IF RED (2): fix the count; every dropped Mac would open an issue, or none would
    # SEEN RED: tools/report_failures.py: `if tries < 2:` -> `if tries < 1:`
    def test_a_never_started_run_is_listed_from_its_second_try(self):
        self.assertEqual(report([run()], NEVER)[0], [])
        wrote, _ = report([run(run_attempt=2)], NEVER)
        self.assertIn("never started, 2 tries", wrote[0][-1])

    # MEASURES (function): a newer run still being retried does not hide an older real failure
    # IF RED (3): fix the order of the checks; the issue would close over a broken build
    # SEEN RED: tools/report_failures.py: `seen.discard(key)` -> `pass`
    def test_an_untried_run_does_not_hide_an_older_failure(self):
        newer = run(id=2, created_at="2999-01-01T00:00:00Z")
        wrote, _ = report([newer, run()], {2: NEVER, 1: REAL})
        self.assertIn("| failed |", wrote[0][-1])

    # MEASURES (function): a failure past the first hundred is still listed
    # IF RED (2): fix the paging; a busy week would close the issue over a broken build
    # SEEN RED: tools/report_failures.py: `if len(rows) < 100:` -> `if True:`
    def test_every_page_of_failures_is_read(self):
        noise = [run(id=n, head_branch="old") for n in range(2, 102)]
        wrote, _ = report(noise + [run()])
        self.assertIn("| `main` | failed |", wrote[0][-1])

    # MEASURES (function): a failure that has since passed is not reported
    # IF RED (2): fix the healed check; the issue would never clear
    # SEEN RED: tools/report_failures.py: `if sweep.healed_since(repo, run):` -> `if False:`
    def test_a_later_success_closes_the_issue(self):
        later = run(id=2, created_at="2999-01-01T00:00:00Z")
        wrote, _ = report([run()], passed=[later], issues=[issue()])
        self.assertEqual([w[:3] for w in wrote], [("issue", "close", "3")])

    # MEASURES (function): a failure on a merged or left-over branch is not reported
    # IF RED (2): fix the branch check; the issue would fill with work nobody is waiting on
    # SEEN RED: tools/report_failures.py: `and not waiting(repo, run):` -> `and False:`
    def test_only_a_branch_someone_waits_on_is_listed(self):
        self.assertEqual(report([run(head_branch="fix")])[0], [])
        self.assertEqual(len(report([run(head_branch="fix", event="pull_request")], pulls=[4])[0]), 1)
        self.assertEqual(len(report([run(head_branch="v1")])[0]), 1)

    # MEASURES (function): one issue is edited in place, so one bad day sends one notice
    # IF RED (2): fix the lookup; each sweep would open another issue
    # SEEN RED: tools/report_failures.py: `issue = issues[0] if issues else None` -> `issue = None`
    def test_an_open_issue_is_edited_not_repeated(self):
        wrote, _ = report([run()], issues=[issue(), issue(5)])
        self.assertEqual([w[:3] for w in wrote], [("issue", "close", "5"), ("issue", "edit", "3")])
        same = F.body([(run(), "failed")])
        self.assertEqual(report([run()], issues=[issue(body=same)])[0], [])

    # MEASURES (function): the issue stays open while a listed run is being tried again
    # IF RED (2): fix the check; a retry would close it and the next try would open a new one
    # SEEN RED: tools/report_failures.py: `if rerunning(repo, issue["body"]):` -> `if False:`
    def test_a_rerun_in_progress_keeps_it_open(self):
        old = issue(body="[#7](https://x/actions/runs/1)")
        self.assertEqual(report([], issues=[old], listed=run(status="in_progress"))[0], [])
        self.assertEqual(len(report([], issues=[old], listed=run())[0]), 1)


if __name__ == "__main__":
    unittest.main()
