#!/usr/bin/env python3
"""
reel_kit.py: the reusable parts of hand-cutting a vertical video with ffmpeg and
Pillow. The method, and why each rule exists, is the `short-video-editing` skill.

Learned on a volunteer campaign's Reels (2026): montages of video yearbooks, a
supercut of public-domain films, a recut of a classroom film, photo and Live
Photo reels. Each helper is the one-liner plus the check that would have caught
the mistake that cut actually shipped to the owner:

  classic()       platform-style text, and an assertion when a line overruns
                  its band (the bottom 480 px belong to the app)
  crop_of()       the real picture inside letterbox bars, by majority vote
  pauses()        quiet spans on the loudness envelope, because cuts belong in
                  pauses and whisper's word times run up to a second early
  heard()         did the speaker actually say the burned caption? None means
                  "could not check", and None must never burn
  segment()       one beat, whole frames, audio padded to exactly that length
                  and kept as PCM, or sync drifts at every join
  finish()        concat with -c copy, then ONE loudness pass and ONE AAC encode
  has_audio()     a render that lost its audio looks fine in every frame
  live_frames()   a Live Photo's clip, ping-ponged when it runs short
  push_in()       a still with a slow push-in, so a photo reel is not a slideshow
  FramePipe       Pillow frames straight into one encoder (silent montages)
  check_sheet()   one frame per beat, tiled beside the video, to read before
                  anything is handed off
  fetch_padded()  a source window pulled again from the original with padding,
                  because a clip tool's subtitle-tight export clips words

Command line:
  python3 tools/reel_kit.py survey SRC STEP OUTDIR   timestamped contact sheets
                                                     labeled with TRUE pts
  python3 tools/reel_kit.py shot SRC@SECONDS ...     shot bounds around a time
  python3 tools/reel_kit.py pauses SRC T0 T1         quiet spans in a window
  python3 tools/reel_kit.py sheet VIDEO OUT [N]      N evenly spaced frames

Pillow is the one dependency, and the tool says so when it is missing.
"""
from __future__ import annotations

import os
import pathlib
import re
import statistics
import subprocess
import sys
import tempfile

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
from ffmpeg_limits import FFMPEG, FFPROBE  # noqa: E402

try:
    from PIL import Image, ImageDraw, ImageFont
except ImportError:  # pragma: no cover
    Image = ImageDraw = ImageFont = None

W, H, FPS = 1080, 1920, 30
SAFE_TOP = 250             # Reels / TikTok header band
SAFE_BOTTOM = H - 480      # caption, account name and action rail
FONT_PATHS = ["/System/Library/Fonts/Helvetica.ttc",
              "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"]
WHISPER_MODEL = pathlib.Path(os.environ.get(
    "REEL_WHISPER_MODEL", pathlib.Path.home() / ".cache/whisper-models/ggml-small.en.bin"))

STOPWORDS = set("""a an the and or but to of in on at for with is are was were be been it its this
that i you he she we they me my our your his her their them us so do did does not no yes oh uh um
just like well what will would can could i'm it's that's we're you're there here have has had all
ya""".split())
HOMOPHONES = {"eyes": "ayes", "'em": "them"}


def need_pil():
    if Image is None:
        sys.exit("reel_kit needs Pillow: python3 -m pip install pillow")


def run(args, **kw):
    return subprocess.run(args, check=True, **kw)


# --- Text ---------------------------------------------------------------------

def font(size, bold=True):
    need_pil()
    for p in FONT_PATHS:
        if os.path.exists(p):
            return ImageFont.truetype(p, size, index=(1 if bold else 0) if p.endswith(".ttc") else 0)
    return ImageFont.load_default(size)


def classic(draw, lines, top, size=60, width=W, limit=SAFE_BOTTOM, gap=2, pad_x=18, pad_y=8):
    """Instagram-style Classic text: black type on its own white rounded highlight per
    line, centered. Returns the bottom y. Raises when a line is too wide for the frame or
    the block runs past `limit`, which is the point: the fix is a number, not a look."""
    f = font(size)
    asc, desc = f.getmetrics()
    h, y = asc + desc, top
    for line in lines:
        w = draw.textlength(line, font=f)
        if w + 2 * pad_x > width - 60:
            raise ValueError(f"line too wide: {line!r}")
        x = (width - w) / 2
        draw.rounded_rectangle((x - pad_x, y - pad_y, x + w + pad_x, y + h + pad_y), radius=14, fill="white")
        draw.text((x, y), line, font=f, fill="black")
        y += h + 2 * pad_y + gap
    if y > limit:
        raise ValueError(f"text runs past y={limit}: {lines}")
    return y


