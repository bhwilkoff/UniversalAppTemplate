#!/usr/bin/env python3
"""Which skills a piece of work needs, from routes.json. Writes nothing, makes no network call, and runs only
`git` to read a diff.

  python3 skill_routes.py for-diff [BASE]     the skills a branch's changes need, with where to read each
  python3 skill_routes.py for-files F [F...]  the same, for files
"""
import json
import os
import re
import subprocess
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import agent_guard  # noqa: E402  where Claude Code keeps plugins and settings
import common  # noqa: E402

ROUTES = Path(__file__).resolve().parent.parent / "routes.json"
ORDER = ["platform", "design", "data", "feature", "ship", "device", "method", "social", "apple"]
SOURCE = re.compile(r"\.(swift|kt|kts|js|mjs|ts|tsx|jsx|html|css|cs|axaml|brs|xml|sql|py)$")
IN_BRIEF = re.compile(r"(?<![\w@])((?:/|\./|~/)?(?:[\w.@+-]+/)+[\w.@+-]+\.\w{1,12}"
                      r"|[\w-]+\.(?:js|css|html|swift|kt|brs|yml|axaml|cs|sql))(?![\w/])")


def glob(pattern):
    """`**/` any folders, `**` anything, `*` within one name, `{a,b}` either."""
    out, i = "", 0
    while i < len(pattern):
        if pattern.startswith("**/", i):
            out, i = out + "(?:[^/]+/)*", i + 3
        elif pattern.startswith("**", i):
            out, i = out + ".*", i + 2
        elif pattern[i] == "*":
            out, i = out + "[^/]*", i + 1
        elif pattern[i] == "{":
            end = pattern.index("}", i)
            out += "(?:" + "|".join(glob(p) for p in pattern[i + 1:end].split(",")) + ")"
            i = end + 1
        else:
            out, i = out + re.escape(pattern[i]), i + 1
    return out


def paths_re(globs):
    return re.compile("^(?:" + "|".join(map(glob, globs)) + ")$") if globs else None


def words_re(words):
    return re.compile("|".join(w if w.startswith("\\b") else r"(?<![\w-])(?:" + w + ")" for w in words), re.I) if words else None


class Router:
    def __init__(self, data):
        self.limits, self.swift = data["limits"], data["swift"]
        self.ignore, self.not_screens = paths_re(data["ignore"]), paths_re(data.get("not_screens"))
        self.home = {s: p for p, names in data["swift"]["plugins"].items() for s in names}
        self.rows, self.same, self.also = [], {}, {}
        for r in data["routes"]:
            if "same_as" in r:
                self.same[r["skill"]] = r["same_as"]
                continue
            if r.get("plugin"):
                self.home[r["skill"]] = r["plugin"]
            self.also[r["skill"]] = set(r.get("satisfied_by", []))
            self.rows.append({"skill": r["skill"], "group": r["group"], "need": paths_re(r.get("need")),
                              "hint": paths_re(r.get("hint")), "code": re.compile("|".join(r["code"])) if r.get("code") else None,
                              "words": words_re(r.get("words")),
                              "prompt": words_re(r.get("words", []) + r.get("prompt_words", []))})

        draws = [r["skill"] for r in self.rows if r["group"] == "design" and (r["need"] or r["code"])]
        self.design = set(draws).union(*(self.also[s] for s in draws))      # the skills that judge a screen

    def name(self, skill):
        """A skill's own name, whatever plugin it was called through."""
        skill = skill.split(":")[-1]
        return self.same.get(skill, skill)

    def met(self, skill, loaded):
        return skill in loaded or bool(self.also.get(skill, set()) & set(loaded))

    def for_path(self, path, text=""):
        """(needed, hinted) for a write of `text` to `path`, a path from the repository's root.
        Needed holds at most one skill a group, best first."""
        if self.ignore.match(path):
            return [], []
        got, hints = {}, []
        script = path.endswith((".py", ".sql"))         # a script that writes or searches for screen code draws none
        for r in self.rows:
            code = r["code"] and SOURCE.search(path) and not (script and r["group"] in ("design", "apple"))
            if (r["need"] and r["need"].match(path)) or (code and r["code"].search(text)):
                got.setdefault(r["group"], r["skill"])
            elif r["hint"] and r["hint"].match(path):
                hints.append(r["skill"])
        if path.endswith(".swift"):
            for module in re.findall(r"^\s*(?:@\w+\s+)?import\s+(\w+)", text, re.M):
                if module in self.swift["imports"]:
                    got.setdefault("apple", self.swift["imports"][module])
            hints += [s for pattern, s in self.swift["code"].items() if re.search(pattern, text)]
        return [got[g] for g in ORDER if g in got], [h for h in dict.fromkeys(hints) if h not in got.values()]

    def screen(self, path, text=""):
        """The design skill a file needs because it draws a screen, or None."""
        return next((s for s in self.for_path(path, text)[0] if s in self.design), None)

    def adds_element(self, text):
        """Does this text draw something new, such as a view, a composable, or an element made in JavaScript?"""
        return any(r["code"].search(text) for r in self.rows if r["code"] and r["skill"] in self.design)

    def for_brief(self, title, text, prompt=False, relative=lambda p: p, limit=None):
        """[(skill, why)] for a brief, or for a person's prompt, at most one a group."""
        found = {}
        for n, r in enumerate(self.rows):
            words = r["prompt" if prompt else "words"]
            if not words:
                continue
            head = {m[0].lower() for m in words.finditer(title)}
            body = [m[0].lower() for m in words.finditer(text)]
            score = 4 * len(head) + 2 * len(set(body) - head) + min(len(body), 4) * 0.5
            if score:
                found[r["skill"]] = [score, n, r["group"], sorted(head | set(body))[:3]]
        for pattern, skill in self.swift["words"].items():
            hits = {m[0].lower() for m in words_re([pattern]).finditer(title + "\n" + text)}
            if hits:
                found[skill] = [4 * len(hits), 900, "apple", sorted(hits)[:3]]
        for path in dict.fromkeys(m[1] for m in IN_BRIEF.finditer(text)):
            path = relative(path)
            if path and (SOURCE.search(path) or path.endswith((".yml", ".toml"))):
                for skill in self.for_path(path)[0]:
                    entry = found.setdefault(skill, [0, 0, next(r["group"] for r in self.rows if r["skill"] == skill), []])
                    entry[0] += 2 if entry[0] < 8 else 0
                    entry[3] = (entry[3] + [path])[:3]
        out, groups = [], set()
        for skill, (score, n, group, why) in sorted(found.items(), key=lambda x: (-x[1][0], x[1][1])):
            if score >= 4 and group not in groups and len(out) < (limit or self.limits["named"]):
                groups.add(group)
                out.append((skill, why))
        return out


