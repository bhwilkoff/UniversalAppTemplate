#!/usr/bin/env python3
"""
Every session pays for the skill listing, so each of our own skills gets a
short line in it: at most 300 characters, starting with when to use the skill,
then its trigger words. The detail belongs in the skill's body, which loads
only when the skill is used.

Skills written by other people (.claude/skills/OUTSIDE-SKILLS.json) are copies
and are not held to this.

Run: python3 tools/test_skill_descriptions.py   (exit 0 = pass)
"""
import json
import sys
from pathlib import Path

SKILLS = Path(__file__).resolve().parent.parent / ".claude/skills"
LIMIT = 300


def description(skill_md):
    """The description as a session reads it, from any of YAML's scalar styles."""
    lines = skill_md.read_text(encoding="utf-8").split("\n")
    front = lines[1:lines.index("---", 1)]
    start = next((i for i, line in enumerate(front) if line.startswith("description:")), None)
    if start is None:
        return ""
    parts = [front[start][len("description:"):].strip()]
    for line in front[start + 1:]:
        if line and not line.startswith((" ", "\t")):
            break
        parts.append(line.strip())
    text = " ".join(p for p in parts if p)
    if text[:1] == '"':
        return text[1:-1].replace('\\"', '"').replace("\\\\", "\\")
    if text[:1] == "'":
        return text[1:-1].replace("''", "'")
    return text.lstrip(">|-+ ")


def problems(text):
    found = []
    if len(text) > LIMIT:
        found.append(f"{len(text)} characters, the limit is {LIMIT}")
    if not text.startswith("Use "):
        found.append('does not start with when to use it ("Use ...")')
    if "Triggers:" not in text:
        found.append('has no "Triggers:" words')
    return found


def main():
    outside = set()
    for source in json.loads((SKILLS / "OUTSIDE-SKILLS.json").read_text())["sources"].values():
        outside.update(source.get("skills", {}))
    ours = sorted(p for p in SKILLS.glob("*/SKILL.md") if p.parent.name not in outside)
    failed = [(p.parent.name, why) for p in ours for why in problems(description(p))]
    for name, why in failed:
        print(f"  FAIL  {name}: {why}")
    if not ours:
        print("  FAIL  no skills found")
    print(f"{len(ours)} skills checked, {len(failed)} problems")
    return 1 if failed or not ours else 0


if __name__ == "__main__":
    sys.exit(main())
