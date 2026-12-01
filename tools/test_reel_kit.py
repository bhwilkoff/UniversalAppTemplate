#!/usr/bin/env python3
"""
Checks reel_kit.py against synthetic sources made with ffmpeg's lavfi, so it
needs no footage. Each check is a mistake a real cut shipped:

  - a cut placed by word timestamps instead of in a pause
  - letterbox bars scaled into the picture box
  - a segment whose audio ran longer than its video (drift at every join)
  - a render that silently lost its audio
  - text that ran into the app's bottom band
  - a caption check that passed because it could not check
  - a shot opening on the previous shot's last frames

Skips (exit 0, says so) without ffmpeg or Pillow.

    python3 tools/test_reel_kit.py
"""
import pathlib
import shutil
import subprocess
import sys
import tempfile

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))

fails = []


def check(ok, what, detail=""):
    print(f"  {'PASS' if ok else 'FAIL'}  {what}" + (f"  ({detail})" if detail and not ok else ""))
    if not ok:
        fails.append(what)


if not shutil.which("ffmpeg") or not shutil.which("ffprobe"):
    print("  SKIP  ffmpeg not installed")
    sys.exit(0)
try:
    import PIL  # noqa: F401
except ImportError:
    print("  SKIP  Pillow not installed (python3 -m pip install pillow)")
    sys.exit(0)

import reel_kit as rk  # noqa: E402
from PIL import Image, ImageDraw  # noqa: E402


def ff(*args):
    subprocess.run(["ffmpeg", "-v", "error", "-y", *args], check=True)


