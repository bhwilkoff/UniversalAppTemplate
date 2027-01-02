#!/usr/bin/env python3
"""Merge a pull request only when its checks have finished and passed and nobody holds it.

`gh pr merge` asks neither on a repository without branch protection, so a session that chained it
after a failed check merged anyway. merge_guard.py sends every merge here. Reads through REST with
the signed-in `gh`, then squash-merges the exact commit it read. Nothing merges onto a red base: while
a workflow's last run on the base branch failed, only a pull request that passes that workflow may
merge, or one let through by name with --fixes for a workflow that runs only after a merge. Nor does a
change merge when nobody who worked on it loaded the skills its files need (routes.json), or when it
changes a screen and nobody but its builder looked at the result (screens.py), or the change brought something wrong to a screen
(compare.py). What was wrong before the change goes on the app's fix list, which holds a store release and not a merge.

    python3 merge.py for-pr 12 -R owner/name    # say which skills a pull request needs; merges nothing
"""
import argparse
import base64
import datetime as dt
import difflib
import json
import os
import re
import subprocess
import sys
import tempfile
from pathlib import Path
from urllib.parse import quote

sys.path.insert(0, str(Path(__file__).resolve().parent))
import agent_guard  # noqa: E402
import common  # noqa: E402
import compare  # noqa: E402
import fresh  # noqa: E402
import purpose  # noqa: E402
import screens  # noqa: E402
import shots_only  # noqa: E402
import skill_routes  # noqa: E402
from shots import store  # noqa: E402

PASSED = {"success", "neutral", "skipped"}
SETTLE = 120    # seconds a new head may take to start its workflows
INSIDERS = {"OWNER", "MEMBER", "COLLABORATOR"}
RED = {"failure", "timed_out", "startup_failure"}
HARNESS = {"Set up job", "Complete job"}     # steps GitHub adds itself
RERUN_DAYS = 30                              # GitHub cannot run an older run again
SKILLS_LINE = re.compile(r"^Skills:[ \t]*(.+)$", re.M)
MOST_COMMITS = 250                           # GitHub lists no more of a pull request's commits
MIN_LINES = 5                                # a smaller change to one kind of file asks for no skill


def gh(path, *args):
    r = subprocess.run(["gh", "api", path, *args], capture_output=True, text=True, timeout=30, stdin=subprocess.DEVNULL)
    if r.returncode:
        raise RuntimeError((r.stderr or r.stdout).strip()[:300])
    return json.loads(r.stdout or "null")


def pages(path, key=None):
    out, page = [], 1
    while True:
        got = gh(f"{path}{'&' if '?' in path else '?'}per_page=100&page={page}")
        rows = got[key] if key else got
        out += rows
        if len(rows) < 100:
            return out
        page += 1


def this_repository():
    r = subprocess.run(["git", "config", "--get", "remote.origin.url"], capture_output=True, text=True, timeout=5)
    m = re.search(r"github\.com[:/]([^/\s]+/[^/\s]+?)(?:\.git)?/?$", r.stdout.strip())
    if not m:
        raise RuntimeError("name the repository with -R owner/name")
    return m[1]


def held(comments):
    """The reason of a hold that stands, or None. The latest "Held" or "Released" from an insider decides."""
    reason = None
    for c in comments:
        body = (c.get("body") or "").strip()
        if c.get("author_association") in INSIDERS and re.match(r"(Held|Released)\b", body):
            reason = body.split("\n")[0][:200] if body.startswith("Held") else None
    return reason


def ran_a_step(repo, run):
    """False for a run GitHub never started: nothing of ours ran, so it says nothing about the code."""
    if run.get("conclusion") == "startup_failure":      # the workflow file itself could not be run
        return True
    jobs = gh(f"repos/{repo}/actions/runs/{run['id']}/jobs?per_page=100")["jobs"]
    return any(s.get("name") not in HARNESS and s.get("conclusion") not in (None, "skipped")
               for j in jobs for s in j.get("steps") or [])


def files_on(repo, branch):
    try:
        return {f["path"] for f in gh(f"repos/{repo}/contents/.github/workflows?ref={quote(branch, safe='')}")}
    except RuntimeError as err:
        if "404" not in str(err):
            raise
        return set()


