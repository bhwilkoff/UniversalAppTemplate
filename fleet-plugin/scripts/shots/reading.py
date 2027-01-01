"""What `ocr` read, as plain text. Labels that stand apart on the screen stay apart: a line is cut where two of its words are
far from each other, lines that stand together follow each other, and an empty line ends such a block. Read as one run of
words, two labels side by side can look like a person's name.

`ocr` prints one line of JSON for each line it read: {"text", "box": [x, y, w, h], "words": [{"text", "box"}]}, in pixels from
the top left. A line that is not JSON stays as it is."""
from __future__ import annotations

import json

APART = 0.6         # of the line's height. The space inside a name is about a quarter of it
NEAR = 0.8          # of the line's height: the most room between two lines of one block


class Read(str):
    """The plain text, which also says where each piece of it stands: [(text, box, how sure)]."""

    pieces = ()


def pieces(row):
    """[(text, box, how sure)] of one read line. A gap that is unknown or negative never cuts: uncut text is refused, the safe side."""
    words, box, sure = row.get("words") or [], row["box"], row.get("sure", 1.0)
    if len(words) < 2 or not all(w.get("box") for w in words):
        return [(row["text"], box, sure)]
    parts = [[words[0]]]
    for before, word in zip(words, words[1:]):
        gap = word["box"][0] - (before["box"][0] + before["box"][2])
        if gap >= APART * box[3]:
            parts.append([])
        parts[-1].append(word)
    if len(parts) == 1:
        return [(row["text"], box, sure)]
    out = []
    for part in parts:
        left, right = part[0]["box"][0], part[-1]["box"][0] + part[-1]["box"][2]
        out.append((" ".join(w["text"] for w in part), [left, box[1], right - left, box[3]], sure))
    return out


def follows(last, line):
    """Whether a line is the next one of the block that ends with `last`."""
    (x, y, w, h), (x2, y2, w2, h2) = last, line
    aligned = abs(x2 - x) <= h or abs((x2 + w2 / 2) - (x + w / 2)) <= h
    return aligned and -0.5 * h < y2 - (y + h) < NEAR * h and abs(h2 - h) <= 0.25 * max(h, h2)


def blocks_of(found):
    """The pieces gathered into blocks, each top to bottom, in the order of their first lines."""
    out = []
    for piece in sorted(found, key=lambda p: (p[1][1] + p[1][3] / 2, p[1][0])):
        block = next((b for b in out if follows(b[-1][1], piece[1])), None)
        if block is None:
            out.append([piece])
        else:
            block.append(piece)
    return out


def text(said):
    found, loose = [], []
    for line in said.splitlines():
        try:
            row = json.loads(line)
            found += pieces(row)
        except (ValueError, TypeError, KeyError, AttributeError):
            loose.append(line)
    if found:
        plain = "\n\n".join(["\n".join(p[0] for p in block) for block in blocks_of(found)] + loose) + "\n"
    else:
        plain = said
    out = Read(plain)
    out.pieces = [] if loose and any(x.strip() for x in loose) else found       # words with no place: none can be trusted
    return out
