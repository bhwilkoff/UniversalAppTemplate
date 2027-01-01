#!/usr/bin/env python3
"""The one hook: run the newest installed copy's guards for this event, and give one answer.

Claude Code keeps the hooks a session loaded at its start, so a guard merged since would not
run in it. hooks/hooks.json therefore names only this file. It finds the newest installed copy
(common.newest_root), reads that copy's hooks/table.json (the rows hooks.json once held), and
runs the rows that match, at once, each with its own time limit. Any deny denies, any block
blocks, and the texts are joined. A copy that cannot be read or will not load is replaced by
the loaded one, and that is logged.
"""
from __future__ import annotations

import json
import os
import re
import subprocess
import sys
import tempfile
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))


def _another_copy() -> None:
    """This copy will not load, so it cannot even update itself: become the newest other copy
    in the plugin cache (cache/<marketplace>/<plugin>/<version>/scripts/) that does load."""
    own = Path(__file__).resolve()
    if len(own.parents) < 5 or own.parents[4].name != "cache":
        return
    number = lambda root: [int(n) for n in re.findall(r"\d+", root.name)]
    for root in sorted((p for p in own.parents[2].iterdir() if p != own.parents[1]), key=number, reverse=True):
        script = root / "scripts" / own.name
        if script.is_file() and subprocess.run(
                [sys.executable, "-c", "import sys; sys.path.insert(0, sys.argv[1]); import common, " + own.stem,
                 str(script.parent)], capture_output=True, timeout=20, stdin=subprocess.DEVNULL).returncode == 0:
            os.execv(sys.executable, [sys.executable, str(script), *sys.argv[1:]])


try:
    import common  # noqa: E402
except Exception:  # noqa: BLE001  a syntax error in common.py
    if __name__ == "__main__":
        _another_copy()
    raise

OWN = Path(__file__).resolve().parent.parent
# What a matcher is compared with, by event (hooks reference). Other events have no matcher.
SUBJECT = {"PreToolUse": "tool_name", "PostToolUse": "tool_name", "PostToolUseFailure": "tool_name",
           "PermissionDenied": "tool_name", "PermissionRequest": "tool_name", "SessionStart": "source",
           "SessionEnd": "reason", "SubagentStart": "agent_type", "SubagentStop": "agent_type",
           "ConfigChange": "source", "PreCompact": "trigger"}
CONTEXT_EVENTS = {"SessionStart", "UserPromptSubmit", "UserPromptExpansion"}   # plain text becomes context


def matches(matcher: str | None, value: str) -> bool:
    """Claude Code's reading: names joined by | or , are exact, anything else is a pattern."""
    if matcher in (None, "", "*"):
        return True
    if re.fullmatch(r"[\w\- |,]+", matcher):
        return value in [part.strip() for part in re.split(r"[|,]", matcher)]
    return re.search(matcher, value) is not None


def allowed_by_if(rule: str | None, data: dict) -> bool:
    """`Read(//**/SKILL.md)` against the file a Read names. A rule of another tool runs the
    row: a guard asked once too often is safe, and one not asked is not."""
    found = re.fullmatch(r"(\w+)\((.*)\)", rule or "")
    if not found or found[1] != "Read" or data.get("tool_name") != "Read":
        return True
    pattern = re.escape(found[2].lstrip("/")).replace(r"\*\*/", "(?:.*/)?").replace(r"\*", "[^/]*")
    return re.fullmatch(pattern, str((data.get("tool_input") or {}).get("file_path") or "").lstrip("/")) is not None


def usable(hook) -> bool:
    limit = hook.get("timeout", 60)
    return (isinstance(hook.get("command"), str) and bool(hook["command"])
            and isinstance(hook.get("args", []), list) and all(isinstance(a, str) for a in hook.get("args", []))
            and isinstance(limit, (int, float)) and not isinstance(limit, bool) and limit > 0)


def rows(root: Path, data: dict) -> tuple[list[dict], list[str]]:
    """(the rows to run, what is wrong with those that cannot be run). One bad row takes no
    other with it. Raises when the table as a whole holds no guard."""
    event = data.get("hook_event_name") or ""
    table = json.loads((root / "hooks" / "table.json").read_text())["hooks"]
    if not isinstance(table, dict) or not table.get("PreToolUse"):
        raise ValueError("its table names no guard before a tool")
    value = str(data.get(SUBJECT.get(event, "")) or "")
    good, bad = [], []
    for number, group in enumerate(table.get(event, [])):
        try:
            if event in SUBJECT and not matches(group.get("matcher"), value):
                continue
            for hook in group["hooks"]:
                if not usable(hook):
                    bad.append(f"{event} row {number}: {json.dumps(hook)[:120]}")
                elif allowed_by_if(hook.get("if"), data):
                    good.append(hook)
        except (AttributeError, KeyError, TypeError, ValueError, re.error) as err:
            bad.append(f"{event} row {number}: {type(err).__name__}: {err}")
    return good, bad


def argv(hook: dict, root: Path) -> list[str]:
    command = sys.executable if hook["command"] == "python3" else hook["command"]
    return [command, *(a.replace("${CLAUDE_PLUGIN_ROOT}", str(root)) for a in hook.get("args") or [])]


def start(hook: dict, root: Path, payload: str, env: dict):
    """(process, its output, its errors). Files, not pipes: a program the hook leaves behind
    would hold a pipe open and this would wait for it."""
    out, err, given = tempfile.TemporaryFile(), tempfile.TemporaryFile(), tempfile.TemporaryFile()
    given.write(payload.encode())
    given.seek(0)
    with given:
        process = subprocess.Popen(argv(hook, root), stdin=given, stdout=out, stderr=err,
                                   env={**env, "CLAUDE_PLUGIN_ROOT": str(root),
                                        # so that a guard that raises says so, and the loaded copy answers
                                        "FLEET_FALLBACK": "1" if root != OWN else ""})
    return process, out, err


