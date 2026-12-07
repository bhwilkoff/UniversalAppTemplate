#!/usr/bin/env python3
"""The frame-difference review gate (review-demo-video skill, step 6).

    python3 gate.py demo.mp4 [starts.json]

Reads the clip starts build_video.py wrote and checks the finished video:

- constant frame rate (r_frame_rate equals avg_frame_rate) and its duration;
- every boundary is a crossfade: sampled at the full frame rate across the
  boundary, the change is spread over many frames, not one jump (a hard cut);
- frame-difference spikes, sampled at 4 fps inside every clip and 8 fps for
  2 s either side of every boundary (mean difference over 6, or over 8% of
  pixels changed a lot). Spikes inside a crossfade are expected; every other
  spike is listed with a frame pair in gate/ to check by eye and explain in
  gate.md. A 1 fps sheet cannot see these.

Exits 1 on a variable frame rate or a hard cut. Stdlib and ffmpeg only.
"""
import json, os, subprocess, sys

GW, GH = 160, 90


def probe(video):
    out = subprocess.run(['ffprobe', '-v', 'error', '-select_streams', 'v:0', '-show_entries',
                          'stream=r_frame_rate,avg_frame_rate:format=duration', '-of', 'json', video],
                         capture_output=True, text=True).stdout
    j = json.loads(out)
    st = j['streams'][0]

    def rate(x):
        n, d = x.split('/')
        return float(n) / float(d) if float(d) else 0.0
    return rate(st['r_frame_rate']), rate(st['avg_frame_rate']), float(j['format']['duration'])


def grab(video, t0, t1, fps):
    t0 = max(0.0, t0)
    b = subprocess.run(['ffmpeg', '-loglevel', 'error', '-ss', f'{t0:.3f}', '-to', f'{t1:.3f}', '-i', video, '-vf',
                        f'fps={fps},scale={GW}:{GH},format=gray', '-f', 'rawvideo', '-'], capture_output=True).stdout
    n = GW * GH
    return t0, [b[i:i + n] for i in range(0, len(b) - n + 1, n)]


def diff(a, b):
    total = changed = 0
    for x, y in zip(a, b):
        d = x - y if x > y else y - x
        total += d
        changed += d > 40
    return total / len(a), changed / len(a)


def main():
    video = sys.argv[1]
    starts_path = sys.argv[2] if len(sys.argv) > 2 else os.path.join(os.path.dirname(os.path.abspath(video)), 'starts.json')
    sj = json.load(open(starts_path))
    clips, xf = sj['clips'], sj.get('crossfade', 0.4)
    r, avg, total = probe(video)
    cfr = abs(r - avg) < 0.01
    print(f'frame rate: r={r:.3f} avg={avg:.3f} ({"constant" if cfr else "VARIABLE"}); duration {total:.2f} s; '
          f'{len(clips)} clips')
    failed = not cfr

    print('boundaries:')
    for name, st, _ in clips[1:]:
        t0, fr = grab(video, st - 0.1, st + xf + 0.1, round(r) or 30)
        steps = [diff(fr[i - 1], fr[i])[0] for i in range(1, len(fr))]
        whole = sum(steps)
        biggest = max(steps) if steps else 0.0
        hard = whole > 3 and biggest > 0.6 * whole
        failed |= hard
        print(f'  {st:8.2f} into {name:14s} change {whole:6.1f} over {len(steps)} frames, largest step '
              f'{biggest:5.1f} -> {"HARD CUT" if hard else "crossfade"}')

    windows = []
    for name, st, du in clips:
        windows.append(('in:' + name, st, st + du, 4))
        if st > 0:
            windows.append(('edge:' + name, st - 2, st + 2, 8))
    spikes = {}
    for label, a, b, fps in windows:
        t0, fr = grab(video, a, min(b, total), fps)
        for i in range(1, len(fr)):
            d, frac = diff(fr[i - 1], fr[i])
            if d > 6 or frac > 0.08:
                t = round(t0 + i / fps, 2)
                spikes.setdefault(t, (label, d, frac))

    def crossfade_at(t):
        return any(st - 0.15 <= t <= st + xf + 0.25 for _, st, _ in clips[1:])

    os.makedirs('gate', exist_ok=True)
    lines, unexplained = [], 0
    for t in sorted(spikes):
        label, d, frac = spikes[t]
        why = 'crossfade' if crossfade_at(t) else 'CHECK BY EYE'
        if why != 'crossfade':
            unexplained += 1
            subprocess.run(['ffmpeg', '-loglevel', 'error', '-y', '-ss', f'{max(0, t - 0.25):.3f}', '-i', video,
                            '-frames:v', '1', '-vf', 'fps=4,scale=640:-1,tile=2x1', '-update', '1',
                            os.path.join('gate', f'{t:07.2f}.png')])
        lines.append(f'{t:8.2f} {label:18s} diff={d:5.1f} changed={frac:.3f} {why}')
    open(os.path.join('gate', 'spikes.txt'), 'w').write('\n'.join(lines) + '\n')
    print(f'spikes: {len(lines)}, {len(lines) - unexplained} inside crossfades, {unexplained} to check by eye '
          f'(frame pairs in gate/, list in gate/spikes.txt)')
    for line in lines:
        if line.endswith('CHECK BY EYE'):
            print('  ' + line)
    sys.exit(1 if failed else 0)


if __name__ == '__main__':
    main()
