#!/usr/bin/env python3
"""Keep skills written by other people current, one reviewed pull request at a time.

The record is .claude/skills/OUTSIDE-SKILLS.json: for each outside source, the
repository, the license as that repository states it, the commit the copies were
last matched to, and for each skill its path inside the source and its own
commit. A skill marked modified_here has been edited in this template, so the
tool reports its upstream changes and never writes over it. A source marked
installed_from_author is not copied at all (its license is not one the template
may redistribute): the tool skips it in --check and refuses to --update it.

    python3 tools/outside_skills.py --check [--source NAME] [--json FILE]
    python3 tools/outside_skills.py --update SOURCE [--pr-body FILE]
    python3 tools/outside_skills.py --list

Nothing fetched is ever run. Upstream content is read with git plumbing
(ls-tree, cat-file) and written as plain files, only under
.claude/skills/<name>/, and only regular files.

Standard library only. Needs git on the path.
"""
import argparse
import json
import os
import re
import stat
import subprocess
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
NAME_RE = re.compile(r"^[a-z0-9][a-z0-9-]{0,63}$")
ROOT_EXCLUDES = {".git", ".github", ".DS_Store", "__pycache__"}


class Refused(Exception):
    pass


def git(repo, *args, check=True, raw=False):
    env = dict(os.environ, GIT_TERMINAL_PROMPT="0", GIT_CONFIG_NOSYSTEM="1")
    p = subprocess.run(["git", "-C", str(repo), "-c", "core.hooksPath=/dev/null", *args],
                       capture_output=True, env=env)
    if check and p.returncode != 0:
        raise RuntimeError(f"git {' '.join(args[:3])} failed: {p.stderr.decode(errors='replace').strip()}")
    return p.stdout if raw else p.stdout.decode(errors="replace").strip()


def load(root):
    return json.loads((root / ".claude/skills/OUTSIDE-SKILLS.json").read_text())


def save(root, manifest):
    (root / ".claude/skills/OUTSIDE-SKILLS.json").write_text(json.dumps(manifest, indent=1) + "\n")


def fetch(source, s, remote_base, cache):
    """Clone or update a bare-ish cache of the source; return its directory and head."""
    d = Path(cache) / s["repo"].replace("/", "_")
    url = f"{remote_base.rstrip('/')}/{s['repo']}" + ("" if "://" not in remote_base else ".git")
    env = dict(os.environ, GIT_TERMINAL_PROMPT="0")
    if not (d / ".git").exists():
        d.parent.mkdir(parents=True, exist_ok=True)
        cmd = ["git", "clone", "-q", "--no-checkout", "-c", "core.hooksPath=/dev/null"]
        if remote_base.startswith("https://"):
            cmd += ["--filter=blob:none"]
        subprocess.run(cmd + [url, str(d)], check=True, env=env, capture_output=True)
    git(d, "fetch", "-q", "origin", f"+{s['branch']}:refs/remotes/origin/{s['branch']}")
    return d, git(d, "rev-parse", f"refs/remotes/origin/{s['branch']}")


def tree(d, commit, path, exclude):
    """{relative path: (mode, blob)} of a skill's files at a commit."""
    args = ["ls-tree", "-r", "-z", commit]
    if path:
        args += ["--", path + "/"]
    out = git(d, *args, check=False, raw=True).decode(errors="replace")
    files = {}
    for rec in filter(None, out.split("\0")):
        meta, p = rec.split("\t", 1)
        mode, kind, sha = meta.split()
        rel = p[len(path) + 1:] if path else p
        parts = rel.split("/")
        if set(parts) & ROOT_EXCLUDES or parts[0] in exclude or rel in exclude:
            continue
        files[rel] = (mode, sha)
    return files


def discover(d, commit, s):
    out = git(d, "ls-tree", "--name-only", commit, s["discover"] + "/", check=False)
    found = {}
    for p in out.splitlines():
        name = p.split("/")[-1]
        has_skill = subprocess.run(["git", "-C", str(d), "cat-file", "-e", f"{commit}:{p}/SKILL.md"],
                                   capture_output=True).returncode == 0
        if NAME_RE.match(name) and has_skill:
            found[name] = p
    return found


def skill_path(s, name, e):
    return e.get("path", f"{s['discover']}/{name}" if "discover" in s else "")


