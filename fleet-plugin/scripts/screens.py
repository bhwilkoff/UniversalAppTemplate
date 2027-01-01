#!/usr/bin/env python3
"""Was a screen looked at, by whom, and is that picture newer than the change?

The answers come from what the hooks see, never from a sentence that says so:

  skill_guard.py --write   calls wrote(): who changed a source file, and the skills they had loaded
  --opened                 PostToolUse Read of a picture: who opened it, with which skills, and when it was made
  --asked                  UserPromptSubmit: a person asked for a design audit or review
  --report                 PreToolUse SubagentHandback, and SubagentStop: an agent asked for one hands back its table
  --stop                   Stop: the session that was asked reports it

grid.py holds the list of screens, read from the code, and every device each one is for. A pair of the two with no picture has
failed. An audit of the app is not finished until every pair has passed. A version goes to a store by Decision 077 (grid.py).

merge.py calls hold(): the last person to change a screen had a design skill loaded, and someone else, with one
loaded, was sent to
this pull request and opened a picture of it made after the change. The table that ties pictures to files is a comment on the
pull request; every row of it is checked against the record.

What no hook can tell: whether a table's own words are true, and whether a screen that has no plain fault is a good design.

It adds context, denies, or asks an agent to go on; it never allows. It writes only under
~/.humanshaped/fleet/screens/, makes no network call, and writes no prompt text. A crash allows the call
(common.run_guard), and the owner's guards-off file turns it off.
"""
from __future__ import annotations

import datetime as dt
import hashlib
import json
import os
import re
import subprocess
import sys
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import common  # noqa: E402
import skill_routes  # noqa: E402

ROTATE = 5_000_000
DRAWN = re.compile(r"\.svg$|(?:^|/)design-tokens\.json$")      # draws a screen, and is not source code
ASKS = 2                        # how often an unfinished audit is sent back
OWED_FOR = 24 * 3600
ONE = re.compile(r"[\w.-]*#\d+\b|/pull/\d+|\bpull request\b|\b(?:this|that|the|one|a)\W+(?:[\w'’-]+\W+){0,3}(?:screen|sheet|page|view|pane|panel|window|dialog|popover|button|picture)\b(?!s)"
                 r"|\.(?:swift|kt|html|css|m?js|png|jpe?g)\b", re.I)          # an audit of one thing, and not of the app
ALL = re.compile(r"\b(?:every|each|all|whole|entire|full|complete)\b", re.I)
BEFORE = 2 * 86400              # work on any other branch this long before the first commit may be the pull request's
PULL = re.compile(r"([\w.-]+/[\w.-]+)(?:#|/pull/)(\d+)\b")
TABLE = ("| Screen | Files | Picture | Verdict |\n| --- | --- | --- | --- |\n"
         "| Home, phone, dark | path/HomeView.swift | home-dark.png | Pass |\n"
         "| Settings, phone | path/Settings.swift | not seen | why there is no picture |")
RULES = ("One row for each screen, and every row of a file counts. Screen is the name of its docs/SCREENS.md section. Picture is the name of the file that was opened with the Read tool, at full size, by an "
         "agent with a design skill loaded; give more of its path when two have the same name. Verdict starts with Pass, Finding (it holds the merge when the change brought it, "
         "and goes on the fix list when it did not), or Later (it can wait). "
         "A screen nobody saw keeps its row, with `not seen` and why.")


# -- the record -----------------------------------------------------------

def base() -> Path:
    return common.state_dir() / "screens"


def clean(value) -> str:
    return re.sub(r"[^A-Za-z0-9_-]", "", str(value or ""))


def add(name, rows):
    file = base() / f"{name}.jsonl"
    with common.locked("screens"):
        file.parent.mkdir(parents=True, exist_ok=True)
        if file.is_file() and file.stat().st_size > ROTATE:
            os.replace(file, base() / f"{name}.1.jsonl")
        with open(file, "a") as f:
            f.writelines(json.dumps(row) + "\n" for row in rows)


def rows(name):
    out = []
    for file in (base() / f"{name}.1.jsonl", base() / f"{name}.jsonl"):
        try:
            for line in file.read_text().splitlines():
                try:
                    out.append(json.loads(line))
                except ValueError:      # a line cut short
                    continue
        except OSError:
            continue
    return out


