"""Is a picture the right screen, and safe to keep? No model decides. The first thing wrong is the reason."""
from __future__ import annotations

import hashlib
import os
import re
from pathlib import Path

PRIVATE = Path.home() / ".humanshaped" / "shots" / "private-words.txt"
SETTLED = 0.995     # the share of pixels two frames must agree on
BLIND = 0.999       # one flat color over this much of the frame is nothing drawn


def private_words(path=None):
    path = Path(path or PRIVATE)
    if not path.is_file():
        return []
    return [w.strip() for w in path.read_text().splitlines() if w.strip() and not w.startswith("#")]


def private_in(words, private, public=""):
    """The first private word a picture shows that the app's own committed code does not already say to everyone."""
    low, known = words.lower(), public.lower()
    return next((w for w in private if w.lower() not in known and re.search(rf"(?<!\w){re.escape(w.lower())}(?!\w)", low)), None)


def same(a, b, top=0.0):
    """The share of pixels two pictures agree on, outside a top strip. 0 when their sizes differ."""
    from PIL import Image, ImageChops
    with Image.open(a) as x, Image.open(b) as y:
        if x.size != y.size:
            return 0.0
        cut = (0, int(x.height * top), x.width, x.height)
        diff = ImageChops.difference(x.convert("RGB").crop(cut), y.convert("RGB").crop(cut)).convert("L")
        counts = diff.histogram()
    return sum(counts[:9]) / max(1, sum(counts))


def blind(picture):
    from PIL import Image
    with Image.open(picture) as im:
        small = im.convert("RGB").resize((128, 128))
    colors = small.getcolors(128 * 128)
    base = max(colors)[1]
    near = sum(n for n, c in colors if all(abs(c[i] - base[i]) <= 6 for i in range(3)))
    return near / (128 * 128) >= BLIND


def twin_hash(picture):
    """A difference hash: pictures of nearly the same thing differ in two bits or fewer."""
    from PIL import Image
    with Image.open(picture) as im:
        px = im.convert("L").resize((17, 16)).tobytes()
    bits = 0
    for row in range(16):
        for col in range(16):
            bits = bits << 1 | (px[row * 17 + col] > px[row * 17 + col + 1])
    return f"{bits:064x}"


def flat(words):
    return re.sub(r"\s+", " ", words).strip()


def judge(picture, words, *, shape, expect, never_says=(), private=(), public="", others=(), front=True, errors=()):
    """None, or why the picture is refused. others: [(surface, its hash, its words)] already kept for this shape that it may not look like."""
    import roster
    words = flat(words)
    if not front:
        return "not in front"
    found = private_in(words, private, public)
    if found:
        return "private"
    if errors:
        return f"script error: {flat(errors[0])[:80]}"
    try:
        wrong = roster.fits(shape, *roster.size(picture))
    except ValueError as err:
        return f"wrong shape: {err}"
    if wrong:
        return f"wrong shape: {wrong}"
    if blind(picture):
        return "blank"
    for said in never_says:
        if said.lower() in words.lower() and not re.search(expect, said, re.I):
            return f"error on screen: {said}"
    if not re.search(expect, words, re.I):
        return f"wrong screen, it says: {' '.join(words.split()[:8]) or 'nothing'}"
    mine = int(twin_hash(picture), 16)
    for surface, hashed, theirs in others:
        if theirs == words and hashed and bin(mine ^ int(hashed, 16)).count("1") <= 2:
            return f"same as {surface}"
    return None


# A photograph of a real device's screen holds whatever is on it, and a published one showed an owner's contacts. The owner's
# own information may show; other people's may not (the owner, December 30, 2026). So a bench lane (`real`) takes the app's own
# screens, from a capture build with invented data, and leaves to GitHub's machines (`sealed`: the whole screen is made for the
# run) every screen that can show someone else. A lane that says neither is refused.
NOT_SEALED = "this lane is not photographed: it is neither a machine made for the run nor a bench device"
OTHERS = re.compile(r"share|picker|choos|contact|message|mail|notif|account|people|person|friend|member|roster|student|invit|"
                    r"sign.?in|log.?in|import|attach|photo|librar|profile|feed|inbox|chat|comment|follow|repl(?:y|ies)|"
                    r"activity.?(?:sheet|view)|system|airdrop|document.?(?:picker|browser)|print.?(?:sheet|panel)", re.I)
# Words only a system prompt writes. One stays over whatever is opened next, and what is behind it can be a map of the home.
DIALOG = re.compile(r"don.?t allow|allow once|allow while using|allow full access|limit access|ask app not to track|"
                    r"would like to (?:find and connect|send you|access|use|track|add)|trust this computer|apple account verification", re.I)