def passed_since(repo, flow, branch, when):
    """A run of this workflow on the branch, however it was started, has succeeded since."""
    runs = gh(f"repos/{repo}/actions/workflows/{flow}/runs?branch={quote(branch, safe='')}&status=success&per_page=20")
    return any((r.get("created_at") or "") > when and not str(r.get("event")).startswith("pull_request")
               for r in runs["workflow_runs"])


def red_on(repo, branch, now):
    """The runs that leave the branch red: per workflow that is on the branch and turned on, the newest
    push run that says anything, unless a later run passed."""
    oldest = (now - dt.timedelta(days=RERUN_DAYS)).strftime("%Y-%m-%dT%H:%M:%SZ")
    runs = [r for r in gh(f"repos/{repo}/actions/runs?branch={quote(branch, safe='')}&event=push&per_page=100")
            ["workflow_runs"] if (r.get("created_at") or "") >= oldest]
    if not runs:
        return []
    there = files_on(repo, branch)                  # GitHub still calls a deleted workflow active
    active = {w["id"]: w["name"] for w in pages(f"repos/{repo}/actions/workflows", "workflows")
              if w.get("state") == "active" and w.get("path") in there}
    decided, red = set(), []
    for run in sorted(runs, key=lambda r: r["created_at"], reverse=True):
        flow, result = run.get("workflow_id"), run.get("conclusion")
        if flow not in active or flow in decided or run.get("status") != "completed":
            continue
        if result == "success" or (result in RED and ran_a_step(repo, run)):
            decided.add(flow)
            if result in RED and not passed_since(repo, flow, branch, run["created_at"]):
                red.append({"workflow_id": flow, "name": active[flow], "url": run.get("html_url")})
    return sorted(red, key=lambda r: r["name"])


def changed_files(repo, pr):
    return [f for f in pages(f"repos/{repo}/pulls/{pr['number']}/files") if f.get("status") != "removed"]


def skills_needed(changed, router, at_least=MIN_LINES):
    """[(skill, SKILL.md or None, files)] the changed files need and this computer can name."""
    changes = []
    for f in changed:
        added = [line[1:] for line in (f.get("patch") or "").splitlines() if line.startswith("+")]
        changes.append((f["filename"], "\n".join(added), f.get("additions", 0) + f.get("deletions", 0)))
    where = skill_routes.Where(router)
    out = []
    for skill, _, files in skill_routes.needed_by(router, changes, at_least)[0]:
        found = where(skill)
        if found:
            out.append((skill, found[1], files))
    return out


def named_in(router, texts):
    return {router.name(word.strip(".")) for text in texts for line in SKILLS_LINE.findall(text.replace("\r", ""))
            for word in re.findall(r"[\w:.-]+", line)}


def skills_loaded(router, pr, commits, comments):
    """The skills named on a `Skills:` line in the commits, the description, or an insider's comment,
    and those this computer recorded for its commits."""
    named = named_in(router, [c["commit"]["message"] for c in commits] + [pr.get("body") or ""] + comments)
    shas = {c.get("sha") for c in commits}
    try:
        with open(common.state_dir() / "skills" / "commits.jsonl") as f:
            for row in f:
                record = json.loads(row)
                if record.get("head") in shas:
                    named |= {router.name(s) for s in record.get("skills") or []}
    except (OSError, ValueError):
        pass
    return named


def screen_files(repo, pr, router, changed):
    """{path: the design skill it needs} of the changed files that draw a screen."""
    def whole(path):
        found = gh(f"repos/{repo}/contents/{quote(path)}?ref={pr['head']['sha']}")
        return base64.b64decode(found.get("content") or "").decode(errors="replace")
    found = screens.files_of(router, [(f["filename"], f.get("patch") or "", f.get("additions", 0) + f.get("deletions", 0))
                                      for f in changed], whole)
    where = skill_routes.Where(router)
    found = {path: skill for path, skill in found.items() if where(skill)}
    only = screenshot_copy(repo, pr, [f["filename"] for f in changed if f["filename"] in found and not f.get("previous_filename")])
    if only:
        print(f"In the screenshot copy alone, so not reviewed as screens: {screens.names(sorted(only), 8)}.")
    return {path: skill for path, skill in found.items() if path not in only}


def screenshot_copy(repo, pr, paths, root="."):
    """The changed files the build configuration proves are only in the app's screenshot copy (Decision 079)."""
    if not paths or repo.lower() not in origin(root):
        return set()
    try:
        base, head = forked(repo, pr), pr["head"]["sha"]
    except RuntimeError:
        return set()
    for sha in (base, head):
        if subprocess.run(["git", "-C", root, "cat-file", "-e", sha], capture_output=True, timeout=30).returncode:
            subprocess.run(["git", "-C", root, "fetch", "-q", "origin", sha], capture_output=True, timeout=90)
    return shots_only.hidden(root, base, head, paths)


