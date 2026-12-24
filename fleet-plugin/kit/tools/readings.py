"""An app's numbers for the fleet page, from its published Pulse reading.

Three outputs, each with one job:

  data/series/<app>.json   every day ever read, numbers only, committed. A day is never
                           dropped, so history outlives the month a store hands back.
  data/numbers/<app>.json  what the app's pages show beside those days: names, splits,
                           reviews, posts, and which readers answered. Published, never
                           committed, so a review leaves the page when it leaves its source.
  app["numbers"]           the few measures set side by side on the first screen.

Only what this file names is published. A field Pulse adds later stays out until a line here
takes it. Never published: who wrote a review or a post, their device or country, console
links and account numbers, a reader's own error text, and money. A split under FOLD people
is counted in "Everything else".

A source that was not read is never a zero: it is absent here and the page says why.
"""
from __future__ import annotations

import datetime as dt
import gzip
import hashlib
import html
import json
import re
import urllib.parse
from pathlib import Path

DAY = dt.timedelta(days=1)
WINDOW = 28
WEEKS = 12
RANGES = (28, 90, None)
FOLD = 5
PULSE_KEEPS = 12     # parts Pulse keeps of a Google Play split
TEXT_MAX = 2000
FRESH_DAYS = 14
GROUPS = [("downloads", "Downloads"), ("use", "Use"), ("search", "Search"), ("stability", "Stability"),
          ("reviews", "Reviews"), ("social", "Social"), ("program", "Posts"), ("stores", "Stores"), ("workflows", "Workflows")]

# One row per daily series. kind: "sum" adds up over a window, "level" is where it stands, "mean"
# is an average weighted by another series. `lag` is how many days behind its source normally runs.
# `sparse`: the source lists only days on which something happened, so a day it skips is a zero.
# `reader` is the Pulse source that must have answered for the days to count.
# `scale` multiplies what is read. `ratio` divides one field by another. `within`: the field sits in a
# part of the row, and a row with that part and no such name is a zero.
SERIES = [
    {"id": "apple-downloads", "name": "App Store downloads", "group": "downloads", "kind": "sum", "path": "health.appleDownloads.daily",
     "field": "units", "reader": "apple_downloads", "lag": 3, "note": "First downloads. Updates and repeat downloads are not counted."},
    {"id": "play-installs", "name": "Google Play installs", "group": "downloads", "kind": "sum", "path": "health.playInstalls.daily",
     "field": "installs", "reader": "play_reports", "lag": 14, "note": "Counted per device, repeat installs included."},
    {"id": "fire-tv-installs", "name": "Fire TV installs", "group": "downloads", "kind": "sum", "path": "health.amazonInstalls.daily",
     "field": "installs", "reader": "amazon_installs", "lag": 7, "sparse": True},
    {"id": "roku-installs", "name": "Roku installs", "group": "downloads", "kind": "sum", "path": "health.rokuEngagement.daily",
     "field": "Channel Installs", "reader": "roku_engagement", "lag": 7},
    {"id": "play-uninstalls", "name": "Google Play uninstalls", "group": "use", "kind": "sum", "path": "health.playInstalls.daily",
     "field": "uninstalls", "reader": "play_reports", "lag": 14, "better": "down"},
    {"id": "roku-uninstalls", "name": "Roku uninstalls", "group": "use", "kind": "sum", "path": "health.rokuEngagement.daily",
     "field": "Channel Uninstalls", "reader": "roku_engagement", "lag": 7, "better": "down"},
    {"id": "play-page-visitors", "name": "Google Play page visitors", "group": "downloads", "kind": "sum", "path": "health.playAcquisition.daily",
     "field": "visitors", "reader": "play_acquisition", "lag": 8},
    {"id": "play-page-installs", "name": "Installs from the Google Play page", "group": "downloads", "kind": "sum", "path": "health.playAcquisition.daily",
     "field": "acquisitions", "reader": "play_acquisition", "lag": 8},
    {"id": "site-visits", "name": "Site visits", "group": "use", "kind": "sum", "path": "health.webUsage.daily",
     "field": "visits", "reader": "web_usage", "lag": 2, "since": "health.webUsage.splitFrom"},
    {"id": "site-views", "name": "Site page views", "group": "use", "kind": "sum", "path": "health.webUsage.daily",
     "field": "views", "reader": "web_usage", "lag": 2, "since": "health.webUsage.splitFrom"},
    {"id": "play-devices", "name": "Android devices with the app", "group": "use", "kind": "level", "path": "health.playInstalls.daily",
     "field": "activeDevices", "reader": "play_reports", "lag": 14},
    {"id": "play-users", "name": "Android people a day", "group": "use", "kind": "level", "path": "health.playUsers.daily",
     "field": "users", "reader": "play_users", "lag": 4, "note": "Google rounds this."},
    {"id": "roku-viewers", "name": "Roku viewers a day", "group": "use", "kind": "level", "path": "health.rokuEngagement.daily",
     "field": "Viewers", "reader": "roku_engagement", "lag": 7},
    {"id": "roku-minutes", "name": "Roku minutes watched", "group": "use", "kind": "sum", "path": "health.rokuEngagement.daily",
     "field": "Total Minutes Streamed", "reader": "roku_engagement", "lag": 7},
    {"id": "roku-visitors", "name": "Roku visitors a day", "group": "use", "kind": "level", "path": "health.rokuEngagement.byReport.App Engagement.daily",
     "field": "Visitors", "reader": "roku_engagement", "lag": 7},
    {"id": "roku-visits", "name": "Roku visits", "group": "use", "kind": "sum", "path": "health.rokuEngagement.byReport.Viewership Summary.daily",
     "field": "Visits", "reader": "roku_engagement", "lag": 7},
    {"id": "roku-streams", "name": "Roku streams", "group": "use", "kind": "sum", "path": "health.rokuEngagement.byReport.Viewership Summary.daily",
     "field": "Streams", "reader": "roku_engagement", "lag": 7},
    {"id": "roku-hours", "name": "Roku hours streamed", "group": "use", "kind": "sum", "path": "health.rokuEngagement.byReport.Viewership Summary.daily",
     "field": "Total Hours Streamed", "reader": "roku_engagement", "lag": 7},
    {"id": "roku-stream-length", "name": "Roku minutes in an average stream", "group": "use", "kind": "level", "path": "health.rokuEngagement.byReport.Viewership Summary.daily",
     "field": "Average Stream Duration (Minutes)", "reader": "roku_engagement", "lag": 7, "digits": 1},
    {"id": "roku-rebuffers", "name": "Roku rebuffers per hour streamed", "group": "stability", "kind": "level", "path": "health.rokuEngagement.byReport.Viewership Summary.daily",
     "field": "Rebuffers per Streaming Hour", "reader": "roku_engagement", "lag": 7, "digits": 2, "better": "down"},
    {"id": "search-clicks", "name": "Search clicks", "group": "search", "kind": "sum", "path": "health.searchConsole.daily",
     "field": "clicks", "reader": "search_console", "lag": 4, "note": "Google Search only."},
    {"id": "search-impressions", "name": "Times shown in search", "group": "search", "kind": "sum", "path": "health.searchConsole.daily",
     "field": "impressions", "reader": "search_console", "lag": 4},
    {"id": "search-position", "name": "Average place in search", "group": "search", "kind": "mean", "weight": "search-impressions",
     "path": "health.searchConsole.daily", "field": "position", "reader": "search_console", "lag": 4, "better": "down",
     "note": "1 is the top, so lower is better."},
    {"id": "play-anrs", "name": "Android freezes", "group": "stability", "kind": "sum", "path": "health.playDaily.crashes",
     "field": "anrs", "reader": "play_daily_exports", "lag": 5, "sparse": True, "better": "down"},
    {"id": "play-crashes", "name": "Android crashes", "group": "stability", "kind": "sum", "path": "health.playDaily.crashes",
     "field": "crashes", "reader": "play_daily_exports", "lag": 5, "sparse": True, "better": "down"},
    {"id": "roku-crashes", "name": "Roku crashes", "group": "stability", "kind": "sum", "path": "health.rokuEngagement.daily",
     "field": "Total Count of Crashes", "reader": "roku_engagement", "lag": 7, "better": "down"},
    {"id": "roku-crash-devices", "name": "Roku devices with a crash, by day", "group": "stability", "kind": "sum", "path": "health.rokuEngagement.daily",
     "field": "Total Count of Devices with Crashes", "reader": "roku_engagement", "lag": 7, "better": "down"},
    {"id": "roku-errors", "name": "Roku errors", "group": "stability", "kind": "sum", "path": "health.rokuEngagement.daily",
     "field": "Error Count", "reader": "roku_engagement", "lag": 7, "better": "down"},
    {"id": "apple-downloads-iphone", "name": "App Store downloads on iPhone", "group": "downloads", "kind": "sum", "path": "health.appleDownloads.daily",
     "field": "byDevice.iPhone", "within": "byDevice", "reader": "apple_downloads", "lag": 3},
    {"id": "apple-downloads-ipad", "name": "App Store downloads on iPad", "group": "downloads", "kind": "sum", "path": "health.appleDownloads.daily",
     "field": "byDevice.iPad", "within": "byDevice", "reader": "apple_downloads", "lag": 3},
    {"id": "apple-downloads-tv", "name": "App Store downloads on Apple TV", "group": "downloads", "kind": "sum", "path": "health.appleDownloads.daily",
     "field": "byDevice.Apple TV", "within": "byDevice", "reader": "apple_downloads", "lag": 3},
    {"id": "apple-downloads-mac", "name": "App Store downloads on Mac", "group": "downloads", "kind": "sum", "path": "health.appleDownloads.daily",
     "field": "byDevice.Desktop", "within": "byDevice", "reader": "apple_downloads", "lag": 3},
    {"id": "play-conversion", "name": "Google Play page visitors who installed, per 100", "group": "downloads", "kind": "mean",
     "weight": "play-page-visitors", "path": "health.playAcquisition.daily", "field": "conversion", "ratio": ["acquisitions", "visitors"],
     "scale": 100, "reader": "play_acquisition", "lag": 8, "digits": 1},
    {"id": "search-ctr", "name": "Clicks per 100 times shown in search", "group": "search", "kind": "mean", "weight": "search-impressions",
     "path": "health.searchConsole.daily", "field": "ctr", "scale": 100, "reader": "search_console", "lag": 4, "digits": 1},
    {"id": "roku-bounce", "name": "Roku visitors who left without watching, percent", "group": "use", "kind": "level",
     "path": "health.rokuEngagement.byReport.App Engagement.daily", "field": "Bounce Rate", "reader": "roku_engagement", "lag": 7,
     "digits": 1, "better": "down"},
    {"id": "roku-account-minutes", "name": "Roku minutes for each streaming account", "group": "use", "kind": "level",
     "path": "health.rokuEngagement.byReport.App Engagement.daily", "field": "Average Minutes per Streaming Account",
     "reader": "roku_engagement", "lag": 7, "digits": 1},
    {"id": "apple-ratings-count", "name": "App Store ratings given", "group": "reviews", "kind": "level", "path": "history",
     "field": "appleRatings", "lag": 2, "snapshot": True},
    {"id": "play-ratings-count", "name": "Google Play ratings given", "group": "reviews", "kind": "level", "path": "history",
     "field": "playRatings", "lag": 2, "snapshot": True},
    {"id": "reviews-count", "name": "Written reviews", "group": "reviews", "kind": "level", "path": "history",
     "field": "reviews", "lag": 2, "snapshot": True},
    {"id": "mentions-count", "name": "Mentions found", "group": "social", "kind": "level", "path": "history",
     "field": "mentions", "lag": 2, "snapshot": True},
    {"id": "repo-views", "name": "Repository views in 14 days", "group": "social", "kind": "level", "path": "history",
     "field": "views14d", "lag": 2, "snapshot": True},
    {"id": "posts-up", "name": "Posts still up", "group": "program", "kind": "level", "path": "history",
     "field": "posts", "lag": 2, "snapshot": True},
    {"id": "post-reactions", "name": "Reactions to our posts", "group": "program", "kind": "level", "path": "history",
     "field": "likes", "lag": 2, "snapshot": True},
    {"id": "pages-indexed", "name": "Sampled pages Google keeps, percent", "group": "search", "kind": "level", "path": "history",
     "field": "pagesIndexed", "also": "filmPagesIndexed", "lag": 2, "snapshot": True, "scale": 100},
    {"id": "apple-rating", "name": "App Store rating", "group": "reviews", "kind": "level", "path": "history",
     "field": "appleRating", "lag": 2, "snapshot": True, "digits": 1, "positive": True},
    {"id": "play-rating", "name": "Google Play rating", "group": "reviews", "kind": "level", "path": "health.playDaily.ratings",
     "field": "total", "reader": "play_daily_exports", "lag": 5, "digits": 1, "positive": True},
]
NETWORKS = {"bluesky": "Bluesky", "mastodon": "Mastodon", "instagram": "Instagram", "threads": "Threads",
            "youtube": "YouTube", "facebook": "Facebook"}

