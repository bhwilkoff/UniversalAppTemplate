"""Failed runs a day: what is counted, what is GitHub's, and what was never read."""
import datetime as dt
import json
import sys
import tempfile
import unittest
import urllib.parse
from pathlib import Path
from unittest import mock

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "kit" / "tools"))
import collect  # noqa: E402
import failed_runs  # noqa: E402

NOW = dt.datetime(2026, 6, 30, 18, 0, tzinfo=dt.timezone.utc)      # noon in Denver
TZ = "America/Denver"
REPOS = [{"repository": "a/one", "name": "One", "app": "one"}, {"repository": "a/two", "name": "Two", "app": "two"}]
OURS = [{"conclusion": "failure", "steps": [{"name": "Set up job"}, {"name": "Run the tests"}]}]
NEVER = [{"conclusion": "success", "steps": [{"name": "Set up job"}, {"name": "Pick a label"}]},
         {"conclusion": "cancelled", "steps": []}]


class GitHub:
    """`runs` by repository: (id, when, workflow, jobs, final conclusion, attempt)."""

    def __init__(self, runs=None, broken=(), private=()):
        self.runs, self.broken, self.private, self.asked = runs or {}, set(broken), set(private), []

    def __call__(self, path):
        self.asked.append(path)
        url = urllib.parse.urlsplit(path)
        parts = url.path.split("/")
        repo = "/".join(parts[1:3])
        if repo in self.broken:
            raise RuntimeError("GitHub answered 502")
        if len(parts) == 3:
            return {"private": repo in self.private}
        if parts[-1] == "jobs":
            return {"jobs": next(r[3] for r in self.runs[repo] if str(r[0]) == parts[-2])}
        query = dict(urllib.parse.parse_qsl(url.query))
        since = query["created"].lstrip(">=")
        return {"workflow_runs": [{"id": i, "created_at": when, "name": flow, "run_attempt": attempt}
                                  for i, when, flow, _, end, attempt in self.runs.get(repo, [])
                                  if when >= since and (query.get("status") is None or end == query["status"])]}


def run(i, when, flow="Tests", jobs=OURS, end="failure", attempt=1):
    return (i, when, flow, jobs, end, attempt)


def counted(gh, previous=None, now=NOW, **kw):
    state, public, unread = failed_runs.read(gh, REPOS, previous or {"days": {}}, TZ, now, **kw)
    return state, failed_runs.summary(state, public, TZ, now, 5), unread


def day(summary, date):
    return next(d for d in summary["days"] if d["date"] == date)


