"""A real device's picture is covered before it is stored: what is not surely the app's is painted over, and the covered
picture is read again to prove it (docs/maintaining/LOCAL-DEVICES-PLAN.md, step 5A). It fails closed: `Unsafe` deletes.

Who drew a line is decided by where it stands and how the build was made, not by looking for it in the app's source: what a
reader reads is cut, joined, misread, and put together while the app runs, so no search finds all of the app's own words.
- An `invented` build holds no right to anything of the owner's and not the real server's address, and the lane proved both.
  Away from where the system draws, all it shows is its own.
- Where a banner comes, a line stays when the app's words or a simulator's picture of the screen hold it, or when it was seen
  to come and go with the screen (`drawn`). The rest is covered.
- Any other build's lines are covered by what they say, as names, as before.

Not a blur: a blurred or pixelated word can be worked out again. A box is filled with the color at its edge, and a bar in the
middle color of what was there shows that a line stood there."""
from __future__ import annotations

import difflib
import re
from pathlib import Path

from shots import reading, verify

SURE = 0.5          # a line read with less confidence than this is not known to say what was read
LINES, AREA = 0.25, 0.10        # more than this covered, and the picture shows too little of the app
ALIKE = str.maketrans({"\u2014": "-", "\u2013": "-", "\u2019": "'", "\u2018": "'", "\u201c": '"', "\u201d": '"',
                       "\u2022": "-", "\u00b7": "-"})
# What the system draws, as (left, top, width, height) shares of the picture, covered whatever it says. A phone held sideways
# and a television have none.
STATUS = {"iPhone": ((0, 0, 1, .07),), "Android phone": ((0, 0, 1, .07),), "Android tablet": ((0, 0, 1, .04),),
          "iPad": ((0, 0, 1, .03),), "iPad sideways": ((0, 0, 1, .03),)}
# Where the bar was measured, its depth in pixels: on the iPhone 12 the clock ends at 95 and the app starts at 141, so a deeper
# strip cut the tops off its buttons (seven pictures, January 1, 2027).
BAR = {(1170, 2532): 140}
# The Duo's clock, battery, and signal stand in a column at the top right, and what is playing shows beside and above them:
# (left edge, how far down it reaches at least, and with no clock read). Measured on 95 pictures of the real phone open and
# the simulator's closed (January 1, 2027): the column can stand a tenth of the screen lower than usual.
DUO = {"Duo closed": (.80, .245, .30), "Duo open": (.85, .17, .29)}
UNDER = .10         # of the height: the battery and the signal below the clock
CLOCK = re.compile(r"^\d{1,2}:\d\d$")
# Where a banner comes: the top of a phone or tablet, and the top right of a television.
BANNER = {"iPhone": (0, .20), "iPhone sideways": (0, .44), "Duo closed": (0, .20), "Duo open": (0, .25), "iPad": (0, .13),
          "iPad sideways": (0, .17), "Android phone": (0, .20), "Android phone sideways": (0, .44), "Android tablet": (0, .15),
          "Apple TV": (.6, .25), "Android TV": (.6, .25)}
HANDLE = re.compile(r"(?<![\w.])@[A-Za-z_][\w.]{2,}")
# Covered in every build, wherever it stands: a keyboard is the system's, and offers the owner's own address and number.
CONTACT = re.compile(r"[\w.+-]+@[\w-]+\.[\w.]+|(?<!\d)(?:\+?1[ .-]?)?\(?\d{3}\)?[ .-]\d{3}[ .-]\d{4}(?!\d)|"
                     r"\b\d{1,5} (?:[A-Z][a-z]+ ){1,3}(?:Street|St|Avenue|Ave|Road|Rd|Drive|Dr|Lane|Ln|Boulevard|Blvd|Way|Court|Ct)\b")


class Unsafe(RuntimeError):
    """The picture cannot be made safe, so neither it nor its covered copy is kept."""


def plain(words):
    """As words are compared: one space between them, lower case, and every number, dash, dot, and quote alike."""
    words = words.translate(ALIKE)
    return re.sub(r"\d+", "0", " ".join(words.split()).lower())


def says(known, words):
    """Whether `known` holds `words` as whole words."""
    words = plain(words)
    return words in known and bool(re.search(rf"(?<!\w){re.escape(words)}(?!\w)", known))      # an app's code is megabytes long


def holds(known, line):
    """Whether the app says this line, leaving out the marks the reader takes from what stands at its ends (a bullet, a
    chevron, the Back beside a title)."""
    line = re.sub(r"^[^\w'\"]+|[^\w.!?'\")]+$", "", line)
    back = re.match(r"(?i)back\W+", line)
    return bool(line) and (says(known, line) or bool(back) and says(known, line[back.end():]))


