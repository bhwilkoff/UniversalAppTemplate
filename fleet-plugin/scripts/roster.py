#!/usr/bin/env python3
"""Every screen an app can open, on every shape of device it runs on, read from its code.

screens.py used to take the list of screens from the agent that audited them, so a screen the agent left out was not missed by
anything. Here the list is what the code opens: a tab, a window, a push, a sheet, a cover, a popover, an inspector, a route, a
view of the web page, a dialog, a page of the site, an Android activity drawn without Compose, or a view that is named a
screen, sheet, page, pane, or panel. So does what the system shows for the app: a widget, a Live Activity, a control, the Top
Shelf, and an extension's own views. The shapes are what the project says it is built for. Nothing here asks a model, writes, or uses the network.

  python3 roster.py [FOLDER]      the list, with where the code opens each one

An app says what it ships in `tools/shots.json`, and a platform it names under `not_shipped` is not counted:

  "platforms": {"ships": {"iPhone": "why"}, "not_shipped": {"Android": "why", "Apple TV": "why"}}

A name is a shape or its first words: `Android` is every Android shape, `Android TV` only that one. An app that declares this is
not guessed about by the name of its Android package or Windows project.

What it leaves out: alerts and confirmation dialogs, which the system draws; code only a debug build has; and code that nothing
on that platform leads to. What it cannot know: a state of a screen, such as empty, loading, or a recording under way, that the
code draws inside a view it already lists, or each size of a widget.
"""
from __future__ import annotations

import collections
import functools
import hashlib
import json
import re
import subprocess
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import shots_only  # noqa: E402
import skill_routes  # noqa: E402

ELSEWHERE = re.compile(r"(?:^|/)(?:[^/]*tests?|[^/]*previews?|node_modules|build|fixtures)/|(?:^|/)src/shots/|"
                       r"^(?:examples?|templates?|docs|branding|promotion|press|pulse|reviews|ops|tools|catalog|workers?|supabase|\.\w[^/]*)/", re.I)
NAMED = re.compile(r"\w(?:Screen|Sheet|Page|Pane|Panel)(?:_\w+)?$")
LIKELY = re.compile(r"\w(?:Screen|Sheet|Page|Pane|Panel|Window|View|Reader|Player|Mode|Picker)(?:_\w+)?$")
WRIST = re.compile(r"(?:^|/)(?:[^/]*watch ?(?:OS|App|Kit|Extension)[^/]*|watch|wear)/", re.I)      # a folder that holds a watch's own app
DUO = {"Duo open": 2853 / 2007, "Duo closed": 2034 / 1398}
# Each shape, and the pictures that can be of it: the longer side by the shorter, and whether it stands or lies.
RATIOS = {"iPhone": (1.7, 2.3, "up"), "iPhone sideways": (1.7, 2.3, "side"), "iPad": (1.3, 1.6, "up"), "iPad sideways": (1.3, 1.6, "side"),
          "Mac": (1.0, 4, "any"), "Apple TV": (1.77, 1.79, "side"), "Apple Watch": (1.1, 1.4, "up"), "Android phone": (1.7, 2.5, "up"),
          "Android phone sideways": (1.7, 2.5, "side"), "Android tablet": (1.0, 1.8, "any"), "Android TV": (1.77, 1.79, "side"),
          "Android watch": (1.0, 1.3, "any"), "Roku": (1.77, 1.79, "side"), "Windows": (1.0, 4, "any"), "TV web": (1.77, 1.79, "side")}
WIDTHS = {"web, 375 wide": 375, "web, 1440 wide": 1440}


# -- reading code ---------------------------------------------------------

LITERAL = re.compile(r'"""[\s\S]*?"""|"(?:\\.|[^"\\\n])*"|//[^\n]*|/\*[\s\S]*?\*/')


SCRIPT = re.compile(r"'(?:\\.|[^'\\\n])*'|`(?:\\.|[^`\\])*`|" + LITERAL.pattern)
# A pattern written between slashes, where a value may start. Its own slashes are not a comment, and its brackets open nothing.
# It never holds a backtick: a slash in a template inside a template is not a pattern, and eating that backtick hid whole functions.
PATTERN = r"(?:(?<=[(,=:\[!&|?;{}])|(?<=[(,=:\[!&|?;{}] )|(?<=\breturn ))/(?![/*])(?:\\.|\[(?:\\.|[^\]\\\n])*\]|[^/\\\[\n`])+/[a-z]*"
BLANKED = re.compile(SCRIPT.pattern + "|" + PATTERN)


def bare(text, script=False):
    """Code without its comments and the words in its strings, every line where it was."""
    gone = lambda m: ("" if m[0].startswith(("//", "/*")) else '""') + "\n" * m[0].count("\n")
    return (BLANKED if script else LITERAL).sub(gone, text)


def uncommented(text):
    """A script without its comments: a word that changed is a change to the screen."""
    return SCRIPT.sub(lambda m: m[0] if m[0][0] in "\"'`" else "", text)


def block(text, at):
    """The end of the bracket that opens at a place, just past its closing one."""
    shut = {"(": ")", "{": "}", "[": "]"}
    want, depth = [], at
    while depth < len(text):
        c = text[depth]
        if c in shut:
            want.append(shut[c])
        elif c in ")}]":
            if not want or c != want.pop():
                return len(text)
            if not want:
                return depth + 1
        depth += 1
    return len(text)


