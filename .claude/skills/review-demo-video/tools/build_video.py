#!/usr/bin/env python3
"""Build a review or demo video from a storyboard (review-demo-video skill).

    python3 build_video.py storyboard.json
    python3 gate.py demo.mp4            # then the frame-difference gate

A scene is ONE continuous range of one take with ONE fixed crop. The tool
never cuts inside a scene: no frozen-frame removal, no multi-range scenes, no
crop that follows Chrome's debugging bar, no dropping of pop-up stills. What
it does instead:

- converts every take to constant frame rate first (raw/cfr/<take>.mp4), so
  time-based ranges do not drift on a recorder that writes frames on change;
- crops each scene once: the agent's Chrome window with the debugging bar
  steadily absent or steadily present (it refuses a range where the bar
  toggles and tells you to split the scene), or a fixed "crop" you give;
- fills the "Claude is working here" badge with delogo (a blur leaves a smear);
- speeds a long wait up evenly ("speed") instead of cutting it;
- paces by holding: the last frame is held for "hold" seconds, and a scene
  shorter than its reading time is held longer, never trimmed;
- shows each pop-up over a dimmed still of the page that opened it: the
  still, then the pop-up fades in, every photographed frame in order, then
  a hold;
- joins cards and scenes with 0.4 s crossfades (xfade), never a hard cut,
  and writes starts.json (each clip's start in the final video) for gate.py
  and a 1 fps contact sheet.

Needs ffmpeg/ffprobe and agentweb.py (to render cards and captions in the agent's
own headless browser, never the owner's Chrome). It is in the template's tools/ and
in the fleet plugin; set AGENTWEB to its path if it is somewhere else.
See storyboard.example.json for every field.
"""
import glob, html, json, os, re, subprocess, sys

W, H, CAP = 1920, 1080, 150
BOX = H - CAP
FPS = 30
XF = 0.4
MIN_ON_SCREEN = 1.5
ENC = ['-c:v', 'libx264', '-preset', 'veryfast', '-crf', '20', '-an', '-r', str(FPS), '-pix_fmt', 'yuv420p']


def run(args):
    r = subprocess.run(args, stdout=subprocess.DEVNULL, stderr=subprocess.PIPE, text=True)
    if r.returncode:
        sys.exit('failed: ' + ' '.join(args[:6]) + '\n' + r.stderr[-1500:])


def agentweb():
    here, home = os.path.dirname(os.path.abspath(__file__)), os.path.expanduser('~')
    places = [os.environ.get('AGENTWEB', ''), 'tools/agentweb.py', os.path.join(here, '../../../../tools/agentweb.py'),
              *sorted(glob.glob(home + '/.claude/plugins/cache/*/fleet/*/scripts/mac/agentweb.py'), reverse=True)]
    found = next((os.path.abspath(p) for p in places if p and os.path.isfile(p)), None)
    return found or sys.exit('agentweb.py not found: copy it from the template\'s tools/, or set AGENTWEB')


def duration(path):
    return float(subprocess.run(['ffprobe', '-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', path],
                                capture_output=True, text=True).stdout)


def reading_seconds(caption):
    words = len(re.sub(r'<[^>]+>', ' ', caption).split())
    return 1.5 + words / 3.0  # about three words a second, plus a moment to find the caption


