#!/usr/bin/env python3
"""
Each session's default run of show is one the hub will accept.

docs/teaching/runs-of-show.json holds the six sessions of a cohort under
`weeks` (Prep is week 0, then weeks 1 to 5) as scenes in the hub's own shape, and humanshaped.org
seeds a new cohort from it. This checks the file's shape here, and then,
when the hub's code is reachable (the `site` branch of this repository, or
a path in HUB_SHOW_LIB), runs every scene through the hub's own
ShowLib.problem, the same rules the class builder and the database use.
In a copy of the template without the hub, that second part is skipped
and says so.

Run: python3 tools/test_runs_of_show.py   (exit 0 = pass)
"""
import json
import re
import os
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
FILE = ROOT / "docs/teaching/runs-of-show.json"
fails = []

# The hub's scene kinds and what each may carry (assets/show-lib.js, KINDS).
KEYS = {
    "talk": set(),
    "presenter": {"prompt"},
    "question": {"prompt", "options", "kind", "points", "question_id"},
    "design": {"template"},
    "rooms": {"prompt", "room_scenes"},
    "break": set(),
    "reflection": {"prompt"},
}
# The board templates the hub has, and the one this curriculum adds
# (`problem-tests`, a board for holding a candidate problem against the
# tests in docs/research/curriculum/06-instructional-design.md).
TEMPLATES = {"blank", "prompt", "moves", "questions", "problem-tests"}
PARTS = ["Your plans from last week", "One lesson from the method", "Try each app",
         "Plan your next week", "Your questions"]
NEXT_ROUND = "What will you try, what will you change, and how will you know it worked?"


def check(ok, what, detail=""):
    print(f"  {'PASS' if ok else 'FAIL'}  {what}" + (f"  ({detail})" if detail and not ok else ""))
    if not ok:
        fails.append(what)


data = json.loads(FILE.read_text())
sessions = data.get("weeks", [])
check([s.get("week") for s in sessions] == [0, 1, 2, 3, 4, 5],
      "`weeks` holds the six sessions, Prep (0) to week 5, in order", ", ".join(str(s.get("week")) for s in sessions))

for s in sessions:
    scenes = s.get("scenes", [])
    name = s.get("key", "?")
    total = sum(sc.get("minutes", 0) for sc in scenes)
    check(total == data.get("minutes"), f"{name}: the scenes fill the {data.get('minutes')} minutes", f"{total}")
    check(s.get("move") and s.get("question"), f"{name}: names its move and its question")
    check((ROOT / "docs/teaching" / s.get("guide", "")).exists(), f"{name}: its guide exists", s.get("guide", ""))
    for sc in scenes:
        k = sc.get("kind")
        check(set(sc) <= {"kind", "title", "minutes", "body", "config", "note"},
              f"{name}: {sc.get('title')} carries only the hub's scene fields", ", ".join(sorted(set(sc) - {"kind", "title", "minutes", "body", "config", "note"})))
        extra = set(sc.get("config", {})) - KEYS.get(k, set())
        check(k in KEYS and not extra, f"{name}: {sc.get('title')} is a {k} scene with only its own settings",
              ", ".join(sorted(extra)))
        tpl = sc.get("config", {}).get("template")
        if tpl is not None:
            check(tpl in TEMPLATES, f"{name}: {sc.get('title')} uses a known board template", tpl)
        if k == "rooms":
            inner = sum(r["minutes"] for r in sc["config"].get("room_scenes", []))
            check(0 < inner * 3 <= sc["minutes"], f"{name}: three turns fit inside {sc.get('title')}",
                  f"{inner} x 3 > {sc['minutes']}")
    check(any(sc["kind"] == "question" for sc in scenes), f"{name}: has a question scene")
    # Every session runs the five-part hour in docs/teaching/leading-a-session.md
    # (Ben, 2026-12-08): your plans from last week, one move from the method,
    # try each app, write your next round, your questions, at 6, 8, 30, 10 and
    # 6 minutes in one call, and 8, 10, 38, 13 and 6 in the 75-minute plan,
    # with no break and no board.
    sixty = (s.get("lengths") or {}).get("60", [])
    for label, plan, mins in (("75", scenes, [8, 10, 38, 13, 6]), ("60", sixty, [6, 8, 30, 10, 6])):
        check([sc.get("title") for sc in plan] == PARTS,
              f"{name} ({label}): runs the five parts in order", ", ".join(str(sc.get("title")) for sc in plan))
        check([sc.get("minutes") for sc in plan] == mins,
              f"{name} ({label}): the parts take {'/'.join(map(str, mins))} minutes", "/".join(str(sc.get("minutes")) for sc in plan))
        kinds = [sc.get("kind") for sc in plan]
        check(kinds[:2] == ["talk", "talk"] and kinds[3:] == ["reflection", "question"]
              and kinds[2] in (("rooms", "presenter") if label == "75" else ("presenter",)),
              f"{name} ({label}): each part is its own kind of scene", ", ".join(map(str, kinds)))
        check(bool(plan) and plan[-1].get("config", {}).get("prompt") == "What questions do you still have?",
              f"{name} ({label}): ends with Your questions")
        check(any(sc.get("config", {}).get("prompt") == NEXT_ROUND for sc in plan if sc.get("kind") == "reflection"),
              f"{name} ({label}): Plan your next week asks what they will try, change, and check")
    for minutes, other in (s.get("lengths") or {}).items():
        total = sum(sc.get("minutes", 0) for sc in other)
        check(total == int(minutes), f"{name}: its {minutes}-minute plan fills {minutes} minutes", f"{total}")
        for sc in other:
            extra = set(sc.get("config", {})) - KEYS.get(sc.get("kind"), set())
            check(sc.get("kind") in KEYS and not extra and set(sc) <= {"kind", "title", "minutes", "body", "config", "note"},
                  f"{name} ({minutes}): {sc.get('title')} is a {sc.get('kind')} scene with only its own settings", ", ".join(sorted(extra)))
        check(not any(sc["kind"] == "rooms" for sc in other) if int(minutes) <= 60 else True,
              f"{name}: its {minutes}-minute plan keeps everyone in one call")
    for q in s.get("questions", []):
        check(set(q) <= {"kind", "prompt", "choices", "points"} and q.get("prompt"),
              f"{name}: bank question has the bank's shape", q.get("prompt", "?"))
    check(len(s.get("questions", [])) >= 2, f"{name}: prepares questions for the bank")


