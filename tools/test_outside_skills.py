#!/usr/bin/env python3
"""Proof that tools/outside_skills.py reports what changed, writes only what it
should, and refuses what it must. Runs against a local fixture repository, no
network. The negative controls are the point: a check that never fails proves
nothing, so each refusal is shown to refuse.

    python3 tools/test_outside_skills.py
"""
import json
import os
import subprocess
import sys
import tempfile
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import outside_skills as O  # noqa: E402

failures = []


def check(ok, label):
    print(("ok   " if ok else "FAIL ") + label)
    if not ok:
        failures.append(label)


def sh(cwd, *args, inp=None):
    env = dict(os.environ, GIT_AUTHOR_NAME="t", GIT_AUTHOR_EMAIL="t@example.org",
               GIT_COMMITTER_NAME="t", GIT_COMMITTER_EMAIL="t@example.org")
    return subprocess.run(args, cwd=cwd, check=True, capture_output=True, text=True, env=env, input=inp).stdout.strip()


def commit(up, msg):
    sh(up, "git", "add", "-A")
    sh(up, "git", "commit", "-q", "-m", msg)
    return sh(up, "git", "rev-parse", "HEAD")


def put(base, rel, text):
    p = Path(base) / rel
    p.parent.mkdir(parents=True, exist_ok=True)
    p.write_text(text)