class Build:
    def __init__(self, sb, here):
        self.sb, self.here = sb, here
        self.raw = os.path.join(here, sb.get('raw', 'raw'))
        self.cfr = os.path.join(self.raw, 'cfr')
        self.work = os.path.join(here, sb.get('work', 'work'))
        os.makedirs(self.work, exist_ok=True)
        os.makedirs(self.cfr, exist_ok=True)
        st = sb.get('style', {})
        self.green = st.get('background', '0x1F4D3A')
        self.band = st.get('caption_background', '#163829')
        self.accent = st.get('accent', '#DCC4F0')
        self.font = st.get('font', 'Commissioner')
        self.wordmark = st.get('wordmark')  # path to a white SVG/PNG logo for cards
        # Geometry of the agent's Chrome window at 2x (a 1200x841 window).
        ov = sb.get('overlay', {})
        self.top_h = ov.get('address_bar_px', 92)      # address bar kept above the page
        self.left = ov.get('page_left_px', 150)        # crops the tab strip and the left glow
        self.width = ov.get('page_width_px', 2210)
        self.page_y = ov.get('page_top_px', 112)       # page top without the debugging bar
        self.bar_h = ov.get('debug_bar_px', 112)       # how far the bar pushes the page down
        self.page_h = ov.get('page_height_px', 1448)
        self.badge = ov.get('badge_box', [1022, 93, 572, 100])  # x, y, w, h of the badge, no bar
        self.bar_pixel = ov.get('debug_bar_probe', [1700, 150, '373536'])

    # -- takes -------------------------------------------------------------
    def take(self, src):
        """The take at constant frame rate (converted once, then cached)."""
        out = os.path.join(self.cfr, src + '.mp4')
        if not os.path.exists(out):
            run(['ffmpeg', '-y', '-i', os.path.join(self.raw, src + '.mp4'), '-vf', f'fps={FPS}', *ENC, out])
        return out

    def bar_states(self, src, a, b):
        """Whether Chrome's debugging bar shows, sampled at 4 fps over [a, b]."""
        x, y, gray = self.bar_pixel
        out = subprocess.run(['ffmpeg', '-loglevel', 'error', '-ss', str(a), '-to', str(b), '-i', self.take(src), '-vf',
                              f'fps=4,crop=2:2:{x}:{y},scale=1:1,format=rgb24', '-f', 'rawvideo', '-'],
                             capture_output=True).stdout
        want = bytes.fromhex(gray)
        return [all(abs(out[i + c] - want[c]) < 6 for c in range(3)) for i in range(0, len(out) - 2, 3)]

    def steady_bar(self, name, src, a, b, declared):
        states = self.bar_states(src, a, b)
        if states and any(states) and not all(states):
            flips = [round(a + i / 4, 2) for i in range(1, len(states)) if states[i] != states[i - 1]]
            sys.exit(f'{name}: Chrome\'s debugging bar comes or goes at {flips} s in {src}. A scene keeps one crop: '
                     f'start or end the range there, or split it into two scenes.')
        seen = bool(states and states[0])
        if declared is not None and bool(declared) != seen:
            sys.exit(f'{name}: the storyboard says bar={declared}, but the bar is {"present" if seen else "absent"} '
                     f'in {src} from {a} to {b} s.')
        return seen

    # -- one fixed crop ----------------------------------------------------
    def page_crop(self, bar, badge=True):
        y = self.page_y + (self.bar_h if bar else 0)
        f = []
        if badge:
            bx, by, bw, bh = self.badge
            f.append(f'delogo=x={bx}:y={by + (self.bar_h if bar else 0)}:w={bw}:h={bh}')
        f.append(f'split[s][c];[s]crop={self.width}:{self.top_h}:{self.left}:0[top];'
                 f'[c]crop={self.width}:{self.page_h}:{self.left}:{y}[mid];[top][mid]vstack')
        return ','.join(f)

    def fixed_crop(self, s, src, a, b):
        if 'crop' in s:
            x, y, w, h = s['crop']
            return f'crop={w}:{h}:{x}:{y}'
        bar = self.steady_bar(s['name'], src, a, b, s.get('bar'))
        return self.page_crop(bar, s.get('badge', True))

    def fit(self):
        return (f'scale={W}:{BOX}:force_original_aspect_ratio=decrease,scale=trunc(iw/2)*2:trunc(ih/2)*2,'
                f'pad={W}:{BOX}:(ow-iw)/2:(oh-ih)/2:color={self.green}')

    # -- text --------------------------------------------------------------
    def render(self, name, body_html, w, h, css):
        page = (f'<!doctype html><meta charset="utf-8"><link href="https://fonts.googleapis.com/css2?family='
                f'{self.font}:wght@300..700&display=swap" rel="stylesheet"><style>html,body{{margin:0;width:{w}px;'
                f'height:{h}px;color:#fff;font-family:{self.font},system-ui,sans-serif}}{css}</style>{body_html}')
        f = os.path.join(self.work, name + '.html')
        open(f, 'w').write(page)
        png = os.path.join(self.work, name + '.png')
        run([sys.executable, agentweb(), 'file://' + os.path.abspath(f), f'size:{w}x{h}', 'shot:' + png])
        return png

    def caption(self, name, kicker, text):
        css = (f'body{{background:{self.band}}}main{{box-sizing:border-box;height:{CAP}px;padding:22px 80px;display:flex;'
               f'flex-direction:column;justify-content:center}}.k{{color:{self.accent};font-size:24px;font-weight:600;'
               f'margin:0 0 8px}}p{{font-size:34px;line-height:1.3;margin:0}}')
        return self.render(name + '-cap', f'<main><div class="k">{html.escape(kicker)}</div><p>{text}</p></main>', W, CAP, css)

    def card(self, name, c):
        logo = f'<img src="file://{os.path.abspath(self.wordmark)}" alt="">' if self.wordmark else ''
        body = ''.join(f'<p>{html.escape(p)}</p>' for p in c.get('body', []))
        items = ''.join(f'<li>{html.escape(p)}</li>' for p in c.get('list', []))
        doc = (f'<main>{logo}<p class="k">{html.escape(c.get("kicker", ""))}</p><h1>{html.escape(c["title"])}</h1>'
               f'{body}<ul>{items}</ul></main>')
        for code in c.get('code', []):
            doc = doc.replace(code, f'<code>{code}</code>')
        css = (f'body{{background:#{self.green[2:]}}}main{{box-sizing:border-box;height:{H}px;padding:120px 160px;'
               f'display:flex;flex-direction:column;justify-content:center}}img{{height:56px;width:auto;'
               f'align-self:flex-start;margin-bottom:64px}}.k{{color:{self.accent};font-size:30px;font-weight:500;'
               f'margin:0 0 20px}}h1{{font-size:72px;font-weight:600;line-height:1.1;margin:0 0 40px;max-width:1500px}}'
               f'p,li{{font-size:38px;line-height:1.45;color:#E8EDEA;max-width:1500px;margin:0 0 22px}}'
               f'ul{{margin:0;padding-left:1.1em}}code{{font-family:ui-monospace,Menlo,monospace;font-size:.92em}}')
        png = self.render(name, doc, W, H, css)
        out = os.path.join(self.work, name + '.mp4')
        run(['ffmpeg', '-y', '-loop', '1', '-t', str(c.get('seconds', 7)), '-i', png, '-vf',
             f'scale={W}:{H},format=yuv420p,fps={FPS}', *ENC, out])
        return out

    # -- scenes ------------------------------------------------------------
    def length(self, s, moving):
        """Seconds of held last frame: at least the scene's hold, and enough to read the caption."""
        need = max(MIN_ON_SCREEN, s.get('minimum', reading_seconds(s['caption'])))
        return max(s.get('hold', 1.0), need - moving)

    def main_scene(self, s, cap):
        if 'ranges' in s:
            if len(s['ranges']) != 1:
                sys.exit(f"{s['name']}: a scene is one continuous range. Split {s['ranges']} into one scene per "
                         f"range, each with its own caption, or use \"speed\" to shorten a wait.")
            s['range'] = s['ranges'][0]
        src = s['source']
        a, b = s['range']
        speed = s.get('speed', 1.0)
        moving = (b - a) / speed
        hold = self.length(s, moving)
        vf = self.fixed_crop(s, src, a, b)
        out = os.path.join(self.work, s['name'] + '.mp4')
        run(['ffmpeg', '-y', '-ss', str(a), '-to', str(b), '-i', self.take(src), '-i', cap, '-filter_complex',
             f'[0:v]setpts=(PTS-STARTPTS)/{speed},fps={FPS},{vf},{self.fit()},'
             f'tpad=stop_mode=clone:stop_duration={hold:.3f}[v];[v][1:v]vstack,setsar=1', *ENC, out])
        print(f"{s['name']}: {a}-{b} s of {src} at {speed}x, held {hold:.1f} s -> {duration(out):.1f} s")
        return out

    def pop_scene(self, s, cap):
        bg = s['background']
        still = os.path.join(self.work, s['name'] + '-bg.png')
        t = bg['t']
        vf = self.fixed_crop({**bg, 'name': s['name'] + ' background'}, bg['source'], t, t + 0.25)
        run(['ffmpeg', '-y', '-ss', str(t), '-i', self.take(bg['source']), '-frames:v', '1', '-filter_complex',
             f'{vf},{self.fit()},eq=brightness=-0.28:saturation=0.6', still])
        lo, hi = s['frames']
        folder = os.path.join(self.raw, s['source'])
        frames = sorted(os.path.join(folder, p) for p in os.listdir(folder)
                        if p.endswith('.png') and lo <= int(p[:5]) <= hi)
        if not frames:
            sys.exit(f"{s['name']}: no frames between {lo} and {hi} in {folder}")
        rate = s.get('rate', 2.5)
        lst = os.path.join(self.work, s['name'] + '-frames.txt')
        with open(lst, 'w') as o:
            for p in frames:
                o.write(f"file '{os.path.abspath(p)}'\nduration {1 / rate:.4f}\n")
            o.write(f"file '{os.path.abspath(frames[-1])}'\n")
        lead = s.get('lead', 0.8)
        moving = lead + len(frames) / rate
        hold = self.length(s, moving)
        total = moving + hold
        out = os.path.join(self.work, s['name'] + '.mp4')
        run(['ffmpeg', '-y', '-loop', '1', '-t', f'{total:.3f}', '-i', still, '-f', 'concat', '-safe', '0', '-i', lst,
             '-i', cap, '-filter_complex',
             f"[1:v]fps={FPS},scale=-2:{s.get('height', 880)},format=rgba,tpad=start_duration={lead}:start_mode=add:"
             f"color=black@0.0:stop_mode=clone:stop_duration={hold:.3f},fade=t=in:st={lead}:d=0.4:alpha=1[p];"
             f"[0:v]fps={FPS},format=rgba[bg];[bg][p]overlay=(W-w)/2:(H-h)/2:shortest=1,format=yuv420p[v];"
             f"[v][2:v]vstack,setsar=1", '-t', f'{total:.3f}', *ENC, out])
        print(f"{s['name']}: {len(frames)} pop-up frames at {rate}/s over its page, held {hold:.1f} s -> {duration(out):.1f} s")
        return out

    def go(self):
        clips = []
        for i, item in enumerate(self.sb['sequence'], 1):
            if 'card' in item:
                clips.append(self.card(f'card{i:02d}', item['card']))
                continue
            s = item['scene']
            cap = self.caption(s['name'], s.get('kicker', ''), s['caption'])
            clips.append(self.main_scene(s, cap) if s.get('kind', 'main') == 'main' else self.pop_scene(s, cap))
        durs = [duration(c) for c in clips]
        out = os.path.join(self.here, self.sb.get('out', 'demo.mp4'))
        args, chain, prev, off = [], [], '[0:v]', 0.0
        for c in clips:
            args += ['-i', c]
        for k in range(1, len(clips)):
            off += durs[k - 1] - XF
            chain.append(f'{prev}[{k}:v]xfade=transition=fade:duration={XF}:offset={off:.3f}[x{k}]')
            prev = f'[x{k}]'
        if chain:
            run(['ffmpeg', '-y', *args, '-filter_complex', ';'.join(chain), '-map', prev, *ENC, out])
        else:
            run(['ffmpeg', '-y', *args, *ENC, out])
        starts, t = [], 0.0
        for c, d in zip(clips, durs):
            starts.append([os.path.basename(c)[:-4], round(t, 3), round(d, 3)])
            t += d - XF
        json.dump({'video': os.path.basename(out), 'crossfade': XF, 'clips': starts},
                  open(os.path.join(self.here, 'starts.json'), 'w'), indent=1)
        sheet = out[:-4] + '-review.png'
        run(['ffmpeg', '-y', '-i', out, '-vf', 'fps=1,scale=320:-1,tile=10x14', '-frames:v', '1', sheet])
        print(f'wrote {out} ({duration(out):.1f} s), starts.json, and the 1 fps review sheet {sheet}')


if __name__ == '__main__':
    path = sys.argv[1] if len(sys.argv) > 1 else 'storyboard.json'
    Build(json.load(open(path)), os.path.dirname(os.path.abspath(path))).go()
