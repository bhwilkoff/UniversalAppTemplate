#!/usr/bin/env python3
"""The model guard: every agent launch names its model, and costly models are counted.

PreToolUse on Agent denies a launch when
  1. no model is named and the agent's definition does not fix one;
  2. it is a fork (which always inherits) from a session not on Sonnet or Haiku;
  3. it would be one more Fable, or Opus, than this machine allows at once;
  4. it comes from inside a Fable agent;
  5. this Mac is short of memory, swap, disk, or processor time (mac/devlease.py);
  6. it names a model other than the one a fleet agent's definition fixes;
  7. it would run Opus on anything but fleet:designer or fleet:debugger;
  8. its brief lacks the `Job:` line its agent needs, or the line does not hold up, or it asks
     a building model for a design (models.json).

--message holds a SendMessage to the same design and two-fix rules, --workflow a Workflow
script to naming its models, and --running stops, at its first tool call, an agent found on a
model its job does not allow.

The same script, on SubagentStart, SubagentStop, PostToolUse, PostToolUseFailure,
and PermissionDenied, keeps the count in ~/.humanshaped/fleet/agents/. SubagentStart
carries no model (Claude Code hooks reference), so the launch writes a claim keyed
by tool_use_id and the later events bind it to the agent's id.
"""
from __future__ import annotations

import os
import re
import subprocess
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


RULES = common.model_rules()
# The line as people write it: `Job:`, `- Job:`, `1. Job:`, `- [ ] Job:`, `**Job:**`, `**Job**:`, or `## Job:`.
JOB = re.compile(r"^[ \t]*(?:(?:[-*+>]|#{1,6}|\d+[.)])[ \t]*)?(?:\[[ xX]?\][ \t]*)?(?:\*\*|__)?`?Job(?:\*\*|__)?[ \t]*:(?:\*\*|__)?"
                 r"[ \t]*(?:\*\*|`)?(build|fix|mechanical|research|read logs)\b[ \t,:]*(.*?)(?:\*\*|`)*[ \t]*$", re.I | re.M)
# A line that starts something new, so the Job line before it does not go on there.
NEW_ITEM = re.compile(r"[ \t]*(?:$|(?:[-*+>]|#{1,6}|\d+[.)])[ \t]|[A-Z][\w ]{0,20}:)")
COUNTED = r"(?![ ]+(?:others?|more|rows?|files?|tests?|times|days?|hours?|minutes?|screens?|pictures?)\b)"
# A fix that was tried: a commit or a pull request, as a hash, #12, o/r#12, PR 12, PR 12 and 14, or its address.
TRIED = re.compile(rf"""
    https?://github\.com/[\w.-]+/[\w.-]+/(?:pull/\d+/)?commits?/(?P<address_sha>[0-9a-f]{{7,40}})
  | https?://github\.com/(?P<address_repo>[\w.-]+/[\w.-]+)/(?:pull|issues)/(?P<address_number>\d+)
  | (?<![\w/])(?P<repo>[\w.-]+/[\w.-]+)\#(?P<number>\d+)\b
  | (?:\b(?:PRs?|pull[ ]requests?)[ ]*\#?|(?<![\w/])\#)
    (?P<several>\d{{1,6}}\b(?:[ ]*(?:,[ ]*and\b|,|&|\+|/|\band\b)[ ]*\#?\d{{1,6}}\b{COUNTED})*)
  | \bcommit[ ]+(?P<named_sha>[0-9a-f]{{7,40}})\b
  | \b(?=[0-9a-f]*\d)(?=[0-9a-f]*[a-f])(?P<sha>[0-9a-f]{{7,40}})\b
""", re.I | re.X)
NONE_TRIED = re.compile(r"\btried\b[ \t:,-]*(?:none|nothing|no\b|0\b|n/a)|\b(?:nothing|none|not)(?: was| has been| yet)? tried\b"
                        r"|\bfirst (?:try|attempt)\b", re.I)
OWNER = re.compile(r"\b(?:owner|Ben|user)\b", re.I)
FORMS = ("`Job: build, from <a file, #12, Decision 081, or the owner's words in quotation marks>`, "
         "`Job: fix, tried none` or `tried <commit or pull request>`, `Job: mechanical, <what>`, or "
         "`Job: research, <question>`")


