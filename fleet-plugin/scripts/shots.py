#!/usr/bin/env python3
"""A current picture of every screen of an app, on every device it runs on. No model runs in it. docs/SCREEN-CAPTURE.md.

    shots.py setup                          the Python it needs, and the private words it refuses
    shots.py check [--base REF]             every screen of the roster has a route, or exit 1
    shots.py mac-approve [--minutes 10]     open this app's Mac capture build once, for the owner to Allow it in LuLu for good
    shots.py before --base REF              the screens this commit changed, as REF drew them, taken on this system
    shots.py plan [--lane L] [--json]       what is owed and why. Changes nothing
    shots.py run --lane web|sim|mac|ios|ipad|duo|tvos|android|androidtv|roku|windows [--only NAME] [--max-minutes 20] [--again]
                 [--since REF] [--kind iPad]     only the screens this branch changed, of one kind
    shots.py kinds --since REF              the Apple devices a branch's screens need, as a list for a job's matrix
    shots.py add --from DIR [--from DIR]    file a branch run's downloaded pictures with this computer's set
    shots.py workers [--lane android]       how many GitHub machines to ask for, as a list for a job's matrix
    shots.py work --worker 2/4 [--lane L]   one of them, on one list: its share, then the others'. Publishes. No lane: sim and mac
    shots.py came --asked N --said DIR      after the Mac jobs: exit 1 when one that came failed; one that never came is only noted
    shots.py due --lane L                   how many pictures a run of the lane would take now
    shots.py left --since REF [--lane L] [--kind iPad]   the screens this branch changed that still have no picture, and why
    shots.py build --lane sim|mac|ios|tvos      the capture build a lane opens, proven; prints where it is
    shots.py devices [--lane ios,ipad,duo]  everything owed on every device here; the Duo only when named
    shots.py bench [--install|--uninstall]  the bench iPhone, by itself, when the Mac runner is on (shots/benchjob.py)
    shots.py lend duo --minutes 60 | --end  the owner's phone, only after they say it is set down; 240 minutes at most
    shots.py tidy                           remove from devices every capture build a run left there
    shots.py looked SCREEN                  a television's picture was looked at and shows only the app: it may be published
    shots.py status [--why]                 current, stale, refused, and never, for each device
    shots.py sheet SCREEN                   the contact sheet of one screen
    shots.py pull | publish                 the set, from and to the app's `screens` branch

Run it in the app's folder, or with --root. Exit codes: 0 done (also when pictures were refused, which it says); 75 skipped,
because the Mac is busy; 1 the tool or the app's shots.json is wrong.
"""
from __future__ import annotations

import argparse
import collections
import concurrent.futures
import hashlib
import itertools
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
from shots import ENGINE, benchrow, cover, lent, routes, store, sweep, verify  # noqa: E402
from shots.lanes import android, roku, windows  # noqa: E402

PILLOW = "pillow==12.3.0"
MACS = 4            # GitHub gives an account five at once, and one it has not started yet holds a place too: leave one for the rest
LINUX = 6           # Linux machines come at once, twenty to an account
SHARE, HELP = 40, 10        # screens a worker takes from its own part, and from another's, before it publishes
# The lanes that are built. The first that has a shape is the one that owes it; `ios` (a bench iPhone) takes what `sim` also can.
LANES = {"web": ("web, 375 wide", "web, 1440 wide", "TV web"),
         "sim": ("iPhone", "iPhone sideways", "iPad", "iPad sideways", "Duo closed", "Duo open"),
         "mac": ("Mac",),
         "ios": ("iPhone", "iPhone sideways"),
         "ipad": ("iPad", "iPad sideways"),
         "duo": ("Duo closed", "Duo open"),
         "tvos": ("Apple TV",)}
LANES.update(android.SHAPES)
LANES.update(roku.SHAPES)
LANES.update(windows.SHAPES)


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
        self.only = None            # when set, the only (screen, device) pairs a run may take
        self.folder = store.home() / self.name
        stub = self.config.get("app", {}).get("web", {}).get("stub")
        made = json.dumps(self.config.get("fixture", {}), sort_keys=True) + (self.git("show", f"HEAD:{stub}") if stub else "")
        self.fixture = hashlib.sha256(made.encode()).hexdigest()[:8]
        native = self.config.get("app", {}).get("apple", {}).get("fixtures", [])
        made = json.dumps(self.config.get("fixture", {}), sort_keys=True) + "".join(self.git("show", f"HEAD:{f}") for f in native)
        self.native = hashlib.sha256(made.encode()).hexdigest()[:8]
        pc = self.config.get("app", {}).get("windows", {}).get("fixtures", [])
        made = json.dumps(self.config.get("fixture", {}), sort_keys=True) + "".join(self.git("show", f"HEAD:{f}") for f in pc)
        self.windows = hashlib.sha256(made.encode()).hexdigest()[:8]

    def git(self, *args):
        return subprocess.run(["git", "-C", str(self.root), *args], capture_output=True, text=True, timeout=60).stdout.strip()

    def key(self, pair):
        found = routes.route(self.config, pair["surface"], pair["shape"])
        version = {"apple": self.native, "windows": self.windows}.get(routes.platform(pair["shape"]), self.fixture)
        return f"{pair['look']}.{routes.mark(found) if found else '-'}.{version}.{ENGINE}"

    def public(self):
        """The app's own committed words: its code, and the fixtures a capture build is made with. The invented people live
        in the fixtures, which are `#if SHOTS` and so are cut from the code a survey reads."""
        named = [f for kind in ("apple", "android", "windows") for f in self.config.get("app", {}).get(kind, {}).get("fixtures", [])]
        # Also what a survey never reads: the capture build's own folders (`Shots/`, `src/shots/`) and `#if SHOTS` files.
        listed = self.git("ls-files").splitlines()
        named += [f for f in listed if re.search(r"(?:^|/)shots/[^.]*.*\.(?:swift|kt|kts|json|xml)$", f, re.I) and not f.startswith("tools/")]
        named += self.git("grep", "-l", "-w", "SHOTS", "HEAD", "--", "*.swift").replace("HEAD:", "").splitlines()
        invented = [self.git("show", f"HEAD:{f}") for f in dict.fromkeys(named)] + [json.dumps(self.config.get("fixture", {}))]
        return "\n".join([*self.files.values(), *invented])


