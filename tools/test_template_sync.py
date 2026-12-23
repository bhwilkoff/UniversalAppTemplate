#!/usr/bin/env python3
"""The sync manifest decides what the template writes into apps, so it is checked hard.

  python3 tools/test_template_sync.py   (exit 0 = pass)
"""
import copy
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import template_sync as ts  # noqa: E402

fails = []


def check(ok, what, detail=""):
    print(f"  {'PASS' if ok else 'FAIL'}  {what}" + (f"  ({detail})" if detail and not ok else ""))
    if not ok:
        fails.append(what)


m = ts.load()
paths = ts.tracked()
tracked = set(paths)

check(set(m["classes"]) == set(ts.CLASSES), "the manifest has exactly the three classes")

# Folders a new app removes (tools/new_app.py); in a copy without them there is nothing to match.
gone = tuple(pat for pat in ("fleet-plugin/**", "docs/research/**") if not (Path(__file__).resolve().parent.parent / pat[:-3]).is_dir())
for cls in ts.CLASSES:
    for i, e in enumerate(m["classes"][cls]):
        for pat in [p for p in e["patterns"] if p not in gone]:
            hit = [p for p in paths if ts.glob_regex(pat).match(p) and not any(ts.glob_regex(x).match(p) for x in e.get("exclude", []))]
            check(bool(hit), f"{cls}[{i}] pattern {pat!r} matches a tracked file")
        for pat in e.get("exclude", []):
            check(any(ts.glob_regex(pat).match(p) for p in paths), f"{cls}[{i}] exclude {pat!r} matches a tracked file")
        check(bool(e.get("why")), f"{cls}[{i}] says why")

two, none = [], []
for p in paths:
    classes = {c for c, _ in ts.matches(m, p)}
    if len(classes) > 1:
        two.append((p, sorted(classes)))
    if not classes:
        none.append(p)
check(not two, "no path is in two classes", str(two[:3]))
check(not none, "every tracked file is named by a class (decide new files when they are made)", str(none[:5]))

leaks = [p for p in paths if ts.classify(m, p) == "synced" and not ts.is_shared(m, p)]
check(not leaks, "every synced path is a shared file with no owner mark", str(leaks[:5]))


def synced_guards(manifest, candidates):
    """Guard files some synced pattern names. Read from the patterns, so a file not made yet counts too."""
    return [p for p in candidates if ts.is_guard(manifest, p) and any(ts.entry_matches(e, p) for e in manifest["classes"]["synced"])]


g = m["guards"]
guard_paths = paths + [g["plugin_folder"] + "hooks/hooks.json", g["plugin_folder"] + "scripts/agent_guard.py", g["settings_file"], *g["replaced_hooks"]]
check(not synced_guards(m, guard_paths), "no guard file is synced: each is read by a Claude review first", str(synced_guards(m, guard_paths)[:5]))
check("permissions" not in g["settings_keys"], "permission settings stay the owner's")

for p in paths:
    if ts.classify(m, p) == "synced":
        low = p.lower()
        if low.startswith((".github/workflows/", ".claude/hooks/", ".claude/settings")) or "secret" in low:
            check(False, f"synced path {p} is a workflow, hook, setting, or secret file")
            break
else:
    check(True, "no workflow, hook, setting, or secret file is synced")

for ex in m["examples"]:
    check(ts.classify(m, ex["path"]) == ex["class"], f"example {ex['path']} is {ex['class']}")

# Negative controls: the checks above must be able to fail.
bad = copy.deepcopy(m)
bad["classes"]["synced"].append({"patterns": ["AGENTS.md"], "why": "x"})
try:
    ts.classify(bad, "AGENTS.md")
    check(False, "control: a path in two classes is detected")
except ValueError:
    check(True, "control: a path in two classes is detected")

bad = copy.deepcopy(m)
bad["classes"]["synced"].append({"patterns": [".claude/hooks/**"], "why": "x"})
check(synced_guards(bad, guard_paths), "control: a replaced hook added to synced would be caught")

for pat in ("fleet-plugin/**", ".claude/settings.json", ".claude/hooks/*"):
    bad = copy.deepcopy(m)
    bad["classes"]["synced"].append({"patterns": [pat], "why": "x"})
    check(bool(synced_guards(bad, guard_paths)), f"control: {pat} added to synced would be caught")

check(not ts.glob_regex("docs/nothing-like-this/**").match(next(iter(tracked))), "control: a pattern that matches nothing is detectable")
check(ts.classify(m, "somewhere/unlisted/file.txt") == "never", "a path no pattern names is never")
check(ts.glob_regex("tools/*.py").match("tools/a.py") and not ts.glob_regex("tools/*.py").match("tools/x/a.py"), "* stops at a slash")
check(ts.glob_regex("docs/**").match("docs/a/b/c.md"), "** crosses slashes")

print("PASS" if not fails else f"FAIL: {len(fails)}")
sys.exit(1 if fails else 0)