# The hub's own rules, when its code can be reached.
def hub_show_lib():
    path = os.environ.get("HUB_SHOW_LIB")
    if path and Path(path).exists():
        return Path(path).read_text()
    for ref in ("origin/site", "site"):
        r = subprocess.run(["git", "-C", str(ROOT), "show", f"{ref}:assets/show-lib.js"],
                           capture_output=True, text=True)
        if r.returncode == 0 and r.stdout:
            return r.stdout
    return None


source = hub_show_lib()
node = shutil.which("node")
if not source or not node:
    print("  SKIP  the hub's own rules (no `site` branch or HUB_SHOW_LIB, or no node)")
else:
    with tempfile.TemporaryDirectory() as tmp:
        lib = Path(tmp) / "show-lib.js"
        lib.write_text(source)
        script = (
            "const L = require(process.argv[1]);"
            "const d = require(process.argv[2]);"
            "const out = [];"
            "for (const s of d.weeks) {"
            "  const all = [s.scenes].concat(Object.values(s.lengths || {}));"
            "  for (const list of all) for (const sc of list) { const p = L.problem(sc); if (p) out.push(s.key + ': ' + sc.title + ': ' + p); }"
            "  for (const q of (s.questions || [])) {"
            "    const c = { prompt: q.prompt, kind: q.kind }; if (q.choices) c.options = q.choices; if (q.points) c.points = q.points;"
            "    const p = L.problem({ kind: 'question', title: 'bank', minutes: 1, config: c }); if (p) out.push(s.key + ': bank: ' + q.prompt + ': ' + p); } }"
            "console.log(JSON.stringify(out));"
        )
        r = subprocess.run([node, "-e", script, str(lib), str(FILE)], capture_output=True, text=True)
        problems = json.loads(r.stdout or "[\"node failed: " + r.stderr.strip().replace('"', "'") + "\"]")
        check(not problems, "every scene and bank question passes the hub's ShowLib.problem", "; ".join(problems))

# Each guide's tables are written from this file (tools/teaching_tables.py).
r = subprocess.run([sys.executable, str(ROOT / "tools/teaching_tables.py"), "--check"], capture_output=True, text=True)
check(r.returncode == 0, "every guide's run-of-show tables match the file", (r.stderr or r.stdout).strip())


# Speaker notes send the leader only to places the panel has (Ben chose
# "Rewrite stale speaker notes", December 9, 2026). The Now, Plan, and Mine
# tabs are gone, and a part's own actions sit on the part, so a note never
# says "in Now", and never sends the leader to Tools for one of them.
GONE_TAB = re.compile(r"\b(?:in|under|from|at the foot of|foot of|your|the) (?:Now|Mine)\b|\bNow tab\b|"
                      r"\b(?:in|under|from) Plan\b(?! your next week)|\bPlan tab\b")
PART_ACTIONS = ("Open the question", "Reveal answers", "Close the question", "Open the board", "Put up the board",
                "Take the board down", "Send to breakouts", "Call everyone back", "End breakouts", "Record the session",
                "Read the answers", "Feature someone", "Who is ready to show", "Show it")
TOOLS = re.compile(r"\b(?:in|open|from|under) Tools\b|\bTools and press\b")


def stale_place(text):
    for sentence in re.split(r"(?<=[.!?])\s+", text or ""):
        if GONE_TAB.search(sentence):
            return sentence
        if TOOLS.search(sentence) and any(a in sentence for a in PART_ACTIONS):
            return sentence
    return None


# The negative control: the lines the December 9 audit found are caught.
for bad in ("While people arrive, press Open the main stage in Now, so everyone sees the welcome.",
            "Once most have answered, open Tools and press Ask where people stand. Then Read the answers in Tools.",
            "Open Send to breakouts in Tools.",
            "Coming next, at the foot of Now, names the part after this one."):
    check(stale_place(bad) is not None, "the stale-place check catches a known stale line", bad)
check(stale_place("Plan your next week: in Plan your next week, everyone writes. Turn on Ask where people stand.") is None,
      "the stale-place check passes a part named Plan your next week and a tool named without a place")


def notes(o):
    if isinstance(o, dict):
        for k, v in o.items():
            if k == "note" and isinstance(v, str):
                yield v
            else:
                yield from notes(v)
    elif isinstance(o, list):
        for v in o:
            yield from notes(v)


stale = [s for s in (stale_place(n) for n in notes(sessions)) if s]
for md in sorted((ROOT / "docs/teaching").glob("*.md")):
    stale += [f"{md.name}: {s}" for s in [stale_place(p.replace("\n", " ")) for p in md.read_text().split("\n\n")] if s]
check(not stale, "no note or guide sends the leader to a tab that is gone, or to Tools for a part's own action",
      " | ".join(stale))

print()
if fails:
    print(f"{len(fails)} failed")
    sys.exit(1)
print("all passed")
