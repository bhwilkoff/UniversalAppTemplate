"""Whether something that is not the app's floats over it: picture-in-picture, a call banner, Slide Over, a system alert.
The covers reach only where the system draws (cover.py), and a window can stand anywhere, so nothing in the app's own picture
says whose a part of it is. The app is asked to show nothing instead: the same capture build, opened with `bare.m` loaded, is
one flat color, and everything else on the screen is another's. A screen that cannot be shown bare cannot be vouched for.

The app's own screen is never looked at here, so video and animation in it refuse nothing."""
from __future__ import annotations

from pathlib import Path

SOURCE = Path(__file__).with_name("bare.m")
NAME = "shotsbare.dylib"
ENV = {"DYLD_INSERT_LIBRARIES": f"@executable_path/Frameworks/{NAME}", "APP_SHOTS_BARE": "1", "APP_MUTE": "1"}
NEAR = 8            # of 255: how far a pixel of the bare screen may be from its middle color
MOST = .0002        # of the picture: the share that may differ, about 600 pixels of a phone's
# The home indicator, which the system draws and may not have hidden yet: (left, top, width, height) shares.
INDICATOR = (.28, .975, .44, .025)


def command(into):
    """How the library is compiled for a phone or tablet."""
    return ["xcrun", "--sdk", "iphoneos", "clang", "-arch", "arm64", "-miphoneos-version-min=16.0", "-dynamiclib", "-fobjc-arc",
            "-framework", "UIKit", "-framework", "Foundation", "-install_name", f"@executable_path/Frameworks/{NAME}",
            "-o", str(into), str(SOURCE)]


def over(picture, covered=()):
    """Why this frame of the bare screen is not clean, or None. `covered` are the boxes (x, y, width, height, ...) that every
    picture from this device has painted over."""
    from PIL import Image, ImageChops, ImageDraw, ImageStat
    with Image.open(picture) as opened:
        image = opened.convert("RGB")
    red, green, blue = middle = tuple(int(v) for v in ImageStat.Stat(image).median)
    if not (red > 180 and blue > 180 and green < 120):
        return "the app's bare screen did not show, so nothing says what else is there"
    flat = Image.new("RGB", image.size, middle)
    wide, high = image.size
    x, y, w, h = INDICATOR
    draw = ImageDraw.Draw(image)
    for box in [*covered, (x * wide, y * high, w * wide, h * high)]:
        left, top, width, height = box[:4]
        draw.rectangle((left, top, left + width - 1, top + height - 1), fill=middle)
    difference = ImageChops.difference(image, flat).split()
    worst = ImageChops.lighter(ImageChops.lighter(difference[0], difference[1]), difference[2])
    if sum(worst.histogram()[NEAR + 1:]) > MOST * wide * high:
        return "something that is not the app floats over it"
    return None