# The letters of a keyboard's rows, or its space bar beside its number key.
KEYBOARD = re.compile(r"\bq ?w ?e ?r ?t ?y|\ba ?s ?d ?f ?g ?h ?j|\b123\b[\s\S]{0,40}\bspace\b|\bspace\b[\s\S]{0,40}\breturn\b", re.I)
# A type that puts the system's own sheet on screen: it lists the people and devices around, whatever it is called.
SYSTEM_SHEET = re.compile(r"\b(?:UIActivityViewController|UIDocumentPickerViewController|UIDocumentInteractionController|"
                          r"SFSafariViewController|MFMailComposeViewController|MFMessageComposeViewController|PHPickerViewController|"
                          r"UIImagePickerController|CNContactPickerViewController|UIPrintInteractionController|NSSharingServicePicker)\b")
SYSTEM_WORDS = ("airdrop", "add to contacts", "edit actions", "suggestions", "recents")     # only the system writes these
NAME = re.compile(r"\b[A-Z][a-z]+(?:[ \t]+[A-Z]\.?)?[ \t]+[A-Z][a-z]+\b")
REAL_SINCE = 1798686000      # December 30, 2026, about 8 PM Mountain: a real device's picture from then on must be screened
SCREENING = 1               # a person looked, or the lane refused every name
COVERED = 2                 # covered and read again (shots/cover.py)
COVERED_SINCE = 1798848000  # January 1, 2027, about 5 PM Mountain: a phone's or tablet's picture from then on must be covered


def shows_others(surface, found):
    """Whether a screen can show other people, so a real device leaves it. A route's `"real": true` or `false` decides over the
    name, for a screen the app draws itself (its own share card) and for one whose name does not say."""
    said = (found or {}).get("how", {}).get("real")
    return not said if said is not None else bool(OTHERS.search(surface))


def system_sheet(pair, files):
    """Whether the screen's own declaration puts a system sheet up. No route's `"real": true` overrides it."""
    path, _, line = pair.get("where", "").rpartition(":")
    if not line.isdigit() or path not in files:
        return False
    text = "\n".join(files[path].split("\n")[int(line) - 1:])
    depth, at = 0, text.find("{")
    for end in range(max(at, 0), len(text)):
        depth += {"{": 1, "}": -1}.get(text[end], 0)
        if at >= 0 and not depth:
            return bool(SYSTEM_SHEET.search(text[:end + 1]))
    return bool(SYSTEM_SHEET.search(text))


def publishable(reason):
    """A reason as it may be kept: it is published, and a refused screen's words can name the people around."""
    reason = re.sub(r",? it says\b.*", "", reason, flags=re.S)
    return re.sub(r"(it did not open): .* (?:was|were) on the screen", r"\1: another app was on the screen", reason)


UNNAMED = "it shows a name that is not in the app's invented data"
SYSTEMS = "it shows what the system draws"        # these two are said of a real device's picture, and of no other
CALENDAR = set("Mon Tue Wed Thu Fri Sat Sun Monday Tuesday Wednesday Thursday Friday Saturday Sunday Jan Feb Mar Apr May Jun "
               "Jul Aug Sep Oct Nov Dec January February March April June July August September October November December".split())


def stranger(words, public):
    """Why a real device's picture may hold someone else, or None: a word only the system writes, or a name that is nowhere in
    the app's code and invented data. A misread refuses, which only leaves the screen to GitHub's simulators."""
    known = " ".join(public.split()).lower()
    if DIALOG.search(words):
        return "a system dialog is on the screen"
    for word in SYSTEM_WORDS:
        if word in words.lower() and word not in known:
            return SYSTEMS
    for name in NAME.findall(words):
        if all(word.rstrip(".") in CALENDAR for word in name.split()):      # "Fri Jan", in an iPad's status bar
            continue
        # Whole words: "Ann Lee" is not known because the app says "Joann Leeds".
        if not re.search(rf"(?<!\w){re.escape(' '.join(name.split()).lower())}(?!\w)", known):
            return UNNAMED
    return None


def github_hosted():
    """A machine GitHub made for this job. The owner's Mac also runs jobs, so GITHUB_ACTIONS alone does not say this."""
    return os.environ.get("GITHUB_ACTIONS") == "true" and os.environ.get("RUNNER_ENVIRONMENT") == "github-hosted"


def real_device(source):
    """Whether a picture's recorded source is a device a person could be using."""
    source = source.split(", still moving")[0]
    return source.endswith(", bench") or (", Android " in source and not source.startswith("GitHub"))


def unpublishable(row, path):
    """Why a stored picture does not leave this computer, or None."""
    covered = row.get("covered")
    if covered and (not Path(path).is_file() or covered.get("sha") != hashlib.sha256(Path(path).read_bytes()).hexdigest()):
        return "its file is not the one that was covered"
    if not real_device(row.get("source") or "") or row.get("time", 0) < REAL_SINCE:
        return None
    # A television's picture is looked at by a person, and a Windows PC reads words with no places.
    by_hand = row.get("shape") in ("Apple TV", "Android TV") or row.get("source", "").startswith("Windows")
    allowed = (COVERED,) if row.get("time", 0) >= COVERED_SINCE and not by_hand else (SCREENING, COVERED)
    return None if row.get("screened") in allowed else "a real device's picture that was not screened for other people"
