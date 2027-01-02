"""A real device's picture is covered before it is stored. The pictures are drawn here, with invented names, and the reader
is a fake that says what stands where and no longer reads what was painted."""
import contextlib
import importlib.util
import io
import json
import sys
import unittest
from pathlib import Path
from unittest import mock

from helpers import PLUGIN, Case

sys.path[:0] = [str(PLUGIN / "scripts")]
import compare  # noqa: E402
from shots import cover, reading, store, verify  # noqa: E402

try:
    from PIL import Image
except ImportError:
    Image = None

SIZE = (1000, 2000)
spec = importlib.util.spec_from_file_location("shots_cli_cover", PLUGIN / "scripts" / "shots.py")
cli = importlib.util.module_from_spec(spec)
spec.loader.exec_module(cli)

APP = "Tonight Library Settings Question 7 of 9 with Ann Lee"


def read_of(*lines):
    """A reading, as `reading.text` gives one, of lines given as (text, x, y) or (text, x, y, sure)."""
    said = []
    for text, x, y, *sure in lines:
        said.append(json.dumps({"text": text, "box": [x, y, 20 * len(text), 40], "words": [], "sure": sure[0] if sure else 1.0}))
    return reading.text("\n".join(said))


def reasons(*lines, shape="iPad", size=SIZE, public=APP, **lane):
    return sorted(b[4] for b in cover.find(read_of(*lines), size, shape, public, **lane) if b[4] != "strip")