def origin(root):
    done = subprocess.run(["git", "-C", root, "remote", "get-url", "origin"], capture_output=True, text=True, timeout=30)
    return done.stdout.strip().lower().removesuffix(".git")


def own_changes(repo, commits):
    """changes(path, sha) for screens.hold: which of the pull request's commits, up to one of them, changed a file. A merge
    of the base branch that Git makes by itself changed nothing of the pull request's: what it brings was looked at there."""
    mine = {c["sha"]: c for c in commits}
    parents = {sha: [p["sha"] for p in c.get("parents") or []] for sha, c in mine.items()}
    files, bases, by_itself = {}, {}, {}

    def text(path, sha):
        found = gh(f"repos/{repo}/contents/{quote(path)}?ref={sha}")
        if found.get("encoding") != "base64":           # too large to be sent
            raise RuntimeError(f"{path} cannot be read")
        return base64.b64decode(found["content"])

    def merged_cleanly(path, sha):
        ours, theirs = parents[sha]
        try:
            if sha not in bases:
                bases[sha] = gh(f"repos/{repo}/compare/{ours}...{theirs}")["merge_base_commit"]["sha"]
            with tempfile.TemporaryDirectory() as folder:
                names = [str(Path(folder) / n) for n in ("ours", "base", "theirs")]
                for name, at in zip(names, (ours, bases[sha], theirs)):
                    Path(name).write_bytes(text(path, at))
                done = subprocess.run(["git", "merge-file", "-p", *names], capture_output=True, timeout=30)
            return done.returncode == 0 and done.stdout == text(path, sha)
        except RuntimeError:                            # not in one of them
            return False

    def changed(path, sha):
        if sha not in files:
            files[sha] = {n for f in pages(f"repos/{repo}/commits/{sha}", "files") for n in (f["filename"], f.get("previous_filename"))}
        if path not in files[sha]:
            return False
        if len(parents[sha]) != 2 or sum(p in mine for p in parents[sha]) != 1:
            return True
        if (path, sha) not in by_itself:
            by_itself[path, sha] = merged_cleanly(path, sha)
        return not by_itself[path, sha]

    def changes(path, at):
        found = [sha for sha in mine if sha.startswith(at)]
        if len(found) != 1 or len(mine) >= MOST_COMMITS or not all(parents.values()):
            return None
        before, todo = set(), found
        while todo:
            sha = todo.pop()
            if sha in mine and sha not in before:
                before.add(sha)
                todo += parents[sha]
        when = lambda sha, who: screens.seconds(mine[sha]["commit"][who]["date"])
        return {sha: (when(sha, "author"), when(sha, "committer")) for sha in before if changed(path, sha)}
    return changes


def unseen_screens(repo, pr, router, files, commits, comments, older=None):
    """Why the screens hold the pull request, or None. older: a list that gets what was wrong before it, for the fix list."""
    def blob(path, sha):
        try:
            return gh(f"repos/{repo}/contents/{quote(path)}?ref={sha}").get("sha")
        except RuntimeError as err:
            if "404" not in str(err) and "422" not in str(err):
                raise
            return f"nothing at {sha}"

    def date(sha):
        return screens.seconds(gh(f"repos/{repo}/commits/{sha}")["commit"]["author"]["date"])
    named = named_in(router, [c["commit"]["message"] for c in commits] + [pr.get("body") or ""])
    dates = [(c["commit"]["author"]["date"], c["commit"]["committer"]["date"]) for c in commits]
    kept, findings = [], []
    why = screens.hold(router, repo, pr, files, dates, named, comments, blob, date, kept,
                       own_changes(repo, commits), findings)
    if why:
        return f"{why}\nEach screen also needs its section in {purpose.RECORD}"
    ours, main = record(repo, pr["head"]["sha"]), record(repo, pr["base"]["ref"])
    return (purpose.unrecorded(kept, ours, main, repo=repo.lower(), branch=pr["head"].get("ref") or "")
            or compare.holds(repo, forked(repo, pr), pr["head"]["sha"], files, purpose.parse(ours), purpose.parse(main),
                             findings, older))


