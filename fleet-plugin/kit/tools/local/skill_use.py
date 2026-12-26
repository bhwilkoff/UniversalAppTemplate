#!/usr/bin/env python3
"""Count how often agents on this Mac loaded the skills their work needed.

    python3 skill_use.py              # read the last 14 days and print
    python3 skill_use.py --publish    # also add the counts to data/skills.json

Reads Claude Code transcripts (never changes them) and the skill guard's events.jsonl, with the
fleet plugin's own router and its reading of shell writes, so before and after are counted one
way. --publish appends counts to data/skills.json in the fleet repository through GitHub's API,
and only when fleet.json has "publish_skills": true. Only counts, app names listed in fleet.json,
the fleet's agent types, and skill names from the routing table leave this Mac: no prompt, path,
or session id.
"""
import argparse
import base64
import datetime as dt
import json
import os
import re
import subprocess
import sys
import time
from collections import Counter
from pathlib import Path

ROOT = Path(os.environ.get("FLEET_ROOT") or Path(__file__).resolve().parents[2])
CLAUDE = Path(os.environ.get("CLAUDE_CONFIG_DIR") or Path.home() / ".claude")
PATH = "data/skills.json"
KEEP = 200
NOTE = "How often agents loaded the skills their work needed. Counts only."
LEFT_OUT = {"web-fetch", "statusline-setup", "fork", "fleet:logs"}
TYPES = {"general-purpose", "Explore", "Plan", "claude", "claude-code-guide", "workflow agent"}
REVIEWERS = {"fleet:reviewer", "fleet:test-judge"}
SKILL_FILE = re.compile(r"skills/([\w.-]+)/SKILL\.md")
COMMAND = re.compile(r"<command-name>/?([\w:.-]+)</command-name>")
CHECKOUT = re.compile(r".*/(?:\.claude/worktrees/[^/]+|GitHub/([^/]+)|scratchpad/(?:[^/]+/)?(?:wt|apps)/([^/]+))/")


def plugin_scripts():
    """The fleet plugin's scripts: beside this kit, or else the installed plugin's."""
    named = os.environ.get("FLEET_PLUGIN")
    if named:
        return Path(named) / "scripts"
    beside = Path(__file__).resolve().parents[3] / "scripts"
    if (beside / "skill_routes.py").is_file():
        return beside
    installed = sorted(CLAUDE.glob("plugins/cache/universal-app-skills/fleet/*/scripts/skill_routes.py"),
                       key=lambda p: [int(n) for n in re.findall(r"\d+", p.parents[1].name)])
    if not installed:
        raise SystemExit("The fleet plugin's router was not found. Set FLEET_PLUGIN to a fleet-plugin folder.")
    return installed[-1].parent


def router_and_writes():
    sys.path.insert(0, str(plugin_scripts()))
    import common
    import skill_guard
    import skill_routes
    return common, skill_routes, skill_guard.writes


def placed(path, cwd):
    """(the path from its repository's root, the repository's name) for a written file, or None."""
    full = path if path.startswith("/") else os.path.normpath(os.path.join(cwd or "/", os.path.expanduser(path)))
    m = CHECKOUT.match(full)
    if m:
        named = m[1] or m[2]
        if not named:                                    # a .claude/worktrees checkout: named by what holds it
            held = re.search(r"/GitHub/([^/]+)/", full)
            named = held[1] if held else Path(full.split("/.claude/")[0]).name
        return full[m.end():], named
    if "/scratchpad/" in full or full.startswith(("/tmp/", "/private/tmp/")):
        return None
    if cwd and full.startswith(cwd.rstrip("/") + "/"):
        return full[len(cwd.rstrip("/")) + 1:], Path(cwd).name
    return None


