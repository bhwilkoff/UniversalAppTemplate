"""shots.py: every screen has a route, a wrong picture is refused, a good one is never lost, and only the screens branch is pushed."""
import io
import contextlib
import json
import os
import plistlib
import re
import shutil
import subprocess
import sys
import tempfile
import time
import unittest
from datetime import datetime
from pathlib import Path
from unittest import mock

from helpers import PLUGIN, Case
from test_shots_roku import commit

sys.path.insert(0, str(PLUGIN / "scripts"))
sys.path.insert(0, str(PLUGIN / "scripts" / "mac"))
import roster  # noqa: E402
import shots as command  # noqa: E402,F401  the package
from shots import benchjob, routes, store, verify  # noqa: E402
from shots.lanes import android  # noqa: E402
from shots.lanes import apple  # noqa: E402
import importlib.util  # noqa: E402

spec = importlib.util.spec_from_file_location("shots_cli", PLUGIN / "scripts" / "shots.py")
cli = importlib.util.module_from_spec(spec)
spec.loader.exec_module(cli)
try:
    from PIL import Image, ImageDraw
except ImportError:
    Image = None

SITE = {"index.html": "<body><section id=\"view-home\"><h1>Your week</h1></section>\n<section id=\"view-about\" hidden><h1>Why this exists</h1></section></body>",
        "js/app.js": "function render() { }\n"}
CONFIG = {"version": 1, "fixture": {"version": 1}, "routes": {
    "view home": {"web": {"open": "/"}, "expect": "Your week"},
    "view about": {"web": {"open": "/#/about"}, "expect": "Why this exists"}}}


def picture(path, words, size=(750, 1624)):
    im = Image.new("RGB", size, "white")
    draw = ImageDraw.Draw(im)
    for i, ch in enumerate(words):
        draw.rectangle([20, 20 + i * 24, 40 + ord(ch) * 3, 34 + i * 24], fill="black")
    im.save(path)
    return Path(path)


def says_gone(*args, **kw):
    """A `devicectl` that removes what it is asked to, and then says the app is not there."""
    if "-j" in args:
        Path(args[args.index("-j") + 1]).write_text(json.dumps({"result": {"apps": []}}))
    return mock.Mock(returncode=0)


class Check(unittest.TestCase):
    # MEASURES (function): a new screen cannot arrive without a way to reach it
    # IF RED (2): hold the merge; a screen nothing can open reads as covered
    # SEEN RED: fleet-plugin/scripts/shots/routes.py: `if found is None and gap is None:` -> `if False:`
    def test_a_screen_with_no_route_fails(self):
        pairs = roster.survey({**SITE, "index.html": SITE["index.html"].replace("</body>", "<section id=\"view-new\"></section></body>")})
        self.assertEqual([w for w in routes.check(CONFIG, pairs) if "view new" in w],
                         ["view new has no route on web, and is in neither `cannot` nor `owed`"])
        self.assertEqual(routes.check({**CONFIG, "owed": ["view new"]}, pairs), [])
        self.assertEqual(routes.check(CONFIG, roster.survey(SITE)), [])

    # MEASURES (function): a screen routed on one platform and still owed on another is narrowed in `owed`, not counted as new
    # IF RED (2): an app cannot route its screens one platform at a time, because the check refuses the pull request
    # SEEN RED: fleet-plugin/scripts/shots/routes.py: `if n.partition(":")[2] not in before}` -> `}`
    # RUN: python3 -m unittest discover -s fleet-plugin/tests -p test_shots.py -k test_narrowing_a_screen
    def test_narrowing_a_screen_to_one_platform_adds_nothing_owed(self):
        self.assertEqual(routes.grown(["android:Sheet"], ["Sheet"], {"Sheet"}, set), [])
        self.assertEqual(routes.grown(["android:Other"], ["Sheet"], {"Sheet", "Other"}, set), ["android:Other"])

    # MEASURES (function): a screen the reader now names otherwise is not counted as one more screen with no route, and a new one is
    # IF RED (2): hold the merge; a renamed screen would stop an app's work, or a new one would arrive with no way to reach it
    # SEEN RED: fleet-plugin/scripts/shots/routes.py: `and added <= then():` -> `and False:`
    # RUN: python3 -m unittest discover -s fleet-plugin/tests -p test_shots.py -k test_a_renamed_screen
    def test_a_renamed_screen_is_not_a_new_one_owed(self):
        self.assertEqual(routes.grown(["dialog share", "b"], ["dialog helper", "b"], {"dialog share", "b"}, lambda: {"dialog share", "b"}), [])
        self.assertEqual(routes.grown(["b", "view new"], ["b"], {"b", "view new"}, lambda: {"b"}), ["view new"])
        self.assertEqual(routes.grown(["view new"], ["dialog helper"], {"view new"}, lambda: {"dialog share"}), ["view new"])


    # MEASURES (function): a route that could accept any picture, or that names no screen, is refused
    # IF RED (2): hold the merge; a wrong screen would be kept as the right one
    # SEEN RED: fleet-plugin/scripts/shots/routes.py: `if bare not in surfaces:` -> `if False:`
    def test_a_route_without_words_to_expect_or_for_a_screen_that_is_gone_fails(self):
        config = {**CONFIG, "routes": {**CONFIG["routes"], "view home": {"web": {"open": "/"}}}, "owed": ["GoneScreen"]}
        said = routes.check(config, roster.survey(SITE))
        self.assertIn("the route of view home on web has no `expect`", said)
        self.assertIn("GoneScreen is not a screen the code opens", said)

    # MEASURES (function): code only a capture build has puts nothing on the list of screens
    # IF RED (2): hold the merge; every app's count would be wrong
    # SEEN RED: fleet-plugin/scripts/roster.py: `|\bSHOTS\b` -> `|\bNOTHING\b`
    def test_the_gallery_adds_no_screen(self):
        app = {"project.yml": "targets:\n  A:\n    platform: iOS\n", "A.swift": "@main struct A: App { var body: some Scene { WindowGroup { Root() } } }\nstruct Root: View { var body: some View { VStack {\n#if SHOTS\nShotsRoot()\n#endif\nText(\"Hi\") } } }\n"}
        gallery = ("#if SHOTS\nstruct ShotsRoot: View { var body: some View { Text(\"x\").sheet(isPresented: $a) { SecretSheet() } } }\n"
                   "struct SecretSheet: View { var body: some View { Text(\"y\") } }\n#endif\n")
        before = {(p["surface"], p["shape"]) for p in roster.survey(app)}
        after = {(p["surface"], p["shape"]) for p in roster.survey({**app, "Shots/Gallery.swift": gallery})}
        self.assertEqual(before, after)