def holds(condition, system):
    """Whether an `#if` is true on a system: True, False, or None when only a build could say."""
    said = re.sub(r"\bos\((\w+)\)", lambda m: str(m[1] == system or (m[1], system) == ("OSX", "macOS")), condition)
    said = re.sub(r"\btargetEnvironment\(\w+\)|\bDEBUG\b|\bSHOTS\b", "False", said)
    said = re.sub(r"\bcanImport\((\w+)\)", lambda m: str(system in {"AppKit": ["macOS"], "UIKit": ["iOS", "tvOS", "watchOS"], "CarPlay": ["iOS"],
                                                                    "WatchKit": ["watchOS"]}.get(m[1], [system])), said)
    said = re.sub(r"\b(?:swift|compiler)\([^)]*\)", "True", said)
    said = re.sub(r"\b(?!(?:True|False|true|false)\b)[A-Za-z_]\w*(?:\([^)]*\))?", "None", said).replace("true", "True").replace("false", "False")
    said = said.replace("&&", " and ").replace("||", " or ").replace("!", " not ")
    if "None" in said or not re.fullmatch(r"(?:True|False|and|or|not|[\s()])+", said):
        return None
    try:
        return bool(eval(said, {"__builtins__": {}}))        # only True, False, and, or, not, and brackets are left in it
    except SyntaxError:
        return None


def on(text, system):
    """Swift as one system builds it. A branch that cannot be told is kept."""
    out, stack = [], []         # (is this branch in, was one before it certainly in)
    for line in text.split("\n"):
        found = re.match(r"\s*#(if|elseif|else|endif)\b(.*)", line)
        if found:
            word, condition = found[1], found[2]
            if word == "if":
                now = holds(condition, system)
                stack.append((now is not False, now is True))
            elif stack and word == "endif":
                stack.pop()
            elif stack:
                now = True if word == "else" else holds(condition, system)
                stack[-1] = (not stack[-1][1] and now is not False, stack[-1][1] or now is True)
            line = ""
        out.append(line if all(s[0] for s in stack) else "")
    return "\n".join(out)


# -- the pieces of a program ----------------------------------------------

class Piece:
    """A type or a function, with all its bodies: what it is called, whether it draws, and what it names."""

    def __init__(self, name):
        self.name, self.view, self.root, self.holder, self.bodies = name, False, False, False, []

    @functools.cached_property
    def names(self):
        return {w for _, _, body in self.bodies for w in re.findall(r"\b[A-Za-z_]\w*", body)}

    @functools.cached_property
    def shows(self):
        """Whether it puts anything on the screen by itself, and is no menu command."""
        return not re.search(r"Commands?(?:Items)?(?:_\w+)?$|Probe$", self.name) and any(
            re.search(r"\b(?:Text|BasicText|Image|AsyncImage|Icon|List|Form|Table|ScrollView|LazyVGrid|LazyColumn|LazyVerticalGrid|TextField|Slider|"
                      r"Canvas|VideoPlayer|AndroidView|TextEditor)\b", b) for _, _, b in self.bodies)

    @functools.cached_property
    def draws(self):
        return self.view or any(re.search(r"\b(?:Color|Font|CGFloat|CGSize|EdgeInsets|TextStyle|Dp|some View|Modifier)\b", b) for _, _, b in self.bodies)

    @property
    def where(self):
        return f"{self.bodies[0][0]}:{self.bodies[0][1]}"


SWIFT = re.compile(r"\b(struct|class|enum|extension|actor|func|var)[ \t]+([\w.]+)")
KOTLIN = re.compile(r"\b(fun|class|object|interface|val)[ \t]+(?:<[^>\n]*>[ \t]*)?(?:[\w<>?]+\.)?(\w+)")


def opening(text, at):
    """Where the body that a declaration starts begins, past its brackets, or -1 when it has none."""
    while at < len(text):
        c = text[at]
        if c in "([":
            at = block(text, at)
            continue
        if c == "{":
            return at
        if c in "};" or (c == "\n" and re.match(r"\s*(?:\n|(?:@\w+[^\n]*\s)*(?:(?:private|public|internal|static|override|data|sealed)\s+)*(?:struct|class|enum|extension|func|fun|var|val|let|case|init|import|object)\b)", text[at:at + 200])):
            return -1
        at += 1
    return -1


