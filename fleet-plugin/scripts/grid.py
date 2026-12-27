#!/usr/bin/env python3
"""Every screen of an app on every device it is for, and which of those pairs have passed.

A pair passes when
  1. a section of docs/SCREENS.md names the screen on its `Views:` line;
  2. a picture was filed for that screen on that device, of the right shape, made after the last change to what draws it,
     with words in it that the screen's own code has, and that is not also the picture of another screen;
  3. nobody found a plain fault in its layout (layout.py), and
  4. newcomers could tell what the screen is for and find what is on it (purpose.py), on that kind of device.

The list of pairs is roster.py's, from the code as committed, so a screen that an audit left out is a pair with no picture, and
a pair with no picture has failed. `purpose.py read` files a picture, and `layout.py read --screen` does it without asking what
things are for, which one device of each kind is enough for.

A pair that does not exist, such as a pane only a wide screen shows, goes on the section's `Never on:` line with the owner's
words: `Never on: Duo closed: "the studio is not for the closed Duo"`. The words say no and name the screen and the device, and the line
counts once it is on the main branch. Nobody else can take a pair off.

  python3 grid.py [NAME]     the pairs that have not passed, with why; NAME for one screen
"""
from __future__ import annotations

import collections
import os
import re
import subprocess
import sys
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import common  # noqa: E402
import layout  # noqa: E402
import purpose  # noqa: E402
import screens  # noqa: E402
import skill_routes  # noqa: E402
import roster  # noqa: E402

HERE = Path(__file__).resolve().parent
SAYS, FEW = 8, 5    # a word is a screen's own when this few screens have it, and a screen with this many of its own shows one


def app_of(repo):
    """The app by the last part of its name: a fork, a clone, and a worktree hold the same one."""
    return str(repo).lower().split("/")[-1]


def git(root, *args):
    return subprocess.run(["git", "-C", str(root), *args], capture_output=True, text=True, timeout=20).stdout


# -- the pairs ------------------------------------------------------------

def survey(root, ref="HEAD"):
    """The pairs of an app at a commit. Raises when its code has screens and none was found, so that never passes as an app without any."""
    files = roster.source(root, ref)
    pairs = roster.survey(files)
    if not pairs and roster.shapes(files):
        raise RuntimeError(f"no screen was found in the code of {Path(root).name}, and it is an app for {', '.join(roster.shapes(files))}")
    return pairs


def never(section, pair, base):
    """Did the owner say this screen is not for this device? The line counts as it stands on the main branch, where a merge let it in: the
    same words, this device, and this screen. A pull request cannot use the line it brings."""
    was = (base or {}).get(section["name"].lower())
    if not was or pair["surface"].lower() not in {v.lower() for v in was["views"]}:
        return False
    (listed, quote), (before, words) = never_line(section), never_line(was)
    return quote == words and pair["shape"].lower() in listed & before and refuses(quote, pair["surface"], pair["shape"])


NO = {"not", "no", "never", "without", "skip", "drop", "remove", "hide", "isnt", "doesnt", "dont", "cant", "shouldnt", "wont", "neednt"}
PLAIN = {"view", "screen", "sheet", "page", "pane", "panel", "window", "dialog"}      # the kind of a screen, which names none


def called(surface):
    """The words that name a screen of the code: StudioPanel is studio, and `dialog askName in app.js` is ask, name."""
    head, _, way = surface.partition(",")
    head = re.sub(r"^(?:dialog|view|page) | in \S+$|_(?:iOS|macOS|tvOS)$", "", head)
    words = {w.lower() for w in re.findall(r"[A-Z]+(?![a-z])|[A-Z]?[a-z]+|\d+", head)}
    return (words - PLAIN or words) | set(purpose.flat(way).split())


def refuses(quote, surface, shape):
    """Do the owner's words say no, and name both the screen and the device? Anything else they once typed is no ruling on this pair."""
    said = quote.replace("iphone duo", "duo")
    if "sideways" not in shape:
        said = re.sub(r"\b(?:iphone|ipad|android phone) sideways\b", "", said)
    words, device = set(said.split()), set(purpose.flat(shape).split()) - {"wide"}
    return bool(words & NO) and device <= words and bool(called(surface)) and called(surface) <= words


def unruled(section, base, said_by_owner):
    """Whether a changed `Never on:` line is anything but the owner's words about a screen and every device it lists."""
    listed, quote = never_line(section)
    if not listed or not all(any(refuses(quote, v, s) for v in section["views"]) for s in listed):
        return True
    return never_line((base or {}).get(section["name"].lower())) != (listed, quote) and not said_by_owner(quote)