def fit_size(draw, text, max_width, start=96, step=4, bold=True):
    """The largest size, stepping down from `start`, at which a headline fits on one line."""
    size = start
    while size > step and draw.textlength(text, font=font(size, bold)) > max_width:
        size -= step
    return size


# --- Probing ------------------------------------------------------------------

def duration(path):
    out = run([*FFPROBE, "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", str(path)],
              capture_output=True, text=True).stdout.strip()
    return float(out)


def crop_of(src, t0, t1):
    """The picture inside any letterbox or pillarbox over [t0, t1], as an ffmpeg crop
    expression, by the most common cropdetect answer (one dark frame must not decide)."""
    err = subprocess.run([*FFMPEG, "-ss", f"{t0:.3f}", "-t", f"{t1 - t0:.3f}", "-i", str(src),
                          "-vf", "cropdetect=24:2:0", "-an", "-f", "null", "-"],
                         capture_output=True, text=True).stderr
    found = re.findall(r"crop=(\d+:\d+:\d+:\d+)", err)
    if not found:
        raise RuntimeError(f"cropdetect saw no frames in {src} [{t0}, {t1}]")
    return max(set(found), key=found.count)


def has_audio(path, floor_db=-60.0):
    """True when the file has an audio stream that is not silence."""
    err = subprocess.run([*FFMPEG, "-i", str(path), "-af", "volumedetect", "-vn", "-f", "null", "-"],
                         capture_output=True, text=True).stderr
    m = re.search(r"mean_volume: (-?[\d.]+) dB", err)
    return bool(m) and float(m[1]) > floor_db


def pauses(src, t0, t1, noise_db=-35, min_gap=0.12):
    """Quiet spans [(start, end)] in absolute seconds within [t0, t1]. Put every in and
    out point inside one of these. Tune noise_db per source: a hissy VHS capture needs a
    higher floor than a clean film track."""
    err = subprocess.run([*FFMPEG, "-ss", f"{t0:.3f}", "-t", f"{t1 - t0:.3f}", "-i", str(src), "-vn",
                          "-af", f"silencedetect=noise={noise_db}dB:d={min_gap}", "-f", "null", "-"],
                         capture_output=True, text=True).stderr
    starts = [float(x) for x in re.findall(r"silence_start: (-?[\d.]+)", err)]
    ends = [float(x) for x in re.findall(r"silence_end: (-?[\d.]+)", err)]
    if len(ends) < len(starts):
        ends.append(t1 - t0)
    return [(t0 + max(0.0, s), t0 + e) for s, e in zip(starts, ends)]


def nearest_pause(src, t, window=1.0, **kw):
    """The midpoint of the pause nearest to t, within +-window seconds, or None."""
    spans = pauses(src, max(0.0, t - window), t + window, **kw)
    if not spans:
        return None
    mid = min(((s + e) / 2 for s, e in spans), key=lambda m: abs(m - t))
    return round(mid, 3)


def shot_bounds(src, t, radius=8.0):
    """(start, end) of the shot containing t, by frame-difference spikes over 5x the
    median. Start a cut two frames after `start` so it never opens on a dissolve tail."""
    t0 = max(0.0, t - radius)
    fw, fh = 64, 48
    raw = run([*FFMPEG, "-v", "error", "-ss", f"{t0:.3f}", "-t", f"{2 * radius:.3f}", "-i", str(src),
               "-vf", f"fps={FPS},scale={fw}:{fh},format=gray", "-f", "rawvideo", "-"],
              capture_output=True).stdout
    n = fw * fh
    frames = [raw[i:i + n] for i in range(0, len(raw) - n + 1, n)]
    if len(frames) < 3:
        return t0, t0 + len(frames) / FPS
    diffs = [sum(abs(a - b) for a, b in zip(frames[i], frames[i - 1])) / n for i in range(1, len(frames))]
    med = statistics.median(diffs)
    cuts = [i + 1 for i, d in enumerate(diffs) if d > max(10, 5 * med)]
    k = round((t - t0) * FPS)
    a = max([c for c in cuts if c <= k], default=0)
    b = min([c for c in cuts if c > k], default=len(frames))
    return round(t0 + a / FPS, 3), round(t0 + b / FPS, 3)