def pieces(files, kotlin=False):
    """{name: Piece} of the top parts of every file, and of the views declared inside others."""
    out = {}

    def put(name, path, text, start, end, view=False, root=False, holder=False):
        piece = out.setdefault(name, Piece(name))
        piece.view, piece.root, piece.holder = piece.view or view, piece.root or root, piece.holder or holder
        piece.bodies.append((path, text.count("\n", 0, start) + 1, text[start:end]))

    for path, text in files.items():
        done = 0
        for m in (KOTLIN if kotlin else SWIFT).finditer(text):
            kind, name = m[1], m[2].split(".")[-1]
            if m.start() < done and (kotlin or kind not in ("struct", "class")):
                continue
            brace = opening(text, m.end())
            if kotlin:
                head = text[max(0, text.rfind("\n\n", 0, m.start())):m.start()]
                line = text.find("\n\n", m.end())
                end = block(text, brace) if brace >= 0 else line if line > 0 else len(text)
                put(name, path, text, m.start(), end, view=kind == "fun" and "@Composable" in head[-600:],
                    holder=bool(re.search(r"content\s*:\s*@Composable", text[m.end():brace] if brace > 0 else "")),
                    root=kind == "class" and "Activity" in text[m.end():brace])
                done = end
                continue
            if brace < 0:
                continue
            says, end = set(re.findall(r"\w+", text[m.end():brace])), block(text, brace)
            view = kind in ("struct", "class") and bool(says & {"View", "UIViewControllerRepresentable", "UIViewRepresentable",
                                                                "NSViewRepresentable", "NSViewControllerRepresentable"})
            if m.start() < done and not view:
                continue
            if kind == "extension" and name in ("View", "Scene"):       # functions every view can call
                for f in re.finditer(r"\bfunc\s+(\w+)", text[brace:end]):
                    start = brace + f.start()
                    body = opening(text, brace + f.end())
                    if 0 <= body < end:
                        put(f[1], path, text, start, block(text, body))
            else:
                put(name, path, text, m.start(), end, view=view, holder=bool(re.match(r"\s*<[^>]*:\s*View", text[m.end():brace])),
                    root="App" in says or bool(says & {"UIApplicationDelegate", "NSApplicationDelegate"}))
            done = max(done, end)
    return out


def reached(found):
    """The names something leads to from where the program starts. All of them when no start is found."""
    todo = [n for n, p in found.items() if p.root]
    if not todo:
        return set(found)
    seen = set(todo)
    while todo:
        for name in found[todo.pop()].names & found.keys():
            if name not in seen:
                seen.add(name)
                todo.append(name)
    return seen


# -- what opens a screen --------------------------------------------------

OPENS = re.compile(r"\.(sheet|fullScreenCover|popover|navigationDestination|inspector)\s*(?=[({])|"
                   r"(?<![\w.])(Tab|WindowGroup|Window|Settings|UtilityWindow|MenuBarExtra|DocumentGroup|NavigationLink|NavigationSplitView)\s*(?=[({])")
ROUTES = re.compile(r"\b(entry|composable|dialog|bottomSheet)\s*(?=[<(])|(?<![\w.])(ModalBottomSheet|Dialog|BasicAlertDialog)\s*(?=\()")
BRANCH = re.compile(r"\bcase\s[^:{}]*:|\bdefault\s*:|\}\s*else\b|->")


def closures(text, at):
    """[(label, words inside)] of the brackets and trailing closures of a call."""
    out, label = [], ""
    while at < len(text):
        found = re.compile(r"\s*(?:(\w+)\s*:\s*)?(?=[({<])").match(text, at)
        if not found or (found[1] is None and out and text[found.end()] == "(") or (found[1] and not out):
            break
        at, label = found.end(), found[1] or ""
        if text[at] == "<":
            at = text.find(">", at) + 1
            continue
        end = block(text, at)
        out.append((label or text[at], text[at + 1:end - 1]))
        at = end
    return out


def inside(piece_text, word, found, deep):
    """What a function declared in the same type shows, for `.sheet(item:) { sheet(for: $0) }`."""
    at = re.search(rf"\b(?:func|var)\s+{re.escape(word)}\b[^{{}}]*\{{", piece_text)
    return branches(piece_text[at.end():block(piece_text, at.end() - 1)], piece_text, found, deep + 1) if at and deep < 3 else []


def branches(text, whole, found, deep=0):
    """The first view of the app in each branch of a closure, looking inside one that only holds others."""
    out = []
    for part in BRANCH.split(text):
        for word in re.finditer(r"\b([A-Za-z_]\w*)\b", part):
            piece, called = found.get(word[1]), re.match(r"\s*(?:<[\w<>, ]+>)?\s*[({]", part[word.end():])
            if piece and piece.view and called and not piece.holder:
                out.append(word[1])
                break
            more = inside(whole, word[1], found, deep) if not piece and not part[:word.start()].endswith(".") else []
            if more:
                out += more
                break
    return out


def opened(found, kotlin=False):
    """{surface: where the code opens it} for one platform."""
    live, out = reached(found), {}
    holders, pushed = set(), set()      # a view that only holds the tabs or the split is no screen, unless something opens it over another
    for name in sorted(live):
        for path, line, body in found[name].bodies:
            for m in (ROUTES if kotlin else OPENS).finditer(body):
                kind = m[1] or m[2]
                parts, place = closures(body, m.end()), f"{path}:{line + body.count(chr(10), 0, m.start())}"
                if kind in ("Tab", "NavigationSplitView"):
                    holders.add(name)
                if kind == "NavigationLink" and parts and re.search(r"\bvalue\s*:", parts[0][1]):
                    continue                    # what it opens is in a navigationDestination
                if kind == "NavigationLink" and len(parts) == 1 and parts[0][0] == "(" and "destination" not in parts[0][1]:
                    continue
                views = [v for label, inner in parts if label not in ("label", "content" if kind == "Dialog" else "label", "sidebar") for v in branches(inner, body, found)]
                views = [v for v in views if v in live and v != name]
                views = [v for v in views if LIKELY.search(v)] or views[:1]      # without the rows and messages beside it
                if kotlin and kind in ("ModalBottomSheet", "Dialog", "BasicAlertDialog"):
                    views = [name]              # the function that draws the sheet
                if not views:
                    if kind in ("NavigationLink", "NavigationSplitView", "Tab", "Settings", "WindowGroup"):
                        continue
                    route = re.match(r"\s*<\s*([\w.]+)", body[m.end():])
                    views = [route[1].split(".")[-1] if route else f"{name}, {kind}"]
                for view in views:
                    out.setdefault(view, place)
                if kind not in ("Tab", "WindowGroup", "Window", "NavigationSplitView"):
                    pushed.update(views)
    for name in sorted(live):           # each place behind the tabs is a screen, however the tabs are written
        if found[name].view and any(re.search(r"\b(?:TabView|NavigationSplitView|NavHost|NavDisplay)\b", b) for _, _, b in found[name].bodies):
            holders.add(name)
            for n in found[name].names & live:
                if n != name and found[n].view and LIKELY.search(n):
                    out.setdefault(n, found[n].where)
    for name in sorted(live):
        if found[name].view and NAMED.search(name) and not (kotlin and name[0].islower()):
            out.setdefault(name, found[name].where)
    holders |= {n for n in out if n in found and found[n].names & holders and not found[n].shows}
    return {n: at for n, at in out.items() if n in pushed or (n not in holders and not (n in found and found[n].holder))}