class Found(unittest.TestCase):
    # MEASURES (function): a name, an address or number, a banner line, and an unsure line are covered, and the app's own are not
    # IF RED (3): stop the bench lanes; somebody else's words would be published
    # SEEN RED: fleet-plugin/scripts/shots/cover.py: `        elif id(piece) in unknown:` -> `        elif False:`
    # SEEN RED: fleet-plugin/scripts/shots/cover.py: `        if any(not says(known, c) for c in CONTACT.findall(text)):` -> `        if False:`
    # SEEN RED: fleet-plugin/scripts/shots/cover.py: `        elif place and letters and not holds(known, text):` -> `        elif False:`
    # SEEN RED: fleet-plugin/scripts/shots/cover.py: `        elif sure < SURE and (letters or not invented):     # a button's dots, read as a doubtful word, are no message` -> `        elif False:`
    def test_what_is_not_the_apps_is_covered(self):
        self.assertEqual(reasons(("Agnes Moorehead", 50, 900), ("Ann Lee", 50, 1000), ("call 303-555-0142", 50, 1100),
                                 ("are you coming", 50, 100), ("Question 3 of 10", 500, 100), ("Libr?ry", 50, 1300, 0.3)),
                         ["banner", "contact", "name", "unread"])

    # MEASURES (function): the app's own title over its explanation, its dashes, and the marks beside a line are not covered
    # IF RED (2): fix it; a settings page would be half bars and dropped
    # SEEN RED: fleet-plugin/scripts/shots/cover.py: `            if all(holds(known, block[i][0]) for i in touched) or listed and all(p in verify.CALENDAR or holds(known, p) for p in parts):` -> `            if listed and all(p in verify.CALENDAR or holds(known, p) for p in parts):`
    # SEEN RED: fleet-plugin/scripts/shots/cover.py: `    words = words.translate(ALIKE)` -> `    pass`
    # SEEN RED: fleet-plugin/scripts/shots/cover.py: `    return bool(line) and (says(known, line) or bool(back) and says(known, line[back.end():]))` -> `    return says(known, line)`
    def test_the_apps_own_lines_stay(self):
        public = 'Haptics "Buzz on correct and wrong answers." Play a friend \u2014 higher wins. Duels case salmon, apricot'
        self.assertEqual((reasons(("Haptics", 50, 900), ("Buzz on correct and wrong answers.", 50, 950),
                                  ("Salmon", 50, 1200), ("Apricot", 50, 1250), public=public),
                          reasons(("Play a friend - higher wins.", 50, 80), ("\u2039 Back Duels", 500, 80), public=public)),
                         ([], []))

    # MEASURES (function): a payee in the app's data over a line with its date is not read as one name
    # IF RED (2): fix it; a ledger would be all bars
    # SEEN RED: fleet-plugin/scripts/shots/cover.py: `            listed = any(re.search(r"\d|\u2022", block[i][0]) for i in touched)` -> `            listed = False`
    def test_a_payee_over_its_date_stays(self):
        self.assertEqual(reasons(("Shell", 50, 900), ("Jun 8 \u2022 Gas", 50, 950), public='"Shell", "Gas"'), [])

    # MEASURES (function): a name on two lines of one block is found
    # IF RED (3): stop the bench lanes
    # SEEN RED: fleet-plugin/scripts/shots/cover.py: `    for found in verify.NAME.finditer(joined.replace("\n", " ")):` -> `    for found in []:`
    def test_a_name_that_wraps_is_covered(self):
        self.assertEqual(reasons(("Agnes", 50, 900), ("Moorehead", 50, 950)), ["name", "name"])

    # MEASURES (function): the Duo's column at the top right is always covered: the clock where it usually stands, what is
    #   playing above and beside it, and the whole column when it stands lower or no clock is read
    # IF RED (3): stop the Duo lane; what the owner is listening to would be published
    # SEEN RED: fleet-plugin/scripts/shots/cover.py: `DUO = {"Duo closed": (.80, .245, .30), "Duo open": (.85, .17, .29)}` -> `DUO = {"Duo closed": (.80, .245, .30), "Duo open": (.90, .03, .03)}`
    # SEEN RED: fleet-plugin/scripts/shots/cover.py: `    down = max([least, *clocks]) if clocks else unread` -> `    down = least`
    def test_the_duo_column_is_always_covered(self):
        size = (2853, 2007)

        def covered(x, y, *lines):
            return any(bx <= x <= bx + bw and by <= y <= by + bh
                       for bx, by, bw, bh, why in cover.find(read_of(*lines), size, "Duo open", APP) if why == "strip")

        usual, low = ("6:23", 2660, 100), ("2:45", 2660, 340)
        playing, signal_low, button = (2500, 70), (2700, 530), (2700, 420)
        self.assertEqual([covered(*playing, usual), covered(*button, usual), covered(*signal_low, low), covered(*signal_low)],
                         [True, False, True, True])
        closed = cover.status((1398, 2034), "Duo closed")[0]
        self.assertEqual((closed[0] <= 1200, closed[3] >= 450), (True, True))

    # What a reader gave of five apps' own screens, which no search of their code finds: cut, joined, misread, and put together
    # while the app ran.
    OWN = (("Salmon Apricot Citron Pistachio", 50, 900), ("King Soop", 50, 1000), ("Jun 12 \u2022 Blue Pan Pizza Great meals", 50, 1100),
           ("@anawhitf...", 50, 1200), ("On your bank s website, open Apple Card", 50, 1300), ("\u2022OU", 50, 1400, 0.3))

    # MEASURES (feature): a build that can show only invented data keeps every line of its own, whatever the reader made of it,
    #   and a build that could hold somebody's data is still covered by what its lines say
    # IF RED (3): stop the bench lanes; either the app's own words are hidden and merges are held, or a name is published
    # SEEN RED: fleet-plugin/scripts/shots/cover.py: `        trusted = invented and not place or place and among(piece, drawn)` -> `        trusted = place and among(piece, drawn)`
    # SEEN RED: fleet-plugin/scripts/shots/cover.py: `        trusted = invented and not place or place and among(piece, drawn)` -> `        trusted = not place`
    def test_what_an_invented_build_draws_stays(self):
        self.assertEqual(reasons(*self.OWN, invented=True), [])
        self.assertEqual(reasons(*self.OWN), ["contact", "name", "name", "name", "name", "unread"])

    # MEASURES (function): in an invented build too, a banner's lines, the strip, and an address a keyboard offers are covered
    # IF RED (3): stop the bench lanes; the owner's messages would be published
    # SEEN RED: fleet-plugin/scripts/shots/cover.py: `        trusted = invented and not place or place and among(piece, drawn)` -> `        trusted = invented`
    # SEEN RED: fleet-plugin/scripts/shots/cover.py: `        if any(not says(known, c) for c in CONTACT.findall(text)):` -> `        if False:`
    def test_the_owners_things_are_covered_in_an_invented_build(self):
        banner = (("Agnes Moorehead", 150, 120), ("are you coming tonight", 150, 180))
        for shape in ("iPhone", "iPad", "Duo closed", "Duo open", "Android phone"):
            self.assertEqual(reasons(*banner, ("agnes@example.com", 50, 1800), shape=shape, invented=True), ["banner", "contact", "name"], shape)
            self.assertIn("strip", [b[4] for b in cover.find(read_of(("9:41", 50, 20)), SIZE, shape, APP, invented=True)])

    # MEASURES (feature): at the top of an iPhone 12 the clock is covered, and the app's round buttons under it are whole, the
    #   dots on one of them too
    # IF RED (3): stop the iPhone lane; the clock is published, or every screen has its buttons cut off
    # SEEN RED: fleet-plugin/scripts/shots/cover.py: `BAR = {(1170, 2532): 140}` -> `BAR = {}`
    # SEEN RED: fleet-plugin/scripts/shots/cover.py: `BAR = {(1170, 2532): 140}` -> `BAR = {(1170, 2532): 90}`
    # SEEN RED: fleet-plugin/scripts/shots/cover.py: `        elif sure < SURE and (letters or not invented):     # a button's dots, read as a doubtful word, are no message` -> `        elif sure < SURE:`
    def test_the_bar_ends_where_the_app_starts(self):
        found = cover.find(read_of(("5:25", 108, 55), ("\u2022\u2022\u2022", 1024, 200, 0.3)), (1170, 2532), "iPhone", APP, invented=True)
        self.assertEqual([b[4] for b in found], ["strip"])
        self.assertTrue(95 < found[0][3] < 141, found[0])

    # MEASURES (function): a line that leaves and returns with its screen is the app's. A banner that is gone, one sent again,
    #   one that stays on every screen, and a line no other screen was opened beside are not
    # IF RED (3): stop the bench lanes; a message would be taken for the app's own title
    # SEEN RED: fleet-plugin/scripts/shots/cover.py: `    if len(later) < 2 or not between:` -> `    if False:`
    # SEEN RED: fleet-plugin/scripts/shots/cover.py: `    return [piece for piece in first if all(among(piece, look) for look in later)` -> `    return [piece for piece in first if any(among(piece, look) for look in later)`
    # SEEN RED: fleet-plugin/scripts/shots/cover.py: `            and sum(among(piece, other.pieces) for other in between) * 2 < len(between)]` -> `            ]`
    def test_only_what_comes_and_goes_with_the_screen_is_the_apps(self):
        title, gone, again, stays = ("Jun 12 \u2022 Every visit", 50, 90), ("Mom", 300, 90), ("running late", 300, 150), ("Pay rent", 600, 90)
        looks = [read_of(title, gone, again, stays), read_of(("Jun 12 - Every visit", 52, 92), again, stays), read_of(title, stays)]
        kept = cover.drawn(looks, [read_of(("Story", 50, 90), stays)])
        self.assertEqual([p[0] for p in kept], [title[0]])
        self.assertEqual((cover.drawn(looks, []), cover.drawn(looks[:2], [read_of()])), ([], []))
        self.assertEqual(reasons(title, gone, invented=True, drawn=kept), ["banner"])

    # MEASURES (function): a screen that did not turn with its picture is refused: its clock stands up the side, under no strip
    # IF RED (3): stop the iPhone lane; the owner's clock and signal would be published
    # SEEN RED: fleet-plugin/scripts/shots/cover.py: `    if on_its_side(pieces):` -> `    if False:`
    def test_a_screen_on_its_side_is_unsafe(self):
        lying = "\n".join(json.dumps({"text": t, "box": [x, 300, 40, 20 * len(t)], "words": [], "sure": 1.0})
                          for t, x in (("9:41", 20), ("Settings", 200), ("Library", 400)))
        with self.assertRaisesRegex(cover.Unsafe, "on its side"):
            cover.find(reading.text(lying), (2532, 1170), "iPhone sideways", APP, invented=True)

    # MEASURES (function): words with no places cannot be covered, so the picture is not kept
    # IF RED (3): stop the bench lanes
    # SEEN RED: fleet-plugin/scripts/shots/cover.py: `    if pieces is None or str(read).strip() and not pieces:` -> `    if pieces is None:`
    def test_words_with_no_place_are_unsafe(self):
        try:
            cover.find(reading.text("Agnes Moorehead\n"), SIZE, "iPad", APP)
            said = "kept"
        except cover.Unsafe:
            said = "unsafe"
        self.assertEqual(said, "unsafe")