# --- Verifying a caption ------------------------------------------------------

def words(text):
    return {HOMOPHONES.get(w, w) for w in re.findall(r"[a-z']+", text.lower())}


def heard(src, t0, t1, caption, model=None):
    """Share of the caption's content words whisper hears in [t0, t1]. None means could
    not check (no model, no whisper-cli, nothing but stopwords), and a caller must treat
    None as a refusal. Calibrated on real cuts: right lines scored 0.6 to 1.0, wrong or
    mistimed lines scored 0."""
    model = pathlib.Path(model or WHISPER_MODEL)
    want = words(caption) - STOPWORDS
    if not want or not model.exists():
        return None
    with tempfile.TemporaryDirectory() as td:
        wav = pathlib.Path(td) / "c.wav"
        run([*FFMPEG, "-v", "error", "-y", "-ss", f"{t0:.3f}", "-t", f"{t1 - t0:.3f}", "-i", str(src),
             "-ar", "16000", "-ac", "1", str(wav)])
        try:
            r = subprocess.run(["whisper-cli", "-m", str(model), "-f", str(wav), "-nt", "-np"],
                               capture_output=True, text=True)
        except FileNotFoundError:
            return None
    if r.returncode != 0:
        return None
    return len(want & words(r.stdout)) / len(want)


# --- Building -----------------------------------------------------------------

def fetch_padded(url, t0, dur, out, pad=3.0):
    """Pull [t0, t0 + dur] from the original (a URL ffmpeg can read, or a file) with `pad`
    seconds on each side, as high-quality H.264 + PCM. Returns the offset of t0 inside the
    new file. A clip tool's export cut tight to subtitle cues loses first and last words."""
    w0 = max(0.0, t0 - pad)
    out = pathlib.Path(out)
    if not out.exists():
        run([*FFMPEG, "-v", "error", "-y", "-ss", f"{w0:.3f}", "-i", str(url), "-t", f"{dur + 2 * pad:.3f}",
             "-c:v", "libx264", "-crf", "14", "-c:a", "pcm_s16le", "-ar", "48000", "-ac", "2", str(out)])
    return t0 - w0


def segment(src, t0, t1, out, overlay_png=None, box=(1000, 750, 470), crop=None,
            fade_in=0.06, fade_out=0.10):
    """One beat: [t0, t1] of src fitted inside a box (width, height, top y) at its own
    aspect, centered on a 1080x1920 black frame, with an optional full-frame RGBA overlay.
    Whole frames only, and the audio faded inside the beat, then padded or trimmed to
    exactly the video's length and kept as 48 kHz stereo PCM. Returns the duration."""
    bw, bh, by = box
    bx = (W - bw) // 2
    d = round((t1 - t0) * FPS) / FPS
    crop = crop or crop_of(src, t0, t1)
    vf = (f"[0:v]crop={crop},scale={bw}:{bh}:force_original_aspect_ratio=decrease,setsar=1,fps={FPS},"
          f"pad={W}:{H}:{bx}+({bw}-iw)/2:{by}+({bh}-ih)/2:black")
    inputs = ["-ss", f"{t0:.3f}", "-t", f"{d:.3f}", "-i", str(src)]
    if overlay_png:
        inputs += ["-i", str(overlay_png)]
        vf += "[f];[f][1:v]overlay=0:0"
    vf += ",tpad=stop_mode=clone:stop_duration=0.2,format=yuv420p[v]"
    af = f"[0:a]afade=t=in:d={fade_in},afade=t=out:st={max(0.0, d - fade_out):.3f}:d={fade_out},apad,atrim=0:{d:.6f}[a]"
    run([*FFMPEG, "-v", "error", "-y", *inputs, "-filter_complex", f"{vf};{af}", "-map", "[v]", "-map", "[a]",
         "-frames:v", str(round(d * FPS)), "-c:v", "libx264", "-crf", "18", "-r", str(FPS),
         "-c:a", "pcm_s16le", "-ar", "48000", "-ac", "2", str(out)])
    return d


