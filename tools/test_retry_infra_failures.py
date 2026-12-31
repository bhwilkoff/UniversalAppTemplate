#!/usr/bin/env python3
"""The sweep re-runs only work GitHub never started, and says so when it gives up.

    python3 tools/test_retry_infra_failures.py

Each case hands main() a made-up GitHub and looks at what it asked for.
"""
import contextlib
import io
import json
import os
import pathlib
import re
import tempfile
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
    base = {"conclusion": "failure", "id": 1, "name": "Apple build", "run_number": 7, "html_url": "u", "workflow_id": 9,
            "run_attempt": 1, "event": "push", "head_branch": "main", "path": "a.yml",
            "head_sha": "old", "created_at": ago(120), "updated_at": ago(90)}
    return {**base, **over}


def sweep(failed, job, newer=(), recorded=(), passed=(), only="", after=None, slept=None, pulls=(),
          head="old", outputs=None):
    """Run the sweep; return (exit code, what was re-run, what was printed)."""
    posted, looks = [], []

    def gh(*args):
        posted.append(args[-1])
        return ""

    def gh_json(*args):
        path = args[-1]
        if path == "repos/o/r/actions/runs/1":   # `after` is the run once the wait is over
            looks.append(path)
            return after if after and len(looks) > 1 else failed
        if path.endswith("actions/runs?status=failure&per_page=100"):
            return {"workflow_runs": [run(id=8)] if only else [failed]}
        if "/jobs?" in path:
            return {"jobs": [job]}
        if "/actions/artifacts?" in path:
            return {"total_count": int(any(path.split("name=")[1].split("&")[0] == f"gave-up-{i}"
                                           for i in recorded))}
        if "/branches/" in path:
            if head is None:
                raise RuntimeError("gh api failed: Branch not found (HTTP 404)")
            return {"commit": {"sha": head}}
        if "/git/ref/tags/" in path:
            raise RuntimeError("gh api failed: Not Found (HTTP 404)")
        if "?status=success" in path:   # passed: (branch, run) pairs
            return {"workflow_runs": [r for b, r in passed
                                      if "&branch=" not in path or path.endswith(f"&branch={b}")]}
        if "/pulls?" in path:
            return [{"state": s} for s in pulls]
        if "?branch=" in path:
            return {"workflow_runs": [failed, *newer]}
        return {"workflow_runs": []}

    out = io.StringIO()
    with mock.patch.object(R, "gh", gh), mock.patch.object(R, "gh_json", gh_json), \
            mock.patch.object(R, "actions_outage", lambda: None), \
            mock.patch.object(R, "ONLY_RUN_ID", only), \
            mock.patch.object(R.time, "sleep",
                              lambda s: (slept if slept is not None else []).append(s / 60)), \
            mock.patch.dict(os.environ, {"GITHUB_REPOSITORY": "o/r"}), \
            contextlib.redirect_stdout(out):
        os.environ.pop("GITHUB_STEP_SUMMARY", None)
        os.environ.pop("GITHUB_OUTPUT", None)
        with tempfile.NamedTemporaryFile("r+") as handed:
            if outputs is not None:
                os.environ["GITHUB_OUTPUT"] = handed.name
            code = R.main()
            if outputs is not None:
                outputs.append(handed.read())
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
    # SEEN RED: tools/retry_infra_failures.py: `print(f"::warning::Gave up on` -> `str(f"::warning::Gave up on`
    def test_it_reports_when_it_gives_up(self):
        code, posted, out = sweep(run(run_attempt=4), NEVER)
        self.assertEqual(posted, [])
        self.assertIn("::warning::Gave up on Apple build #7", out)

    # MEASURES (function): a job GitHub never started does not send a second failure email from the sweep
    # IF RED (2): fix the exit; the owner would be mailed about a failure that is not ours
    # SEEN RED: tools/retry_infra_failures.py: `return GIVEN_UP_IS_GREEN` -> `return 1`
    def test_giving_up_leaves_the_sweep_green(self):
        self.assertEqual(sweep(run(run_attempt=4), NEVER)[0], 0)

    # MEASURES (function): one give-up is said once, even after someone runs it again
    # IF RED (2): fix the record; every later firing would warn again
    # SEEN RED: tools/retry_infra_failures.py: `if not recorded(repo, run)]` -> `]`
    def test_a_give_up_is_reported_once(self):
        for attempt in (4, 6):
            code, _, out = sweep(run(run_attempt=attempt, updated_at=ago(1)), NEVER, recorded=[1])
            self.assertEqual(code, 0)
            self.assertNotIn("::warning::", out)
            self.assertIn(f"GAVE UP after {attempt} attempts", out)

    # MEASURES (function): a give-up is written down, so the next firing knows it was heard
    # IF RED (2): fix the hand-over to the record job; every firing would report it again
    # SEEN RED: tools/retry_infra_failures.py: `handed.write(f"gave_up=` -> `handed.write(f"lost=`
    def test_a_give_up_is_handed_on_to_be_recorded(self):
        outputs = []
        sweep(run(run_attempt=4), NEVER, outputs=outputs)
        self.assertEqual(outputs, ["gave_up=[1]\n"])

    # MEASURES (function): work for a branch that has since moved or gone is not called a failure
    # IF RED (2): fix the moved check; the owner would be mailed about code nobody has
    # SEEN RED: tools/retry_infra_failures.py: `if moved_on(repo, run) or closed(repo, run):` -> `if False:`
    def test_a_give_up_on_old_code_is_not_reported(self):
        last = run(run_attempt=4, head_branch="fix/x")
        for head in ("new", None):
            self.assertNotIn("::warning::", sweep(last, NEVER, head=head)[2])
        pr = run(run_attempt=4, event="pull_request", head_branch="fix/x")
        self.assertNotIn("::warning::", sweep(pr, NEVER, pulls=["closed"])[2])
        self.assertIn("::warning::", sweep(pr, NEVER, pulls=["open"])[2])

    # MEASURES (function): tries are spread out further each time, so one bad hour does not spend them all
    # IF RED (2): fix the spacing
    # SEEN RED: tools/retry_infra_failures.py: `SPACING_MINUTES * 2 ** (run.get("run_attempt", 1) - 1)` -> `SPACING_MINUTES * run.get("run_attempt", 1)`
    def test_it_waits_longer_before_each_try(self):
        self.assertEqual(sweep(run(run_attempt=3, updated_at=ago(35)), NEVER)[1], [])
        self.assertEqual(len(sweep(run(run_attempt=3, updated_at=ago(45)), NEVER)[1]), 1)

    # MEASURES (function): a build GitHub did not start is tried again minutes later, not hours
    # IF RED (2): fix the wait; a person would be re-running it by hand
    # SEEN RED: tools/retry_infra_failures.py: `        time.sleep(seconds)` -> `        return None`
    def test_the_run_that_just_failed_is_waited_on_then_rerun(self):
        slept = []
        _, posted, _ = sweep(run(run_attempt=2, updated_at=ago(1)), NEVER, only="1", slept=slept)
        self.assertEqual([round(m) for m in slept], [19])
        self.assertEqual(posted, ["repos/o/r/actions/runs/1/rerun-failed-jobs"])

    # MEASURES (function): a broken build is left red at once, with no machine held waiting on it
    # IF RED (3): stop the trigger; it would repeat broken builds and uploads
    # SEEN RED: tools/retry_infra_failures.py: `or not never_ran_our_code(repo, run["id"]):` -> `:`
    def test_a_real_failure_is_neither_waited_on_nor_rerun(self):
        slept = []
        _, posted, _ = sweep(run(updated_at=ago(1)), BROKEN, only="1", slept=slept)
        self.assertEqual((slept, posted), ([], []))

    # MEASURES (function): a build someone already started again is left alone
    # IF RED (2): fix the second look; it would count a try twice
    # SEEN RED: tools/retry_infra_failures.py: `if later.get("run_attempt") != run.get("run_attempt") or` -> `if False and`
    def test_a_run_restarted_during_the_wait_is_left_alone(self):
        later = run(run_attempt=2, conclusion=None)
        self.assertEqual(sweep(run(updated_at=ago(1)), NEVER, only="1", after=later)[1], [])

    # MEASURES (function): after the last try the owner is told at once, with no further wait
    # IF RED (3): fix the cap; a build would be retried forever or dropped in silence
    # SEEN RED: tools/retry_infra_failures.py: `if run.get("run_attempt", 1) < MAX_ATTEMPTS and resting(run):` -> `if resting(run):`
    def test_the_last_try_is_reported_without_waiting(self):
        slept = []
        _, posted, out = sweep(run(run_attempt=4, updated_at=ago(1)), NEVER, only="1", slept=slept)
        self.assertEqual((slept, posted), ([], []))
        self.assertIn("::warning::Gave up", out)

    # MEASURES (function): a Mac build that GitHub drops is picked up by the failure event
    # IF RED (2): add the workflow's name to the retry caller; it would wait hours for the cron
    # SEEN RED: .github/workflows/retry-infra-failures.yml: `"Apple tests", ` -> ``
    # SOURCE RULE: GitHub runs only the names listed; nothing runs on a pull request to show one missing.
    def test_every_mac_workflow_starts_the_retry_when_it_fails(self):
        folder = pathlib.Path(__file__).parent.parent / ".github" / "workflows"
        listed = (folder / "retry-infra-failures.yml").read_text()
        listed = re.search(r"workflows: (\[.*\])", listed).group(1)
        listed = {name.replace("\\", "") for name in json.loads(listed)}
        mac = re.compile(r"^\s*(runs-on: .*(macos|xcode)|uses: .*reusable-apple-(runner|check)\.yml)", re.M)
        names = {re.search(r"^name: (.+)$", text, re.M).group(1)
                 for path in folder.glob("*.yml") if not path.name.startswith("reusable-")
                 for text in [path.read_text()] if mac.search(text)}
        self.assertEqual(names - listed, set())

    # MEASURES (function): a Mac job GitHub never started and ended "cancelled" is retried at once, not hours later
    # IF RED (2): fix the wait for a cancelled run; it would sit until a late cron finds it
    # SEEN RED: tools/retry_infra_failures.py: `if run.get("conclusion") == "cancelled":` -> `if False:`
    def test_a_cancelled_run_that_never_started_is_retried_by_its_event(self):
        slept = []
        _, posted, _ = sweep(run(conclusion="cancelled", updated_at=ago(1)), {"conclusion": "cancelled", "steps": []},
                             only="1", slept=slept)
        self.assertEqual((posted, len(slept)), (["repos/o/r/actions/runs/1/rerun"], 1))

    # MEASURES (function): a run a newer push replaced ends in seconds and is left cancelled
    # IF RED (2): fix the check before the wait; every replaced push would hold a job for ten minutes
    # SEEN RED: tools/retry_infra_failures.py: `if unwanted:` -> `if False:`
    def test_a_cancelled_run_a_newer_push_replaced_is_not_waited_on(self):
        slept = []
        _, posted, _ = sweep(run(conclusion="cancelled", updated_at=ago(1)), {"conclusion": "cancelled", "steps": []},
                             newer=[run(id=2, created_at=ago(5))], only="1", slept=slept)
        self.assertEqual((posted, slept), ([], []))

    # MEASURES (function): a run someone stopped while our own step was running stays stopped
    # IF RED (2): fix the shape check before the wait; the sweep would undo a person's cancel
    # SEEN RED: tools/retry_infra_failures.py: `if by_hand(run) or supersession_shape(repo, run["id"]) is None:` -> `if by_hand(run):`
    def test_a_cancelled_run_stopped_midway_is_left_alone(self):
        slept = []
        job = {"conclusion": "cancelled", "steps": [{"name": "Set up job", "conclusion": "success"},
                                                    {"name": "Build", "conclusion": "cancelled"}]}
        _, posted, _ = sweep(run(conclusion="cancelled", updated_at=ago(1)), job, only="1", slept=slept)
        self.assertEqual((posted, slept), ([], []))

    # MEASURES (function): a run a person started and cancelled stays cancelled, by the event and by the cron
    # IF RED (2): fix the check of who started it; the sweep would undo a person's cancel
    # SEEN RED: tools/retry_infra_failures.py: `return run.get("event") == "workflow_dispatch"` -> `return False`
    def test_a_cancel_of_a_run_started_by_hand_stands(self):
        slept = []
        mine = run(conclusion="cancelled", event="workflow_dispatch", updated_at=ago(90))
        _, posted, _ = sweep(mine, {"conclusion": "cancelled", "steps": []}, only="1", slept=slept)
        self.assertEqual((posted, slept), ([], []))

    # MEASURES (function): a run a workflow started is not a person's cancel, and is retried
    # IF RED (2): fix the check of who started it; work one workflow hands to another would be lost
    # SEEN RED: tools/retry_infra_failures.py: `and (run.get("triggering_actor") or {}).get("type") != "Bot"` -> ``
    def test_a_cancelled_run_a_workflow_started_is_retried(self):
        theirs = run(conclusion="cancelled", event="workflow_dispatch", updated_at=ago(90),
                     triggering_actor={"type": "Bot"})
        _, posted, _ = sweep(theirs, {"conclusion": "cancelled", "steps": []}, only="1", slept=[])
        self.assertEqual(posted, ["repos/o/r/actions/runs/1/rerun"])

    # MEASURES (function): a cancelled Mac run starts the sweep at all
    # IF RED (2): put "cancelled" back in the caller's condition; the sweep never hears of these runs
    # SEEN RED: .github/workflows/retry-infra-failures.yml: `["failure","cancelled"]` -> `["failure"]`
    def test_a_cancelled_run_starts_the_sweep(self):
        caller = (pathlib.Path(__file__).resolve().parent.parent / ".github/workflows/retry-infra-failures.yml").read_text()
        condition = re.search(r"sweep:\n\s+if: (.*)", caller)[1]
        self.assertEqual(re.findall(r'"(\w+)"', condition), ["failure", "cancelled"])

    # MEASURES (function): an old push is not re-run over the newer one that replaced it
    # IF RED (2): fix the replaced check; it would cancel the newer build
    # SEEN RED: tools/retry_infra_failures.py: `return any(r["id"] != run["id"]` -> `return False and any(r["id"] != run["id"]`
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

    # MEASURES (function): a merged pull request's dropped build is not re-run into a missing branch
    # IF RED (2): fix the closed check; every such merge would add a red run nobody can fix
    # SEEN RED: tools/retry_infra_failures.py: `return bool(pulls) and all(p.get("state") == "closed" for p in pulls)` -> `return False`
    def test_a_closed_pull_request_is_left_alone(self):
        pr = run(event="pull_request", head_branch="fix/x")
        self.assertEqual(sweep(pr, NEVER, pulls=["closed"])[1], [])
        self.assertEqual(len(sweep(pr, NEVER, pulls=["open"])[1]), 1)