def load(path=ROUTES, root=None):
    """The fleet's table. An app's own `.claude/skill-routes.json` under `root` puts its rows first."""
    data = json.loads(Path(path).read_text())
    own = Path(root) / ".claude" / "skill-routes.json" if root else None
    if own and own.is_file():
        try:
            return Router({**data, "routes": json.loads(own.read_text())["routes"] + data["routes"]})
        except (OSError, ValueError, KeyError, TypeError, re.error) as err:
            common.log_error("skill_routes", f"{own} is not used: {type(err).__name__}: {err}")
    return Router(data)


def repository(path):
    """The folder holding `.git` at or above `path` (which need not exist yet), or None."""
    here = Path(path)
    return next((p for p in (here, *here.parents) if (p / ".git").exists()), None)


# -- naming a skill: where it is on this machine --------------------------

def installs():
    """{name@marketplace: install folder}. The user-scope install first, else the highest version."""
    listed = common.read_json(agent_guard.claude_dir() / "plugins" / "installed_plugins.json", {}) or {}
    out = {}
    for key, found in (listed.get("plugins") or {}).items():
        found = [i for i in found if i.get("installPath")]
        if found:
            best = max(found, key=lambda i: (i.get("scope") == "user",
                                             [int(n) for n in re.findall(r"\d+", str(i.get("version")))]))
            out[key] = Path(best["installPath"])
    return out


def enabled(project):
    """`enabledPlugins` as this session reads it: the user's, then the project's, later winning key by key."""
    files = [agent_guard.claude_dir() / "settings.json"]
    if project:
        files += [Path(project) / ".claude" / "settings.json", Path(project) / ".claude" / "settings.local.json"]
    out = {}
    for path in files:
        data = common.read_json(path, {})
        if isinstance(data, dict):
            out.update(data.get("enabledPlugins") or {})
    return out


def skill_file(folder, name):
    """The SKILL.md of `name` in a plugin's folder. Plugins lay theirs out in three ways."""
    for path in (folder / "skills" / name, folder / ".claude" / "skills" / name, folder):
        if (path / "SKILL.md").is_file() and (path != folder or folder.parent.name == name):
            return path / "SKILL.md"
    return None


