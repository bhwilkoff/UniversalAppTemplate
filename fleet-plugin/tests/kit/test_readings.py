"""An app's numbers on the fleet page: what is kept, what is compared, and what is never published."""
import datetime as dt
import json
import re
import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "kit" / "tools"))
import readings  # noqa: E402

NOW = dt.datetime(2026, 6, 30, 18, 0, tzinfo=dt.timezone.utc)
APP = {"id": "a", "name": "A", "kind": "app", "site": "https://a.test", "pulse_data": "https://a.test/pulse.json",
       "stores": {"apple_app_id": "1234567", "play_package": "test.a"}}


def days(first: str, values) -> list[dict]:
    start = dt.date.fromisoformat(first)
    return [{"date": (start + dt.timedelta(i)).isoformat(), "units": v} for i, v in enumerate(values)]


def reading(daily, at="2026-06-30T17:00:00Z", **over) -> dict:
    return {"generatedAt": at, "sources": {"apple_downloads": {"ok": True, "at": at}}, "health": {"appleDownloads": {"daily": daily}}, **over}


def downloads(raw, root=None):
    return readings.update(Path(root or "/nowhere"), APP, raw, NOW)[0]["cells"]["apple-downloads"]


class Readings(unittest.TestCase):
    # MEASURES (feature): a source that did not answer shows as not read, and its leftover zeros never count
    # IF RED (3): stop the release; the page would report no downloads when nobody looked
    # SEEN RED: fleet-plugin/kit/tools/readings.py: `if not src.get("ok"):` -> `if not src:`
    def test_a_source_that_failed_is_not_a_zero(self):
        raw = reading(days("2026-05-01", [0] * 60))
        raw["sources"]["apple_downloads"] = {"ok": False, "note": "HTTP Error 403: Forbidden for key ABC123"}
        self.assertEqual(downloads(raw), {"state": "unread", "code": "403"})

    # MEASURES (function): a day the source has dropped stays in the app's history
    # IF RED (3): stop the release; each collection would erase the oldest day and it cannot be read again
    # SEEN RED: fleet-plugin/kit/tools/readings.py: `{**old.get(sid, {}), **new.get(sid, {})}` -> `{**new.get(sid, {})}`
    def test_history_outlives_the_source(self):
        with tempfile.TemporaryDirectory() as tmp:
            for first, values in (("2026-06-01", [5, 6, 7]), ("2026-06-02", [6, 9, 4])):
                _, files = readings.update(Path(tmp), APP, reading(days(first, values)), NOW)
                for name, text in files.items():
                    (Path(tmp) / name).parent.mkdir(parents=True, exist_ok=True)
                    (Path(tmp) / name).write_text(text)
            kept = readings.load_series(Path(tmp), "a")["apple-downloads"]
        self.assertEqual(kept, {"start": "2026-06-01", "values": [5, 6, 9, 4]})

    # MEASURES (function): a change is given only when both 28-day spans were read whole
    # IF RED (2): hold the merge; a new source would show growth that is only missing days
    # SEEN RED: fleet-plugin/kit/tools/readings.py: `if n == length and out["days"] == length` -> `if n and out["days"] == length`
    def test_a_part_read_span_is_not_compared(self):
        whole = downloads(reading(days("2026-05-05", [1] * 28 + [2] * 28)))
        part = downloads(reading(days("2026-05-06", [1] * 27 + [2] * 28)))
        self.assertEqual((whole["value"], whole["prior"]), (56, 28))
        self.assertEqual((part["value"], part.get("prior")), (56, None))

    # MEASURES (function): a day still in progress is left out of every total
    # IF RED (2): hold the merge; every morning would look like a fall
    # SEEN RED: fleet-plugin/kit/tools/readings.py: `(read - dt.timedelta(hours=12)).date() - DAY` -> `read.date()`
    def test_today_is_not_counted(self):
        got = downloads(reading(days("2026-06-27", [4, 4, 4, 1])))
        self.assertEqual((got["through"], got["value"]), ("2026-06-29", 12))

    # MEASURES (feature): nothing published says who wrote a review or how to reach a person, and no source's own error text
    # IF RED (3): stop the release and take the file down; it would publish a person's details
    # SEEN RED: fleet-plugin/kit/tools/readings.py: `"text": scrub(v.get("body"))` -> `"text": v.get("body")`
    def test_no_person_or_private_link_is_published(self):
        raw = reading(days("2026-06-01", [5] * 28),
                      reviews=[{"store": "App Store", "rating": 2, "date": "2026-06-02T00:00:00Z", "title": "Broken", "author": "Pat Q Reviewer",
                                "device": "Pixel 99", "territory": "NZL", "url": "https://play.google.com/console/u/0/developers/777",
                                "body": "It stopped. Write me at pat@mail.test or 303-555-0188 or 07911 123456, or ask @patq"}],
                      mentions=[{"source": "Forum", "date": "2026-06-02", "author": "Sam Poster", "excerpt": "Good app", "url": "https://forum.test/t/1"}])
        raw["sources"]["play_reports"] = {"ok": False, "note": "no access for robot@project.test"}
        raw["health"]["playCrashes"] = [{"type": "CRASH", "cause": "java.lang.IllegalStateException: no user pat@mail.test", "users": 3, "lastSeen": "2026-06-20T00:00:00Z",
                                         "url": "https://play.google.com/console/u/0/developers/777"}]
        raw["sources"]["search_console"] = {"ok": True}
        raw["health"]["searchConsole"] = {"through": "2026-06-27", "pages": [{"key": "https://a.test/?q=pat%40mail.test", "clicks": 9}, {"key": "https://a.test/films", "clicks": 9}],
                                           "queries": [{"key": "+44 7911 123456", "clicks": 9}]}
        _, files = readings.update(Path("/nowhere"), APP, raw, NOW)
        text = "".join(files.values())
        self.assertIn("https://a.test/films", text)
        self.assertIn("It stopped.", text)
        self.assertIn("https://forum.test/t/1", text)
        for private in ("Pat Q", "Pixel 99", "NZL", "console", "777", "mail.test", "555", "7911", "patq", "Sam Poster", "robot"):
            self.assertNotIn(private, text)

    # MEASURES (feature): a split never singles out a handful of people, and still adds up
    # IF RED (3): stop the release; one download in a small country can point at a person
    # SEEN RED: fleet-plugin/kit/tools/readings.py: `FOLD = 5` -> `FOLD = 1`
    def test_a_small_group_is_folded(self):
        raw = reading(days("2026-06-01", [4] * 10))
        raw["health"]["appleDownloads"]["byCountry"] = {"US": 30, "TV": 1, "NU": 2}
        _, files = readings.update(Path("/nowhere"), APP, raw, NOW)
        table = next(t for t in json.loads(files["data/numbers/a.json"])["tables"] if t["id"] == "apple-countries")
        self.assertEqual(table["rows"], [["US", 30], ["Everything else", 10]])

    # MEASURES (function): a level is compared with the day the page names
    # IF RED (3): stop the release; the page would state a figure for a day that had another
    # SEEN RED: fleet-plugin/kit/tools/readings.py: `"prior_on": on}` -> `"prior_on": out["from"]}`
    def test_a_level_names_the_day_it_is_against(self):
        raw = {"generatedAt": "2026-06-30T17:00:00Z", "history": [{"date": f"2026-06-{d:02}", "appleRating": 1 + d / 10} for d in range(1, 31)]}
        got = readings.update(Path("/nowhere"), APP, raw, NOW)[0]["cells"]["apple-rating"]
        self.assertEqual((got["value"], got["prior"], got["prior_on"]), (4, 1.2, "2026-06-02"))

    # MEASURES (function): a figure that is not a number is left out, so the page can still be read
    # IF RED (3): stop the release; one NaN makes the whole data file unreadable in a browser
    # SEEN RED: fleet-plugin/kit/tools/readings.py: ` and abs(v) < 1e15 else None` -> ` else None`
    def test_not_a_number_is_not_kept(self):
        self.assertIsNone(readings.num(float("nan")))
        got = downloads(reading(days("2026-06-01", [5, float("nan"), 7])))
        self.assertEqual((got["value"], got["days"]), (12, 2))

    # MEASURES (feature): an app with no reading gets a row that says so and no empty files
    # IF RED (2): hold the merge; a new fleet would fill with pages that hold nothing
    # SEEN RED: fleet-plugin/kit/tools/readings.py: `has_files = bool(days or state == "read")` -> `has_files = True`
    def test_an_app_without_a_reading(self):
        entry = {k: v for k, v in APP.items() if k not in ("pulse_data", "site")}
        row, files = readings.update(Path("/nowhere"), entry, None, NOW)
        self.assertEqual(files, {})
        self.assertEqual((row["cells"]["apple-downloads"]["state"], row["cells"]["site-visits"]["state"]), ("off", "na"))