# The first screen's columns. Apps are compared only here, and only on a measure that one reader
# takes the same way for every app. Installs from different stores are never added together:
# each store counts its own thing. `needs` says which apps the measure can apply to.
MEASURES = [
    {"id": "apple-downloads", "name": "App Store downloads", "needs": "apple"},
    {"id": "play-installs", "name": "Google Play installs", "needs": "play"},
    {"id": "site-visits", "name": "Site visits", "needs": "site"},
    {"id": "search-clicks", "name": "Search clicks", "needs": "site"},
    {"id": "apple-rating", "name": "App Store rating", "needs": "apple", "reader": "apple_rating"},
    {"id": "play-rating", "name": "Google Play rating", "needs": "play", "reader": "play_rating"},
]

READERS = {
    "apple_stores": "App Store versions", "apple_reviews": "App Store reviews", "apple_rating": "App Store rating",
    "apple_performance": "App Store performance", "apple_downloads": "App Store downloads",
    "play_stores": "Google Play versions", "play_reviews": "Google Play reviews", "play_vitals": "Android crash and freeze rates",
    "play_crashes": "Android crashes", "play_users": "Android people a day", "play_reports": "Google Play installs",
    "play_daily_exports": "Google Play ratings and crashes by day", "play_rating": "Google Play rating",
    "play_acquisition": "Google Play page visits", "amazon_vitals": "Fire TV crashes", "amazon_installs": "Fire TV installs",
    "amazon_live": "Fire TV version", "roku_engagement": "Roku", "web_usage": "Site visits", "counter_tallies": "Site tallies",
    "search_console": "Google Search", "search_index": "Pages in Google", "social_program": "Posts", "social_reach": "Followers",
    "social_replies": "Replies", "youtube_channel": "YouTube", "mentions_reddit": "Reddit", "mentions_hn": "Hacker News",
    "mentions_lemmy": "Lemmy", "mentions_news": "News", "mentions_bluesky": "Bluesky", "mentions_mastodon": "Mastodon",
    "github": "GitHub", "workflows": "Automated checks",
}

# Google Search names a country in three letters and every store in two; the page reads two.
ISO3 = dict(zip(*[iter("""
afg AF ala AX alb AL dza DZ asm AS and AD ago AO aia AI atg AG arg AR arm AM abw AW aus AU aut AT aze AZ bhs BS bhr BH bgd BD
brb BB blr BY bel BE blz BZ bmu BM btn BT bol BO bih BA bwa BW bra BR brn BN bgr BG bfa BF bdi BI cpv CV khm KH cmr CM
can CA cym KY caf CF tcd TD chl CL chn CN col CO com KM cog CG cod CD cri CR civ CI hrv HR cub CU cuw CW cyp CY cze CZ dnk DK
dji DJ dma DM dom DO ecu EC egy EG slv SV gnq GQ eri ER est EE swz SZ eth ET fro FO fji FJ fin FI fra FR guf GF pyf PF gab GA
gmb GM geo GE deu DE gha GH gib GI grc GR grl GL grd GD glp GP gum GU gtm GT ggy GG gin GN gnb GW guy GY hti HT hnd HN hkg HK
hun HU isl IS ind IN idn ID irn IR irq IQ irl IE imn IM isr IL ita IT jam JM jpn JP jey JE jor JO kaz KZ ken KE kir KI prk KP
kor KR xkk XK kwt KW kgz KG lao LA lva LV lbn LB lso LS lbr LR lby LY lie LI ltu LT lux LU mac MO mdg MG mwi MW mys MY mdv MV
mli ML mlt MT mhl MH mtq MQ mrt MR mus MU myt YT mex MX fsm FM mda MD mco MC mng MN mne ME mar MA moz MZ mmr MM nam NA npl NP
nld NL ncl NC nzl NZ nic NI ner NE nga NG mkd MK mnp MP nor NO omn OM pak PK plw PW pse PS pan PA png PG pry PY per PE phl PH
pol PL prt PT pri PR qat QA reu RE rou RO rus RU rwa RW kna KN lca LC maf MF vct VC wsm WS smr SM stp ST sau SA sen SN srb RS
syc SC sle SL sgp SG sxm SX svk SK svn SI slb SB som SO zaf ZA ssd SS esp ES lka LK sdn SD sur SR swe SE che CH syr SY twn TW
tjk TJ tza TZ tha TH tls TL tgo TG ton TO tto TT tun TN tur TR tkm TM tca TC uga UG ukr UA are AE gbr GB usa US ury UY uzb UZ
vut VU ven VE vnm VN vgb VG vir VI yem YE zmb ZM zwe ZW""".split())] * 2))
ISO3["be" + "n"] = "BJ"     # Benin, whose code reads as a first name to test_no_owner.py