class Where:
    """Names skills for one session: (call name or None, SKILL.md path or None), or None when not found."""

    def __init__(self, router, project=None, repo=None):
        self.router, self.project, self.repo = router, project, repo
        self.installed, self.on, self.cache = None, None, {}

    def __call__(self, skill):
        if skill not in self.cache:
            self.cache[skill] = self.find(skill)
        return self.cache[skill]

    def find(self, skill):
        if self.installed is None:
            self.installed, self.on = installs(), enabled(self.project)
        plugin = self.router.home.get(skill) or next(
            (key for key, folder in self.installed.items()
             if key.endswith("@universal-app-skills") and (folder / "skills" / skill / "SKILL.md").is_file()), None)
        held = self.installed.get(plugin)
        file = skill_file(held, skill) if held else None
        if file and self.on.get(plugin) is True:
            return f"{plugin.split('@')[0]}:{skill}", str(file)
        for folder in (Path(self.project) / ".claude" if self.project else None, agent_guard.claude_dir()):
            if folder and (folder / "skills" / skill / "SKILL.md").is_file():
                return skill, str(folder / "skills" / skill / "SKILL.md")
        if file:
            return None, str(file)
        if self.repo and (Path(self.repo) / ".claude" / "skills" / skill / "SKILL.md").is_file():
            return None, str(Path(self.repo) / ".claude" / "skills" / skill / "SKILL.md")
        if os.environ.get("CLAUDE_CODE_REMOTE") == "true":      # synced plugins have no install record
            return skill, None
        return None


# -- the skills a change needs --------------------------------------------

def needed_by(router, changes, at_least=0):
    """([(skill, changed lines, files)] most lines first, at most `limits.merge`, [hinted skills])
    for [(path from the repository's root, added text, changed lines)]."""
    lines, files, hints = {}, {}, {}
    for path, text, count in changes:
        need, hint = router.for_path(path, text)
        for skill in need:
            lines[skill] = lines.get(skill, 0) + count
            files.setdefault(skill, []).append(path)
        hints.update(dict.fromkeys(hint))
    ranked = sorted((s for s in lines if lines[s] >= at_least), key=lambda s: -lines[s])
    top = ranked[:router.limits["merge"]]
    return [(s, lines[s], files[s]) for s in top], [h for h in hints if h not in top]


def git(root, *args):
    r = subprocess.run(["git", "-C", str(root), *args], capture_output=True, text=True, timeout=30,
                       stdin=subprocess.DEVNULL, errors="replace")
    if r.returncode:
        raise RuntimeError(f"git {' '.join(args)}: {r.stderr.strip()[:200]}")
    return r.stdout


def on_disk(path, text=""):
    """A `.swift` file's first 80 lines beside the text, so its imports count."""
    try:
        with open(path, errors="replace") as f:
            head = "".join(line for _, line in zip(range(80), f))
    except OSError:
        return text
    return head + "\n" + text


def diff_changes(root, base=None):
    if not base:
        try:
            default = git(root, "symbolic-ref", "--short", "refs/remotes/origin/HEAD").strip()
        except RuntimeError:
            default = "origin/main"
        base = git(root, "merge-base", "HEAD", default).strip()
    out = []
    for row in git(root, "diff", "--numstat", "--no-renames", "--diff-filter=d", "-z", base).split("\0"):
        if not row:
            continue
        added, removed, path = row.split("\t", 2)
        if added == "-":
            continue
        patch = git(root, "diff", "-U0", "--no-renames", base, "--", path)
        text = "\n".join(line[1:] for line in patch.splitlines() if line.startswith("+") and not line.startswith("+++"))
        if path.endswith(".swift"):
            text = on_disk(Path(root) / path, text)
        out.append((path, text, int(added) + int(removed)))
    return out


def file_changes(root, names):
    out = []
    for name in names:
        path = Path(name).resolve()
        try:
            text = path.read_text(errors="replace")[:200_000]
        except OSError:
            text = ""
        rel = path.relative_to(root).as_posix() if path.is_relative_to(root) else name
        out.append((rel, text, len(text.splitlines()) or 1))
    return out


def report(router, changes, where, out=print):
    need, hints = needed_by(router, changes)
    if not need:
        out("No skill is needed for these files.")
    for skill, _, files in need:
        found = where(skill)
        out(f"{skill}: {found[1] if found and found[1] else 'not installed here'}")
        out("  for " + ", ".join(files[:5]) + (f" and {len(files) - 5} more" if len(files) > 5 else ""))
    if hints:
        out("Hints: " + ", ".join(hints))


def main(argv=None):
    argv = sys.argv[1:] if argv is None else argv
    if not argv or argv[0] not in ("for-diff", "for-files") or (argv[0] == "for-files" and len(argv) < 2):
        print(__doc__)
        return 2
    try:
        root = repository(Path.cwd().resolve()) or Path.cwd().resolve()
        router = load(root=root)
        changes = diff_changes(root, *argv[1:2]) if argv[0] == "for-diff" else file_changes(root, argv[1:])
        report(router, changes, Where(router, os.environ.get("CLAUDE_PROJECT_DIR") or str(root), root))
    except (OSError, ValueError, KeyError, RuntimeError, subprocess.TimeoutExpired) as err:
        print(f"Not done: {err}")
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
