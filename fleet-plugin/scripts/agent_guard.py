#!/usr/bin/env python3
"""The model guard: every agent launch names its model, and costly models are counted.

PreToolUse on Agent denies a launch when
  1. no model is named and the agent's definition does not fix one;
  2. it is a fork (which always inherits) from a session not on Sonnet or Haiku;
  3. it would be one more Fable, or Opus, than this machine allows at once;
  4. it comes from inside a Fable agent;
  5. this Mac is short of memory, swap, disk, or processor time (mac/devlease.py);
  6. it names a model other than the one a fleet agent's definition fixes;
  7. it would run Opus on anything but fleet:designer or fleet:debugger.

The same script, on SubagentStart, SubagentStop, PostToolUse, PostToolUseFailure,
and PermissionDenied, keeps the count in ~/.humanshaped/fleet/agents/. SubagentStart
carries no model (Claude Code hooks reference), so the launch writes a claim keyed
by tool_use_id and the later events bind it to the agent's id.
"""
from __future__ import annotations

import os
import re
import sys
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import common  # noqa: E402

DEFAULT_LIMITS = {"fable": 1, "opus": 3}
UNBOUND_TTL = 600           # a launch that never started (a prompt declined by hand)
BOUND_TTL = 3 * 3600        # an agent whose stop was never heard
STOPPED_TTL = 24 * 3600     # kept so a resumed agent is counted again
# Built-in agents whose model Claude Code itself fixes (sub-agents reference).
BUILTIN = {"statusline-setup": "sonnet", "claude-code-guide": "haiku", "web-fetch": "haiku"}
# The owner's rule: Opus designs, and takes a bug that survived two fixes. Everything else runs on less.
OPUS_AGENTS = ("fleet:designer", "fleet:debugger")
FIX = ("Name the model on the launch (model: sonnet for building, fable for one hard task, haiku for "
       "logs; Opus is only fleet:designer for design and fleet:debugger for a twice-failed bug), or use "
       "a fixed-model agent: fleet:builder, fleet:device, fleet:reviewer, fleet:test-judge, "
       "fleet:designer, fleet:debugger, fleet:deep, fleet:logs.")


def family(model: str | None) -> str | None:
    m = (model or "").lower()
    return next((f for f in ("fable", "opus", "sonnet", "haiku") if f in m), None)


def frontmatter(path: Path) -> dict:
    try:
        lines = path.read_text(encoding="utf-8", errors="replace").splitlines()
    except OSError:
        return {}
    if not lines or lines[0].strip() != "---":
        return {}
    out = {}
    for line in lines[1:]:
        if line.strip() == "---":
            break
        m = re.match(r"^([A-Za-z]+):\s*(.*?)\s*$", line)
        if m:
            out[m[1]] = m[2].strip("\"'")
    return out


def find_agent(folder: Path, name: str) -> dict | None:
    if folder.is_dir():
        for path in sorted(folder.rglob("*.md")):
            fm = frontmatter(path)
            if fm.get("name") == name:
                return fm
    return None


claude_dir = common.claude_dir


def loaded_model(agent_type: str) -> str | None:
    """The model in the definition this session loaded, when a newer copy is what runs."""
    loaded = os.environ.get("FLEET_LOADED_ROOT")
    if not loaded or Path(loaded).resolve() == plugin_roots("fleet")[0].resolve():
        return None
    found = find_agent(Path(loaded) / "agents", agent_type.split(":")[-1])
    return (found or {}).get("model")


def plugin_roots(plugin: str) -> list[Path]:
    own = os.environ.get("CLAUDE_PLUGIN_ROOT") or str(Path(__file__).resolve().parent.parent)
    if plugin == "fleet":
        return [Path(own)]
    installed = common.read_json(claude_dir() / "plugins" / "installed_plugins.json", {})
    roots = []
    for key, installs in (installed.get("plugins") or {}).items():
        if key.split("@")[0] == plugin:
            roots += [Path(i["installPath"]) for i in installs if i.get("installPath")]
    return roots