@unittest.skipUnless(Image, "Pillow is not installed")
class Judge(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.tmp = Path(tmp.name)

    def judge(self, words, **more):
        args = {"shape": "web, 375 wide", "expect": "Why this exists", **more}
        return verify.judge(picture(self.tmp / "p.png", words), words, **args)

    # MEASURES (function): a door that does nothing and shows Home is not kept as About
    # IF RED (3): stop; the set would show the wrong screens as current
    # SEEN RED: fleet-plugin/scripts/shots/verify.py: `if not re.search(expect, words, re.I):` -> `if not words:`
    def test_home_given_for_about_is_refused(self):
        self.assertEqual(self.judge("Your week of memos"), "wrong screen, it says: Your week of memos")
        self.assertIsNone(self.judge("Why this exists"))

    # MEASURES (function): a broken, empty, misshapen, or private picture never enters the set
    # IF RED (3): stop; a private word would be published
    # SEEN RED: fleet-plugin/scripts/shots/verify.py: `return "private"` -> `pass`
    def test_an_error_a_blank_a_wrong_shape_and_a_private_word_are_refused(self):
        self.assertEqual(self.judge("Why this exists", private=["Wilkoff"], public=""), None)
        self.assertEqual(self.judge("Why this exists, Wilkoff", private=["Wilkoff"]), "private")
        self.assertIsNone(self.judge("Why this exists, Wilkoff", private=["Wilkoff"], public="By Wilkoff"))
        self.assertEqual(self.judge("Why this exists. Something went wrong", never_says=["Something went wrong"]),
                         "error on screen: Something went wrong")
        self.assertEqual(self.judge("Why this exists", errors=["TypeError: x"]), "script error: TypeError: x")
        blank = picture(self.tmp / "b.png", "")
        self.assertEqual(verify.judge(blank, "Why this exists", shape="web, 375 wide", expect="Why"), "blank")
        narrow = picture(self.tmp / "n.png", "Why this exists", (800, 1200))
        self.assertIn("wrong shape", verify.judge(narrow, "Why this exists", shape="web, 375 wide", expect="Why"))

    # MEASURES (function): the set's own pictures are measured, so the grid can accept them
    # IF RED (2): hold the merge
    # SEEN RED: fleet-plugin/scripts/roster.py: `return int.from_bytes(data[26:28], "little") & 0x3FFF,` -> `return 0,`
    def test_webp_has_a_size(self):
        for name, more in (("a.webp", {"quality": 88}), ("b.webp", {"lossless": True})):
            Image.new("RGB", (750, 1624), "white").save(self.tmp / name, **more)
            self.assertEqual(roster.size(self.tmp / name), (750, 1624))


class Set(Case):
    def keep(self, folder, surface, when, content, build="web:local", words="Your week"):
        source = self.tmp / "src.webp"
        source.write_bytes(content)
        s = store.Set(folder)
        s.keep(surface, "web, 375 wide", source, key="k1", commit="c", source="test", build=build, size=(750, 1624), words=words,
               hashed="0", now=when)
        s.save()

    def remote(self):
        bare = self.tmp / "remote.git"
        subprocess.run(["git", "init", "-q", "--bare", "-b", "main", str(bare)], check=True, timeout=30)
        return str(bare)

    def refs(self, url):
        return subprocess.run(["git", "-C", url, "for-each-ref", "--format=%(refname)"], capture_output=True, text=True, timeout=30).stdout.split()

    def published(self, url, path):
        return subprocess.run(["git", "-C", url, "show", f"screens:{path}"], capture_output=True, timeout=30).stdout

    # MEASURES (function): a run that fails leaves the last picture, shown as old, and is not repeated at once or forever
    # IF RED (3): stop; pictures would be lost or a job would retry without end
    # SEEN RED: fleet-plugin/scripts/shots/store.py: `row["try"] = {"key": key,` -> `row.pop("file", None); row["try"] = {"key": key,`
    def test_a_failed_try_keeps_the_last_good_picture_and_backs_off(self):
        self.keep(self.tmp / "app", "view home", 100, b"one")
        s = store.Set(self.tmp / "app")
        s.failed("view home", "web, 375 wide", "k2", "blank", now=1000)
        self.assertEqual(s.state("view home", "web, 375 wide", "k2"), "stale")
        self.assertEqual((self.tmp / "app" / s.get("view home", "web, 375 wide")["file"]).read_bytes(), b"one")
        self.assertFalse(s.due("view home", "web, 375 wide", "k2", now=1001))
        self.assertTrue(s.due("view home", "web, 375 wide", "k2", now=1000 + 3601))
        s.failed("view home", "web, 375 wide", "k2", "blank", now=5000)
        s.failed("view home", "web, 375 wide", "k2", "blank", now=100000)
        self.assertFalse(s.due("view home", "web, 375 wide", "k2", now=10 ** 9))
        self.assertTrue(s.due("view home", "web, 375 wide", "k3", now=100001))

    # MEASURES (function): a second publisher that got there first keeps its pictures, and no other branch is written
    # IF RED (3): stop; a push could lose pictures or move main
    # SEEN RED: fleet-plugin/scripts/shots/store.py: `mine.merge(Set(theirs))` -> `mine.merge(Set(folder))`
    def test_two_writers_lose_no_picture_and_only_screens_is_pushed(self):
        url = self.remote()
        self.keep(self.tmp / "a", "view home", 100, b"home")
        self.keep(self.tmp / "b", "view about", 100, b"about")

        def other_first(attempt):
            if attempt == 0:
                store.publish(self.tmp / "b", url, private=[])
        store.publish(self.tmp / "a", url, private=[], before_push=other_first)
        manifest = json.loads(self.published(url, "manifest.json"))
        self.assertEqual(sorted(manifest["pairs"]), ["view about|web, 375 wide", "view home|web, 375 wide"])
        self.assertEqual(self.published(url, manifest["pairs"]["view about|web, 375 wide"]["file"]), b"about")
        self.assertEqual(self.refs(url), ["refs/heads/screens"])
        self.assertEqual(subprocess.run(["git", "-C", url, "rev-list", "--count", "screens"], capture_output=True, text=True, timeout=30).stdout, "1\n")

    # MEASURES (function): a copy read earlier learns what a later run found, even when no new picture was filed
    # IF RED (2): hold the merge; screens would read as old forever, and a failing one would be retried every run
    # SEEN RED: fleet-plugin/scripts/shots/store.py: `commit=commit, checked=now or time.time())` -> `commit=commit)`
    def test_an_unchanged_picture_and_a_failed_try_reach_an_older_copy(self):
        url = self.remote()
        self.keep(self.tmp / "a", "view home", 100, b"home")
        self.keep(self.tmp / "a", "view about", 100, b"about")
        store.publish(self.tmp / "a", url, private=[])
        store.pull(self.tmp / "b", url)
        set_ = store.Set(self.tmp / "a")
        set_.moved("view home", "web, 375 wide", "k2", "c2")
        set_.failed("view about", "web, 375 wide", "k2", "blank")
        set_.save()
        store.publish(self.tmp / "a", url, private=[])
        store.pull(self.tmp / "b", url)
        copy = store.Set(self.tmp / "b")
        self.assertEqual(copy.state("view home", "web, 375 wide", "k2"), "current")
        self.assertEqual(copy.get("view about", "web, 375 wide")["try"]["reason"], "blank")

    # MEASURES (function): a screen taken again that looks the same has the date it was taken again, so a merge does not call its
    #   picture older than the code
    # IF RED (2): fix it; a merge would be held for a picture that is right
    # SEEN RED: fleet-plugin/scripts/shots/store.py: `            os.utime(self.folder / row["file"], (row["checked"], row["checked"]))` -> `            pass`
    def test_the_same_picture_taken_again_is_as_new_as_the_look(self):
        self.keep(self.tmp / "s", "view home", 1000, b"one")
        set_ = store.Set(self.tmp / "s")
        kept = set_.folder / set_.get("view home", "web, 375 wide")["file"]
        os.utime(kept, (1000, 1000))
        set_.moved("view home", "web, 375 wide", "k2", "c2", now=5000)
        self.assertEqual((kept.stat().st_mtime, kept.read_bytes()), (5000, b"one"))

    # MEASURES (function): a screen the app no longer has leaves the branch, though the branch still held it
    # IF RED (2): hold the merge; removed screens and devices would stay on the public branch for ever
    # SEEN RED: fleet-plugin/scripts/shots/store.py: `        if pairs is not None:` -> `        if False:`
    def test_a_removed_screen_is_not_brought_back_by_the_branch(self):
        url = self.remote()
        self.keep(self.tmp / "a", "view home", 100, b"home")
        self.keep(self.tmp / "a", "view gone", 100, b"gone")
        store.publish(self.tmp / "a", url, private=[])
        set_ = store.Set(self.tmp / "a")
        set_.prune([("view home", "web, 375 wide")])
        set_.save()
        store.publish(self.tmp / "a", url, private=[], pairs=[("view home", "web, 375 wide")])
        self.assertEqual(list(json.loads(self.published(url, "manifest.json"))["pairs"]), ["view home|web, 375 wide"])

    # MEASURES (function): only a capture build's or the local server's pictures reach the public branch
    # IF RED (3): stop; the owner's money could be published
    # SEEN RED: fleet-plugin/scripts/shots/store.py: `or build.endswith(".shots")` -> `or build`
    def test_a_picture_that_could_hold_a_persons_data_is_never_published(self):
        url = self.remote()
        self.keep(self.tmp / "a", "Ledger", 100, b"x", build="app.centmemo")
        with self.assertRaisesRegex(RuntimeError, "not a capture build"):
            store.publish(self.tmp / "a", url, private=[])
        self.keep(self.tmp / "a", "Ledger", 101, b"x", build="app.centmemo.shots", words="Sam Rivera")
        with self.assertRaisesRegex(RuntimeError, "private word"):
            store.publish(self.tmp / "a", url, private=["Rivera"])
        self.assertEqual(self.refs(url), [])


class Money(unittest.TestCase):
    # MEASURES (function): no workflow or script of the fleet holds or uses a paid API key or paid agent action
    # IF RED (3): stop; a run would cost money, and every app runs on a $0 stack
    # SEEN RED: fleet-plugin/scripts/purpose.py: `if k not in PAID}` -> `if k}`
    def test_nothing_bills_by_the_call(self):
        root = PLUGIN.parent
        paid = ("secrets.ANTHROPIC", "anthropics/claude-code-action", "api.anthropic.com/v1/messages", "CLAUDE_CODE_OAUTH_TOKEN }}")
        looked = [*PLUGIN.rglob("*.py"), *PLUGIN.rglob("*.json"), *(root / ".github" / "workflows").glob("*.yml")]
        found = [f"{p.name}: {word}" for p in looked if p.name != "test_shots.py" and "node_modules" not in p.parts
                 for word in paid if word in p.read_text(errors="replace")]
        self.assertEqual(found, [])
        import purpose
        seen = {}

        def fake(*args, **kwargs):
            seen.update(kwargs["env"])
            raise OSError("enough")
        with mock.patch.dict(os.environ, {"ANTHROPIC_API_KEY": "x", "ANTHROPIC_AUTH_TOKEN": "y"}), mock.patch.object(purpose.subprocess, "run", fake):
            with self.assertRaises(OSError):
                purpose.ask("haiku", "s", [], {})
        self.assertNotIn("ANTHROPIC_API_KEY", seen)
        self.assertNotIn("ANTHROPIC_AUTH_TOKEN", seen)


NATIVE = {"version": 1, "app": {"apple": {"id": "app.sing", "never_built": ["realserver.example.org"]}}}


class CaptureBuild(Case):
    def bundle(self, ident="app.sing.shots", holds=b"nothing here"):
        app = self.tmp / "Sing.app"
        app.mkdir(parents=True, exist_ok=True)
        (app / "Info.plist").write_bytes(plistlib.dumps({"CFBundleIdentifier": ident}))
        (app / "Sing").write_bytes(holds)
        return app

    # MEASURES (function): only a build that is another app, and cannot reach the real server, is opened and photographed
    # IF RED (3): stop; a money app's public pictures could show a person's own data
    # SEEN RED: fleet-plugin/scripts/shots/lanes/apple.py: `    if built != capture_id(config) or not built.endswith(".shots"):` -> `    if False:`
    def test_a_build_that_could_reach_real_data_is_refused(self):
        with mock.patch.object(apple.shutil, "which", return_value=None):
            self.assertEqual(apple.proven(self.bundle(), NATIVE), "app.sing.shots")
            with self.assertRaisesRegex(RuntimeError, "not a capture build"):
                apple.proven(self.bundle(ident="app.sing"), NATIVE)
            with self.assertRaisesRegex(RuntimeError, "could reach real data"):
                apple.proven(self.bundle(holds=b"https://realserver.example.org/rest"), NATIVE)
            with self.assertRaisesRegex(RuntimeError, "never_built is empty"):
                apple.proven(self.bundle(), {"app": {"apple": {"id": "app.sing"}}})

    # MEASURES (feature): an app whose Mac app has a scheme of its own gets its Mac build, and its phones keep theirs
    # IF RED (2): hold the merge; that app gets no Mac picture
    # SEEN RED: fleet-plugin/scripts/shots/lanes/apple.py: `    return {**apple, **apple.get(kind, {})}` -> `    return {**apple}`
    # RUN: python3 -m unittest discover -s fleet-plugin/tests -p test_shots.py -k test_the_mac_app_has
    def test_the_mac_app_has_a_scheme_of_its_own(self):
        config = {"app": {"apple": {"id": "app.sing", "project": "Sing.xcodeproj", "scheme": "Sing",
                                    "mac": {"scheme": "Sing for Mac", "product": "Sing Desk"}}}}
        asked = {}

        def xcodebuild(command, **kw):
            scheme = asked[kw["cwd"].name] = command[command.index("-scheme") + 1]
            derived = Path(command[command.index("-derivedDataPath") + 1])
            folder = apple.PRODUCTS[kw["cwd"].name][1]
            (derived / "Build" / "Products" / folder / ("Sing Desk.app" if scheme == "Sing for Mac" else "Sing.app")).mkdir(parents=True)
            return subprocess.CompletedProcess(command, 0)

        with mock.patch.dict(os.environ, {"GITHUB_ACTIONS": "true"}), mock.patch.object(apple.subprocess, "run", xcodebuild), \
                mock.patch.object(apple, "full_screen"), mock.patch.object(apple.built, "head", lambda root: ""):
            for name in ("SHOTS_APP", "SHOTS_APP_SIM", "SHOTS_APP_MAC"):
                os.environ.pop(name, None)
            built = {}
            for kind in ("mac", "sim"):
                root = self.tmp / kind
                root.mkdir()
                try:
                    built[kind] = apple.build(root, config, kind).name
                except RuntimeError as err:
                    built[kind] = str(err)
        self.assertEqual(asked, {"mac": "Sing for Mac", "sim": "Sing"})
        self.assertEqual(built, {"mac": "Sing Desk.app", "sim": "Sing.app"})

    # MEASURES (function): an iPad capture build turns sideways when asked, and an open Duo is not boxed by the same key
    # IF RED (3): the sideways iPad pictures are a portrait screen rotated, and every one is refused
    # SEEN RED: fleet-plugin/scripts/shots/lanes/apple.py: `    data["UIRequiresFullScreen~ipad"] = True` -> `    data["UIRequiresFullScreen"] = True`
    def test_the_built_app_takes_the_whole_screen(self):
        app = self.bundle()
        apple.full_screen(app)
        data = plistlib.loads((app / "Info.plist").read_bytes())
        self.assertIs(data.get("UIRequiresFullScreen~ipad"), True)
        self.assertNotIn("UIRequiresFullScreen", data)
        self.assertEqual(data["CFBundleIdentifier"], "app.sing.shots")

    # MEASURES (function): the bench is left alone outside the hours, with the runner off, or on a busy Mac
    # IF RED (3): remove the launch job; it would touch the owner's devices when told not to
    # SEEN RED: fleet-plugin/scripts/shots/benchjob.py: `    if not on():` -> `    if False:`
    def test_the_bench_job_only_runs_when_allowed(self):
        noon, night = datetime(2026, 6, 15, 12), datetime(2026, 6, 15, 21)
        free = {"on": lambda: True, "swap": lambda: 1.0, "load": lambda: (0.5, 0, 0), "until": lambda: None}         # not this Mac's own settings
        self.assertIsNone(benchjob.closed(noon, **free))
        self.assertIn("outside", str(benchjob.closed(night, **free)))
        self.assertIn("runner is off", str(benchjob.closed(noon, **{**free, "on": lambda: False})))
        self.assertIn("swapping", str(benchjob.closed(noon, **{**free, "swap": lambda: 6.5})))
        self.assertIn("busy", str(benchjob.closed(noon, **{**free, "load": lambda: (500, 0, 0)})))

    # MEASURES (function): an allowed night lets the bench run after 9 PM, and the allowance ends by itself
    # IF RED (2): stop the job; devices would be used at hours the owner did not give
    # SEEN RED: fleet-plugin/scripts/shots/benchjob.py: `(allowed and now < allowed)` -> `allowed`
    def test_an_allowed_night_ends_by_itself(self):
        free = {"on": lambda: True, "swap": lambda: 1.0, "load": lambda: (0, 0, 0)}
        mountain = benchjob.ZoneInfo(benchjob.ZONE)
        (self.tmp / "bench.json").write_text('{"apps": [], "any_hour_until": "2027-01-02T09:00:00-07:00"}')
        with mock.patch.object(benchjob.store, "home", return_value=self.tmp):
            self.assertIsNone(benchjob.closed(benchjob.datetime(2027, 1, 1, 23, tzinfo=mountain), **free))
            self.assertIn("outside", str(benchjob.closed(benchjob.datetime(2027, 1, 2, 23, tzinfo=mountain), **free)))


class Bench(Case):
    # MEASURES (function): a picture is kept only while the process this run started is still there, whatever else has its name
    # IF RED (3): stop; the owner's own app, with real money in it, could be photographed and published
    # SEEN RED: fleet-plugin/scripts/shots/lanes/apple.py: `if pid not in (self.procs.app_pids(` -> `if not (self.procs.app_pids(`
    def test_the_persons_own_app_does_not_stand_in_for_the_capture_build(self):
        from shots.lanes import apple

        def devicectl(*args, **kw):
            Path(args[args.index("-j") + 1]).write_text(json.dumps({"result": {"process": {"processIdentifier": 5}}}))
            return mock.Mock(returncode=0)

        lane = apple.DeviceLane(self.tmp, {"app": {"apple": {"id": "a.money"}}})
        lane.out, lane.udid, lane.executable = self.tmp, "u", "Money"
        lane.ad = lane.procs = mock.Mock(devicectl=devicectl, app_pids=lambda udid, name: [9])     # 9 is the real app; 5 has gone
        shot = self.tmp / "shot.png"
        shot.write_bytes(b"x")
        lane.settle = lambda frame, expect: (shot, "Money", False)
        lane.bare = lane.before = lambda shape: None        # the look for floating windows (test_shots_floating)
        with self.assertRaisesRegex(RuntimeError, "not running"):
            lane.take("Home", {"expect": "Money"}, "iPhone", "Money")
        self.assertFalse(shot.exists())


class RealDevices(Case):
    # MEASURES (function): no lane photographs a screen a person could be using, and one that says nothing about itself is refused
    # IF RED (3): stop all capture; a picture of the owner's contacts or notifications could be published
    # SEEN RED: fleet-plugin/scripts/shots.py: `        if not sealed and not real:` -> `        if False:`
    def test_only_a_sealed_lane_takes_a_picture(self):
        opened = []

        class Phone:
            def __enter__(self):
                opened.append(self)
                raise RuntimeError("the lane was opened, so a picture would be taken")

        app = mock.Mock(folder=self.tmp / "set", pairs=[])
        app.git.return_value = "abc"
        owed = [{"surface": "A", "shape": "iPhone"}]
        with mock.patch.object(cli, "owed", return_value=owed), mock.patch.object(cli, "with_pillow"), \
                mock.patch.dict(sys.modules, {"PIL": mock.MagicMock()}):
            with self.assertRaisesRegex(RuntimeError, "not photographed"):
                cli.run(app, "ios", make_lane=lambda root, config: Phone())
        self.assertEqual(opened, [])
        config = {"app": {"apple": {"id": "a.b"}, "android": {"id": "a.b"}}}
        with mock.patch.dict(os.environ, {"GITHUB_ACTIONS": "true", "RUNNER_ENVIRONMENT": "self-hosted"}):   # the owner's Mac
            self.assertFalse(apple.MacLane(self.tmp, config).sealed)
            self.assertFalse(apple.DeviceLane(self.tmp, config).sealed)
            self.assertFalse(getattr(apple.MacLane(self.tmp, config), "real", False))
        with mock.patch.dict(os.environ, {"GITHUB_ACTIONS": ""}):                                             # a bench phone
            self.assertFalse(android.Lane(self.tmp, config, "android").sealed)
            self.assertTrue(android.Lane(self.tmp, config, "android").real)

    # MEASURES (function): a bench device leaves every screen that can show another person, and refuses a picture that does
    # IF RED (3): stop bench capture; someone else's name or message could be published
    # SEEN RED: fleet-plugin/scripts/shots/verify.py: `    return not said if said is not None else bool(OTHERS.search(surface))` -> `    return False`
    # SEEN RED: fleet-plugin/scripts/shots/verify.py: `        if " ".join(name.split()).lower() not in known:` -> `        if False:`
    def test_a_bench_device_takes_only_what_cannot_show_someone_else(self):
        shots = [verify.shows_others(name, {"how": {}}) for name in ("ShareMemoSheet", "ContactPickerView", "LedgerView")]
        self.assertEqual(shots, [True, True, False])
        self.assertFalse(verify.shows_others("ShareMemoSheet", {"how": {"real": True}}))
        public = 'Text("Your Week") let shop = "Corner Market"'
        self.assertIsNone(verify.stranger("Your Week\nCorner Market", public))
        self.assertIn("name", verify.stranger("Your Week\nMaria Gonzalez", public))
        self.assertIn("system", verify.stranger("AirDrop", public))

    # MEASURES (function): a real device's picture taken after the rule never reaches the public branch, whoever took it
    # IF RED (3): stop publishing
    # SEEN RED: fleet-plugin/scripts/shots/store.py: `                del mine.manifest["pairs"][name]` -> `                pass`
    # SEEN RED: fleet-plugin/scripts/shots/store.py: `                    and row.get("screened") != verify.SCREENING):` -> `                    ):`
    @unittest.skipUnless(Image, "Pillow is not installed")
    def test_a_real_devices_new_picture_is_not_published(self):
        self.assertEqual([verify.real_device(s) for s in ("iPhone 12, bench", "Pixel 8, Android 16", "Pixel 8, Android 16, still moving",
                                                          "GitHub, Android emulator, Android 16", "GitHub, iPhone 17 Pro simulator, iOS 27.2",
                                                          "GitHub's Mac, macOS 27.0", "headless Chrome 147 on Darwin")],
                         [True, True, True, False, False, False, False])
        remote = self.tmp / "remote.git"
        subprocess.run(["git", "init", "-q", "--bare", str(remote)], check=True)
        folder = self.tmp / "set"
        mine = store.Set(folder)
        shot = picture(self.tmp / "p.webp", "Hi", (100, 200))
        for shape, source in (("iPhone", "iPhone 12, bench"), ("iPad", "GitHub, iPad simulator, iOS 27.2")):
            mine.keep("Home", shape, shot, key="k", commit="c", source=source, build="a.shots", size=(100, 200), words="Hi", hashed="0",
                      now=verify.REAL_SINCE + 1)
        mine.keep("Ledger", "iPhone", shot, key="k", commit="c", source="iPhone 12, bench", build="a.shots", size=(100, 200),
                  words="Hi", hashed="0", now=verify.REAL_SINCE + 1)
        mine.get("Ledger", "iPhone")["screened"] = verify.SCREENING
        mine.save()
        store.publish(folder, str(remote), private=[])
        listed = subprocess.run(["git", "-C", str(remote), "ls-tree", "-r", "--name-only", "screens"], capture_output=True, text=True).stdout
        self.assertIn("ipad", listed)
        self.assertNotRegex(listed, r"Home-\w+/iphone")
        self.assertRegex(listed, r"Ledger-\w+/iphone")


class Television(Case):
    """A bench Apple TV is in somebody's house: what the lane may wake, and what it turns off again."""

    def lane(self, state, said="Device state: Idle"):
        lane = apple.TvLane(self.tmp, {"app": {"apple": {"id": "a.money"}}}, "atv")
        tv = mock.Mock()
        tv.power_state.return_value = state
        tv._run.return_value = mock.Mock(stdout=said)
        tv.wake.return_value = True
        lane.ad = mock.Mock(ATV=mock.Mock(return_value=tv))
        lane.ad.devicectl.side_effect = says_gone
        lane.procs, lane.out = lane.ad, self.tmp
        lane.ad.terminate_verified.return_value = (True, "not running")
        lane.udid = "u"
        return lane, tv

    # MEASURES (function): a household television that is playing, paused, or does not answer is not woken, installed on, or photographed
    # IF RED (1): stop the lane; a picture run would interrupt someone's show
    # SEEN RED: fleet-plugin/scripts/shots/lanes/apple.py: `if state == "on" and watching(self.atv):` -> `if False:`
    # RUN: python3 -m unittest discover -s fleet-plugin/tests -p test_shots.py -k test_one_that_is_watched_or_silent_is_left_alone
    def test_one_that_is_watched_or_silent_is_left_alone(self):
        for state, said in (("on", "Device state: Playing"), ("on", "Device state: Paused"), ("on", ""), (None, "")):
            lane, tv = self.lane(state, said)
            with self.assertRaises(RuntimeError, msg=(state, said)):
                lane.ready({})
            tv.wake.assert_not_called()

    # MEASURES (function): after a run the television is off if it was off, stays on if it was on, and keeps no capture app
    # IF RED (1): stop the lane; it would leave a television on or switch off one in use
    # SEEN RED: fleet-plugin/scripts/shots/lanes/apple.py: `if self.found == "off":` -> `if True:`
    # RUN: python3 -m unittest discover -s fleet-plugin/tests -p test_shots.py -k test_only_one_it_woke_is_turned_off_and_the_build_is_removed
    def test_only_one_it_woke_is_turned_off_and_the_build_is_removed(self):
        for state, off in (("off", 1), ("on", 0)):
            lane, tv = self.lane(state)
            lane.ready({})
            lane.executable, lane.installed = "Money", True
            with contextlib.redirect_stdout(io.StringIO()), mock.patch.object(apple.time, "sleep"):
                lane.close()
            self.assertEqual([call.args for call in tv._run.call_args_list].count(("turn_off",)), off, state)
            self.assertIn("uninstall", [word for call in lane.ad.devicectl.call_args_list for word in call.args])

    # MEASURES (function): a television someone turns off during a run is not woken again or opened into
    # IF RED (1): stop the lane; it would fight the person holding the remote
    # SEEN RED: fleet-plugin/scripts/shots/lanes/apple.py: `if self.atv.power_state() != "on":` -> `if False:`
    # RUN: python3 -m unittest discover -s fleet-plugin/tests -p test_shots.py -k test_one_turned_off_in_the_middle_takes_no_more
    def test_one_turned_off_in_the_middle_takes_no_more(self):
        lane, tv = self.lane("off")
        lane.ready({})
        with mock.patch.object(apple.DeviceLane, "launch"), self.assertRaises(apple.Worn):
            lane.launch({})


    # MEASURES (function): a picture with a permission dialog over the app is never kept from a real screen
    # IF RED (1): stop the lane; a system dialog would be published as the app's screen
    # SEEN RED: fleet-plugin/scripts/shots/verify.py: `DIALOG = re.compile(r"don.?t allow|` -> `DIALOG = re.compile(r"no dialog|`
    # RUN: python3 -m unittest discover -s fleet-plugin/tests -p test_shots.py -k test_a_permission_dialog_is_refused
    def test_a_permission_dialog_is_refused(self):
        said = "Saturday matinee Play Allow Archive Watch to access your microphone? Don\u2019t Allow Allow"
        self.assertEqual(verify.stranger(said, "Saturday matinee Play"), "a system dialog is on the screen")


class ReadOffARealScreen(Case):
    """What a real screen said, or showed, that must not leave the Mac."""

    # MEASURES (function): the words read off a refused screen are not on the public branch, new ones or ones already stored
    # IF RED (3): stop publishing; family members' names go out in the manifest
    # SEEN RED: fleet-plugin/scripts/shots/store.py: `            entry["reason"] = verify.publishable(entry.get("reason", ""))` -> `            pass`
    # SEEN RED: fleet-plugin/scripts/shots/store.py: `        reason = verify.publishable(reason)` -> `        pass`
    def test_what_a_refused_screen_said_is_not_published(self):
        remote = self.tmp / "remote.git"
        subprocess.run(["git", "init", "-q", "--bare", str(remote)], check=True, timeout=30)
        set_ = store.Set(self.tmp / "set")
        set_.failed("ActivitySheet", "iPhone", "k", "wrong screen, it says: Aunt Marguerite AirDrop")
        self.assertEqual(set_.get("ActivitySheet", "iPhone")["try"]["reason"], "wrong screen")
        # as an older engine left them
        set_.get("ActivitySheet", "iPhone")["try"]["reason"] = "wrong screen, it says: Aunt Marguerite AirDrop"
        set_.failed("Home", "Android phone", "k", "blank")
        set_.get("Home", "Android phone")["try"]["reason"] = "it did not open: com.family.locator was on the screen"
        set_.save()
        store.publish(self.tmp / "set", str(remote), private=[])
        said = subprocess.run(["git", "-C", str(remote), "show", "screens:manifest.json"], capture_output=True, text=True, timeout=30).stdout
        self.assertIn("wrong screen", said)
        self.assertNotIn("Marguerite", said)
        self.assertNotIn("family", said)

    # MEASURES (function): a bench device never opens a system share sheet, whatever the screen is named
    # IF RED (3): stop bench capture; the sheet shows the people and devices around the phone
    # SEEN RED: fleet-plugin/scripts/shots/verify.py: `r"activity.?(?:sheet|view)|` -> `r"`
    # SEEN RED: fleet-plugin/scripts/shots.py: `                    or verify.system_sheet(p, app.files)]` -> `                    ]`
    def test_a_system_sheet_is_left_to_simulators(self):
        self.assertTrue(verify.shows_others("ActivitySheet", {"how": {}}))
        self.assertFalse(verify.shows_others("SetupActivity", {"how": {}}))
        code = ("struct Sender: UIViewControllerRepresentable {\n  func make() -> UIViewController {\n"
                "    UIActivityViewController(activityItems: [], applicationActivities: nil)\n  }\n}\n"
                "struct Ledger: View { var body: some View { Text(\"Your week\") } }\n")
        opened = []

        class Phone:
            source, build, real, sealed = "iPhone, bench", "a.shots", True, False

            def __enter__(self):
                opened.append(self)
                raise RuntimeError("opened")

        pair = {"surface": "Sender", "shape": "iPhone", "where": "A.swift:1"}
        self.assertFalse(verify.system_sheet({**pair, "where": "A.swift:6"}, {"A.swift": code}))
        app = mock.Mock(folder=self.tmp / "set", pairs=[], files={"A.swift": code}, config={"routes": {
            "Sender": {"ios": {"gallery": "Sender", "real": True}, "expect": "Copy"}}})
        app.git.return_value = "abc"
        with mock.patch.object(cli, "owed", return_value=[pair]), mock.patch.object(cli, "with_pillow"), \
                contextlib.redirect_stdout(io.StringIO()):
            self.assertEqual(cli.run(app, "ios", make_lane=lambda root, config: Phone()), (0, 0))
        self.assertEqual(opened, [])

    # MEASURES (function): a system permission prompt is refused, its picture is deleted, and the phone takes no more
    # IF RED (3): stop bench capture; a prompt's map of the home and the Wi-Fi name could be published
    # SEEN RED: fleet-plugin/scripts/shots.py: `seen.unlink(missing_ok=True)` -> `pass`
    # SEEN RED: fleet-plugin/scripts/shots/verify.py: `allow once|allow while using|` -> ``
    # SEEN RED: fleet-plugin/scripts/shots/lanes/apple.py: `raise Worn(f"a system dialog is on` -> `str(f"a system dialog is on`
    # SEEN RED: fleet-plugin/scripts/shots/lanes/apple.py: `                self.ad.devicectl("device", "uninstall"` -> `                str("device", "uninstall"`
    @unittest.skipUnless(Image, "Pillow is not installed")
    def test_a_permission_prompt_ends_the_phones_run(self):
        root = commit(self.tmp / "money", {"ios/Views.swift": "@main struct MoneyApp: App { var body: some Scene { WindowGroup { RootView() } } }\n"
                                                             "struct RootView: View { @State var on = false\n var body: some View { Text(\"Money\")"
                                                             ".sheet(isPresented: $on) { LedgerView() } } }\n"
                                                             "struct LedgerView: View { var body: some View { Text(\"Your week\") } }\n",
                                           "ios/App.xcodeproj/project.pbxproj": "SDKROOT = iphoneos; TARGETED_DEVICE_FAMILY = 1;",
                                           "tools/shots.json": json.dumps({"version": 1, "routes": {
                                               "LedgerView": {"apple": {"gallery": "LedgerView"}, "expect": "Your week"}}})})
        shown = []

        class Phone:
            source, build, real, sealed, dialog = "iPhone, bench", "a.shots", True, False, False
            no_people = "no accounts"       # so that only the prompt's own rule deletes the picture

            def __enter__(self):
                return self

            def __exit__(self, *exc):
                pass

            def take(self, surface, how, shape, expect):
                path = Path(tempfile.mkdtemp()) / "a.png"
                shutil.copyfile(picture(path.with_name("p.png"), "Your week", (1170, 2532)), path)
                shown.append(path)
                return path, "Your week Allow \u201cMoney\u201d to use your location? Allow Once Allow While Using App", [], False

        taker = Phone()
        aside = self.tmp / "aside"
        with mock.patch.dict(os.environ, {"SHOTS_HOME": str(self.tmp / "shots"), "SHOTS_REFUSED": str(aside)}), \
                contextlib.redirect_stdout(io.StringIO()):
            app = cli.App(root)
            app.only = {("LedgerView", "iPhone")}
            self.assertEqual(cli.run(app, "ios", make_lane=lambda r, c: taker)[0], 0)
        self.assertTrue(taker.dialog)
        self.assertFalse([p for p in shown if p.exists()])
        self.assertFalse(aside.exists())
        lane = apple.DeviceLane(self.tmp, {"app": {"apple": {"id": "a.money"}}})
        lane.ad, lane.udid, lane.executable, lane.out, lane.dialog = mock.Mock(), "u", "Money", self.tmp, True
        lane.ad.devicectl.side_effect = says_gone
        lane.procs, lane.installed = lane.ad, True
        with self.assertRaises(apple.Worn):
            lane.launch({})
        with contextlib.redirect_stdout(io.StringIO()):
            lane.close()
        self.assertIn("uninstall", [word for call in lane.ad.devicectl.call_args_list for word in call.args])


class Stale(Case):
    # MEASURES (function): a change to tools/shots.json that changes no screen's route leaves every picture current, and a checkout
    #   behind origin says so before it calls pictures stale
    # IF RED (2): hold the merge; every picture of an app would be taken again, or reported old when it is not
    # SEEN RED: fleet-plugin/scripts/shots.py: `json.dumps(self.config.get("fixture", {}), sort_keys=True) + (` -> `json.dumps(self.config, sort_keys=True) + (`
    # SEEN RED: fleet-plugin/scripts/shots.py: `capture_output=True, timeout=60).returncode == 0:` -> `capture_output=True, timeout=60).returncode != 0:`
    def test_saying_what_an_app_ships_changes_no_picture(self):
        app = Run.app(self, CONFIG)
        before = cli.App(app.root)
        keys = [before.key(p) for p in before.pairs]
        where = app.root / "tools" / "shots.json"
        said = json.loads(where.read_text())
        said["platforms"] = {"ships": {"web": "its page"}, "not_shipped": {"Android": "there is none"}}
        where.write_text(json.dumps(said))
        for args in (["add", "-A"], ["commit", "-qm", "say what ships"]):
            subprocess.run(["git", "-C", str(app.root), "-c", "user.name=t", "-c", "user.email=t@t", "-c", "core.hooksPath=/dev/null",
                            *args], check=True)
        after = cli.App(app.root)
        self.assertEqual([after.key(p) for p in after.pairs], keys)
        # origin gets a commit this checkout does not have.
        remote, other = self.tmp / "origin.git", self.tmp / "other"
        subprocess.run(["git", "clone", "-q", "--bare", str(app.root), str(remote)], check=True, env=self.env)
        subprocess.run(["git", "clone", "-q", str(remote), str(other)], check=True, env=self.env)
        subprocess.run(["git", "-C", str(other), "commit", "-qm", "newer", "--allow-empty"], check=True, env=self.env)
        subprocess.run(["git", "-C", str(other), "push", "-q", "origin", "HEAD"], check=True, env=self.env)
        after.git("remote", "set-url", "origin", str(remote))
        self.assertIn("Pull first", cli.behind(after))
        after.git("pull", "-q", "origin", other.joinpath(".git/HEAD").read_text().split("/")[-1].strip())
        self.assertEqual(cli.behind(after), "")


class Shared(Case):
    # MEASURES (function): a picture a branch run left in the shared set does not hide the published picture of this code
    # IF RED (2): hold the merge; every screen of an app reads as stale after a pull, and a publish could put a branch's pictures up
    # SEEN RED: fleet-plugin/scripts/shots/store.py: `(rank(name, theirs), seen_at(theirs)) > (rank(name, mine), seen_at(mine))` -> `seen_at(theirs) > seen_at(mine)`
    @unittest.skipUnless(Image, "Pillow is not installed")
    def test_the_published_picture_of_this_code_beats_a_newer_one_of_another_branch(self):
        def one(folder, key, when):
            made = store.Set(self.tmp / folder)
            made.keep("Home", "iPhone", picture(self.tmp / f"{folder}.webp", key, (100, 200)), key=key, commit=key, source="s",
                      build="a.shots", size=(100, 200), words=key, hashed="0", now=when)
            return made

        published, here = one("published", "main", 100), one("here", "branch", 200)
        here.merge(published, lambda name, row: row["key"] == "main")
        self.assertEqual(here.get("Home", "iPhone")["key"], "main")


class Words(Case):
    # MEASURES (function): one reader answers for each picture in turn, and one that dies costs one picture, not the run
    # IF RED (3): stop; a picture would be judged by another's words
    # SEEN RED: fleet-plugin/scripts/shots/lanes/apple.py: `self.stop()` -> `pass`
    def test_each_picture_gets_its_own_words(self):
        from shots.lanes import apple
        fake = self.tmp / "ocr"
        fake.write_text("#!/usr/bin/env python3\nimport sys, time\nfor line in sys.stdin:\n    line = line.strip()\n"
                        "    if line == 'hang': time.sleep(1); print('late'); print('\\x04ok ', flush=True); continue\n"
                        "    if line == 'gone': print('\\x04no never written', flush=True); continue\n"
                        "    print('words of', line); print('\\x04ok ', flush=True)\n")
        fake.chmod(0o755)
        reader = apple.Reader(fake)
        self.addCleanup(reader.stop)
        self.assertEqual(reader("one"), "words of one\n")
        with self.assertRaisesRegex(RuntimeError, "never written"):
            reader("gone")
        reader.wait = 0.3
        with self.assertRaisesRegex(RuntimeError, "did not answer"):
            reader("hang")
        reader.wait = 20
        self.assertEqual(reader("two"), "words of two\n")


class OptOut(Case):
    # MEASURES (function): a screen a TV does not offer is left out there, though the web route would reach it
    # IF RED (2): hold the merge; screens that cannot be shown would be asked for and refused every run
    # SEEN RED: fleet-plugin/scripts/shots/routes.py: `        if f"{key}:{surface}" in config.get("cannot", {}):` -> `        if False:`
    def test_cannot_on_a_shape_wins_over_a_wider_route(self):
        config = {"routes": {"view notes": {"web": {"open": "/#/notes"}, "expect": "Notes"}}, "cannot": {"tvweb:view notes": "A TV has no notes."}}
        self.assertIsNone(routes.route(config, "view notes", "TV web"))
        self.assertIsNotNone(routes.route(config, "view notes", "web, 375 wide"))


class Fake:
    """A lane that always shows Home, as a door that does nothing does."""

    source = "a fake"
    sealed = True

    def __init__(self, root, config):
        self.n, self.folder = 0, Path(tempfile.mkdtemp())

    def __enter__(self):
        return self

    def __exit__(self, *exc):
        pass

    def take(self, surface, how, shape, expect):
        self.n += 1
        size = {"web, 375 wide": (750, 1624), "web, 1440 wide": (1440, 900)}[shape]
        return picture(self.folder / f"{self.n}.png", "Your week", size), "Your week", [], False


class Workers(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()        # a run locks beside its app's set
        self.addCleanup(temp.cleanup)
        self.app = mock.Mock(folder=Path(temp.name) / "set",
                             pairs=[{"surface": f"s{i}", "shape": shape} for shape in ("Duo closed", "iPad", "iPhone") for i in range(45)])
        self.done = set()
        due = lambda app, set_, lane, *_: [p for p in app.pairs if p["shape"] in cli.LANES[lane] and (p["surface"], p["shape"]) not in self.done]
        self.enterContext(mock.patch.object(cli, "owed", due))

    def names(self, pairs):
        return [(p["surface"], p["shape"]) for p in pairs]

    # MEASURES (function): when GitHub starts one Mac of three, that one still takes every owed screen, each once
    # IF RED (2): hold the merge; a device's screens would wait a day for a Mac that never came
    # SEEN RED: fleet-plugin/scripts/shots.py: `if parts[other])[-HELP:]` -> `if parts[other])[:0]`
    def test_a_worker_alone_takes_what_the_others_never_did(self):
        took = []
        while todo := cli.share(self.app, None, "sim", "2/3", now=took[-1][1] if took else None):
            self.assertLessEqual(len(todo), cli.SHARE)
            took += self.names(todo)
            self.done.update(took)
        self.assertEqual(sorted(took), sorted(self.names(self.app.pairs)))

    # MEASURES (function): as many machines are asked for as the pictures need, and no more than leaves the fleet a Mac
    # IF RED (2): hold the merge; other apps' builds would wait behind the pictures, or 135 screens for one machine
    # SEEN RED: fleet-plugin/scripts/shots.py: `min(MACS, 1 + -(-count // 20)) if count else 0` -> `1 + -(-count // 20)`
    def test_the_machines_asked_for_fit_the_work(self):
        self.assertEqual(cli.workers(self.app, None), ["1/4", "2/4", "3/4", "4/4"])
        self.done = {n for n in self.names(self.app.pairs)[3:]}
        self.assertEqual(cli.workers(self.app, None, "sim"), ["1/1"])
        self.done = set(self.names(self.app.pairs))
        self.assertEqual(cli.workers(self.app, None), [])

    # MEASURES (function): two workers on one device take different screens, and one that helps starts at the far end
    # IF RED (2): hold the merge; two Macs would spend their minutes on the same screens
    # SEEN RED: fleet-plugin/scripts/shots.py: `if parts[other])[-HELP:]` -> `if parts[other])[:HELP]`
    def test_workers_side_by_side_do_not_take_the_same_screens(self):
        first, second = (self.names(cli.share(self.app, None, "sim", f"{k}/2", now="iPhone")) for k in (1, 2))
        self.assertFalse(set(first) & set(second))
        self.done = set(second)                                 # the second has none of its own left
        own, helping = (self.names(cli.share(self.app, None, "sim", f"{k}/2", now="iPhone")) for k in (1, 2))
        self.assertEqual(len(helping), cli.HELP)
        self.assertFalse(set(own[:len(own) - cli.HELP]) & set(helping))

    def kinds(self, k, n, **how):
        return sorted({shape for _, shape in self.names(cli.share(self.app, None, "sim", f"{k}/{n}", **how))})

    # MEASURES (function): a fresh Mac takes the iPad first, and each finishes its device before it starts another
    # IF RED (2): hold the merge; iPad pictures would wait for a Mac that has run another device, where no iPad starts
    # SEEN RED: fleet-plugin/scripts/shots.py: `first, own = now if used else "iPad",` -> `first, own = now,`
    def test_a_fresh_mac_takes_the_ipad_and_stays_with_its_device(self):
        self.assertEqual([self.kinds(k, 4) for k in (1, 2, 3, 4)], [["iPad"], ["iPad"], ["iPad"], ["iPhone"]])
        self.assertEqual(self.kinds(1, 1), ["iPad"])
        took = []
        while todo := cli.share(self.app, None, "sim", "2/3", now=cli.device(took[-1][1]) if took else None):
            took += self.names(todo)
            self.done.update(took)
        turns = [a[1] for a, b in zip(took, took[1:] + [("", "")]) if a[1] != b[1]]
        self.assertEqual((turns[0], len(turns)), ("iPad", 3))

    # MEASURES (function): a Mac that has run another device stops when only the iPad is owed, and never turns to it
    # IF RED (2): hold the merge; each used Mac would spend 17 to 21 minutes on iPad simulators that do not start
    # SEEN RED: fleet-plugin/scripts/shots.py: `if (used and now != "iPad") or` -> `if`
    def test_a_used_mac_leaves_the_ipad_to_a_fresh_one(self):
        self.done = {n for n in self.names(self.app.pairs) if n[1] != "iPad"}
        self.assertEqual(self.kinds(2, 4, now="iPhone"), [])
        self.assertEqual(self.kinds(4, 4, used={"Mac"}), [])
        self.assertEqual(self.kinds(4, 4), ["iPad"])                       # fresh, as when the Mac app owed nothing
        self.assertEqual(self.kinds(2, 4, now="iPad", used={"iPad"}), ["iPad"])

    def machine(self, k):
        """The devices worker `k` of 4 photographs, in order, from the whole command: both lanes, one Mac."""
        from shots.lanes import apple
        self.app.pairs += [{"surface": f"m{i}", "shape": "Mac"} for i in range(5)]
        self.app.git.return_value = "c"
        turns = []

        def capture(app, set_, taker, todo, *_):
            turns.extend(d for d in dict.fromkeys(cli.device(p["shape"]) for p in todo) if d not in turns[-1:])
            self.done.update(self.names(todo))

        lane = lambda root, config: Fake(root, config)
        with mock.patch.object(cli.store, "Set") as made, mock.patch.object(cli.store, "pull"), mock.patch.object(cli, "publish"), \
                mock.patch.object(cli, "capture", capture), mock.patch.object(cli, "control"), mock.patch.object(cli, "standing", return_value=[]), \
                mock.patch.object(cli, "with_pillow"), mock.patch.dict(apple.LANES, {"sim": lane, "mac": lane}):
            made.return_value.manifest = {"lanes": {}}
            self.assertEqual(cli.work(self.app, f"{k}/4", 5)[2], [])
        return turns

    # MEASURES (function): the Mac that ran the Mac app does not turn to the iPad, even when nothing else is left
    # IF RED (2): hold the merge; that Mac would lose its minutes on an iPad simulator that does not start
    # SEEN RED: fleet-plugin/scripts/shots.py: `worker=worker, send=send, used=used)` -> `worker=worker, send=send)`
    def test_the_mac_apps_machine_never_turns_to_the_ipad(self):
        self.done = {n for n in self.names(self.app.pairs) if n[1] != "iPad"}
        self.assertEqual(self.machine(4), ["Mac"])

    # MEASURES (function): any other Mac does the iPad before it has run anything else
    # IF RED (2): hold the merge; the iPad would come after another device, where its simulator does not start
    # SEEN RED: fleet-plugin/scripts/shots.py: `first, own = now if used else "iPad",` -> `first, own = now,`
    def test_every_other_machine_takes_the_ipad_before_anything_else(self):
        self.assertEqual(self.machine(3), ["iPad", "Duo", "iPhone", "Mac"])


@unittest.skipUnless(Image, "Pillow is not installed")
class Run(Case):
    def app(self, config):
        repo = self.tmp / "sing"
        for path, text in {**SITE, "tools/shots.json": json.dumps(config)}.items():
            (repo / path).parent.mkdir(parents=True, exist_ok=True)
            (repo / path).write_text(text)
        for args in (["init", "-q"], ["remote", "add", "origin", "https://example.invalid/x/sing.git"], ["add", "-A"], ["commit", "-qm", "c"]):
            subprocess.run(["git", "-C", str(repo), *args], check=True, env=self.env, timeout=30)
        with mock.patch.dict(os.environ, {"SHOTS_HOME": str(self.tmp / "shots")}):
            return cli.App(repo)

    # MEASURES (function): the screens a commit changed are taken as the base drew them, into their own set, and no others
    # IF RED (2): hold the merge; a branch's pictures would have none from the same system to stand beside
    # SEEN RED: fleet-plugin/scripts/shots.py: `old.pairs = [p for p in old.pairs if (p["surface"], p["shape"]) in changed]` -> `old.pairs = []`
    # SEEN RED: fleet-plugin/scripts/shots.py: `        row.pop("file")` -> `        pass`
    # SEEN RED: fleet-plugin/scripts/shots.py: `    with_pillow()       # it may start this command again` -> `    pass                # it may start this command again`
    # RUN: python3 -m unittest discover -s fleet-plugin/tests -p test_shots.py -k test_the_base_is_pictured
    def test_the_base_is_pictured_for_the_screens_a_commit_changed(self):
        app = self.app(CONFIG)
        (app.root / "index.html").write_text(SITE["index.html"].replace("<body>", "<body>\n"))
        subprocess.run(["git", "-C", str(app.root), "commit", "-qam", "d"], check=True, env=self.env, timeout=30)
        with mock.patch.dict(os.environ, {"SHOTS_HOME": str(self.tmp / "shots")}):
            cli.run(cli.App(app.root), "web", make_lane=Fake)
            drawn = store.Set(app.folder)
            drawn.get("view home", "web, 375 wide")["source"] = "a picture published from elsewhere"
            drawn.save()
            # A CI runner's first Python has no Pillow, and the command starts again: nothing may be dropped before that.
            with mock.patch.object(cli, "with_pillow", side_effect=SystemExit), self.assertRaises(SystemExit):
                cli.earlier(cli.App(app.root), "HEAD~1", make_lane=Fake)
            self.assertIn("file", store.Set(app.folder).get("view home", "web, 375 wide"))
            cli.earlier(cli.App(app.root), "HEAD~1", make_lane=Fake)
        self.assertNotIn("elsewhere", store.Set(app.folder).get("view home", "web, 375 wide")["source"])
        rows = store.Set(app.folder / "before").manifest["pairs"]
        self.assertEqual({r["surface"] for r in rows.values() if r.get("file")}, {"view home"})

    # MEASURES (function): a `before` picture another system drew is taken again here
    # IF RED (2): fix it; `before` says nothing is owed, and the merge stays refused until the folder is deleted by hand
    # SEEN RED: fleet-plugin/scripts/shots.py: `                if row and row.get("file") and here not in row.get("source", ""):` -> `                if False:`
    # RUN: python3 -m unittest discover -s fleet-plugin/tests -p test_shots.py -k test_a_before_picture_from_elsewhere
    def test_a_before_picture_from_elsewhere_is_taken_again(self):
        app = self.app(CONFIG)
        (app.root / "index.html").write_text(SITE["index.html"].replace("<body>", "<body>\n"))
        subprocess.run(["git", "-C", str(app.root), "commit", "-qam", "d"], check=True, env=self.env, timeout=30)
        with mock.patch.dict(os.environ, {"SHOTS_HOME": str(self.tmp / "shots")}):
            cli.earlier(cli.App(app.root), "HEAD~1", make_lane=Fake)
            before = store.Set(app.folder / "before")
            before.get("view home", "web, 375 wide")["source"] = "a browser on Plan9"
            before.save()
            cli.earlier(cli.App(app.root), "HEAD~1", make_lane=Fake)
        self.assertNotIn("Plan9", store.Set(app.folder / "before").get("view home", "web, 375 wide")["source"])

    # MEASURES (function): a branch run takes only the screens the branch draws another way, and what it keeps can be filed here
    # IF RED (2): hold the merge; a branch run would take every screen, or a merge would not find its pictures
    # SEEN RED: fleet-plugin/scripts/shots.py: `        if app.only is not None and (surface, shape) not in app.only:` -> `        if False:`
    # SEEN RED: fleet-plugin/scripts/shots.py: `        mine.merge(store.Set(theirs), this_code(app))` -> `        pass`
    def test_a_branch_takes_only_what_it_changed_and_it_can_be_filed(self):
        app = self.app(CONFIG)
        (app.root / "index.html").write_text(SITE["index.html"].replace("<body>", "<body>\n"))
        subprocess.run(["git", "-C", str(app.root), "commit", "-qam", "d"], check=True, env=self.env, timeout=30)
        kept = self.tmp / "artifact"
        with mock.patch.dict(os.environ, {"SHOTS_HOME": str(kept)}):
            branch = cli.App(app.root)
            branch.only = cli.changed_since(branch, "HEAD~1")
            self.assertEqual({surface for surface, _ in branch.only}, {"view home"})
            self.assertEqual(cli.run(branch, "web", make_lane=Fake), (2, 0))       # the other screen was not even tried
        drawn = lambda folder: {r["surface"] for r in store.Set(folder).manifest["pairs"].values() if r.get("file")}
        self.assertEqual(drawn(branch.folder), {"view home"})
        with mock.patch.dict(os.environ, {"SHOTS_HOME": str(self.tmp / "shots")}):
            here = cli.App(app.root)
            self.assertGreater(cli.add(here, [kept]), 0)
        self.assertEqual(drawn(here.folder), {"view home"})

    # MEASURES (function): the jobs a branch run uses cannot write to the repository, so its pictures never replace main's
    # IF RED (3): stop; a branch could publish over the pictures of what is merged
    # SEEN RED: .github/workflows/reusable-shots.yml: `      kinds: ${{ steps.ask.outputs.kinds }}` -> `      contents: write`
    def test_a_branch_run_cannot_publish(self):
        text = (PLUGIN.parent / ".github/workflows/reusable-shots.yml").read_text()
        jobs = dict(re.findall(r"(?ms)^  ([a-z]+):\n(.*?)(?=^  [a-z]+:\n|\Z)", text.split("\njobs:\n")[1]))
        for name in ("branch", "choose", "branchmac"):
            self.assertNotIn("contents: write", jobs[name])
            self.assertNotRegex(jobs[name], r"shots\.py (publish|work|came)")

    # MEASURES (feature): a branch's next run starts from what its earlier runs took, so a large change gets all its pictures
    # IF RED (2): hold the merge; each run would take the same first screens again and never finish
    # SEEN RED: .github/workflows/reusable-shots.yml: `          restore-keys: shots-branch-${{ matrix.kind }}-` -> `          lookup-only: false`
    # RUN: python3 -m unittest discover -s fleet-plugin/tests -p test_shots.py -k test_a_branch_run_starts_from
    def test_a_branch_run_starts_from_what_the_last_one_took(self):
        # SOURCE RULE: only GitHub runs a workflow, so its cache steps are read
        text = (PLUGIN.parent / ".github/workflows/reusable-shots.yml").read_text()
        job = re.search(r"(?ms)^  branchmac:\n(.*?)(?=^  [a-z]+:\n)", text).group(1)
        steps = job.split("\n      - ")
        at = lambda what: next(i for i, step in enumerate(steps) if what in step)
        restore, take, save = steps[at("actions/cache/restore@")], at("shots.py run "), steps[at("actions/cache/save@")]
        self.assertLess(at("actions/cache/restore@"), take)
        self.assertGreater(at("actions/cache/save@"), take)
        self.assertIn("always()", save, "a run that failed or ran out of time would lose its pictures")
        key = re.search(r"\n          key: (.*)", restore).group(1)
        self.assertEqual(re.search(r"\n          key: (.*)", save).group(1), key)
        self.assertIn("github.run_id", key, "a cache is never overwritten, so each run needs its own")
        prefix = re.search(r"\n          restore-keys: (.*)", restore)
        self.assertTrue(prefix and key.startswith(prefix.group(1)), "an earlier run's set would not be found")
        paths = lambda step: re.search(r"(?s)path: \|\n(.*?)\n          key:", step).group(1)
        self.assertEqual(paths(save), paths(restore), "GitHub gives a cache back only for the same paths")

    # MEASURES (function): a run that ends short names the changed screens that still have no picture, and only those
    # IF RED (2): hold the merge; nobody could tell whether to run it again
    # SEEN RED: fleet-plugin/scripts/shots.py: `            still_missing(app, a.lane)` -> `            left(app, a.lane)`
    # RUN: python3 -m unittest discover -s fleet-plugin/tests -p test_shots.py -k test_what_is_still_missing
    def test_what_is_still_missing_is_named(self):
        app = self.app(CONFIG)
        cli.run(app, "web", make_lane=Fake)                                 # view home is kept, view about refused
        out = io.StringIO()
        with contextlib.redirect_stdout(out), mock.patch.dict(os.environ, {"GITHUB_STEP_SUMMARY": "", "SHOTS_HOME": str(app.folder.parent)}), \
                mock.patch.object(cli, "changed_since", lambda app, ref: {(p["surface"], p["shape"]) for p in app.pairs}):
            try:
                code = cli.main(["left", "--root", str(app.root), "--lane", "web", "--since", "HEAD"])    # as the workflow asks
            except Exception as err:
                code = repr(err)
        named = [line for line in out.getvalue().splitlines() if line.startswith("missing  ")]
        self.assertEqual(code, 0, out.getvalue())
        self.assertEqual([line.split(" |")[0] for line in named], ["missing  view about"] * 2, out.getvalue())
        self.assertIn("wrong screen", named[0])

    # MEASURES (feature): a run files each screen that shows its own words and says why another was refused
    # IF RED (3): stop; nothing could be trusted
    # SEEN RED: fleet-plugin/scripts/shots.py: `        elif reason:` -> `        elif not words:`
    def test_a_run_keeps_the_right_screen_and_refuses_the_wrong_one(self):
        app = self.app(CONFIG)
        kept, refused = cli.run(app, "web", make_lane=Fake)
        self.assertEqual((kept, refused), (2, 2))
        rows = store.Set(app.folder).manifest["pairs"]
        self.assertIn("file", rows["view home|web, 375 wide"])
        self.assertNotIn("file", rows["view about|web, 375 wide"])
        self.assertIn("wrong screen", rows["view about|web, 375 wide"]["try"]["reason"])

    # MEASURES (function): the rate a run reports counts the pictures it kept, not the ones it refused
    # IF RED (2): do not quote the rate; Tidbits' Android run said 158 an hour and had kept 68
    # SEEN RED: fleet-plugin/scripts/shots.py: `{kept * 3600 / seconds:.0f}` -> `{(kept + refused) * 3600 / seconds:.0f}`
    def test_the_rate_counts_only_kept_pictures(self):
        self.assertIn(" 68 kept an hour", cli.tallied(15, 20, "android", 797))

    # MEASURES (function): a screen photographed before it was ready is looked at again, and one that is still wrong is refused
    # IF RED (3): stop; the quick look would publish loading screens, or lose every slow one
    # SEEN RED: fleet-plugin/scripts/shots.py: `            elif reason or moving:` -> `            elif False:`
    def test_the_quick_look_keeps_only_what_shows_its_words(self):
        looks = []

        class Quick(Fake):
            def __init__(self, root, config):
                super().__init__(root, config)
                self.words = {}

            def show(self, surface, shape, words):
                self.n += 1
                made = picture(self.folder / f"{self.n}.png", words, {"web, 375 wide": (750, 1624), "web, 1440 wide": (1440, 900)}[shape])
                self.words[made] = words
                return made

            def snap(self, surface, how, shape):
                looks.append(("quick", surface, shape))
                return self.show(surface, shape, "Loading" if shape == "web, 375 wide" else "Your week"), False

            def read(self, made):
                return self.words[made]

            def take(self, surface, how, shape, expect):
                looks.append(("patient", surface, shape))
                return self.show(surface, shape, "Your week"), "Your week", [], False

        app = self.app(CONFIG)
        self.assertEqual(cli.run(app, "web", make_lane=Quick), (2, 2))
        rows = store.Set(app.folder).manifest["pairs"]
        self.assertEqual(rows["view home|web, 375 wide"]["words"], "Your week")
        self.assertIn("wrong screen", rows["view about|web, 1440 wide"]["try"]["reason"])
        self.assertNotIn(("patient", "view home", "web, 1440 wide"), looks)

    # MEASURES (function): a simulator that stops answering costs no screen a try, and a machine that wears out ends its part
    # IF RED (2): hold the merge; a sick GitHub machine would use up every screen's three tries, or sit on them for an hour
    # SEEN RED: fleet-plugin/scripts/shots.py: `        if stuck:` -> `        if False:`
    def test_a_stuck_simulator_leaves_its_screens_owed(self):
        from shots.lanes import apple
        app = self.app(CONFIG)
        lane = apple.SimLane(self.tmp, {"app": {"apple": {"id": "a.app"}}})
        lane.sims, lane.lost, lane.woken, lane.out, lane.simctl, started = {}, 0, set(), self.tmp, "sleep", []
        lane.arrange = lambda udid, shape: []

        def start(name):
            started.append(name)
            lane.sims[name] = (f"u{len(started)}", "a fake")
            return lane.sims[name][0]

        lane.started = start
        stop = lambda *a, **kw: (_ for _ in ()).throw(subprocess.TimeoutExpired("simctl", 1))
        with mock.patch.object(apple, "run", stop):
            tally = cli.collections.Counter()
            set_ = store.Set(app.folder)
            pairs = [p for p in app.pairs if p["surface"] == "view home"] * 2
            cli.capture(app, set_, lane, pairs[:1], "c", time.time() + 60, tally)
            self.assertEqual((dict(tally), set_.manifest["pairs"]), ({}, {}))
            with self.assertRaisesRegex(RuntimeError, "takes no more"):
                cli.capture(app, set_, lane, pairs, "c", time.time() + 60, tally)
        self.assertEqual(len(started), apple.LOSES)

    def duo(self, runtime="27.3"):
        lane = apple.SimLane(self.tmp, {"app": {"apple": {"id": "a.app"}}})
        lane.sims, lane.lost, lane.opened, lane.hinged, lane.out, lane.spent = {}, 0, set(), set(), self.tmp, {}
        if runtime == "27.3":
            lane.hinged.add("u")
        return lane

    # MEASURES (function): the open Duo is photographed from its inner display, after its hinge is opened once, and the
    # hinge is closed again before a closed picture
    # IF RED (2): hold the merge; an open-Duo picture would be a black screen, or a closed one a black screen after it
    # SEEN RED: fleet-plugin/scripts/shots/lanes/apple.py: `return ["--display=3" if wanted else "--display=1"]` -> `return ["--display=1"]`
    # SEEN RED: fleet-plugin/scripts/shots/lanes/apple.py: `            self.opened ^= {udid}` -> `            pass`
    def test_the_duo_is_posed_and_its_lit_display_photographed(self):
        lane, ran = self.duo(), []

        def answer(*cmd, env=None, **kw):
            ran.append(env["TEST_RUNNER_HINGE"])
            return subprocess.CompletedProcess(cmd, 0, "", "")

        with mock.patch.object(apple, "run", answer):
            shown = [lane.arrange("u", shape)[0] for shape in ("Duo closed", "Duo open", "Duo open", "Duo closed")]
        self.assertEqual((shown, ran), (["--display=1", "--display=3", "--display=3", "--display=1"], ["open", "closed"]))
        self.assertEqual(cli.lane_of("Duo open"), "sim")

    # MEASURES (function): a Duo whose runtime cannot open it, or whose hinge test fails, gives no picture and says why
    # IF RED (2): hold the merge; the dark inner display would be filed as the screen
    # SEEN RED: fleet-plugin/scripts/shots/lanes/apple.py: `raise RuntimeError(f"the Duo did not go` -> `print(f"the Duo did not go`
    def test_a_duo_that_does_not_open_says_why(self):
        with self.assertRaisesRegex(RuntimeError, "older than iOS 27.3"):
            self.duo("27.2").arrange("u", "Duo open")
        lane = self.duo()
        refused = subprocess.CompletedProcess([], 65, "Open.swift:12: error: unsupported on this device", "")
        with mock.patch.object(apple, "run", lambda *a, **kw: refused), self.assertRaisesRegex(RuntimeError, "unsupported on this device"):
            lane.arrange("u", "Duo open")
        self.assertEqual(lane.opened, set())

    # MEASURES (function): the runtime a Duo opens on is downloaded when the machine lacks it, and only then
    # IF RED (2): hold the merge; no open-Duo picture could be taken on GitHub's image
    # SEEN RED: fleet-plugin/scripts/shots/lanes/apple.py: `if runtime and version(runtime) >= HINGE:` -> `if runtime:`
    def test_the_runtime_a_duo_opens_on_is_fetched(self):
        lane, ran = self.duo(), []
        have = lambda v: {"version": v, "supportedDeviceTypes": [{"name": "iPhone Duo", "identifier": "duo"}]}
        lane.runtimes = [have("27.2")]
        lane.list_runtimes = lambda: lane.runtimes.insert(0, have("27.3"))
        with mock.patch.object(apple, "run", lambda *cmd, **kw: ran.append(cmd[1])):
            lane.fetch_hinge_runtime("iPhone Duo")
            lane.fetch_hinge_runtime("iPhone Duo")
        self.assertEqual((ran, lane.pick("iPhone Duo")[0]["version"]), (["-downloadPlatform"], "27.3"))

    def came(self, asked, app=None, **said):
        app = app or self.app(CONFIG)
        app.pairs = [{"surface": "PhoneOnly", "shape": "iPhone", "look": "x"}]
        app.config = {**app.config, "routes": {"PhoneOnly": {"apple": {"gallery": True}, "expect": "Hi"}}}
        folder = self.tmp / "said"
        folder.mkdir(exist_ok=True)
        for name, how in said.items():
            (folder / name).write_text(how + "\n")
        with mock.patch.object(cli, "publish") as sent:
            code = cli.came(app, asked, folder)
        return code, sent.called, cli.standing(app, store.Set(app.folder))[0][2]

    # MEASURES (function): a Mac GitHub never gave leaves the run green, and its pictures say why they are still owed
    # IF RED (2): hold the merge; the owner would get an email for each run GitHub had no Mac for, about 20 a day
    # SEEN RED: fleet-plugin/scripts/shots.py: `    return 1 if failed else 0` -> `    return 1 if failed or absent else 0`
    def test_a_mac_that_never_came_does_not_fail_the_run(self):
        code, published, why = self.came(3, one="success", two="cancelled")
        self.assertEqual((code, published), (0, True))
        self.assertIn("GitHub gave no Mac to 2 of 3 jobs", why)

    # MEASURES (function): a Mac that came and failed still fails the run, whatever became of the others
    # IF RED (3): stop; an app that no longer builds would look healthy
    # SEEN RED: fleet-plugin/scripts/shots.py: `if p.read_text().strip() == "failure"]` -> `if p.read_text().strip() == "broken"]`
    def test_a_mac_that_came_and_failed_fails_the_run(self):
        self.assertEqual(self.came(3, one="success", two="failure")[0], 1)

    # MEASURES (function): when every Mac comes, the old reason is taken back
    # IF RED (1): fix in this change; owed pictures would blame a Mac that came
    # SEEN RED: fleet-plugin/scripts/shots.py: `if reason != set_.manifest.get("absent", {}).get("reason", ""):` -> `if reason:`
    def test_the_reason_goes_when_every_mac_came(self):
        app = self.app(CONFIG)
        self.assertIn("no Mac", self.came(2, app, one="success")[2])
        self.assertNotIn("no Mac", self.came(2, app, one="success", two="success")[2])

    # MEASURES (function): the workflow lets only its Mac jobs be absent, and asks each one that came how it went
    # IF RED (2): hold the merge; a run would go red for a missing Mac, or stay green over a broken app
    # SEEN RED: .github/workflows/reusable-shots.yml: `    needs: [owed, native, bench]` -> `    needs: [owed, native]`
    def test_every_mac_job_may_be_absent_and_is_asked_about(self):
        text = (PLUGIN.parent / ".github/workflows/reusable-shots.yml").read_text()
        jobs = dict(re.findall(r"(?ms)^  ([a-z]+):\n(.*?)(?=^  [a-z]+:\n|\Z)", text.split("\njobs:\n")[1]))
        macs = {name for name, body in jobs.items() if "runs-on: xcode" in body} - {"branchmac"}     # a hand-started branch run
        may_be_absent = {name for name, body in jobs.items() if re.search(r"^    continue-on-error: true", body, re.M)}
        says = {name for name, body in jobs.items() if "name: shots-said-" in body}
        asked = set(re.search(r"needs: \[(.*?)\]", jobs["outcome"]).group(1).split(", ")) - {"owed"}
        self.assertEqual((may_be_absent, says, asked), (macs, macs, macs))

    # MEASURES (function): a Mac job that GitHub has not started is taken back by us, before GitHub fails the run for it
    # IF RED (2): hold the merge; CentMemo's run was red with every job that ran green, and the owner is emailed for each
    # SEEN RED: .github/workflows/reusable-shots.yml: `sleep 780` -> `sleep 900`
    # SEEN RED: .github/workflows/reusable-shots.yml: `group: "shots-${{ github.run_id }}-${{ matrix.job }}"` -> `group: "shots-${{ github.run_id }}"`
    def test_a_mac_job_that_never_starts_is_taken_back_in_time(self):
        text = (PLUGIN.parent / ".github/workflows/reusable-shots.yml").read_text()
        jobs = dict(re.findall(r"(?ms)^  ([a-z]+):\n(.*?)(?=^  [a-z]+:\n|\Z)", text.split("\njobs:\n")[1]))
        group = {name: (re.search(r'concurrency: \{ group: "(.*?)"', body) or ["", ""])[1] for name, body in jobs.items()}
        here = {name: re.findall(r"name: shots-here-(.*)", body) for name, body in jobs.items()}
        self.assertLess(int(re.search(r"sleep (\d+)", jobs["waited"])[1]), 14 * 60)
        for name in (name for name, body in jobs.items() if "runs-on: xcode" in body):
            self.assertEqual(group["withdraw"].replace("${{ matrix.job }}", here[name][0]), group[name])

    # MEASURES (function): pictures the bench iPhone owes are counted, so that GitHub builds the app it opens
    # IF RED (2): hold the merge; the bench would wait for a build nobody makes, and say nothing
    # SEEN RED: fleet-plugin/scripts/shots.py: `print(len(owed(app, store.Set(app.folder), a.lane, a.only, a.again)) if` -> `print(0 if`
    def test_what_the_bench_iphone_owes_is_counted(self):
        app = self.app(CONFIG)
        app.config = {**app.config, "app": {"apple": {"id": "a.b"}}}
        said = io.StringIO()
        with mock.patch.object(cli, "App", return_value=app), mock.patch.object(cli, "owed", return_value=[1, 2]), \
                contextlib.redirect_stdout(said):
            cli.main(["due", "--lane", "ios"])
        self.assertEqual(said.getvalue().strip(), "2")

    # MEASURES (function): only a Mac GitHub hosts has its Spotlight switched off, never the owner's when it runs a job
    # IF RED (3): stop; a picture job would switch off search on the owner's own Mac
    # SEEN RED: fleet-plugin/scripts/shots/lanes/apple.py: `    if not verify.github_hosted():` -> `    if not os.environ.get("GITHUB_ACTIONS"):`
    def test_only_githubs_own_mac_is_quieted(self):
        for where, changed in (("self-hosted", False), ("github-hosted", True)):
            with mock.patch.dict(os.environ, {"GITHUB_ACTIONS": "true", "RUNNER_ENVIRONMENT": where}), mock.patch.object(apple, "run") as ran:
                apple.quiet()
            self.assertEqual(any("mdutil" in call.args for call in ran.call_args_list), changed, where)

    # MEASURES (function): a simulator that opens the app and never gives a picture is given up, in the opening check too
    # IF RED (2): hold the merge; the machine would make simulators until GitHub stopped the job, and keep nothing
    # SEEN RED: fleet-plugin/scripts/shots/lanes/apple.py: `            self.lost += 1` -> `            self.lost = 1`
    def test_a_simulator_that_never_gives_a_picture_is_given_up(self):
        from shots.lanes import apple
        app = self.app(CONFIG)
        lane = apple.SimLane(self.tmp, {"app": {"apple": {"id": "a.app"}}})
        lane.sims, lane.lost, lane.woken, lane.out, lane.simctl, started = {}, 0, set(), self.tmp, "simctl", []
        lane.arrange = lambda udid, shape: []

        def start(name):
            started.append(name)
            if len(started) > 5:
                raise AssertionError("it goes on making simulators")
            lane.sims[name] = (f"u{len(started)}", "a fake")
            return lane.sims[name][0]

        def answer(*cmd, timeout=0, **kw):
            if "launch" in cmd:
                return subprocess.CompletedProcess(cmd, 0, f"a.app: {os.getpid()}", "")
            if "screenshot" in cmd:
                raise subprocess.TimeoutExpired("simctl", timeout)
            return subprocess.CompletedProcess(cmd, 0, "", "")

        lane.started = start
        with mock.patch.object(apple, "run", answer), self.assertRaisesRegex(RuntimeError, "takes no more"):
            cli.control(app, lane, app.pairs, "web")
        self.assertEqual(len(started), apple.LOSES)

    # MEASURES (function): when the words asked for are on every screen, the run stops instead of keeping them
    # IF RED (3): stop; every picture would pass whatever it showed
    # SEEN RED: fleet-plugin/scripts/shots.py: `raise Alike(f"the control failed:` -> `print(f"the control failed:`
    def test_a_run_whose_expect_matches_another_screen_keeps_nothing(self):
        config = json.loads(json.dumps(CONFIG))
        config["routes"]["view about"]["expect"] = "Your"
        app = self.app(config)
        with self.assertRaisesRegex(RuntimeError, "control failed"):
            cli.run(app, "web", make_lane=Fake)
        self.assertEqual(store.Set(app.folder).manifest["pairs"], {})

    # MEASURES (function): one screen that closes the app does not cost the pictures of all the others
    # IF RED (2): hold the merge; Bsky's whole closed-Duo set was lost to its first screen, twice
    # SEEN RED: fleet-plugin/scripts/shots.py: `            failed = err` -> `            raise`
    def test_a_first_screen_that_crashes_does_not_end_the_run(self):
        class Crashes(Fake):
            def take(self, surface, *rest):
                if surface == "view about":
                    raise RuntimeError("the app was not running when its picture was taken")
                return super().take(surface, *rest)

        app = self.app(CONFIG)
        app.pairs.sort(key=lambda p: p["surface"] != "view about")
        with mock.patch.object(cli, "owed", side_effect=lambda app, *_, **__: list(app.pairs)):
            try:
                kept, _ = cli.run(app, "web", make_lane=Crashes)
            except RuntimeError as err:
                kept = str(err)
        self.assertEqual(kept, 2)

    # MEASURES (function): a sheet that shows the screen it lies on does not stop the whole run
    # IF RED (2): hold the merge; which screen came first would decide whether a run keeps anything
    # SEEN RED: fleet-plugin/scripts/shots.py: `    if all(not verify.judge(` -> `    if any(not verify.judge(`
    def test_one_other_screen_that_fits_does_not_stop_a_run(self):
        app = self.app(CONFIG)
        shape = "web, 375 wide"
        app.pairs = [{"surface": s, "shape": shape} for s in ("sheet", "under", "apart")]
        app.config = {"routes": {"sheet": {"web": {"open": "/s"}, "expect": "Your"}, "under": {"web": {"open": "/u"}, "expect": "week"},
                                 "apart": {"web": {"open": "/a"}, "expect": "Nowhere"}}}
        try:
            stopped = cli.control(app, Fake(None, None), app.pairs, "web")
        except RuntimeError as err:
            stopped = str(err)
        self.assertIsNone(stopped)

    # MEASURES (function): a machine or build that fails uses up no screen's try, and is not retried for ever
    # IF RED (2): hold the merge; a job would fail the same way every day, or screens would be given up for a machine's fault
    # SEEN RED: fleet-plugin/scripts/shots.py: `broke.get("count", 0) >= store.TRIES` -> `False`
    def test_a_lane_that_will_not_open_is_counted_and_then_left_alone(self):
        config = json.loads(json.dumps(CONFIG))
        app = self.app(config)
        opened = []

        class Broken(Fake):
            def __enter__(self):
                opened.append(1)
                raise RuntimeError("no simulator booted")

        for _ in range(store.TRIES):
            with self.assertRaisesRegex(RuntimeError, "no simulator"):
                cli.run(app, "web", make_lane=Broken)
        try:
            after = cli.run(app, "web", make_lane=Broken)
        except RuntimeError:
            after = "opened the broken lane again"
        self.assertEqual(after, (0, 0))
        self.assertEqual(len(opened), store.TRIES)
        self.assertEqual(store.Set(app.folder).manifest["pairs"], {})


class TakeWhatIsOwed(unittest.TestCase):
    # MEASURES (feature): a Mac asked only for Mac pictures gets to the capture with no simulator app folder
    # IF RED (2): hold the merge; that Mac takes no picture and the run fails
    # SEEN RED: .github/workflows/reusable-shots.yml: `| head -1 || true)` -> `| head -1)`
    def test_no_simulator_app_does_not_end_the_step(self):
        flow = (PLUGIN.parent / ".github/workflows/reusable-shots.yml").read_text()
        line = next(l.strip() for l in flow.splitlines() if l.strip().startswith('app=$(find "$PWD/build/shots-sim-app"'))
        with tempfile.TemporaryDirectory() as tmp:
            done = subprocess.run(["bash", "--noprofile", "--norc", "-eo", "pipefail", "-c", line + '\necho "taking"'], cwd=tmp, capture_output=True, text=True)
        self.assertEqual((done.returncode, done.stdout.strip()), (0, "taking"), "the step ended before a picture was taken")


class WhyNotTaken(unittest.TestCase):
    # MEASURES (copy): a screen whose Mac build failed says so, not that GitHub gave no Mac, until a Mac picture is taken again
    # IF RED (2): hold the merge; a broken build reads as GitHub's shortage, and nobody fixes it
    # EXPECTS: docs/SCREEN-CAPTURE.md "says why the lane did not open"
    # SEEN RED: fleet-plugin/scripts/shots.py: `            elif broken(set_, lane_of(shape)):` -> `            elif False:`
    def test_a_failed_build_is_the_reason_given(self):
        app = mock.Mock(config={"routes": {"view a": {"apple": {}, "expect": "x"}}}, pairs=[{"surface": "view a", "shape": "Mac"}],
                        key=lambda pair: "k")
        with tempfile.TemporaryDirectory() as tmp:
            set_ = store.Set(Path(tmp))
            set_.manifest["absent"] = {"time": 1, "reason": "GitHub gave no Mac to 3 of 4 jobs"}
            set_.manifest["lanes"] = {"mac": {"count": 1, "time": 100, "reason": "the capture build failed: no such scheme"}}
            why = cli.standing(app, set_)[0][2]
            self.assertIn("the capture build failed: no such scheme", why)
            self.assertNotIn("GitHub gave no Mac", why)
            set_.manifest["pairs"]["view b|Mac"] = {"surface": "view b", "shape": "Mac", "file": "b.webp", "time": 200}
            self.assertNotIn("capture build failed", cli.standing(app, set_)[0][2])


class Dates(unittest.TestCase):
    # MEASURES (feature): the pictures' index is written on Windows, whose dates refuse %-d
    # IF RED (2): hold the merge; every Windows picture run fails at publish
    # SEEN RED: fleet-plugin/scripts/shots.py: `{store.day(row['time'])}` -> `{time.strftime('%b %-d', time.localtime(row['time']))}`
    def test_the_index_is_written_where_dates_are_windows_dates(self):
        real = time.strftime

        def windows(form, *when):
            if "%-" in form:
                raise ValueError("Invalid format string")
            return real(form, *when)

        with tempfile.TemporaryDirectory() as tmp:
            app = mock.Mock(pairs=[])
            app.name = "x"
            rows = {"a": {"surface": "view a", "shape": "iPhone", "file": "a.webp", "time": 1_800_000_000}}
            held = mock.Mock(folder=Path(tmp), manifest={"pairs": rows})
            with mock.patch("time.strftime", windows):
                try:
                    cli.index(app, held)
                except ValueError as e:
                    self.fail(f"the index was not written: {e}")
            self.assertIn("iPhone, Jan 15, old", (Path(tmp) / "README.md").read_text())


def setUpModule():
    """A lane writes down what it installed. Never into this computer's own record."""
    home = tempfile.TemporaryDirectory()
    unittest.addModuleCleanup(home.cleanup)
    patch = mock.patch.dict(os.environ, {"SHOTS_HOME": home.name})
    patch.start()
    unittest.addModuleCleanup(patch.stop)


if __name__ == "__main__":
    unittest.main()