def skills_of(session, agent):
    found = common.read_json(common.state_dir() / "skills" / (clean(session) or "none") / f"{clean(agent) or 'main'}.json", {})
    return sorted((found.get("loaded") if isinstance(found, dict) else None) or {})


def who(row):
    return row.get("session"), row.get("agent")


def checkout(root):
    """(owner/name on GitHub, else the folder's name; the branch, or "" when detached), read from the files."""
    git = shared = Path(root) / ".git"
    try:
        if git.is_file():               # a worktree
            git = Path(root) / git.read_text().split("gitdir:", 1)[1].strip()
            shared = git.parent.parent
        head = (git / "HEAD").read_text().strip()
        config = (shared / "config").read_text()
    except (OSError, IndexError):
        return Path(root).name, ""
    # Any host: an SSH alias stands for github.com under a name of its own.
    origin = re.search(r'\[remote "origin"\][^\[]*?url\s*=\s*\S*[:/]([^/:\s]+/[^/\s]+?)(?:\.git)?/?\s*$', config, re.M)
    return (origin[1] if origin else shared.parent.name), (head[16:] if head.startswith("ref: refs/heads/") else "")


def same_repo(one, other):
    """By the last part of the name: a fork, a local clone, and a folder with no remote all hold the same app."""
    return str(one).lower().split("/")[-1] == str(other).lower().split("/")[-1]


def shows(cell, path):
    """Is this the picture a cell names, by its file name or by more of its path?"""
    return path == cell or path.endswith("/" + cell.removeprefix("./"))


def wrote(data, files):
    """[(repository root, path in it)] a call is about to change."""
    files = [(root, path) for root, path in files if DRAWN.search(path) or skill_routes.SOURCE.search(path)]
    if not files:
        return
    session, agent = clean(data.get("session_id")), clean(data.get("agent_id"))
    skills, places = skills_of(session, agent), {}
    out = []
    for root, path in files:
        repo, branch = places.setdefault(root, checkout(root))
        out.append({"at": time.time(), "session": session, "agent": agent, "repo": repo, "branch": branch,
                    "path": path, "skills": skills})
    add("wrote", out)


def opened(data):
    path = os.path.join(data.get("cwd") or ".", os.path.expanduser(str((data.get("tool_input") or {}).get("file_path") or "")))
    if not os.path.isfile(path):
        return
    session, agent = clean(data.get("session_id")), clean(data.get("agent_id"))
    add("opened", [{"at": time.time(), "session": session, "agent": agent, "type": data.get("agent_type") or "",
                    "path": path, "sha": hashlib.sha256(Path(path).read_bytes()).hexdigest(), "made": os.stat(path).st_mtime, "skills": skills_of(session, agent),
                    "about": sorted({f"{r}#{n}".lower() for r, n in PULL.findall(" ".join(brief_of(data)))}) if agent else []}])


# -- the table ------------------------------------------------------------

def read_table(text):
    """[{screen, files, pictures, verdict, note}] from the tables with a Picture and a Verdict column."""
    out, columns = [], None
    for line in str(text).replace("\r", "").splitlines():
        if not line.strip().startswith("|"):
            columns = None
            continue
        cells = [c.strip().strip("`*").strip() for c in line.strip().strip("|").split("|")]
        if columns is None:
            names = [c.lower().rstrip("s") for c in cells]
            columns = names if {"picture", "verdict"} <= set(names) else []
            continue
        if not columns or all(re.fullmatch(r":?-+:?", c) for c in cells):
            continue
        row = dict(zip(columns, cells))
        split = lambda cell: [x.strip().strip("`") for x in re.split(r",|<br>", cell) if x.strip().strip("`")]
        picture = row.get("picture", "")
        said = re.match(r"(pass|finding|later)", row.get("verdict", ""), re.I)
        out.append({"screen": row.get("screen") or row.get("file") or "a screen", "files": split(row.get("file", "")),
                    "pictures": [] if re.match(r"(not seen|unseen|none|-|$)", picture, re.I) else
                    split(picture),
                    "verdict": said[1].lower() if said else "", "note": row.get("verdict", "")})
    return out