@unittest.skipUnless(Image, "Pillow is not installed")
class Painted(Case):
    def picture(self, *lines):
        """A white picture with a black bar where each line stands."""
        image = Image.new("RGB", SIZE, "white")
        for text, x, y, *_ in lines:
            image.paste("black", (x, y, x + 20 * len(text), y + 40))
        path = self.tmp / "screen.png"
        image.save(path)
        return path

    def applied(self, lines, reader=None, expect="Library"):
        def honest(path):
            """Reads a line only where its black bar is still whole."""
            with Image.open(path) as image:
                return read_of(*[line for line in lines
                                 if all(image.getpixel((line[1] + dx, line[2] + 5))[:3] == (0, 0, 0) for dx in (2, 20 * len(line[0]) - 3))])
        path = self.picture(*lines)
        try:
            return cover.apply(path, reader or honest, "iPad", APP, expect=expect), path
        except cover.Unsafe as err:
            return str(err), path

    LINES = [("Library", 50, 600), ("Agnes Moorehead", 50, 900)] + [("Tonight", 50, 1000 + 80 * n) for n in range(6)]

    # MEASURES (feature): an unknown name is painted over, its words are nowhere in what is kept, and the first frame is deleted
    # IF RED (3): stop the bench lanes
    # SEEN RED: fleet-plugin/scripts/shots/cover.py: `        draw.rectangle((x, y, x + w - 1, y + h - 1), fill=back)` -> `        pass`
    # SEEN RED: fleet-plugin/scripts/shots/cover.py: `        Path(picture).unlink(missing_ok=True)` -> `        pass`
    def test_a_name_is_painted_over(self):
        result, first = self.applied(self.LINES)
        self.assertIsInstance(result, tuple, result)
        covered, words, record = result
        self.assertEqual(("Agnes" in words, "Library" in words, [b[4] for b in record["boxes"]], first.exists()),
                         (False, True, ["strip", "name"], False))
        with Image.open(covered) as image:
            self.assertNotEqual(image.getpixel((52, 905)), (0, 0, 0))

    # MEASURES (function): if the covered picture still reads as holding the name, nothing is left of it
    # IF RED (3): stop the bench lanes; a box in the wrong place would publish the name
    # SEEN RED: fleet-plugin/scripts/shots/cover.py: `    if again:` -> `    if False:`
    def test_a_cover_that_missed_is_unsafe(self):
        result, _ = self.applied(self.LINES, reader=lambda path: read_of(*self.LINES))
        self.assertEqual(("still holds" in str(result), list(self.tmp.glob("*.png"))), (True, []))

    # MEASURES (function): a name the reader finds only once the rest is covered is covered too
    # IF RED (2): fix it; pictures would be dropped that could be published safely
    # SEEN RED: fleet-plugin/scripts/shots/cover.py: `            boxes += again` -> `            pass`
    def test_a_name_seen_late_is_covered_too(self):
        lines = self.LINES + [("Orson Welles", 50, 1600)]

        def shy(path):
            with Image.open(path) as image:
                whole = [line for line in lines if image.getpixel((line[1] + 2, line[2] + 5))[:3] == (0, 0, 0)]
            if len(whole) == len(lines):
                whole = whole[:-1]          # the last name is missed on the first reading
            return read_of(*whole)

        result, _ = self.applied(lines, reader=shy)
        self.assertIsInstance(result, tuple, result)
        self.assertEqual(sorted(b[4] for b in result[2]["boxes"]), ["name", "name", "strip"])

    # MEASURES (function): a picture a third covered, or one whose own words are gone, is not kept
    # IF RED (2): fix it; pictures that show nothing of the app would be published as the screen
    # SEEN RED: fleet-plugin/scripts/shots/cover.py: `    if lines > LINES or area > AREA:` -> `    if False:`
    # SEEN RED: fleet-plugin/scripts/shots/cover.py: `    if expect and not re.search(expect, verify.flat(read), re.I):` -> `    if False:`
    def test_too_much_covered_is_unsafe(self):
        many = [("Library", 50, 600), ("Agnes Moorehead", 50, 900), ("Orson Welles", 50, 1200), ("Tonight", 50, 1500)]
        self.assertIn("too much", str(self.applied(many)[0]))
        self.assertIn("own words", str(self.applied(self.LINES, expect="Nothing says this")[0]))