def failed_fix(text: str) -> bool:
    return any(re.search(p, text, re.I) for p in RULES.get("failed_fix", []))


def job_line(prompt: str) -> tuple[str, str, str] | None:
    """(the kind, what the line says, the whole match) of a brief's Job line. A line that stops in
    the middle (a comma, `from`, `and`, an open quotation) goes on with the next one."""
    found = JOB.search(prompt)
    if not found:
        return None
    rest = found[2].strip()
    for line in prompt[found.end():].split("\n")[1:4]:
        opened = rest.count('"') % 2 or rest.count("\u201c") > rest.count("\u201d")
        if not opened and (NEW_ITEM.match(line) or (rest and not re.search(r"(?:[,:&+]|\b(?:from|and|tried|the|in|PRs?))$", rest))):
            break
        rest = f"{rest} {line.strip()}".strip()
    return found[1].lower(), rest, found[0]


def tried_part(rest: str) -> str:
    """What a `fix` line says was tried: what follows `tried`, up to a semicolon, a sentence's end, or
    words about something else. A parenthesis and a clause about what a fix did name no fix."""
    found = re.search(r"\btried\b[ \t:,-]*", rest, re.I)
    if not found or NONE_TRIED.match(rest, found.start()):
        return ""
    part = rest[found.end():]
    part = part[1:].replace(")", "", 1) if part.startswith("(") else part
    part = re.sub(r"\([^()]*\)?", " ", part)
    part = re.split(r";|\.(?=\s|$)|\b(?:un)?related\b|\bsee(?: also)?\b|\b(?:on|for) (?:the |an )?(?:open )?(?:PR|pull request)\b"
                    r"|\b(?:branch|head|repo)\b", part, maxsplit=1, flags=re.I)[0]
    return re.sub(r"\b(?:which|but(?! also)|because|that|it)\b.*?(?=,|$|\band (?:then )?(?:in )?(?:PR|[\w./-]*#)|\bthen\b)", " ", part, flags=re.I)


def tried_refs(rest: str) -> list[str]:
    """The different fixes a `fix` line says were tried. One written two ways is one."""
    pulls, shas = [], []
    for found in TRIED.finditer(tried_part(rest)):
        got = found.groupdict()
        if sha := got["sha"] or got["address_sha"] or got["named_sha"]:
            shas.append(sha.lower())
            continue
        repo, number = (got["repo"] or got["address_repo"] or "").lower(), got["number"] or got["address_number"]
        pulls += [(n, repo) for n in ([number] if number else re.findall(r"\d+", got["several"]))]
    named = {f"{repo}#{n}" for n, repo in pulls if repo}
    named |= {f"#{n}" for n, repo in pulls if not repo and not any(m == n and r for m, r in pulls)}
    whole = {s for s in shas if not any(other != s and other.startswith(s) for other in shas)}
    return sorted(named | whole)


def asks_design(phrase: str, sure: bool) -> bool:
    """Whether what follows a verb of design is something to design, by its last word: `the regression
    test` and `a fix` are work, `the settings page` is a design. Without an article or the like (sure),
    `design` may be a noun (`design history is ...`), so the last word must be something drawn or built."""
    words = re.findall(r"[\w'\u2019.-]+", phrase)
    while words and words[-1].lower() in ("first", "next", "now", "then", "again", "only", "too", "please"):
        words.pop()
    if not [w for w in words if w.lower() not in RULES.get("design_followers", [])]:
        return False
    if words[0].lower() in RULES.get("design_not_objects", []):          # "redesign proposal R1": a noun
        return False
    last = words[-1].rstrip(".").lower()
    named = lambda key: any(last in (w, f"{w}s") for w in RULES.get(key, []))
    return not named("design_not_objects") and (sure or named("design_objects") or bool(
        re.search(r"['\u2019]s\b", " ".join(words[:-1]))))