def rows_about(path, tables):
    """[(commit, row)] of every row that names a file, newest table first. A newer table replaces only the screens it names:
    by the screen's name, or, when it calls a picture something the older table never did, by the picture."""
    bare = lambda row: row["screen"].split("(")[0].strip().lower()
    latest, shown = {}, {}
    for at, table in reversed(tables):
        here, theirs = {}, {bare(row) for row in table}
        for row in table:
            if any(path == f or path.endswith("/" + f) for f in row["files"]):
                here.setdefault(bare(row), []).append((at, row))
        for screen, found in here.items():
            # One picture can draw two screens: a table that tells them apart keeps both. A replaced name stays replaced.
            renamed = any(p in shown and not shown[p] & theirs for _, row in found for p in row["pictures"])
            latest.setdefault(screen, [] if renamed else found)
        for row in table:
            for p in row["pictures"]:
                shown.setdefault(p, set()).add(bare(row))
    return [one for found in latest.values() for one in found]


def unchanged(row):
    """Is the file an agent opened still what it opened? A shared picture store can be written again while a grader reads it,
    and then the grade is of a picture nobody can see. A file that is gone is not held against it."""
    try:
        return not row.get("sha") or hashlib.sha256(Path(row["path"]).read_bytes()).hexdigest() == row["sha"]
    except OSError:
        return True


def meant(seen, screen):
    """Of the opened files one name matches, those the row means: a picture in a folder named for the row's screen, and not
    one from a `before` set."""
    word = re.match(r"\s*(\w+)", screen)
    named = [r for r in seen if word and any(part == word[1] or part.startswith(word[1] + "-") for part in Path(r["path"]).parts)]
    seen = named or seen
    return [r for r in seen if "before" not in Path(r["path"]).parts] or seen


def names(items, most=6):
    items = list(items)
    return ", ".join(items[:most]) + (f", and {len(items) - most} more" if len(items) > most else "")


# -- a pull request -------------------------------------------------------

QUIET = re.compile(r"^\s*(?://|/\*|\*(?!\s*[{,])|<!--|<(?:meta|link|title|script|base)\b|$)", re.I)      # draws nothing: a comment, or a page's head


def files_of(router, changes, read=lambda path: ""):
    """{path: skill} of the changed files that draw a screen, for [(path, patch, changed lines)]. Nothing when the
    change adds no element and is under five lines. `read` fetches a whole Swift or Kotlin file, whose screens show
    in lines a patch may not hold."""
    out, small, adds = {}, 0, False
    for path, patch, count in changes:
        if router.not_screens and router.not_screens.match(path):
            continue
        lines = [x for x in patch.splitlines() if x[:1] in "+-" and not x.startswith(("+++", "---"))]
        real = len([x for x in lines if not QUIET.match(x[1:])]) if lines else count
        if not real:
            continue
        added = "\n".join(x[1:] for x in lines if x.startswith("+"))
        skill = router.screen(path, added)
        adds = adds or bool(skill and router.adds_element(added))
        if not skill and path.endswith((".swift", ".kt")):
            skill = router.screen(path, read(path))
        if skill:
            out[path], small = skill, small + real
    return out if adds or small >= 5 else {}


def seconds(when):
    return dt.datetime.fromisoformat(str(when).replace("Z", "+00:00")).timestamp()