class Phone:
    """A phone with a capture build that shows only invented data. A message lies over the first frame of Entry."""
    real = invented = True
    source, build = "iPhone 12, bench", "app.sing.shots"

    def __init__(self, folder, wears_out=False):
        self.folder, self.lines, self.opened, self.wears_out = folder, set(), [], wears_out

    def take(self, surface, how, shape, expect):
        if self.wears_out and len(self.opened) == 2:
            err = RuntimeError("the phone takes no more")
            err.over = True
            raise err
        lines = [(surface, 50, {"Entry": 1500, "Story": 1560}[surface]), ("Agnes Moorehead", 50, 1700)] + [("Tonight", 50, 700 + 80 * n) for n in range(8)]
        lines += [("Jun 12 \u2022 Every visit", 50, 250)] if surface == "Entry" else []
        lines += [("Mom", 50, 180)] if not self.opened else []
        self.opened.append(surface)
        image = Image.new("RGB", (1170, 2532), "white")
        for text, x, y in lines:
            image.paste("black", (x, y, x + 20 * len(text), y + 40))
        path = self.folder / f"{len(self.opened)}.png"
        image.save(path)
        self.lines |= set(lines)
        return path, self.read(path), [], False

    def read(self, path):
        with Image.open(path) as image:
            return read_of(*[line for line in sorted(self.lines, key=lambda line: line[2]) if image.getpixel((line[1] + 2, line[2] + 5))[:3] == (0, 0, 0)])


