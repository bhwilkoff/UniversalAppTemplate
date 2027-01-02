"""A real device's picture is covered before it is stored. The pictures are drawn here, with invented names, and the reader
is a fake that says what stands where and no longer reads what was painted."""
import contextlib
import importlib.util
import io
import json
import sys
import unittest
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


def reasons(*lines, shape="iPad", size=SIZE, public=APP):
    return sorted(b[4] for b in cover.find(read_of(*lines), size, shape, public) if b[4] != "strip")


class Found(unittest.TestCase):
    # MEASURES (function): a name, an address or number, a banner line, and an unsure line are covered, and the app's own are not
    # IF RED (3): stop the bench lanes; somebody else's words would be published
    # SEEN RED: fleet-plugin/scripts/shots/cover.py: `        if id(piece) in unknown:` -> `        if False:`
    # SEEN RED: fleet-plugin/scripts/shots/cover.py: `        elif any(not says(known, c) for c in CONTACT.findall(text)):` -> `        elif False:`
    # SEEN RED: fleet-plugin/scripts/shots/cover.py: `        elif y < down_to * high and x + w > right_of * wide and re.search(r"[^\W\d_]{2}", text) and not says(known, text):` -> `        elif False:`
    # SEEN RED: fleet-plugin/scripts/shots/cover.py: `        elif sure < SURE:` -> `        elif False:`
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


@unittest.skipUnless(Image, "Pillow is not installed")
class Stored(Case):
    # MEASURES (feature): a picture stored before covering is covered with no device, and one that cannot be is dropped
    # IF RED (3): stop publishing; old phone pictures still hold the owner's status column
    # SEEN RED: fleet-plugin/scripts/shots.py: `                stored.unlink(missing_ok=True)` -> `                pass`
    # SEEN RED: fleet-plugin/scripts/shots.py: `                row.update(screened=verify.COVERED, words=verify.flat(words), sha=store.digest(stored),` -> `                row.update(words=verify.flat(words), sha=store.digest(stored),`
    def test_stored_pictures_are_covered(self):
        app = mock.Mock(folder=self.tmp / "set", public=lambda: "Library")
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


if __name__ == "__main__":
    unittest.main()
