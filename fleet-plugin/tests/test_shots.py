"""shots.py: every screen has a route, a wrong picture is refused, a good one is never lost, and only the screens branch is pushed."""
import json
import os
import plistlib
import subprocess
import sys
import tempfile
import unittest
from datetime import datetime
from pathlib import Path
from unittest import mock

from helpers import PLUGIN, Case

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

    # MEASURES (function): the bench is left alone outside the hours, with the runner off, or on a busy Mac
    # IF RED (3): remove the launch job; it would touch the owner's devices when told not to
    # SEEN RED: fleet-plugin/scripts/shots/benchjob.py: `    if not on():` -> `    if False:`
    def test_the_bench_job_only_runs_when_allowed(self):
        noon, night = datetime(2026, 6, 15, 12), datetime(2026, 6, 15, 21)
        free = {"on": lambda: True, "swap": lambda: 1.0, "load": lambda: (0.5, 0, 0)}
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
    # SEEN RED: fleet-plugin/scripts/shots/lanes/apple.py: `if pid not in (self.ad.app_pids(` -> `if not (self.ad.app_pids(`
    def test_the_persons_own_app_does_not_stand_in_for_the_capture_build(self):
        from shots.lanes import apple

        def devicectl(*args, **kw):
            Path(args[args.index("-j") + 1]).write_text(json.dumps({"result": {"process": {"processIdentifier": 5}}}))
            return mock.Mock(returncode=0)

        lane = apple.DeviceLane(self.tmp, {"app": {"apple": {"id": "a.money"}}})
        lane.out, lane.udid, lane.executable = self.tmp, "u", "Money"
        lane.ad = mock.Mock(devicectl=devicectl, app_pids=lambda udid, name: [9])     # 9 is the real app; 5 has gone
        shot = self.tmp / "shot.png"
        shot.write_bytes(b"x")
        lane.settle = lambda frame, expect: (shot, "Money", False)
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
    def test_the_published_picture_of_this_code_beats_a_newer_one_of_another_branch(self):
        def one(folder, key, when):
            made = store.Set(self.tmp / folder)
            made.keep("Home", "iPhone", picture(self.tmp / f"{folder}.webp", key, (100, 200)), key=key, commit=key, source="s",
                      build="a.shots", size=(100, 200), words=key, hashed="0", now=when)
            return made

        published, here = one("published", "main", 100), one("here", "branch", 200)
        here.merge(published, lambda name, row: row["key"] == "main")
        self.assertEqual(here.get("Home", "iPhone")["key"], "main")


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


class Shards(unittest.TestCase):
    # MEASURES (function): the jobs side by side take every owed screen of a device exactly once
    # IF RED (2): hold the merge; screens would be skipped for ever, or two jobs would spend their time on the same ones
    # SEEN RED: fleet-plugin/scripts/shots.py: `if i % of == mine - 1}` -> `if i % of == 0}`
    def test_the_parts_of_a_device_share_its_screens_without_overlap(self):
        app = mock.Mock(pairs=[{"surface": f"s{i}", "shape": shape} for i in range(45) for shape in ("iPad", "iPhone")])
        parts = [cli.shard(app, "iPad", f"{k}/3") for k in (1, 2, 3)]
        self.assertEqual(sorted(s for part in parts for s in part), sorted(f"s{i}" for i in range(45)))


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
            cli.earlier(cli.App(app.root), "HEAD~1", make_lane=Fake)
        self.assertNotIn("elsewhere", store.Set(app.folder).get("view home", "web, 375 wide")["source"])
        rows = store.Set(app.folder / "before").manifest["pairs"]
        self.assertEqual({r["surface"] for r in rows.values() if r.get("file")}, {"view home"})

    # MEASURES (feature): a run files each screen that shows its own words and says why another was refused
    # IF RED (3): stop; nothing could be trusted
    # SEEN RED: fleet-plugin/scripts/shots.py: `            if reason:` -> `            if not words:`
    def test_a_run_keeps_the_right_screen_and_refuses_the_wrong_one(self):
        app = self.app(CONFIG)
        kept, refused = cli.run(app, "web", make_lane=Fake)
        self.assertEqual((kept, refused), (2, 2))
        rows = store.Set(app.folder).manifest["pairs"]
        self.assertIn("file", rows["view home|web, 375 wide"])
        self.assertNotIn("file", rows["view about|web, 375 wide"])
        self.assertIn("wrong screen", rows["view about|web, 375 wide"]["try"]["reason"])

    # MEASURES (function): when the words asked for are on every screen, the run stops instead of keeping them
    # IF RED (3): stop; every picture would pass whatever it showed
    # SEEN RED: fleet-plugin/scripts/shots.py: `raise RuntimeError(f"the control failed:` -> `print(f"the control failed:`
    def test_a_run_whose_expect_matches_another_screen_keeps_nothing(self):
        config = json.loads(json.dumps(CONFIG))
        config["routes"]["view about"]["expect"] = "Your"
        app = self.app(config)
        with self.assertRaisesRegex(RuntimeError, "control failed"):
            cli.run(app, "web", make_lane=Fake)
        self.assertEqual(store.Set(app.folder).manifest["pairs"], {})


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


if __name__ == "__main__":
    unittest.main()