def status(size, shape, pieces=()):
    wide, high = size
    if shape not in DUO:
        return [(int(x * wide), int(y * high), int(w * wide), BAR.get((wide, high), int(h * high)), "strip")
                for x, y, w, h in STATUS.get(shape, ())]
    left, least, unread = DUO[shape]
    clocks = [(y + h) / high + UNDER for text, (x, y, w, h), _ in pieces
              if CLOCK.match(text.strip()) and x >= left * wide and y < unread * high]
    down = max([least, *clocks]) if clocks else unread
    return [(int(left * wide), 0, wide - int(left * wide), int(down * high), "strip")]


def names(block, known):
    """The places in one block's pieces that a name nobody knows touches."""
    joined, spans = "", []
    for index, (text, _, _) in enumerate(block):
        spans.append((len(joined), len(joined) + len(text), index))
        joined += text + " "
    out = set()
    for found in verify.NAME.finditer(joined.replace("\n", " ")):
        name = found.group()
        if all(word.rstrip(".") in verify.CALENDAR for word in name.split()) or holds(known, name):
            continue
        touched = {index for start, end, index in spans if start < found.end() and found.start() < end}
        # A title over its line of explanation, or two colors side by side, are the app's own lines and not a name.
        if len(touched) > 1:
            parts = [joined[max(start, found.start()):min(end, found.end())].strip() for start, end, index in spans if index in touched]
            # A payee over its date: a line with a number or a dot between fields is not a wrapped sentence.
            listed = any(re.search(r"\d|\u2022", block[i][0]) for i in touched)
            if all(holds(known, block[i][0]) for i in touched) or listed and all(p in verify.CALENDAR or holds(known, p) for p in parts):
                continue
        out |= touched
    return out


ROUNDS = 3
LASTS = 8           # seconds: longer than a banner stays. One that stays until it is answered is on the next screen too


def banner_place(size, shape, alone=False):
    """(from where across, how far down) a banner comes, in pixels."""
    right_of, down_to = (2, 0) if alone else BANNER.get(shape, (2, 0))
    return right_of * size[0], down_to * size[1]


def among(piece, pieces):
    """Whether `pieces` hold this line at this place, as far as a reader can tell: it seldom reads a line twice alike."""
    text, (x, y, w, h) = plain(piece[0]), piece[1]
    return any(abs(bx - x) <= h and abs(by - y) <= h and difflib.SequenceMatcher(None, text, plain(said)).ratio() >= .8
               for said, (bx, by, _, _), *_ in pieces)


def drawn(looks, between):
    """The lines that come and go with the screen, so the app draws them. `looks` are the readings of one screen: before
    others were opened, after them, and LASTS later. `between` are readings of the others. A banner is gone by the next look, one
    sent again is gone by the third, and one that stays until it is answered is on the other screens too."""
    first, *later = [look.pieces for look in looks]
    if len(later) < 2 or not between:
        return []
    return [piece for piece in first if all(among(piece, look) for look in later)
            and sum(among(piece, other.pieces) for other in between) * 2 < len(between)]


def on_its_side(pieces):
    """Whether the words stand on end: a screen that did not turn with its picture. Its status bar is then up one side, where
    no strip covers it. Measured on 521 pictures: every line of the one that had not turned, and at most one in 19 of any other."""
    words = [box for text, box, _ in pieces if len(re.findall(r"[^\W\d_]", text)) >= 4]
    return sum(h > w for _, _, w, h in words) * 2 > len(words)