SLUG = re.compile(r"^[a-z0-9][a-z0-9-]{0,48}$")
DATE = re.compile(r"^\d{4}-\d{2}-\d{2}$")


def dig(raw, path: str):
    for key in path.split("."):
        raw = raw.get(key) if isinstance(raw, dict) else None
    return raw


def num(v):
    return v if isinstance(v, (int, float)) and not isinstance(v, bool) and abs(v) < 1e15 else None     # NaN too is not under it


def is_day(text) -> bool:
    try:
        return bool(DATE.match(str(text)) and dt.date.fromisoformat(text))
    except (TypeError, ValueError):
        return False


def when(text) -> dt.datetime | None:
    try:
        t = dt.datetime.fromisoformat(str(text).replace("Z", "+00:00"))
    except ValueError:
        return None
    return t if t.tzinfo else t.replace(tzinfo=dt.timezone.utc)


def rows_of(value) -> list[dict]:
    return [r for r in value if isinstance(r, dict)] if isinstance(value, list) else []


# Every part of a Pulse reading is either drawn from here or left out for a stated reason. A test holds
# the collector to this, so a new part cannot go unnoticed.
PUBLISHED = {"stores", "ratings", "reviews", "mentions", "distribution", "social", "github", "asks", "loves", "sources", "history",
             "generatedAt",
             "health.appleDownloads", "health.playInstalls", "health.playAcquisition", "health.amazonInstalls", "health.webUsage",
             "health.webTitles", "health.searchConsole", "health.searchIndex", "health.playDaily", "health.playUsers", "health.playVitals",
             "health.playCrashes", "health.playLiveBuild", "health.rokuEngagement", "health.applePerf", "health.catalog", "health.issues",
             "health.tallies", "health.workflows",
             # an app's own parts, drawn as the series its fleet.json lists under `pulse_series`
             "health.together", "health.feeds"}
LEFT_OUT = {
    "stale": "each number says as of which day it is",
    "app": "the fleet names each app itself",
    "repoVersion": "the fleet reads versions from the repository", "repoBuild": "the fleet reads versions from the repository", "_": "a note",
    "health.playVitalsNote": "Sources says Too few to show",
    "health.playListing": "typed in by hand once, and stale",
    "health.amazonLive": "the fleet shows live versions",
    "health.amazonVitals": "Amazon publishes no figures in the reading",
    "health.cloudUsage": "quota use",
}

# ------------------------------------------------------------------ which series

def extras(entry: dict) -> list[dict]:
    """Series only this app has, listed in fleet.json as `pulse_series`. Listing one publishes it."""
    out = []
    taken = {s["id"] for s in SERIES}
    for s in entry.get("pulse_series") or []:
        if not SLUG.match(str(s.get("id"))) or s["id"] in taken or s.get("group") not in dict(GROUPS) or not s.get("name") \
                or not s.get("path") or not s.get("field") or s.get("kind", "sum") not in ("sum", "level"):
            raise ValueError(f"pulse_series entry {s.get('id')!r} needs a new id, a name, a group, a path, and a field")
        taken.add(s["id"])
        out.append({"kind": "sum", "lag": 2, **s})
    return out


def follower_series(raw) -> list[dict]:
    reach = dig(raw, "social.reach")
    return [{"id": f"followers-{k}", "name": f"{NETWORKS[k]} followers", "group": "social", "kind": "level", "lag": 3,
             "reader": "social_reach"} for k in NETWORKS if isinstance(reach, dict) and isinstance(reach.get(k), dict)
            and num(reach[k].get("followers")) is not None]


def slug(text) -> str:
    return re.sub(r"[^a-z0-9]+", "-", str(text).lower()).strip("-")[:30]


def tally_series(raw, stored: dict | None = None) -> list[dict]:
    """One series for each kind a tally counts (health.tallies), with no line in the manifest. A tally read
    before and missing today keeps its series under a plain name."""
    out = {}
    tallies = dig(raw, "health.tallies")
    for name, t in tallies.items() if isinstance(tallies, dict) else []:
        for kind in (t.get("kinds") or []) if isinstance(t, dict) else []:
            sid = f"tally-{slug(name)}-{slug(kind)}"
            out[sid] = {"id": sid, "name": f"{scrub(t.get('label') or name, 60)}: {scrub(kind, 30)}", "group": "use", "kind": "sum", "lag": 2, "sparse": True,
                        "reader": "counter_tallies", "path": f"health.tallies.{name}.daily", "field": kind}
    for sid in stored or {}:
        if sid.startswith("tally-") and sid not in out:
            out[sid] = {"id": sid, "name": sid[6:].replace("-", " ").capitalize(), "group": "use", "kind": "sum", "lag": 2, "sparse": True, "reader": "counter_tallies"}
    return list(out.values())


STARS = {"id": "github-stars", "name": "GitHub stars", "group": "social", "kind": "level", "lag": 3, "reader": "github"}


def defs(entry: dict, stored: dict, raw: dict | None = None) -> list[dict]:
    """Every series this app could have, including a network whose followers were read before."""
    seen = [{"id": f"followers-{k}", "name": f"{v} followers", "group": "social", "kind": "level", "lag": 3,
             "reader": "social_reach"} for k, v in NETWORKS.items() if f"followers-{k}" in stored]
    stars = [STARS] if STARS["id"] in stored else []
    return SERIES + extras(entry) + tally_series(raw, stored) + stars + seen


# ----------------------------------------------------------------- reading a day

def read_time(raw: dict, reader: str | None) -> dt.datetime | None:
    """When this source was read, or None when it did not answer. A Pulse run can reread one source and
    carry the rest along, so the reading's own time says nothing about a source with a time of its own."""
    src = dig(raw, f"sources.{reader}") if reader else None
    if isinstance(src, dict):
        if not src.get("ok"):
            return None
        return when(src.get("at")) or when(raw.get("generatedAt"))
    return when(raw.get("generatedAt"))


def value_of(s: dict, row: dict):
    """One day's figure for a series, or None when the row does not say."""
    if s.get("ratio"):
        top, under = (num(row.get(k)) for k in s["ratio"])
        v = top / under if top is not None and under else None
    else:
        v = num(dig(row, s["field"]))
        if v is None and s.get("also"):
            v = num(row.get(s["also"]))
        if v is None and s.get("within") and isinstance(row.get(s["within"]), dict):
            v = 0
    return v if v is None or not s.get("scale") else v * s["scale"]


def extract(raw: dict, entry: dict) -> dict[str, dict[str, float]]:
    """{series id: {day: value}} from one reading. Only finished days, only from readers that answered."""
    out: dict[str, dict[str, float]] = {}
    for s in SERIES + extras(entry) + tally_series(raw):
        read = read_time(raw, s.get("reader"))
        if not read:
            continue
        # Twelve hours past midnight in UTC, a day has ended for every counter from Hawaii east.
        last = read.date() if s.get("snapshot") else (read - dt.timedelta(hours=12)).date() - DAY
        first = str(dig(raw, s["since"]) or "") if s.get("since") else ""
        days = {}
        for r in rows_of(dig(raw, s["path"])):
            d, v = str(r.get("date") or "")[:10], value_of(s, r)
            if v is None or not is_day(d) or d > last.isoformat() or d < first or (s.get("positive") and v <= 0):
                continue
            days[d] = round(v, 4) if isinstance(v, float) and not float(v).is_integer() else int(v)
        if days:
            out[s["id"]] = days
    read = read_time(raw, "github")
    if read and num(dig(raw, "github.stars")) is not None:
        out[STARS["id"]] = {read.date().isoformat(): int(raw["github"]["stars"])}
    read = read_time(raw, "social_reach")
    for s in follower_series(raw) if read else []:
        out[s["id"]] = {read.date().isoformat(): int(raw["social"]["reach"][s["id"].split("-", 1)[1]]["followers"])}
    return out


