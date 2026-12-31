"""Every screen on every device: the list read from an app's code, the reader of its layout, and what holds until each pair has passed.

layout-readings.json is what the readers really answered about the pages in control/, broken one way at a time or not at all."""
import json
import os
import struct
import subprocess
import sys
import unittest
from pathlib import Path
from unittest import mock

from helpers import PLUGIN, Case, decision

sys.path.insert(0, str(PLUGIN / "scripts"))
import grid  # noqa: E402
import layout  # noqa: E402
import purpose  # noqa: E402
import screens  # noqa: E402
import roster  # noqa: E402

REAL = json.loads((Path(__file__).parent / "layout-readings.json").read_text())
APP = {
    "project.yml": "targets:\n  Sing:\n    supportedDestinations: [iOS, macOS]\n    settings:\n      TARGETED_DEVICE_FAMILY: \"1,2\"\n"
                   "      INFOPLIST_KEY_UISupportedInterfaceOrientations_iPhone: UIInterfaceOrientationPortrait\n",
    "apple/App.swift": """@main struct SingApp: App {
    var body: some Scene { WindowGroup { RootView() } }
}
struct RootView: View {
    var body: some View { TabView { Tab("Songs", systemImage: "music.note") { SongsView() }  Tab("You", systemImage: "person") { YouView() } } }
}
""",
    "apple/Songs.swift": """struct SongsView: View {
    @State var open: Song?
    var body: some View {
        List { Text("All Songs"); SongRow() }
            .sheet(item: $open) { song in part(song) }
            .popover(isPresented: $why) { Text("Why this song") }
#if os(macOS)
            .inspector(isPresented: $side) { NotesView() }
#endif
    }
    func part(_ song: Song) -> some View { VStack { PartPane(song: song) } }
}
struct SongRow: View { var body: some View { Text("A song") } }
struct NotesView: View { var body: some View { Text("Notes") } }
struct YouView: View { var body: some View { Text("Your songs"); if ready { Group { EmptyHint() } } } }
struct EmptyHint: View { var body: some View { Text("Nothing yet") } }
struct OldPage: View { var body: some View { Text("Nobody opens this") } }
""",
    "apple/Part.swift": """// The pane beside the words.
struct PartPane: View {
    var body: some View {
        VStack { Text("Your Part"); Button("Start Singing") {}; Text("Voices"); Text("Key Change"); Text("Hear the Tune")
                 Text("Pick a Voice"); Text("Sing Again"); Text("Keep This One"); Text("Count Me In") }
    }
}
""",
    "apple/Tests/PartTests.swift": "struct FakeScreen: View { var body: some View { Text(\"x\") } }\n",
}
MORE = {
    "index.html": "<body><section id=\"view-songs\"><h1>All Songs</h1></section>\n<section id=\"view-about\" hidden><h1>About</h1></section></body>",
    "css/app.css": "h1 { margin: 0 } /* tight */\n",
    "js/app.js": "function renderSongs() { }\nfunction askName() {\n  const box = make();\n  const draw = () => { box.showModal(); };\n  draw();\n}\n",
    "android/app/build.gradle.kts": "android { defaultConfig { applicationId = \"org.sing\" } }",
    "android/app/src/main/java/com/example/sing/Main.kt": """class MainActivity : ComponentActivity() { fun go() { setContent { AppRoot() } } }

@Composable
fun AppRoot() { NavDisplay { entry<Songs> { SongsScreen() } } }

@Composable
fun SongsScreen() { Text("All songs"); if (open) VoiceSheet() }

@Composable
fun VoiceSheet() { ModalBottomSheet(onDismissRequest = {}) { Text("Voices") } }
"""}
RECORD = """## Part

Files: apple/Part.swift
Views: PartPane
From: open
For: sing your part of a song

| Element | Who | Came to | How often | Owner |
| --- | --- | --- | --- | --- |
| Start Singing | a singer | get their lines down | most visits | |
"""
TEXT = {"kind": "edge", "where": "the card, left side", "what": "The words touch the edge of the card", "plain": "yes"}


def pairs(files):
    return {(p["surface"], p["shape"]): p for p in roster.survey(files)}


def png(path, width, height, mark=b""):
    """As much of a PNG as says its size."""
    path.write_bytes(b"\x89PNG\r\n\x1a\n" + struct.pack(">I4sII", 13, b"IHDR", width, height) + mark)
    return path


def reads(*faults, words=("Your Part", "Start Singing"), second="yes"):
    """A reader of pictures that always gives these faults, and the second look's answer. Its control pages are judged right."""
    def ask(model, system, content, schema):
        picture = content[0]
        if "answers" in schema["required"]:
            told = json.loads(content[1]["text"].split("The faults: ", 1)[1])
            return {"answers": [{"fault": f["fault"], "there": second if picture not in CONTROLS else "yes"} for f in told]}, 0
        mine = [] if picture == CONTROLS[0] else [TEXT] if picture == CONTROLS[1] else list(faults)
        return {"faults": mine, "words": list(words)}, 0
    return ask


CONTROLS = [purpose.shown(layout.CONTROL / f"{n}.png") for n in ("right", "broken")]