def find(read, size, shape, public, alone=False, invented=False, drawn=()):
    """[(x, y, width, height, why)] of what is covered, in pixels. `read` is what `reading.text` gave. `alone` is a lane that
    photographs one window or channel: no status bar and no banner is in its picture. `invented` and `drawn` are told above."""
    pieces = getattr(read, "pieces", None)
    if pieces is None or str(read).strip() and not pieces:
        raise Unsafe("the reader gave no places for its words")
    if on_its_side(pieces):
        raise Unsafe("the screen is drawn on its side")
    known = plain(public)
    out = [] if alone else status(size, shape, pieces)
    strips = len(out)
    right_of, down_to = banner_place(size, shape, alone)
    unknown = set()
    for block in reading.blocks_of(pieces):
        unknown |= {id(block[i]) for i in names(block, known)}
    for piece in pieces:
        text, (x, y, w, h), sure = piece
        letters = re.search(r"[^\W\d_]{2}", text)
        place = y < down_to and x + w > right_of            # where the system can draw over the app
        trusted = invented and not place or place and among(piece, drawn)
        if any(not says(known, c) for c in CONTACT.findall(text)):
            why = "contact"
        elif trusted:
            continue
        elif id(piece) in unknown:
            why = "name"
        elif any(not says(known, c) for c in HANDLE.findall(text)):
            why = "contact"
        elif place and letters and not holds(known, text):
            why = "banner"
        elif sure < SURE and (letters or not invented):     # a button's dots, read as a doubtful word, are no message
            why = "unread"
        else:
            continue
        if any(sx <= x and sy <= y and x + w <= sx + sw and y + h <= sy + sh for sx, sy, sw, sh, _ in out[:strips]):
            continue                    # already under the status cover
        out.append((int(x), int(y), int(w + .999), int(h + .999), why))
    return out


def grown(box, size):
    """A box a quarter of its height larger all round, its width a whole number of twice its height, so that its length says
    little about the word under it."""
    x, y, w, h, why = box
    if why == "strip":
        return x, y, w, h
    more = max(2, h // 4)
    x, y, w, h = x - more, y - more, w + 2 * more, h + 2 * more
    w = -(-w // (2 * h)) * 2 * h
    left, top = max(0, x), max(0, y)
    return left, top, min(size[0] - left, w), min(size[1] - top, h + y - top)


def paint(picture, boxes, into):
    from PIL import Image, ImageDraw, ImageStat
    with Image.open(picture) as opened:
        image = opened.convert("RGB")
    draw = ImageDraw.Draw(image)
    original = image.copy()
    for box in boxes:
        x, y, w, h = grown(box, image.size)
        if w <= 0 or h <= 0:
            continue
        # The middle color of the rows just above, else below: what stands behind the words.
        edge = original.crop((x, y - 1, x + w, y) if y else (x, min(image.height - 1, y + h), x + w, min(image.height, y + h + 1)))
        back = tuple(int(v) for v in ImageStat.Stat(edge).median)
        ink = tuple(int(v) for v in ImageStat.Stat(original.crop((x, y, x + w, y + h))).mean)
        draw.rectangle((x, y, x + w - 1, y + h - 1), fill=back)
        if box[4] != "strip":
            draw.rectangle((x + h // 4, y + int(h * .35), x + w - h // 4, y + int(h * .65)), fill=ink)
    image.save(into, "PNG")
    return into


def seal(read, boxes, size, shape, public, private=(), expect="", **lane):
    """What the row records for a covered picture, from `read`, the reading of the covered picture. Raises Unsafe."""
    again = [b for b in find(read, size, shape, public, **lane) if b[4] != "strip"]
    if again:
        raise Unsafe(f"the covered picture still holds what should be covered ({again[0][4]})")
    if verify.private_in(verify.flat(read), private, public):
        raise Unsafe("the covered picture still holds a private word")
    if expect and not re.search(expect, verify.flat(read), re.I):
        raise Unsafe("the covers hide the screen's own words")
    covered = [b for b in boxes if b[4] != "strip"]
    lines = len(covered) / max(1, len(covered) + len(read.pieces))
    area = sum(w * h for _, _, w, h, _ in (grown(b, size) + ("",) for b in covered)) / (size[0] * size[1])
    if lines > LINES or area > AREA:
        raise Unsafe("too much of the picture would be covered")
    return {"boxes": [list(b) for b in boxes], "lines": round(lines, 3), "area": round(area, 3)}


def apply(picture, read, shape, public, private=(), expect="", **lane):
    """Cover one frame. `read(path)` is the lane's reader, and `lane` is what `find` is told of it (alone, invented, drawn).
    -> (the covered picture, its words, what the row records)."""
    from PIL import Image
    with Image.open(picture) as opened:
        size = opened.size
    into = Path(picture).with_name(Path(picture).stem + "-covered.png")
    try:
        boxes = find(read(picture), size, shape, public, **lane)
        for _ in range(ROUNDS):     # with the rest of a line gone, the reader can find words it did not read the first time
            paint(picture, boxes, into)
            words = read(into)
            again = [b for b in find(words, size, shape, public, **lane) if b[4] != "strip"]
            if not again:
                break
            boxes += again
        return into, words, seal(words, boxes, size, shape, public, private, expect, **lane)
    except BaseException:
        into.unlink(missing_ok=True)
        raise
    finally:
        Path(picture).unlink(missing_ok=True)