def earlier(app, base, max_minutes=18, make_lane=None):
    """The screens this commit changed, as `base` draws them, taken here into the app's `before` set, so that a merge compares
    two pictures one system drew. The routes and the stand-in server are this commit's. A changed screen whose picture now
    was drawn on another system (a published one, which the run above had no reason to take again) is taken again too."""
    with_pillow()       # it may start this command again under another Python, so it comes before anything is changed
    at, was = as_of(app, base)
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
            kept = store.Set(old.folder)        # a picture there that another system drew is owed again, as above
            for row in (kept.get(*screen) for screen in changed):
                if row and row.get("file") and here not in row.get("source", ""):
                    row.pop("file")
                    kept.save()
            old.pairs = [p for p in old.pairs if (p["surface"], p["shape"]) in changed]
            return run(old, "web", max_minutes=max_minutes, make_lane=make_lane) if old.pairs else (0, 0)
        finally:
            app.git("worktree", "remove", "--force", str(tree))


def as_of(app, base):
    """(the commit this branch and `base` share, {(screen, device): its look there})"""
    at = app.git("merge-base", base, "HEAD")
    if not at:
        raise RuntimeError(f"git knows no commit that {base} and this one share")
    return at, {(p["surface"], p["shape"]): p["look"] for p in roster.survey(roster.source(app.root, at))}


def changed_since(app, base):
    """The pairs this branch draws another way than `base` did, new ones among them. A merge needs a picture of each."""
    was = as_of(app, base)[1]
    return {(p["surface"], p["shape"]) for p in app.pairs if was.get((p["surface"], p["shape"])) != p["look"]}


def kinds(app):
    """The Apple devices that owe a picture, each a job of its own on a branch: nothing is published there, so no job can take
    what another left, and an iPad simulator does not start on a Mac that has run another device."""
    if "apple" not in app.config.get("app", {}):
        return []
    set_ = store.Set(app.folder)
    return list(dict.fromkeys(device(p["shape"]) for lane in ("sim", "mac") for p in owed(app, set_, lane)))


def add(app, folders):
    """File the sets that branch runs kept as artifacts with the one here. Returns how many pictures they brought."""
    code, count = this_code(app), 0
    with store.locked(app.folder):
        mine = store.Set(app.folder)
        for folder in folders:
            theirs = Path(folder) / app.name
            if not (theirs / "manifest.json").is_file():
                raise RuntimeError(f"{folder} holds no set of {app.name}")
            before = {name: row.get("key") for name, row in mine.manifest["pairs"].items() if row.get("file")}
            mine.merge(store.Set(theirs), code)
            count += sum(bool(row.get("file")) and before.get(name) != row.get("key") for name, row in mine.manifest["pairs"].items())
        mine.save()
    return count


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
            row = set_.get(surface, shape) or {}
            last = row.get("try") or row.get("bench")
            if gap and gap[0] == "cannot":
                why = f"cannot: {gap[1]}"
            elif gap:
                why = "owed: no route yet"
            elif not lane_of(shape):
                why = "no capture lane is built for this device yet"
            elif last:
                why = f"{last['reason']} (try {last['count']} of {store.TRIES})"
            elif broken(set_, lane_of(shape)):
                why = f"the {lane_of(shape)} lane did not open: {broken(set_, lane_of(shape))}"
            else:
                why = "the code changed, and it has not been taken again" if state == "stale" else "not tried yet"
                absent = set_.manifest.get("absent", {}).get("reason")
                if absent and any(shape in LANES[lane] for lane in ("sim", "mac")):
                    why += f": {absent}"
        out.append((pair, state, why))
    return out


def broken(set_, lane):
    """Why the lane's build or machine last failed, or "" when it has taken a picture since: another writer's older note of the
    failure can outlive the fix."""
    notes = [set_.manifest.get("lanes", {}).get(name) for name in (lane, f"{lane}@here", f"{lane}@github")]
    said = max((n for n in notes if n), key=lambda n: n.get("time", 0), default=None)
    if not said or any(r.get("file") and lane_of(r.get("shape")) == lane and store.seen_at(r) > said.get("time", 0)
                       for r in set_.manifest["pairs"].values()):
        return ""
    return said["reason"]


def device(shape):
    """What has to be started to show a shape: an iPad for both `iPad` and `iPad sideways`."""
    return shape.split()[0]