def transcript(path, router, writes):
    """What one session or agent wrote and loaded."""
    wrote, loaded, tools = [], set(), 0
    with open(path, errors="ignore") as f:
        for line in f:
            if '"tool_use"' not in line and "<command-name>" not in line:
                continue
            try:
                row = json.loads(line)
                content = (row.get("message") or {}).get("content")
            except (ValueError, AttributeError):
                continue
            if isinstance(content, str):
                if row.get("type") == "user":
                    loaded.update(router.name(n) for n in COMMAND.findall(content))
                continue
            cwd = row.get("cwd") or ""
            for x in content if isinstance(content, list) else []:
                if not isinstance(x, dict) or x.get("type") != "tool_use":
                    continue
                tools += 1
                name, given = x.get("name"), x.get("input") or {}
                if name == "Skill":
                    loaded.add(router.name(str(given.get("skill", ""))))
                elif name == "Read":
                    loaded.update(router.name(n) for n in SKILL_FILE.findall(str(given.get("file_path", ""))))
                elif name in ("Write", "Edit", "NotebookEdit"):
                    target = str(given.get("file_path") or given.get("notebook_path") or "")
                    text = str(given.get("content") or given.get("new_string") or given.get("new_source") or "")
                    if target:
                        wrote.append((target, text, cwd))
                elif name == "Bash":
                    command = str(given.get("command", ""))
                    loaded.update(router.name(n) for n in SKILL_FILE.findall(command))
                    wrote += [(target, command, cwd) for target in writes(command)]
    return wrote, loaded - {""}, tools


def agent_type(path):
    if "/workflows/" in str(path):
        return "workflow agent"
    try:
        return json.loads(path.with_suffix("").with_suffix(".meta.json").read_text()).get("agentType") or "unknown"
    except (OSError, ValueError, AttributeError):
        return "unknown"


def events(state, since):
    rows = []
    for name in ("events.jsonl.1", "events.jsonl"):
        try:
            with open(state / "skills" / name) as f:
                for line in f:
                    try:
                        row = json.loads(line)
                        if row.get("at", 0) >= since:
                            rows.append(row)
                    except (ValueError, AttributeError, TypeError):
                        continue
        except OSError:
            continue
    return rows


def installed_skills():
    """{name: marketplace} for every skill an installed plugin carries."""
    return {p.parent.name: p.relative_to(CLAUDE / "plugins" / "cache").parts[0]
            for p in CLAUDE.glob("plugins/cache/*/*/*/skills/*/SKILL.md")}


def measure(router, writes, state, apps, days=14, now=None):
    """The counts. `apps` maps a repository folder's name to the app's name."""
    now = now or time.time()
    since, month = now - days * 86400, now - 30 * 86400
    total = Counter()
    by_app, by_type, by_skill = {}, {}, {}
    used, matched = set(), set()
    rows = {r["skill"] for r in router.rows} | set(router.home)
    present = installed_skills()
    known = rows | set(router.same) | set(present)

    def add(table, key, hit):
        entry = table.setdefault(key, [0, 0])
        entry[0] += bool(hit)
        entry[1] += 1

    for path in (CLAUDE / "projects").glob("**/*.jsonl"):
        try:
            modified = path.stat().st_mtime
        except OSError:
            continue
        if modified < month:
            continue
        wrote, loaded, tools = transcript(path, router, writes)
        loaded &= known                  # a slash command or a test's made-up folder is not a skill
        used |= loaded
        needed, app = {}, None
        for target, text, cwd in wrote:
            where = placed(target, cwd)
            if not where:
                continue
            skills = router.for_path(where[0], text)[0]
            matched.update(skills)
            if skills:
                app = app or apps.get(where[1], "other")
                needed.update(dict.fromkeys(skills))
        if modified < since or "/subagents/" not in str(path):
            continue
        kind = agent_type(path)
        if kind in LEFT_OUT or tools < 5:
            continue
        total["agents"] += 1
        kind = kind if kind in TYPES or kind.startswith("fleet:") else "other"
        if kind in REVIEWERS:
            total["reviewers"] += 1
            total["reviewers_read"] += bool(loaded)
        if not needed:
            continue
        met = [s for s in needed if router.met(s, loaded)]
        total["writers"] += 1
        total["writers_loaded"] += bool(met)
        total["needed"] += len(needed)
        total["needed_loaded"] += len(met)
        add(by_app, app, met)
        add(by_type, kind, met)
        for skill in needed:
            add(by_skill, skill, skill in met)

    named, got = set(), set()
    for row in events(state, since):
        who = (row.get("session"), row.get("agent"))
        if row.get("event") == "refused":
            total["refusals"] += 1
        for skill in row.get("skills") or []:
            (named if row.get("event") == "named" else got if row.get("event") == "loaded" else set()).add((who, skill))
    return {
        "date": dt.date.fromtimestamp(now).isoformat(), "days": days,
        **{k: total[k] for k in ("agents", "writers", "writers_loaded", "needed", "needed_loaded",
                                 "reviewers", "reviewers_read", "refusals")},
        "named": len(named), "named_unloaded": len(named - got),
        "by_app": by_app, "by_type": by_type, "by_skill": by_skill,
        "no_row": sorted(s for s in (used | set(present)) - rows - set(router.same)),
        "unused_matched": sorted((matched & rows) - used),
        "unused_unmatched": sorted(rows - used - matched),
    }