def forked(repo, pr):
    """The commit a pull request started from, or last took from its base branch."""
    return gh(f"repos/{repo}/compare/{quote(pr['base']['ref'])}...{pr['head']['sha']}")["merge_base_commit"]["sha"]


def record(repo, ref, path=purpose.RECORD):
    """docs/SCREENS.md, or another file, at a commit or branch, or nothing when it is not there."""
    try:
        return base64.b64decode(gh(f"repos/{repo}/contents/{path}?ref={quote(ref)}").get("content") or "").decode(errors="replace")
    except RuntimeError as err:
        if "404" not in str(err):
            raise
        return ""


def publishes(repo, paths):
    """Whether merging these files to this repository changes what the marketplace publishes."""
    return repo.lower() == fresh.TEMPLATE.lower() and any(
        fresh.shipped(p) or p.startswith(".claude/skills/") for p in paths)


def publish_after(repo, number):
    """A merge publishes. A failure to publish does not undo or fail the merge."""
    try:
        found = pages(f"repos/{repo}/pulls/{number}/files")
        paths = [p for f in found for p in (f["filename"], f.get("previous_filename")) if p]
        if not publishes(repo, paths):
            return
        print("This changes what the fleet runs; publishing it (a few minutes).", flush=True)
        print(fresh.publish()[1])
    except (RuntimeError, OSError, subprocess.TimeoutExpired, KeyError, ValueError) as err:
        print(f"pending: could not publish ({err}). Run `python3 {fresh.__file__} publish`")


DECIDED = re.compile(r"(?:^|/)DECISIONS[^/]*\.md$")
# "## 083 - X", "### 83:", "## Decision 083", "## ADR-12", "## D-082", "## #082", "## [082]".
HEADING = re.compile(r"^(#{1,4})[ \t]+[*_]{0,2}(?:(?:Decision|ADR|DEC|D|No\.?)[ \t-]*)?[\[(#]{0,2}(\d{1,4})\b(.*)", re.I)
# What follows the number when it opens a range ("001-032", "001 - 032 - docs/...") or a date. Neither is an entry.
RANGE = re.compile(r"[ \t]*[\u2013\u2014-][ \t]*(\d{1,4})[ \t]*(?:$|[:(]|[\u2013\u2014-][ \t])")
DAY = re.compile(r"-\d\d-\d\d\b")
REWRITTEN = 8                          # more changed words than this is a rewrite, not a mended typo
PLAN = re.compile(r"^(?:docs/(?:.*/)?)?(?:[^/]*[^a-z/])?plans?(?:[^a-z/][^/]*)?\.md$|^docs/(?:.*/)?plans/[^/]+\.md$", re.I)
REPLANNED = 40, 0.2                    # a plan is ticked off as it is built: a rewrite changes more words, and more of it
# A word that turns a rule around, however few words change with it.
TURNS = set("""not no never always only none nothing nobody without except unless every must may cannot can't don't doesn't
    won't isn't aren't allow allows allowed deny denies denied refuse refuses refused forbid forbidden require requires required
    optional on off before after enabled disabled public private free paid""".split())
DESIGNED = re.compile(r"^Co-Authored-By:.*\bClaude (?:Opus|Fable)\b", re.I | re.M)
QUOTE = re.compile(r'"([^"]+)"|\u201c([^\u201d]+)\u201d')
DATE = re.compile(r"\b20\d\d-\d\d-\d\d\b|\b(?:January|February|March|April|May|June|July|August|September|October|"
                  r"November|December) \d{1,2},? 20\d\d\b")
NEAR, AFTER = 160, 80                  # how close to a quotation its speaker and date are named


def owners_words(text, unless=""):
    """A quotation of three words or more (an answer to a multiple-choice question is that short) that
    names the owner and a date right beside it, and is not already in `unless` (the entry as it was)."""
    return not why_unquoted(text, unless)


def why_unquoted(text, unless=""):
    """What keeps an entry's quotations from being the owner's words, or "" when one is."""
    flat, old, end, why = " ".join(text.split()), " ".join(unless.split()), 0, []
    for found in QUOTE.finditer(flat):
        said = found[1] or found[2]
        around = (flat[max(end, found.start() - NEAR):found.start()], flat[found.end():found.end() + AFTER])
        end = found.end()
        owner, dated = ([bool(rx.search(side)) for side in around] for rx in (re.compile(r"\bowner\b", re.I), DATE))
        if not any(owner) or said in old:
            continue
        if agent_guard.words_in(said) < 3:
            why.append(f'"{said[:40]}" has fewer than three words')
        elif not any(o and d for o, d in zip(owner, dated)):
            why.append(f'"{said[:40]}" has no date beside it and the owner')
        else:
            return ""
    return why[0] if why else "it quotes no words of the owner's"