def analyze(source, s, d, head, root):
    skills_dir = root / ".claude/skills"
    exclude = set(s.get("exclude", []))
    res = {"source": source, "repo": s["repo"], "recorded": s["commit"], "head": head,
           "ahead": int(git(d, "rev-list", "--count", f"{s['commit']}..{head}")),
           "changed": [], "held": [], "added": [], "removed": [], "unchanged": [],
           "license": s["license"], "license_changed": False, "log": []}
    for name, e in sorted(s["skills"].items()):
        p = skill_path(s, name, e)
        old = tree(d, e["commit"], p, exclude)
        new = tree(d, head, p, exclude)
        if "SKILL.md" not in new:
            res["removed"].append({"name": name, "path": p})
            continue
        delta = {"added": sorted(set(new) - set(old)), "removed": sorted(set(old) - set(new)),
                 "modified": sorted(k for k in set(old) & set(new) if old[k] != new[k])}
        if not any(delta.values()):
            res["unchanged"].append(name)
            continue
        log = git(d, "log", "--format=%h %s", f"{e['commit']}..{head}", *(["--", p] if p else []))
        item = {"name": name, "path": p, "from": e["commit"], "delta": delta,
                "commits": [{"sha": l.split(" ", 1)[0], "subject": l.split(" ", 1)[1] if " " in l else ""}
                            for l in log.splitlines()]}
        (res["held"] if e.get("modified_here") else res["changed"]).append(item)
    if "discover" in s:
        have = {n for n in s["skills"]}
        local = {q.name for q in skills_dir.iterdir() if q.is_dir()} if skills_dir.is_dir() else set()
        for name, p in sorted(discover(d, head, s).items()):
            if name in have:
                continue
            note = "a skill of this name already exists here and is not tracked" if name in local else ""
            res["added"].append({"name": name, "path": p, "conflict": note})
    if s.get("license_file"):
        blob = git(d, "rev-parse", f"{head}:{s['license_file']}", check=False)
        res["license_changed"] = blob != s.get("license_blob")
        res["license_now"] = blob or "license file missing upstream"
    res["actionable"] = bool(res["changed"] or [a for a in res["added"] if not a["conflict"]]
                             or res["license_changed"])
    res["log"] = [c for it in res["changed"] + res["held"] for c in it["commits"]]
    return res


def safe_write(skills_dir, name, rel, mode, data):
    if not NAME_RE.match(name):
        raise Refused(f"skill name {name!r} is not a plain folder name")
    p = Path(rel)
    if p.is_absolute() or ".." in p.parts or "" in rel.split("/") or ".git" in p.parts:
        raise Refused(f"{name}: path {rel!r} is not a plain relative path")
    if mode not in ("100644", "100755"):
        raise Refused(f"{name}: {rel} is not a regular file (mode {mode})")
    base = (skills_dir / name).resolve()
    dest = (skills_dir / name / p)
    if not str(dest.resolve().parent).startswith(str(base)):
        raise Refused(f"{name}: {rel} would land outside .claude/skills/{name}/")
    dest.parent.mkdir(parents=True, exist_ok=True)
    if dest.is_symlink():
        dest.unlink()
    dest.write_bytes(data)
    dest.chmod(0o755 if mode == "100755" else 0o644)


def apply_skill(d, head, s, name, p, delta, skills_dir):
    exclude = set(s.get("exclude", []))
    new = tree(d, head, p, exclude)
    for rel in delta["added"] + delta["modified"] if delta else new:
        mode, sha = new[rel]
        safe_write(skills_dir, name, rel, mode, git(d, "cat-file", "blob", sha, raw=True))
    for rel in (delta["removed"] if delta else []):
        target = skills_dir / name / rel
        if target.is_file() and not target.is_symlink():
            target.unlink()