class Listed(unittest.TestCase):
    # MEASURES (feature): every screen the code can open is on the list by its own name, on the devices that build it: a tab, a sheet whose content is
    # in a function, a popover, an inspector on one system, a route, a page's views, and a dialog. A row, a test, and code nothing opens are not
    # IF RED (3): stop the release; an audit would again miss whatever is left out, and nothing would say so
    # SEEN RED: fleet-plugin/scripts/roster.py: `        out.append(line if all(s[0] for s in stack) else "")` -> `        out.append(line)`
    # SEEN RED: fleet-plugin/scripts/roster.py: `more = inside(whole, word[1], found, deep) if not piece` -> `more = [] if not piece`
    # SEEN RED: fleet-plugin/scripts/roster.py: `views = [route[1].split(".")[-1] if route else f"{name}, {kind}"]` -> `continue`
    def test_every_screen_in_the_code_is_listed(self):
        found = pairs({**APP, **MORE})
        on = lambda shape: sorted(s for s, d in found if d == shape)
        self.assertEqual(on("Duo open"), ["PartPane", "SongsView", "SongsView, popover", "YouView"])
        self.assertEqual(on("Mac"), ["NotesView", "PartPane", "SongsView", "SongsView, popover", "YouView"])
        self.assertEqual(on("Android phone"), ["SongsScreen", "VoiceSheet"])
        self.assertEqual(on("web, 375 wide"), ["dialog askName in app.js", "view about", "view songs"])

    # MEASURES (function): a view that something shows in a way the reader of code does not know is still on the list
    # IF RED (3): stop the release; a new way of opening a screen would hide it from every audit
    # SEEN RED: fleet-plugin/scripts/roster.py: `    for n in sorted(tops):` -> `    for n in ():`
    def test_a_view_opened_another_way_is_listed(self):
        app = {**APP, "apple/App.swift": "@main struct SingApp: App { var body: some Scene { WindowGroup { RootView() } } }\nstruct RootView: View { var body: some View { "
               "TabView { ForEach(tabs) { page($0) } } }\n    func page(_ tab: Int) -> some View { Songbook() }\n}\n"
               "struct Songbook: View { var body: some View { Text(\"Songs by year\") } }\n"}
        self.assertIn(("Songbook", "iPhone"), pairs(app))

    # MEASURES (feature): what the system shows for the app is on the list: a widget and its Android twin, a control, the Top Shelf on a TV alone, a share
    # extension, and an extension's view that nothing names. The Mac has them when the extension is built for it
    # IF RED (3): stop the release; a widget nobody looked at would go to every Home Screen
    # SEEN RED: fleet-plugin/scripts/roster.py: `            if says & TILE:` -> `            if says & {"Widget"}:`
    # SEEN RED: fleet-plugin/scripts/roster.py: `kinds = {n: at for n, at in kinds.items() if (code == "tvOS") ==` -> `kinds = {n: at for n, at in kinds.items() if True or (code == "tvOS") ==`
    # SEEN RED: fleet-plugin/scripts/roster.py: `    for n in sorted(left) if code != "tvOS" else ():` -> `    for n in ():`
    # SEEN RED: fleet-plugin/scripts/roster.py: `if code != "macOS" or mac_too(files):` -> `if True:`
    # SEEN RED: fleet-plugin/scripts/roster.py: `(?:GlanceAppWidget|AppWidgetProvider)` -> `(?:AppWidgetProvider)`
    def test_what_the_system_shows_for_the_app_is_listed(self):
        app = {**APP, **MORE, "project.yml": APP["project.yml"] + "  SingTV:\n    platform: tvOS\n  SingWidgets:\n    type: app-extension\n    platform: iOS\n",
               "apple/SingWidgets/W.swift": 'struct SongWidget: Widget { var body: some WidgetConfiguration { StaticConfiguration(kind: "s") { SongTile() } } }\n'
                                            'struct SongTile: View { var body: some View { Text("Song of the day") } }\n'
                                            'struct SingControl: ControlWidget { var body: some ControlWidgetConfiguration { ControlWidgetButton() { Label("Sing") } } }\n'
                                            'struct Loose: View { var body: some View { Text("Shown by a storyboard") } }\n',
               "apple/TopShelf/P.swift": "class ShelfProvider: TVTopShelfContentProvider { }\n",
               "apple/ShareExtension/S.swift": "class ShareSong: UIViewController { let label = UILabel() }\n",
               "android/app/src/main/java/com/example/sing/Widgets.kt": "class PickWidget : GlanceAppWidget() { fun a() { provideContent { Text(\"Pick\") } } }\n"}
        found = pairs(app)
        on = lambda name: [d for s, d in found if s == name]
        phones = ["iPhone", "Duo open", "Duo closed", "iPad"]
        self.assertEqual((on("SongWidget"), on("SingControl"), on("ShelfProvider"), on("PickWidget")), (phones, phones, ["Apple TV"], ["Android phone", "Android tablet"]))
        self.assertEqual((on("SongTile"), on("Loose"), on("ShareSong")), ([], [*phones, "iPad sideways"], [*phones, "iPad sideways"]))
        self.assertIn("Song of the day", found["SongWidget", "iPhone"]["says"])
        app["project.yml"] = app["project.yml"].replace("platform: iOS\n", "supportedDestinations: [iOS, macOS]\n")
        self.assertIn(("SongWidget", "Mac"), pairs(app))

    # MEASURES (feature): the devices are those the project is built for, with the iPhone Duo open and closed wherever an iPhone is
    # IF RED (3): stop the release; the open Duo, where a broken pane went out, would not be asked for
    # SEEN RED: fleet-plugin/scripts/roster.py: `out.update({"iPhone": "iOS", "Duo open": "iOS", "Duo closed": "iOS"})` -> `out.update({"iPhone": "iOS"})`
    # SEEN RED: fleet-plugin/scripts/roster.py: `if not turns or any("Landscape" in t for t in turns):` -> `if True:`
    def test_the_devices_are_the_projects(self):
        self.assertEqual(list(roster.shapes(APP)), ["iPhone", "Duo open", "Duo closed", "iPad", "iPad sideways", "Mac"])
        self.assertEqual(list(roster.shapes(MORE)), ["Android phone", "Android tablet", "Android phone sideways", "web, 375 wide", "web, 1440 wide"])
        self.assertEqual(roster.shapes({"notes.md": "x"}), {})

    # MEASURES (function): a picture is of the device its size says: an iPad or a closed Duo does not stand in for an open one
    # IF RED (3): stop the release; one picture would pass for every device
    # SEEN RED: fleet-plugin/scripts/roster.py: `return None if duo == shape else` -> `return None if duo or ratio < 2 else`
    # SEEN RED: fleet-plugin/scripts/roster.py: `if duo and shape in ("iPad", "iPad sideways"):` -> `if False:`
    def test_a_picture_is_of_the_device_its_size_says(self):
        for shape, size in (("Duo open", (2853, 2007)), ("Duo closed", (1398, 2034)), ("iPad sideways", (2752, 2064)), ("iPhone", (1170, 2532)),
                            ("web, 375 wide", (750, 1600)), ("Apple TV", (1920, 1080))):
            self.assertIsNone(roster.fits(shape, *size), shape)
        for shape, size in (("Duo open", (2752, 2064)), ("Duo open", (1398, 2034)), ("iPad sideways", (2853, 2007)), ("iPhone", (2532, 1170)),
                            ("web, 375 wide", (1440, 900)), ("iPad", (1170, 2532))):
            self.assertIsNotNone(roster.fits(shape, *size), (shape, size))

    # MEASURES (function): a change asks again only about the screens that draw it, a changed word too: not for a comment, nor for another screen in the file
    # IF RED (3): stop the release; every picture of an app would be asked for after any change, or a changed screen would keep its old pass
    # SEEN RED: fleet-plugin/scripts/roster.py: `"parts": {x: [mark(x), ` -> `"parts": {x: [digest(files.values()), `
    # SEEN RED: fleet-plugin/scripts/roster.py: `for _, _, b in found[x].bodies), *sorted(words(x))]))` -> `for _, _, b in found[x].bodies)]))`
    # SEEN RED: fleet-plugin/scripts/roster.py: `"look": digest(f"{k} {v[0]}" for k, v in s["parts"].items())` -> `"look": ""`
    def test_only_what_draws_a_screen_makes_its_picture_old(self):
        before = pairs(APP)
        old = lambda now: sorted({s for (s, d), p in pairs(now).items() if before[s, d]["look"] != p["look"]})
        change = lambda path, a, b: {**APP, path: APP[path].replace(a, b)}
        self.assertEqual(old(change("apple/Part.swift", "beside the words", "by the words")), [])
        self.assertEqual(old(change("apple/Part.swift", "VStack {", "VStack(spacing: 0) {")), ["PartPane"])
        self.assertEqual(old(change("apple/Part.swift", "Start Singing", "Start Singing Now")), ["PartPane"])
        self.assertEqual(old(change("apple/Songs.swift", 'Text("Nothing yet")', 'Text("Nothing yet").padding(0)')), ["YouView"])