def entries_in(text):
    """{number: its text} of a decision record."""
    out, number, level = {}, None, 0
    for line in text.splitlines():
        found = HEADING.match(line)
        if found and (span := RANGE.match(found[3])) and int(span[1]) > int(found[2]) or found and DAY.match(found[3]):
            found = None
        if found:
            number, level = found[2].zfill(3), len(found[1])
            out[number] = line + "\n"
        elif number and re.match(rf"#{{1,{level}}}[ \t]", line):
            number = None
        elif number:
            out[number] += line + "\n"
    return out


def changed_words(before, after):
    """[(the words that went, the words that came)] between two texts."""
    old, new = before.split(), after.split()
    steps = difflib.SequenceMatcher(None, old, new, autojunk=False).get_opcodes()
    return [(old[a:b], new[c:d]) for tag, a, b, c, d in steps if tag != "equal"]


def rewritten(before, after):
    """Whether an entry says something else now: many changed words, or a few that turn it around or
    put one number for another. A reversal in other words (`SQLite` for `Postgres`) is not seen."""
    steps = changed_words(before, after)
    if sum(max(len(went), len(came)) for went, came in steps) > REWRITTEN:
        return True
    plain = lambda words: [w.strip("*_`.,:;()\"'\u201c\u201d").lower() for w in words]
    number = re.compile(r"\$?\d+(?:\.\d+)?%?")
    for went, came in ((plain(went), plain(came)) for went, came in steps):
        then, now = ([w for w in words if number.fullmatch(w)] for words in (went, came))
        if (set(went) ^ set(came)) & TURNS or then and now and then != now:
            return True
    return False


def replanned(before, after):
    """Whether a plan says something else now. Ticks and notes of what is done are a builder's to make."""
    changed = sum(max(len(went), len(came)) for went, came in changed_words(before, after))
    return changed > max(REPLANNED[0], REPLANNED[1] * len(before.split()))


def stamp(text):
    try:
        return dt.datetime.fromisoformat(str(text).replace("Z", "+00:00")).timestamp()
    except ValueError:
        return None


def commands_at(moments):
    """[(model, command, began, ended, transcript)] of every `git commit` this computer's Claude transcripts show
    running at one of these moments. The model is the reply's own: the co-author line names the session's,
    whoever ran the command."""
    found, root = [], common.claude_dir() / "projects"
    for path in root.rglob("*.jsonl") if root.is_dir() and moments else []:
        try:
            if path.stat().st_mtime < min(moments) - 5:
                continue
            calls = {}
            with open(path, errors="replace") as f:
                for line in f:
                    if '"tool_use' not in line:
                        continue
                    if "commit" not in line and not any(i in line for i in calls):
                        continue
                    row = json.loads(line)
                    message = row.get("message") or {}
                    for part in message.get("content") if isinstance(message.get("content"), list) else []:
                        if not isinstance(part, dict):
                            continue
                        command = str((part.get("input") or {}).get("command") or "")
                        if part.get("type") == "tool_use" and re.search(r"\bgit\b[^\n]*?\bcommit\b", command):
                            calls[part.get("id")] = (message.get("model"), command, stamp(row.get("timestamp")))
                        elif part.get("type") == "tool_result" and part.get("tool_use_id") in calls:
                            model, command, began = calls.pop(part["tool_use_id"])
                            ended = stamp(row.get("timestamp"))
                            if began and ended and any(began - 2 <= m <= ended + 2 for m in moments):
                                found.append((model, command, began, ended, str(path)))
        except (OSError, ValueError, AttributeError, TypeError):
            continue
    return found


def wrote(transcript, subject):
    """Whether one of a transcript's own tool calls holds a commit's first line: who wrote the
    message, when the command took it from a file."""
    escaped = json.dumps(subject, ensure_ascii=False)[1:-1]
    try:
        with open(transcript, errors="replace") as f:
            return any(escaped in line and '"type":"tool_use"' in line.replace('": "', '":"') for line in f)
    except OSError:
        return False