def under(name, found, others, near=()):
    """Everything that draws a surface: its own code and what that names, up to the next surface. near: pieces that count though they draw nothing."""
    first = name.split(",")[0]
    seen, todo = set(), [first] if first in found else []
    while todo:
        at = todo.pop()
        if at not in seen:
            seen.add(at)
            todo += [n for n in found[at].names & found.keys() if n not in seen and n not in others and (found[n].draws or n in near)]
    return seen


def plain(found):
    """Android activities that draw with the system's own views, not Compose: each is a screen, with the functions its words come from."""
    names = {n for n in reached(found) if found[n].root and any("/src/debug/" not in f"/{p}" and re.search(r"\bsetContentView\s*\(", b)
                                                                for p, _, b in found[n].bodies)}
    return names, {n for n, p in found.items() if names and any(b.startswith("fun") and '""' in b for _, _, b in p.bodies)}


def listed(found, files, kotlin=False):
    """[(surface, where, the mark of what draws it, its files)] for one platform, with no view that something leads to left out."""
    names = opened(found, kotlin)
    alone, wordy = plain(found) if kotlin else (set(), set())
    names.update({n: found[n].where for n in alone})
    parts = {n: under(n, found, names.keys() - {n}, wordy if n in alone else ()) for n in names}
    left = {n for n in reached(found) - set().union(*parts.values(), set()) if found[n].view and not found[n].root and not found[n].holder}
    held = {n for n in left if not found[n].shows}          # it only holds others, or it is not seen
    left -= held
    tops = {n for n in left if not any(n in found[o].names for o in left - {n})}
    for n in sorted(tops):
        names[n] = found[n].where
    parts = {n: under(n, found, names.keys() - {n}, wordy if n in alone else ()) for n in names}
    return rows(names, parts, found, files)


def rows(names, parts, found, files):
    """A row for each surface: {name: where} and {name: the pieces that draw it}."""
    mark = functools.cache(lambda x: digest([*sorted(re.sub(r"\s+", " ", b) for _, _, b in found[x].bodies), *sorted(words(x))]))
    lines = functools.cache(lambda path: files[path].split("\n"))
    words = functools.cache(lambda x: set(said(found[x], lines)))
    return [{"surface": n, "where": at, "parts": {x: [mark(x), *sorted({b[0] for b in found[x].bodies})] for x in sorted(parts[n])}, "says": {w for x in parts[n] for w in words(x)},
             "files": sorted({path for x in parts[n] for path, _, _ in found[x].bodies}) or [at.rsplit(":", 1)[0]]} for n, at in names.items()]


def digest(said):
    return hashlib.sha256("\0".join(said).encode()).hexdigest()[:16]


WORDS = re.compile(r'"((?:\\.|[^"\\\n])*)"')


def said(piece, lines):
    """The words a piece can put on the screen: its strings that read as words, less what is filled in as it runs."""
    for path, line, body in piece.bodies:
        for text in WORDS.findall("\n".join(lines(path)[line - 1:line + body.count("\n")])):
            for part in re.split(r"\\\(.*?\)|\\.|\$\{[^}]*\}|\$\w+", text):
                part = part.strip(" .,:;!?")
                if re.fullmatch(r"[A-Z][^/_=<>{}|]{3,60}", part) and not re.search(r"\w\.\w|[a-z][A-Z]", part):
                    yield part


# -- the web --------------------------------------------------------------

def maker(text, at):
    """(name, start, end) of the outer function or method of a script that holds a place. The nearest one is often called `draw` or `go`."""
    outer = [m for m in re.finditer(r"^[ \t]{0,4}(?:export\s+)?(?:default\s+)?(?:(?:async\s+)?function\*?\s+(\w+)|(?:const|let)\s+(\w+)\s*=\s*(?:async\s*)?(?:function\b|\([^()]*\)\s*=>\s*\{|\w+\s*=>\s*\{)"
                                    r"|(?:async\s+)?(?!(?:if|for|while|switch|catch)\b)(\w+)\s*\((?:[^()]|\([^()]*\))*\)\s*\{)",   # a method of an object or a class
                                    text[:at], re.M)]
    held = []
    for m in outer:
        brace = opening(text, m.end()) if text[m.end() - 1] != "{" else m.end() - 1
        end = block(text, brace) if brace >= 0 else 0
        if end > at:
            held.append((len(m[0]) - len(m[0].lstrip()), -m.start(), m[1] or m[2] or m[3], end))
    if not held:        # opened by no function, as from a listener: the nearest statement that holds it, not the whole file
        for m in re.finditer(r"^[ \t]{0,4}[^ \t\n][^\n]*\{[ \t]*$", text[:at], re.M):
            brace = m.start() + len(m[0].rstrip()) - 1
            end = block(text, brace)
            if end > at:
                held.append((-brace, -m.start(), "one", end))
    edge, start, name, end = min(held, default=(0, 0, "one", len(text)))      # the last of the outermost: an odd quote can make one look endless
    return name, -start, end