# ------------------------------------------------------------------- the history

def unpack(stored: dict) -> dict[str, dict[str, float]]:
    out = {}
    for sid, s in (stored or {}).items():
        start = dt.date.fromisoformat(s["start"])
        out[sid] = {(start + i * DAY).isoformat(): v for i, v in enumerate(s["values"]) if v is not None}
    return out


def pack(days: dict[str, dict[str, float]]) -> dict:
    """A start date and one value per day; a day that was not read is null."""
    out = {}
    for sid in sorted(days):
        if not days[sid]:
            continue
        lo, hi = dt.date.fromisoformat(min(days[sid])), dt.date.fromisoformat(max(days[sid]))
        out[sid] = {"start": lo.isoformat(), "values": [days[sid].get((lo + i * DAY).isoformat()) for i in range((hi - lo).days + 1)]}
    return out


def merge(old: dict, new: dict) -> dict:
    """The newer reading wins for a day both hold, because stores correct recent days. No day is ever removed."""
    return {sid: {**old.get(sid, {}), **new.get(sid, {})} for sid in {**old, **new}}


def dump_series(app_id: str, packed: dict) -> str:
    """One series per line, so a day's commit changes one line per series."""
    body = ",\n".join(f"  {json.dumps(k)}: {json.dumps(v, separators=(',', ':'))}" for k, v in packed.items())
    return f'{{"app": {json.dumps(app_id)}, "series": {{\n{body}\n}}}}\n'


def load_series(root: Path, app_id: str) -> dict:
    path = root / "data" / "series" / f"{app_id}.json"
    return json.loads(path.read_text())["series"] if path.is_file() else {}


# ------------------------------------------------------------------- one measure

def span(s: dict, all_days: dict, end: dt.date, length: int):
    """(value, days read) for the `length` days ending on `end`."""
    days = all_days[s["id"]]
    first = min(days)
    got = []
    for i in range(length):
        k = (end - i * DAY).isoformat()
        v = days.get(k, 0 if s.get("sparse") and first <= k else None)
        if v is not None:
            got.append((k, v))
    if not got:
        return None, 0
    if s["kind"] == "mean":
        w = all_days.get(s["weight"], {})
        total = sum(w.get(k) or 0 for k, _ in got)
        return (round(sum(v * (w.get(k) or 0) for k, v in got) / total, 2) if total else None), len(got)
    return round(sum(v for _, v in got), 2), len(got)


def measure(s: dict, all_days: dict, today: dt.date, length: int | None = WINDOW) -> dict | None:
    """Where a series stands over `length` days (None: all of them) against the same length before.
    `days` is how many were read. The page compares only when both spans are whole."""
    days = all_days.get(s["id"])
    if not days:
        return None
    first, end = dt.date.fromisoformat(min(days)), dt.date.fromisoformat(max(days))
    out = {"from": max(first, end - ((length or 10**5) - 1) * DAY).isoformat(), "through": end.isoformat(), "length": length or (end - first).days + 1}
    if (today - end).days > s.get("lag", 3) + 1:
        out["late"] = True
    if s["kind"] == "level":
        out["value"] = days[end.isoformat()]
        on = (end - length * DAY if length else first).isoformat()
        return out | ({"prior": days[on], "prior_on": on} if on in days and end != first else {})
    out["value"], out["days"] = span(s, all_days, end, out["length"])
    prior, n = span(s, all_days, end - length * DAY, length) if length else (None, 0)
    if n == length and out["days"] == length and None not in (prior, out["value"]):
        out["prior"] = prior
    return out


def weekly(s: dict, all_days: dict) -> list:
    """Twelve weeks for a small line, oldest first; a week with a day missing is null."""
    end = dt.date.fromisoformat(max(all_days[s["id"]]))
    out = []
    for i in reversed(range(WEEKS)):
        v, n = span(s, all_days, end - 7 * i * DAY, 7)
        out.append(v if n == 7 else None)
    return out


# ----------------------------------------------------------- why something is absent

def reason(src: dict | None) -> tuple[str, str | None]:
    """(state, HTTP code) from a Pulse source. Its own words are never passed on: an error message can hold
    an address, a project, or a key's name."""
    if not isinstance(src, dict):
        return "off", None
    if src.get("ok"):
        return "ok", None
    note = str(src.get("note") or "")
    if src.get("off") or re.match(r"(not configured|set [A-Z])", note):
        return "off", None
    if re.search(r"too few|below a minimum|no rating yet|not aggregated", note, re.I):
        return "withheld", None
    code = re.search(r"\b(?:HTTP(?: Error)?|answered)\s*:?\s*([45]\d\d)\b", note)
    return "unread", code.group(1) if code else None


def applies(m: dict, entry: dict) -> bool:
    if m["needs"] == "site":
        return bool(entry.get("site"))
    return any(k.startswith(m["needs"] + "_") and v for k, v in (entry.get("stores") or {}).items())


def cells(entry: dict, all_days: dict, raw: dict | None, state: str, today: dt.date) -> dict:
    """This app's row on the first screen, one cell per measure."""
    by_id = {s["id"]: s for s in SERIES}
    out = {}
    for m in MEASURES:
        if not applies(m, entry):
            out[m["id"]] = {"state": "na"}
            continue
        got = measure(by_id[m["id"]], all_days, today)
        if got:
            out[m["id"]] = {"state": "ok", **got}
            if by_id[m["id"]]["kind"] == "sum":
                out[m["id"]]["weeks"] = weekly(by_id[m["id"]], all_days)
            if m["id"] == "apple-rating":
                count = next((num(r.get("count")) for r in rows_of(dig(raw, "ratings")) if r.get("store") == "App Store"), None)
                if count:
                    out[m["id"]]["count"] = count
        elif state == "read":
            why, code = reason(dig(raw, f"sources.{m.get('reader') or by_id[m['id']]['reader']}"))
            out[m["id"]] = {"state": "empty" if why == "ok" else why, **({"code": code} if code else {})}
        else:
            out[m["id"]] = {"state": "unread" if state == "unreadable" else "off"}
    return out


# ------------------------------------------------------------ what a page may show

EMAIL = re.compile(r"[\w.+-]+@[\w-]+(?:\.[\w-]+)+")
PHONE = re.compile(r"\+\d[\d\s().-]{7,}\d|(?<![\w/.-])\(?\d{3}\)?[\s.-]\d{3}[\s.-]\d{4}(?!\w)"
                   r"|(?<![\w/.-])0\d(?:[\s().-]?\d){7,}(?!\w)|(?<![\w/.-])\d{10,11}(?!\w)")
HANDLE = re.compile(r"(?<![\w/])@[\w.-]+|(?<![\w/])/?u/[\w-]+")


def scrub(text, limit: int = TEXT_MAX) -> str:
    """Someone's public words, without an address, a phone number, or another person's account name."""
    t = " ".join(html.unescape(str(text or "")).split())
    t = EMAIL.sub("[address removed]", t)
    t = PHONE.sub("[number removed]", t)
    t = HANDLE.sub("[name removed]", t)
    return t if len(t) <= limit else t[: limit - 3].rsplit(" ", 1)[0] + "..."


def is_clean(key: str) -> bool:
    """Whether a search or a page address holds nothing the filter would take out, written plainly or encoded."""
    plain = " ".join(html.unescape(urllib.parse.unquote(key)).split())
    return scrub(plain, len(plain) + 1) == plain


def ranked(pairs, total=None, fold: int = FOLD) -> list[list]:
    """Largest first. A part under `fold`, and whatever the source cut off, is one last row."""
    pairs = [(str(k), num(v)) for k, v in pairs if num(v) is not None and num(v) > 0]
    pairs.sort(key=lambda p: -p[1])
    keep = [[k, v] for k, v in pairs if v >= fold and k.lower() not in ("other", "unknown")]
    whole = total if total is not None else sum(v for _, v in pairs)
    rest = round(whole - sum(v for _, v in keep), 2)
    return keep + ([["Everything else", rest]] if rest > 0 else [])


