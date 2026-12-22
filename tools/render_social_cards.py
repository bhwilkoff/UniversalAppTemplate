#!/usr/bin/env python3
"""Render every social graphic in branding/social/ at every placement size.

    python3 tools/render_social_cards.py                  # all cards
    python3 tools/render_social_cards.py forums-card      # just one

One HTML master per card renders at four aspect ratios, each LAID OUT for
its own shape rather than scaled and cropped. Output goes to
assets/social/<card>-<format>.png.

Formats and why each exists:
  square   1080x1080  square feed posts, profile grid
  portrait 1080x1350  Facebook + Instagram feed — the default placement
  story    1080x1920  Stories / Reels; inset for the platform's UI chrome
  wide     1200x630   link previews, shared-link cards

Headless Chrome, because the masters use the campaign's real webfonts
(Lora + Source Sans Pro) and any other rasterizer substitutes faces.
"""

import pathlib
import re
import sys

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
import agentweb  # noqa: E402

ROOT = pathlib.Path(__file__).resolve().parent.parent
SRC = ROOT / "branding" / "social"
OUT = ROOT / "assets" / "social"

FORMATS = {
    "square": (1080, 1080),
    "portrait": (1080, 1350),
    "story": (1080, 1920),
    "wide": (1200, 630),
    # Facebook Page cover. Uploaded at 2x; Facebook shows 820x312 on
    # desktop and crops to a narrower center on mobile.
    "fbcover": (1640, 624),
}
DEFAULT_FORMATS = ("square", "portrait", "story", "wide")


def formats_for(master):
    """A master may opt into specific formats with
    <meta name="formats" content="fbcover">. Otherwise it gets the four
    post placements — a page cover has no business being rendered as a
    story, and vice versa."""
    # Comments are dropped first: a master that DOCUMENTS the meta tag in a
    # comment must not opt itself into that format.
    text = re.sub(r"<!--.*?-->", "", master.read_text(encoding="utf-8"), flags=re.S)
    head = text[:4000]
    m = re.search(r'<meta\s+name="formats"\s+content="([^"]+)"', head)
    names = (
        [n.strip() for n in m.group(1).split(",")] if m else list(DEFAULT_FORMATS)
    )
    unknown = [n for n in names if n not in FORMATS]
    if unknown:
        sys.exit(f"{master.name}: unknown format(s) {', '.join(unknown)}")
    return names


def render(page, master, fmt, size, out_path):
    page.size(*size)
    page.goto(f"{master.as_uri()}?format={fmt}")     # returns once its webfonts are in
    page.shot(out_path)


def main(argv):
    if not SRC.is_dir():
        sys.exit(f"missing {SRC.relative_to(ROOT)}")
    OUT.mkdir(parents=True, exist_ok=True)

    wanted = set(argv[1:])
    masters = sorted(SRC.glob("*.html"))
    if wanted:
        masters = [m for m in masters if m.stem in wanted]
        if not masters:
            sys.exit(f"no master matches {', '.join(sorted(wanted))}")

    with agentweb.open_page() as page:
        for master in masters:
            for fmt in formats_for(master):
                size = FORMATS[fmt]
                out_path = OUT / f"{master.stem}-{fmt}.png"
                render(page, master, fmt, size, out_path)
                print(f"  wrote assets/social/{out_path.name}  {size[0]}x{size[1]}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv))