def hold(router, repo, pr, files, commits, named, comments, blob, date, kept=None, changes=lambda path, at: None, findings=None):
    """Why the screens in a pull request hold it, or None.

    files: {path: skill}. commits: [(author date, committer date)]. named: skills on its commits' and description's
    `Skills:` lines. comments: insiders' texts, oldest first. blob(path, sha) and date(sha) read GitHub.
    kept: a list that gets (file, screen, picture, look) for every picture that counted.
    changes(path, sha): {commit: (author date, committer date)} of the pull request's own changes to a file up to a commit,
    without what a merge only brought in from the base branch, or None when that is not known.
    findings: a list that gets (screen, what is wrong, the picture's digest) of each Finding row, for the caller to say whether
    the change brought it (compare.py). Without one, a Finding row holds."""
    sha, now = pr["head"]["sha"], max(seconds(c) for _, c in commits) + 120
    start = min(seconds(a) for a, _ in commits) - BEFORE
    head, writes = pr["head"].get("ref"), {}
    # A write after the last commit that changed the file is not in this pull request.
    until = {path: max((c for _, c in (changes(path, sha) or {}).values()), default=now - 120) + 120 for path in files}
    for row in rows("wrote"):       # on any branch: work is merged locally, and pushed under another name
        if (same_repo(row.get("repo"), repo) and row.get("path") in files and row["at"] <= until[row["path"]]
                and (row.get("branch") == head or row["at"] >= start)):
            writes.setdefault(row["path"], []).append(row)

    blind = []
    for path, skill in files.items():
        branches, able = {}, lambda row: router.met(skill, {*row["skills"], *skills_of(*who(row))})
        for row in writes.get(path, []):
            branches[row.get("branch")] = row
        # The last writer on each branch, unless someone able went over the file on the pull request's own branch since.
        after = max((r["at"] for r in writes.get(path, []) if r.get("branch") == head and able(r)), default=0)
        if (any(r["at"] > after and not able(r) for r in branches.values()) if branches else not router.met(skill, named)):
            blind.append(path)
    if blind:
        skill = files[blind[0]]
        return (f"{names(blind)} {'draws' if len(blind) == 1 else 'draw'} a screen, and whoever last changed "
                f"{'it' if len(blind) == 1 else 'them'} had no design skill loaded. Have that agent (SendMessage reaches a "
                f"finished one), or fleet:builder, load {skill}, go over the work, and fix what it finds. Work built on "
                f"another computer names it on a `Skills: {skill}` line in a commit or the description")

    builders = {who(row) for found in writes.values() for row in found}
    looks, tables, wrong = rows("opened"), [], {}
    this, made = f"{repo}#{pr['number']}", {}

    def unseen(path, skill, at, row):
        """Why one row does not show that its screen was looked at, or None."""
        if not row["pictures"]:
            return "not seen"
        if row["verdict"] == "finding" and findings is None:
            return f"it has a finding to fix: {row['note'][:120]}"
        if not row["verdict"]:
            return "its row has no verdict"
        if path not in writes and (path, at) not in made:
            made[path, at] = max((a for a, _ in (changes(path, at) or {}).values()), default=0) or date(at)
        since = writes[path][-1]["at"] if path in writes else made[path, at]
        every = row["pictures"]
        for picture in every:
            seen = [r for r in looks if shows(picture, r["path"])]
            for why, keep in ((f"no agent on this computer opened {picture}", lambda r: True),
                              (f"only the agent that built it opened {picture}",
                               lambda r: who(r) not in builders and r.get("type") != "fork"),
                              (f"whoever opened {picture} was not sent to {this}", lambda r: this.lower() in r.get("about", [])),
                              (f"whoever opened {picture} had not loaded {skill}",
                               lambda r: router.met(skill, set(r["skills"]))),
                              (f"{picture} is older than the change", lambda r: r["made"] >= since),
                              (f"{picture} was written again after it was opened, so the grade is of another picture", unchanged)):
                seen = [r for r in seen if keep(r)]
                if not seen:
                    return why
            seen = meant(seen, row["screen"])
            if len({r.get("sha") or r["path"] for r in seen}) > 1:
                return f"more than one opened picture is called {picture}, so the row needs more of its path"
            if kept is not None:
                kept.append((path, row["screen"], picture, seen[-1]))
            if findings is not None and row["verdict"] == "finding":
                findings.append((row["screen"], row["note"][:300], seen[-1].get("sha")))
        return None

    for text in comments:
        at = re.search(r"^\W*Screens at `?([0-9a-f]{7,40})\b", text, re.M | re.I)
        if at:
            tables.append((at[1], read_table(text)))
    same = {}

    def as_it_is(path, at):
        if (path, at) not in same:
            same[path, at] = (sha.startswith(at) or blob(path, at) == blob(path, sha)
                              or bool(changes(path, at)) and changes(path, at) == changes(path, sha))
        return same[path, at]

    for path, skill in files.items():
        found = rows_about(path, tables)
        current = [(at, row) for at, row in found if as_it_is(path, at)]
        unjudged = [(at, row) for at, row in found if row["verdict"] == "finding" and not as_it_is(path, at)]
        if not found:
            wrong[path] = "no row names it"
        elif not current:
            wrong[path] = f"it changed after {found[0][0][:8]}, where it was looked at"
        elif unjudged:
            wrong[path] = f"{unjudged[0][1]['screen']} had a finding at {unjudged[0][0][:8]}, and no row of that name has judged it since"
        for at, row in current if path not in wrong else ():
            why = unseen(path, skill, at, row)
            if why:
                wrong[path] = f"{row['screen']}: {why}"
                break
    if not wrong:
        return None
    needs = sorted({files[p] for p in wrong})
    return (f"its screens have not been looked at. {names([f'{p} ({why})' for p, why in wrong.items()])}. Take a picture of "
            "each at this commit, after the last change. Then launch fleet:test-judge, never the agent that built it: "
            f"`Grade the screens of {this} at {sha[:8]}`, in those words, with the pictures, the files, and the skill "
            f"{names(needs)}. Post its table as a comment under the line `Screens at {sha[:8]}`, and merge again:\n{TABLE}\n{RULES}")


