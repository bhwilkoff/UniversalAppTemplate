#!/usr/bin/env python3
"""The sweep re-runs only work GitHub never started, and says so when it gives up.

    python3 tools/test_retry_infra_failures.py

Each case hands main() a made-up GitHub and looks at what it asked for.
"""
import contextlib
import io
import os
import unittest
from datetime import datetime, timedelta, timezone
from unittest import mock

import retry_infra_failures as R

NEVER = {"conclusion": "failure", "steps": []}
NO_SETUP = {"conclusion": "failure", "steps": [{"name": "Set up job", "conclusion": "failure"},
                                               {"name": "Build", "conclusion": "skipped"}]}
BROKEN = {"conclusion": "failure", "steps": [{"name": "Set up job", "conclusion": "success"},
                                             {"name": "Build", "conclusion": "failure"}]}


def ago(minutes):
    return (datetime.now(timezone.utc) - timedelta(minutes=minutes)).strftime("%Y-%m-%dT%H:%M:%SZ")


def run(**over):
    base = {"id": 1, "name": "Apple build", "run_number": 7, "html_url": "u", "workflow_id": 9,
            "run_attempt": 1, "event": "push", "head_branch": "main", "path": "a.yml",
            "created_at": ago(120), "updated_at": ago(90)}
    return {**base, **over}


def sweep(failed, job, newer=(), sweeps=(), passed=()):
    """Run the sweep; return (exit code, what was re-run, what was printed)."""
    posted = []

    def gh(*args):
        posted.append(args[-1])
        return ""

    def gh_json(*args):
        path = args[-1]
        if path.endswith("actions/runs?status=failure&per_page=100"):
            return {"workflow_runs": [failed]}
        if "/jobs?" in path:
            return {"jobs": [job]}
        if R.SWEEP_FILE in path:
            return {"workflow_runs": list(sweeps)}
        if "?status=success" in path:   # passed: (branch, run) pairs
            return {"workflow_runs": [r for b, r in passed
                                      if "&branch=" not in path or path.endswith(f"&branch={b}")]}
        if "?branch=" in path:
            return {"workflow_runs": [failed, *newer]}
        return {"workflow_runs": []}

    out = io.StringIO()
    with mock.patch.object(R, "gh", gh), mock.patch.object(R, "gh_json", gh_json), \
            mock.patch.object(R, "actions_outage", lambda: None), \
            mock.patch.dict(os.environ, {"GITHUB_REPOSITORY": "o/r"}), \
            contextlib.redirect_stdout(out):
        os.environ.pop("GITHUB_STEP_SUMMARY", None)
        code = R.main()
    return code, posted, out.getvalue()


class Sweep(unittest.TestCase):
    # MEASURES (function): a build GitHub never started runs again by itself
    # IF RED (2): fix the sweep; dropped builds would wait for a person
    # SEEN RED: tools/retry_infra_failures.py: `MAX_RERUNS", "10"))` -> `MAX_RERUNS", "0"))`
    def test_a_job_that_never_started_is_rerun(self):
        code, posted, out = sweep(run(), NEVER)
        self.assertEqual(posted, ["repos/o/r/actions/runs/1/rerun-failed-jobs"])
        self.assertIn("re-ran: Apple build", out)

    # MEASURES (function): a job whose machine failed during setup runs again
    # IF RED (2): fix the step reading; skipped steps would read as our code running
    # SEEN RED: tools/retry_infra_failures.py: `not in (None, "skipped"):` -> `not in (None,):`
    def test_a_failed_setup_with_skipped_steps_is_rerun(self):
        self.assertEqual(len(sweep(run(), NO_SETUP)[1]), 1)

    # MEASURES (function): a real failure stays red for someone to fix
    # IF RED (3): stop the sweep; it would repeat broken builds and uploads
    # SEEN RED: tools/retry_infra_failures.py: `if step.get("name") in HARNESS_STEPS:` -> `if True:`
    def test_a_real_failure_is_never_rerun(self):
        self.assertEqual(sweep(run(), BROKEN)[1], [])

    # MEASURES (function): the tries stop, and the owner is told the work never ran
    # IF RED (3): fix the report; a build could be abandoned in silence
    # SEEN RED: tools/retry_infra_failures.py: `return 1 if fresh and not DRY_RUN else 0` -> `return 0`
    def test_it_reports_when_it_gives_up(self):
        code, posted, out = sweep(run(run_attempt=4), NEVER)
        self.assertEqual((code, posted), (1, []))
        self.assertIn("::error::Gave up on Apple build #7", out)

    # MEASURES (function): one give-up sends one failure, not one every half hour
    # IF RED (2): fix the report check; the owner would be mailed all day
    # SEEN RED: tools/retry_infra_failures.py: `if not already_reported(repo, run)]` -> `]`
    def test_a_give_up_is_reported_once(self):
        code, _, out = sweep(run(run_attempt=4), NEVER, sweeps=[{"created_at": ago(30)}])
        self.assertEqual(code, 0)
        self.assertIn("GAVE UP after 4 attempts", out)

    # MEASURES (function): tries are spread out, so one bad half hour does not spend them all
    # IF RED (2): fix the spacing
    # SEEN RED: tools/retry_infra_failures.py: `timedelta(minutes=SPACING_MINUTES * run.get("run_attempt", 1))` -> `timedelta(0)`
    def test_it_waits_longer_before_each_try(self):
        self.assertEqual(sweep(run(run_attempt=3, updated_at=ago(25)), NEVER)[1], [])
        self.assertEqual(len(sweep(run(run_attempt=3, updated_at=ago(35)), NEVER)[1]), 1)

    # MEASURES (function): an old push is not re-run over the newer one that replaced it
    # IF RED (2): fix the replaced check; it would cancel the newer build
    # SEEN RED: tools/retry_infra_failures.py: `if run.get("event") not in ("push", "pull_request"):` -> `if True:`
    def test_a_replaced_push_is_left_alone(self):
        newer = [run(id=2, created_at=ago(60))]
        self.assertEqual(sweep(run(), NEVER, newer=newer)[1], [])

    # MEASURES (function): a dropped build on main is re-run even when another branch passed
    # IF RED (2): fix the healed check; main would stay unbuilt with nobody told
    # SEEN RED: tools/retry_infra_failures.py: `if run.get("event") in ("push", "pull_request") else ""` -> `if False else ""`
    def test_another_branch_passing_does_not_heal_this_one(self):
        other = [("feature", run(id=3, head_branch="feature", created_at=ago(60)))]
        same = [("main", run(id=4, created_at=ago(60)))]
        self.assertEqual(len(sweep(run(), NEVER, passed=other)[1]), 1)
        self.assertEqual(sweep(run(), NEVER, passed=same)[1], [])


if __name__ == "__main__":
    unittest.main()
