#!/usr/bin/env python3
"""A current picture of every screen of an app, on every device it runs on. No model runs in it. docs/SCREEN-CAPTURE.md.

    shots.py setup                          the Python it needs, and the private words it refuses
    shots.py check [--base REF]             every screen of the roster has a route, or exit 1
    shots.py before --base REF              the screens this commit changed, as REF drew them, taken on this system
    shots.py plan [--lane L] [--json]       what is owed and why. Changes nothing
    shots.py run --lane web|sim|mac|ios|android|androidtv [--only NAME] [--max-minutes 20] [--again]
    shots.py due --lane L                   how many pictures a run of the lane would take now
    shots.py build --lane sim|mac|ios       the capture build a lane opens, proven; prints where it is (on GitHub)
    shots.py bench [--install|--uninstall]  the bench iPhone, by itself, when the Mac runner is on (shots/benchjob.py)
    shots.py status [--why]                 current, stale, refused, and never, for each device
    shots.py sheet SCREEN                   the contact sheet of one screen
    shots.py pull | publish                 the set, from and to the app's `screens` branch

Run it in the app's folder, or with --root. Exit codes: 0 done (also when pictures were refused, which it says); 75 skipped,
because the Mac is busy; 1 the tool or the app's shots.json is wrong.
"""
from __future__ import annotations

import argparse
import collections
import hashlib
import json
import os
import platform
import re
import shutil
import subprocess
import sys
import tempfile
import time
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import roster  # noqa: E402
import skill_routes  # noqa: E402
from shots import ENGINE, routes, store, verify  # noqa: E402
from shots.lanes import android  # noqa: E402

PILLOW = "pillow==12.3.0"
# The lanes that are built. The first that has a shape is the one that owes it; `ios` (a bench iPhone) takes what `sim` also can.
LANES = {"web": ("web, 375 wide", "web, 1440 wide", "TV web"),
         "sim": ("iPhone", "iPhone sideways", "iPad", "iPad sideways", "Duo closed"),
         "mac": ("Mac",),
         "ios": ("iPhone", "iPhone sideways")}
LANES.update(android.SHAPES)

# Devices nothing here can show, and why. Each pair of one is listed with this reason and is never asked for.
UNREACHABLE = {"Duo open": "GitHub's Duo simulator cannot move its hinge (XCUIHinge answers \"unsupported on this device\", Xcode 27.3)"}


def venv():
    return store.home() / "venv" / ("Scripts/python.exe" if os.name == "nt" else "bin/python")


def with_pillow():
    """Run again under the Python that has Pillow, when this one does not."""
    try:
        import PIL  # noqa: F401
    except ImportError:
        if not venv().is_file() or os.environ.get("SHOTS_IN_VENV"):
            raise RuntimeError(f"Pillow is missing. Run once: python3 {HERE / 'shots.py'} setup")
        os.environ["SHOTS_IN_VENV"] = "1"
        os.execv(venv(), [str(venv()), str(HERE / "shots.py"), *sys.argv[1:]])


def setup():
    python = venv()
    if not python.is_file():
        subprocess.run([sys.executable, "-m", "venv", str(python.parents[1])], check=True, timeout=300)
    subprocess.run([str(python), "-m", "pip", "install", "-q", PILLOW], check=True, timeout=600)
    words = verify.PRIVATE
    if not words.is_file():
        said = []
        for key in ("user.name", "user.email"):
            value = subprocess.run(["git", "config", "--get", key], capture_output=True, text=True, timeout=20).stdout.strip()
            said += [value] if value else []
            if key == "user.name" and " " in value:
                said.append(value.split()[-1])
        bench = Path.home() / ".device-bench.json"
        if bench.is_file():
            data = json.loads(bench.read_text())
            rows = data.get("devices", data) if isinstance(data, dict) else data
            rows = rows.values() if isinstance(rows, dict) else rows
            said += [r["device_name"] for r in rows if isinstance(r, dict) and r.get("device_name")]
        words.parent.mkdir(parents=True, exist_ok=True)
        words.write_text("# A picture that shows one of these, and the app's own code does not, is refused. One to a line.\n"
                         + "".join(f"{w}\n" for w in dict.fromkeys(said)))
        words.chmod(0o600)
    print(f"Ready: {python}; private words in {words}")