class Counting(unittest.TestCase):
    # MEASURES (feature): a run that passed when it was tried again is not on the person's count of failures
    # IF RED (3): stop the release; the page would report failures that no longer exist
    # SEEN RED: fleet-plugin/kit/tools/failed_runs.py: `{"status": "failure", ` -> `{`
    def test_a_retried_run_that_passed_is_not_counted(self):
        gh = GitHub({"a/one": [run(1, "2026-06-29T20:00:00Z"), run(2, "2026-06-29T21:00:00Z", end="success", attempt=2)]})
        _, got, _ = counted(gh)
        self.assertEqual(day(got, "2026-06-29")["ours"], 1)

    # MEASURES (feature): a job GitHub never gave a machine is shown apart, and not held against us
    # IF RED (2): hold the merge; the target would be missed for something nobody here can fix
    # SEEN RED: fleet-plugin/kit/tools/failed_runs.py: `return "not_started" if bad else "ours"` -> `return "ours"`
    def test_a_run_that_never_started_is_apart(self):
        timed_out = [{"conclusion": "timed_out", "steps": []}]
        gh = GitHub({"a/one": [run(1, "2026-06-29T20:00:00Z"), run(2, "2026-06-29T20:01:00Z", "Apple", NEVER),
                               run(3, "2026-06-29T20:02:00Z", jobs=timed_out), run(4, "2026-06-29T20:03:00Z", jobs=[])]})
        _, got, _ = counted(gh)
        self.assertEqual((day(got, "2026-06-29")["ours"], day(got, "2026-06-29")["not_started"]), (3, 1))

    # MEASURES (function): a day is the fleet's own, so a run late in the evening is not tomorrow's
    # IF RED (2): hold the merge; yesterday's number would hold other days' runs
    # SEEN RED: fleet-plugin/kit/tools/failed_runs.py: `day = _when(run["created_at"]).astimezone(zone).date()` -> `day = _when(run["created_at"]).date()`
    def test_days_are_the_fleets_time_zone(self):
        _, got, _ = counted(GitHub({"a/one": [run(1, "2026-06-30T03:00:00Z")]}))     # 9 PM on the 29th
        self.assertEqual((day(got, "2026-06-29")["ours"], day(got, "2026-06-30")["ours"]), (1, 0))

    # MEASURES (feature): a repository nobody could read leaves a gap and is named, never a low number or a zero
    # IF RED (3): stop the release; a day nobody looked at would read as a good day
    # SEEN RED: fleet-plugin/kit/tools/failed_runs.py: `row[repo] = None` -> `row[repo] = {"ours": 0, "not_started": 0, "top": None}`
    def test_unreadable_is_a_gap_and_said(self):
        _, got, unread = counted(GitHub({"a/one": [run(1, "2026-06-29T20:00:00Z")]}, broken=["a/two"]))
        yesterday = day(got, "2026-06-29")
        self.assertEqual((yesterday["ours"], yesterday["not_started"]), (None, None))
        self.assertEqual([(r["name"], r["ours"]) for r in yesterday["repositories"]], [("One", 1), ("Two", None)])
        self.assertEqual([repo for repo, _ in unread], ["a/two"])

    # MEASURES (function): a finished day already read keeps its count when GitHub cannot be read the next time
    # IF RED (2): hold the merge; one bad minute at GitHub would blank days of history
    # SEEN RED: fleet-plugin/kit/tools/failed_runs.py: `if not (whole and row.get(repo) is not None):` -> `if True:`
    def test_a_finished_day_outlives_a_failed_read(self):
        state, _, _ = counted(GitHub({"a/one": [run(1, "2026-06-29T20:00:00Z")]}))
        _, got, _ = counted(GitHub(broken=["a/one"]), state, NOW + dt.timedelta(hours=1))
        self.assertEqual(day(got, "2026-06-29")["ours"], 1)
        self.assertEqual(day(got, "2026-06-30")["ours"], None)

    # MEASURES (function): the first reading fills two weeks, later ones recount three days and ask once per run
    # IF RED (2): hold the merge; a new fleet would have no history, or every collection would read every job again
    # SEEN RED: fleet-plugin/kit/tools/failed_runs.py: `cache[key][0] if key in cache and` -> `None if key in cache and`
    def test_first_two_weeks_then_three_days(self):
        gh = GitHub({"a/one": [run(1, "2026-06-16T20:00:00Z"), run(2, "2026-06-29T20:00:00Z")]})
        state, got, _ = counted(gh)
        self.assertEqual(day(got, "2026-06-16")["ours"], 1)
        again = GitHub(gh.runs)
        state, got, _ = counted(again, state)
        self.assertEqual([p for p in again.asked if "/jobs" in p], [])
        self.assertEqual((day(got, "2026-06-16")["ours"], day(got, "2026-06-29")["ours"]), (1, 1))

    # MEASURES (function): past the limit the oldest runs are said to be unread, and their day is not totaled
    # IF RED (2): hold the merge; a busy first run would show a day lower than it was
    # SEEN RED: fleet-plugin/kit/tools/failed_runs.py: `whole = bool(repos) and not missed and` -> `whole = bool(repos) and`
    def test_the_cap_leaves_the_oldest_unclassified(self):
        gh = GitHub({"a/one": [run(i, f"2026-06-{20 + i}T20:00:00Z") for i in range(1, 5)]})
        _, got, _ = counted(gh, cap=3)
        self.assertEqual((got["unclassified"], day(got, "2026-06-21")["ours"], day(got, "2026-06-24")["ours"]), (1, None, 1))

    # MEASURES (feature): a private repository is never read for runs, and nothing about it is published
    # IF RED (3): stop the release and take the file down
    # SEEN RED: fleet-plugin/kit/tools/failed_runs.py: `if api(f"repos/{repo}").get("private") is not False:` -> `if not api(f"repos/{repo}"):`
    def test_a_private_repository_is_left_out(self):
        gh = GitHub({"a/one": [run(1, "2026-06-29T20:00:00Z")], "a/two": [run(2, "2026-06-29T20:00:00Z", "Secret flow")]},
                    private=["a/two"])
        state, got, _ = counted(gh)
        self.assertNotIn("a/two", json.dumps([state, got]))
        self.assertNotIn("Secret flow", json.dumps([state, got]))
        self.assertEqual(day(got, "2026-06-29")["ours"], 1)

    # MEASURES (feature): each repository is counted once, the fleet's own too, under the name a person knows
    # IF RED (2): hold the merge; a shared repository would count its failures twice
    # SEEN RED: fleet-plugin/kit/tools/failed_runs.py: `out.setdefault(e["repository"], {` -> `out.setdefault(e["id"], {`
    def test_one_row_for_each_repository(self):
        manifest = {"fleet_repository": "a/fleet", "apps": [
            {"id": "site", "name": "Site", "kind": "app", "repository": "a/t"},
            {"id": "template", "name": "Template", "kind": "template", "repository": "a/t"}]}
        self.assertEqual([(r["repository"], r["name"]) for r in failed_runs.repositories(manifest)],
                         [("a/t", "Template"), ("a/fleet", "Fleet")])


class Collected(unittest.TestCase):
    # MEASURES (feature): a fleet's data holds the number, the owner's target, and the history file, from one run
    # IF RED (3): stop the release; the page would say Not measured for ever
    # SEEN RED: fleet-plugin/kit/tools/collect.py: `files[failed_runs.FILE] = failed_runs.dump(state)` -> `pass`
    def test_the_collector_writes_the_summary_and_the_history(self):
        manifest = {"template": "a/t", "fleet_repository": "a/fleet", "apps": [], "failed_runs_target": 2}
        files = {}
        with tempfile.TemporaryDirectory() as tmp, mock.patch.object(collect, "src_rollouts", lambda *a: []):
            data = collect.collect(manifest, collect.GitHub(None), with_drift=False, root=Path(tmp), files=files,
                                   runs_api=GitHub())
        self.assertEqual((data["failed_runs"]["target"], data["failed_runs"]["days"][-1]["ours"]), (2, 0))
        self.assertIn("data/series/_failed_runs.json", files)
        self.assertIn("a/fleet", files["data/series/_failed_runs.json"])


if __name__ == "__main__":
    unittest.main()
