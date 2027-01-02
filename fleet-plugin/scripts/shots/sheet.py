"""A contact sheet: every device one screen runs on, at one scale in points, with the date and state under each."""
from __future__ import annotations

import time
from pathlib import Path

from shots import store

WIDE, GAP, PER_SHEET, HIGH = 2400, 40, 8, 900
POINTS = {"web, 375 wide": 375, "web, 1440 wide": 1440, "TV web": 960, "iPhone": 390, "Android phone": 412, "Mac": 1200, "Apple TV": 960,
          "Android TV": 960, "iPad": 820, "Android tablet": 800}


def make(set_, surface, pairs):
    """pairs: [(shape, state)]. Writes the sheets of a screen into the set and returns their paths."""
    from PIL import Image, ImageDraw, ImageFont
    font = ImageFont.load_default(size=22)
    tiles = []
    for shape, state in pairs:
        row = set_.get(surface, shape)
        if not row or not row.get("file"):
            continue
        with Image.open(set_.folder / row["file"]) as im:
            im = im.convert("RGB")
        points = POINTS.get(shape, 390)
        tiles.append((shape, state, row, im, points))
    out = []
    for n in range(0, len(tiles), PER_SHEET):
        group = tiles[n:n + PER_SHEET]
        scale = min(1.0, (WIDE - 2 * GAP) / max(t[4] for t in group))
        rows, x, line = [], GAP, []
        for shape, state, row, im, points in group:
            width = int(points * scale)
            height = int(im.height * width / im.width)
            if height > HIGH:
                width, height = int(width * HIGH / height), HIGH
            if line and x + width + GAP > WIDE:
                rows.append(line)
                x, line = GAP, []
            line.append((x, width, height, shape, state, row, im))
            x += max(width, 260) + GAP
        rows.append(line)
        total = GAP + sum(max(t[2] for t in line) + 70 + GAP for line in rows)
        sheet = Image.new("RGB", (WIDE, total), (128, 128, 128))
        draw, y = ImageDraw.Draw(sheet), GAP
        for line in rows:
            for x, width, height, shape, state, row, im in line:
                sheet.paste(im.resize((width, height)), (x, y))
                said = store.day(row["time"]) + ("" if state == "current" else f", {state}: the code has changed")
                lines = sum(b[4] != "strip" for b in (row.get("covered") or {}).get("boxes", ()))
                said += f", {lines} line{'s' if lines != 1 else ''} covered" if lines else ""
                draw.text((x, y + height + 8), shape, font=font, fill=(0, 0, 0))
                draw.text((x, y + height + 36), said, font=font, fill=(0, 0, 0))
            y += max(t[2] for t in line) + 70 + GAP
        path = set_.folder / "sheets" / f"{store.slug(surface)}{'' if not n else f'-{n // PER_SHEET + 1}'}.webp"
        path.parent.mkdir(parents=True, exist_ok=True)
        sheet.save(path, "WEBP", quality=88)
        out.append(path)
    return out