def design_ask(text: str, title: str = "") -> str:
    """The words that ask for a design, or "". A verb of design where a request starts (a
    sentence, a list item, after then, and, please, also, or first, or "I want you to"),
    followed by what is designed. Talk about a design, and a review's "decide whether", are not."""
    text = re.sub(r"(?<![\w*_])(?:\*{1,3}|_{2})(?=\w)|(?<=[\w:.])(?:\*{1,3}|_{2})(?![\w*_])", "", text)
    verbs = "|".join(v.replace(" ", r"\s+") for v in RULES.get("design_verbs", []))
    softer = "|".join(v.replace(" ", r"\s+") for v in RULES.get("design_verbs_of_objects", []) or ["(?!)"])
    followers = "|".join(RULES.get("design_followers", []))
    if not verbs:
        return ""
    start = (r"(?:^[ \t]*(?:(?:[-*>#]+|\d+[.)])[ \t]+)?|[.!?:;][ \t]+|\b(?:then|and|please|also|first),?[ \t]+"
             r"|\b(?:(?:want|need|ask(?:ing)?|like) you to|(?:can|could|would) you|your (?:job|task) is to)[ \t]+)")
    # What is designed: the words up to the end of the clause.
    phrase = (r"((?:[ \t]+(?!(?:so|that|which|for|to|with|from|in|on|of|at|by|and|or|when|where|who|is|are|was|were|has|have|as|before"
              r"|after|until|using|against|without)\b)[\w'\u2019.-]*[\w'\u2019]){1,8})")
    for line in ([title] if title else []), text.split("\n"):
        for one in line:
            for m in re.finditer(rf"{start}({verbs})(?:[ \t]+and(?:[ \t]+then)?[ \t]+\w+)?{phrase}", one, re.I):
                sure = bool(re.match(rf"[ \t]+(?:{followers})\b", m[2], re.I)) or m[1].lower() == "redesign"
                if re.match(r"[ \t]+(?:how|what|which|whether|where|when)\b", m[2], re.I) or asks_design(m[2], sure):
                    return " ".join(f"{m[1]}{m[2]}".split())
            for m in re.finditer(rf"{start}({softer}){phrase}", one, re.I):
                if asks_design(m[2], False):
                    return " ".join(f"{m[1]}{m[2]}".split())
            m = re.search(rf"{start}((?:draft|write|make|create|prepare|sketch|produce)[ \t]+(?:an?|the|your)[ \t]+(?:[\w-]+[ \t]+)?"
                          r"(?:plan|design|mockup|wireframe|proposal|architecture)[ \t]+(?:for|of)[ \t]+(?:how|an?|the|our|this|its)\b"
                          rf"(?:[ \t]+[\w'\u2019-]+){{1,4}})", one, re.I)
            if m and asks_design(re.split(r"\b(?:for|of)\b", m[1], maxsplit=1)[1], False):
                return " ".join(m[1].split())
            m = re.search(start + r"(decide[ \t]+(?:how|what|where|which)\b[^.?!\n]{0,60}?\bshould)\b", one, re.I)
            if m:
                return " ".join(m[1].split())
    return ""


def design_refusal(words: str) -> str:
    return (f"This asks for a design: `{words}`. Launch fleet:designer for it and give this agent the plan. "
            "If it is already decided, say what to build instead of asking for a design.")


def repository_folders(cwd: str):
    """The folders that hold repositories beside this one, also from a worktree kept elsewhere."""
    here = Path(cwd or ".").resolve()
    for folder in (here, *here.parents):
        marker = folder / ".git"
        if marker.is_dir():
            yield folder.parent
        elif marker.is_file():                   # a worktree: gitdir is <repository>/.git/worktrees/<name>
            found = re.match(r"gitdir:\s*(.+)/\.git/worktrees/[^/]+\s*$", marker.read_text(errors="replace"))
            yield folder.parent
            if found:
                yield Path(found[1]).parent


def exists_near(name: str, cwd: str) -> bool:
    """Whether a cited file is there: by an absolute path, from this folder or one above it, or
    named with its repository (repo/path, owner/repo/path, repo:path, owner/repo:path)."""
    here = Path(cwd or ".")
    try:
        path = Path(os.path.expanduser(name))
        if any((base / path).is_file() for base in (here, *here.parents)):
            return True
        repo, colon, inside = name.partition(":")
        parts = Path(inside).parts
        if colon:
            wanted = [Path(repo.split("@")[0].split("/")[-1], *parts)] if parts else []
        else:
            wanted = [Path(*path.parts[1:])] if len(path.parts) > 2 else []      # owner/ dropped
            wanted.append(path)
        return any((home / w).is_file() for home in repository_folders(cwd) for w in wanted)
    except (OSError, ValueError, RuntimeError):
        return False