class Depth(unittest.TestCase):
    # MEASURES (function): every part the collector writes is drawn or left out for a stated reason
    # IF RED (2): hold the merge; a new part of Pulse would be missing from the page without anyone deciding it
    # SEEN RED: fleet-plugin/kit/tools/readings.py: `"health.issues", "health.tallies",` -> `"health.issues",`
    def test_every_part_of_a_reading_is_accounted_for(self):
        source = (Path(__file__).resolve().parents[3] / "tools" / "pulse_collect.py").read_text()
        health = set(re.findall(r'state\["health"\]\["(\w+)"\]', source))
        top = set(re.findall(r'"(\w+)": (?:\[\]|\{\})', source.split("def blank():")[1].split("\n\n")[0])) - {"health"}
        named = readings.PUBLISHED | set(readings.LEFT_OUT)
        self.assertGreater(len(health), 15)
        self.assertEqual(sorted(({f"health.{k}" for k in health} | top) - named), [])

    # MEASURES (feature): a tally, our posts, and what folks asked for reach the page, without a deleted post or a name
    # IF RED (3): stop the release; the page would lose a number or publish who wrote something
    # SEEN RED: fleet-plugin/kit/tools/readings.py: `and p.get("live") is not False` -> ``
    def test_tallies_posts_and_requests(self):
        raw = reading(days("2026-06-01", [5] * 28),
                      social={"posts": [{"at": "2026-06-20T00:00:00Z", "platform": "bluesky", "title": "Here", "url": "https://bsky.app/p/1", "likes": 2},
                                        {"at": "2026-06-21T00:00:00Z", "platform": "bluesky", "title": "Gone", "url": "https://bsky.app/p/2", "live": False}]},
                      asks=[{"who": "Pat Q Reviewer", "where": "App Store", "date": "2026-06-20", "text": "Please add subtitles"}])
        raw["health"]["tallies"] = {"rooms": {"label": "Rooms", "kinds": ["room"], "daily": [{"date": "2026-06-20", "room": 3}]}}
        raw["sources"]["counter_tallies"] = {"ok": True, "at": "2026-06-30T17:00:00Z"}
        _, files = readings.update(Path("/nowhere"), APP, raw, NOW)
        doc = json.loads(files["data/numbers/a.json"])
        self.assertEqual([s["name"] for s in doc["series"] if s["id"] == "tally-rooms-room"], ["Rooms: room"])
        self.assertEqual([p["text"] for p in doc["posts"]], ["Here"])
        self.assertEqual(doc["asks"], [{"where": "App Store", "date": "2026-06-20", "text": "Please add subtitles"}])
        self.assertNotIn("Pat Q", files["data/numbers/a.json"])

    # MEASURES (function): an app or a first screen over its size limit is reported
    # IF RED (1): fix before the next merge; the page would grow slow on a phone with nobody told
    # SEEN RED: fleet-plugin/kit/tools/readings.py: `if n > APP_LIMIT` -> `if n > APP_LIMIT * 100`
    def test_a_page_over_its_size_is_reported(self):
        import random
        noise = "".join(random.Random(1).choices("abcdefghijklmnopqrstuvwxyz0123456789", k=400_000))
        got = readings.too_big("{}", {"data/numbers/a.json": noise}, page=Path("/nowhere"))
        self.assertEqual([(e["app"], e["source"]) for e in got], [("a", "page size")])
        self.assertEqual(readings.too_big("{}", {"data/numbers/a.json": "{}"}, page=Path("/nowhere")), [])


class Committed(unittest.TestCase):
    # MEASURES (feature): no review's words reach data/fleet.json, which is committed
    # IF RED (1): hold the merge; a deleted review would stay in the repository's history
    # SEEN RED: fleet-plugin/kit/tools/collect.py: `"responded": bool(v.get("responded"))}` -> `"responded": bool(v.get("responded")), "text": v.get("body")}`
    def test_the_committed_summary_has_no_review_words(self):
        import collect
        got = collect.summarize_pulse({"reviews": [{"store": "App Store", "rating": 1, "date": "2026-06-30", "body": "Words a person wrote"}]}, None, NOW)
        self.assertEqual([n["rule"] for n in got["needs"]], ["review-low"])
        self.assertNotIn("Words a person", json.dumps(got))


if __name__ == "__main__":
    unittest.main()