# -- an audit -------------------------------------------------------------

LOOK = r"(?:design|ui|ux|visual|interface|screens?)"
# What may follow the thing to audit. Another noun makes it something else: a screen reader, a UI string, a review page.
END = (r"(?=\W*$|\s*[.,;:!?)\]]|\s+[-–—]|\s+(?:of|on|in|for|across|at|from|and|then|with|before|after|to|that|which|again|now|"
       r"using|against|by|as|please|first|so|but)\b)")
WORDS = r"^\W*(?:[\w'’]+\W+){0,40}?"
ASK = [re.compile(p, re.I) for p in (
    # "do a full design audit", "I want another UI review", and "Design audit of the app"
    WORDS + r"(?:do|run|make|perform|give|carry out|complete|start|finish|conduct|want|need|redo|repeat)\b"
    r"(?:\W+\w+){0,6}?\W+" + LOOK + r"\W+(?:\w+\W+){0,2}?(?:audit|review|critique)\b" + END,
    r"^\W*(?:(?:a|an|the|full|complete|another|fresh)\W+){0,3}" + LOOK + r"\W+(?:and\W+\w+\W+)?(?:audit|review|critique)\b" + END,
    # "audit every screen", "please review the design of the app", "you need to audit every surface"
    r"(?:^|" + WORDS + r"(?:need|want|like|have|please|then|and|you)\W+(?:you\W+)?(?:to\W+)?)\W*"
    r"(?:(?:please|now|then|and|can|could|you|to|fully|carefully|independently)\W+){0,4}(?:audit|critique|review|grade)\b"
    r"\W+(?:(?:all|both|half)\W+(?:of\W+)?)?(?:the|every|each|all|this|that|these|those|its|our|my|your|their|both)\b"
    r"(?:\W+(?!(?:in|of|against|for|to|on|with|at|from|and|or)\b)\w+){0,3}?\W+(?:designs?|screens?|surfaces?|ui|interface)\b" + END)]
ABOUT = re.compile(r"^\W*(?:why|how come|did|didn't|what|when|where|who|which|if|a request|you (?:had|said|did|were))\b", re.I)
NOT_ONE = re.compile(r"^\W*Not a design audit:\s*\S", re.M | re.I)
SPEAKS = re.compile(r"\b(?:audit|review|critique|graded?|design|screens?)", re.I)


def asks(text):
    """Does this ask for a design audit or review? A question about one, or a rule for them, does not."""
    text = re.sub(r"```.*?```|\"[^\"\n]*\"|“[^”\n]*”", " ", str(text or ""), flags=re.S)
    return any(not ABOUT.search(s) and any(p.search(s) for p in ASK) for s in re.split(r"(?<=[.!?;:])\s+|\n+", text))


def judge(router, session, text, since):
    """(record of a finished table, or None; what is wrong with it)."""
    table = read_table(text)
    if not table:
        return None, ["there is no table of screens"]
    design, used, wrong = router.design, {}, []
    looks = [r for r in rows("opened") if r.get("session") == session and r["at"] >= since]
    for row in table:
        screen = row["screen"]
        if not row["pictures"]:
            if not row["note"]:
                wrong.append(f"{screen}: not seen, with no reason")
            continue
        if not row["verdict"]:
            wrong.append(f"{screen}: the verdict is not Pass, Finding, or Later")
        for picture in row["pictures"]:
            seen = [r for r in looks if shows(picture, r["path"])]
            if not seen:
                wrong.append(f"{screen}: nobody opened {picture}")
            elif not any(design & set(r["skills"]) for r in seen):
                wrong.append(f"{screen}: {picture} was opened with no design skill loaded")
            elif used.setdefault(seen[-1]["path"], screen) != screen:
                wrong.append(f"{screen}: {picture} is already the picture of {used[seen[-1]['path']]}")
    if wrong:
        return None, wrong
    seen = [r for r in table if r["pictures"]]
    return {"graded": len({r["screen"] for r in seen}), "findings": sum(r["verdict"] == "finding" for r in seen),
            "unseen": [r["screen"][:60] for r in table if not r["pictures"]]}, []