def git(repo: Path, *args: str, given: str | None = None) -> str | None:
    try:
        r = subprocess.run(["git", "-C", str(repo), *args], capture_output=True, text=True, timeout=2, input=given or "")
        return r.stdout if r.returncode == 0 else None
    except (OSError, subprocess.SubprocessError):
        return None


def names_of(repo: Path) -> set[str]:
    """A repository's names: its folder's, and GitHub's, which can differ."""
    out = {repo.name}
    try:
        out |= set(re.findall(r"github\.com[:/][^/\s]+/([^/\s]+?)(?:\.git)?\s", (repo / ".git" / "config").read_text(errors="replace")))
    except OSError:
        pass
    return out


def repositories(text: str, cwd: str) -> list[Path]:
    """This repository, then the ones beside it that a text names."""
    here = Path(cwd or ".").resolve()
    out = [here]
    for home in dict.fromkeys(repository_folders(cwd)) or (here, here.parent):       # outside a repository
        try:
            out += [p for p in home.iterdir() if (p / ".git").exists() and any(
                re.search(rf"(?<![\w-]){re.escape(name)}(?![\w-])", text) for name in names_of(p))]
        except OSError:
            continue
    return list(dict.fromkeys(out))[:4]


def in_git(name: str, repos: list[Path]) -> bool:
    """Whether a cited thing is in a repository although it is not checked out: `<branch or commit>:<path>`,
    a commit, a branch with a slash in its name, or a file some branch has. The designer hands over a branch and a commit."""
    if not re.fullmatch(r"[\w./@:+~^-]+", name) or name.startswith("-"):
        return False
    for repo in repos:
        inside = name
        for lead in (f"{called}{mark}" for called in names_of(repo) for mark in "/:@"):
            inside = inside.split(lead, 1)[1] if lead in inside else inside
        if os.path.isabs(name):
            top = str(repo.resolve()) + os.sep
            inside = name[len(top):] if name.startswith(top) else ""
        if not inside:
            continue
        if ":" in inside:
            if git(repo, "cat-file", "-e", inside) is not None:
                return True
        elif re.fullmatch(r"(?=.*\d)[0-9a-f]{7,40}", inside):
            if git(repo, "cat-file", "-e", inside + "^{commit}") is not None:
                return True
        elif re.search(r"\.\w+$", inside):
            refs = git(repo, "for-each-ref", "--sort=-committerdate", "--count=400", "--format=%(refname)",
                       "refs/heads", "refs/remotes")
            asked = "".join(f"{ref}:{inside}\n" for ref in (refs or "").split())
            if asked and re.search(r" blob \d+$", git(repo, "cat-file", "--batch-check", given=asked) or "", re.M):
                return True
        elif "/" in inside and any(git(repo, "show-ref", "--verify", "-q", lead + inside) is not None
                                   for lead in ("refs/heads/", "refs/remotes/", "refs/remotes/origin/")):
            return True
    return False


def cited(text: str) -> list[str]:
    """The words of a text that could name a file: a link's address, what is in backticks, and each word.
    A line number (`:12`, `:12-40`, `#L12`) is not part of the name."""
    words = re.findall(r"\]\(([^()\s]+)\)", text) + re.findall(r"`([^`]+)`", text) + re.sub(r"\]\([^()\s]+\)", "] ", text).split()
    return [re.sub(r"(?::\d+(?:-\d+)?)+$|#[\w-]*$", "", w.strip("`'\"().,:;[]*<>\u201c\u201d")) for w in words]


GIT_SECONDS = 3             # for all a line cites; the guard's row in hooks/table.json ends it at 10
QUOTED = re.compile(r'["\u201c]([^"\u201c\u201d]+)["\u201d]')


def words_in(quoted: str) -> int:
    """The words somebody said: the `(Recommended)` on a choice is not one."""
    return len(re.sub(r"\(recommended\)", "", quoted, flags=re.I).split())


def quoted_words(text: str) -> list[str]:
    """The quotations that say what was decided: four words, or three when the line says whose they are,
    because an answer to a multiple-choice question is that short."""
    least = 3 if OWNER.search(QUOTED.sub(" ", text)) else 4
    return [q for q in QUOTED.findall(text) if words_in(q) >= least]