with tempfile.TemporaryDirectory() as td:
    td = pathlib.Path(td)

    # 4:3 picture letterboxed inside 16:9, with a tone that stops for 0.5 s at 2.0 s.
    lb = td / "letterbox.mov"
    ff("-f", "lavfi", "-i", "testsrc2=size=640x480:rate=30:duration=4",
       "-f", "lavfi", "-i", "aevalsrc='if(between(t,2,2.5),0,0.5*sin(440*2*PI*t))':s=48000:d=4",
       "-vf", "pad=1280:720:320:120:black", "-c:v", "libx264", "-c:a", "pcm_s16le", "-shortest", str(lb))

    crop = rk.crop_of(lb, 0.5, 3.5)
    w, h = (int(x) for x in crop.split(":")[:2])
    check(abs(w - 640) <= 16 and abs(h - 480) <= 16, "crop_of finds the 4:3 picture inside the bars", crop)

    spans = rk.pauses(lb, 0, 4)
    check(any(s <= 2.1 and e >= 2.4 for s, e in spans), "pauses finds the 0.5 s gap at 2.0 s", str(spans))
    mid = rk.nearest_pause(lb, 1.8, window=1.0)
    check(mid is not None and 2.0 <= mid <= 2.5, "nearest_pause lands inside the gap", str(mid))

    # A beat that is not a whole number of frames long.
    seg = td / "seg.mov"
    d = rk.segment(lb, 0.30, 1.917, seg)
    v = float(subprocess.run(["ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries",
                              "stream=duration", "-of", "csv=p=0", str(seg)], capture_output=True, text=True).stdout)
    a = float(subprocess.run(["ffprobe", "-v", "error", "-select_streams", "a:0", "-show_entries",
                              "stream=duration", "-of", "csv=p=0", str(seg)], capture_output=True, text=True).stdout)
    check(abs(d * 30 - round(d * 30)) < 1e-6, "segment rounds to whole frames", str(d))
    check(abs(v - a) <= 1 / 30, "segment audio is exactly the video's length", f"video {v}, audio {a}")
    # A source whose audio track ends before its picture: the segment must still carry
    # audio exactly as long as the video, or every later join drifts.
    short = td / "short_audio.mov"
    ff("-f", "lavfi", "-i", "testsrc2=size=640x480:rate=30:duration=4",
       "-f", "lavfi", "-i", "sine=f=440:r=48000:d=1", "-c:v", "libx264", "-c:a", "pcm_s16le", str(short))
    seg2 = td / "seg2.mov"
    d2 = rk.segment(short, 0.30, 1.917, seg2)
    a2 = float(subprocess.run(["ffprobe", "-v", "error", "-select_streams", "a:0", "-show_entries",
                               "stream=duration", "-of", "csv=p=0", str(seg2)], capture_output=True, text=True).stdout)
    check(abs(d2 - a2) <= 1 / 30, "segment pads audio that ends early to the video's length", f"video {d2}, audio {a2}")

    codec = subprocess.run(["ffprobe", "-v", "error", "-select_streams", "a:0", "-show_entries",
                            "stream=codec_name", "-of", "csv=p=0", str(seg)], capture_output=True, text=True).stdout
    check(codec.strip() == "pcm_s16le", "segment keeps audio as PCM until the final encode", codec)

    # End card and finish.
    card = td / "card.png"
    Image.new("RGB", (rk.W, rk.H), (244, 246, 244)).save(card)
    end = td / "end.mov"
    rk.still_card(card, end, 1.0)
    out = rk.finish([seg, end], td / "reel.mp4")
    check(rk.has_audio(out), "finish produces a file with audio")
    check(abs(rk.duration(out) - (d + 1.0)) < 0.1, "finished length is the sum of the parts", str(rk.duration(out)))

    silent = td / "silent.mp4"
    ff("-f", "lavfi", "-i", "color=c=black:s=320x240:d=1", "-f", "lavfi", "-i", "anullsrc=r=48000:cl=stereo",
       "-t", "1", "-c:v", "libx264", "-c:a", "aac", str(silent))
    check(not rk.has_audio(silent), "has_audio says no for a silent track")

    # Text bands.
    im = Image.new("RGB", (rk.W, rk.H))
    dr = ImageDraw.Draw(im)
    bottom = rk.classic(dr, ["Ballots due by 7 p.m."], rk.SAFE_TOP + 40)
    check(bottom < rk.SAFE_BOTTOM, "classic returns the block's bottom inside the band")
    try:
        rk.classic(dr, ["one line"] * 4, rk.SAFE_BOTTOM - 100)
        check(False, "classic refuses text that runs into the bottom band")
    except ValueError:
        check(True, "classic refuses text that runs into the bottom band")
    try:
        rk.classic(dr, ["x" * 200], rk.SAFE_TOP)
        check(False, "classic refuses a line wider than the frame")
    except ValueError:
        check(True, "classic refuses a line wider than the frame")

    # Could not check is not a pass.
    check(rk.heard(lb, 0, 1, "the ayes have it", model=td / "no-model.bin") is None,
          "heard returns None when there is no model")
    check(rk.heard(lb, 0, 1, "and the of it", model=card) is None,
          "heard returns None for a caption of only stopwords")

    # Two different shots joined: the bounds must split at the join.
    a_src, b_src, joined = td / "a.mov", td / "b.mov", td / "ab.mov"
    ff("-f", "lavfi", "-i", "testsrc2=size=320x240:rate=30:duration=2", "-c:v", "libx264", str(a_src))
    ff("-f", "lavfi", "-i", "mandelbrot=size=320x240:rate=30", "-t", "2", "-c:v", "libx264", str(b_src))
    ff("-i", str(a_src), "-i", str(b_src), "-filter_complex", "[0:v][1:v]concat=n=2:v=1[v]", "-map", "[v]",
       "-c:v", "libx264", str(joined))
    s, e = rk.shot_bounds(joined, 2.8, radius=2.0)
    check(abs(s - 2.0) <= 2 / 30, "shot_bounds finds the cut at 2.0 s", f"{s}-{e}")

    # Ping-pong and the check sheet.
    live = rk.live_frames(a_src, 3.0)
    check(len(live) == 90, "live_frames ping-pongs a 2 s clip to fill 3 s", str(len(live)))
    sheets = rk.survey(lb, 1.0, td / "survey")
    check(len(sheets) == 1 and sheets[0].exists(), "survey writes a contact sheet")
    sheet = rk.check_sheet(out, [0.5, 1.5, 2.2], td / "check.jpg")
    check(pathlib.Path(sheet).exists(), "check_sheet writes the tiled frames")

print(f"\n{'FAIL' if fails else 'PASS'}: {len(fails)} failing")
sys.exit(1 if fails else 0)
