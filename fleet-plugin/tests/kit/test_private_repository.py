"""What the collector writes is published, so it collects nothing from a private repository."""
import json
import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "kit" / "tools"))
import collect  # noqa: E402


class SignedIn:
    """A sign-in that can read a private repository, as a person's own is on their own machine."""
    calls = 0

    def __init__(self, answers=True):
        self.asked = []
        self.answers = answers

    def get(self, path, params=None, allow_404=False):
        self.asked.append(path)
        if path == "/repos/someone/secret-app" and not self.answers:
            raise RuntimeError("GitHub answered 502 for /repos/someone/secret-app")
        if path == "/repos/someone/secret-app":
            return {"private": True, "open_issues_count": 1}
        if path == "/repos/someone/secret-app/commits":
            return [{"sha": "a" * 40, "html_url": "u", "commit": {"message": "Unannounced partner deal", "committer": {"date": "2026-12-01T00:00:00Z"}}}]
        if path == "/repos/someone/secret-app/pulls":
            return [{"number": 1, "title": "Unannounced partner deal", "html_url": "u", "created_at": "2026-12-01T00:00:00Z",
                     "head": {"sha": "a" * 40, "ref": "x", "repo": {"full_name": "someone/secret-app"}},
                     "base": {"repo": {"full_name": "someone/secret-app"}}, "user": {"login": "someone"}}]
        if path == "/repos/someone/secret-app/issues":
            return [{"number": 2, "title": "Unannounced partner deal", "html_url": "u", "created_at": "2026-12-01T00:00:00Z"}]
        return {} if path.endswith(("/check-runs", "/status", "/workflows", "/runs")) else []


class PrivateRepository(unittest.TestCase):
    def collected(self, gh):
        manifest = {"template": "someone/template", "fleet_repository": None,
                    "apps": [{"id": "secret-app", "name": "Secret App", "kind": "app", "repository": "someone/secret-app",
                              "branch": "main", "platforms": [], "active": True}]}
        with tempfile.TemporaryDirectory() as tmp, \
                mock.patch.object(collect, "history_clone", side_effect=RuntimeError("no clone in a test")) as cloned:
            data = collect.collect(manifest, gh, with_drift=False, root=Path(tmp))
        self.assertNotIn("Unannounced", json.dumps(data))
        self.assertFalse(cloned.called)
        self.assertEqual(gh.asked, ["/repos/someone/secret-app"])     # the one reading that says whether it is public
        self.assertEqual([a["name"] for a in data["apps"]], ["Secret App"])
        return " ".join(e["message"] for e in data["errors"])

    # MEASURES (feature): nothing inside a private repository reaches the public page, even when the sign-in can read it
    # IF RED (3): stop the release; a private project's pull request titles, issues, and commits would be published
    # SEEN RED: fleet-plugin/kit/tools/collect.py: `if info is None or info.get("private"):` -> `if info is None:`
    def test_a_private_repository_is_named_and_nothing_else(self):
        self.assertIn("not public", self.collected(SignedIn()))

    # MEASURES (feature): when GitHub does not say whether a repository is public, it is treated as private
    # IF RED (3): stop the release; one failed reading would publish what the later ones found
    # SEEN RED: fleet-plugin/kit/tools/collect.py: `if info is None or info.get("private"):` -> `if (info := info or {}).get("private"):`
    def test_a_repository_that_could_not_be_checked_is_not_collected(self):
        self.assertIn("502", self.collected(SignedIn(answers=False)))


if __name__ == "__main__":
    unittest.main()
