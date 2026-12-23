#!/usr/bin/env python3
"""Apple jobs build a change once, and build whenever that is not certain.

    python3 tools/test_apple_once.py
"""
import unittest

import apple_once as A

ENV = {"EVENT": "push", "REF": "refs/heads/main", "DEFAULT_BRANCH": "main", "SHA": "merge1",
       "GITHUB_REPOSITORY": "o/r", "WORKFLOW_REF": "o/r/.github/workflows/apple.yml@refs/heads/main"}
PR = {"number": 5, "merged_at": "t", "merge_commit_sha": "merge1", "base": {"ref": "main"},
      "head": {"sha": "head1"}}
RUN = {"id": 2, "path": ".github/workflows/apple.yml", "conclusion": "success", "html_url": "u"}


def builds(pulls=(PR,), runs=(RUN,), **env):
    def api(path):
        if path == "repos/o/r/commits/merge1/pulls":
            return list(pulls)
        if "head_sha=head1&event=pull_request" in path:
            return {"workflow_runs": list(runs)}
        raise OSError(path)
    return A.decide({**ENV, **env}, api)[0]


class Once(unittest.TestCase):
    # MEASURES (function): merging a pull request whose Apple check passed uses no second Mac
    # IF RED (2): hold the merge; every change would be built twice again
    # SEEN RED: tools/apple_once.py: `return False, f"checked` -> `return True, f"checked`
    def test_a_checked_merge_is_not_built_again(self):
        self.assertFalse(builds())

    # MEASURES (function): a commit pushed straight to main is still built
    # IF RED (3): hold the merge; unchecked Apple code would reach main and the next release
    # SEEN RED: tools/apple_once.py: `return True, "no merged pull request` -> `return False, "no merged pull request`
    def test_a_commit_without_its_own_pull_request_is_built(self):
        self.assertTrue(builds(pulls=()))
        self.assertTrue(builds(pulls=[{**PR, "merged_at": None}]))
        self.assertTrue(builds(pulls=[{**PR, "merge_commit_sha": "other"}]), "a commit on top of a merge")
        self.assertTrue(builds(pulls=[{**PR, "base": {"ref": "side"}}]))

    # MEASURES (function): a merge whose Apple check did not pass is built on main
    # IF RED (3): hold the merge; a broken app on main would show green
    # SEEN RED: tools/apple_once.py: `if latest["conclusion"] != "success":` -> `if False:`
    def test_a_check_that_did_not_pass_is_built(self):
        for conclusion in ("failure", "cancelled", "skipped", None):
            self.assertTrue(builds(runs=[{**RUN, "conclusion": conclusion}]), conclusion)
        self.assertTrue(builds(runs=[RUN, {**RUN, "id": 3, "conclusion": "failure"}]), "the newer run counts")

    # MEASURES (function): another workflow passing does not stand in for this one
    # IF RED (3): hold the merge; a web check would excuse the Apple build
    # SEEN RED: tools/apple_once.py: `if r["path"].split("@")[0] == workflow]` -> `]`
    def test_only_this_workflow_counts(self):
        self.assertTrue(builds(runs=[{**RUN, "path": ".github/workflows/tests.yml"}]))

    # MEASURES (function): pull requests, dispatches, and release branches always build, and so does any doubt
    # IF RED (3): hold the merge; a change could reach main with no Mac build at all
    # SEEN RED: tools/apple_once.py: `return True, f"could not tell` -> `return False, f"could not tell`
    def test_anything_else_builds(self):
        self.assertTrue(builds(EVENT="pull_request"))
        self.assertTrue(builds(EVENT="workflow_dispatch"))
        self.assertTrue(builds(REF="refs/heads/side"))
        self.assertTrue(builds(SHA="unknown"), "GitHub did not answer")


if __name__ == "__main__":
    unittest.main()