def web(files):
    """{surface: where} of the views, dialogs, and pages of a site."""
    out = {}
    for path, text in files.items():
        if path.endswith(".html"):
            views = [(m[1], text.count("\n", 0, m.start()) + 1) for m in re.finditer(r"<(?:section|main|div|article)\b[^>]*\bid=[\"'](?:view|screen|page)-([\w-]+)[\"']", text)]
            boxes = [(m[1], text.count("\n", 0, m.start()) + 1) for m in re.finditer(r"<dialog\b[^>]*\bid=[\"']([\w-]+)[\"']", text)]
            for name, line in views:
                out.setdefault(f"view {name}", f"{path}:{line}")
            for name, line in boxes:
                out.setdefault(f"dialog {name}", f"{path}:{line}")
            if not views and not re.search(r"http-equiv=[\"']refresh", text, re.I) and re.search(r"<body\b|<main\b|<h1\b", text, re.I):
                out.setdefault(f"page {re.sub(r'(?:^|/)index[.]html$', '', path) or path}", f"{path}:1")
        elif re.search(r"\.m?js$", path):
            text = bare(text, script=True)
            for m in re.finditer(r"\.showModal\(\s*\)", text):
                name = maker(text, m.start())[0]
                name = f"dialog {name} in {Path(path).name}"
                many = sum(n == name or n.startswith(f"{name}, ") for n in out)
                out[f"{name}, {many + 1}" if many else name] = f"{path}:{text.count(chr(10), 0, m.start()) + 1}"
    return out


# -- the shapes -----------------------------------------------------------

DECLARED = "tools/shots.json"


def declared(files):
    """The app's `platforms` in tools/shots.json, or None when it says nothing."""
    try:
        said = json.loads(files.get(DECLARED) or "{}").get("platforms")
    except (ValueError, AttributeError):
        return None         # shots.py refuses the file and says why
    return said if isinstance(said, dict) else None


def named(shape, name):
    """Whether a declared name covers a shape: `Android` covers `Android TV`, `web` covers `web, 375 wide`."""
    return shape == name or shape.startswith((f"{name} ", f"{name},"))


def shapes(files, every=False):
    """{shape: the code that draws it} from what the project says it is built for, less what it says it does not ship.
    every: with those too."""
    said = declared(files)
    project = "\n".join(t for p, t in files.items() if p.endswith((".pbxproj", "project.yml")) and "example" not in p)
    out, swift = {}, any(p.endswith(".swift") for p in files)
    says = lambda *words: any(re.search(w, project) for w in words)
    if swift and says(r"supportedDestinations:[^\n]*\biOS\b", r"^\s*platform:\s*iOS", r"\biphoneos\b", r"(?m)^\s*platform:\s*iOS"):
        family = {n for m in re.findall(r"TARGETED_DEVICE_FAMILY\s*[=:]\s*\"?([\d, ]+)", project) for n in re.findall(r"\d", m)} or {"1", "2"}
        if "1" in family:
            out.update({"iPhone": "iOS", "Duo open": "iOS", "Duo closed": "iOS"})
            turns = re.findall(r"UISupportedInterfaceOrientations(?:_iPhone)?\"?\s*[=:]\s*([^\n]*)", project)
            if not turns or any("Landscape" in t for t in turns):
                out["iPhone sideways"] = "iOS"
        if "2" in family:
            out.update({"iPad": "iOS", "iPad sideways": "iOS"})
    if swift and says(r"supportedDestinations:[^\n]*\bmacOS\b", r"(?m)^\s*platform:\s*macOS", r"\bmacosx\b"):
        out["Mac"] = "macOS"
    if swift and says(r"supportedDestinations:[^\n]*\btvOS\b", r"(?m)^\s*platform:\s*tvOS", r"\bappletvos\b"):
        out["Apple TV"] = "tvOS"
    if swift and says(r"(?m)^\s*platform:\s*watchOS", r"\bwatchos\b"):
        out["Apple Watch"] = "watchOS"
    gradle = "\n".join(t for p, t in files.items() if re.search(r"build\.gradle(\.kts)?$", p))
    ours = re.search(r"applicationId\s*=?\s*[\"']([\w.]+)", gradle)
    if ours and (said is not None or "example" not in ours[1]):
        manifests = "\n".join(t for p, t in files.items() if p.endswith("AndroidManifest.xml"))
        out.update({"Android phone": "Android", "Android tablet": "Android"})
        if not re.search(r"screenOrientation=\"(?:portrait|sensorPortrait|userPortrait)\"", manifests):
            out["Android phone sideways"] = "Android"
        if "LEANBACK_LAUNCHER" in manifests:
            out["Android TV"] = "Android"
        if any(p.endswith(".kt") and WRIST.search(p) for p in files):
            out["Android watch"] = "Wear"
    if "index.html" in files:
        out.update({w: "web" for w in WIDTHS})
        if "tv.js" in files and "tv.css" in files:
            out["TV web"] = "web"
    if any(re.search(r"(?:^|/)roku[^/]*/manifest$", p) for p in files) and any(p.endswith(".brs") for p in files):
        out["Roku"] = "Roku"
    if any(p.endswith(".axaml") for p in files) and (said is not None or not any("AppName" in p for p in files if p.endswith(".csproj"))):
        out["Windows"] = "Windows"
    gone = [] if every or said is None else list(said.get("not_shipped") or {})
    return {shape: code for shape, code in out.items() if not any(named(shape, name) for name in gone)}


