#!/usr/bin/env python3
"""What each model did: one row per transcript, and a report (models.json, Decision 082 D).

  python3 models.py report [--days 7] [--check]   price by agent and model, waiting, wrong jobs,
                                                  refusals, and files fixed again and again
  python3 models.py replay                        run the job, design, and wait rules over old transcripts
  models.py --stop                                the SubagentStop hook: add that agent's row

A row holds the agent's type, the model its replies came from (never the one asked for), the job
kind, the launch's title, the repository, turns, tokens, looks, waits, refusals, and the fleet
version. It never holds a sentence of a prompt or a command. --check exits 1 when a job that
ran on this version ran on the wrong model.
"""
from __future__ import annotations

import argparse
import collections
import datetime as dt
import json
import re
import subprocess
import sys
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import agent_guard  # noqa: E402
import common  # noqa: E402
import device_guard as shell  # noqa: E402  the plugin's one shell reader
import wait_guard  # noqa: E402

RULES = agent_guard.RULES
KINDS = ("input", "write", "read", "output")
USAGE = {"input": "input_tokens", "write": "cache_creation_input_tokens", "read": "cache_read_input_tokens",
         "output": "output_tokens"}
REFUSAL = re.compile(r"Blocked by the fleet ([\w ]+?) guard: (.*)", re.S)
CACHE_SECONDS = 300


def folder() -> Path:
    return common.state_dir() / "models"


def version() -> str:
    return str((common.read_json(Path(__file__).resolve().parent.parent / ".claude-plugin" / "plugin.json", {})
                or {}).get("version") or "")


def lines_of(path: Path):
    try:
        with open(path, encoding="utf-8", errors="replace") as f:
            for line in f:
                if line.startswith("{"):
                    try:
                        yield json.loads(line)
                    except ValueError:
                        continue
    except OSError:
        return


def text_of(content) -> str:
    if isinstance(content, str):
        return content
    return "\n".join(str(b.get("text") or "") for b in content or [] if isinstance(b, dict) and b.get("type") == "text")


def kind_of(tool: str, args: dict) -> tuple:
    """What a next try has to change to be a different thing."""
    if tool == "Agent":
        return tool, args.get("subagent_type"), args.get("model")
    if tool == "Bash":
        return tool, tuple(argv[0] for argv, _ in shell.commands(str(args.get("command") or "")) if argv)[:4]
    return (tool,)


