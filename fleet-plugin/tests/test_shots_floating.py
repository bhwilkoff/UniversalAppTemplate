"""Nothing of another app's floats into a real device's picture. The frames are drawn here: a phone's bare screen, and what a
system can put over it. No device is contacted."""
import contextlib
import tempfile
import unittest
from pathlib import Path
from unittest import mock

from helpers import PLUGIN, Case

import sys
sys.path[:0] = [str(PLUGIN / "scripts")]
from shots import cover, floating, verify  # noqa: E402
from shots.lanes import android, apple  # noqa: E402
import test_shots_cover as covers  # noqa: E402

try:
    from PIL import Image, ImageDraw
except ImportError:
    Image = None

SIZE = (1170, 2532)                 # an iPhone 12
BARE = (255, 0, 255)                # as the bench iPhone and iPad photographed it, January 1, 2027
STRIP = cover.status(SIZE, "iPhone")
CONFIG = {"app": {"apple": {"id": "app.sing", "never_built": ["realserver.example.org"]}}}


def frame(path, *floats, back=BARE, size=SIZE):
    """A frame with the system's bar and home indicator, and `floats` as (box, color)."""
    image = Image.new("RGB", size, back)
    draw = ImageDraw.Draw(image)
    draw.rectangle((90, 50, 240, 95), fill="white")                     # the clock
    draw.rectangle((390, 2500, 780, 2515), fill="black")                # the home indicator
    for box, color in floats:
        draw.rectangle(box, fill=color)
    image.save(path)
    return path


# What a system or another app puts anywhere: (box, color).
FLOATS = {"picture in picture": ((620, 1700, 1130, 1990), (20, 30, 40)), "a banner": ((30, 180, 1140, 420), (232, 232, 236)),
          "slide over": ((700, 200, 1170, 2400), (255, 255, 255)), "an alert": ((140, 1000, 1030, 1500), (44, 44, 46)),
          "a stashed video's tab": ((1140, 1200, 1170, 1380), (90, 90, 90)), "a toolbar of suggestions": ((0, 2300, 1170, 2400), (210, 212, 218))}


@unittest.skipUnless(Image, "Pillow is not installed")
class BareScreen(Case):
    # MEASURES (function): anything standing over the app's bare screen is seen, wherever it is, and a clean screen passes
    # IF RED (3): stop the bench lanes; another app's video or a caller's name could be published
    # SEEN RED: fleet-plugin/scripts/shots/floating.py: `    if sum(worst.histogram()[NEAR + 1:]) > MOST * wide * high:` -> `    if False:`
    def test_what_floats_is_seen(self):
        self.assertIsNone(floating.over(frame(self.tmp / "clean.png"), STRIP))
        for what, float_ in FLOATS.items():
            with self.subTest(what):
                self.assertIn("floats over it", floating.over(frame(self.tmp / "f.png", float_), STRIP) or "")

    # MEASURES (function): a screen that is not the bare one vouches for nothing
    # IF RED (3): stop the bench lanes; a build the library did not load into would pass every picture
    # SEEN RED: fleet-plugin/scripts/shots/floating.py: `    if not (red > 180 and blue > 180 and green < 120):` -> `    if False:`
    def test_a_screen_that_is_not_bare_cannot_tell(self):
        self.assertIn("did not show", floating.over(frame(self.tmp / "app.png", back=(255, 255, 255)), STRIP) or "")


@unittest.skipUnless(Image, "Pillow is not installed")
class Phone(Case):
    def lane(self, over_after):
        """A bench iPhone whose screen has `over_after[n]` floating at its nth look at the bare screen."""
        lane = apple.DeviceLane(self.tmp, CONFIG)
        lane.out, lane.udid, lane.executable, looks = self.tmp, "u", "Sing", []
        lane.turn_for = lambda shape: None
        lane.launch = lambda env: looks.append(env) if env == floating.ENV else 5

        def shoot(shape, path):
            frame(path, *over_after[min(len(looks), len(over_after)) - 1])
        lane.shoot = shoot
        shot = self.tmp / "picture.png"
        shot.write_bytes(b"private")
        return lane, shot, looks

    def take(self, lane, shot, how):
        taken = lambda *a: (shot, "Tonight", False) if how == "snap" else (shot, "Tonight", [], False)
        with mock.patch.object(apple, "BARE", 0), mock.patch.object(apple, "GAP", 0), mock.patch.object(apple.Native, how, taken):
            return lane.snap("Home", {}, "iPhone") if how == "snap" else lane.take("Home", {}, "iPhone", "Tonight")

    # MEASURES (feature): a picture is kept only when the screen was bare and clean before it and after it, by both looks
    # IF RED (3): stop the bench lanes; a video that opened over the app would be published
    # SEEN RED: fleet-plugin/scripts/shots/lanes/apple.py: `        if last != shape or time.time() - when > FRESH:` -> `        if False:`
    # SEEN RED: fleet-plugin/scripts/shots/lanes/apple.py: `                    self.floated(why)` -> `                    break`
    def test_a_float_before_or_after_keeps_nothing(self):
        video = [FLOATS["picture in picture"]]
        for how in ("snap", "take"):
            with self.subTest(how, when="clean"):
                lane, shot, looks = self.lane([[], []])
                self.assertEqual(self.take(lane, shot, how)[0], shot)
                self.assertEqual(len(looks), 2)
            with self.subTest(how, when="after"):
                lane, shot, _ = self.lane([[], video])
                with self.assertRaisesRegex(apple.Worn, "floats over it"):
                    self.take(lane, shot, how)
                self.assertFalse(shot.exists())
            with self.subTest(how, when="before"):
                lane, shot, _ = self.lane([video, []])
                with self.assertRaisesRegex(apple.Worn, "floats over it"):
                    self.take(lane, shot, how)

    # MEASURES (function): the Duo is asked for its bare screen too, and a float there deletes every frame
    # IF RED (3): stop the Duo lane; this is the picture that got through
    # SEEN RED: fleet-plugin/scripts/shots/lanes/apple.py: `        self.bare(shape)        ` -> `        pass        `
    def test_the_duo_deletes_a_picture_with_a_float(self):
        lane = apple.DuoLane(self.tmp, CONFIG)
        lane.out, shot = self.tmp, self.tmp / "after.png"
        shot.write_bytes(b"private")
        lane.lent, lane.launch, lane.untouched = lambda: None, lambda env: 5, lambda picture: None
        lane.settle = lambda take, expect: (shot, "Tonight", False)
        lane.before = lambda shape: None
        lane.read = lambda path: mock.Mock(pieces=())
        lane.shoot = lambda shape, path: frame(path, FLOATS["picture in picture"], size=(1398, 2034))
        with mock.patch.object(apple, "BARE", 0), mock.patch.object(apple, "GAP", 0), \
                self.assertRaisesRegex(apple.Worn, "floats over it on the Duo"):
            lane.take("Home", {}, "Duo closed", "Tonight")
        self.assertFalse(shot.exists())