def still_card(png, out, secs):
    """A still (an end card) as a segment with a silent PCM track, so it concatenates."""
    run([*FFMPEG, "-v", "error", "-y", "-loop", "1", "-i", str(png), "-f", "lavfi",
         "-i", "anullsrc=r=48000:cl=stereo", "-t", f"{secs:.3f}", "-vf", "format=yuv420p",
         "-c:v", "libx264", "-crf", "18", "-r", str(FPS), "-c:a", "pcm_s16le", str(out)])


def finish(parts, out, loudnorm=True):
    """Join PCM segments with -c copy, then make the one loudness pass and the one AAC
    encode. Raises if the result lost its audio."""
    out = pathlib.Path(out)
    with tempfile.TemporaryDirectory() as td:
        lst = pathlib.Path(td) / "list.txt"
        lst.write_text("".join(f"file '{pathlib.Path(p).resolve()}'\n" for p in parts))
        joined = pathlib.Path(td) / "joined.mov"
        run([*FFMPEG, "-v", "error", "-y", "-f", "concat", "-safe", "0", "-i", str(lst), "-c", "copy", str(joined)])
        af = ["-af", "loudnorm=I=-16:TP=-1.5:LRA=11"] if loudnorm else []
        run([*FFMPEG, "-v", "error", "-y", "-i", str(joined), "-t", f"{duration(joined):.6f}", "-c:v", "copy",
             *af, "-c:a", "aac", "-b:a", "192k", "-ar", "48000", "-movflags", "+faststart", str(out)])
    if not has_audio(out):
        raise RuntimeError(f"{out} lost its audio")
    return out


def live_frames(path, secs, focus_x=0.5):
    """A Live Photo's clip (or any short video) cropped to fill 1080x1920, as Pillow
    frames, ping-ponged forward and back when it runs short of `secs`."""
    need_pil()
    vf = f"fps={FPS},scale={W}:{H}:force_original_aspect_ratio=increase,crop={W}:{H}:(iw-{W})*{focus_x}:(ih-{H})/2"
    raw = run([*FFMPEG, "-v", "error", "-i", str(path), "-vf", vf, "-f", "rawvideo", "-pix_fmt", "rgb24", "-"],
              capture_output=True).stdout
    size = W * H * 3
    frames = [Image.frombytes("RGB", (W, H), raw[i:i + size]) for i in range(0, len(raw) - size + 1, size)]
    if not frames:
        raise RuntimeError(f"no frames decoded from {path}")
    n = int(secs * FPS)
    while len(frames) < n:
        frames += frames[::-1]
    return frames[:n]


def push_in(path, secs, focus_x=0.5, zoom=0.06):
    """A still photo filling 1080x1920 with a slow push-in of `zoom` over `secs`."""
    need_pil()
    from PIL import ImageOps
    im = ImageOps.exif_transpose(Image.open(path)).convert("RGB")
    s = max(W / im.width, H / im.height) * (1 + zoom + 0.02)
    im = im.resize((round(im.width * s), round(im.height * s)), Image.LANCZOS)
    n = int(secs * FPS)
    for i in range(n):
        z = 1 - zoom * i / max(1, n)
        ch = H * z
        cw = W * z
        x = (im.width - cw) * focus_x
        y = (im.height - ch) / 2
        yield im.resize((W, H), Image.BILINEAR, box=(x, y, x + cw, y + ch))


class FramePipe:
    """Write Pillow frames straight into one H.264 encoder. For silent montages, where
    the person posting adds a sound in the Reels editor.

        with FramePipe("out.mp4") as pipe:
            for frame in frames:
                pipe.write(frame)
    """

    def __init__(self, out, fps=FPS, size=(W, H)):
        self.out, self.fps, self.size, self.count = str(out), fps, size, 0

    def __enter__(self):
        w, h = self.size
        self.proc = subprocess.Popen([*FFMPEG, "-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "rgb24",
                                      "-s", f"{w}x{h}", "-r", str(self.fps), "-i", "-", "-c:v", "libx264",
                                      "-crf", "18", "-pix_fmt", "yuv420p", "-movflags", "+faststart", self.out],
                                     stdin=subprocess.PIPE)
        return self

    def write(self, frame):
        if frame.size != self.size:
            raise ValueError(f"frame is {frame.size}, pipe is {self.size}")
        self.proc.stdin.write(frame.convert("RGB").tobytes())
        self.count += 1

    def __exit__(self, *exc):
        self.proc.stdin.close()
        if self.proc.wait() != 0 and exc[0] is None:
            raise RuntimeError(f"encoder failed writing {self.out}")
        return False