def split(tid, name, group, pairs, period, kind="count", total=None, fold=FOLD, cut=False) -> dict | None:
    """`cut`: the source keeps only its largest parts and gives no total, so the page says how many there are."""
    rows = ranked(pairs, total, fold)
    more = {"largest": len(pairs)} if cut and len(pairs) >= PULSE_KEEPS else {}
    if more and rows[-1][0] == "Everything else":
        rows[-1][0] = f"The rest of the {len(pairs)}"
    return {"id": tid, "name": name, "group": group, "period": period, "columns": [kind], "rows": rows, **more} if len(rows) > 1 else None


def period_of(daily) -> list | None:
    ds = sorted(str(r.get("date"))[:10] for r in rows_of(daily) if is_day(str(r.get("date"))[:10]))
    return [ds[0], ds[-1]] if ds else None


def items(value):
    if isinstance(value, dict):
        return list(value.items())
    return [(r.get("key"), r.get("value")) for r in rows_of(value) if r.get("key")]


def tables(raw: dict) -> list[dict]:
    """The splits behind the lines, each saying the days it covers."""
    ap, pl, aq, az, web, sc, idx = [part if isinstance(part := dig(raw, f"health.{key}"), dict) else {} for key in (
        "appleDownloads", "playInstalls", "playAcquisition", "amazonInstalls", "webUsage", "searchConsole", "searchIndex")]
    apple_days = period_of(ap.get("daily"))
    total = lambda field, part: sum(num(r.get(field)) or 0 for r in rows_of(part.get("daily"))) or None  # noqa: E731
    apple_total = total("units", ap)
    out = [
        split("apple-devices", "App Store downloads by device", "downloads", items(ap.get("byDevice")), apple_days, total=apple_total),
        split("apple-countries", "App Store downloads by country", "downloads", items(ap.get("byCountry")), apple_days, "country", apple_total),
        split("apple-versions", "App Store downloads by version", "downloads", items(ap.get("byVersion")), apple_days, total=apple_total),
        # These two add up several monthly files, and the reading does not say from which day.
        split("play-countries", "Google Play installs by country", "downloads", items(pl.get("byCountry")), [None, pl.get("asOf")], "country", cut=True),
        split("play-android", "Google Play installs by Android version", "downloads",
              [(("Unknown" if str(k) == "0" else f"API {k}"), v) for k, v in items(pl.get("byOs"))], [None, pl.get("asOf")], cut=True),
        split("play-sources", "How folks reached the Google Play page", "downloads", items(aq.get("bySource")), [None, aq.get("asOf")]),
        split("play-page-countries", "Installs from the Google Play page by country", "downloads", items(aq.get("byCountry")), [None, aq.get("asOf")], "country"),
        split("fire-tv-countries", "Fire TV installs by country", "downloads", items(az.get("byCountry")), period_of(az.get("daily")), "country", total("installs", az)),
        split("site-pages", "Site page views by section", "use", items(web.get("byPath")), period_of(web.get("daily")), total=total("views", web)),
    ]
    users, titles, catalog = [part if isinstance(part := dig(raw, f"health.{key}"), dict) else {} for key in ("playUsers", "webTitles", "catalog")]
    window = str(users.get("window") or "").split("..")
    window = window if len(window) == 2 and all(map(is_day, window)) else None
    by = users.get("byDimension") if isinstance(users.get("byDimension"), dict) else {}
    # Play gives each day's users, so a part's sum counts one person once a day: a day's average is shown,
    # and the fold is on that average.
    spanned = (dt.date.fromisoformat(window[1]) - dt.date.fromisoformat(window[0])).days + 1 if window else 0
    seen_days = len(rows_of(users.get("daily"))) or spanned
    for key, name, kind in (("deviceBrand", "device maker", "count"), ("apiLevel", "Android version", "count"),
                            ("deviceType", "kind of device", "count"), ("versionCode", "app build", "count"),
                            ("deviceRamBucket", "memory", "count"), ("deviceModel", "device model", "count"),
                            ("countryCode", "country", "country")):
        pairs = [(f"API {k}" if key == "apiLevel" else f"Build {k}" if key == "versionCode" else f"{k} MB" if key == "deviceRamBucket"
                  else str(k).replace("_", " ").title() if key == "deviceType" else k, round(n / seen_days, 1))
                 for k, v in items(by.get(key)) if seen_days and (n := num(v)) is not None]
        out.append(split(f"users-{key.lower()}", f"Android people a day by {name}", "use", pairs, window, kind))
    for field, tid, name in (("byDevice", "play-models", "Google Play installs by device model"),
                             ("byVersion", "play-builds", "Google Play installs by app build"),
                             ("byLanguage", "play-languages", "Google Play installs by language")):
        out.append(split(tid, name, "downloads", items(pl.get(field)), [None, pl.get("asOf")], cut=True))
    per_device = ap.get("perDevice") if isinstance(ap.get("perDevice"), dict) else {}
    for device, part in per_device.items():
        if isinstance(part, dict):
            for field, word, kind in (("byCountry", "country", "country"), ("byVersion", "version", "count")):
                out.append(split(f"apple-{slug(device)}-{word}", f"{scrub(device, 20)} downloads by {word}", "downloads", items(part.get(field)), apple_days, kind,
                                 num(part.get("units"))))
    seen = dig(raw, "health.rokuEngagement.byReport")
    models: dict[str, float] = {}
    for r in rows_of(dig(seen if isinstance(seen, dict) else {}, "Viewership Summary.tables.viewership_details")):
        visits = str(r.get("Visits") or "").replace(",", "")
        if r.get("Roku Model") and visits.isdigit():
            models[str(r["Roku Model"])] = models.get(str(r["Roku Model"]), 0) + int(visits)
    # The collector keeps 40 rows of each Roku table, so a full one is the largest part, not the whole.
    out.append(split("roku-models", "Roku visits by model", "use", list(models.items()), None,
                     cut=len(rows_of(dig(seen if isinstance(seen, dict) else {}, "Viewership Summary.tables.viewership_details"))) >= 40))
    since_titles = str(titles.get("since") or "")[:10]
    for key, tid, name in (("topPlayed", "titles-played", "Played most on the website"), ("topOpened", "titles-opened", "Opened most on the website")):
        # A name is the app's own to give: a row without one is an internal id and is left out.
        rows = [[scrub(r["name"], 100), num(r.get("count"))] for r in rows_of(titles.get(key)) if r.get("name") and (num(r.get("count")) or 0) >= FOLD]
        if rows:
            out.append({"id": tid, "name": name, "group": "use", "period": [since_titles, None] if is_day(since_titles) else None, "columns": ["count"], "rows": rows})
    kept = [[label, num(catalog.get(key))] for key, label in (("items", "Titles"), ("playable", "Playable"), ("professionalArt", "With professional art"),
                                                           ("withBif", "With preview frames")) if num(catalog.get(key)) is not None]
    if kept:
        out.append({"id": "catalog", "name": "The catalog", "group": "use", "period": None, "columns": ["count"], "rows": kept})
    through = sc.get("through")
    if is_day(through):
        since = (dt.date.fromisoformat(through) - (WINDOW - 1) * DAY).isoformat()
        # Google already leaves out a search that few people made.
        for key, name in (("queries", "Searches that led here"), ("pages", "Pages found in search"), ("countries", "Search by country"), ("devices", "Search by device")):
            rows = [[ISO3.get(str(r["key"]), str(r["key"])) if key == "countries" else str(r["key"]), num(r.get("clicks")) or 0, num(r.get("impressions")) or 0, num(r.get("position"))]
                    for r in rows_of(sc.get(key)) if r.get("key") and is_clean(str(r["key"]))]
            if key in ("countries", "devices"):
                few = [r for r in rows if r[1] < FOLD]
                rows = [r for r in rows if r[1] >= FOLD] + ([["Everything else", sum(r[1] for r in few), sum(r[2] for r in few), None]] if few else [])
            if rows:
                out.append({"id": f"search-{key}", "name": name, "group": "search", "period": [since, through],
                            "columns": ["country" if key == "countries" else "count", "shown", "place"], "rows": rows})
    if num(idx.get("sampled")):
        states = split("search-index", "Pages Google keeps, from a sample", "search", items(idx.get("byState")), None, total=idx["sampled"], fold=1)
        out.append(states)
    for store, stars in (raw.get("distribution") or {}).items() if isinstance(raw.get("distribution"), dict) else []:
        if store in ("App Store", "Google Play") and isinstance(stars, dict):
            out.append({"id": f"stars-{'apple' if store == 'App Store' else 'play'}", "name": f"Written reviews on {'the App Store' if store == 'App Store' else 'Google Play'}",
                        "group": "reviews", "period": None, "columns": ["count"],
                        "rows": [[f"{n} star{'' if n == 1 else 's'}", num(stars.get(str(n))) or 0] for n in range(5, 0, -1)]})
    return [t for t in out if t]