class Scripted(unittest.TestCase):
    # MEASURES (function): each dialog of a script is named for the method that opens it and marked by its own lines, past a pattern that holds `//`
    # IF RED (2): an edit anywhere in the script marks every dialog changed, and a merge asks for pictures of screens nobody touched
    # SEEN RED: fleet-plugin/scripts/roster.py: `    return (BLANKED if script else LITERAL).sub(gone, text)` -> `    return (SCRIPT if script else LITERAL).sub(gone, text)`
    # RUN: python3 -m unittest discover -s fleet-plugin/tests -p test_grid.py -k test_a_pattern_between_slashes
    def test_a_pattern_between_slashes_hides_no_dialog(self):
        script = ("(function () {\n  function sized(url) {\n    return url.replace(/\\/t\\/(w\\d+)\\//, '');\n  }\n"
                  "  const View = {\n    share() {\n      $('menu').showModal();\n    },\n"
                  "    async start({ id,\n                  at = 0 }) {\n      $('player').showModal();\n    },\n  };\n})();\n")
        self.assertEqual(sorted(roster.web({"watch.js": script})), ["dialog share in watch.js", "dialog start in watch.js"])

    # MEASURES (function): a slash in a template that is inside a template takes no backtick with it, so the dialogs after it are still found
    # IF RED (2): an app's dialogs vanish from the list, its routes are refused as no screen, and its pull requests fail
    # SEEN RED: fleet-plugin/scripts/roster.py: `|[^/\\\[\n`])+/[a-z]*"` -> `|[^/\\\[\n])+/[a-z]*"`
    # RUN: python3 -m unittest discover -s fleet-plugin/tests -p test_grid.py -k test_a_slash_in_a_template
    def test_a_slash_in_a_template_in_a_template_hides_no_dialog(self):
        script = ("function count(n, of) {\n  return `<b>${n ? `${n}/${of}` : ''}</b>`;\n}\n"
                  "function bind() {\n  $('menu').showModal();\n}\n"
                  "function page() {\n  return `<p></p>`;\n}\n")
        self.assertEqual(list(roster.web({"app.js": script})), ["dialog bind in app.js"])

    # MEASURES (function): a dialog that a listener opens is marked by the listener's lines, not by the whole script
    # IF RED (2): any edit to the script marks that dialog changed, and a merge asks for a picture of a screen nobody touched
    # SEEN RED: fleet-plugin/scripts/roster.py: `                held.append((-brace, -m.start(), "one", end))` -> `                pass`
    # RUN: python3 -m unittest discover -s fleet-plugin/tests -p test_grid.py -k test_a_dialog_a_listener_opens
    def test_a_dialog_a_listener_opens_is_marked_by_the_listener(self):
        script = ("(function () {\n  let count = 0;\n  $('open').addEventListener('click', () => {\n    $('player').showModal();\n  });\n"
                  "  count += 1;\n})();\n")
        _, start, end = roster.maker(script, script.index(".showModal"))
        self.assertEqual(script[start:end].split("\n")[0].strip(), "$('open').addEventListener('click', () => {")
        self.assertNotIn("count += 1", script[start:end])