@unittest.skipUnless(Image, "Pillow is not installed")
class LookedAtAgain(Case):
    def run_with(self, phone, surfaces=("Entry", "Story")):
        pairs = [{"surface": s, "shape": "iPhone", "look": "l", "where": "a.swift:1"} for s in surfaces]
        config = {"app": {"apple": {}}, "routes": {s: {"ios": {"door": {}}, "expect": s} for s in surfaces}}
        app = mock.Mock(folder=self.tmp / "set", config=config, pairs=pairs, files={}, public=lambda: "Tonight", key=lambda pair: "k")
        set_, out = store.Set(app.folder), io.StringIO()
        with contextlib.redirect_stdout(out), mock.patch.object(cover, "LASTS", 0), mock.patch.object(verify, "private_words", lambda: []), \
                mock.patch.object(cli.routes, "route", lambda c, surface, shape: {"how": {}, "expect": surface}):
            try:
                cli.capture(app, set_, phone, pairs, "c", 10 ** 12, cli.collections.Counter())
            except RuntimeError as err:
                out.write(str(err))
        return {row["surface"]: row for row in store.Set(app.folder).manifest["pairs"].values()}, out.getvalue()

    # MEASURES (feature): a screen whose title the app puts together is looked at again beside another screen, and is kept whole,
    #   with the message that lay over it the first time nowhere in it
    # IF RED (3): stop the bench lanes; titles are hidden and merges held, or a message is published
    # SEEN RED: fleet-plugin/scripts/shots.py: `                    drawn = cover.drawn([words, second[1], third[1]], others())` -> `                    drawn = []`
    # SEEN RED: fleet-plugin/scripts/shots.py: `                    Path(third[0]).replace(aside)` -> `                    pass`
    def test_the_apps_title_stays_and_the_message_does_not(self):
        rows, said = self.run_with(Phone(self.tmp))
        self.assertIn("Every visit", rows["Entry"]["words"], said)
        self.assertNotIn("Mom", rows["Entry"]["words"])
        self.assertEqual([[b[4] for b in rows[s]["covered"]["boxes"]] for s in ("Entry", "Story")], [["strip"], ["strip"]])

    # MEASURES (function): when the phone gives up before the second look, the screen is kept with what a banner could be covered
    # IF RED (3): stop the bench lanes; the message would be published, or the run's pictures lost
    # SEEN RED: fleet-plugin/scripts/shots.py: `        keep(pair, aside, words, moving, took + time.time() - began, drawn)` -> `        pass`
    def test_a_phone_that_gives_up_leaves_it_covered(self):
        rows, said = self.run_with(Phone(self.tmp, wears_out=True))
        self.assertIn("takes no more", said)
        self.assertIn("Entry", rows, said)
        self.assertEqual([b[1] for b in rows["Entry"]["covered"]["boxes"]], [0, 180, 250])
        self.assertNotIn("Mom", rows["Entry"]["words"])