def never_line(section):
    """({shapes, lower case}, the owner's words) of a section's `Never on:` line."""
    found = re.match(r"(.*?):?\s*[\"“](.+)[\"”]", section["never"]) if section else None
    # A web page's shape has a comma in its name.
    every = {s.lower() for s in (*roster.RATIOS, *roster.WIDTHS, *roster.DUO)}
    return ({s for s in every if re.search(rf"(?:^|, ?){re.escape(s)}\s*(?:,|$)", found[1].lower())}, purpose.flat(found[2])) if found else (set(), "")


def judged(app, pairs, record, base=None):
    """Each pair with `why` it has not passed, or None."""
    named = {v.lower(): s for s in record.values() for v in s["views"]}
    filed, read = {}, {}
    for row in screens.rows("read"):
        if app_of(row["repo"]) == app:
            read[row.get("picture"), row["screen"]] = row
    looks = {(p["surface"], p["shape"]): p["look"] for p in pairs}
    # What newcomers said of each screen as it is now, by the kind of device, and the last word on each device. A newer picture
    # that nobody was asked about does not take back what they said of the one before.
    asked = collections.defaultdict(dict)
    for row in screens.rows("cells"):
        if row["app"] == app:
            key = row["surface"], row["shape"]
            filed[key] = row
            if looks.get(key) == row["look"] and (row["picture"], row["section"]) in read:
                asked[row["surface"], kind(row["shape"])][row["shape"]] = read[row["picture"], row["section"]]

    def why(pair):
        section, row = named.get(pair["surface"].lower()), filed.get((pair["surface"], pair["shape"]))
        if section and never(section, pair, base):
            return None
        if row is None:
            return "no picture" if section else f"no picture, and no `Views:` line of {purpose.RECORD} names it"
        if row["look"] != pair["look"]:
            return "it changed after its picture"
        if row["faults"]:
            return "; ".join(layout.told(row["faults"]))
        if section is None:
            return f"no `Views:` line of {purpose.RECORD} names it"
        about = {s: r for s, r in asked[pair["surface"], kind(pair["shape"])].items() if r["section"] == section["sha"]}
        if not about:
            return f"nobody was asked what it is for, on {kind(pair['shape'])}"
        said = about.get(pair["shape"]) or next((r for r in about.values() if not r["clean"]), {"clean": True})
        if not said["clean"]:
            return "newcomers did not find " + (", ".join(said["lost"]) or "what it is mainly for")
        return None
    return [{**p, "why": why(p)} for p in pairs]


def kind(shape):
    return purpose.device_of(f"x, {shape}")


def whole(root):
    """(every pair of the app in a folder, judged, and the app's name). What the owner took off counts once it is on the main branch."""
    app = app_of(screens.checkout(root)[0])
    main = git(root, "symbolic-ref", "--short", "refs/remotes/origin/HEAD").strip() or "origin/main"
    pairs = judged(app, survey(root), purpose.parse(git(root, "show", f"HEAD:{purpose.RECORD}")),
                   purpose.parse(git(root, "show", f"{main}:{purpose.RECORD}")))
    if pairs:
        common.write_json(screens.base() / "grid" / f"{screens.clean(app)}.json",
                          {"at": time.time(), "all": len(pairs), "passed": sum(p["why"] is None for p in pairs)})
    return pairs, app


def count(pairs):
    return f"{sum(p['why'] is None for p in pairs)} of {len(pairs)} pairs of a screen and a device have passed"


def short(pairs, most=4):
    """What has not passed, in a line."""
    open_ = [p for p in pairs if p["why"]]
    by = collections.Counter(p["why"].split(",")[0] if p["why"].startswith("no picture") else "a finding, or changed since" for p in open_)
    return (f"{count(pairs)}. Not passed: " + "; ".join(f"{n} with {w}" for w, n in by.most_common()) + ". First: "
            + screens.names([f"{p['surface']} on {p['shape']} ({p['why'][:90]})" for p in open_], most))


def holds_ship(root):
    """Why the screens hold a store submission, or None."""
    pairs, _ = whole(root)
    if all(p["why"] is None for p in pairs):
        return None
    return f"{short(pairs)}. See them all with `python3 {HERE / 'grid.py'}`"


PASSED = "every pair has passed"