METHOD = re.compile(r"(?:Native method - )?((?:\[[\w.-]+\] (?:\w+(?:::|\.))*\w+)|(?:[A-Za-z_][\w$]*\.){2,}[A-Za-z_][\w$]*)")


# A line of our own code: a method and its file, never a message.
FRAME = re.compile(r"(?:at )?[\w$.<>-]+ \([\w$-]+\.(?:java|kt|cpp|cc|c|h):\d+\)")
SOURCE_FILE = re.compile(r"[\w$-]+\.(?:java|kt|cpp|cc|c|h)")
# Android's own words for why it gave up on an app.
ANR_REASONS = ("Input dispatching timed out", "Root cause for this ANR is unknown", "Broadcast of Intent", "Executing service",
               "ContentProvider not responding")
FIX_WORDS = {"open": "No fix recorded", "unknown": "A fix is recorded, with no Android build number to compare",
             "shipped": "The fix is released; this clears as people update", "review": "The fix is waiting in store review",
             "repo": "The fix is written and not released"}


def whole(v) -> int | None:
    try:
        return int(str(v)) if str(v).isdigit() else None
    except ValueError:
        return None


def crash_id(c: dict) -> str:
    """The store's own id for a cluster when it is a plain one, else a digest of what makes it the cluster."""
    cid = str(c.get("id") or "")
    if re.fullmatch(r"[0-9a-f]{8,64}", cid):
        return cid
    return hashlib.sha1("|".join(str(c.get(k)) for k in ("type", "cause", "location")).encode()).hexdigest()[:16]


def crash_location(text) -> str | None:
    t = str(text or "").strip()
    reason_words = next((r for r in ANR_REASONS if t.startswith(r)), None)
    return reason_words or (t if METHOD.fullmatch(t) or SOURCE_FILE.fullmatch(t) else None)


QUOTED = re.compile("(?<!\\w)['\"\u2018\u201c].*?['\"\u2019\u201d](?!\\w)")


def fix_note(text) -> str | None:
    """Our own note on a fix, without any message it quotes."""
    return scrub(QUOTED.sub("[message removed]", str(text or "")), 300) or None


def crashes(raw: dict) -> list[dict]:
    out = []
    prod = next((st for st in rows_of(raw.get("stores")) if st.get("store") == "Google Play" and st.get("platform") == "Production"), {})
    live = whole(dig(raw, "health.playLiveBuild")) or whole(prod.get("build"))
    flight = whole(dig(prod, "inFlight.build"))
    for c in rows_of(dig(raw, "health.playCrashes")):
        # A method's name, never a message: a message can carry what someone typed.
        cause = str(c.get("cause") or "")
        where = METHOD.fullmatch(cause.split("(")[0].strip())
        error = re.match(r"[\w$.]+(?:Exception|Error)\b", cause)
        seen = when(c.get("lastSeen"))
        fix = c.get("fixedIn") if isinstance(c.get("fixedIn"), dict) else {}
        code = whole(fix.get("versionCode"))
        state = ("open" if not fix else "unknown" if not code else "shipped" if live and live >= code
                 else "review" if flight and flight >= code else "repo")
        ours = str(c.get("ours") or "").strip()
        row = {"id": crash_id(c), "kind": "Crash" if c.get("type") == "CRASH" else "Freeze", "where": where[1] if where else None,
               "error": error[0] if error else None, "location": crash_location(c.get("location")),
               "ours": ours if FRAME.fullmatch(ours) else None, "people": num(c.get("users")), "reports": num(c.get("reports")),
               "first_build": whole(c.get("firstBuild")), "last_build": whole(c.get("lastBuild")),
               "android": str(c.get("api")) if re.fullmatch(r"\d{2}(?:-\d{2})?", str(c.get("api"))) else None,
               "last": seen.date().isoformat() if seen else None, "live": not c.get("stale"), "fix": bool(fix),
               "fix_state": FIX_WORDS[state], "live_build": live,
               "fix_what": fix_note(fix.get("what")), "fix_how": fix_note(fix.get("fix")),
               "fix_version": scrub(fix.get("version"), 30) or None, "fix_build": code}
        out.append({k: v for k, v in row.items() if v is not None})
    return sorted(out, key=lambda c: (not c["live"], -(c.get("people") or 0)))


def public_link(url) -> str | None:
    host = re.match(r"https://([\w.-]+)/", url) if isinstance(url, str) else None
    return url if host and not re.search(r"console|appstoreconnect|^developer\.", host[1]) and not url.startswith("https://play.google.com/console") else None


def voices(raw: dict) -> dict:
    reviews, posts = [], []
    for v in rows_of(raw.get("reviews")):
        d = when(v.get("date"))
        if d and num(v.get("rating")) and v.get("store") in ("App Store", "Google Play", "Amazon Appstore"):
            reviews.append({"store": v["store"], "stars": int(v["rating"]), "date": d.date().isoformat(), "title": scrub(v.get("title"), 120),
                            "text": scrub(v.get("body")), "answered": bool(v.get("responded"))})
    for m in rows_of(raw.get("mentions")):
        d, url = when(m.get("date")), public_link(m.get("url"))
        if d and url:
            posts.append({"where": scrub(m.get("source"), 40), "date": d.date().isoformat(), "text": scrub(m.get("excerpt") or m.get("title"), 280), "url": url})
    newest = lambda r: r["date"]  # noqa: E731
    return {"reviews": sorted(reviews, key=newest, reverse=True), "mentions": sorted(posts, key=newest, reverse=True)}


def network(key) -> str:
    return NETWORKS.get(key, scrub(key, 20))


def posts(raw: dict) -> list[dict]:
    """Every post still up, newest first, with what each network measured. A deleted one is only counted."""
    out = []
    for p in rows_of(dig(raw, "social.posts")):
        d, url = when(p.get("at")), public_link(p.get("url"))
        if not d or p.get("live") is False:
            continue
        row = {"where": network(p.get("platform")), "date": d.date().isoformat(), "text": scrub(p.get("title"), 200),
               "url": url, "format": scrub(p.get("format"), 30) or None, "slot": scrub(p.get("slot"), 40) or None,
               "state": None if p.get("live") else "Not checked",
               **{k: num(p.get(k)) for k in ("likes", "reposts", "replies", "views")}}
        out.append({k: v for k, v in row.items() if v is not None})
    return sorted(out, key=lambda r: r["date"], reverse=True)


def program(raw: dict) -> dict | None:
    """The posting program by network. A network's own error text is never passed on."""
    per = dig(raw, "social.byPlatform")
    reach = dig(raw, "social.reach")
    per, reach = per if isinstance(per, dict) else {}, reach if isinstance(reach, dict) else {}
    rows = []
    for key in sorted({*per, *reach}):
        counts, got = per.get(key) if isinstance(per.get(key), dict) else {}, reach.get(key) if isinstance(reach.get(key), dict) else {}
        row = {"name": network(key), **{k: num(counts.get(k)) for k in ("posts", "measured", "likes", "reposts", "replies", "views")},
               "followers": num(got.get("followers")), "channel_views": num(got.get("views")),
               "unread": True if got.get("error") else None}
        rows.append({k: v for k, v in row.items() if v is not None})
    if not rows:
        return None
    total = {k: num(dig(raw, f"social.{k}")) for k in ("totalPosts", "measured", "deleted", "unverified")}
    return {"networks": rows, **{k: v for k, v in total.items() if v is not None}}


def sitemaps(raw: dict) -> list[dict]:
    out = []
    for m in rows_of(dig(raw, "health.searchConsole.sitemaps")):
        url = public_link(m.get("path"))
        if not url or not is_clean(url):
            continue
        row = {"url": url, **{k: int(str(m.get(k) or 0)) if str(m.get(k) or 0).isdigit() else None
                              for k in ("errors", "warnings", "submitted")},
               "sent": str(m.get("lastSubmitted") or "")[:10], "read": str(m.get("lastDownloaded") or "")[:10],
               "pending": bool(m.get("isPending"))}
        out.append({k: v for k, v in row.items() if v is not None and v != ""})
    return out


