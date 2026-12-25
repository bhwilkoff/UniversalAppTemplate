"""Failed GitHub Actions runs a day, ours and GitHub's apart.

A run counts when its final answer is one of FAILED: one that passed on a retry is
not listed. Each is `ours` when a step of ours failed, a job timed out, or a machine
took the job and could not set it up (a bad action reference), and `not_started` when
no bad job got past "Set up job" otherwise, which is GitHub not giving it a machine.

data/series/_failed_runs.json keeps the days in the fleet's time zone:
  {"days": {"2026-12-24": {"owner/name": {"ours": 1, "not_started": 0, "top": "Tests"}}}, "read_at": ...}
A repository that could not be read is null for the day, never 0; one that answers
404 is gone or private and leaves the history. A day with runs past the cap carries
"unclassified", one with a job that could not be read carries "unread_jobs". Neither
is measured, and both are read again while the day is one the page shows.
"""
from __future__ import annotations

import datetime as dt
import json
import urllib.parse
from zoneinfo import ZoneInfo

FILE = "data/series/_failed_runs.json"
TARGET = 5
KEEP_DAYS = 90
RECOUNT_DAYS = 3
BACKFILL_DAYS = 14      # before today, for a repository with no history
SHOWN_DAYS = 14         # before today, what the page draws
CLASSIFY_CAP = 500
PAGES = 10              # GitHub lists at most 1,000 runs for one filter
GIVE_UP = 3             # job reads failing in a row, then this repository is not asked again
FINE = ("success", "skipped", "neutral")
FAILED = ("failure", "timed_out", "startup_failure")     # as src_workflows in collect.py


def classify(jobs: list[dict]) -> str:
    """A failed run with no job that went wrong is a workflow that is itself broken: ours."""
    bad = [j for j in jobs if j.get("conclusion") not in FINE]
    for job in bad:
        steps = job.get("steps") or []
        if job.get("conclusion") == "timed_out" or any(s.get("name") != "Set up job" for s in steps):
            return "ours"
        if job.get("runner_id") and any(s.get("conclusion") == "failure" for s in steps):
            return "ours"
    return "not_started" if bad else "ours"


def target_of(manifest: dict) -> int:
    value = manifest.get("failed_runs_target")
    return value if type(value) is int and value >= 0 else TARGET


def repositories(manifest: dict) -> list[dict]:
    """Each repository in fleet.json once, then the fleet's own. Two entries can share one (an app
    on another branch of the template); the entry that is not an app names it."""
    out: dict[str, dict] = {}
    for e in sorted(manifest.get("apps") or [], key=lambda e: e.get("kind") == "app"):
        out.setdefault(e["repository"], {"repository": e["repository"], "name": e.get("name") or e["id"], "app": e["id"]})
    own = manifest.get("fleet_repository")
    if own:
        out.setdefault(own, {"repository": own, "name": manifest.get("name") or "Fleet", "app": "fleet"})
    order = [e["repository"] for e in manifest.get("apps") or []] + [own]
    return sorted(out.values(), key=lambda r: order.index(r["repository"]))


def load(root) -> dict:
    path = root / FILE
    try:
        got = json.loads(path.read_text())
        return got if isinstance(got.get("days"), dict) else {"days": {}}
    except (OSError, ValueError, AttributeError):
        return {"days": {}}


def dump(state: dict) -> str:
    return json.dumps(state, indent=1, sort_keys=True) + "\n"


def _when(text: str) -> dt.datetime:
    return dt.datetime.fromisoformat(text.replace("Z", "+00:00"))