def in_time(root, seconds):
    """holds_ship for a hook, from a process of its own that is stopped after some seconds. Claude Code drops a hook that takes too long, and
    lets the command through; so no answer in time is an answer: it holds."""
    seconds = min(seconds, float(os.environ.get("FLEET_GRID_SECONDS") or seconds))      # a test's way to wait less, never more
    try:
        done = subprocess.run([sys.executable, str(HERE / "grid.py"), "--ship"], cwd=root, capture_output=True, text=True, timeout=seconds)
    except subprocess.TimeoutExpired:
        return f"The list of screens was not read in {seconds:g} seconds, so nothing says that they passed. Try again when this computer is less busy"
    if done.returncode == 0 and done.stdout.strip() == PASSED:
        return None
    return done.stdout.strip() if done.returncode == 1 and done.stdout.strip() else (
        f"The list could not be read from its code: {(done.stderr.strip().splitlines() or ['no reason given'])[-1][:300]}")


# -- a pull request -------------------------------------------------------

def source_of(repo, sha, cwd="."):
    """The folder of a repository that has a commit: this checkout, or the one beside it."""
    here = skill_routes.repository(cwd)
    for folder in [here, Path(here or cwd).resolve().parent / repo.split("/")[-1]]:
        if folder and (Path(folder) / ".git").exists() and screens.same_repo(screens.checkout(folder)[0], repo):
            if subprocess.run(["git", "-C", str(folder), "cat-file", "-e", f"{sha}^{{commit}}"], capture_output=True, timeout=20).returncode:
                subprocess.run(["git", "-C", str(folder), "fetch", "-q", "origin", sha], capture_output=True, timeout=120)
            return str(folder)
    raise RuntimeError(f"run this in a checkout of {repo}, or beside one: its screens are read from its code")


def changed(before, after, files):
    """{(piece, shape): the screens that show it} of what a pull request changed in these files. A piece that many screens
    share is seen when one of them is, on each device; the rest of those pairs stay open for the store."""
    old = {(name, p["shape"], part[0]) for p in before for name, part in p["parts"].items()}
    out = {}
    for pair in after:
        for name, (mark, *where) in pair["parts"].items():
            if (name, pair["shape"], mark) not in old and set(where) & set(files):
                out.setdefault((name, pair["shape"]), []).append(pair)
    return out


def holds(repo, base_sha, sha, files, record, base, cwd="."):
    """Why the devices hold a pull request, or None: each piece it changed is on a passing picture for each device it runs on."""
    root = source_of(repo, sha, cwd)
    source_of(repo, base_sha, cwd)
    pairs = judged(app_of(repo), survey(root, sha), record, base)
    unseen = collections.defaultdict(list)
    for (piece, shape), shown in changed(roster.survey(roster.source(root, base_sha)), pairs, files).items():
        if not any(p["why"] is None for p in shown):
            first = min(shown, key=lambda p: (p["surface"] != piece, p["why"].startswith("no picture"), p["surface"]))
            unseen[first["surface"], first["why"]].append(shape)
    if not unseen:
        return None
    said = [f"{surface} on {', '.join(dict.fromkeys(shapes))}: {why}" for (surface, why), shapes in sorted(unseen.items(), key=lambda x: x[0][1].startswith("no picture"))]
    return (f"what it changed has not passed on every device the app is for. {screens.names(said, 12)}. For each, take a picture on that device "
            f"after the last change, and run `python3 {HERE / 'purpose.py'} read PICTURE --screen \"SECTION, DEVICE\"`, or `layout.py read` in "
            "the same words for a second device of a kind. A finding is fixed on the screen, and `not seen` is not an answer")


# -- a picture ------------------------------------------------------------

def shape_of(screen, known, size):
    """The device a name such as "Studio, iPhone Duo open" says, out of those the app is for. Raises when the picture cannot be of it."""
    said = set(purpose.flat(screen.partition(",")[2]).split())
    words = lambda s: set(purpose.flat(s).split()) - {"wide"}
    named = sorted((s for s in known if words(s) <= said), key=lambda s: -len(words(s)))
    if not named and "web" in said:
        named = [s for s in roster.WIDTHS if s in known and not roster.fits(s, *size)]
    if named and f"{named[0]} sideways" in known and size[0] > size[1] and named[0] not in roster.DUO:
        named.insert(0, f"{named[0]} sideways")
    if not named:
        raise ValueError(f"--screen names one of the devices the app is for: {', '.join(known)}")
    wrong = roster.fits(named[0], *size)
    if wrong:
        raise ValueError(f"this is not a picture of {named[0]}: {wrong}")
    return named[0]


def older(root, app, pair, made):
    """Was what draws this screen changed after the picture was made? A file that changed elsewhere in it does not count."""
    wrote = {}
    for row in screens.rows("wrote"):
        if app_of(row["repo"]) == app and row["path"] in pair["files"]:
            wrote[row["path"]] = row["at"]
    last = max([wrote.get(f) or float(git(root, "log", "-1", "--format=%at", "--", f).strip() or 0) for f in pair["files"]], default=0)
    if made >= last:
        return False
    before = git(root, "rev-list", "-1", f"--before={int(made)}", "HEAD").strip()
    was = [p["look"] for p in roster.survey(roster.source(root, before)) if (p["surface"], p["shape"]) == (pair["surface"], pair["shape"])] if before else []
    return was != [pair["look"]]


