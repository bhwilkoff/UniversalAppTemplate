"""Labels that stand apart are read apart, names are known only as whole words, and an old refusal of a real device's
picture no longer holds a screen back from GitHub's machines. No device and no reader program is here."""
import json
import sys
import unittest
import zipfile

from helpers import PLUGIN, Case

sys.path[:0] = [str(PLUGIN / "scripts")]
from shots import reading, store, verify  # noqa: E402
from shots.lanes import android  # noqa: E402

HIGH = 100


def line(y, *words, x=0):
    """A read line as `ocr` prints it: words 100 wide, each given as (text, the gap before it in line heights)."""
    said, at = [], x
    for text, gap in words:
        at += int(gap * HIGH)
        said.append({"text": text, "box": [at, y, 100, HIGH]})
        at += 100
    return json.dumps({"text": " ".join(w["text"] for w in said), "box": [x, y, at - x, HIGH], "words": said})


class Apart(unittest.TestCase):
    # MEASURES (function): two words 0.13 of a line apart stay one line, 0.7 apart become two, and a gap that is negative stays one
    # IF RED (2): fix it; two labels side by side are read as a person's name, and the screen is refused
    # SEEN RED: fleet-plugin/scripts/shots/reading.py: `        if gap >= APART * box[3]:` -> `        if False:`
    # SEEN RED: fleet-plugin/scripts/shots/reading.py: `        if gap >= APART * box[3]:` -> `        if abs(gap) >= 0.1 * box[3]:`
    def test_a_wide_gap_cuts_a_line(self):
        read = [reading.text(line(0, ("Settings", 0), ("Library", gap))).strip() for gap in (0.13, 0.7, -0.9)]
        self.assertEqual(read, ["Settings Library", "Settings\n\nLibrary", "Settings Library"])

    # MEASURES (function): lines that stand together follow each other, each block apart from the next
    # IF RED (1): fix it; a name wrapped onto two lines of one card would be split from itself by the card beside it
    # SEEN RED: fleet-plugin/scripts/shots/reading.py: `        block = next((b for b in out if follows(b[-1][1], piece[1])), None)` -> `        block = None`
    def test_lines_of_one_block_stay_together(self):
        said = "\n".join([line(0, ("Tonight", 0)), line(0, ("Library", 0), x=900), line(120, ("Songs", 0)), line(120, ("Saved", 0), x=900)])
        self.assertEqual(reading.text(said), "Tonight\nSongs\n\nLibrary\nSaved\n")

    # MEASURES (function): a name is known only when the app says it as whole words
    # IF RED (3): stop the bench lanes; a stranger's name inside a longer one of the app's would be published
    # SEEN RED: fleet-plugin/scripts/shots/verify.py: `rf"(?<!\w){re.escape(' '.join(name.split()).lower())}(?!\w)"` -> `re.escape(' '.join(name.split()).lower())`
    def test_a_name_inside_another_is_not_known(self):
        self.assertEqual((verify.stranger("Ann Lee", "Joann Leeds"), verify.stranger("Ann Lee", "with Ann Lee, live")),
                         (verify.UNNAMED, None))


class Shipped(Case):
    # MEASURES (function): what an Android build ships as data counts as the app's own words, and its code does not
    # IF RED (2): fix it; a catalog's own names are refused on every Android picture
    # SEEN RED: fleet-plugin/scripts/shots/lanes/android.py: `name.startswith(("assets/", "res/raw/"))` -> `name.startswith(("assets/",))`
    def test_an_apk_says_what_it_ships(self):
        apk = self.tmp / "a.apk"
        with zipfile.ZipFile(apk, "w") as z:
            for name, said in (("assets/a.json", "Grace Hopper"), ("res/raw/b.txt", "Alan Turing"), ("lib/c.txt", "Nobody Here")):
                z.writestr(name, said)
        self.assertEqual(android.packed(apk), "Grace Hopper\nAlan Turing")


class Freed(Case):
    # MEASURES (feature): a screen a real device refused for a name is owed to GitHub's machines again, and other failures are not
    # IF RED (2): fix it; the Android phone and tablet pictures never come back
    # SEEN RED: fleet-plugin/scripts/shots/store.py: `            del row["try"]` -> `            pass`
    def test_an_old_name_refusal_leaves_github_free(self):
        pairs = {f"{name}|Android phone": {"surface": name, "shape": "Android phone",
                                           "try": {"key": "k", "count": 3, "time": 1, "reason": reason}}
                 for name, reason in (("A", verify.UNNAMED), ("B", verify.SYSTEMS), ("C", "blank"))}
        (self.tmp / "manifest.json").write_text(json.dumps({"version": 1, "pairs": pairs}))
        set_ = store.Set(self.tmp)
        self.assertEqual([set_.due(name, "Android phone", "k") for name in "ABC"], [True, True, False])


if __name__ == "__main__":
    unittest.main()