def _start(day: dt.date, zone: ZoneInfo) -> str:
    local = dt.datetime.combine(day, dt.time(), zone)
    return local.astimezone(dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def _list(api, repo: str, since: str) -> tuple[list[dict], bool]:
    """The failed runs, once each (a new run moves one onto the next page), and where GitHub
    stopped listing: the oldest time a capped list reached, or None."""
    rows: dict = {}
    cut: list[str] = []
    for status in FAILED:
        query = urllib.parse.urlencode({"status": status, "created": f">={since}", "per_page": 100})
        for page in range(1, PAGES + 1):
            got = api(f"repos/{repo}/actions/runs?{query}&page={page}")["workflow_runs"]
            rows.update({r["id"]: r for r in got if r.get("conclusion") in FAILED})
            if len(got) < 100:
                break
        else:
            cut.append(min(r["created_at"] for r in got))
    return list(rows.values()), max(cut, default=None)


def read(api, repos: list[dict], previous: dict, tz: str, t: dt.datetime,
         cap: int = CLASSIFY_CAP) -> tuple[dict, list[dict], list[tuple[str, str]]]:
    """Recount. Returns the new history, the repositories that are public (or could not be told),
    and the ones that could not be read with why. A private one is left out, history and all."""
    zone = ZoneInfo(tz)
    today = t.astimezone(zone).date()
    days = {d: dict(row) for d, row in previous["days"].items()}
    read_before = _when(previous["read_at"]) if previous.get("read_at") else None
    read_day = read_before.astimezone(zone).date() if read_before else today
    oldest_shown = today - dt.timedelta(BACKFILL_DAYS)
    cache = previous.get("runs") or {}
    public, unread, windows, listed = [], [], {}, {}

    def forget(repo):
        for row in days.values():
            row.pop(repo, None)

    def wanting(repo, day):
        row = previous["days"].get(day.isoformat(), {})
        e = row.get(repo)
        return e is None or bool(e.get("unclassified") or e.get("unread_jobs"))

    for r in repos:
        repo = r["repository"]
        history = any((row.get(repo) is not None) for row in previous["days"].values())
        start = oldest_shown
        if history:     # from the last reading's day, so a part day is never left as it was, and every gap
            gaps = (oldest_shown + dt.timedelta(n) for n in range(BACKFILL_DAYS))
            start = max(oldest_shown, min(today - dt.timedelta(RECOUNT_DAYS - 1), read_day,
                                          next((d for d in gaps if wanting(repo, d)), today)))
        window = [start + dt.timedelta(n) for n in range((today - start).days + 1)]
        try:
            try:
                seen_as = api(f"repos/{repo}")
            except Exception as why:
                if "HTTP 404" not in str(why):
                    raise
                forget(repo)
                unread.append((repo, "gone, or private (GitHub answered 404); left out"))
                continue
            if seen_as.get("private") is not False:
                forget(repo)
                continue
            public.append(r)
            windows[repo] = window
            listed[repo] = _list(api, repo, _start(window[0], zone))
        except Exception as why:        # one repository never hides the others
            if r not in public:
                public.append(r)
                windows[repo] = window
            unread.append((repo, str(why)[:200]))

    # Newest first, so what the cap leaves out is the oldest.
    queue = sorted(((run["created_at"], repo, run) for repo, (rows, _) in listed.items() for run in rows),
                   key=lambda x: x[0], reverse=True)
    seen, kinds, asked, failed = {}, {}, 0, {}
    for created, repo, run in queue:
        key, attempt = str(run["id"]), run.get("run_attempt", 1)
        kind = cache[key][0] if key in cache and cache[key][1] == attempt else None
        if kind is None and failed.get(repo, 0) >= GIVE_UP:
            kind = "unread_jobs"
        elif kind is None and asked < cap:
            asked += 1
            try:
                kind = classify(api(f"repos/{repo}/actions/runs/{run['id']}/jobs?per_page=100")["jobs"])
                failed[repo] = 0
            except Exception as why:
                if not failed.get(repo):
                    unread.append((repo, str(why)[:200]))
                failed[repo] = failed.get(repo, 0) + 1
                kind = "unread_jobs"
        if kind in ("ours", "not_started"):
            seen[key] = [kind, attempt]
        kinds[key] = kind or "unclassified"

    for repo, window in windows.items():
        if repo not in listed:
            for day in window:
                row = days.setdefault(day.isoformat(), {})
                # A day already read after it ended keeps that count.
                whole = read_before and read_before >= _when(_start(day + dt.timedelta(1), zone))
                if not (whole and row.get(repo) is not None):
                    row[repo] = None
            continue
        rows, cut = listed[repo]
        oldest = _when(cut).astimezone(zone).date() if cut else None
        counts = {day: {"ours": {}, "not_started": {}, "unclassified": 0, "unread_jobs": 0} for day in window}
        for run in rows:
            day = _when(run["created_at"]).astimezone(zone).date()
            if day not in counts:
                continue
            kind = kinds[str(run["id"])]
            if kind in ("unclassified", "unread_jobs"):
                counts[day][kind] += 1
            else:
                name = run.get("name") or "a workflow"
                counts[day][kind][name] = counts[day][kind].get(name, 0) + 1
        for day, c in counts.items():
            if oldest and day <= oldest:        # GitHub would list no further back
                days.setdefault(day.isoformat(), {})[repo] = None
                continue
            most = c["ours"] or c["not_started"]
            entry = {"ours": sum(c["ours"].values()), "not_started": sum(c["not_started"].values()),
                     "top": min(most, key=lambda n: (-most[n], n)) if most else None}
            entry.update({k: c[k] for k in ("unclassified", "unread_jobs") if c[k]})
            days.setdefault(day.isoformat(), {})[repo] = entry

    first = (today - dt.timedelta(KEEP_DAYS - 1)).isoformat()
    state = {"days": {d: row for d, row in days.items() if d >= first and row},
             "read_at": t.astimezone(dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"), "runs": seen}
    return state, public, unread


def summary(state: dict, repos: list[dict], tz: str, t: dt.datetime, target: int) -> dict:
    """What the page needs: each day's totals, and the newest days by repository."""
    today = t.astimezone(ZoneInfo(tz)).date()
    out, unclassified, unread_jobs = [], 0, 0
    for n in range(SHOWN_DAYS, -1, -1):
        date = (today - dt.timedelta(n)).isoformat()
        row = state["days"].get(date, {})
        entries = [row.get(r["repository"]) for r in repos]
        past = sum(e.get("unclassified", 0) for e in entries if e)
        jobs = sum(e.get("unread_jobs", 0) for e in entries if e)
        unclassified, unread_jobs = unclassified + past, unread_jobs + jobs
        whole = bool(repos) and not past and not jobs and all(e is not None for e in entries)
        day = {"date": date, **{k: sum(e[k] for e in entries) if whole else None for k in ("ours", "not_started")}}
        if not whole:       # what was counted is still a floor, which can already be over the target
            day["at_least"] = sum(e["ours"] for e in entries if e)
        if n < RECOUNT_DAYS:
            day["repositories"] = [{**r, **({k: e[k] for k in ("ours", "not_started", "top")}
                                            if e and not (e.get("unclassified") or e.get("unread_jobs")) else {"ours": None, "not_started": None, "top": None})}
                                   for r, e in zip(repos, entries)]
        out.append(day)
    return {"target": target, "read_at": state.get("read_at"), "unclassified": unclassified,
            "unread_jobs": unread_jobs, "days": out}