def why_not(text: str) -> str:
    """What is wrong with what a `build` line gives as its source."""
    said = QUOTED.findall(text)
    if said:
        count = words_in(said[0])
        if count == 3:
            return (f'The quotation "{said[0][:40]}" has three words, which is enough when the line says whose they are: '
                    f'`Job: build, from the owner: "{said[0][:40]}"`.')
        return (f'The quotation "{said[0][:40]}" has {count} word(s), too few to say what was decided. Quote the question '
                "with the owner's answer, or name the file, pull request, or decision.")
    name = next((w for w in cited(text) if re.search(r"/|\.\w{1,5}$|^[0-9a-f]{7,40}$", w)), "")
    if name:
        return (f"`{name}` was not found on disk or on a branch here. Name it with its repository (`repo/path`), or as "
                "`<branch or commit>:<path>`.")
    return "Nothing says what was decided."


def sources(text: str, cwd: str) -> list[str]:
    """Where `build, from ...` says it was decided, each kind that holds up."""
    found = re.findall(r"(?:[\w.-]+/[\w.-]+)?#\d+\b|\bPRs? \d+\b|https?://\S+|\bDecision \d{2,}\b", text, re.I) + quoted_words(text)
    if found:
        return found
    words = [w for w in cited(text) if w]
    # A plain word (`Makefile`) counts where the source is named; anywhere else it needs a dot or a slash.
    named = {w for m in re.finditer(r"(?:^(?!from\b)|\bfrom\b)[ \t,:]*(?:the[ \t]+)?(\S+)", text, re.I) for w in cited(m[1])}
    named |= {w for q in re.findall(r"`([^`]+)`", text) for w in cited(q)}
    words = [w for w in words if "." in w or "/" in w or w in named or re.fullmatch(r"[0-9a-f]{7,40}", w)]
    found = [w for w in words if exists_near(w, cwd)]
    if not found:
        repos, until = repositories(text, cwd), time.monotonic() + GIT_SECONDS
        found = [w for w in words[:12] if time.monotonic() < until and in_git(w, repos)][:1]
    return found


# A sentence that says what a brief rests on, and one that says what it does not.
RESTS_ON = re.compile(r"\b(?:carry out|from|per|follow|implement|build|according to|plan|spec|decided|approved)\b", re.I)
NEGATED = re.compile(r"\b(?:not|never|no|without|except|unrelated|ignore|avoid|skip|instead of|rather than|leave|stay out|other agents?)\b|n['\u2019]t\b",
                     re.I)


def suggestion(prompt: str, cwd: str) -> str:
    """The line to add, filled in only from a sentence that says what the work rests on: an agent
    pastes what it is given, so a file the brief only mentions, or rules out, is never offered."""
    if failed_fix(prompt):
        return "Job: fix, tried <the first commit or pull request>, <the second>"
    told = [s for s in re.split(r"(?<=[.!?;])\s+|\n+", prompt) if RESTS_ON.search(s) and not NEGATED.search(s)]
    for word in (w for s in told for w in cited(s)):
        if word.endswith(".md") and exists_near(word, cwd):
            return f"Job: build, from {word}"
    for sentence in told:
        found = re.search(r"\b(?:from|per|follow|implement|build|carry out|in)[ \t]+((?:[\w.-]+/[\w.-]+)?#\d+\b|Decision \d{2,}\b)", sentence, re.I)
        if found:
            return f"Job: build, from {found[1]}"
    return "Job: build, from <a file, #12, Decision 081, or the owner's words in quotation marks>"


def add_line(line: str) -> str:
    return f" Add this line to the brief and launch again: `{line}`. The rest of the brief may stay as it is."