def fits(shape, width, height):
    """Why a picture of this size cannot be of a shape, or None."""
    if shape in WIDTHS:
        ok = any(abs(width - WIDTHS[shape] * n) <= n for n in (1, 2, 3))
        return None if ok else f"a picture for {shape} is {WIDTHS[shape]} points across, and this one is {width}"
    ratio = max(width, height) / max(1, min(width, height))
    duo = next((n for n, r in DUO.items() if abs(ratio - r) < 0.002), None)
    if shape in DUO:
        return None if duo == shape else f"its sides are {width} by {height}, which is not the {shape.lower()} iPhone Duo's screen"
    if duo and shape in ("iPad", "iPad sideways"):
        return f"its sides are {width} by {height}, which is the iPhone Duo's screen ({duo})"
    low, high, way = RATIOS[shape]
    lies = width > height
    if not low <= ratio <= high or (way == "up" and lies) or (way == "side" and not lies):
        return f"its sides are {width} by {height}, which is not {shape}"
    return None


def size(path):
    """(width, height) of a PNG, JPEG, or WebP, as a person sees it."""
    data = Path(path).read_bytes()
    if data[:4] == b"RIFF" and data[8:12] == b"WEBP":
        kind = data[12:16]
        if kind == b"VP8 " and data[23:26] == b"\x9d\x01\x2a":
            return int.from_bytes(data[26:28], "little") & 0x3FFF, int.from_bytes(data[28:30], "little") & 0x3FFF
        if kind == b"VP8L" and data[20:21] == b"\x2f":
            bits = int.from_bytes(data[21:25], "little")
            return (bits & 0x3FFF) + 1, ((bits >> 14) & 0x3FFF) + 1
        if kind == b"VP8X":
            return int.from_bytes(data[24:27], "little") + 1, int.from_bytes(data[27:30], "little") + 1
        raise ValueError("it is a WebP this cannot read")
    if data[:8] == b"\x89PNG\r\n\x1a\n":
        return int.from_bytes(data[16:20], "big"), int.from_bytes(data[20:24], "big")
    at, turned = 2, False
    while data[:2] == b"\xff\xd8" and at + 9 < len(data):
        if data[at] != 0xFF:
            break
        mark, length = data[at + 1], int.from_bytes(data[at + 2:at + 4], "big")
        if mark == 0xE1 and data[at + 4:at + 8] == b"Exif":
            order = "big" if data[at + 10:at + 12] == b"MM" else "little"
            start = at + 10 + int.from_bytes(data[at + 14:at + 18], order)
            for n in range(int.from_bytes(data[start:start + 2], order)):
                tag = start + 2 + 12 * n
                if int.from_bytes(data[tag:tag + 2], order) == 0x112:
                    turned = int.from_bytes(data[tag + 8:tag + 10], order) in (5, 6, 7, 8)
        if 0xC0 <= mark <= 0xCF and mark not in (0xC4, 0xC8, 0xCC):
            high, wide = int.from_bytes(data[at + 5:at + 7], "big"), int.from_bytes(data[at + 7:at + 9], "big")
            return (high, wide) if turned else (wide, high)
        at += 2 + length
    raise ValueError("it is not a PNG, a JPEG, or a WebP")


# -- the list -------------------------------------------------------------

KEEP = re.compile(r"\.(?:swift|kt|kts|html|m?js|css|brs|axaml|csproj|gradle|pbxproj)$|(?:^|/)res/layout[^/]*/[^/]+\.xml$|(?:^|/)(?:project\.yml|AndroidManifest\.xml|design-tokens\.json)$|(?:^|/)roku[^/]*/(?:manifest|.*\.xml)$")


def source(root, ref="HEAD"):
    """{path: text} of the committed code that can open or draw a screen."""
    done = subprocess.run(["git", "-C", str(root), "ls-tree", "-r", "-z", ref], capture_output=True, text=True)
    if done.returncode:
        raise RuntimeError(f"git cannot read {ref} in {root}: {done.stderr.strip()[:200]}")
    listed = done.stdout.split("\0")
    wanted = {}
    for line in listed:
        meta, _, path = line.partition("\t")
        if path and meta.startswith("100") and (path == DECLARED or KEEP.search(path) and not ELSEWHERE.search(path)):
            wanted[path] = meta.split()[2]
    done = subprocess.run(["git", "-C", str(root), "cat-file", "--batch"], input="\n".join(wanted.values()).encode() + b"\n", capture_output=True, check=True).stdout
    out, at = {}, 0
    for path in wanted:
        end = done.index(b"\n", at)
        length = int(done[at:end].split()[2])
        out[path] = done[end + 1:end + 1 + length].decode(errors="replace")
        at = end + 2 + length
    # What only the screenshot copy compiles is no screen of the app, and no change to one (Decision 079).
    if any(path.endswith(".swift") and "SHOTS" in text for path, text in out.items()) and shots_only.proof(str(root), ref)[0]:
        out = {path: shots_only.shipped(text) if path.endswith(".swift") else text for path, text in out.items()}
    return out


