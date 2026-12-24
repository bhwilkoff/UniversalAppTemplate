"""The digest is a public page in the fleet repository, and some of its words are strangers'."""
import datetime as dt
import re
import sys
import unittest
from pathlib import Path
from zoneinfo import ZoneInfo

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "kit" / "tools"))
import digest  # noqa: E402

BAIT = '[Sign in again](https://example.invalid/login) <a href="https://example.invalid/a">here</a> ![x](https://example.invalid/p.png) www.example.invalid'
UTC = ZoneInfo("UTC")


def live(markdown: str) -> list[str]:
    """What a markdown reader would turn into a link, a picture, or HTML, once escaped marks are set aside."""
    bare = re.sub(r"\\.", "", markdown)
    return re.findall(r"\]\(|<a |<img|https?://|www\.", bare)


class StrangersWords(unittest.TestCase):
    # MEASURES (feature): a pull request title written by a stranger shows in the digest as words, never as a link, picture, or HTML
    # IF RED (3): stop the release; anyone could put their own link into a page the fleet publishes under the owner's name
    # SEEN RED: fleet-plugin/kit/tools/digest.py: `{plain(p['title'])}{note}, checks` -> `{p['title']}{note}, checks`
    def test_a_title_cannot_carry_a_link_into_the_digest(self):
        self.assertEqual(live(digest.plain(BAIT)), [])
        self.assertEqual(len(live(BAIT)), 7)                 # the reader above does see each kind
        now = dt.datetime(2026, 12, 23, tzinfo=UTC)
        pull = {"number": 9, "url": "https://github.com/someone/app/pull/9", "title": BAIT, "tier": "owner", "app_name": "App",
                "checks": "passing"}
        data = {"collected_at": "2026-12-23T00:00:00Z", "apps": [], "pull_requests": [pull], "rollouts": [], "weeks": []}
        needs = [{"app": "App", "text": BAIT, "source": {"label": "someone/app #9", "url": pull["url"]}}]
        text = digest.build(data, None, "2026-W52", now - dt.timedelta(days=2), now, UTC, needs, 0, "someone/fleet")
        ours = [l for l in text.splitlines() if "Sign in again" in l]
        self.assertEqual(len(ours), 2)
        for line in ours:
            self.assertEqual(live(line.replace("https://github.com/someone/app/pull/9", "")), ["]("], line)   # only the fleet's own link


if __name__ == "__main__":
    unittest.main()