class Looked(Case):
    def setUp(self):
        super().setUp()
        self.enterContext(mock.patch.dict(os.environ, {"FLEET_STATE_DIR": str(self.state)}))

    # MEASURES (function): on what the readers really said, the page with words against its cards goes on to the second look for its edges, and so do a
    # cut name and faint words. The right page and one with a focus ring do not
    # IF RED (3): stop the release; the pane the owner found in TestFlight would pass again, or good screens would be held
    # SEEN RED: fleet-plugin/scripts/layout.py: `in s["faults"] if f["kind"] in kinds]` -> `in s["faults"] if f["kind"] not in kinds]`
    def test_the_broken_page_is_seen_and_the_right_one_is_not(self):
        kinds = {name: {f["kind"] for f in layout.likely(seen)} for name, seen in REAL.items()}
        self.assertIn("edge", kinds["broken"])
        self.assertEqual((kinds["cut"], kinds["faint"], kinds["right"], kinds["ring"]), ({"cut"}, {"faint"}, set(), set()))

    # MEASURES (function): two readers who call a fault plain send it on, as do three who name it, and one does not. The second look drops what it does
    # not see, and what it passes over stands. A fault of the last picture is asked about again
    # IF RED (3): stop the release; one odd answer would hold a screen, or a fault would go away with a new picture of it
    # SEEN RED: fleet-plugin/scripts/layout.py: `for s in seen) >= READERS}` -> `for s in seen) >= MOST}`
    # SEEN RED: fleet-plugin/scripts/layout.py: `if answers.get(n, "yes") == "yes"]` -> `if answers.get(n, "no") == "yes"]`
    # SEEN RED: fleet-plugin/scripts/layout.py: `for k in ("kind", "where", "what")} for f in before]` -> `for k in ("kind", "where", "what")} for f in ()]`
    def test_what_stands(self):
        slight = {**TEXT, "plain": "no"}
        seen = lambda *each: [{"faults": f} for f in each]
        self.assertEqual(len(layout.likely(seen([TEXT], [TEXT], []))), 2)
        self.assertEqual(len(layout.likely(seen([slight], [slight], [slight]))), 3)
        self.assertEqual(layout.likely(seen([TEXT], [slight], [])), [])
        picture = png(self.tmp / "a.png", 10, 10)
        stands = lambda ask, before=(): [f["what"] for f in layout.look(picture, "a phone", before, ask)[1]]
        self.assertEqual(len(stands(reads(TEXT))), 3)
        self.assertEqual(stands(reads(TEXT, second="no")), [])
        self.assertEqual(stands(reads(), [{**TEXT, "what": "It was cut"}]), ["It was cut"])
        silent = lambda *a: ({"answers": []}, 0) if "answers" in a[3]["required"] else reads(TEXT)(*a)
        self.assertEqual(len(stands(silent)), 3)

    # MEASURES (feature): no picture is judged by readers that call the broken page right, or the right page broken
    # IF RED (3): stop the release; a reader that sees nothing would pass every screen
    # SEEN RED: fleet-plugin/scripts/layout.py: `    cost = fit(ask)` -> `    cost = 0`
    # SEEN RED: fleet-plugin/scripts/layout.py: `if not any(f["kind"] == "edge" for f in broken) else "")` -> `if False else "")`
    # SEEN RED: fleet-plugin/scripts/layout.py: `which has none: {right[0]['what']}" if right else` -> `which has none" if False else`
    def test_readers_that_cannot_judge_do_not_count(self):
        picture = png(self.tmp / "a.png", 10, 10)
        for blind, why in ((lambda *a: ({"faults": [], "words": []}, 0), "did not see that the words"),
                           (lambda *a: ({"answers": []} if "answers" in a[3]["required"] else {"faults": [TEXT], "words": []}, 0), "which has none")):
            (self.state / "screens" / "control.jsonl").unlink(missing_ok=True)
            with self.assertRaisesRegex(RuntimeError, why):
                layout.read(picture, "a phone", ask=blind)
            self.assertEqual(screens.rows("layout"), [])
            with self.assertRaisesRegex(RuntimeError, why):         # and it is not asked until it says yes
                layout.read(picture, "a phone", ask=reads())

    # MEASURES (function): the first answers about a picture stand, and a new fault to look for is added to them
    # IF RED (3): stop the release; whoever wants a pass could ask until they got one
    # SEEN RED: fleet-plugin/scripts/layout.py: `    if found and all(` -> `    if False and all(`
    def test_nobody_can_ask_again(self):
        picture = png(self.tmp / "a.png", 10, 10)
        first, _ = layout.read(picture, "a phone", ask=reads(TEXT))
        self.assertEqual(layout.read(picture, "a phone", ask=reads())[0], first)
        more, _ = layout.read(picture, "a phone", [{**TEXT, "what": "It was cut"}], reads())
        self.assertEqual({f["what"] for f in more["faults"]}, {TEXT["what"], "It was cut"})