def job(agent_type: str, model: str | None, prompt: str, title: str, cwd: str) -> tuple[str | None, str, list]:
    """(why the launch is refused or None, the job's kind, the fixes it names)."""
    if agent_type == "Plan":
        return "launch fleet:designer for a plan.", "", []
    if agent_type not in RULES.get("design_agents", []):
        words = design_ask(prompt, title)
        if words:
            return design_refusal(words), "", []
    debugger = agent_type == "fleet:debugger"
    if agent_type != "fork" and (debugger or agent_type in RULES.get("job_agents", [])):
        found = job_line(prompt)
        if not found:
            line = "Job: fix, tried <the first commit or pull request>, <the second>" if debugger \
                else suggestion(prompt, cwd)
            return (f"the brief for {agent_type} has no `Job:` line. The forms are {FORMS}." + add_line(line)), "", []
        kind, rest, whole = found
        tried = tried_refs(rest) if kind == "fix" else []
        if debugger:
            if kind != "fix" or len(tried) < 2:
                return ("fleet:debugger is for a bug that survived two fixes, and the brief names "
                        f"{len(tried)}. Launch fleet:builder, or name both: `Job: fix, tried <a>, <b>`."), kind, tried
        elif kind == "read logs":
            return "Launch fleet:logs for reading logs.", kind, tried
        elif kind == "build" and not sources(rest, cwd):
            return (f"{why_not(rest)} If it is not decided yet, launch fleet:designer, and give its plan to the builder."
                    + add_line(suggestion(prompt.replace(whole, ""), cwd))), kind, tried
        elif kind == "fix":
            if len(tried) >= 2 or failed_fix(prompt):
                return ("Two fixes failed, so this is fleet:debugger's. Launch it with this same line."), kind, tried
            if not tried and not NONE_TRIED.search(rest) and not re.search(r"\breview\b|\bfindings?\b", rest, re.I):
                if re.search(r"\btried\b", rest, re.I):       # something was tried: never offer "none"
                    return ("`Job: fix` names what was tried as a commit or a pull request (a hash, #12, PR 12, or "
                            "its address), and this line names none. Write `tried none` only if nothing was."), kind, tried
                return ("`Job: fix` says what was tried." + add_line("Job: fix, tried none")), kind, tried
        elif kind == "mechanical" and failed_fix(prompt) and re.search(r"\b(fix|bug|crash|broken)", rest, re.I):
            return ("Two fixes failed, so this is fleet:debugger's: `Job: fix, tried <a>, <b>`."), kind, tried
        elif kind == "mechanical" and len(rest.split()) < 3:
            return ("`Job: mechanical` says what, in three words or more: `Job: mechanical, <what>`."), kind, tried
        elif kind == "research":
            if agent_type not in RULES.get("research_agents", []) or family(model) not in RULES.get("research_models", []):
                return "research is a general agent's job. Launch it on Sonnet.", kind, tried
            if not rest:
                return ("`Job: research` names the question: `Job: research, <question>`."), kind, tried
        return None, kind, tried
    return None, "", []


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

    why, kind, tried = job(agent_type, model, str(ti.get("prompt") or ""), str(ti.get("description") or ""),
                           data.get("cwd") or "")
    if why:
        return deny(why)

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
            "agent_type": agent_type, "family": fam, "agent_id": None, "live": True, "at": time.time(),
            "job": kind, "tried": tried})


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


def recipient(data: dict, to: str) -> dict | None:
    """{type, family} of the agent a message goes to; None for the session itself or another's."""
    clean = re.sub(r"[^A-Za-z0-9_-]", "", to)
    if not clean or clean == "main":
        return None
    found = next((e for e in entries().values() if e.get("agent_id") == clean
                  and e.get("session_id") == data.get("session_id")), None)
    if found:
        return {"type": found.get("agent_type"), "family": found.get("family")}
    transcript = data.get("transcript_path")
    meta = common.read_json(Path(transcript).with_suffix("") / "subagents" / f"agent-{clean}.meta.json") \
        if transcript else None
    if not isinstance(meta, dict):
        return None
    return {"type": meta.get("agentType"), "family": family(meta.get("model"))}


def message(data: dict) -> None:
    """A message resumes an agent on its old model, so new work in it is held to the same rules."""
    if data.get("tool_name") != "SendMessage" or common.guards_off():
        return
    ti = data.get("tool_input") or {}
    who = recipient(data, str(ti.get("to") or ""))
    if not who:
        return
    text, summary = str(ti.get("message") or ""), str(ti.get("summary") or "")
    deny = lambda why: common.deny(f"Blocked by the fleet model guard: {why} {common.SWITCH}")
    refused = message_refusal(who, text, summary)
    if refused:
        return deny(refused)
    full = resume(data, who)
    if full:
        return deny(full)