def drawn(router, cwd):
    """How many files here draw a screen, by their names alone."""
    root = skill_routes.repository(cwd or ".")
    try:
        listed = skill_routes.git(root, "ls-files", "-z").split("\0") if root else []
    except (RuntimeError, OSError, subprocess.TimeoutExpired):
        return 0
    return sum(1 for p in listed if router.screen(p) and not (router.not_screens and router.not_screens.match(p)))


def told(record, files):
    count, findings = record["graded"], record["findings"]
    text = f"Design audit: {count} screen{'' if count == 1 else 's'} graded from pictures that were opened"
    text += f", {findings} finding{'' if findings == 1 else 's'}." if findings else "."
    text += f" Not seen: {names(record['unseen'], 20)}." if record["unseen"] else " None is listed as not seen."
    return text + (f" By their names, {files} files here draw screens." if files else "")


def owed_file(session, agent=""):
    return base() / "owed" / f"{clean(session) or 'none'}-{clean(agent) or 'main'}.json"


WHOLE = (f"The list of screens comes from the code, and not from whoever audits: `python3 {Path(__file__).resolve().parent / 'grid.py'}` "
         "prints every screen on every device the app is for, and why each has not passed. This is an audit of the app, so it is not "
         "finished while any is left. Take the pictures with the app's own launch doors and capture tools, and file each with the command it names.")


def unfinished(cwd):
    """What the grid says of an audit of the whole app: a line about what is left, or None when every pair has passed."""
    import grid             # it reads this file
    root = skill_routes.repository(cwd or ".")
    if not root:
        return None
    return grid.in_time(root, 30, "--audit")    # the hook itself has 60 seconds; an audit asks for every pair


def asked(data):
    text = data.get("prompt") or ""
    if text.startswith(("<", "/", "!", "This session is being continued")) or not asks(text):
        return
    app = bool(ALL.search(text) or not ONE.search(text))
    common.write_json(owed_file(data.get("session_id")), {"at": time.time(), "asked": 0, "app": app})
    for old in (base() / "owed").glob("*.json"):
        if time.time() - old.stat().st_mtime > OWED_FOR:
            old.unlink(missing_ok=True)
    print(json.dumps({"hookSpecificOutput": {"hookEventName": "UserPromptSubmit", "additionalContext": (
        "This asks for a design audit or review. It ends in this table, from you or from an agent "
        f"you launch for it (fleet:designer):\n{TABLE}\n{RULES} The rows are checked against the pictures that were "
        f"opened, and the person is shown the count. {WHOLE + ' ' if app else ''}An answer that is not an audit has the line `Not a design audit: ` and why.")}}))


def send_back(wrong):
    return ("Fleet: a design audit or review was asked for, and this does not show one yet: "
            f"{'; '.join(wrong[:8])}{f'; and {len(wrong) - 8} more' if len(wrong) > 8 else ''}. End with this table:\n{TABLE}\n"
            f"{RULES} If this is not a design audit, say so on a line that starts `Not a design audit: ` and why.")


def brief_of(data):
    """What an agent was asked, from its own transcript: its title and the first message in it."""
    path = data.get("agent_transcript_path")
    if not path:
        main = Path(str(data.get("transcript_path") or ""))
        path = main if main.name.startswith("agent-") else (
            main.with_suffix("") / "subagents" / f"agent-{clean(data.get('agent_id'))}.jsonl")
    path = Path(os.path.expanduser(str(path)))
    meta = common.read_json(path.with_suffix(".meta.json"), {})
    title = str(meta.get("description") or "") if isinstance(meta, dict) else ""
    try:
        with open(path) as f:
            for line in f:
                row = json.loads(line)
                if row.get("type") == "user":
                    said = (row.get("message") or {}).get("content")
                    if isinstance(said, list):
                        said = "\n".join(str(c.get("text") or "") for c in said if isinstance(c, dict))
                    return title, re.sub(r"<system-reminder.*?</system-reminder>", " ", str(said), flags=re.S)
    except (OSError, ValueError):
        pass
    return title, ""