def file(root, section, screen, picture, ask=purpose.ask):
    """(what is wrong, the cost) of a picture, filed for each screen on its section's `Views:` line. Raises when it is no picture of them."""
    app, pairs = app_of(screens.checkout(root)[0]), survey(root)
    if not pairs:
        return [], 0
    known = {p["surface"].lower(): p["surface"] for p in pairs}
    strange = [v for v in section["views"] if v.lower() not in known]
    if strange or not section["views"]:
        near = sorted({p["surface"] for p in pairs if set(p["files"][:40]) & set(section["files"]) and p["where"].split(":")[0] in section["files"]})
        raise ValueError(f"the `Views:` line of {section['name']} {'names ' + screens.names(strange) + ', which the code does not have' if strange else 'is empty'}. "
                         f"It names each screen of the code that this section is about{', such as ' + screens.names(near) if near else ''}. See them with `python3 {HERE / 'roster.py'}`")
    shape = shape_of(screen, list(dict.fromkeys(p["shape"] for p in pairs)), roster.size(picture))
    mine = [p for p in pairs if p["shape"] == shape and p["surface"].lower() in {v.lower() for v in section["views"]}]
    if not mine:
        raise ValueError(f"the code has none of {', '.join(section['views'])} on {shape}")
    late = [p["surface"] for p in mine if older(root, app, p, os.stat(picture).st_mtime)]
    if late:
        raise ValueError(f"what draws {screens.names(late)} changed after this picture was made. Take it again")
    last = {}
    for row in screens.rows("cells"):
        if row["app"] == app and row["shape"] == shape:
            last[row["surface"]] = row
    before = {f["what"]: f for p in mine for f in (last.get(p["surface"]) or {"faults": []})["faults"]}
    read, cost = layout.read(picture, purpose.device_of(f"x, {shape}") if "Duo" not in shape else f"an iPhone Duo, {shape.split()[1]}", before.values(), ask)
    here, labels = [p for p in pairs if p["shape"] == shape], {purpose.flat(w) for w in read["words"]}
    shared = collections.Counter(w for p in here for w in {purpose.flat(w) for w in p["says"]})
    own = {p["surface"]: {w for w in map(purpose.flat, p["says"]) if shared[w] <= FEW} for p in here}
    for p in mine:
        if len(own[p["surface"]]) >= SAYS and not own[p["surface"]] & labels:
            raise ValueError(f"nothing on this picture is {p['surface']}'s own. Its code has {len(own[p['surface']])} names and buttons that hardly any other "
                             f"screen has, and this shows {screens.names(read['words'], 5)}")
        twin = next((r["surface"] for r in last.values() if r["picture"] == read["picture"] and r["surface"] != p["surface"]), None)
        for other in [q["surface"] for q in mine if q is not p] + ([twin] if twin else []):
            if not own[p["surface"]] & labels - own.get(other, set()):
                raise ValueError(f"this is also the picture of {other}, and nothing on it is {p['surface']}'s alone. Give {p['surface']} a picture of its own")
    screens.add("cells", [{"at": time.time(), "app": app, "surface": p["surface"], "shape": shape, "section": section["name"].lower(), "picture": read["picture"],
                           "path": picture, "look": p["look"], "faults": read["faults"]} for p in mine])
    return layout.told(read["faults"]), cost


def main(argv=None):
    name = " ".join((sys.argv[1:] if argv is None else argv)).strip().lower()
    root = skill_routes.repository(".")
    if name == "--ship":
        why = holds_ship(root)
        print(why or PASSED)
        return 1 if why else 0
    try:
        pairs, app = whole(root)
    except (OSError, RuntimeError, ValueError, TypeError, subprocess.SubprocessError) as err:
        print(f"Not read: {err}")
        return 1
    by = collections.defaultdict(lambda: collections.defaultdict(list))
    for p in pairs:
        if p["why"] and (not name or name in p["surface"].lower()):
            by[p["surface"], p["where"]][p["why"]].append(p["shape"])
    for (surface, where), whys in sorted(by.items()):
        print(f"{surface} ({where})")
        for why, on in whys.items():
            print(f"  {', '.join(on)}: {why}")
    print(f"{app}: {count(pairs)}." if pairs else f"{app}: its code draws no screen.")
    return 1 if by else 0


if __name__ == "__main__":
    sys.exit(main())