@unittest.skipUnless(Image, "Pillow is not installed")
class Stored(Case):
    # MEASURES (feature): a picture stored before covering is covered with no device, and one that cannot be is dropped
    # IF RED (3): stop publishing; old phone pictures still hold the owner's status column
    # SEEN RED: fleet-plugin/scripts/shots.py: `                stored.unlink(missing_ok=True)` -> `                pass`
    # SEEN RED: fleet-plugin/scripts/shots.py: `                row.update(screened=verify.COVERED, words=verify.flat(words), sha=store.digest(stored),` -> `                row.update(words=verify.flat(words), sha=store.digest(stored),`
    def test_stored_pictures_are_covered(self):
        app = mock.Mock(folder=self.tmp / "set", config={"app": {}}, public=lambda: "Library")
        set_ = store.Set(app.folder)
        for name in ("good", "bad"):
            path = self.tmp / f"{name}.webp"
            Image.new("RGB", SIZE, "white" if name == "good" else "black").save(path)
            set_.keep(name, "iPad", path, key="k", commit="c", source="iPad, bench", build="b", size=list(SIZE), words="", hashed=1,
                      screened=verify.SCREENING)

        def read(path):
            with Image.open(path) as image:
                dark = image.getpixel((500, 1500))[0] < 128
            return reading.text("Agnes Moorehead") if dark else read_of(("Library", 50, 600))

        with mock.patch.object(cli, "with_pillow"), contextlib.redirect_stdout(io.StringIO()):
            counts = cli.rescreen(app, read)
        after = store.Set(app.folder)
        kept = after.get("good", "iPad")
        self.assertEqual((counts, kept["screened"], after.get("bad", "iPad").get("file")), ((1, 1), verify.COVERED, None))
        self.assertIsNone(verify.unpublishable(kept, app.folder / kept["file"]))
        self.assertEqual(len(list((app.folder / "p").rglob("*.webp"))), 1)


    # MEASURES (function): a line where a banner comes stays in a stored picture when a simulator's picture of the screen has it,
    #   or a real one that was covered, and one only an uncovered picture showed does not
    # IF RED (2): fix it; every stored title the app puts together would be a bar
    # SEEN RED: fleet-plugin/scripts/shots.py: `                     and (r.get("screened") == verify.COVERED or not verify.real_device(r.get("source") or "")))` -> `                     )`
    # SEEN RED: fleet-plugin/scripts/shots.py: `public + "\\n" + proved(set_, row["surface"]), private,` -> `public, private,`
    def test_what_another_picture_proved_stays(self):
        app = mock.Mock(folder=self.tmp / "set", config={"app": {}}, public=lambda: "Library")
        set_ = store.Set(app.folder)
        path = self.tmp / "a.webp"
        Image.new("RGB", SIZE, "white").save(path)
        for shape, source, words, screened in (("iPhone", "GitHub, iPhone 17 Pro simulator, iOS 27.2", "Jun 12 \u2022 Every visit", 1),
                                               ("Mac", "this Mac, macOS 27, bench", "3 of 9 done", verify.COVERED), ("iPad", "iPad, bench", "Mom", 1)):
            set_.keep("Entry", shape, path, key="k", commit="c", source=source, build="b", size=list(SIZE), words=words, hashed=1,
                      screened=screened, covered={"boxes": []} if screened == verify.COVERED else None)
        lines = [("Library", 50, 600 + 80 * n) for n in range(12)] + [("Jun 12 - Every visit", 50, 90), ("3 of 9 done", 600, 90),
                                                                      ("Mom", 50, 160)]
        seen = []

        def read(path):
            seen.append(path)
            return read_of(*lines[:14 if len(seen) > 1 else 15])
        with mock.patch.object(cli, "with_pillow"), contextlib.redirect_stdout(io.StringIO()):
            cli.rescreen(app, read)
        boxes = store.Set(app.folder).get("Entry", "iPad")["covered"]["boxes"]
        self.assertEqual([b[1] for b in boxes if b[4] != "strip"], [160])