with tempfile.TemporaryDirectory() as tmp:
    tmp = Path(tmp)
    remote = tmp / "remote"
    up = remote / "someone" / "skills"
    up.mkdir(parents=True)
    sh(up, "git", "init", "-q", "-b", "main")
    put(up, "LICENSE", "MIT one\n")
    for n in ("alpha", "beta", "delta"):
        put(up, f"skills/{n}/SKILL.md", f"---\nname: {n}\n---\nv1\n")
    put(up, "skills/alpha/references/a.md", "ref v1\n")
    c1 = commit(up, "first")

    root = tmp / "app"
    skills = root / ".claude/skills"
    for n in ("alpha", "beta", "delta"):
        sh(tmp, "mkdir", "-p", str(skills / n))
        (skills / n / "SKILL.md").write_text(f"---\nname: {n}\n---\nv1\n")
    (skills / "alpha/references").mkdir()
    (skills / "alpha/references/a.md").write_text("ref v1\n")
    (skills / "beta/SKILL.md").write_text("---\nname: beta\n---\nv1 edited here\n")
    (skills / "own-skill").mkdir()
    (skills / "own-skill/SKILL.md").write_text("mine\n")
    lic = sh(up, "git", "rev-parse", "HEAD:LICENSE")
    manifest = {"version": 1, "sources": {"fx": {
        "repo": "someone/skills", "branch": "main", "license": "MIT", "license_file": "LICENSE",
        "license_blob": lic, "commit": c1, "discover": "skills",
        "skills": {"alpha": {"commit": c1}, "beta": {"commit": c1, "modified_here": True, "differs": ["SKILL.md"]},
                   "delta": {"commit": c1}}}}}
    O.save(root, manifest)
    base = ["--root", str(root), "--remote-base", str(remote), "--cache", str(tmp / "cache")]
    out_json = tmp / "r.json"

    def run(*args):
        return O.main([*args, *base])

    check(run("--check", "--json", str(out_json)) == 0 and json.loads(out_json.read_text())[0]["actionable"] is False,
          "no upstream change: check is quiet and not actionable")

    put(up, "skills/alpha/SKILL.md", "---\nname: alpha\n---\nv2\n")
    put(up, "skills/alpha/references/new.md", "new ref\n")
    put(up, "skills/beta/SKILL.md", "---\nname: beta\n---\nv2\n")
    sh(up, "git", "rm", "-q", "-r", "skills/delta")
    put(up, "skills/gamma/SKILL.md", "---\nname: gamma\n---\nv1\n")
    put(up, "skills/own-skill/SKILL.md", "theirs\n")
    put(up, "LICENSE", "something else\n")
    c2 = commit(up, "second")

    run("--check", "--json", str(out_json))
    r = json.loads(out_json.read_text())[0]
    check(r["ahead"] == 1, "check counts commits ahead")
    check([i["name"] for i in r["changed"]] == ["alpha"], "check lists the changed skill")
    check([i["name"] for i in r["held"]] == ["beta"], "check holds the modified-here skill")
    check([x["name"] for x in r["added"] if not x["conflict"]] == ["gamma"], "check lists the added skill")
    check([x["name"] for x in r["added"] if x["conflict"]] == ["own-skill"], "an upstream name that collides with a local skill is flagged")
    check([x["name"] for x in r["removed"]] == ["delta"], "check lists the removed skill")
    check(r["license_changed"], "check sees the license file change")

    before_beta = (skills / "beta/SKILL.md").read_text()
    body = tmp / "body.md"
    check(run("--update", "fx", "--pr-body", str(body)) == 0, "update runs")
    check("v2" in (skills / "alpha/SKILL.md").read_text() and (skills / "alpha/references/new.md").exists(), "update writes the changed skill")
    check((skills / "gamma/SKILL.md").exists(), "update writes the added skill")
    check((skills / "beta/SKILL.md").read_text() == before_beta, "update never touches a modified-here skill")
    check((skills / "own-skill/SKILL.md").read_text() == "mine\n", "update never overwrites a skill that is not tracked")
    check((skills / "delta/SKILL.md").exists(), "update leaves a removed skill for a person")
    m = O.load(root)["sources"]["fx"]
    check(m["skills"]["alpha"]["commit"] == c2 and m["skills"]["beta"]["commit"] == c1 and "gamma" in m["skills"],
          "manifest commits move for written skills only")
    check("beta" in body.read_text() and "compare" in body.read_text() and "license file changed" in body.read_text(),
          "pull request body names held skills, the range, and the license change")
    run("--check", "--json", str(out_json))
    r = json.loads(out_json.read_text())[0]
    check(not r["changed"] and not r["license_changed"] and r["held"], "after update only the held skill still differs")

    # negative controls
    try:
        O.safe_write(skills, "alpha", "../evil.md", "100644", b"x")
        check(False, "safe_write refuses a path that climbs out")
    except O.Refused:
        check(True, "safe_write refuses a path that climbs out")
    try:
        O.safe_write(skills, "../outside", "SKILL.md", "100644", b"x")
        check(False, "safe_write refuses a skill name that is not a plain folder")
    except O.Refused:
        check(True, "safe_write refuses a skill name that is not a plain folder")
    try:
        O.safe_write(skills, "alpha", "link", "120000", b"/etc/passwd")
        check(False, "safe_write refuses a symlink")
    except O.Refused:
        check(True, "safe_write refuses a symlink")

    blob = sh(up, "git", "hash-object", "-w", "--stdin", inp="/etc/passwd")
    sh(up, "git", "update-index", "--add", "--cacheinfo", f"120000,{blob},skills/alpha/trap")
    sh(up, "git", "commit", "-q", "-m", "symlink")
    snapshot = (skills / "alpha/SKILL.md").read_text()
    check(run("--update", "fx") == 1 and not (skills / "alpha/trap").exists() and (skills / "alpha/SKILL.md").read_text() == snapshot,
          "update refuses an upstream symlink and writes nothing for it")

    # a source installed from its author is never checked or written
    man2 = O.load(root)
    man2["sources"]["fx"]["installed_from_author"] = True
    man2["sources"]["fx"]["status"] = "installed from its author's marketplace, not copied"
    O.save(root, man2)
    put(up, "skills/alpha/SKILL.md", "---\nname: alpha\n---\nv3\n")
    commit(up, "third")
    snap2 = (skills / "alpha/SKILL.md").read_text()
    run("--check", "--json", str(out_json))
    check(json.loads(out_json.read_text()) == [], "check skips a source installed from its author")
    check(run("--update", "fx") == 1 and (skills / "alpha/SKILL.md").read_text() == snap2,
          "update refuses a source installed from its author and writes nothing")
    man2["sources"]["fx"].pop("installed_from_author")
    O.save(root, man2)
    run("--check", "--json", str(out_json))
    check(len(json.loads(out_json.read_text())) == 1, "negative control: without the mark the same source is checked")

# the real record: the Apple source is installed from its author, with no copy left behind
real = O.load(O.ROOT)["sources"]["swift-ios-skills"]
check(real.get("installed_from_author") is True and "skills" not in real,
      "the Apple framework source is recorded as installed from its author")
check(not [n for n in real["formerly_copied"] if (O.ROOT / ".claude/skills" / n).exists()],
      "no formerly copied Apple skill remains in .claude/skills")

if failures:
    print(f"\n{len(failures)} failed")
    sys.exit(1)
print("\nall passed")