def report(data):
    """An agent hands back what it was asked for. SubagentHandback carries the report; without it, the last message."""
    agent, session = clean(data.get("agent_id")), clean(data.get("session_id"))
    handed = data.get("tool_name") == "SubagentHandback"
    if not agent or (data.get("tool_name") and not handed):
        return
    file = owed_file(session, agent)
    state = common.read_json(file, {}) or {}
    if state.get("done") and not handed:            # SubagentStop follows a report that was already read
        return
    text = str((data.get("tool_input") or {}).get("message") if handed else data.get("last_assistant_message") or "")
    if not any(map(asks, brief_of(data))) or NOT_ONE.search(text):
        return common.write_json(file, {"done": True}) if handed else None
    router = skill_routes.load()
    record, wrong = judge(router, session, text, 0)
    if record:
        common.write_json(file, {"done": True})
        return add("tables", [{"at": time.time(), "session": session, "agent": agent, **record}])
    if state.get("asked", 0) < ASKS:
        common.write_json(file, {"asked": state.get("asked", 0) + 1})
        if handed:
            return common.deny(f"{send_back(wrong)} {common.SWITCH}")
        return print(json.dumps({"decision": "block", "reason": send_back(wrong)}))
    common.write_json(file, {"done": True})
    print(json.dumps({"systemMessage": f"An agent was asked for a design audit and did not show one: {'; '.join(wrong[:3])}."}))


def stop(data):
    session, text = clean(data.get("session_id")), str(data.get("last_assistant_message") or "")
    file = owed_file(session)
    owed = common.read_json(file)
    if not isinstance(owed, dict):
        return
    if time.time() - owed.get("at", 0) > OWED_FOR or NOT_ONE.search(text):
        return file.unlink(missing_ok=True)
    router = skill_routes.load()
    record, wrong = judge(router, session, text, owed["at"])
    if not record:
        done = [r for r in rows("tables") if r.get("session") == session and r["at"] >= owed["at"]]
        if done:
            record = {"graded": sum(r["graded"] for r in done), "findings": sum(r["findings"] for r in done),
                      "unseen": [s for r in done for s in r["unseen"]]}
    working = any(isinstance(t, dict) and t.get("type") in ("subagent", "workflow") for t in data.get("background_tasks") or [])
    if working or (not record and not SPEAKS.search(text)):
        return                                      # not reported yet, so still owed
    left = unfinished(data.get("cwd")) if record and owed.get("app") else None
    if record and not left:
        file.unlink(missing_ok=True)
        return print(json.dumps({"systemMessage": told(record, drawn(router, data.get("cwd")))}))
    if record:                  # it stays owed, so every later report of it carries the count
        common.write_json(file, {**owed, "asked": owed.get("asked", 0) + 1})
        if owed.get("asked", 0) < ASKS:
            return print(json.dumps({"decision": "block", "reason": (
                f"Fleet: this audit of the app is not finished. {left}. {WHOLE} If you must stop here, say that it is not finished, and how many are left.")}))
        return print(json.dumps({"systemMessage": f"The design audit is NOT finished, whatever the answer says. {left}."}))
    if owed.get("asked", 0) < ASKS:
        common.write_json(file, {**owed, "asked": owed.get("asked", 0) + 1})
        return print(json.dumps({"decision": "block", "reason": send_back(wrong)}))
    file.unlink(missing_ok=True)
    print(json.dumps({"systemMessage": f"No design audit is shown here, whatever the answer says: {'; '.join(wrong[:3])}."}))


MODES = {"--opened": opened, "--asked": asked, "--report": report, "--stop": stop}


def main(data):
    mode = MODES.get(sys.argv[1] if len(sys.argv) > 1 else "")
    if not mode:        # run by hand: every entry in hooks.json names its mode, so no real call is let by
        print(f"screens: name the moment to check: {' '.join(MODES)}", file=sys.stderr)
    elif not common.guards_off():
        mode(data)


if __name__ == "__main__":
    common.run_guard("screens", main)