def times(commit):
    """The author's time, which survives a rebase, then the committer's, which an amend leaves."""
    return [when for who in ("author", "committer") if (when := stamp((commit["commit"].get(who) or {}).get("date")))]


def designed(commit, calls):
    """Whether a designing model made a commit: the model whose command made it, where this
    computer has the transcript (calls: commands_at), else the model its co-author line names."""
    message = commit["commit"]["message"]
    for when in times(commit):
        ran = [c for c in calls if c[2] - 2 <= when <= c[3] + 2]
        subject = message.split("\n")[0][:50]
        ran = [c for c in ran if subject in c[1]] or [c for c in ran if wrote(c[4], subject)] or ran
        if ran:                         # a long command that also commits spans other agents' commits
            model = min(ran, key=lambda c: c[3] - c[2])[0]
            return bool(re.search(r"opus|fable", model or ""))
    return bool(DESIGNED.search(message))


def machine_made(repo, pr) -> bool:
    """A bot's pull request, or the fleet's own sync: nobody read a skill or designed for it."""
    head = pr.get("head") or {}
    return ((pr.get("user") or {}).get("type") == "Bot"
            or (head.get("ref") == "fleet/template-sync" and (head.get("repo") or {}).get("full_name") == repo))


def unread_entries(repo, pr, changed):
    """[(what, its path, its lines, its text, the text it had)] the pull request adds or rewrites."""
    head, base = (pr.get("head") or {}).get("sha") or "", (pr.get("base") or {}).get("ref") or ""
    new, were, now = [], {}, []
    for f in changed:
        name = f["filename"]
        if DECIDED.search(name):
            were.update(entries_in(record(repo, base, f.get("previous_filename") or name)))
            now.append((name, entries_in(record(repo, head, name))))
        elif PLAN.match(name):
            text = record(repo, head, name)
            before = "" if f.get("status") == "added" else record(repo, base, f.get("previous_filename") or name)
            if not before or replanned(before, text):
                new.append((name, name, None, text, before))
    for name, found in now:
        for number, text in found.items():
            before = were.get(number)
            if before is None or rewritten(before, text):          # moved to an archive unchanged: neither
                lines = {l for l in text.splitlines() if l.strip()} - set((before or "").splitlines())
                new.append((f"entry {number}", name, lines, text, before or ""))
    return new


def undesigned(repo, pr):
    """Why a decision or a plan nobody who designs has read holds the merge, or None."""
    if common.guards_off() or machine_made(repo, pr):
        return None
    new = unread_entries(repo, pr, changed_files(repo, pr))
    unquoted = [n for n in new if not owners_words(n[3], n[4])]
    if not unquoted:
        return None
    touched, last = [], {}                             # (path, the lines a designer's commit added, or None)
    commits = pages(f"repos/{repo}/pulls/{pr['number']}/commits")
    calls = commands_at([when for c in commits for when in times(c)])
    for c in commits:
        if designed(c, calls):
            for f in pages(f"repos/{repo}/commits/{c['sha']}", "files"):
                patch = f.get("patch")                 # GitHub sends none for a very large change
                touched.append((f["filename"], None if patch is None else
                                {l[1:] for l in patch.splitlines() if l.startswith("+")}))
                last[f["filename"]] = c["sha"]

    def read(what, path, lines, text):
        """Whether a designer's commit touched it, and nobody rewrote it after the last one that did."""
        if not any(name == path and (lines is None or added is None or lines & added) for name, added in touched):
            return False
        then = record(repo, last[path], path)
        if lines is not None:
            then = entries_in(then).get(what.split()[-1])
        return not then or not (replanned if lines is None else rewritten)(then, text)
    left = [(what, why_unquoted(text, before)) for what, path, lines, text, before in unquoted if not read(what, path, lines, text)]
    if left:
        return (f"nobody who designs has read {', '.join(f'{what} as it is now ({why})' for what, why in left)}. Launch "
                "fleet:designer to read it and commit what it changes, or quote the owner's words in it: three words or "
                "more, with `the owner` and the date right beside them")
    return None