class App:
    def __init__(self, root):
        self.root = Path(skill_routes.repository(root) or root).resolve()
        url = self.git("remote", "get-url", "origin")
        self.url = os.environ.get("SHOTS_REMOTE") or url
        self.name = (url.rstrip("/").removesuffix(".git").split("/")[-1] or self.root.name).lower()
        self.config = routes.read(self.root)
        self.files = roster.source(self.root)
        self.pairs = roster.survey(self.files)
        if not self.pairs:
            raise RuntimeError(f"no screen was found in the code of {self.name}")
        self.folder = store.home() / self.name
        stub = self.config.get("app", {}).get("web", {}).get("stub")
        made = json.dumps(self.config.get("fixture", {}), sort_keys=True) + (self.git("show", f"HEAD:{stub}") if stub else "")
        self.fixture = hashlib.sha256(made.encode()).hexdigest()[:8]
        native = self.config.get("app", {}).get("apple", {}).get("fixtures", [])
        made = json.dumps(self.config.get("fixture", {}), sort_keys=True) + "".join(self.git("show", f"HEAD:{f}") for f in native)
        self.native = hashlib.sha256(made.encode()).hexdigest()[:8]

    def git(self, *args):
        return subprocess.run(["git", "-C", str(self.root), *args], capture_output=True, text=True, timeout=60).stdout.strip()

    def key(self, pair):
        found = routes.route(self.config, pair["surface"], pair["shape"])
        version = self.native if routes.platform(pair["shape"]) == "apple" else self.fixture
        return f"{pair['look']}.{routes.mark(found) if found else '-'}.{version}.{ENGINE}"

    def public(self):
        return "\n".join(self.files.values())


def earlier(app, base, max_minutes=18, make_lane=None):
    """The screens this commit changed, as `base` draws them, taken here into the app's `before` set, so that a merge compares
    two pictures one system drew. The routes and the stand-in server are this commit's. A changed screen whose picture now
    was drawn on another system (a published one, which the run above had no reason to take again) is taken again too."""
    at = app.git("merge-base", base, "HEAD")
    if not at:
        raise RuntimeError(f"git knows no commit that {base} and this one share")
    was = {(p["surface"], p["shape"]): p["look"] for p in roster.survey(roster.source(app.root, at))}
    changed = {(p["surface"], p["shape"]) for p in app.pairs if was.get((p["surface"], p["shape"]), p["look"]) != p["look"]}
    now, here = store.Set(app.folder), f" on {platform.system()}"
    elsewhere = [row for row in (now.get(*screen) for screen in changed) if row and row.get("file") and here not in row.get("source", "")]
    for row in elsewhere:
        row.pop("file")                                         # owed again, and filed anew even if it looks the same
    if elsewhere:
        now.save()
        run(app, "web", max_minutes=max_minutes, make_lane=make_lane)
    with tempfile.TemporaryDirectory(prefix="shots-before-") as folder:
        tree = Path(folder) / app.root.name
        app.git("worktree", "add", "-q", "--detach", str(tree), at)
        try:
            shutil.copytree(app.root / "tools", tree / "tools", dirs_exist_ok=True)
            old = App(tree)
            old.folder = app.folder / "before"
            old.pairs = [p for p in old.pairs if (p["surface"], p["shape"]) in changed]
            return run(old, "web", max_minutes=max_minutes, make_lane=make_lane) if old.pairs else (0, 0)
        finally:
            app.git("worktree", "remove", "--force", str(tree))


def lane_of(shape):
    return next((name for name, shapes in LANES.items() if shape in shapes), None)


def this_code(app):
    """For a pull: a picture of the screen as this checkout draws it counts over a newer one of another branch's."""
    keys = {store.pair_id(p["surface"], p["shape"]): app.key(p) for p in app.pairs}
    return lambda name, row: row.get("key") == keys.get(name)


def merged_code(app):
    """For a publish: a picture of the default branch's code counts over a newer one of a branch that is not merged."""
    said = app.git("ls-remote", "origin", "HEAD").split()
    app.git("fetch", "-q", "origin", "HEAD")
    return lambda name, row: bool(said) and subprocess.run(
        ["git", "-C", str(app.root), "merge-base", "--is-ancestor", row.get("commit") or "-", said[0]],
        capture_output=True, timeout=60).returncode == 0