def workers(app, set_, lane=None):
    """How many machines to ask for, as `1/3`, `2/3`, `3/3`. GitHub never gives more than half of the Macs it is asked for, so one
    more than the work needs is asked for, and each that comes takes all it can (`share`)."""
    count = sum(len(owed(app, set_, name)) for name in ([lane] if lane else ["sim", "mac"]))
    n = min(LINUX, -(-count // 15)) if lane else min(MACS, 1 + -(-count // 20)) if count else 0
    return [f"{k}/{n}" for k in range(1, n + 1)]


def share(app, set_, lane, worker, tried=(), now=None, used=()):
    """The next screens for one of several workers on one list, so that a worker GitHub never started loses nothing.

    Starting a second simulator on one Mac took 16 minutes, and the first took 3, so each worker stays with its device (`now`,
    the one that is started) while anything is owed there. An iPad simulator does not start at all on a Mac that has already run
    another device (`used`), so a fresh Mac takes the iPad first and a used one leaves it. The last of several workers, which
    starts with the Mac app, takes another device when there is one, so that an iPad that starts nowhere holds nothing else back.
    Workers on one device each take their own part of its list, then the end of another's. The parts are cut from the whole list,
    which is the same for every worker."""
    used = set(used) | ({now} if now else set())
    k, n = (int(x) for x in worker.split("/"))
    every = [p for p in app.pairs if p["shape"] in LANES[lane]]
    left = collections.defaultdict(list)
    for pair in owed(app, set_, lane):
        if (pair["surface"], pair["shape"]) not in tried:
            left[device(pair["shape"])].append(pair)
    if (used and now != "iPad") or (not used and k == n > 1 and len(left) > 1):
        left.pop("iPad", None)
    if not left:
        return []
    kinds = list(dict.fromkeys(device(shape) for shape in LANES[lane] if any(p["shape"] == shape for p in every)))
    first, own = now if used else "iPad", kinds[(k - 1) % len(kinds)]
    kind = next((d for d in (first, own) if left.get(d)), None) or max(left, key=lambda d: len(left[d]))
    line = sorted((p for p in every if device(p["shape"]) == kind), key=lambda p: LANES[lane].index(p["shape"]))
    part = {(p["surface"], p["shape"]): i * n // len(line) + 1 for i, p in enumerate(line)}
    parts = collections.defaultdict(list)
    for pair in left[kind]:
        parts[part[(pair["surface"], pair["shape"])]].append(pair)
    if parts[k]:
        return parts[k][:SHARE]
    return next(parts[other] for other in ((k + step - 1) % n + 1 for step in range(1, n)) if parts[other])[-HELP:]


BENCH_APPLE = ("ios", "ipad", "duo")


def owed(app, set_, lane, only=None, again=False, shape_only=None):
    out = []
    for pair in app.pairs:
        surface, shape = pair["surface"], pair["shape"]
        if shape_only and shape != shape_only:
            continue
        if app.only is not None and (surface, shape) not in app.only:
            continue
        if shape not in LANES[lane] or (only and only.lower() != surface.lower()) or not routes.route(app.config, surface, shape):
            continue
        key = app.key(pair)
        here = not os.environ.get("GITHUB_ACTIONS")
        bench = lane in BENCH_APPLE or here and (lane in android.SHAPES or lane == "mac")      # its own count of tries
        # A real device's picture is better than a simulator's, so the bench takes those again, once.
        real = bench and lane != "mac" and set_.state(surface, shape, key) == "current" and (set_.get(surface, shape) or {}).get("source", "").startswith("GitHub")
        # A real device keeps its own count of tries: what it could not take says nothing about a simulator, and the other way.
        if bench:
            want = (set_.state(surface, shape, key) != "current" or real) and set_.bench_due(surface, shape, key)
            if want or (again and set_.state(surface, shape, key) != "current"):
                out.append(pair)
        elif set_.due(surface, shape, key) or (again and set_.state(surface, shape, key) != "current"):
            out.append(pair)
    return sorted(out, key=lambda p: LANES[lane].index(p["shape"]))        # one device after another: starting one takes minutes


def leaves_ipad(app, set_, lane, tried=()):
    """Say so when a used Mac stops with iPad pictures still owed: they are a fresh Mac's."""
    count = sum(device(p["shape"]) == "iPad" and (p["surface"], p["shape"]) not in tried for p in owed(app, set_, lane))
    if count:
        print(f"left for a fresh Mac  {count} iPad pictures: an iPad simulator does not start on a Mac that has run another device", flush=True)
    return count


def tallied(kept, refused, lane, seconds):
    """A refused picture is work still owed, so the rate counts only the kept ones."""
    return f"{kept} kept, {refused} refused on the {lane} lane, {kept * 3600 / seconds:.0f} kept an hour."


def run(app, lane, *args, **kw):
    """One run at a time takes an app's pictures on a computer; a second one is `away`. See `take_owed`."""
    held = store.locked(f"{app.folder}-run", wait=0)
    try:
        held.__enter__()
    except RuntimeError as err:
        busy = RuntimeError("another run is taking this app's pictures")
        busy.away = True
        raise busy from err
    try:
        return take_owed(app, lane, *args, **kw)
    finally:
        held.__exit__(None, None, None)


def take_owed(app, lane, only=None, again=False, max_minutes=20, make_lane=None, shape_only=None, worker=None, send=None, used=None):
    """Take what is owed. Returns (kept, refused). A `worker` takes its share of it, calls `send` to publish that and read what
    the others published, and goes on until nothing is owed it can take. `used` holds the devices this machine has run, over
    all its lanes."""
    with_pillow()
    if lane not in LANES:
        raise RuntimeError(f"the {lane} lane is not built yet. Built: {', '.join(LANES)}")
    set_ = store.Set(app.folder)
    set_.prune([(p["surface"], p["shape"]) for p in app.pairs])
    used = set() if used is None else used
    todo = share(app, set_, lane, worker, used=used) if worker else owed(app, set_, lane, only, again, shape_only)
    if not todo:
        set_.save()
        if worker and leaves_ipad(app, set_, lane):
            return 0, 0
        print(f"{app.name}: nothing is owed on the {lane} lane.")
        for pair, state, why in standing(app, set_):
            if state == "stale" and pair["shape"] in LANES[lane]:
                print(f"not retaken  {pair['surface']}, {pair['shape']}: {why}")
        return 0, 0
    commit = app.git("rev-parse", "HEAD")
    noted = f"{lane}@{'github' if os.environ.get('GITHUB_ACTIONS') else 'here'}"        # one machine's failures say nothing of the other's
    broke = set_.manifest.get("lanes", {}).get(noted, {})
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
        elif lane in roku.LANES:
            make_lane = roku.LANES[lane]
        elif lane in windows.LANES:
            make_lane = windows.LANES[lane]
        else:
            from shots.lanes import apple
            make_lane = apple.LANES[lane]
    tally, tried = collections.Counter(), set()
    began = time.time()
    try:
        opened = make_lane(app.root, app.config)
        sealed = getattr(opened, "sealed", False)        # before the lane touches a device, installs, or looks
        real = not sealed and getattr(opened, "real", False)
        strangers = real and not getattr(opened, "no_people", "")     # a lane may say why it can show nobody else
        if not sealed and not real:
            held = RuntimeError(verify.NOT_SEALED)
            held.away = True                             # no screen's try is used up, and the lane is not broken
            raise held
        if strangers:
            left = [p for p in todo if verify.shows_others(p["surface"], routes.route(app.config, p["surface"], p["shape"]))
                    or verify.system_sheet(p, app.files)]
            for p in left:
                print(f"left to GitHub's simulators  {p['surface']}, {p['shape']}: it can show other people")
            todo = [p for p in todo if p not in left]
            if not todo:
                set_.save()
                return 0, 0
        sweep()                             # what a killed run left of a device's screen
        taker = opened.__enter__()
        commit = getattr(taker, "commit", None) or commit       # a build's pictures are of its commit, whatever is checked out
    except (RuntimeError, OSError, subprocess.SubprocessError) as err:
        # The machine or the build failed, not a screen: no screen's try is used up, and the lane is counted.
        if getattr(err, "build", False) is True or lane not in (*BENCH_APPLE, "tvos") and not getattr(err, "away", False):
            count = broke.get("count", 0) + 1 if broke.get("commit") == commit else 1
            set_.manifest.setdefault("lanes", {})[noted] = {"count": count, "time": time.time(), "commit": commit,
                                                           "reason": verify.flat(str(err))[:300]}
            set_.save()
        raise
    end = time.time() + max_minutes * 60       # the minutes are for pictures: a build here can take several by itself
    failed = (None, None, None)
    try:
        for name in (lane, noted):
            set_.manifest.get("lanes", {}).pop(name, None)
        print(f"the {lane} lane opened in {time.time() - began:.0f}s")
        takes = getattr(taker, "takes", None)
        if takes:       # only what the device is physically set up for; the rest stays owed, with no try used
            for shape, why in sorted({(p["shape"], takes(p["shape"])) for p in todo if takes(p["shape"])}):
                print(f"owed  {sum(p['shape'] == shape for p in todo)} pictures of {shape}: {why}", flush=True)
            todo = [p for p in todo if not takes(p["shape"])]
        if todo:
            try:
                control(app, taker, todo, lane)
            except Exception:
                if getattr(taker, "spoiled", None):     # noted, so that the next run starts with another screen
                    set_.failed(todo[0]["surface"], todo[0]["shape"], app.key(todo[0]), taker.spoiled, real=True)
                    set_.save()
                raise
        while todo:
            for kind, screens in itertools.groupby(todo, key=lambda p: device(p["shape"])):
                used.add(kind)
                capture(app, set_, taker, list(screens), commit, end, tally)
            tried.update((p["surface"], p["shape"]) for p in todo)
            if time.time() > end:
                print(f"Stopped after {max_minutes} minutes; the rest is still owed.")
                break
            if not worker:
                break
            send()
            set_ = store.Set(app.folder)
            todo = share(app, set_, lane, worker, tried, device(todo[-1]["shape"]), used)
            if not todo:
                leaves_ipad(app, set_, lane, tried)
    except BaseException as err:
        failed = sys.exc_info()     # so that what the lane could not clean up is said beside it, and does not hide it
        err.kept = tally["kept"]    # what was taken before it is still published
        raise
    finally:
        opened.__exit__(*failed)
        spent = getattr(taker, "spent", {})
        if spent:
            print("where the time went: " + ", ".join(f"{what} {s:.0f}s" for what, s in spent.items())
                  + f", of {time.time() - began:.0f}s", flush=True)
    kept, refused = tally["kept"], tally["refused"]
    print(f"{app.name}: {tallied(kept, refused, lane, time.time() - began)}", flush=True)
    return kept, refused


TROUBLE = (RuntimeError, TimeoutError, ValueError, subprocess.SubprocessError)


# Refusals of a frame that still showed the screen asked for (its words were on it): on the owner's phone the frame is deleted
# and the run goes on. Any other refusal means it may not be ours, and the run ends.
OURS = ("it shows a name that is not", "same as ", "error on screen", "blank")


class Worn(RuntimeError):
    """This device takes no more pictures in this run."""
    stuck = over = True


def surface_of(pair):
    return f"{pair['surface']} | {pair['shape']}"


def unopened(err):
    return f"it did not open: {verify.flat(str(err))[:120]}"


def proved(set_, surface):
    """The words this screen's other pictures prove are the app's. A simulator had nobody's own data to show. A real device's
    covered picture holds only what stood where the system cannot draw, or was proved there, and the line that lies where a
    banner comes on one device lies lower on another."""
    return "\n".join(r["words"] for r in set_.manifest["pairs"].values() if r["surface"] == surface and r.get("words") and r.get("file")
                     and (r.get("screened") == verify.COVERED or not verify.real_device(r.get("source") or "")))


def capture(app, set_, taker, todo, commit, end, tally):
    """Take the screens of one device. A lane that can `snap` photographs each as soon as it is still, and the words are read
    while the next one opens. One that is not right yet is taken a second time by `take`, which waits for its words. Both looks
    are judged alike, so the quick one keeps nothing the patient one would refuse."""
    from PIL import Image
    private, public, never = verify.private_words(), app.public(), app.config.get("never_says", [])
    public += "\n" + getattr(taker, "public", "")            # what else of the app's own committed words a lane's pictures may show
    bench = not getattr(taker, "sealed", False) and getattr(taker, "real", False)
    strangers = bench and not getattr(taker, "no_people", "")
    route = lambda pair: routes.route(app.config, pair["surface"], pair["shape"])
    lane = {"alone": getattr(taker, "alone", False), "invented": getattr(taker, "invented", False)}
    looked, doubted = [], []        # (when, pair, what was read) of each frame; the screens with a line a banner could be

    def judged(pair, picture, words, errors):
        surface, shape = pair["surface"], pair["shape"]
        alike = lambda name: (routes.route(app.config, name, shape) or {}).get("same_as") or name
        others = [(r["surface"], r.get("hash"), r.get("words")) for r in set_.manifest["pairs"].values()
                  if r["shape"] == shape and r["surface"] != surface and r.get("file") and alike(r["surface"]) != alike(surface)]
        reason = verify.judge(picture, words, shape=shape, expect=route(pair)["expect"], never_says=never, private=private,
                              public=public, others=others, errors=errors)
        # A picture of a system prompt is never kept, and never set aside to look at.
        if bench and not reason and verify.KEYBOARD.search(words):      # it offers the owner's own words, and floats too
            reason = "a keyboard is on the screen"
        if bench and (verify.DIALOG.search(words) or getattr(taker, "dialog", False)):
            reason, taker.dialog = "a system dialog is on the screen", True
            seen = Path(picture)
            seen.unlink(missing_ok=True)
        elif not reason and strangers:
            reason = verify.stranger(words, public)
            if reason == verify.UNNAMED and hasattr(taker, "read"):        # covered before it is stored, not refused
                reason = None
        if reason and bench:        # a real screen's words can name what is in the house, so they are not printed either
            reason = verify.publishable(reason)
        if reason == "private" or (reason and strangers):       # nothing refused from a real device is set aside to look at
            Path(picture).unlink(missing_ok=True)
        return reason

    def refuse(pair, reason, picture, took):
        surface, shape = pair["surface"], pair["shape"]
        set_.failed(surface, shape, app.key(pair), reason, real=bench)
        kept_aside = os.environ.get("SHOTS_REFUSED")        # to look at why; never published
        if kept_aside and reason != "private" and picture and Path(picture).is_file():
            Path(kept_aside).mkdir(parents=True, exist_ok=True)
            shutil.copyfile(picture, Path(kept_aside) / re.sub(r"[^\w.-]+", "_", f"{surface}--{shape}.png"))
        tally["refused"] += 1
        print(f"refused  {surface} | {shape}: {reason} [{took:.0f}s]", flush=True)
        set_.save()

    def keep(pair, picture, words, moving, took, drawn=None):
        surface, shape, key = pair["surface"], pair["shape"], app.key(pair)
        covered = None
        if not Path(picture).is_file():         # a lane that stopped deleted every frame it had: the screen stays owed
            print(f"left     {surface} | {shape}: its picture was deleted when the device was left", flush=True)
            return
        if bench and not getattr(taker, "unseen", False) and hasattr(taker, "read"):
            try:        # what is not surely the app's is painted over, and the covered picture is what is kept and judged
                with Image.open(picture) as im:
                    size = im.size
                own = public + "\n" + proved(set_, surface)
                if drawn is None and lane["invented"] and any(b[4] != "strip" for b in cover.find(words, size, shape, own, **lane)):
                    aside = Path(picture).with_name(f"doubted-{len(doubted)}.png")      # looked at again after the others
                    shutil.copyfile(picture, aside)
                    Path(picture).unlink()
                    doubted.append((time.time(), pair, aside, words, moving, took))
                    return
                picture, words, covered = cover.apply(picture, taker.read, shape, own, private, route(pair)["expect"], drawn=drawn or (), **lane)
            except cover.Unsafe as err:
                return refuse(pair, str(err), None, took)
        with Image.open(picture) as im:
            size = im.size
            webp = Path(picture).with_suffix(".webp")
            im.convert("RGB").save(webp, "WEBP", quality=88)
        old = set_.get(surface, shape)
        # The old file stays only when not one part of the picture changed. A new tile color and a symbol are under half a percent
        # of it, and a share that large once kept the old pixels under the new code's key (CentMemo, January 1, 2027).
        screened = None
        if bench and not getattr(taker, "unseen", False):
            screened = verify.COVERED if covered else verify.SCREENING
        same = set_.intact(old) and verify.same(app.folder / old["file"], webp) == 1.0 and old.get("words") == verify.flat(words)
        if not (same and set_.moved(surface, shape, key, commit, screened=screened, covered=covered)):
            set_.keep(surface, shape, webp, key=key, commit=commit, source=taker.source + (", still moving" if moving else ""),
                      build=getattr(taker, "build", "web:local"), size=size, words=verify.flat(words), hashed=verify.twin_hash(picture),
                      screened=screened, covered=covered)
        tally["kept"] += 1
        print(f"kept     {surface} | {shape} [{took:.0f}s]", flush=True)
        set_.save()

    def look(pair):
        """(picture, words, moving) of this screen opened anew, or RuntimeError when it is not the screen."""
        picture, words, errors, moving = taker.take(pair["surface"], route(pair)["how"], pair["shape"], route(pair)["expect"])
        looked.append((time.time(), pair, words))
        reason = judged(pair, picture, words, errors)
        if reason:
            raise RuntimeError(reason)
        return picture, words, moving

    def another(pair):
        """A screen to open between two looks at this one: one this device has shown before, and never one that can show others."""
        alike = lambda name: (routes.route(app.config, name, pair["shape"]) or {}).get("same_as") or name
        can = [p for p in app.pairs if p["shape"] == pair["shape"] and alike(p["surface"]) != alike(pair["surface"]) and route(p)
               and not verify.shows_others(p["surface"], route(p)) and not verify.system_sheet(p, app.files)
               and verify.real_device((set_.get(p["surface"], p["shape"]) or {}).get("source") or "")]
        return can[0] if can else None

    def settle(when, pair, aside, words, moving, took, again):
        """Who drew the lines that stand where a banner comes: what leaves and returns with the screen is the app's. When that
        cannot be seen, they are covered."""
        began, drawn, worn = time.time(), [], None
        others = lambda: [said for at, p, said in looked if at > when and p["shape"] == pair["shape"] and p["surface"] != pair["surface"]]
        try:
            if again and time.time() < end:
                if not others() and (other := another(pair)):
                    Path(look(other)[0]).unlink(missing_ok=True)
                if others():
                    second = look(pair)
                    Path(second[0]).unlink(missing_ok=True)
                    time.sleep(cover.LASTS)
                    third = look(pair)
                    drawn = cover.drawn([words, second[1], third[1]], others())
                    Path(third[0]).replace(aside)
                    words, moving = third[1], third[2]
        except TROUBLE as err:
            worn = err if getattr(err, "over", False) else None
        keep(pair, aside, words, moving, took + time.time() - began, drawn)
        if worn:
            raise worn

    def settled(again=True):
        """The screens set aside are kept, looked at again while the device allows it."""
        while doubted:
            try:
                settle(*doubted.pop(0), again)
            except TROUBLE:
                settled(False)
                raise

    patient, over = list(todo), None
    personal = getattr(taker, "personal", False)        # the owner's phone: one patient look, and stop at the first doubt
    quick = hasattr(taker, "snap") and not personal
    if quick:
        patient, waiting = [], collections.deque()

        def answer():
            pair, picture, moving, words, took, at = waiting.popleft()
            try:
                looked.append((at, pair, words.result()))
                reason = judged(pair, picture, words.result(), [])
            except TROUBLE as err:
                reason = unopened(err)
            if reason == "private":
                refuse(pair, reason, None, took)
            elif reason or moving:
                patient.append(pair)
            else:
                keep(pair, picture, words.result(), moving, took)
            for left in (picture, Path(picture).with_suffix(".webp")):
                Path(left).unlink(missing_ok=True)

        with concurrent.futures.ThreadPoolExecutor(1) as reader:
            for pair in todo:
                if time.time() > end:
                    break
                started = time.time()
                try:
                    picture, moving = taker.snap(pair["surface"], route(pair)["how"], pair["shape"])
                except TROUBLE as err:
                    if getattr(err, "over", False):
                        over = err          # what was photographed before is still judged
                        break
                    patient.append(pair)
                    continue
                waiting.append((pair, picture, moving, reader.submit(taker.read, picture), time.time() - started, time.time()))
                while waiting and (len(waiting) > 3 or waiting[0][3].done()):
                    answer()
            while waiting:
                answer()
        if over:
            settled(False)
            raise over
    try:
        for pair in patient:
            if time.time() > end:
                break
            found, started = route(pair), time.time()
            stuck = False
            for _ in range(1 if quick or personal else 2):         # two looks at each screen, whichever way the first was
                picture = None
                try:
                    picture, words, errors, moving = taker.take(pair["surface"], found["how"], pair["shape"], found["expect"])
                    looked.append((time.time(), pair, words))
                    reason = judged(pair, picture, words, errors)
                except TROUBLE as err:
                    if getattr(err, "over", False):
                        raise
                    picture, reason, stuck = None, unopened(err), getattr(err, "stuck", False)
                if not reason or reason == "private":
                    break
            if personal and reason:
                if picture:
                    Path(picture).unlink(missing_ok=True)
                refuse(pair, reason, None, time.time() - started)
                if not reason.startswith(OURS):
                    raise Worn(f"the Duo is left alone from here: {reason}")
                continue
            if stuck:
                print(f"left     {surface_of(pair)}: {reason}", flush=True)
            elif reason:
                refuse(pair, reason, picture, time.time() - started)
            else:
                keep(pair, picture, words, moving, time.time() - started)
    except TROUBLE:
        settled(False)
        raise
    settled()


def work(app, worker, max_minutes, only=None):
    """One GitHub machine's part of a lane. With none named, a Mac's part of the simulator and Mac pictures: the last of
    several workers starts with the Mac app, and the others end with it."""
    k, n = (int(x) for x in worker.split("/"))
    end, total, wrong, used = time.time() + max_minutes * 60, collections.Counter(), [], set()

    def send():
        try:
            publish(app)
        except store.Refused:
            raise
        except RuntimeError as err:         # nothing kept yet, or the others are publishing: read theirs, and publish later
            print(f"not published now: {err}")
            store.pull(app.folder, app.url)

    for lane in [only] if only else ["mac", "sim"] if k == n > 1 else ["sim", "mac"]:
        store.pull(app.folder, app.url)
        try:
            kept, refused = run(app, lane, max_minutes=max(1, (end - time.time()) / 60), worker=worker, send=send, used=used)
            total.update(kept=kept, refused=refused)
        except (RuntimeError, OSError, subprocess.SubprocessError) as err:
            if not getattr(err, "over", False):         # a worn-out machine is GitHub's, and what it left is still owed
                wrong.append(f"{lane}: {err}")
            print(f"the {lane} lane stopped: {err}", flush=True)
        if time.time() > end - 60:
            break
    return total["kept"], total["refused"], wrong


def control(app, taker, todo, lane):
    """One screen, asked for with other screens' words, must be refused. When every one of them accepts it, the run cannot tell
    screens apart. One that accepts it proves nothing: a sheet shows the screen it lies on. A screen that will not open says
    nothing of the others, so the next is asked, up to three; it is still tried, and refused, in its turn."""
    failed, screens = None, {}
    for pair in todo:
        screens.setdefault(pair["surface"], pair)
    for first in list(screens.values())[:3]:
        try:
            return told_apart(app, taker, first, lane)
        except Alike:
            raise
        except TROUBLE as err:
            if getattr(err, "over", False):
                raise
            failed = err
    raise failed


class Alike(RuntimeError):
    """A picture was accepted with every other screen's words."""


def told_apart(app, taker, first, lane):
    found = routes.route(app.config, first["surface"], first["shape"])
    others = []
    for pair in app.pairs:
        theirs = routes.route(app.config, pair["surface"], pair["shape"])
        if theirs and pair["shape"] in LANES[lane] and pair["surface"] != first["surface"] and theirs["expect"] != found["expect"] \
                and pair["surface"] != found["same_as"] and theirs["same_as"] != (found["same_as"] or first["surface"]):
            others.append(theirs["expect"])
    if not others:
        return
    while True:
        try:
            picture, words, errors, _ = taker.take(first["surface"], found["how"], first["shape"], found["expect"])
            break
        except TROUBLE as err:                  # a simulator that stopped answering is replaced; the lane says when it has had enough
            if getattr(err, "over", False) or not getattr(err, "stuck", False):
                raise
    if all(not verify.judge(picture, words, shape=first["shape"], expect=other, errors=errors) for other in dict.fromkeys(others)):
        raise Alike(f"the control failed: {first['surface']} was accepted with every other screen's `expect` (/{others[0]}/). "
                    "Nothing was kept. Make each `expect` name something only its own screen says")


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
            out += [f"{row['shape']}, {store.day(row['time'])}{said}", "",
                    f'<img src="{row["file"]}" width="{width}" alt="{surface}, {row["shape"]}">', ""]
    (set_.folder / "README.md").write_text("\n".join(out))


def came(app, asked, said):
    """How the Mac jobs went. Each that ran to its end left a file that says `success` or `failure`. One that left none was never
    given a machine, or lost it: nothing is wrong with the app, so the run stays green, and the pictures still owed say why."""
    files = sorted(p for p in Path(said).rglob("*") if p.is_file()) if said else []
    failed = [p.name for p in files if p.read_text().strip() == "failure"]
    ended = [p for p in files if p.read_text().strip() in ("success", "failure")]
    absent = max(0, asked - len(ended))
    set_ = store.Set(app.folder)
    reason = f"GitHub gave no Mac to {absent} of {asked} jobs, or took it back" if absent else ""
    if reason != set_.manifest.get("absent", {}).get("reason", ""):
        set_.manifest["absent"] = {"time": time.time(), "reason": reason}
        set_.save()
        try:
            publish(app)
        except (RuntimeError, OSError, subprocess.SubprocessError) as err:      # the note is lost, and the run is not at fault
            print(f"::warning title=The reason was not published::{verify.flat(str(err))[:300]}")
    if absent:
        print(f"::notice title=Pictures left as they were::{reason}. What they would have taken is still owed, and the next run asks again.")
    for name in failed:
        print(f"::error title=A Mac job failed::{name} got its machine and failed. Its own log says why.")
    if not absent and not failed:
        print(f"All {asked} Mac jobs came and ended well.")
    return 1 if failed else 0


def still_missing(app, lane=None):
    """Say which of the screens asked for (`app.only`) still have no picture of this code, and why: a branch's run may end
    before all are taken, and somebody has to know whether running it again will help."""
    set_ = store.Set(app.folder)
    asked = [(pair, state, why) for pair, state, why in standing(app, set_)
             if (app.only is None or (pair["surface"], pair["shape"]) in app.only)
             and (not lane or pair["shape"] in LANES[lane]) and routes.route(app.config, pair["surface"], pair["shape"])]
    missing = [(pair, why) for pair, state, why in asked if state != "current"]
    said = f"{len(missing)} of {len(asked)} pictures asked for are still missing."
    print(said)
    for pair, why in missing:
        print(f"missing  {surface_of(pair)}: {why}")
    if missing:
        spent = sum(((set_.get(p["surface"], p["shape"]) or {}).get("try") or {}).get("count", 0) >= store.TRIES
                    and set_.get(p["surface"], p["shape"])["try"]["key"] == app.key(p) for p, _ in missing)
        then = ("Another run takes none of them: each failed all its tries." if spent == len(missing) else
                "Run the workflow again on this branch to take them; what is here is kept.")
        print(f"::warning title=Pictures still missing::{said} {then}")
    summary = os.environ.get("GITHUB_STEP_SUMMARY")
    if summary:
        with open(summary, "a", encoding="utf-8") as out:
            out.write(said + "\n\n" + "".join(f"- {surface_of(p).replace(' | ', ', ')}: {why}\n" for p, why in missing))
    return len(missing)


def looked(app, surface, shape):
    """Somebody looked at a television's picture and it shows only the app. Nothing else publishes it."""
    with store.locked(app.folder):
        set_ = store.Set(app.folder)
        row = set_.get(surface, shape or "Apple TV")
        if not set_.intact(row):
            raise RuntimeError(f"there is no picture of {surface} to have looked at")
        row["screened"] = verify.SCREENING
        set_.save()


def rescreen(app, read):
    """Cover the real devices' pictures stored before they were covered, with no device: each is covered and read again, and
    one that cannot be made safe is dropped. -> (covered, dropped)"""
    with_pillow()
    from PIL import Image
    private, public = verify.private_words(), app.public()
    done = dropped = 0
    with store.locked(app.folder), tempfile.TemporaryDirectory(prefix="shots-run-") as temp:
        set_ = store.Set(app.folder)
        # Those with the smallest place for a banner first: what they prove, the others need.
        for name in sorted(set_.manifest["pairs"], key=lambda n: cover.BANNER.get(n.rpartition("|")[2], (0, 0))[1]):
            row = set_.manifest["pairs"][name]          # a save gives new row objects, so each is looked up
            if not (row.get("file") and row.get("screened") != verify.COVERED and verify.real_device(row.get("source") or "")
                    and row["shape"] not in ("Apple TV", "Android TV") and not row["source"].startswith("Windows")):
                continue
            stored, frame = app.folder / row["file"], Path(temp) / "frame.png"
            with Image.open(stored) as image:
                image.convert("RGB").save(frame)
            alone = row["shape"] == "Mac" or row["shape"] == "Roku"
            # What the lane proved of the build before it took this. Nothing can be looked at again, so what a banner could be is covered.
            kind = routes.platform(row["shape"])
            said = app.config["app"].get(kind, {})
            invented = kind == "apple" or bool(said.get("no_people") if kind == "roku" else kind == "android" and said.get("never_built"))
            try:
                picture, words, covered = cover.apply(frame, read, row["shape"], public + "\n" + proved(set_, row["surface"]), private,
                                                      alone=alone, invented=invented)
            except cover.Unsafe as err:
                print(f"dropped  {row['surface']}, {row['shape']}: {err}")
                stored.unlink(missing_ok=True)
                row.pop("file")
                dropped += 1
            else:
                with Image.open(picture) as image:
                    image.save(stored, "WEBP", quality=88)
                picture.unlink()
                row.update(screened=verify.COVERED, words=verify.flat(words), sha=store.digest(stored),
                           covered={**covered, "sha": store.digest(stored)}, checked=time.time())
                done += 1
            set_.save()
    return done, dropped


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


# What can be on this desk, and what an app must ship for a lane to be worth opening.
HERE_LANES = (("ios", "apple"), ("ipad", "apple"), ("duo", "apple"), ("mac", "apple"), ("tvos", "apple"),
              ("android", "android"), ("androidtv", "android"), ("roku", "roku"))
ATTACHED = {"ios": "iphone", "ipad": "ipad", "duo": "duo", "tvos": "atv"}


def apple_away(names):
    """{bench name: why it cannot be had} for the Apple devices asked about, from `devicectl list devices`."""
    rows = benchrow.rows()
    with tempfile.TemporaryDirectory() as temp:
        said = Path(temp) / "devices.json"
        subprocess.run(["xcrun", "devicectl", "list", "devices", "-j", str(said)], capture_output=True, timeout=60)
        found = json.loads(said.read_text())["result"]["devices"] if said.is_file() else []
    return reachable(names, rows, found)


def reachable(names, rows, found):
    up = {d.get("hardwareProperties", {}).get("udid") for d in found
          if d.get("connectionProperties", {}).get("tunnelState") != "unavailable"}
    out = {}
    for name in names:
        if name not in rows:
            out[name] = "it is not on this Mac's bench"
        elif rows[name].get("udid") not in up:
            out[name] = "it is away (devicectl does not reach it)"
    return out


def devices(app, max_minutes=20, lanes=None, make_lane=None, away=None, send=True):
    """Take everything owed on every device here. A lane that cannot be had is skipped with its reason. The Duo is the
    owner's own phone, so it is taken only when named (`--lane duo`). -> {lane: "done|away|failed|unsafe: what happened"}.
    `unsafe` is something of ours left running or installed, or a device not put back."""
    set_ = store.Set(app.folder)
    wanted = [lane for lane, needs in HERE_LANES if (lane != "duo" if lanes is None else lane in lanes)
              and needs in app.config.get("app", {}) and owed(app, set_, lane)]
    names = {ATTACHED[lane] for lane in wanted if lane in ATTACHED}
    if away is None:
        try:
            away = apple_away(names) if names else {}
        except (RuntimeError, ValueError, OSError, subprocess.SubprocessError) as err:
            away = {name: f"devicectl did not answer: {verify.flat(str(err))[:200]}" for name in names}
    said, kept_all = {}, 0
    for lane in wanted:
        gone = away.get(ATTACHED.get(lane))
        if gone:
            said[lane] = f"away: {gone}"
        else:
            try:
                kept, refused = run(app, lane, max_minutes=max_minutes, make_lane=make_lane and make_lane(lane))
                kept_all += kept
                left = len(owed(app, store.Set(app.folder), lane))
                said[lane] = f"done: {kept} kept, {refused} refused, {left} still owed"
            except Exception as err:        # whatever one device did, the others are still taken
                kept_all += getattr(err, "kept", 0)
                how = "unsafe" if getattr(err, "unsafe", False) else "away" if getattr(err, "away", False) else "failed"
                said[lane] = f"{how}: {verify.flat(str(err))[:300]}"
        print(f"== {lane}: {said[lane]}", flush=True)
    unsafe = [f"{lane}: {line}".upper() for lane, line in said.items() if line.startswith("unsafe")]
    for line in unsafe:
        print(line)
    for lane, line in said.items():
        print(f"{lane:10} {line}")
    if not wanted:
        print(f"{app.name}: nothing is owed on any device here.")
    if send and kept_all:
        # Nothing is published from a branch: only code the default branch holds.
        head, default = app.git("rev-parse", "HEAD"), app.git("ls-remote", "origin", "HEAD").split()
        app.git("fetch", "-q", "origin", "HEAD")
        if default and subprocess.run(["git", "-C", str(app.root), "merge-base", "--is-ancestor", head, default[0]],
                                      capture_output=True, timeout=60).returncode == 0:
            publish(app)
        else:
            print("Not published: this checkout is ahead of the default branch.")
    for line in (f"{lane}: {line}".upper() for lane, line in said.items() if line.startswith("unsafe")):
        print(line, flush=True)
    return said


def exit_code(said):
    """3 when something is left on a device, 1 when a lane failed, 0 when every lane is done or away."""
    how = {line.partition(":")[0] for line in said.values()}
    return 3 if "unsafe" in how else 1 if "failed" in how else 0


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("command", choices=["setup", "check", "plan", "due", "build", "run", "work", "workers", "came", "before", "status", "sheet", "pull",
                                             "publish", "bench", "devices", "kinds", "add", "looked", "left", "lend",
                                             "mac-approve", "tidy", "rescreen"])
    parser.add_argument("screen", nargs="?")
    parser.add_argument("--root", default=".")
    parser.add_argument("--lane")
    parser.add_argument("--only")
    parser.add_argument("--shape", help="run: one device's pictures")
    parser.add_argument("--worker", help="work: `2/3` is the second of three")
    parser.add_argument("--asked", type=int, default=0, help="came: how many Mac jobs were asked for")
    parser.add_argument("--said", help="came: the folder of what each of them left")
    parser.add_argument("--base")
    parser.add_argument("--since", help="run, due, kinds: only the screens changed since this branch left REF")
    parser.add_argument("--kind", help="run, due: the pictures of iPhone, iPad, Duo, or Mac alone")
    parser.add_argument("--from", dest="folders", action="append", default=[], help="add: a downloaded artifact's folder")
    parser.add_argument("--max-minutes", type=float, default=20)
    parser.add_argument("--again", action="store_true", help="take what is owed whether or not it is waiting")
    parser.add_argument("--json", action="store_true")
    parser.add_argument("--why", action="store_true")
    parser.add_argument("--install", action="store_true", help="bench: start it every 30 minutes by itself")
    parser.add_argument("--uninstall", action="store_true", help="bench: stop starting it")
    parser.add_argument("--minutes", type=int, help="lend: how long (60); mac-approve: how long to wait for the click (10)")
    parser.add_argument("--end", action="store_true", help="lend: take the loan back")
    a = parser.parse_args(argv)
    try:
        if a.command == "setup":
            setup()
            return 0
        if a.command == "tidy":
            from shots.lanes import apple
            said, remain = apple.tidy()
            print("\n".join(said))
            return 1 if remain else 0
        if a.command == "lend":
            if a.end:
                lent.end(a.screen)
                print(f"The loan of the {a.screen} is over.")
            else:
                until = lent.give(a.screen, a.minutes or 60)
                print(f"The {a.screen} is lent until {time.strftime('%I:%M %p', time.localtime(until)).lstrip('0')}. `--end` takes it back.")
            return 0
        if a.command == "bench":
            from shots import benchjob
            return benchjob.main(a.install, a.uninstall, sys.modules[__name__])
        app = App(a.root)
        if a.since:
            app.only = changed_since(app, a.since)
        if a.kind:
            app.only = {(p["surface"], p["shape"]) for p in app.pairs if device(p["shape"]) == a.kind
                        and (app.only is None or (p["surface"], p["shape"]) in app.only)}
        if a.command == "mac-approve":
            from shots.lanes import apple
            return 0 if apple.MacLane(app.root, app.config).approve(a.minutes or 10) else 1
        if a.command == "rescreen":
            from shots.lanes import apple
            with tempfile.TemporaryDirectory(prefix="shots-run-") as temp:
                reader = apple.reader(Path(temp))
                try:
                    done, dropped = rescreen(app, reader)
                finally:
                    reader.stop()
            print(f"{app.name}: {done} pictures covered, {dropped} dropped. `publish` sends them.")
            return 0
        if a.command == "devices":
            return exit_code(devices(app, a.max_minutes, lanes=a.lane.split(",") if a.lane else None))
        if a.command == "kinds":
            if not a.since:
                raise RuntimeError("name the base with --since REF")
            print(json.dumps(kinds(app), separators=(",", ":")))
            return 0
        if a.command == "left":
            if not a.since:
                raise RuntimeError("name the base with --since REF")
            still_missing(app, a.lane)
            return 0
        if a.command == "add":
            print(f"{add(app, a.folders)} pictures added to {app.folder}.")
            return 0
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
                needs = "windows" if a.lane in windows.SHAPES else "android" if a.lane in android.SHAPES else "roku" if a.lane in roku.SHAPES else "apple"
                print(len(owed(app, store.Set(app.folder), a.lane, a.only, a.again)) if needs in app.config.get("app", {}) or a.lane == "web" else 0)
                return 0
            if a.lane in windows.SHAPES:
                made = windows.build(app.root, app.config)
                windows.proven(made, app.config)
            elif a.lane in android.SHAPES:
                made = android.build(app.root, app.config)
                android.proven(made, app.config)
            else:
                from shots.lanes import apple
                made = apple.build(app.root, app.config, a.lane)
                apple.proven(made, app.config)
            print(made)
            return 0
        if a.command == "run":
            kept, refused = run(app, a.lane or "web", a.only, a.again, a.max_minutes, shape_only=a.shape)
            if not kept and refused >= 3:       # the browser started and made no picture at all: the engine or the app is broken
                return 1
        elif a.command == "before":
            earlier(app, a.base or "origin/HEAD", a.max_minutes)
        elif a.command == "work":
            kept, refused, wrong = work(app, a.worker or "1/1", a.max_minutes, a.lane)
            if wrong or (not kept and refused >= 3):
                raise RuntimeError("; ".join(wrong) or "no screen was kept")
        elif a.command == "workers":
            needs = "android" if a.lane in android.SHAPES else "apple"
            print(json.dumps(workers(app, store.Set(app.folder), a.lane) if needs in app.config.get("app", {}) else [], separators=(",", ":")))
        elif a.command == "came":
            return came(app, a.asked, a.said)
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
        elif a.command == "looked":
            looked(app, a.screen, a.shape)
        elif a.command == "publish":
            publish(app)
        return 0
    except store.Refused as err:
        print(f"shots: {err}", file=sys.stderr)
        return 1
    except (RuntimeError, ValueError, OSError, subprocess.SubprocessError) as err:
        print(f"shots: {err}", file=sys.stderr)
        return 3 if getattr(err, "unsafe", False) else 1


def stop(signum, frame):
    """A run that is told to stop still cleans up its devices: a second signal must not cut that short."""
    import signal
    for name in ("SIGINT", "SIGTERM", "SIGHUP"):
        if hasattr(signal, name):
            signal.signal(getattr(signal, name), signal.SIG_IGN)
    sys.exit(128 + signum)


if __name__ == "__main__":
    import signal
    for name in ("SIGINT", "SIGTERM", "SIGHUP"):
        if hasattr(signal, name):
            signal.signal(getattr(signal, name), stop)
    sys.exit(main())