def row_of(path: Path) -> dict | None:
    meta = common.read_json(path.with_suffix(".meta.json"), {}) or {}
    agent = path.stem[6:] if path.stem.startswith("agent-") else "main"
    replies, models, calls, refused, open_refusals = {}, collections.Counter(), {}, [], {}
    prompt, cwd, started, ended, looks, waits, last = None, "", "", "", 0, 0, None
    waiting_ids = set()
    for d in lines_of(path):
        stamp = str(d.get("timestamp") or "")
        started, ended = started or stamp, stamp or ended
        cwd = cwd or str(d.get("cwd") or "")
        msg = d.get("message") if isinstance(d.get("message"), dict) else {}
        if d.get("type") == "user":
            if prompt is None and not d.get("isMeta"):
                prompt = text_of(msg.get("content")) or None
            for b in msg.get("content") if isinstance(msg.get("content"), list) else []:
                if not isinstance(b, dict) or b.get("type") != "tool_result" or b.get("tool_use_id") not in calls:
                    continue
                tool, args = calls[b["tool_use_id"]]
                found = REFUSAL.search(text_of(b.get("content"))) if b.get("is_error") else None
                earlier = open_refusals.pop(tool, None)
                if found:
                    refused.append([found[1] + " guard", common.rule_of(found[2]), False])
                    open_refusals[tool] = (len(refused) - 1, kind_of(tool, args))
                elif earlier and earlier[1] == kind_of(tool, args):
                    refused[earlier[0]][2] = True
        elif d.get("type") == "assistant" and msg.get("usage") and msg.get("model") not in (None, "<synthetic>"):
            key = msg.get("id") or d.get("uuid")
            if key not in replies:
                models[msg["model"]] += 1
                at = when(stamp)
                if last and at and at - last > CACHE_SECONDS:
                    waits += 1
                    waiting_ids.add(key)
                last = at or last
            replies[key] = {k: int(msg["usage"].get(v) or 0) for k, v in USAGE.items()}
            for b in msg.get("content") if isinstance(msg.get("content"), list) else []:
                if isinstance(b, dict) and b.get("type") == "tool_use" and b.get("id") not in calls:
                    args = b.get("input") if isinstance(b.get("input"), dict) else {}
                    calls[b["id"]] = (b.get("name"), args)
                    if b.get("name") == "Bash" and wait_guard.a_look(str(args.get("command") or "")):
                        looks += 1
                        waiting_ids.add("look:" + str(key))
    if not replies:
        return None
    kind = str(meta.get("agentType") or ("session" if agent == "main" else "general-purpose"))
    job = agent_guard.JOB.search(prompt or "") if agent != "main" else None
    tokens = {k: sum(r[k] for r in replies.values()) for k in KINDS}
    # Waiting: the rewrite after a pause past the cache, and the whole reply that only looked.
    waited = {k: 0 for k in KINDS}
    for key, r in replies.items():
        for k in KINDS:
            if f"look:{key}" in waiting_ids:
                waited[k] += r[k]
            elif key in waiting_ids and k == "write":
                waited[k] += r[k]
    title = str(meta.get("description") or "")[:80]
    ask = agent_guard.design_ask(prompt or "", title) if agent != "main" else ""
    return {"file": str(path), "agent": agent, "type": kind, "model": models.most_common(1)[0][0],
            "job": job[1].lower() if job else "", "title": title, "repo": cwd, "turns": len(replies),
            "tokens": tokens, "waited": waited, "looks": looks, "waits": waits, "refused": refused,
            "design": bool(ask), "twice": bool(agent != "main" and agent_guard.failed_fix(prompt or "")),
            "at": when(ended) or 0, "version": ""}


def when(stamp: str) -> float:
    try:
        return dt.datetime.fromisoformat(stamp.replace("Z", "+00:00")).timestamp()
    except ValueError:
        return 0


def rows() -> dict:
    return {r["file"]: r for r in lines_of(folder() / "rows.jsonl") if r.get("file")}


def keep(new: list[dict]) -> None:
    with common.locked("models"):
        have = rows()
        for r in new:
            r["version"] = r["version"] or (have.get(r["file"]) or {}).get("version", "")
            have[r["file"]] = r
        folder().mkdir(parents=True, exist_ok=True)
        tmp = folder() / "rows.tmp"
        tmp.write_text("".join(json.dumps(r) + "\n" for r in have.values()))
        tmp.replace(folder() / "rows.jsonl")


def transcripts(since: float):
    root = common.claude_dir() / "projects"
    for path in root.rglob("*.jsonl") if root.is_dir() else []:
        try:
            if path.stat().st_mtime >= since:
                yield path
        except OSError:
            continue


def scan(days: float) -> list[dict]:
    since = time.time() - days * 86400
    keep([r for p in transcripts(since) if (r := row_of(p))])
    return [r for r in rows().values() if r["at"] >= since]


def price(tokens: dict, model: str) -> float:
    rates = (RULES.get("prices") or {}).get(agent_guard.family(model) or "sonnet", {})
    return sum(tokens.get(k, 0) * rates.get(k, 0) for k in KINDS) / 1e6