def resume(data: dict, who: dict) -> str:
    """A message to a stopped agent starts it again, so it takes a place like a launch."""
    fam, agent = who.get("family"), re.sub(r"[^A-Za-z0-9_-]", "", str((data.get("tool_input") or {}).get("to") or ""))
    allowed = limits()
    if fam not in allowed:
        return ""
    with common.locked("agents"):
        all_entries = entries()
        mine = next(((p, e) for p, e in all_entries.items() if e.get("agent_id") == agent), None)
        if mine and mine[1].get("live"):
            return ""
        taken = sum(1 for e in all_entries.values() if e.get("live") and e.get("family") == fam)
        sessions = fable_sessions(data) if fam == "fable" else 0
        if taken + sessions >= allowed[fam]:
            what = f"{taken} {fam.title()} agent(s)" + (f" and {sessions} Fable session(s)" if sessions else "")
            return (f"this message would start a {fam.title()} agent again, {what} are already running, and the "
                    f"limit is {allowed[fam]}. Wait for one to finish.")
        path, entry = mine or (agents_dir() / f"{agent}.json", {
            "session_id": data.get("session_id"), "session_pid": common.session_pid(),
            "agent_type": who.get("type"), "family": fam, "agent_id": agent})
        common.write_json(path, {**entry, "live": True, "at": time.time()})
    return ""


def message_refusal(who: dict, text: str, summary: str) -> str:
    """Why the words of a message may not go to this agent, or ""."""
    if who["type"] in RULES.get("no_build_agents", []):
        starts = "|".join(RULES.get("build_starts_refused", []) or ["(?!)"])
        if re.match(rf"\s*(?:{starts})\b", summary, re.I):
            return "The designer does not build. Launch fleet:builder."
    if who["family"] in ("opus", "fable"):
        return ""
    words = design_ask(text, summary)
    if words:
        return design_refusal(words)
    found = job_line(text)
    if found and found[0] == "fix" and len(tried_refs(found[1])) >= 2:
        return "Two fixes failed, so this is fleet:debugger's. Launch it with this same line."
    return ""


def workflow(data: dict) -> None:
    if data.get("tool_name") != "Workflow" or common.guards_off():
        return
    ti = data.get("tool_input") or {}
    script = str(ti.get("script") or "")
    if not script and ti.get("scriptPath"):
        path = Path(data.get("cwd") or ".") / os.path.expanduser(str(ti["scriptPath"]))
        script = path.read_text(errors="replace") if path.is_file() else ""
    script, strings = js_code(script)
    if not re.search(r"\bagent\(", script):
        return
    deny = lambda why: common.deny(f"Blocked by the fleet model guard: {why} {common.SWITCH}")
    # `model:`, the shorthand `{model}`, or options spread into agent().
    if not re.search(r"\b(model|agentType)\s*:|[{,]\s*(model|agentType)\s*(?=[,}])|\bagent\([^;]*?\{[^{}]*\.\.\.[A-Za-z_]",
                     script):
        return deny("this workflow's agents name no model. Give each agent() `model:` or `agentType:`.")
    # Each agent() by its own options; a model kept in a variable or shared options by any agent the script names.
    opus = lambda code: any("opus" in strings[int(n)].lower() for n in re.findall(r"\bmodel\s*:\s*__TEXT_(\d+)__", code))
    fits = lambda code: any(strings[int(n)] in RULES.get("opus_agents", []) for n in re.findall(r"__TEXT_(\d+)__", code))
    calls = agent_calls(script)
    outside = script
    for call in calls:
        outside = outside.replace(call, "", 1)
    if any(opus(c) and not fits(c) and not re.search(r"\bagentType\b(?!\s*:\s*__TEXT_)|\.\.\.", c) for c in calls) \
            or opus(outside) and not fits(script):
        return deny("this workflow runs Opus on agents that are not fleet:designer or fleet:debugger.")