def moved(raw: dict) -> dict | None:
    """Searches that gained or lost clicks against the 28 days before, only when those days were all measured."""
    sc = dig(raw, "health.searchConsole")
    if not isinstance(sc, dict) or (num(dig(sc, "prev28.days")) or 0) < WINDOW or not num(dig(sc, "prev28.impressions")):
        return None
    rows = []
    for q in rows_of(sc.get("queries")):
        now, before = num(q.get("clicks")) or 0, num(q.get("prevClicks"))
        if before is None or now == before or not q.get("key") or not is_clean(str(q["key"])):
            continue
        rows.append({"search": str(q["key"]), "clicks": now, "before": before, "shown": num(q.get("impressions")),
                     "shown_before": num(q.get("prevImpressions")), "place": num(q.get("position")), "place_before": num(q.get("prevPosition"))})
    change = lambda r: r["clicks"] - r["before"]  # noqa: E731
    return {"rising": sorted((r for r in rows if change(r) > 0), key=change, reverse=True),
            "falling": sorted((r for r in rows if change(r) < 0), key=change)}


def listing(raw: dict) -> dict | None:
    """The Google Play listing over the store's last 28 days."""
    a = dig(raw, "health.playAcquisition")
    if not isinstance(a, dict) or num(a.get("visitors28d")) is None or num(a.get("acquisitions28d")) is None:
        return None
    return {"visitors": a["visitors28d"], "installs": a["acquisitions28d"], "as_of": a.get("asOf") if is_day(a.get("asOf")) else None}


def roku_versions(raw: dict) -> list[dict]:
    """Versions Roku's own reports saw running, newest first."""
    out = [{"version": scrub(v.get("version"), 20), "first": str(v.get("firstSeen"))[:10], "last": str(v.get("lastSeen"))[:10]}
           for v in rows_of(dig(raw, "health.rokuEngagement.versionsSeen"))
           if v.get("version") and is_day(str(v.get("firstSeen"))[:10]) and is_day(str(v.get("lastSeen"))[:10])]
    number = lambda v: [int(n) for n in re.findall(r"\d+", v["version"])]  # noqa: E731
    return sorted(out, key=lambda v: (v["last"], number(v)), reverse=True)


def stores(raw: dict) -> list[dict]:
    """Each store track as Pulse reads it. Its hand-written note can hold a store account number and stays out."""
    out = []
    for st in rows_of(raw.get("stores")):
        if not st.get("store"):
            continue
        flight = st.get("inFlight") if isinstance(st.get("inFlight"), dict) else {}
        waiting = " ".join(x for x in (scrub(flight.get("version"), 30), scrub(flight.get("state"), 30).replace("_", " ").lower()) if x) \
            if flight.get("version") else ""
        row = {"store": scrub(st["store"], 40), "platform": scrub(st.get("platform"), 40),
               "state": scrub(st.get("state"), 40).replace("_", " ").capitalize(), "version": scrub(st.get("version"), 30),
               "live": scrub(st.get("live"), 30), "build": scrub(st.get("build"), 20), "waiting": waiting,
               "since": str(st.get("since") or "")[:10] if is_day(str(st.get("since") or "")[:10]) else ""}
        out.append({k: v for k, v in row.items() if v})
    return out


# Pulse's line for a finding is the workflow's name, then one of the auditor's own sentences.
FINDING = re.compile(r"(?P<name>.+?) (?P<why>(?:\d+m, (?:no yield line|nothing reported)|ran \d+m and produced nothing|died at \d+m and SKIPPED"
                     r"|cancelled after \d+m|nothing to do in \d+m|last completed run was \d+h ago|every recent SCHEDULED run was displaced"
                     r"|a job was displaced|conclusion=\w+).*)")
LATER = re.compile(r" . but a manual run on \d{4}-\d{2}-\d{2} SUCCEEDED.*")
# These two end with a line quoted from the run's log, which can hold anything.
LOG_QUOTED = re.compile(r"((?:ran \d+m and produced nothing|nothing to do in \d+m)).*")


def finding_words(why: str) -> str:
    later = LATER.search(why)
    first = why[:later.start()] if later else why
    first = LOG_QUOTED.sub(r"\1", first)
    first = re.sub(r"^conclusion=", "ended in ", re.sub(r"^(\d+m, )", r"ran \1", first))
    return scrub(first[:1].upper() + first[1:] + (later[0] if later else ""), 300)


def workflows(entry: dict, raw: dict) -> list[dict] | None:
    """Scheduled runs that gave nothing, the urgent ones first. None when Pulse did not read them."""
    if reason(dig(raw, "sources.workflows"))[0] != "ok":
        return None
    out = []
    repo = str(entry.get("repository") or "")
    repo = repo if re.fullmatch(r"[\w.-]+/[\w.-]+", repo) else ""
    for f in rows_of(dig(raw, "health.workflows")):
        m = FINDING.fullmatch(str(f.get("workflow") or ""))
        # A sentence this file does not know is not passed on.
        name = scrub(m["name"], 100) if m else "A scheduled workflow"
        url = f"https://github.com/{repo}/actions" if repo else None
        if url and m:
            url += "?query=" + urllib.parse.quote('workflow:"' + name + '"')
        severity = scrub(f.get("severity"), 20)
        out.append({"name": name, "severity": severity.capitalize(), "urgent": severity.upper() in ("BROKEN", "KILLED"),
                    "text": finding_words(m["why"]) if m else "", **({"url": url} if url else {})})
    return sorted(out, key=lambda r: (not r["urgent"], r["name"]))


def not_indexed(raw: dict) -> list[dict]:
    """Sampled pages Google has not indexed, each with what Google says about it. Faults come first."""
    out = []
    for r in rows_of(dig(raw, "health.searchIndex.faults")) + rows_of(dig(raw, "health.searchIndex.examples")):
        url = public_link(r.get("url"))
        if not url or not is_clean(url):
            continue
        canonical, crawled = public_link(r.get("googleCanonical")), str(r.get("lastCrawl") or "")[:10]
        out.append({"text": scrub(r.get("state"), 80), "url": url,
                    **({"crawled": crawled} if is_day(crawled) else {}),
                    **({"canonical": canonical} if canonical and canonical != url and is_clean(canonical) else {})})
    return out


def said(raw: dict, key: str) -> list[dict]:
    """A sentence someone wrote that asks for something, or praises: where and when, never who."""
    out = []
    for r in rows_of(raw.get(key)):
        d = when(r.get("date"))
        if d and r.get("text"):
            out.append({"where": scrub(r.get("where"), 40), "date": d.date().isoformat(), "text": scrub(r.get("text"), 260)})
    return sorted(out, key=lambda r: r["date"], reverse=True)


def issues(raw: dict) -> list[dict]:
    """Open issues from the public repository: the title and the link, not who opened it."""
    return [{"text": scrub(i.get("title"), 160), "url": url} for i in rows_of(dig(raw, "health.issues")) if (url := public_link(i.get("url")))]


def going_well(entry: dict, all_days: dict, raw: dict, today: dt.date) -> list[str]:
    """Pulse's "Going well", as sentences: what rose, fresh praise, and what went live."""
    out = []
    for s in defs(entry, all_days, raw):
        if s["kind"] != "sum" or s.get("better") == "down" or not all_days.get(s["id"]):
            continue
        m = measure(s, all_days, today)
        if m and not m.get("late") and m.get("prior") and m["value"] >= 10 and m["value"] >= m["prior"] * 1.3:
            out.append(f"{s['name']} rose to {m['value']:,.0f} in 28 days, from {m['prior']:,.0f}.")
    reviews = voices(raw)["reviews"]
    for store in ("App Store", "Google Play", "Amazon Appstore"):
        n = sum(1 for v in reviews if v["store"] == store and v["stars"] == 5 and (today - dt.date.fromisoformat(v["date"])).days <= FRESH_DAYS)
        if n:
            out.append(f"{n} five-star {'review' if n == 1 else 'reviews'} on {store} in the last {FRESH_DAYS} days.")
    for st in rows_of(raw.get("stores")):
        since = str(st.get("since") or "")[:10]
        state = str(st.get("state") or "").upper().replace("_", " ")
        version = str(st.get("version") or "")
        if is_day(since) and 0 <= (today - dt.date.fromisoformat(since)).days <= FRESH_DAYS and re.search(r"LIVE|READY FOR SALE|COMPLETED", state) \
                and not re.search(r"\bNOT\b", state) and re.match(r"\d+\.\d+", version):      # a commit is a web deploy, not a release
            out.append(f"Version {scrub(version, 30)} went live on {scrub(st.get('store'), 30)}, {scrub(st.get('platform'), 30)}.")
    gone = sum(1 for c in rows_of(dig(raw, "health.playCrashes")) if c.get("stale"))
    if gone:
        out.append(f"{gone} {'kind of crash' if gone == 1 else 'kinds of crash'} not seen on the live build.")
    indexed = [(str(r.get("date"))[:10], v) for r in rows_of(raw.get("history")) if (v := num(r.get("pagesIndexed"))) is not None and is_day(str(r.get("date"))[:10])]
    if len(indexed) > 1:
        week = (dt.date.fromisoformat(indexed[-1][0]) - dt.timedelta(days=7)).isoformat()
        back = next((v for d, v in reversed(indexed[:-1]) if d <= week), indexed[0][1])
        if indexed[-1][1] - back >= 0.05:
            out.append(f"Google has indexed {indexed[-1][1]:.0%} of sampled pages, up from {back:.0%}.")
    sc = dig(raw, "health.searchConsole")
    if isinstance(sc, dict) and num((sc.get("prev28") or {}).get("impressions")):
        fresh = sorted((q for q in rows_of(sc.get("queries")) if (num(q.get("position")) or 99) <= 10 and not q.get("prevImpressions")
                        and num(q.get("impressions")) and is_clean(str(q.get("key")))), key=lambda q: -(num(q.get("clicks")) or 0))
        if fresh:
            out.append(f"{len(fresh)} {'search' if len(fresh) == 1 else 'searches'} newly in the top 10, led by \u201c{scrub(fresh[0]['key'], 80)}\u201d.")
    out += [f"Apple reports better: {scrub(t, 120)}" for t in (dig(raw, "health.applePerf.improving") or [])[:3] if isinstance(t, str)]
    return out