# -- what the system shows for the app ------------------------------------

BESIDE = re.compile(r"(?:^|/)[^/]*(?:widgets?|extension|topshelf|top shelf)/", re.I)        # a folder that holds an extension
OUTSIDE = re.compile(r"\b(?:struct|class)[ \t]+(\w+)[^{:]*:([^{]*)\{")
SHELF, TILE = "TVTopShelfContentProvider", {"Widget", "ControlWidget"}
OWN = {"SLComposeServiceViewController", "UNNotificationContentExtension", "MSMessagesAppViewController"}
FLAT = {"iPhone sideways", "iPad sideways", "Android phone sideways", "Android TV"}       # a widget is the same there, or is not there


def beside(files, code, found, names):
    """The screens an app has outside itself, on one Apple system: widgets, Live Activities, controls, the Top Shelf, and what a share,
    message, or notification extension shows. Nothing in the app leads to them, so each is found by what its type is."""
    kinds = {}
    for path, text in files.items():
        for m in OUTSIDE.finditer(text):
            says = set(re.findall(r"\w+", m[2]))
            if says & TILE:
                kinds[m[1]] = (path, text.count("\n", 0, m.start()) + 1, True)
            elif SHELF in says or says & OWN or (BESIDE.search(path) and any(w.endswith("ViewController") for w in says)):
                kinds[m[1]] = (path, text.count("\n", 0, m.start()) + 1, False)
            elif any(w.endswith("Extension") for w in says) and any(found[n].shows for n in under(m[1], found, set()) if found[n].view):
                kinds[m[1]] = (path, text.count("\n", 0, m.start()) + 1, False)
    kinds = {n: at for n, at in kinds.items() if n in found and n not in names}
    kinds = {n: at for n, at in kinds.items() if (code == "tvOS") == bool(re.search(rf"\b{SHELF}\b", files[at[0]]))}
    near = {n for n, p in found.items() if any(BESIDE.search(b[0]) and (code == "tvOS" or SHELF not in files[b[0]]) for b in p.bodies)}
    parts = {n: under(n, found, kinds.keys() - {n}, near) for n in kinds}
    # A view of an extension that none of those leads to is a screen too, by its own name.
    left = {n for n in near - names.keys() - set().union(*parts.values(), set()) if found[n].view and found[n].shows and not found[n].holder}
    for n in sorted(left) if code != "tvOS" else ():
        if not any(n in found[o].names for o in left - {n}):
            path, line, _ = found[n].bodies[0]
            kinds[n], parts[n] = (path, line, False), under(n, found, set(), near)
    return {n: (f"{path}:{line}", parts[n], FLAT if tile else set()) for n, (path, line, tile) in kinds.items()}


def mac_too(files):
    """Whether an extension is built for the Mac: its own target says so."""
    blocks = [b for p, t in files.items() if p.endswith(".pbxproj") for b in re.findall(r"isa = XCBuildConfiguration;.*?name = ", t, re.S)
              if re.search(r"(?i)(?:BUNDLE_IDENTIFIER|INFOPLIST_FILE) = [^;]*(?:widget|extension|share)", b)]
    blocks += [b for p, t in files.items() if p.endswith("project.yml") for b in re.split(r"(?m)^  (?=[\w-]+:\s*$)", t) if "app-extension" in b]
    return any(re.search(r"(?i)\bmacosx?\b", b) for b in blocks)


def there(name, where, shape, names):
    """Whether a surface is for a shape at all: a TV has its own files, and a site's pages are not opened on one."""
    if shape in WIDTHS:
        return not re.match(r"tv\b", where)
    if shape == "TV web":
        return not name.startswith("page ")
    if shape.startswith("Android"):
        for_tv = bool(re.match(r"Tv[A-Z]", name) or "/tv/" in where)
        return for_tv or f"Tv{name}" not in names if shape == "Android TV" else not for_tv
    return True


