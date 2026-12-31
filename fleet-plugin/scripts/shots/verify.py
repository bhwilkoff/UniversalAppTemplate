"""Is a picture the right screen, and safe to keep? No model decides. The first thing wrong is the reason."""
from __future__ import annotations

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


# A photograph of a real device's screen holds whatever is on it: the system's share sheet and its list of real people, a
# picker, a notification, the keyboard's suggestions, a permission question, the home screen, another app. A published picture
# showed an owner's contacts. Nothing read off the pixels proves a frame is only the app, so a lane takes a picture only when
# it says it is `sealed`: the whole screen is made for this run (GitHub's machines, or a headless browser). Saying nothing is no.
NOT_SEALED = ("real devices are not photographed: a frame cannot be proven to hold only the app. Screens come from GitHub's "
              "simulators and emulators, and from the browser")
REAL_SINCE = 1798686000      # December 30, 2026, about 8 PM Mountain: a picture of a real device taken after this is dropped


def github_hosted():
    """A machine GitHub made for this job. The owner's Mac also runs jobs, so GITHUB_ACTIONS alone does not say this."""
    return os.environ.get("GITHUB_ACTIONS") == "true" and os.environ.get("RUNNER_ENVIRONMENT") == "github-hosted"


def real_device(source):
    """Whether a picture's recorded source is a device a person could be using."""
    source = source.split(", still moving")[0]
    return source.endswith(", bench") or (", Android " in source and not source.startswith("GitHub"))