@unittest.skipUnless(Image, "Pillow is not installed")
class Compared(Case):
    # MEASURES (function): a cover on one of two compared pictures is put on both, so it is not read as a change
    # IF RED (2): fix it; a merge would be held for a name the cover took away
    # SEEN RED: fleet-plugin/scripts/compare.py: `    if not before or not after or sorted(boxes[0]) == sorted(boxes[1]):` -> `    if True:`
    def test_a_cover_is_not_a_change(self):
        paths = []
        for name, ink in (("before", "black"), ("after", "white")):
            image = Image.new("RGB", (400, 400), "white")
            image.paste(ink, (100, 100, 200, 120))
            image.save(self.tmp / f"{name}.png")
            paths.append(str(self.tmp / f"{name}.png"))
        before, after = compare.level(*paths, ([], [(100, 100, 100, 20, "name")]), self.tmp / "level")
        with Image.open(before) as one, Image.open(after) as two:
            self.assertEqual(one.getpixel((110, 104)), two.getpixel((110, 104)))

    # MEASURES (function): a stored picture's boxes reach the comparison
    # IF RED (2): fix it; the covers would never be put on the other picture
    # SEEN RED: fleet-plugin/scripts/compare.py: `str(path), system(row), covers(row))` -> `str(path), system(row))`
    def test_a_stored_pictures_boxes_are_read(self):
        path = self.tmp / "a.webp"
        path.write_bytes(b"x")
        store.Set(self.tmp / "set").keep("A", "iPad", path, key="k.1", commit="c", source="iPad, bench", build="b", size=[1, 1],
                                         words="", hashed=1, screened=verify.COVERED, covered={"boxes": [[1, 2, 3, 4, "name"]]})
        got = compare.kept(self.tmp / "set")["A", "iPad", "k"]
        self.assertEqual(got.boxes, [(1, 2, 3, 4, "name")])


class Published(Case):
    # MEASURES (feature): a covered picture whose file was changed does not leave, nor does a new phone picture never covered
    # IF RED (3): stop publishing
    # SEEN RED: fleet-plugin/scripts/shots/verify.py: `    if covered and (not Path(path).is_file() or covered.get("sha") != hashlib.sha256(Path(path).read_bytes()).hexdigest()):` -> `    if False:`
    # SEEN RED: fleet-plugin/scripts/shots/verify.py: `    allowed = (COVERED,) if row.get("time", 0) >= COVERED_SINCE and not by_hand else (SCREENING, COVERED)` -> `    allowed = (SCREENING, COVERED)`
    def test_only_what_was_covered_leaves(self):
        path = self.tmp / "a.webp"
        path.write_bytes(b"as covered")
        set_ = store.Set(self.tmp / "set")
        set_.keep("A", "iPhone", path, key="k", commit="c", source="iPhone, bench", build="b", size=[1, 1], words="", hashed=1,
                  now=verify.COVERED_SINCE + 1, screened=verify.COVERED, covered={"boxes": []})
        row = set_.get("A", "iPhone")
        kept = set_.folder / row["file"]
        self.assertIsNone(verify.unpublishable(row, kept))
        kept.write_bytes(b"something else")
        self.assertIn("not the one", verify.unpublishable(row, kept) or "published")
        old = {"shape": "iPhone", "source": "iPhone, bench", "time": verify.COVERED_SINCE + 1, "screened": verify.SCREENING}
        self.assertIn("not screened", verify.unpublishable(old, kept) or "published")
        self.assertIsNone(verify.unpublishable({**old, "time": verify.COVERED_SINCE - 10}, kept))


class DeletedFrame(Case):
    # MEASURES (function): a lane that deleted its frames and stopped leaves those screens owed, and the run says why it stopped
    # IF RED (2): fix it; the run ends in a crash that hides what the device did
    # SEEN RED: fleet-plugin/scripts/shots.py: `        if not Path(picture).is_file():         ` -> `        if False:         `
    def test_a_deleted_frame_is_not_an_error(self):
        class Spoils(Phone):
            def take(self, *args):
                if len(self.opened) == 2:
                    for path in self.folder.glob("*.png"):
                        path.unlink()
                    err = RuntimeError("something that is not the app floats over it")
                    err.over = True
                    raise err
                return super().take(*args)

        try:
            rows, said = LookedAtAgain.run_with(self, Spoils(self.tmp))
        except FileNotFoundError as err:
            self.fail(f"the run crashed on a frame the lane had deleted: {err}")
        self.assertIn("floats over it", said)
        self.assertIn("its picture was deleted", said)
        self.assertFalse(rows.get("Entry", {}).get("file"))      # it was waiting to be looked at again


if __name__ == "__main__":
    unittest.main()