def js_code(script: str) -> tuple[str, list[str]]:
    """(the script without comments and with __TEXT_n__ for each string, the strings): what a comment or
    a prompt says names no model. The code inside a template's ${ } stays."""
    import testproof
    strings: list[str] = []

    def read(i: int, end: str) -> tuple[str, int]:
        out, depth = [], 0
        while i < len(script):
            c = script[i]
            if end and c == end and not depth:
                return "".join(out), i + 1
            depth += (c == "{") - (c == "}")
            if c == "`":
                text, inner, i = [], [], i + 1
                while i < len(script) and script[i] != "`":
                    if script[i] == "\\":
                        text.append(script[i:i + 2])
                        i += 2
                    elif script.startswith("${", i):
                        code, i = read(i + 2, "}")
                        inner.append(code)
                    else:
                        text.append(script[i])
                        i += 1
                i += 1
                strings.append("".join(text))
                out.append(f"__TEXT_{len(strings) - 1}__" + "".join(f" + ({code})" for code in inner))
                continue
            after = testproof.skip_token(script, i, "js")
            if after == i:
                out.append(c)
                i += 1
            elif c in "'\"":
                said, i = script[i + 1:after - 1], after
                if said in ("model", "agentType") and re.match(r"\s*:", script[after:after + 20]):      # a quoted key
                    out.append(said)
                    continue
                strings.append(said)
                out.append(f"__TEXT_{len(strings) - 1}__")
            else:                                # a comment, or a regular expression
                out.append(" ")
                i = after
        return "".join(out), i
    return read(0, "")[0], strings


def agent_calls(code: str) -> list[str]:
    """What each agent( ) in a script is given."""
    out = []
    for m in re.finditer(r"\bagent\(", code):
        depth, i = 1, m.end()
        while i < len(code) and depth:
            depth += (code[i] in "([{") - (code[i] in ")]}")
            i += 1
        out.append(code[m.start():i])
    return out


COST = {"haiku": 0, "sonnet": 1, "opus": 2, "fable": 3}


def verdict(data: dict, fam: str, agent_type: str) -> str:
    """Why the agent running now may not, or "". Claims a Fable place when it has none."""
    if agent_type.startswith("fleet:"):           # a fleet agent never runs costlier than its definition
        fixed = family(definition_model(agent_type, data.get("cwd") or ""))
        if fixed and fixed != "fable" and fam != "opus" and COST[fam] > COST[fixed]:
            return fam
    if fam == "opus" and agent_type not in (*RULES.get("opus_agents", []), *RULES.get("design_agents", [])):
        return "opus"
    if fam in ("sonnet", "haiku") and agent_type in RULES.get("opus_agents", []):
        return fam
    if fam != "fable":
        return ""
    with common.locked("agents"):
        all_entries = entries()
        mine = data.get("agent_id")
        claimed = [e for e in all_entries.values() if e.get("family") == "fable" and (
            e.get("agent_id") == mine or (not e.get("agent_id") and e.get("session_id") == data.get("session_id")
                                          and e.get("agent_type") == agent_type))]
        if claimed:
            return ""
        running = sum(1 for e in all_entries.values() if e.get("live") and e.get("family") == "fable")
        if running + fable_sessions(data) >= limits()["fable"]:
            return "fable"
        common.write_json(agents_dir() / f"{re.sub(r'[^A-Za-z0-9_-]', '', str(mine))}.json", {
            "session_id": data.get("session_id"), "session_pid": common.session_pid(), "agent_type": agent_type,
            "family": "fable", "agent_id": mine, "live": True, "at": time.time()})
    return ""


def running(data: dict) -> None:
    """What is running, not what was asked: an agent found on a model its job does not allow is
    stopped at every tool call. The first call decides, so a model changing midway stops nobody."""
    agent = re.sub(r"[^A-Za-z0-9_-]", "", str(data.get("agent_id") or ""))
    if not agent or data.get("tool_name") == "SubagentHandback" or common.guards_off():
        return
    path = common.state_dir() / "running" / f"{agent}.json"
    kept = common.read_json(path)
    if not isinstance(kept, dict):
        fam = family(data.get("model"))
        if not fam:
            return
        kept = {"bad": verdict(data, fam, data.get("agent_type") or ""), "at": time.time()}
        common.write_json(path, kept)
    if kept.get("bad"):
        common.deny(f"Blocked by the fleet model guard: this agent runs on {kept['bad'].title()}, and its job does "
                    f"not allow that. Hand back now and say so. {common.SWITCH}")


MODES = {"--message": message, "--workflow": workflow, "--running": running}


def main(data: dict) -> None:
    mode = MODES.get(sys.argv[1] if len(sys.argv) > 1 else "")
    if mode:
        mode(data)
    elif data.get("hook_event_name", "PreToolUse") == "PreToolUse":
        check(data)
    else:
        count(data)


if __name__ == "__main__":
    common.run_guard("agent_guard", main)
