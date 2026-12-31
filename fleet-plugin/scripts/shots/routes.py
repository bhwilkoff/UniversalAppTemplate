"""An app's tools/shots.json: how to reach each screen the roster lists, and whether every screen can be reached.

    {"version": 1,
     "app": {"web": {"root": ".", "views": "/#/{view}", "stub": "tools/shots_web.js", "tv": "?tv=1", "network": false}},
     "fixture": {"version": 1, "now": "2026-06-15T19:00:00-06:00"},
     "never_says": ["Something went wrong"],
     "routes": {"view library": {"web": {"open": "/#/library", "do": ["click:#tab"]}, "expect": "Your shelf"}},
     "cannot": {"SafariView": "It shows another site inside the system's browser."},
     "owed": ["PersonScreen"]}

A key is the roster's name for a screen. A name in `cannot` or `owed` has no route: on a platform, as "web:dialog x", or everywhere,
as "dialog x".
"""
from __future__ import annotations

import hashlib
import json
import re
from pathlib import Path

FILE = "tools/shots.json"
PLATFORMS = {"iOS": "apple", "macOS": "apple", "tvOS": "apple", "watchOS": "apple", "Android": "android", "Wear": "android",
             "Roku": "roku", "Windows": "windows"}
# The names a route may be written under, the nearest first.
NAMES = {"Mac": ("mac", "apple"), "Apple TV": ("tvos", "apple"), "Apple Watch": ("watch", "apple"), "Android TV": ("androidtv", "android"),
         "Android watch": ("watch", "android"), "Roku": ("roku",), "Windows": ("windows",), "TV web": ("tvweb", "web")}


def keys(shape):
    if shape.startswith("web"):
        return ("web",)
    return NAMES.get(shape) or (("android",) if shape.startswith("Android") else ("ios", "apple"))


def platform(shape):
    return keys(shape)[-1]


def read(root):
    path = Path(root) / FILE
    if not path.is_file():
        raise RuntimeError(f"{FILE} is not in {root}. It says how to reach each screen")
    try:
        data = json.loads(path.read_text())
    except ValueError as err:
        raise RuntimeError(f"{FILE} is not JSON: {err}")
    if data.get("version") != 1:
        raise RuntimeError(f'{FILE} says no "version": 1')
    return data


def web_page(surface):
    """The path a `page X` opens with no route: a folder's page, or a file."""
    name = surface.removeprefix("page ")
    return "/" if name == "index.html" else f"/{name}" if name.endswith(".html") else f"/{name}/"


def route(config, surface, shape):
    """(the route of a screen on a shape, with its `expect`) or None. A `cannot` for the screen, or for it on a shape, wins
    over a route written for a wider name: a TV that does not offer a page opts out while the `web` route stands."""
    entry = config.get("routes", {}).get(surface)
    if not entry or surface in config.get("cannot", {}):
        return None
    for key in keys(shape):
        if f"{key}:{surface}" in config.get("cannot", {}):
            return None
        if key in entry:
            return {"how": entry[key], "expect": entry[key].get("expect") or entry.get("expect"),
                    "same_as": entry.get("same_as"), "key": key}
    return None


def mark(found):
    return hashlib.sha256(json.dumps([found["how"], found["expect"]], sort_keys=True).encode()).hexdigest()[:8]


def without(config, surface, shape):
    """("cannot", its reason) or ("owed", "") when the file says a screen has no route on a shape, else None."""
    for name in (*(f"{k}:{surface}" for k in keys(shape)), surface):
        if name in config.get("cannot", {}):
            return "cannot", config["cannot"][name]
        if name in config.get("owed", []):
            return "owed", ""
    return None


def grown(owed, before, now, then):
    """The names `owed` gained. A screen the reader of the code now calls otherwise is not a new one: the base code, read the same
    way, already had the name, and as many old names are no screen any more. then: () -> the screens of the base code."""
    added = {n for n in set(owed) - set(before) if n.partition(":")[2] not in before}    # `android:X` for `X` is less owed, not more
    if added and len(added) <= len(set(before) - set(now)) and added <= then():
        return []
    return sorted(added)


def check(config, pairs, root=None, also=()):
    """What is wrong with the file, against the roster's pairs. also: screens only a platform the app does not ship has; the file
    may still name them."""
    import roster
    wrong = []
    surfaces = {p["surface"] for p in pairs} | set(also)
    said = config.get("platforms")
    if said is not None:
        ships, gone = said.get("ships") or {}, said.get("not_shipped") or {}
        for name, why in [*ships.items(), *gone.items()]:
            if not any(roster.named(shape, name) for shape in roster.RATIOS | roster.WIDTHS | roster.DUO):
                wrong.append(f"`platforms` names {name}, which is no device")
            if not str(why).strip():
                wrong.append(f"`platforms` gives no reason for {name}")
        for shape in sorted({p["shape"] for p in pairs}):
            if not any(roster.named(shape, name) for name in ships):
                wrong.append(f"{shape} is counted, and `platforms` says neither that it ships nor that it does not")
    on = {}
    for p in pairs:
        on.setdefault((p["surface"], platform(p["shape"])), p["shape"])
    for (surface, plat), shape in sorted(on.items()):
        found, gap = route(config, surface, shape), without(config, surface, shape)
        if found is None and gap is None:
            wrong.append(f"{surface} has no route on {plat}, and is in neither `cannot` nor `owed`")
        elif found and gap and gap[0] == "owed":
            wrong.append(f"{surface} has a route on {plat} and is still in `owed`")
        if found and not found["expect"]:
            wrong.append(f"the route of {surface} on {plat} has no `expect`")
        elif found:
            try:
                re.compile(found["expect"])
            except re.error as err:
                wrong.append(f"the `expect` of {surface} is not a pattern: {err}")
    for name in [*config.get("routes", {}), *config.get("cannot", {}), *config.get("owed", [])]:
        bare = name.split(":", 1)[1] if re.match(r"(?:apple|ios|mac|tvos|watch|android|androidtv|web|tvweb|roku|windows):", name) else name
        if bare not in surfaces:
            wrong.append(f"{name} is not a screen the code opens")
    seen = {}
    for surface, entry in config.get("routes", {}).items():
        for key, how in entry.items():
            if not isinstance(how, dict) or not how:       # an empty route is the screen's own path or view
                continue
            same = (key, json.dumps(how, sort_keys=True))
            first = seen.setdefault(same, surface)
            if first != surface and entry.get("same_as") != first and config["routes"][first].get("same_as") != surface and not how.get("gallery"):
                wrong.append(f"{surface} and {first} have the same route on {key} and do not say `same_as`")
    if root:
        wrong += gallery(config, Path(root))
    return list(dict.fromkeys(wrong))


def gallery(config, root):
    """A `gallery` route names a key of the Gallery's source."""
    wrong, said = [], {}
    for surface, entry in config.get("routes", {}).items():
        for key, how in entry.items():
            if not (isinstance(how, dict) and how.get("gallery")):
                continue
            suffix = ".kt" if key.startswith("android") else ".swift"
            if suffix not in said:
                said[suffix] = "\n".join(p.read_text(errors="replace") for p in root.rglob(f"Gallery{suffix}")
                                         if "shots" in {x.lower() for x in p.parts})
            name = how["gallery"] if isinstance(how["gallery"], str) else surface
            if f'"{name}"' not in said[suffix]:
                wrong.append(f'{surface} opens from the Gallery, and no Gallery{suffix} has "{name}"')
    return wrong