def unread_skills(repo, pr, older=None):
    """Why the skills or the screens hold the pull request, or None. A table that cannot be read stops no merge."""
    if common.guards_off():
        print("The skills and screens checks were skipped: the owner turned the fleet guards off.")
        return None
    try:
        router = skill_routes.load()
    except (OSError, ValueError, KeyError, TypeError, re.error) as err:
        print(f"The skills check was skipped: the routing table cannot be read ({type(err).__name__}).")
        return None
    head = pr.get("head") or {}
    if machine_made(repo, pr):
        return None
    changed = changed_files(repo, pr)
    files = screen_files(repo, pr, router, changed)
    needed = [n for n in skills_needed(changed, router) if n[0] not in router.design]     # the screens check asks for those
    if any(f["filename"] == purpose.RECORD for f in changed):       # with or without a screen, or a made-up ruling could go first
        why = purpose.unproven(record(repo, head.get("sha") or ""), record(repo, pr["base"]["ref"]))
        if why:
            return why
    if not needed and not files:
        return None
    commits = pages(f"repos/{repo}/pulls/{pr['number']}/commits")
    comments = [c.get("body") or "" for c in pages(f"repos/{repo}/issues/{pr['number']}/comments")
                if c.get("author_association") in INSIDERS]
    loaded = skills_loaded(router, pr, commits, comments)
    missing = [n for n in needed if not router.met(n[0], loaded)]
    if missing:
        said = "; ".join(f"{files_[0]}" + (f" (and {len(files_) - 1} more)" if len(files_) > 1 else "")
                         + f" needs {skill}" for skill, _, files_ in missing)
        read = ", ".join(path or skill for skill, path, _ in missing)
        return (f"{said}, and nobody who worked on this loaded it. Launch fleet:reviewer: `Review {repo}#{pr['number']} "
                f"against these skills: {read}`. Fix what it finds, then comment `Skills: "
                f"{', '.join(s for s, _, _ in missing)}` and what it found, and merge again")
    return unseen_screens(repo, pr, router, files, commits, comments, older) if files else None


def waiting(repo, pr, now, fixes=(), older=None):
    """Why the pull request may not merge yet, or None."""
    sha = pr["head"]["sha"]
    hold = held(pages(f"repos/{repo}/issues/{pr['number']}/comments"))
    if hold:
        return f"it is held: {hold}"
    checks = pages(f"repos/{repo}/commits/{sha}/check-runs?filter=latest", "check_runs")
    statuses = gh(f"repos/{repo}/commits/{sha}/status").get("statuses") or []
    latest = {}
    for run in pages(f"repos/{repo}/actions/runs?head_sha={sha}", "workflow_runs"):
        key = (run.get("workflow_id"), run.get("event"))
        if key not in latest or run.get("run_number", 0) > latest[key].get("run_number", 0):
            latest[key] = run
    seen = ([(c["name"], c.get("status") == "completed", c.get("conclusion")) for c in checks]
            + [(r.get("name") or "workflow", r.get("status") == "completed", r.get("conclusion")) for r in latest.values()]
            + [(s["context"], s["state"] != "pending", s["state"]) for s in statuses])
    failed = sorted({n for n, done, result in seen if done and result not in PASSED})
    if failed:
        return f"checks failed: {', '.join(failed)}. Read them, fix, and push; re-run one that never got a runner"
    running = sorted({n for n, done, _ in seen if not done})
    if running:
        return f"checks are still running: {', '.join(running)}"
    if not seen and gh(f"repos/{repo}/actions/workflows?per_page=1").get("total_count"):
        pushed = dt.datetime.fromisoformat(pr["updated_at"].replace("Z", "+00:00"))
        if (now - pushed).total_seconds() < SETTLE:
            return "no check has started yet. Try again in two minutes"
    passed = {r.get("workflow_id") for r in latest.values() if r.get("conclusion") == "success"}
    base = pr["base"]["ref"]
    blocking = []
    for run in red_on(repo, base, now):
        if run["workflow_id"] in passed:
            continue
        if run["name"] in fixes:
            print(f"Letting through the red {run['name']} on {base}, named with --fixes: {run['url']}")
            continue
        blocking.append(run)
    if blocking:
        return (f"{base} is red: {', '.join(r['name'] for r in blocking)} ({', '.join(r['url'] for r in blocking)}). "
                "Fix that first; a pull request that passes the same workflow may merge. If this one fixes a "
                f'workflow no pull request runs, merge it with --fixes "{blocking[0]["name"]}"')
    return undesigned(repo, pr) or unread_skills(repo, pr, older)