def definition_model(agent_type: str, cwd: str) -> str | None:
    """The model an agent's definition fixes, or None."""
    if ":" in agent_type:
        plugin, *_, name = agent_type.split(":")
        found = next((d for root in plugin_roots(plugin) if (d := find_agent(root / "agents", name)) is not None), None)
    else:
        here = Path(cwd or ".").resolve()
        folders = [p / ".claude" / "agents" for p in (here, *here.parents) if p != Path.home()]
        folders.append(claude_dir() / "agents")
        found = next((d for f in folders if (d := find_agent(f, agent_type)) is not None), None)
        if found is None:
            return BUILTIN.get(agent_type)
    model = (found or {}).get("model")
    return None if model in (None, "", "inherit") else model


def named_model(model: str) -> bool:
    """An alias or a full id that says which model runs. best, default, and opusplan
    do not: what they run on changes, so they cannot be counted."""
    m = model.lower().split("[")[0]
    return m in ("sonnet", "opus", "haiku", "fable") or (("claude-" in m) and family(m) is not None)


def fable_sessions(data: dict) -> int:
    """Sessions whose main conversation is on Fable: each is a Fable task itself."""
    mine = data.get("session_id")
    found = set()
    if not data.get("agent_id") and family(data.get("model")) == "fable":
        found.add(mine)
    folder = common.state_dir() / "sessions"
    for path in folder.glob("*.json") if folder.is_dir() else []:
        rec = common.read_json(path, {}) or {}
        if family(rec.get("model")) == "fable" and common.record_alive(rec):
            sid = rec.get("session_id")
            if not (sid == mine and data.get("model") and not data.get("agent_id")):
                found.add(sid)
    return len(found)


def limits() -> dict:
    out = dict(DEFAULT_LIMITS)
    given = common.config().get("limits")
    if isinstance(given, dict):
        for k, v in given.items():
            if isinstance(v, int) and not isinstance(v, bool) and v >= 0:
                out[k] = v
            else:
                common.log_error("config.json", f"limit {k} is not a count; the default applies")
    elif given is not None:
        common.log_error("config.json", "limits is not an object; the defaults apply")
    return out


def agents_dir() -> Path:
    return common.state_dir() / "agents"


def entries() -> dict:
    """Every record that still counts for something; stale ones are removed."""
    out, now = {}, time.time()
    for path in agents_dir().glob("*.json") if agents_dir().is_dir() else []:
        e = common.read_json(path)
        if not isinstance(e, dict):
            path.unlink(missing_ok=True)
            continue
        ttl = STOPPED_TTL if not e.get("live") else BOUND_TTL if e.get("agent_id") else UNBOUND_TTL
        if now - e.get("at", 0) > ttl or (e.get("session_pid") and not common.pid_alive(e["session_pid"])):
            path.unlink(missing_ok=True)
            continue
        out[path] = e
    return out


def session_model(data: dict) -> str | None:
    """The model a fork would inherit: the caller's, from the hook input, else the registry."""
    if data.get("model"):
        return data["model"]
    record = common.read_json(common.state_dir() / "sessions" / f"{data.get('session_id')}.json", {})
    return record.get("model")