def frame_at(video, t, size=(270, 480)):
    need_pil()
    raw = run([*FFMPEG, "-v", "error", "-ss", f"{t:.3f}", "-i", str(video), "-frames:v", "1",
               "-vf", f"scale={size[0]}:{size[1]}", "-f", "rawvideo", "-pix_fmt", "rgb24", "-"],
              capture_output=True).stdout
    return Image.frombytes("RGB", size, raw[: size[0] * size[1] * 3])


def check_sheet(video, times, out, cols=6, size=(270, 480)):
    """Frames at `times` (the middle of every beat, then the end card), tiled. Read it."""
    picks = [frame_at(video, t, size) for t in times]
    rows = -(-len(picks) // cols)
    sheet = Image.new("RGB", (size[0] * cols, size[1] * rows), "white")
    for i, p in enumerate(picks):
        sheet.paste(p, ((i % cols) * size[0], (i // cols) * size[1]))
    sheet.save(out, quality=85)
    return out


def survey(src, step, outdir, tag=None, thumb=(192, 144), per=100):
    """Contact sheets, one thumbnail every `step` seconds, 10 across, each labeled with
    the frame's TRUE presentation time. An index-times-step label drifts on variable
    frame rate captures, and then every cut lands in the wrong place."""
    need_pil()
    outdir = pathlib.Path(outdir)
    outdir.mkdir(parents=True, exist_ok=True)
    tag = tag or pathlib.Path(src).stem
    tw, th = thumb
    r = subprocess.run([*FFMPEG, "-i", str(src), "-vf",
                        f"select='isnan(prev_selected_t)+gte(t-prev_selected_t\\,{step})',showinfo,scale={tw}:{th}",
                        "-fps_mode", "vfr", "-f", "rawvideo", "-pix_fmt", "rgb24", "-"], capture_output=True)
    if r.returncode != 0 or not r.stdout:
        raise RuntimeError(f"survey decoded nothing from {src}: {r.stderr[-300:].decode(errors='replace')}")
    pts =[float(m) for m in re.findall(rb"pts_time:([\d.]+)", r.stderr)]
    sz = tw * th * 3
    thumbs = [Image.frombytes("RGB", thumb, r.stdout[i:i + sz]) for i in range(0, len(r.stdout) - sz + 1, sz)]
    f = font(16, bold=False)
    written = []
    for s in range(0, len(thumbs), per):
        chunk = thumbs[s:s + per]
        rows = -(-len(chunk) // 10)
        sheet = Image.new("RGB", (tw * 10, (th + 18) * rows), "white")
        d = ImageDraw.Draw(sheet)
        for k, t in enumerate(chunk):
            x, y = (k % 10) * tw, (k // 10) * (th + 18)
            sheet.paste(t, (x, y + 18))
            sec = pts[s + k] if s + k < len(pts) else (s + k) * step
            d.text((x + 2, y), f"{int(sec // 60)}:{sec % 60:04.1f}", font=f, fill="black")
        p = outdir / f"{tag}_{s // per:02d}.jpg"
        sheet.save(p, quality=80)
        written.append(p)
    return written


def main(argv):
    if len(argv) < 2 or argv[1] in ("-h", "--help"):
        print(__doc__)
        return 0
    cmd, args = argv[1], argv[2:]
    if cmd == "survey":
        for p in survey(args[0], float(args[1]), args[2]):
            print(p)
    elif cmd == "shot":
        for a in args:
            src, t = a.rsplit("@", 1)
            s, e = shot_bounds(src, float(t))
            print(f"{a}: shot {s:.2f}-{e:.2f} (cut in at {s + 2 / FPS:.2f})")
    elif cmd == "pauses":
        for s, e in pauses(args[0], float(args[1]), float(args[2])):
            print(f"{s:.2f}-{e:.2f}  cut at {(s + e) / 2:.2f}")
    elif cmd == "sheet":
        n = int(args[2]) if len(args) > 2 else 12
        d = duration(args[0])
        print(check_sheet(args[0], [d * (i + 0.5) / n for i in range(n)], args[1]))
    else:
        sys.exit(f"unknown command {cmd!r}; try --help")
    return 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv))