def wrong(row: dict) -> str:
    """Why this job ran on the wrong model, or "". A session's own model is the owner's pick."""
    if row["agent"] == "main":
        return ""
    fam, kind = agent_guard.family(row["model"]), row["type"]
    if kind.startswith("fleet:"):
        fixed = agent_guard.definition_model(kind, "")
        if fixed and agent_guard.family(fixed) != fam:
            return f"{kind} is {fixed}'s"
    if fam == "opus" and kind not in agent_guard.OPUS_AGENTS:
        return "Opus is for design and a twice-failed bug"
    if row["job"] == "research" and fam not in RULES.get("research_models", []):
        return "research is Sonnet's"
    if row.get("design") and kind not in RULES.get("design_agents", []):
        return "a design is fleet:designer's"
    if row.get("twice") and row["job"] == "fix" and kind == "fleet:builder":
        return "a twice-failed bug is fleet:debugger's"
    return ""


def on_this_version(row: dict) -> bool:
    """A job this copy's rules held. A row no stop recorded has no version: its time says."""
    if row["version"]:
        return row["version"] == version()
    return row["at"] >= Path(__file__).resolve().parent.parent.stat().st_mtime


def waiting_share(found: list[dict]) -> float:
    total = sum(price(r["tokens"], r["model"]) for r in found)
    return 100 * sum(price(r["waited"], r["model"]) for r in found) / total if total else 0.0


def summary(days: float = 7) -> str:
    """The brief's line, from the rows already kept; "" when there are none."""
    since = time.time() - days * 86400
    found = [r for r in rows().values() if r.get("at", 0) >= since]
    if not found:
        return ""
    bad = sum(1 for r in found if wrong(r))
    return f"Models, {days:g} days: {bad} jobs on the wrong model, {waiting_share(found):.0f}% of tokens spent waiting."


def fixed_often(repos: set, days: int = 14) -> list[str]:
    out, seen = [], set()
    for repo in sorted(repos):
        try:
            top = subprocess.run(["git", "-C", repo, "rev-parse", "--path-format=absolute", "--git-common-dir"],
                                 capture_output=True, text=True, timeout=10)
            if top.returncode or top.stdout in seen:
                continue
            seen.add(top.stdout)
            log = subprocess.run(["git", "-C", repo, "log", f"--since={days}.days", "--name-only", "--format=%x00%s"],
                                 capture_output=True, text=True, errors="replace", timeout=30).stdout
        except (OSError, subprocess.TimeoutExpired):
            continue
        files = collections.Counter()
        for commit in log.split("\0")[1:]:
            subject, *names = commit.splitlines()
            if re.search(r"\bfix", subject, re.I):
                files.update(n for n in names if n)
        name = Path(top.stdout.strip()).parent.name
        out += [f"{name}/{f}: {n} fixes" for f, n in files.most_common() if n >= 3]
    return out


def report(days: float) -> tuple[str, list]:
    """(the report, the rows it read)."""
    found = scan(days)
    out = [f"Models, last {days:g} days: {len(found)} transcripts."]
    by = collections.Counter()
    for r in found:
        by[(r["type"], agent_guard.family(r["model"]) or r["model"])] += price(r["tokens"], r["model"])
    total = sum(by.values()) or 1
    out += ["", "Price by agent and model:"]
    out += [f"  {100 * v / total:5.1f}%  ${v:8.2f}  {t} on {m}" for (t, m), v in by.most_common()]
    out += ["", f"Waiting: {waiting_share(found):.0f}% of price, {sum(r['looks'] for r in found)} looks at GitHub, "
            f"{sum(r['waits'] for r in found)} pauses past the cache."]
    bad = [(r, wrong(r)) for r in found if wrong(r)]
    out += ["", f"Jobs on the wrong model: {len(bad)}"]
    out += [f"  {r['title'] or r['agent']} ({r['type']} on {r['model']}): {why}" for r, why in bad]
    since = time.time() - days * 86400
    counts, passed = collections.Counter(), collections.Counter()
    for d in lines_of(common.state_dir() / "denials.jsonl"):
        if d.get("at", 0) >= since:
            counts[(d.get("guard"), d.get("rule"))] += 1
    seen = collections.Counter()
    for r in found:
        for guard, rule, through in r.get("refused", []):
            seen[(guard, rule)] += 1
            passed[(guard, rule)] += through
    counts |= seen          # the larger of the two records of each refusal
    let = collections.Counter((d.get("guard"), d.get("rule")) for d in lines_of(common.state_dir() / "doubts.jsonl")
                              if d.get("at", 0) >= since)
    out += ["", f"Let through in doubt: {sum(let.values())}"] + [f"  {n:4}  {guard}: {rule}" for (guard, rule), n in let.most_common(10)]
    out += ["", f"Refusals: {sum(counts.values())}"]
    out += [f"  {n:4}  {guard}: {rule}" for (guard, rule), n in counts.most_common(15)]
    out += [f"Passed on the next try, unchanged in kind: {sum(passed.values())}"]
    out += [f"  {n:4}  {guard}: {rule}" for (guard, rule), n in passed.most_common(10) if n]
    often = fixed_often({r["repo"] for r in found if r["repo"]})
    out += ["", f"Files fixed three times or more in 14 days: {len(often)}"] + [f"  {f}" for f in often[:20]]
    return "\n".join(out), found