class AReadThatFailsForAMoment(unittest.TestCase):
    def read(self, *answers):
        calls = []

        def gh(*args):
            calls.append(args)
            answer = answers[len(calls) - 1]
            if isinstance(answer, Exception):
                raise answer
            return answer

        with mock.patch.object(R, "gh", gh), mock.patch.object(R.time, "sleep"):
            return R.gh_json("api", "repos/o/r"), len(calls)

    # MEASURES (function): the owner is not told a run failed because GitHub answered one read with a 502.
    # IF RED (2): the sweep or the failure issue goes red for GitHub's own error; fix the retry before merging.
    # SEEN RED: tools/retry_infra_failures.py: `READ_TRIES = 4` -> `READ_TRIES = 1`
    def test_a_502_is_asked_again(self):
        try:
            got = self.read(RuntimeError("gh: Server Error (HTTP 502)"), "{}")
        except RuntimeError as error:
            got = str(error)
        self.assertEqual(got, ({}, 2))

    # MEASURES (function): a real mistake, such as a missing repository, is told at once and not hidden behind waiting.
    # IF RED (2): every wrong call waits and repeats before it says so; narrow what is retried.
    # SEEN RED: tools/retry_infra_failures.py: `r"HTTP 5\d\d"` -> `r"HTTP "`
    def test_a_404_is_not(self):
        with self.assertRaises(RuntimeError):
            self.read(RuntimeError("gh: Not Found (HTTP 404)"), "{}")


if __name__ == "__main__":
    unittest.main()