def standing(app, set_):
    """[(pair, state, why it is not current)] for every pair of the roster."""
    out = []
    for pair in app.pairs:
        surface, shape = pair["surface"], pair["shape"]
        state = set_.state(surface, shape, app.key(pair))
        why = ""
        if state != "current":
            gap = routes.without(app.config, surface, shape)
            last = (set_.get(surface, shape) or {}).get("try")
            if gap and gap[0] == "cannot":
                why = f"cannot: {gap[1]}"
            elif gap:
                why = "owed: no route yet"
            elif shape in UNREACHABLE:
                why = f"cannot: {UNREACHABLE[shape]}"
            elif not lane_of(shape):
                why = "no capture lane is built for this device yet"
            elif last:
                why = f"{last['reason']} (try {last['count']} of {store.TRIES})"
            else:
                why = "the code changed, and it has not been taken again" if state == "stale" else "not tried yet"
        out.append((pair, state, why))
    return out


def shard(app, shape, part):
    """The screens of one device that one of several jobs takes: `2/3` is every third, from the second."""
    mine, of = (int(n) for n in part.split("/"))
    return {p["surface"] for i, p in enumerate(p for p in app.pairs if p["shape"] == shape) if i % of == mine - 1}


def shards(app, set_, lane, size=20):
    """One job for each device that is owed pictures, and more when it is owed many."""
    counts = collections.Counter(p["shape"] for p in owed(app, set_, lane))
    return [{"shape": shape, "part": f"{k}/{n}"} for shape, c in counts.items() for n in [-(-c // size)] for k in range(1, n + 1)]


def owed(app, set_, lane, only=None, again=False, shape_only=None, part=None):
    out = []
    part_of = shard(app, shape_only, part) if part and shape_only else None
    for pair in app.pairs:
        surface, shape = pair["surface"], pair["shape"]
        if (shape_only and shape != shape_only) or (part_of is not None and surface not in part_of):
            continue
        if shape not in LANES[lane] or (only and only.lower() != surface.lower()) or not routes.route(app.config, surface, shape):
            continue
        key = app.key(pair)
        # A real device's picture is better than a simulator's, so the bench takes those again, once.
        real = (lane == "ios" or lane in android.SHAPES and not os.environ.get("GITHUB_ACTIONS")) and set_.state(surface, shape, key) == "current" and (set_.get(surface, shape) or {}).get("source", "").startswith("GitHub")
        if set_.due(surface, shape, key) or real or (again and set_.state(surface, shape, key) != "current"):
            out.append(pair)
    return out


def run(app, lane, only=None, again=False, max_minutes=20, make_lane=None, shape_only=None, part=None):
    """Take what is owed. Returns (kept, refused)."""
    with_pillow()
    from PIL import Image
    if lane not in LANES:
        raise RuntimeError(f"the {lane} lane is not built yet. Built: {', '.join(LANES)}")
    set_ = store.Set(app.folder)
    set_.prune([(p["surface"], p["shape"]) for p in app.pairs])
    todo = owed(app, set_, lane, only, again, shape_only, part)
    if not todo:
        set_.save()
        print(f"{app.name}: nothing is owed on the {lane} lane.")
        for pair, state, why in standing(app, set_):
            if state == "stale" and pair["shape"] in LANES[lane]:
                print(f"not retaken  {pair['surface']}, {pair['shape']}: {why}")
        return 0, 0
    commit = app.git("rev-parse", "HEAD")
    broke = set_.manifest.get("lanes", {}).get(lane, {})
    if broke.get("count", 0) >= store.TRIES and broke.get("commit") == commit and not again:
        print(f"{app.name}: the {lane} lane failed {broke['count']} times on this commit and is not tried again: {broke['reason']}")
        set_.save()
        return 0, 0
    if make_lane is None:
        if lane == "web":
            from shots.lanes import web
            make_lane = web.Lane
        elif lane in android.LANES:
            make_lane = android.LANES[lane]
        else:
            from shots.lanes import apple
            make_lane = apple.LANES[lane]
    private, public = verify.private_words(), app.public()
    never = app.config.get("never_says", [])
    kept = refused = 0
    end = time.time() + max_minutes * 60
    began = time.time()
    try:
        opened = make_lane(app.root, app.config)
        sealed = getattr(opened, "sealed", False)        # before the lane touches a device, installs, or looks
        real = not sealed and getattr(opened, "real", False)
        if not sealed and not real:
            held = RuntimeError(verify.NOT_SEALED)
            held.away = True                             # no screen's try is used up, and the lane is not broken
            raise held
        if real:
            left = [p for p in todo if verify.shows_others(p["surface"], routes.route(app.config, p["surface"], p["shape"]))]
            for p in left:
                print(f"left to GitHub's simulators  {p['surface']}, {p['shape']}: it can show other people")
            todo = [p for p in todo if p not in left]
            if not todo:
                set_.save()
                return 0, 0
        taker = opened.__enter__()
    except (RuntimeError, OSError, subprocess.SubprocessError) as err:
        # The machine or the build failed, not a screen: no screen's try is used up, and the lane is counted.
        if lane != "ios" and not getattr(err, "away", False):
            count = broke.get("count", 0) + 1 if broke.get("commit") == commit else 1
            set_.manifest.setdefault("lanes", {})[lane] = {"count": count, "time": time.time(), "commit": commit,
                                                           "reason": verify.flat(str(err))[:300]}
            set_.save()
        raise
    try:
        set_.manifest.get("lanes", {}).pop(lane, None)
        print(f"the {lane} lane opened in {time.time() - began:.0f}s")
        control(app, taker, todo, lane)
        for pair in todo:
            if time.time() > end:
                print(f"Stopped after {max_minutes} minutes; {len(todo) - kept - refused} are still owed.")
                break
            surface, shape = pair["surface"], pair["shape"]
            found = routes.route(app.config, surface, shape)
            alike = lambda name: (routes.route(app.config, name, shape) or {}).get("same_as") or name
            others = [(r["surface"], r.get("hash"), r.get("words")) for r in set_.manifest["pairs"].values()
                      if r["shape"] == shape and r["surface"] != surface and r.get("file") and alike(r["surface"]) != alike(surface)]
            reason = None
            started = time.time()
            for attempt in (1, 2):
                try:
                    picture, words, errors, moving = taker.take(surface, found["how"], shape, found["expect"])
                    reason = verify.judge(picture, words, shape=shape, expect=found["expect"], never_says=never, private=private,
                                          public=public, others=others, errors=errors)
                except (RuntimeError, TimeoutError, ValueError, subprocess.SubprocessError) as err:
                    picture, reason = None, f"it did not open: {verify.flat(str(err))[:120]}"
                if not reason or reason == "private":
                    break
            key = app.key(pair)
            if real and not reason:
                reason = verify.stranger(words, app.public())
            if reason:
                if reason == "private":
                    Path(picture).unlink(missing_ok=True)
                set_.failed(surface, shape, key, reason)
                kept_aside = os.environ.get("SHOTS_REFUSED")        # to look at why; never published
                if kept_aside and reason != "private" and picture and Path(picture).is_file():
                    Path(kept_aside).mkdir(parents=True, exist_ok=True)
                    shutil.copyfile(picture, Path(kept_aside) / re.sub(r"[^\w.-]+", "_", f"{surface}--{shape}.png"))
                refused += 1
                print(f"refused  {surface} | {shape}: {reason} [{time.time() - started:.0f}s]")
            else:
                with Image.open(picture) as im:
                    size = im.size
                    webp = Path(picture).with_suffix(".webp")
                    im.convert("RGB").save(webp, "WEBP", quality=88)
                old = set_.get(surface, shape)
                if old and old.get("file") and (app.folder / old["file"]).is_file() and verify.same(app.folder / old["file"], webp) >= verify.SETTLED \
                        and old.get("words") == verify.flat(words):
                    set_.moved(surface, shape, key, commit)
                else:
                    set_.keep(surface, shape, webp, key=key, commit=commit, source=taker.source + (", still moving" if moving else ""),
                              build=getattr(taker, "build", "web:local"), size=size, words=verify.flat(words), hashed=verify.twin_hash(picture))
                if real:
                    set_.get(surface, shape)["screened"] = verify.SCREENING
                kept += 1
                print(f"kept     {surface} | {shape} [{time.time() - started:.0f}s]", flush=True)
            set_.save()
    finally:
        opened.__exit__(None, None, None)
    print(f"{app.name}: {kept} kept, {refused} refused, of {len(todo)} owed on the {lane} lane.")
    return kept, refused


def control(app, taker, todo, lane):
    """One screen, asked for with another screen's words, must be refused. When it is accepted the run cannot tell screens apart."""
    first = todo[0]
    found = routes.route(app.config, first["surface"], first["shape"])
    other = None
    for pair in app.pairs:
        theirs = routes.route(app.config, pair["surface"], pair["shape"])
        if theirs and pair["shape"] in LANES[lane] and pair["surface"] != first["surface"] and theirs["expect"] != found["expect"] \
                and pair["surface"] != found["same_as"] and theirs["same_as"] != (found["same_as"] or first["surface"]):
            other = theirs["expect"]
            break
    if not other:
        return
    picture, words, errors, _ = taker.take(first["surface"], found["how"], first["shape"], found["expect"])
    if not verify.judge(picture, words, shape=first["shape"], expect=other, errors=errors):
        raise RuntimeError(f"the control failed: {first['surface']} was accepted with another screen's `expect` (/{other}/). "
                           "Nothing was kept. Make that `expect` name something only its own screen says")


def behind(app):
    """What to say when this checkout does not hold the code the pictures are taken from: each picture is compared with HEAD."""
    said = app.git("ls-remote", "origin", "HEAD").split()
    if not said or subprocess.run(["git", "-C", str(app.root), "merge-base", "--is-ancestor", said[0], "HEAD"],
                                  capture_output=True, timeout=60).returncode == 0:
        return ""
    return (f"This checkout is at {app.git('rev-parse', '--short', 'HEAD')}, without origin's {said[0][:9]}. Pictures are compared "
            "with this checkout's code, so newer ones can show as stale. Pull first.")


def status(app, why=False):
    set_ = store.Set(app.folder)
    rows = standing(app, set_)
    if behind(app):
        print(behind(app))
    by = collections.defaultdict(collections.Counter)
    for pair, state, _ in rows:
        by[pair["shape"]][state] += 1
    states = ("current", "stale", "refused", "never")
    print(f"{app.name}: {len(rows)} pairs of a screen and a device")
    print(f"{'device':24}" + "".join(f"{s:>9}" for s in states))
    for shape, counts in by.items():
        print(f"{shape:24}" + "".join(f"{counts[s]:>9}" for s in states))
    total = collections.Counter(state for _, state, _ in rows)
    print(f"{'all':24}" + "".join(f"{total[s]:>9}" for s in states))
    reasons = collections.Counter(("cannot" if w.startswith("cannot:") else w.split(" (try")[0].split(": it says")[0].split(", it says")[0])
                                  for _, state, w in rows if state != "current")
    for reason, n in reasons.most_common(12):
        print(f"{n:6}  {reason}")
    if why:
        for pair, state, w in rows:
            if state != "current" and not w.startswith("owed"):
                print(f"{state:8} {pair['surface']} | {pair['shape']}: {w}")


def index(app, set_):
    """README.md of the screens branch: the pictures, by screen, so that GitHub shows them."""
    states = {(p["surface"], p["shape"]): s for p, s, _ in standing(app, set_)}
    by = collections.defaultdict(list)
    for row in set_.manifest["pairs"].values():
        if row.get("file"):
            by[row["surface"]].append(row)
    current = sum(s == "current" for s in states.values())
    out = [f"# Current screens of {app.name}", "",
           f"{current} of {len(states)} pairs of a screen and a device have a current picture. People and data in them are invented.", ""]
    for surface in sorted(by):
        out += [f"## {surface}", ""]
        for row in sorted(by[surface], key=lambda r: r["shape"]):
            state = states.get((surface, row["shape"]), "stale")
            said = "" if state == "current" else ", old"
            width = 200 if "375" in row["shape"] or row["shape"] in ("iPhone", "Duo closed") else 480
            out += [f"{row['shape']}, {time.strftime('%b %-d', time.localtime(row['time']))}{said}", "",
                    f'<img src="{row["file"]}" width="{width}" alt="{surface}, {row["shape"]}">', ""]
    (set_.folder / "README.md").write_text("\n".join(out))


def publish(app):
    set_ = store.Set(app.folder)
    if not any(r.get("file") for r in set_.manifest["pairs"].values()):
        raise RuntimeError("there is no picture to publish")
    has = [(p["surface"], p["shape"]) for p in app.pairs]
    set_.prune(has)
    set_.save()
    made = store.publish(app.folder, app.url, private=verify.private_words(), public=app.public(), pairs=has, rank=merged_code(app),
                         message=f"Current screens of {app.name}", index=lambda: index(app, store.Set(app.folder)))
    print(f"Published {made[:10]} to the screens branch of {app.name}.")


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("command", choices=["setup", "check", "plan", "due", "build", "run", "before", "shards", "status", "sheet", "pull", "publish", "bench"])
    parser.add_argument("screen", nargs="?")
    parser.add_argument("--root", default=".")
    parser.add_argument("--lane")
    parser.add_argument("--only")
    parser.add_argument("--shape", help="run: one device's pictures")
    parser.add_argument("--part", help="run: `2/3` is every third screen of --shape, from the second")
    parser.add_argument("--base")
    parser.add_argument("--max-minutes", type=float, default=20)
    parser.add_argument("--again", action="store_true", help="take what is owed whether or not it is waiting")
    parser.add_argument("--json", action="store_true")
    parser.add_argument("--why", action="store_true")
    parser.add_argument("--install", action="store_true", help="bench: start it every 30 minutes by itself")
    parser.add_argument("--uninstall", action="store_true", help="bench: stop starting it")
    a = parser.parse_args(argv)
    try:
        if a.command == "setup":
            setup()
            return 0
        if a.command == "bench":
            from shots import benchjob
            return benchjob.main(a.install, a.uninstall, sys.modules[__name__])
        app = App(a.root)
        if a.command == "check":
            left = {x["surface"] for x in roster.survey(app.files, every=True)} if "platforms" in app.config else set()
            wrong = routes.check(app.config, app.pairs, app.root, also=left)
            before = a.base and app.git("show", f"{a.base}:{routes.FILE}")
            if before:
                wrong += [f"{name} was added to `owed`, which may only shrink: give it a route, or say why it `cannot` have one"
                          for name in routes.grown(app.config.get("owed", []), json.loads(before).get("owed", []),
                                                   {p["surface"] for p in app.pairs}, lambda: {p["surface"] for p in roster.survey(roster.source(app.root, a.base))})]
            for line in wrong:
                print(line)
            print(f"{app.name}: {len(wrong)} wrong." if wrong else
                  f"{app.name}: every screen has a route or says why not ({len(app.config.get('routes', {}))} routed, "
                  f"{len(app.config.get('owed', []))} owed, {len(app.config.get('cannot', {}))} cannot).")
            return 1 if wrong else 0
        if a.command == "plan":
            set_ = store.Set(app.folder)
            todo = [(p, w) for p, s, w in standing(app, set_) if s != "current" and (not a.lane or p["shape"] in LANES.get(a.lane, ()))]
            if a.json:
                print(json.dumps([{"surface": p["surface"], "shape": p["shape"], "lane": lane_of(p["shape"]), "why": w} for p, w in todo]))
            else:
                for (lane, why), n in collections.Counter((lane_of(p["shape"]), w.split(" (try")[0]) for p, w in todo).most_common(20):
                    print(f"{n:6}  {lane or 'no lane'}: {why}")
            return 0
        if a.command in ("due", "build"):
            if a.lane not in LANES:
                raise RuntimeError(f"name a lane: {', '.join(LANES)}")
            if a.command == "due":
                needs = "android" if a.lane in android.SHAPES else "apple"
                print(len(owed(app, store.Set(app.folder), a.lane, a.only, a.again)) if needs in app.config.get("app", {}) or a.lane == "web" else 0)
                return 0
            if a.lane in android.SHAPES:
                made = android.build(app.root, app.config)
                android.proven(made, app.config)
            else:
                from shots.lanes import apple
                made = apple.build(app.root, app.config, a.lane)
                apple.proven(made, app.config)
            print(made)
            return 0
        if a.command == "run":
            kept, refused = run(app, a.lane or "web", a.only, a.again, a.max_minutes, shape_only=a.shape, part=a.part)
            if not kept and refused >= 3:       # the browser started and made no picture at all: the engine or the app is broken
                return 1
        elif a.command == "before":
            earlier(app, a.base or "origin/HEAD", a.max_minutes)
        elif a.command == "shards":
            print(json.dumps(shards(app, store.Set(app.folder), a.lane or "sim"), separators=(",", ":")))
        elif a.command == "status":
            status(app, a.why)
        elif a.command == "sheet":
            with_pillow()
            from shots import sheet
            set_ = store.Set(app.folder)
            paths = sheet.make(set_, a.screen, [(p["shape"], s) for p, s, _ in standing(app, set_) if p["surface"] == a.screen])
            if not paths:
                raise RuntimeError(f"there is no picture of {a.screen}")
            print("\n".join(map(str, paths)))
        elif a.command == "pull":
            head = store.pull(app.folder, app.url, this_code(app))
            print(f"Read {head[:10]}." if head else "Nothing is published yet.")
        elif a.command == "publish":
            publish(app)
        return 0
    except store.Refused as err:
        print(f"shots: {err}", file=sys.stderr)
        return 1
    except (RuntimeError, ValueError, OSError, subprocess.SubprocessError) as err:
        print(f"shots: {err}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    import signal
    signal.signal(signal.SIGTERM, lambda *_: sys.exit(143))
    sys.exit(main())