def replay() -> str:
    """The launch and wait rules over every old transcript. Prints counts only."""
    launches = lines = designs = refused = 0
    limits, window = RULES.get("looks") or {}, RULES.get("looks_minutes", 30) * 60
    for path in transcripts(0):
        model, times, seen = "", [], set()
        for d in lines_of(path):
            msg = d.get("message") if isinstance(d.get("message"), dict) else {}
            if d.get("type") != "assistant":
                continue
            model = msg.get("model") or model
            for b in msg.get("content") if isinstance(msg.get("content"), list) else []:
                if not isinstance(b, dict) or b.get("type") != "tool_use" or b.get("id") in seen:
                    continue
                seen.add(b.get("id"))
                args = b.get("input") if isinstance(b.get("input"), dict) else {}
                if b.get("name") == "Agent":
                    launches += 1
                    kind = args.get("subagent_type") or "general-purpose"
                    prompt, title = str(args.get("prompt") or ""), str(args.get("description") or "")
                    if kind not in RULES.get("design_agents", []) and agent_guard.design_ask(prompt, title):
                        designs += 1
                    elif kind in RULES.get("job_agents", []) and not agent_guard.job_line(prompt):
                        lines += 1
                elif b.get("name") == "Bash" and wait_guard.a_look(str(args.get("command") or "")):
                    at = when(str(d.get("timestamp") or ""))
                    times = [t for t in times if at - t < window]
                    if len(times) < limits.get(agent_guard.family(model) or "sonnet", 3):
                        times.append(at)
                    else:
                        refused += 1
    return (f"{launches} launches: {lines} had no `Job:` line where one is needed, {designs} asked a building "
            f"model for a design. Looks at GitHub the limit would have refused: {refused}.")


def stop(data: dict) -> None:
    path = data.get("agent_transcript_path")
    row = row_of(Path(path)) if path else None
    if row:
        row["version"] = version()
        row["type"] = data.get("agent_type") or row["type"]
        keep([row])


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("what", choices=("report", "replay"))
    ap.add_argument("--days", type=float, default=7)
    ap.add_argument("--check", action="store_true")
    a = ap.parse_args(argv)
    if a.what == "replay":
        print(replay())
        return 0
    text, found = report(a.days)
    print(text)
    if not a.check:
        return 0
    jobs = [r for r in found if r["agent"] != "main" and on_this_version(r)]
    failed = [r for r in jobs if wrong(r)]
    if not jobs:
        print(f"Not checked: no job has run on fleet {version()} in these days, so nothing is shown.")
        return 2
    print(f"Check: {len(failed)} of {len(jobs)} jobs on fleet {version()} ran on the wrong model.")
    return 1 if failed else 0


if __name__ == "__main__":
    if sys.argv[1:] == ["--stop"]:
        common.run_guard("models", stop)
    sys.exit(main())