def with_pillow():
    """Run again under the screen tools' Python when this one has no Pillow: the before-and-after step reads pictures. With no
    such Python the run goes on, since a change with no screens needs none."""
    try:
        import PIL  # noqa: F401
    except ImportError:
        if store.venv().is_file() and not os.environ.get("SHOTS_IN_VENV"):
            os.environ["SHOTS_IN_VENV"] = "1"
            os.execv(store.venv(), [str(store.venv()), str(Path(__file__).resolve()), *sys.argv[1:]])


def no_pillow(err):
    if (err.name or "").partition(".")[0] != "PIL":
        raise err
    return ("Pillow is missing, so the before-and-after pictures cannot be compared. Run once: "
            f"python3 {Path(__file__).resolve().parent / 'shots.py'} setup")


def for_pr(argv):
    ap = argparse.ArgumentParser(prog="merge.py for-pr", description="The skills a pull request's files need, and whether its screens were looked at.")
    ap.add_argument("number", type=int)
    ap.add_argument("-R", "--repo")
    a = ap.parse_args(argv)
    try:
        repo = a.repo or this_repository()
        router = skill_routes.load()
        pr = gh(f"repos/{repo}/pulls/{a.number}")
        changed = changed_files(repo, pr)
        needed = skills_needed(changed, router, at_least=0)
        commits = pages(f"repos/{repo}/pulls/{a.number}/commits")
        comments = [c.get("body") or "" for c in pages(f"repos/{repo}/issues/{a.number}/comments")
                    if c.get("author_association") in INSIDERS]
        loaded = skills_loaded(router, pr, commits, comments) if needed else set()
        for skill, path, files in needed:
            print(f"{skill} ({'loaded' if router.met(skill, loaded) else 'not loaded'}): {path or 'no file here'}")
            print("  for " + ", ".join(files[:5]) + (f" and {len(files) - 5} more" if len(files) > 5 else ""))
        if not needed:
            print(f"No skill is needed for {repo}#{a.number}.")
        files = screen_files(repo, pr, router, changed)
        why = unseen_screens(repo, pr, router, files, commits, comments) if files else None
        print(f"Screens: {why}." if why else f"Screens: {len(files)} looked at." if files else "Screens: it changes none.")
        return 0
    except (RuntimeError, OSError, subprocess.TimeoutExpired, KeyError, ValueError) as err:
        print(f"Not done: {err}")
        return 1
    except ModuleNotFoundError as err:
        print(f"Not done: {no_pillow(err)}")
        return 1


def main(argv=None):
    argv = sys.argv[1:] if argv is None else argv
    if argv[:1] == ["for-pr"]:
        return for_pr(argv[1:])
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("number", type=int)
    ap.add_argument("-R", "--repo")
    ap.add_argument("--delete-branch", action="store_true")
    ap.add_argument("--fixes", action="append", default=[], metavar="WORKFLOW",
                    help="this pull request fixes a red workflow that cannot show it here, because it runs only "
                         "after a merge, on a schedule, or by hand; repeat for more")
    a = ap.parse_args(argv)
    try:
        repo = a.repo or this_repository()
        pr = gh(f"repos/{repo}/pulls/{a.number}")
        older = []
        if pr["state"] != "open" or pr.get("draft"):
            why = "it is a draft" if pr["state"] == "open" else "it is not open"
        else:
            why = waiting(repo, pr, dt.datetime.now(dt.timezone.utc), a.fixes, older)
        if why:
            print(f"Not merged: {repo}#{a.number}: {why}.")
            return 1
        if older:
            count = compare.write(gh, repo, pr["base"]["ref"], older, a.number)
            print(f"{count} older findings added to {compare.FIX_LIST} on {pr['base']['ref']}.")
        gh(f"repos/{repo}/pulls/{a.number}/merge", "-X", "PUT", "-f", "merge_method=squash",
           "-f", f"sha={pr['head']['sha']}")
        print(f"Merged {repo}#{a.number} at {pr['head']['sha'][:8]}.")
        head = pr["head"]
        if a.delete_branch and (head.get("repo") or {}).get("full_name") == repo:
            gh(f"repos/{repo}/git/refs/heads/{head['ref']}", "-X", "DELETE")
            print(f"Deleted the branch {head['ref']}.")
        publish_after(repo, a.number)
        return 0
    except (RuntimeError, OSError, subprocess.TimeoutExpired, KeyError, ValueError) as err:
        print(f"Not done: {err}")
        return 1
    except ModuleNotFoundError as err:
        print(f"Not done: {no_pillow(err)}")
        return 1


if __name__ == "__main__":
    with_pillow()
    sys.exit(main())