def pr_body(res, s):
    L = [f"Upstream: [{res['repo']}](https://github.com/{res['repo']}), "
         f"`{res['recorded'][:8]}` to `{res['head'][:8]}` "
         f"([compare](https://github.com/{res['repo']}/compare/{res['recorded']}...{res['head']})), "
         f"{res['ahead']} commits ahead.", ""]
    L.append(f"License as the repository states it: {res['license']}.")
    if res["license_changed"]:
        L.append(f"**The license file changed upstream.** Read it before merging: "
                 f"https://github.com/{res['repo']}/blob/{res['head']}/{s['license_file']}")
    L.append("")
    if res["changed"]:
        L.append("## Updated skills")
        for it in res["changed"]:
            dl = it["delta"]
            L.append(f"- `{it['name']}`: {len(dl['modified'])} changed, {len(dl['added'])} added, "
                     f"{len(dl['removed'])} removed files "
                     f"([history](https://github.com/{res['repo']}/commits/{res['head']}/{it['path']}))")
            for c in it["commits"][:8]:
                L.append(f"  - [`{c['sha']}`](https://github.com/{res['repo']}/commit/{c['sha']}) {c['subject']}")
        L.append("")
    new = [a for a in res["added"] if not a["conflict"]]
    if new:
        L.append("## New skills upstream, added here")
        L += [f"- `{a['name']}` ([source](https://github.com/{res['repo']}/tree/{res['head']}/{a['path']}))" for a in new]
        L.append("")
    if res["removed"]:
        L.append("## Gone upstream, still here")
        L += [f"- `{r['name']}`: not found at `{r['path']}`; left in place for a person to retire or keep" for r in res["removed"]]
        L.append("")
    if res["held"]:
        L.append("## Modified here, not touched")
        L += [f"- `{h['name']}`: upstream changed {', '.join(h['delta']['modified'] + h['delta']['added'] + h['delta']['removed'])}" for h in res["held"]]
        L.append("")
    L += ["## Before merging", "Read the diff as you would a stranger's code. Skills are instructions the agent will follow, "
          "so look for new commands, new downloads, and changed permissions (`allowed-tools`). "
          "Nothing here was run. This pull request is never merged automatically.", ""]
    return "\n".join(L)


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--check", action="store_true")
    ap.add_argument("--update", metavar="SOURCE")
    ap.add_argument("--list", action="store_true")
    ap.add_argument("--source", help="limit --check to one source")
    ap.add_argument("--json", metavar="FILE", help="write the check report as JSON")
    ap.add_argument("--pr-body", metavar="FILE", help="with --update, write the pull request body")
    ap.add_argument("--remote-base", default=os.environ.get("OUTSIDE_SKILLS_REMOTE", "https://github.com"))
    ap.add_argument("--cache", default=os.environ.get("OUTSIDE_SKILLS_CACHE") or str(Path(tempfile.gettempdir()) / "outside-skills-cache"))
    ap.add_argument("--root", default=str(ROOT), help="repository root (tests use a fixture)")
    a = ap.parse_args(argv)
    root = Path(a.root)
    man = load(root)
    skills_dir = root / ".claude/skills"

    if a.list:
        for k, s in man["sources"].items():
            if s.get("installed_from_author"):
                print(f"{k}: {s['repo']}, license {s['license']}, {s['status']}")
                continue
            held = [n for n, e in s["skills"].items() if e.get("modified_here")]
            print(f"{k}: {s['repo']} {s['commit'][:8]} {len(s['skills'])} skills, license {s['license']}"
                  + (f", modified here: {', '.join(held)}" if held else ""))
        return 0

    if a.check:
        names = [a.source] if a.source else list(man["sources"])
        reports = []
        for k in names:
            if k not in man["sources"]:
                print(f"unknown source {k}", file=sys.stderr)
                return 2
            s = man["sources"][k]
            if s.get("installed_from_author"):
                print(f"{k} ({s['repo']}): {s['status']}; nothing to check")
                continue
            d, head = fetch(k, s, a.remote_base, a.cache)
            r = analyze(k, s, d, head, root)
            reports.append(r)
            touching = len({c["sha"] for c in r["log"]})
            state = "up to date" if r["ahead"] == 0 else f"{r['ahead']} commits ahead, {touching} touch tracked skills"
            print(f"{k} ({r['repo']}): {state}, recorded {r['recorded'][:8]}, upstream {head[:8]}")
            for key, label in (("changed", "changed"), ("held", "changed upstream but modified here (held)")):
                for it in r[key]:
                    dl = it["delta"]
                    print(f"  {label}: {it['name']} ({len(dl['modified'])} modified, {len(dl['added'])} added, {len(dl['removed'])} removed files)")
            for x in r["added"]:
                print(f"  added upstream: {x['name']}" + (f" ({x['conflict']})" if x["conflict"] else ""))
            for x in r["removed"]:
                print(f"  removed upstream: {x['name']}")
            if r["license_changed"]:
                print(f"  LICENSE FILE CHANGED upstream (was recorded as: {r['license']})")
        if a.json:
            Path(a.json).write_text(json.dumps(reports, indent=1))
        n = sum(1 for r in reports if r["actionable"])
        print(f"{n} of {len(reports)} sources have something to review." if n else
              f"Checked {len(reports)} sources; nothing new to review.")
        return 0

    if a.update:
        k = a.update
        if k not in man["sources"]:
            print(f"unknown source {k}", file=sys.stderr)
            return 2
        s = man["sources"][k]
        if s.get("installed_from_author"):
            print(f"refused: {k} is {s['status']}; the template never writes its files", file=sys.stderr)
            return 1
        d, head = fetch(k, s, a.remote_base, a.cache)
        r = analyze(k, s, d, head, root)
        body = pr_body(r, s)
        written = []
        try:
            for it in r["changed"]:
                apply_skill(d, head, s, it["name"], it["path"], it["delta"], skills_dir)
                s["skills"][it["name"]]["commit"] = head
                written.append(it["name"])
            for x in r["added"]:
                if x["conflict"]:
                    continue
                apply_skill(d, head, s, x["name"], x["path"], None, skills_dir)
                entry = {"commit": head}
                if "discover" not in s:
                    entry["path"] = x["path"]
                s["skills"][x["name"]] = entry
                written.append(x["name"])
        except Refused as e:
            print(f"refused: {e}", file=sys.stderr)
            return 1
        if r["held"]:
            s["commit"] = max([e["commit"] for e in s["skills"].values()],
                              key=lambda c: int(git(d, "log", "-1", "--format=%ct", c)))
        else:
            s["commit"] = head
        if r["license_changed"] and s.get("license_file"):
            s["license_blob"] = r["license_now"] if len(r["license_now"]) == 40 else s.get("license_blob")
        save(root, man)
        print(f"wrote {len(written)} skills: {', '.join(written) or 'none'}")
        for h in r["held"]:
            print(f"held (modified here, not touched): {h['name']}")
        for x in r["removed"]:
            print(f"gone upstream, left in place: {x['name']}")
        if a.pr_body:
            Path(a.pr_body).write_text(body)
        return 0

    ap.print_help()
    return 2


if __name__ == "__main__":
    sys.exit(main())