def run_all(hooks: list[dict], root: Path, payload: str, env: dict, spares: list[dict] = ()) -> list[str]:
    """What each row printed, in table order."""
    began = time.monotonic()
    running = []
    for hook in hooks:
        try:
            running.append((hook, start(hook, root, payload, env)))
        except (OSError, ValueError) as err:
            common.log_error("run", f"{hook.get('args')}: {err}")
    printed = []
    for hook, (process, out, err) in running:
        name = " ".join(Path(a).name for a in hook.get("args") or [])
        with out, err:
            try:
                code = process.wait(max(began + hook.get("timeout", 60) - time.monotonic(), 0.1))
            except subprocess.TimeoutExpired:
                process.kill()
                process.wait()
                common.log_error("run", f"{name} ran out of its {hook.get('timeout', 60)} seconds")
                continue
            if code:
                err.seek(0)
                said = err.read().decode(errors="replace").strip().splitlines()
                common.log_error("run", f"{name} in {root.name} exited {code}: {said[-1] if said else ''}")
                if root != OWN:                       # it will not load or it raised: the loaded copy's answers
                    out.seek(0)
                    printed.append(out.read().decode(errors="replace"))
                    same = [s for s in spares if s.get("args") == hook.get("args")]
                    printed += run_all(same or [hook], OWN, payload, env)
                continue
            out.seek(0)
            printed.append(out.read().decode(errors="replace"))
    return printed


def merge(event: str, printed: list[str]) -> str:
    denies, blocks, contexts, messages, plain, extra = [], [], [], [], [], {}
    for text in (p.strip() for p in printed):
        if not text:
            continue
        try:
            said = json.loads(text) if text.startswith("{") else None
        except ValueError:
            said = None
        if not isinstance(said, dict):
            plain.append(text)
            if event in CONTEXT_EVENTS:
                contexts.append(text)
            continue
        specific = said.get("hookSpecificOutput") or {}
        if specific.get("permissionDecision") == "deny":
            denies.append(specific.get("permissionDecisionReason") or "")
        if specific.get("additionalContext"):
            contexts.append(specific["additionalContext"])
        if said.get("decision") == "block":
            blocks.append(said.get("reason") or "")
        if said.get("systemMessage"):
            messages.append(said["systemMessage"])
        extra.update({k: said[k] for k in ("continue", "stopReason", "suppressOutput") if k in said})
    if not (denies or blocks or messages or extra) and len(contexts) == len(plain):
        return "\n".join(plain)                 # nothing but text: pass it on as it came
    out, specific = dict(extra), {}
    if denies:
        specific.update(permissionDecision="deny", permissionDecisionReason="\n".join(denies))
    if contexts:
        specific["additionalContext"] = "\n".join(contexts)
    if specific:
        out["hookSpecificOutput"] = {"hookEventName": event, **specific}
    if blocks:
        out.update(decision="block", reason="\n".join(blocks))
    if messages:
        out["systemMessage"] = "\n".join(messages)
    return json.dumps(out) if out else ""


def stale_notice(data: dict, newest: Path) -> str:
    """Once in a session: the agents' instructions are loaded at its start and stay old."""
    if newest == OWN or data.get("hook_event_name") not in ("SessionStart", "UserPromptSubmit"):
        return ""
    sid = re.sub(r"[^A-Za-z0-9_-]", "", str(data.get("session_id") or "nosession"))
    told = common.state_dir() / "stale-told" / f"{sid}-{newest.name}"
    if told.exists():
        return ""
    told.parent.mkdir(parents=True, exist_ok=True)
    told.touch()
    return (f"Fleet {newest.name} runs here; this session loaded {OWN.name}, so its agents' instructions are the "
            "old ones until `/reload-plugins`.")


def main() -> int:
    payload = sys.stdin.read()
    try:
        data = json.loads(payload)
        event = data.get("hook_event_name") or ""
        installed = newest = common.newest_root(OWN)
        try:
            hooks, bad = rows(newest, data)
        except Exception as err:  # noqa: BLE001  whatever is wrong with it, the loaded copy still works
            common.log_error("run", f"{newest.name} cannot be read, so {OWN.name} runs: {err}")
            newest, (hooks, bad) = OWN, rows(OWN, data)
        for why in bad:
            common.log_error("run", f"{newest.name}/hooks/table.json: {why}")
        spares = []
        if newest != OWN:
            try:
                spares = rows(OWN, data)[0]
            except Exception as err:  # noqa: BLE001
                common.log_error("run", f"{OWN.name} cannot be read: {err}")
        env = {**os.environ, "FLEET_LOADED_ROOT": str(OWN), "FLEET_SESSION_PID": str(common.session_pid())}
        printed = run_all(hooks, newest, payload, env, spares)
        if bad:                              # a guard may be missing: the loaded copy's rows for it run
            named = [h.get("args") for h in hooks]
            printed += run_all([h for h in spares if h.get("args") not in named], OWN, payload, env)
        notice = stale_notice(data, installed)
        if notice:
            first = {"hookSpecificOutput": {"additionalContext": notice}, "systemMessage": notice}
            printed.insert(0, json.dumps(first))
        answer = merge(event, printed)
        if answer:
            print(answer)
    except Exception as err:  # noqa: BLE001  a broken dispatcher never stops work
        common.log_error("run", f"{type(err).__name__}: {err}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