def check(data: dict) -> None:
    if data.get("tool_name") != "Agent" or common.guards_off():
        return
    ti = data.get("tool_input") or {}
    agent_type = ti.get("subagent_type") or "general-purpose"
    caller = data.get("agent_id")

    if (data.get("agent_type") or "") == "fleet:deep" or (caller and (
            family(data.get("model")) == "fable"
            or any(e.get("agent_id") == caller and e.get("family") == "fable" for e in entries().values()))):
        return common.deny("Blocked by the fleet model guard: a Fable agent launches no agents. "
                           f"Do this part yourself. {common.SWITCH}")

    deny = lambda why: common.deny(f"Blocked by the fleet model guard: {why} {common.SWITCH}")
    if agent_type == "fork":
        model = session_model(data)
        if family(model) not in ("sonnet", "haiku"):
            return deny(f"a fork always inherits the model, and this one would run on "
                        f"{model or 'an unknown model'}. {FIX}")
    else:
        model = ti.get("model")
        fixed = definition_model(agent_type, data.get("cwd") or "")
        if not model or model == "inherit":
            old = loaded_model(agent_type) if agent_type.startswith("fleet:") else None
            if old and fixed and family(old) != family(fixed):
                return deny(f"name `model: {fixed}` on this launch; this session loaded an older copy.")
            model = fixed
        if not model:
            return deny(f"the launch of {agent_type} names no model. {FIX}")
        if not named_model(model):
            return deny(f"'{model}' does not say which model runs. {FIX}")
        if agent_type.startswith("fleet:") and fixed and family(model) != family(fixed):
            return deny(f"{agent_type} runs on {fixed}, and this launch names {model}. Leave the model "
                        "off, or launch the agent that is made for the job.")
        if family(model) == "opus" and agent_type not in OPUS_AGENTS:
            return deny(f"Opus is for design (fleet:designer) and a bug that survived two fixes "
                        f"(fleet:debugger), not for {agent_type}. {FIX}")

    lease = common.devlease()
    short = lease.mac_busy(work="agent")
    if short:
        return common.deny(f"Blocked by the fleet resource guard: this Mac is short ({short}), and another agent would "
                           "make it worse. Do this part yourself without building, or finish what is running and launch "
                           f"it in a few minutes. `python3 {lease.__file__} machine` shows what is left. {common.SWITCH}")

    fam = family(model)
    allowed = limits()
    with common.locked("agents"):
        if fam in allowed:
            running = sum(1 for e in entries().values() if e.get("live") and e.get("family") == fam)
            sessions = fable_sessions(data) if fam == "fable" else 0
            if running + sessions >= allowed[fam]:
                what = f"{running} {fam.title()} agent(s)"
                what += f" and {sessions} Fable session(s)" if sessions else ""
                return deny(f"{what} are already running on this Mac and the limit is {allowed[fam]}. "
                            "Wait for one to finish, or use a cheaper model.")
        key = re.sub(r"[^A-Za-z0-9_-]", "", data.get("tool_use_id") or "") or f"claim-{time.time_ns()}"
        common.write_json(agents_dir() / f"{key}.json", {
            "session_id": data.get("session_id"), "session_pid": common.session_pid(),
            "agent_type": agent_type, "family": fam, "agent_id": None, "live": True, "at": time.time()})


def count(data: dict) -> None:
    event = data.get("hook_event_name")
    with common.locked("agents"):
        all_entries = entries()

        def by_agent(agent_id):
            return next(((p, e) for p, e in all_entries.items() if agent_id and e.get("agent_id") == agent_id), None)

        def save(path, entry):
            entry["at"] = time.time()
            common.write_json(path, entry)

        if event == "SubagentStart":
            found = by_agent(data.get("agent_id"))
            if found is None:
                waiting = sorted(((p, e) for p, e in all_entries.items()
                                  if not e.get("agent_id") and e.get("session_id") == data.get("session_id")
                                  and e.get("agent_type") == data.get("agent_type")), key=lambda x: x[1]["at"])
                if not waiting:
                    return
                found = waiting[0]
                found[1]["agent_id"] = data.get("agent_id")
            found[1]["live"] = True
            save(*found)
        elif event == "SubagentStop":
            found = by_agent(data.get("agent_id"))
            if found:
                found[1]["live"] = False
                save(*found)
        else:
            path = agents_dir() / f"{re.sub(r'[^A-Za-z0-9_-]', '', data.get('tool_use_id') or '')}.json"
            entry = all_entries.get(path)
            if entry is None:
                return
            if event != "PostToolUse":            # the launch failed or was denied
                path.unlink(missing_ok=True)
                return
            response = data.get("tool_response") or {}
            agent_id = response.get("agentId")
            if agent_id and entry.get("agent_id") != agent_id:
                other = by_agent(agent_id)        # parallel launches of one type bound crosswise
                if other:
                    other[1]["agent_id"], other[1]["live"] = entry.get("agent_id"), entry.get("live")
                    save(*other)
                entry["agent_id"] = agent_id
            entry["family"] = family(response.get("resolvedModel")) or entry.get("family")
            if response.get("status") == "completed":
                entry["live"] = False
            save(path, entry)


def main(data: dict) -> None:
    if data.get("hook_event_name", "PreToolUse") == "PreToolUse":
        check(data)
    else:
        count(data)


if __name__ == "__main__":
    common.run_guard("agent_guard", main)