class Grid(Case):
    def setUp(self):
        super().setUp()
        self.enterContext(mock.patch.dict(os.environ, self.env, clear=True))
        self.app = self.tmp / "sing"
        self.app.mkdir()
        self.git("init", "-q")
        self.git("remote", "add", "origin", "https://github.com/o/sing.git")
        self.commit({**APP, purpose.RECORD: RECORD, "AppVersion.xcconfig": "MARKETING_VERSION = 1.2.3\n"})

    def git(self, *args):
        subprocess.run(["git", *args], cwd=self.app, check=True, capture_output=True)

    def commit(self, files):
        for path, text in files.items():
            (self.app / path).parent.mkdir(parents=True, exist_ok=True)
            (self.app / path).write_text(text)
        self.git("add", "-A")
        self.git("commit", "-qm", "x")

    def section(self):
        return purpose.parse((self.app / purpose.RECORD).read_text())["part"]

    def file(self, device="Duo open", size=(2853, 2007), ask=None, mark=b"1", made=0):
        picture = png(self.tmp / f"{device}-{mark.decode()}.png", *size, mark)
        if made:
            os.utime(picture, (made, made))
        return grid.file(self.app, self.section(), f"Part, {device}", str(picture), ask or reads())[0]

    def why(self, shape="Duo open", surface="PartPane"):
        return {(p["surface"], p["shape"]): p["why"] for p in grid.whole(self.app)[0]}[surface, shape]

    def asked(self, clean=True, lost=(), sha=None):
        """What purpose.py files when newcomers have read the last picture."""
        last = screens.rows("cells")[-1]
        screens.add("read", [{"repo": "o/sing", "picture": last["picture"], "screen": "part", "section": sha or self.section()["sha"], "clean": clean,
                              "lost": dict.fromkeys(lost, "x")}])

    # MEASURES (feature): a pair passes only with a picture, no plain fault, and newcomers who could tell what the screen is for; a screen left out of the
    # record, and a change after the picture, are failures and not footnotes
    # IF RED (3): stop the release; "not seen: the open Duo" would ship again
    # SEEN RED: fleet-plugin/scripts/grid.py: `            return "no picture" if section else` -> `            return None if section else`
    # SEEN RED: fleet-plugin/scripts/grid.py: `        if row["look"] != pair["look"]:` -> `        if False:`
    # SEEN RED: fleet-plugin/scripts/grid.py: `        if row["faults"]:` -> `        if False:`
    # SEEN RED: fleet-plugin/scripts/grid.py: `return f"nobody was asked what it is for, on {kind(pair['shape'])}"` -> `return None`
    # SEEN RED: fleet-plugin/scripts/grid.py: `        if not said["clean"]:` -> `        if False:`
    def test_a_pair_passes_only_when_it_was_seen_and_is_right(self):
        self.assertEqual(self.why(), "no picture")
        self.assertIn("no `Views:` line of docs/SCREENS.md names it", self.why(surface="SongsView"))
        self.assertEqual(self.file(ask=reads(TEXT)), ["The words touch the edge of the card (the card, left side)"])
        self.assertIn("The words touch the edge", self.why())
        self.commit({"apple/Part.swift": APP["apple/Part.swift"].replace("VStack {", "VStack(spacing: 9) {")})
        self.assertEqual(self.why(), "it changed after its picture")
        self.assertEqual(self.file(mark=b"2", ask=reads(second="no")), [])
        self.assertEqual(self.why(), "nobody was asked what it is for, on a phone")
        self.asked(clean=False, lost=["Start Singing"])
        self.assertEqual(self.why(), "newcomers did not find Start Singing")
        self.asked()
        self.assertIsNone(self.why())
        self.assertEqual(self.why("Duo closed"), "no picture")
        self.file("Duo closed", (1398, 2034), mark=b"3")
        self.assertIsNone(self.why("Duo closed"))                       # one phone was asked what it is for, and that is enough for phones
        self.file("iPad", (2064, 2752), mark=b"4")
        self.assertEqual(self.why("iPad"), "nobody was asked what it is for, on a tablet")
        self.assertEqual(json.loads((self.state / "screens/grid/sing.json").read_text())["passed"], 2)

    # MEASURES (function): a picture is not filed for a device it is not of, for a screen whose words are not on it, for two screens at once, when it is
    # older than the code, or for a screen the code does not have
    # IF RED (3): stop the release; any picture would fill any gap
    # SEEN RED: fleet-plugin/scripts/grid.py: `    wrong = roster.fits(named[0], *size)` -> `    wrong = None`
    # SEEN RED: fleet-plugin/scripts/grid.py: `        if len(own[p["surface"]]) >= SAYS and not` -> `        if False and not`
    # SEEN RED: fleet-plugin/scripts/grid.py: `    if made >= last:` -> `    if True:`
    # SEEN RED: fleet-plugin/scripts/grid.py: `    strange = [v for v in section["views"] if v.lower() not in known]` -> `    strange = []`
    # SEEN RED: fleet-plugin/scripts/grid.py: `            if not own[p["surface"]] & labels - own.get(other, set()):` -> `            if False:`
    def test_a_picture_of_something_else_is_not_filed(self):
        with self.assertRaisesRegex(ValueError, "not the open iPhone Duo's screen|not a picture of Duo open"):
            self.file(size=(2752, 2064))
        with self.assertRaisesRegex(ValueError, "nothing on this picture is PartPane's own"):
            self.file(ask=reads(words=("All Songs", "A song")))
        with self.assertRaisesRegex(ValueError, "changed after this picture was made"):
            self.file(mark=b"5", made=1_000_000_000)
        with self.assertRaisesRegex(ValueError, "names the devices|one of the devices the app is for"):
            self.file("Apple TV", (1920, 1080))
        self.commit({purpose.RECORD: RECORD.replace("Views: PartPane", "Views: PartPane, SongsView")})
        with self.assertRaisesRegex(ValueError, "nothing on it is SongsView's alone"):
            self.file(mark=b"6")
        self.commit({purpose.RECORD: RECORD.replace("Views: PartPane", "Views: PartPain")})
        with self.assertRaisesRegex(ValueError, "names PartPain, which the code does not have"):
            self.file(mark=b"7")
        self.assertEqual(screens.rows("cells"), [])

    OFF = 'Never on: Duo closed: "the part is not for the closed iPhone Duo"'

    # MEASURES (feature): a pair is taken off only by a line on the main branch, for the devices and the screens it had there. A pull request's own line, a
    # device or a screen added to it, and other words take nothing off
    # IF RED (3): stop the release; an agent could write off the devices it has no picture of
    # SEEN RED: fleet-plugin/scripts/grid.py: `in listed & before and` -> `in listed and`
    # SEEN RED: fleet-plugin/scripts/grid.py: `    return quote == words and` -> `    return`
    # SEEN RED: fleet-plugin/scripts/grid.py: `    if not was or pair["surface"].lower() not in {v.lower() for v in was["views"]}:` -> `    if not was:`
    # SEEN RED: fleet-plugin/scripts/grid.py: `(before, words) = never_line(section), never_line(was)` -> `(before, words) = never_line(section), never_line(section)`
    def test_only_a_line_on_main_takes_a_pair_off(self):
        put = lambda text, main=False: (self.commit({purpose.RECORD: text}), main and self.git("update-ref", "refs/remotes/origin/main", "HEAD"))
        off = RECORD.replace("From: open", f"{self.OFF}\nFrom: open")
        self.git("update-ref", "refs/remotes/origin/main", "HEAD")
        put(off)
        self.assertEqual(self.why("Duo closed"), "no picture")
        self.git("update-ref", "refs/remotes/origin/main", "HEAD")
        self.assertEqual((self.why("Duo closed"), self.why("Duo open"), self.why("iPhone")), (None, "no picture", "no picture"))
        both = 'Never on: Duo closed: "the part and songs are not for the closed Duo or the iPad"'
        put(off.replace(self.OFF, both), main=True)
        self.assertEqual((self.why("Duo closed"), self.why("iPad")), (None, "no picture"))
        put(off.replace(self.OFF, both.replace("Duo closed:", "Duo closed, iPad:")).replace("Views: PartPane", "Views: PartPane, SongsView"))
        self.assertEqual((self.why("Duo closed"), self.why("iPad"), self.why("Duo closed", "SongsView")), (None, "no picture", "no picture"))
        put(off.replace("is not for", "is never for"))
        self.assertEqual(self.why("Duo closed"), "no picture")

    # MEASURES (feature): words the owner typed about something else are no ruling: they have to say no, and name the screen and every device on the line
    # IF RED (3): stop the release; any four words from any day would write off a device
    # SEEN RED: fleet-plugin/scripts/grid.py: `    return bool(words & NO) and` -> `    return`
    # SEEN RED: fleet-plugin/scripts/grid.py: `and device <= words and bool(called(surface)) and called(surface) <= words` -> `and device <= words`
    # SEEN RED: fleet-plugin/scripts/grid.py: `return bool(words & NO) and device <= words and` -> `return bool(words & NO) and`
    # SEEN RED: fleet-plugin/scripts/grid.py: `    said = quote.replace("iphone duo", "duo")` -> `    said = quote`
    # SEEN RED: fleet-plugin/scripts/purpose.py: `if section["never"] and grid.unruled(section, parse(base), said_by_owner or typed):` -> `if False:`
    def test_the_words_name_what_they_take_off(self):
        lands = lambda line, typed=True, base=RECORD: purpose.unproven(RECORD.replace("From: open", f"{line}\nFrom: open"), base, lambda quote: typed) is None
        self.assertTrue(lands(self.OFF))
        self.assertFalse(lands(self.OFF, typed=False))
        self.assertTrue(lands(self.OFF, typed=False, base=RECORD.replace("From: open", f"{self.OFF}\nFrom: open")))
        for line in ('Duo closed: "please do not stop until it works"', 'Duo closed: "the part is not for narrow screens"', 'Duo closed: "it is not for the closed Duo"',
                     'Duo closed: "the part must work on the closed Duo"', 'Duo closed, iPad: "the part is not for the closed Duo"',
                     'iPhone: "the part is not for the closed iPhone Duo"', 'iPad: "the part is not for the iPad sideways"'):
            self.assertFalse(lands(f"Never on: {line}"), line)

    # MEASURES (function): what newcomers said of one screen or one device passes for no other: not for a second screen of the same section, and a pass on the
    # open Duo, or a new picture that nobody was asked about, does not take back a failure on the iPhone
    # IF RED (3): stop the release; one good reading would pass every screen beside it
    # SEEN RED: fleet-plugin/scripts/grid.py: `for s, r in asked[pair["surface"], kind(pair["shape"])].items()` -> `for (n, k), a in asked.items() if k == kind(pair["shape"]) for s, r in a.items()`
    # SEEN RED: fleet-plugin/scripts/grid.py: `        said = about.get(pair["shape"]) or next(` -> `        said = list(about.values())[-1] or next(`
    # SEEN RED: fleet-plugin/scripts/grid.py: `next((r for r in about.values() if not r["clean"]), {"clean": True})` -> `{"clean": True}`
    def test_a_reading_is_of_one_screen_on_one_device(self):
        two = RECORD.replace("Views: PartPane", "Views: PartPane, SongsView")
        self.commit({purpose.RECORD: two})
        self.file(ask=reads(words=("Your Part", "All Songs")))
        self.asked()
        self.assertEqual((self.why(), self.why(surface="SongsView")), (None, None))
        more = APP["apple/Songs.swift"].replace('Text("All Songs")', 'Text("Every Song")')
        self.commit({"apple/Songs.swift": more})
        self.commit({purpose.RECORD: two.replace("PartPane, SongsView", "SongsView")})
        self.file(mark=b"again", ask=reads(words=("Your Part", "Every Song")))
        self.commit({purpose.RECORD: two})
        self.assertEqual((self.why(), self.why(surface="SongsView")), (None, "nobody was asked what it is for, on a phone"))
        self.asked(clean=False, lost=["Start Singing"])
        self.assertEqual((self.why(), self.why(surface="SongsView")), (None, "newcomers did not find Start Singing"))
        self.commit({purpose.RECORD: RECORD})
        self.file("iPhone", (1170, 2532), mark=b"p1")
        self.asked(clean=False, lost=["Start Singing"])
        self.file("Duo closed", (1398, 2034), mark=b"p2")
        self.assertEqual(self.why("Duo closed"), "newcomers did not find Start Singing")
        self.asked()
        self.file("iPhone", (1170, 2532), mark=b"p3")
        self.assertEqual((self.why("iPhone"), self.why("Duo closed")), ("newcomers did not find Start Singing", None))

    # MEASURES (feature): a computer too busy to read the list in time still holds the submission and the audit, before Claude Code would drop the hook
    # IF RED (3): stop the release; a slow day would send a version to a store unseen
    # SEEN RED: fleet-plugin/scripts/grid.py: `return f"The list of screens was not read in {seconds:g} seconds,` -> `return "" and f"`
    # SEEN RED: fleet-plugin/hooks/hooks.json: `"timeout": 90` -> `"timeout": 30`
    def test_a_slow_computer_holds_and_does_not_let_go(self):
        (self.state / "ship").mkdir()
        (self.state / "ship" / "sing-1.2.3.json").write_text("{}")
        self.env["FLEET_GRID_SECONDS"] = "0.01"
        said = decision(self.script("ship_guard.py", {"session_id": "s", "tool_name": "Bash", "cwd": str(self.app), "tool_input": {
            "command": "python3 tools/asc_release.py ship --platform all --submit --notes-file n.txt"}}))[0]
        self.assertIn("was not read in 0.01 seconds", said or "")
        os.environ["FLEET_GRID_SECONDS"] = "0.01"
        self.assertIn("was not read in", screens.unfinished(str(self.app)))
        hooks = [h for part in json.loads((PLUGIN / "hooks/hooks.json").read_text())["hooks"].values() for m in part for h in m["hooks"]]
        for script, flag, waits in (("ship_guard.py", None, 60), ("screens.py", "--stop", 30)):
            limits = [h["timeout"] for h in hooks if any(a.endswith(script) for a in h.get("args", [])) and (flag is None or flag in h["args"])]
            self.assertGreaterEqual(max(limits), waits + 30, script)

    # MEASURES (function): an app whose screens cannot be read from its code is an error, and code that draws nothing is not
    # IF RED (3): stop the release; the day the reader of code breaks, every app would pass with no screens
    # SEEN RED: fleet-plugin/scripts/grid.py: `    if not pairs and roster.shapes(files):` -> `    if False:`
    def test_no_screens_found_is_not_a_pass(self):
        with mock.patch.object(roster, "survey", lambda files: []), self.assertRaisesRegex(RuntimeError, "no screen was found in the code of sing"):
            grid.whole(self.app)
        self.git("rm", "-qr", "apple", "project.yml")
        self.git("commit", "-qm", "x")
        self.assertIsNone(grid.holds_ship(self.app))

    # MEASURES (feature): with the owner's yes on file, a version still does not go to a store while a pair is open, and the owner is not asked before
    # IF RED (3): stop the release; a screen nobody saw on a device could reach a store
    # SEEN RED: fleet-plugin/scripts/ship_guard.py: `        why = unseen(folder)` -> `        why = None`
    # SEEN RED: fleet-plugin/scripts/ship_guard.py: `    elif why := unseen(os.getcwd()):` -> `    elif why := None:`
    def test_no_version_goes_to_a_store_with_a_pair_open(self):
        ship = lambda: decision(self.script("ship_guard.py", {"session_id": "s", "tool_name": "Bash", "cwd": str(self.app), "tool_input": {
            "command": "python3 tools/asc_release.py ship --platform all --submit --notes-file n.txt"}}))[0]
        ask = lambda: self.script("ship_guard.py", "", "--question", cwd=self.app)
        self.assertIn("do not ask the owner yet. Changed since the start, as no earlier version is recorded: 0 of ", ask())
        (self.state / "ship").mkdir()
        (self.state / "ship" / "sing-1.2.3.json").write_text("{}")
        self.assertIn("its screens hold it. Changed since the start, as no earlier version is recorded: 0 of 25 pairs of a screen and a device have passed", ship() or "")
        self.git("rm", "-qr", "apple", "project.yml")
        self.git("commit", "-qm", "x")
        self.assertIsNone(ship())
        (self.state / "ship" / "sing-1.2.3.json").unlink()
        self.assertIn('"questions"', ask())

    # MEASURES (feature): an audit of the app is not finished by a table of a few screens: the session is sent back with what is left, and then the person is
    # told on every report. An audit of one screen or one pull request ends with its table
    # IF RED (3): stop the release; "full design audit" would again mean the screens somebody thought of
    # SEEN RED: fleet-plugin/scripts/screens.py: `if record and owed.get("app") else None` -> `if False else None`
    # SEEN RED: fleet-plugin/scripts/screens.py: `    app = bool(ALL.search(text) or not ONE.search(text))` -> `    app = True`
    def test_an_audit_of_the_app_ends_with_the_grid(self):
        send = lambda flag, **data: json.loads(self.script("screens.py", {"session_id": "s1", "cwd": str(self.app), **data}, flag) or "{}")
        table = "The design audit is done.\n| Screen | Picture | Verdict |\n| --- | --- | --- |\n| Songs | not seen | no picture |"
        said = send("--asked", prompt="Do a full design audit of the app.")["hookSpecificOutput"]["additionalContext"]
        self.assertIn("The list of screens comes from the code", said)
        for _ in range(2):
            held = send("--stop", last_assistant_message=table)
            self.assertEqual(held.get("decision"), "block", held)
            self.assertIn("not finished. 0 of 25 pairs of a screen and a device have passed", held["reason"])
        for _ in range(2):
            self.assertIn("The design audit is NOT finished", send("--stop", last_assistant_message=table).get("systemMessage", ""))
        for small in ("Do a design review of the Songs screen.", "Do a design review of pull request 12."):
            self.assertNotIn("comes from the code", json.dumps(send("--asked", prompt=small)))
            self.assertIn("Design audit: 0 screens graded", send("--stop", last_assistant_message=table).get("systemMessage", ""))

    # MEASURES (feature): a session that opens in an app is told how many pairs are open, without anyone asking
    # IF RED (2): fix before release; the owner would hear of it only on the day of a submission
    # SEEN RED: fleet-plugin/scripts/brief.py: `                (1, screen_line(top)), (2, error_lines(session_id))]` -> `                (2, error_lines(session_id))]`
    def test_a_session_opens_with_the_count(self):
        brief = lambda: self.script("brief.py", {"session_id": "s", "cwd": str(self.app), "source": "resume"})
        self.assertIn("Screens: never counted here", brief())
        grid.whole(self.app)
        self.assertIn("Screens: 25 of 25 pairs of a screen and a device have not passed", brief())
        self.assertIn("grid.py`\n", brief())

    # MEASURES (function): a picture named in the committed record is filed by the command an agent is told to run, and a fault makes that command fail
    # IF RED (3): stop the release; the readings would never reach the grid
    # SEEN RED: fleet-plugin/scripts/layout.py: `    return 1 if wrong else 0` -> `    return 0`
    # SEEN RED: fleet-plugin/scripts/layout.py: `            wrong, cost = filed(a.picture, a.screen)` -> `            wrong, cost = [], 0`
    def test_the_command_files_the_picture(self):
        picture = png(self.tmp / "p.png", 2853, 2007)
        fake = self.tmp / "claude"
        fake.write_text(f"#!{sys.executable}\nimport json, sys\nsent = json.loads(sys.stdin.readline())['message']['content']\n"
                        f"sys.path.insert(0, {str(Path(__file__).parent)!r})\nimport test_grid\n"
                        "schema = json.loads(sys.argv[sys.argv.index('--json-schema') + 1])\n"
                        "said, _ = test_grid.reads(test_grid.TEXT)('', '', sent, schema)\n"
                        "print(json.dumps({'subtype': 'init', 'tools': []}))\nprint(json.dumps({'type': 'result', 'structured_output': said}))\n")
        fake.chmod(0o755)
        done = subprocess.run([sys.executable, str(PLUGIN / "scripts/layout.py"), "read", str(picture), "--screen", "Part, iPhone Duo open"], cwd=self.app,
                              capture_output=True, text=True, env={**self.env, "PATH": f"{self.tmp}{os.pathsep}{self.env['PATH']}"}, timeout=60)
        self.assertEqual((done.returncode, "Fix: The words touch the edge of the card" in done.stdout), (1, True), done.stdout + done.stderr)
        self.assertIn("The words touch the edge", self.why())


if __name__ == "__main__":
    unittest.main()