@unittest.skipUnless(Image, "Pillow is not installed")
class Left(Case):
    # MEASURES (function): a lane that deleted its frames and stopped leaves those screens owed, and the run says why it stopped
    # IF RED (2): fix it; the run ends in a crash that hides what the device did
    # SEEN RED: fleet-plugin/scripts/shots.py: `        if not Path(picture).is_file():         ` -> `        if False:         `
    def test_a_deleted_frame_is_not_an_error(self):
        class Spoils(covers.Phone):
            def take(self, *args):
                if len(self.opened) == 2:
                    for path in self.folder.glob("*.png"):
                        path.unlink()
                    err = RuntimeError("something that is not the app floats over it")
                    err.over = True
                    raise err
                return super().take(*args)

        try:
            rows, said = covers.LookedAtAgain.run_with(self, Spoils(self.tmp))
        except FileNotFoundError as err:
            self.fail(f"the run crashed on a frame the lane had deleted: {err}")
        self.assertIn("floats over it", said)
        self.assertIn("its picture was deleted", said)
        self.assertFalse(rows.get("Entry", {}).get("file"))      # it was waiting to be looked at again


DUMP = """  Window #%d Window{3 u0 w}:
    mDisplayId=%d mSession=Session{4}
    mOwnerUid=1 package=%s appop=NONE
    mAttrs={(0,0) ty=%s}
    isVisible=%s
"""
# As a Pixel 8a listed them, January 1, 2027, with a window the system floated (`overlay_display_devices`) for the last.
BARS = [("com.android.systemui", "NAVIGATION_BAR_PANEL"), ("com.android.systemui", "STATUS_BAR"),
        ("com.google.android.apps.nexuslauncher", "NAVIGATION_BAR"), ("com.android.systemui", "WALLPAPER")]


def dump(*more):
    rows = [("app.sing.shots", "BASE_APPLICATION"), *BARS, *more]
    return "".join(DUMP % (n, 0, package, kind, "true") for n, (package, kind) in enumerate(rows))


class Windows(unittest.TestCase):
    # MEASURES (function): on Android any window that is not ours or the system's frame refuses the picture
    # IF RED (3): stop the Android lane; picture in picture or a banner could be published
    # SEEN RED: fleet-plugin/scripts/shots/lanes/android.py: `        elif not kind or kind[1] not in FRAME:` -> `        elif False:`
    # SEEN RED: fleet-plugin/scripts/shots/lanes/android.py: `    return shown if found else None` -> `    return shown`
    def test_the_window_list_says_what_floats(self):
        self.assertEqual(android.floating(dump(), "app.sing.shots"), set())
        for package, kind in (("org.video", "BASE_APPLICATION"), ("android", "DISPLAY_OVERLAY"),
                              ("com.android.systemui", "NOTIFICATION_SHADE"), ("org.keys", "INPUT_METHOD")):
            self.assertEqual(android.floating(dump((package, kind)), "app.sing.shots"), {package}, kind)
        for unreadable in ("", "error: device offline", dump().replace("app.sing.shots", "org.other")):
            self.assertIsNone(android.floating(unreadable, "app.sing.shots"))


class Keyboard(unittest.TestCase):
    # MEASURES (function): a keyboard on a real device's screen is known by its keys, and ordinary words are not one
    # IF RED (2): fix it; a keyboard's suggestions are the owner's own words
    # SEEN RED: fleet-plugin/scripts/shots/verify.py: `KEYBOARD = re.compile(` -> `KEYBOARD = re.compile(r"(?!)") or re.compile(`
    def test_a_keyboard_is_known(self):
        for said in ("Q W E R T Y U I O P\nA S D F G H J K L", "qwertyuiop", "123\nspace\nreturn"):
            self.assertTrue(verify.KEYBOARD.search(said), said)
        for said in ("Space to think\nStart over", "Question 123 of 200", "Return to your shelf"):
            self.assertFalse(verify.KEYBOARD.search(said), said)


if __name__ == "__main__":
    unittest.main()