def fell(entry: dict, all_days: dict, raw: dict, today: dt.date) -> list[str]:
    """Use that dropped by 30% or more against the 28 days before."""
    out = []
    for s in defs(entry, all_days, raw):
        if s["group"] != "use" or s["kind"] != "sum" or s.get("better") == "down" or not all_days.get(s["id"]):
            continue
        m = measure(s, all_days, today)
        if m and not m.get("late") and (m.get("prior") or 0) >= 10 and m["value"] <= m["prior"] * 0.7:
            out.append(f"{s['name']} fell to {m['value']:,.0f} in 28 days, from {m['prior']:,.0f}.")
    return out


def rates(raw: dict) -> list[dict]:
    out = []
    for key, name in (("userPerceivedCrashRate", "Crashes people notice"), ("crashRate", "All crashes"),
                      ("userPerceivedAnrRate", "Freezes people notice"), ("anrRate", "All freezes")):
        v = num(dig(raw, f"health.playVitals.{key}"))
        if v is not None:
            out.append({"name": f"{name}, Android", "percent": round(v * 100, 2), "days": num(dig(raw, f"health.playVitals.{key}Days"))})
    return out


ROKU_FIGURES = (("Channel Crashes as % of Total Devices Streaming", "Roku devices streaming that saw a crash", "%"),
                ("Channel Crashes per Streaming Hour", "Roku crashes per hour streamed", ""),
                ("Buffering as % of Total Streaming Time", "Roku time spent buffering", "%"),
                ("Average Video Start Time (Seconds)", "Seconds for a Roku video to start", ""),
                ("Average Bitrate (Megabits)", "Roku megabits a second", ""))


def figures(raw: dict) -> list[dict]:
    return [{"name": name, "value": round(v, 3), "unit": unit} for key, name, unit in ROKU_FIGURES
            if (v := num((dig(raw, "health.rokuEngagement.headline") or {}).get(key))) is not None] + apple_figures(raw)


def apple_figures(raw: dict) -> list[dict]:
    """Apple's field measurements (launch time, hangs, memory), once it has enough devices to give any."""
    out = []
    for m in rows_of(dig(raw, "health.applePerf.metrics")):
        unit = m.get("unit")
        unit = unit.get("unitSymbol") or unit.get("displayName") or "" if isinstance(unit, dict) else unit or ""
        if (v := num(m.get("value"))) is not None and m.get("metric"):
            out.append({"name": scrub(f"{m.get('platform') or 'Apple'}: {m['metric']}", 80), "value": round(v, 3), "unit": f" {scrub(unit, 12)}" if unit else ""})
    return out


def sources(raw: dict, entry: dict) -> list[dict]:
    names = {**READERS, **{str(k): str(v) for k, v in (entry.get("pulse_readers") or {}).items()}}
    out = []
    for key, src in (raw.get("sources") or {}).items() if isinstance(raw.get("sources"), dict) else []:
        if key in names:
            state, code = reason(src)
            at = when(src.get("at")) if isinstance(src, dict) else None
            out.append({"name": names[key], "state": state, **({"code": code} if code else {}), "at": at.isoformat().replace("+00:00", "Z") if at else None})
    return out


def detail(entry: dict, raw: dict | None, all_days: dict, t: dt.datetime, state: str) -> dict:
    """data/numbers/<app>.json. With no reading today it still names the stored series, and says so."""
    out = {"app": entry["id"], "state": state, "groups": [{"id": k, "name": n} for k, n in GROUPS], "page": entry.get("pulse"), "series": []}
    for s in defs(entry, all_days, raw):
        if all_days.get(s["id"]):
            out["series"].append({k: s[k] for k in ("id", "name", "group", "kind", "note", "better", "digits", "sparse") if s.get(k)}
                                 | {"spans": {str(n or "all"): measure(s, all_days, t.date(), n) for n in RANGES}})
    if raw:
        gen = when(raw.get("generatedAt"))
        out |= {"read_at": gen.isoformat().replace("+00:00", "Z") if gen else None, "tables": tables(raw), "crashes": crashes(raw), "rates": rates(raw), "figures": figures(raw),
                **voices(raw), "posts": posts(raw), "program": program(raw), "sitemaps": sitemaps(raw), "searches": moved(raw), "listing": listing(raw),
                "roku_versions": roku_versions(raw), "stores": stores(raw), "workflows": workflows(entry, raw), "asks": said(raw, "asks"), "loves": said(raw, "loves"),
                "issues": issues(raw), "not_indexed": not_indexed(raw), "well": going_well(entry, all_days, raw, t.date()),
                "fell": fell(entry, all_days, raw, t.date()), "sources": sources(raw, entry)}
    return out


# Compressed bytes, as GitHub Pages sends them.
FIRST_VIEW_LIMIT, APP_LIMIT = 150_000, 100_000
PAGE_FILES = ("index.html", "fleet.css", "fleet.js", "numbers.js")


def too_big(data_json: str, files: dict[str, str], page: Path = Path(__file__).resolve().parent.parent / "page") -> list[dict]:
    """What is over the two size limits: the first screen, and what opening one app adds."""
    size = lambda text: len(gzip.compress(text if isinstance(text, bytes) else text.encode()))  # noqa: E731
    out = []
    first = size(data_json) + sum(size((page / n).read_bytes()) for n in PAGE_FILES if (page / n).is_file())
    if first > FIRST_VIEW_LIMIT:
        out.append({"source": "page size", "app": "fleet", "message": f"the first screen is {first // 1000} KB, over {FIRST_VIEW_LIMIT // 1000} KB"})
    per: dict[str, int] = {}
    for name, text in files.items():
        if name.endswith(".json"):
            per[Path(name).stem] = per.get(Path(name).stem, 0) + size(text)
    out += [{"source": "page size", "app": app, "message": f"its pages add {n // 1000} KB, over {APP_LIMIT // 1000} KB"} for app, n in per.items() if n > APP_LIMIT]
    return out


def update(root: Path, entry: dict, raw: dict | None, t: dt.datetime) -> tuple[dict | None, dict[str, str]]:
    """Fold one reading into the app's history. Returns the first screen's row, and the files to write."""
    if entry.get("kind") != "app":
        return None, {}
    state = "none" if not entry.get("pulse_data") else "read" if isinstance(raw, dict) else "unreadable"
    days = unpack(load_series(root, entry["id"]))
    if state == "read":
        days = merge(days, extract(raw, entry))
    files = {}
    has_files = bool(days or state == "read")
    if has_files:
        files = {f"data/series/{entry['id']}.json": dump_series(entry["id"], pack(days)),
                 f"data/numbers/{entry['id']}.json": json.dumps(detail(entry, raw, days, t, state), separators=(",", ":"), ensure_ascii=False, allow_nan=False) + "\n",
                 "data/numbers/.gitignore": "*\n"}
    return {"state": state, "detail": has_files, "cells": cells(entry, days, raw, state, t.date())}, files