def pages(files, shape):
    """The same for the web. A style rule can move anything on any page, so every surface has every style sheet. A script counts
    for a surface that it names, and the page for the part that holds it."""
    ours = {p: t for p, t in files.items() if re.search(r"\.(?:html|css|m?js)$|design-tokens\.json$", p) and not re.search(r"\.test\.|(?:^|/)sw\.js$", p)
            and (shape == "TV web" or not re.search(r"(?:^|/)tv\b[^/]*$", p))}
    styles = {p: [digest([re.sub(r"/\*[\s\S]*?\*/|\s+", " ", t)]), p] for p, t in ours.items() if not re.search(r"\.(?:html|m?js)$", p)}
    out = []
    for name, at in web(ours).items():
        path, line = at.rsplit(":", 1)
        word = re.split(r" in |, ", name.split(" ", 1)[1])[0]
        text, start = ours[path], sum(len(x) + 1 for x in ours[path].split("\n")[:int(line) - 1])
        whole, page = name.startswith("page "), path.endswith(".html")
        if not page:                                    # the lines of the function that opens it, comments and all
            code = bare(text, script=True)
            at_call = code.find(".showModal(", sum(len(x) + 1 for x in code.split("\n")[:int(line) - 1]))
            _, begin, end = maker(code, at_call)
            text = "\n".join(text.split("\n")[code.count("\n", 0, begin):code.count("\n", 0, end) + 1])
        elif not whole:
            after = re.search(r"<\w+\b[^>]*\bid=[\"'](?:view|screen|page)-|<dialog\b|</main>|</body>", text[start + 5:])
            text = text[start:start + 5 + after.start() if after else len(text)]
        parts = {**styles, name: [digest([re.sub(r"<!--[\s\S]*?-->|\s+", " ", text)]), path]}
        if page and not whole:
            parts.update({p: [digest([uncommented(t)]), p] for p, t in ours.items() if re.search(r"\.m?js$", p)
                          and re.search(rf"[\"'#/-]{re.escape(word)}[\"'/?]|\b(?:render|show|open|draw){re.escape(re.sub(r'[^A-Za-z0-9]', '', word))}(?![a-z])", t, re.I)})
        says = re.findall(r">\s*([A-Z][^<>{}]{3,60})<", text) if page else re.findall(r"[>\"'`]([A-Z][^<>{}\"'`$/_=]{3,60})[<\"'`$]", text)
        out.append({"surface": name, "where": at, "parts": parts, "files": sorted({path, *(p for p in parts if p in ours)}),
                    "says": {x.strip() for x in says}})
    return out


def survey(files, every=False):
    """[{surface, shape, where, look, parts, says, files}]: a row for each surface on each shape. parts: {what draws it: [its mark, its files]}.
    look: the mark of them all."""
    out, known = [], {}
    for shape, code in shapes(files, every).items():
        code = f"{code}, {shape}" if shape == "TV web" else code
        if code not in known:
            if code in ("iOS", "macOS", "tvOS", "watchOS"):
                ours = {p: on(bare(t), code) for p, t in files.items() if p.endswith(".swift") and (code == "watchOS") == bool(WRIST.search(p))}
                known[code] = listed(pieces({p: t for p, t in ours.items() if code == "watchOS" or not BESIDE.search(p)}), files)
                if code != "macOS" or mac_too(files):
                    found = pieces(ours)
                    more = beside(ours, code, found, {s["surface"]: s for s in known[code]})
                    known[code] += [{**s, "off": more[s["surface"]][2]} for s in rows({n: m[0] for n, m in more.items()}, {n: m[1] for n, m in more.items()}, found, files)]
            elif code in ("Android", "Wear"):
                found = pieces({p: bare(t) for p, t in files.items() if p.endswith(".kt") and (code == "Wear") == bool(WRIST.search(p))}, kotlin=True)
                known[code] = listed(found, files, kotlin=True)
                tiles = {n: p for n, p in found.items() if any(re.search(rf"\bclass\s+{n}\b[^{{]*:\s*[^{{]*\b(?:GlanceAppWidget|AppWidgetProvider)\(", b) for _, _, b in p.bodies)}
                for s in rows({n: p.where for n, p in tiles.items()}, {n: under(n, found, tiles.keys() - {n}) for n in tiles}, found, files):
                    drawn = {w for x in s["parts"] for w in re.findall(r"R\.layout\.(\w+)", " ".join(b for _, _, b in found[x].bodies))}
                    xml = {p: [digest([t]), p] for p, t in files.items() if p.endswith(".xml") and "/res/layout" in p and Path(p).stem in drawn}
                    known[code].append({**s, "parts": {**s["parts"], **xml}, "files": sorted({*s["files"], *xml}), "off": FLAT})
            elif code.startswith("web"):
                known[code] = pages(files, shape)
            else:
                known[code] = []
                for p, t in files.items():
                    name = (re.search(r"<component\s[^>]*name=\"(\w*(?:Screen|Scene|Page|Dialog|View))\"", t) if code == "Roku" and p.endswith(".xml") else
                            re.search(r"()<(?:Window|UserControl)\b", t) if code == "Windows" and p.endswith(".axaml") else None)
                    if name:
                        with_it = {q: [digest([files[q]]), q] for q in (p, p.removesuffix(".xml") + ".brs", p + ".cs") if q in files}
                        known[code].append({"surface": name[1] or Path(p).stem, "where": f"{p}:1", "parts": with_it, "files": sorted(with_it),
                                            "says": {m.strip() for m in re.findall(r"\"([A-Z][\w ,.'!?-]{3,60})\"", t)}})
        names = {s["surface"] for s in known[code]}
        out += [{**{k: v for k, v in s.items() if k != "off"}, "shape": shape, "look": digest(f"{k} {v[0]}" for k, v in s["parts"].items())} for s in known[code]
                if shape not in s.get("off", ()) and there(s["surface"], s["where"], shape, names)]
    return out


def main():
    root = skill_routes.repository(sys.argv[1] if len(sys.argv) > 1 else ".")
    grid = survey(source(root))
    if "--json" in sys.argv:
        return print(json.dumps(grid, default=sorted))
    by = collections.defaultdict(list)
    for cell in grid:
        by[cell["surface"], cell["where"]].append(cell["shape"])
    for (surface, where), on_shapes in sorted(by.items()):
        print(f"{surface}  ({where})  {', '.join(on_shapes)}")
    print(f"{len(by)} surfaces, {len(grid)} pictures to make.")


if __name__ == "__main__":
    main()
