#!/usr/bin/env python3
"""tools/release_kit.py on a made-up GitHub, and what a copy of the template follows.
Run: python3 tools/test_release_kit.py"""
import contextlib
import datetime as dt
import io
import re
import sys
import unittest
from pathlib import Path
from unittest import mock

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "tools"))
import release_kit  # noqa: E402

NOW = dt.datetime(2030, 1, 10, tzinfo=dt.timezone.utc)
OLD, NEW = "a" * 40, "b" * 40


def run(sha, hours, conclusion="success"):
    return {"status": "completed", "conclusion": conclusion,
            "created_at": (NOW - dt.timedelta(hours=hours)).isoformat(),
            "referenced_workflows": [{"path": f"{release_kit.TEMPLATE}/.github/workflows/reusable-fleet.yml@main", "sha": sha}]}


class Release(unittest.TestCase):
    def release(self, runs, check="success"):
        moved = []

        def gh(path, *args):
            if "PATCH" in args:
                moved.append(args[3])
                return {}
            if "/actions/workflows/collect.yml/" in path:
                return {"workflow_runs": runs}
            if "/actions/workflows/" in path:
                return {"workflow_runs": []}
            if "/check-runs" in path:
                return {"check_runs": [{"name": "test", "status": "completed", "conclusion": check}]}
            if "/git/ref/tags/" in path:
                return {"object": {"sha": OLD}}
            return {"status": "ahead"}

        with mock.patch.object(release_kit, "gh", gh), contextlib.redirect_stdout(io.StringIO()):
            code = release_kit.main([], now=NOW)
        self.assertEqual(code, 0)
        return moved

    # MEASURES (feature): other people's fleets get a change once the owner's fleet has run it for a day
    # IF RED (2): fix before merging; v1 would never move, or move too early
    # SEEN RED: tools/release_kit.py: `age >= SOAK:` -> `age >= dt.timedelta(0):`
    def test_a_day_old_success_is_released_and_a_younger_one_is_not(self):
        self.assertEqual(self.release([run(NEW, 25)]), [f"sha={NEW}"])
        self.assertEqual(self.release([run(NEW, 23)]), [])

    # MEASURES (feature): a change that failed in the owner's fleet never reaches anyone else
    # IF RED (3): stop releases; a broken kit would reach strangers
    # SEEN RED: tools/release_kit.py: `if run.get("conclusion") in FAILED:` -> `if False:`
    def test_a_failure_since_holds_the_release(self):
        self.assertEqual(self.release([run(NEW, 30), run("c" * 40, 2, "failure")]), [])

    # MEASURES (feature): a commit whose template checks failed is not released
    # IF RED (3): stop releases
    # SEEN RED: tools/release_kit.py: `    if not checks_passed(sha):` -> `    if False:`
    def test_red_checks_hold_the_release(self):
        self.assertEqual(self.release([run(NEW, 30)], check="failure"), [])


class Rerun(unittest.TestCase):
    # MEASURES (feature): re-running an old run of the owner's fleet does not release today's code at once
    # IF RED (3): stop releases
    # SEEN RED: tools/release_kit.py: `run.get("run_started_at") or run["created_at"]` -> `run["created_at"]`
    def test_age_is_counted_from_the_attempt(self):
        again = dict(run(NEW, 100), run_started_at=(NOW - dt.timedelta(hours=1)).isoformat())
        self.assertIsNone(release_kit.proven([again], NOW))
        self.assertEqual(release_kit.proven([run(NEW, 100)], NOW), NEW)


class WhatACopyRuns(unittest.TestCase):
    # MEASURES (feature): nothing a copy of the template runs follows the template's main, where any push lands
    # IF RED (3): hold the merge; an unreviewed push could run beside a stranger's signing keys
    # SEEN RED: .github/workflows/appstore-build.yml: `select-xcode@v1` -> `select-xcode@main`
    def test_no_copy_runs_main(self):
        files = [p for p in (ROOT / ".github").rglob("*.yml") if p.name != "release-kit.yml"]
        files += [ROOT / "fleet-plugin/kit/new_fleet.py"]
        found = [f"{p.name}: {line.strip()}" for p in files if p.is_file()
                 for line in p.read_text(encoding="utf-8").splitlines()
                 if re.search(r"bhwilkoff/[^\s'\"]*@main|repository: bhwilkoff/|reusable-[\w-]+\.yml@main", line)]
        self.assertEqual(found, [])


if __name__ == "__main__":
    unittest.main()