def public(counts, router):
    """The counts that may leave this Mac: a skill with no row is named only if its plugin is one the fleet uses."""
    present = installed_skills()
    ours = {"universal-app-skills", "swift-ios-skills"}
    return {**counts, "no_row": [s for s in counts["no_row"] if present.get(s) in ours]}


def share(n, of):
    return f"{n} of {of} ({round(100 * n / of)}%)" if of else f"{n} of {of}"


def report(c):
    out = [f"Last {c['days']} days, {c['agents']} agents.",
           f"Wrote a file needing a skill and loaded a needed one: {share(c['writers_loaded'], c['writers'])}",
           f"Needed skills loaded: {share(c['needed_loaded'], c['needed'])}",
           f"Reviewers that read any skill: {share(c['reviewers_read'], c['reviewers'])}",
           f"Refusals for each writing agent: {c['refusals'] / c['writers']:.2f}" if c["writers"] else "No writing agents.",
           f"Named but never loaded: {share(c['named_unloaded'], c['named'])}"]
    for title, table in (("By app", c["by_app"]), ("By agent type", c["by_type"]), ("By skill", c["by_skill"])):
        out.append(f"{title} (loaded / needed it):")
        out += [f"  {k}: {a}/{b}" for k, (a, b) in sorted(table.items(), key=lambda x: (-x[1][1], x[0]))]
    out += ["Loaded or installed with no row: " + (", ".join(c["no_row"]) or "none"),
            "Not used in 30 days, though a changed file matched: " + (", ".join(c["unused_matched"]) or "none"),
            "Not used in 30 days, and nothing matched: " + (", ".join(c["unused_unmatched"]) or "none")]
    return "\n".join(out)


def gh(*args, stdin=None):
    return subprocess.run(["gh", "api", *args], input=stdin, capture_output=True, text=True, timeout=25)


def publish(repo, reading):
    """Append `reading` to data/skills.json, replacing one from the same day. True when written."""
    got = gh(f"repos/{repo}/contents/{PATH}")
    sha, history = None, []
    if got.returncode == 0:
        body = json.loads(got.stdout)
        sha = body.get("sha")
        history = json.loads(base64.b64decode(body["content"]).decode() or "{}").get("readings", [])
    elif "404" not in got.stderr:
        return False
    history = [h for h in history if h.get("date") != reading["date"]] + [reading]
    doc = json.dumps({"note": NOTE, "readings": history[-KEEP:]}, indent=1)
    payload = {"message": "Skill use reading\n\nPublished by tools/local/skill_use.py.",
               "content": base64.b64encode(doc.encode()).decode(), **({"sha": sha} if sha else {})}
    return gh("-X", "PUT", f"repos/{repo}/contents/{PATH}", "--input", "-", stdin=json.dumps(payload)).returncode == 0


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("--days", type=int, default=14)
    ap.add_argument("--publish", action="store_true")
    a = ap.parse_args(argv)
    config = json.loads((ROOT / "fleet.json").read_text())
    apps = {(x.get("repository") or "").split("/")[-1]: x.get("name") for x in config.get("apps", [])}
    common, skill_routes, writes = router_and_writes()
    router = skill_routes.load()
    counts = measure(router, writes, common.state_dir(), apps, a.days)
    print(report(counts))
    if not a.publish:
        return 0
    repo = config.get("fleet_repository")
    if not config.get("publish_skills") or not repo:
        print('Not published: fleet.json does not have "publish_skills": true and a fleet repository.')
        return 1
    if not publish(repo, public(counts, router)):
        print(f"Not published: {PATH} could not be read or written.")
        return 1
    print(f"Added to {PATH} in {repo}.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
