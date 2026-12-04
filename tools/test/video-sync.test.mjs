import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { videoSrc } from '../rooms/room-logic.js';
const require = createRequire(import.meta.url);
const V = require('../../assets/video-sync-lib.js');
const R = require('../../assets/room-lib.js');
globalThis.LiveLib = globalThis.LiveLib || require('../../assets/live-lib.js');
const A = require('../../assets/addon-lib.js');

test('a room showing a video draws the video view on an open room stage and through a cohort panel', () => {
  const video = { src: { kind: 'archive', id: 'item', url: 'https://archive.org/download/item/a.mp4', file: 'a.mp4' }, name: 'A film', playing: true, pos: 3, rate: 1, at: 1000, seq: 2, watch: { sync: 2, catching: 0, own: 0, press: 1, buffer: 0, total: 3 } };
  const room = { on: true, host: 'h', show: 'video', video };
  assert.deepEqual(R.toView(room, { you: 'h' }), { mode: 'video', part: null, video, lead: true });
  assert.equal(R.toView(room, { you: 'x' }).lead, false);
  const back = A.readStageMessage(A.stageMessage({ mode: 'video', part: null, video, room: 'abc-defg-hij', lead: false }));
  assert.equal(back.mode, 'video'); assert.equal(back.room, 'abc-defg-hij'); assert.deepEqual(back.video.src, video.src); assert.equal(back.video.watch.press, 1);
  assert.equal(A.readStageMessage(A.stageMessage({ mode: 'video', video, room: 'not a code' })).room, null);
  assert.equal(A.readStageMessage(A.stageMessage({ mode: 'video', video: { src: { kind: 'file', url: 'javascript:alert(1)' } } })), null, 'a file must have an https address');
  assert.equal(A.readStageMessage(A.stageMessage({ mode: 'video', video: { src: { kind: 'youtube', id: 'x' } } })), null);
});

test('a pasted link is read as the video it names', () => {
  assert.deepEqual(V.parseSource('https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=42'), { kind: 'youtube', id: 'dQw4w9WgXcQ', url: null });
  assert.equal(V.parseSource('youtu.be/dQw4w9WgXcQ').id, 'dQw4w9WgXcQ');
  assert.equal(V.parseSource('https://m.youtube.com/shorts/dQw4w9WgXcQ').id, 'dQw4w9WgXcQ');
  assert.equal(V.parseSource('https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ').id, 'dQw4w9WgXcQ');
  assert.deepEqual(V.parseSource('https://archive.org/details/Popeye_forPresident'), { kind: 'archive', id: 'Popeye_forPresident', url: null });
  assert.deepEqual(V.parseSource('https://archive.org/details/item/My%20Film.mp4'), { kind: 'archive', id: 'item', url: 'https://archive.org/download/item/My%20Film.mp4', file: 'My Film.mp4' });
  assert.equal(V.parseSource('https://archive.org/embed/item').kind, 'archive');
  assert.equal(V.parseSource('https://archive.org/details/item/notes.txt').url, null, 'a file that is not a video means the item');
  assert.deepEqual(V.parseSource('https://example.com/clips/talk.webm?x=1'), { kind: 'file', id: null, url: 'https://example.com/clips/talk.webm?x=1' });
  for (const bad of ['', 'hello', 'http://example.com/a.mp4', 'https://example.com/page', 'https://www.youtube.com/watch?v=short', 'https://youtube.com/channel/abc', 'https://archive.org/search?query=x', 'javascript:alert(1)//a.mp4']) {
    assert.equal(V.parseSource(bad), null, bad);
  }
});

test('the panel and the room accept and refuse the same sources', () => {
  const samples = [
    'https://www.youtube.com/watch?v=dQw4w9WgXcQ', 'https://archive.org/details/Popeye_forPresident', 'https://archive.org/download/item/a%20b.mp4',
    'https://example.com/a.mp4', 'https://example.com/a.MOV'
  ].map(V.parseSource).concat([
    { kind: 'file', url: 'http://example.com/a.mp4' }, { kind: 'archive', id: 'a b' }, { kind: 'archive', id: 'x', url: 'https://elsewhere/download/x/a.mp4' },
    { kind: 'youtube', id: '!!!!!!!!!!!' }, { kind: 'page', url: 'https://example.com/a.mp4' }, null
  ]);
  for (const s of samples) {
    const a = V.sourceOk(s), b = videoSrc(s);
    assert.equal(!!a, !!b, JSON.stringify(s));
    if (a) { assert.equal(a.kind, b.kind); assert.equal(a.id, b.id); assert.equal(a.url, b.url); }
  }
});

test('an archive.org item plays its h.264 file, never a private one or an old revision', () => {
  const md = { files: [
    { name: 'film.mpeg', format: 'MPEG2' },
    { name: 'film.ia.mp4', format: 'h.264 IA', private: 'true' },
    { name: 'history/files/film_512kb.mp4.~1~', format: 'h.264' },
    { name: 'film.mp4', format: 'MPEG4' },
    { name: 'film_512kb.mp4', format: 'h.264' },
    { name: 'film.ogv', format: 'Ogg Video' }
  ] };
  assert.equal(V.pickArchiveFile(md), 'film_512kb.mp4');
  assert.equal(V.pickArchiveFile({ files: [{ name: 'a.webm' }, { name: 'b.mp4', format: 'MPEG4' }] }), 'b.mp4');
  assert.equal(V.pickArchiveFile({ files: [{ name: 'a.ogv' }] }), null);
  assert.equal(V.pickArchiveFile(null), null);
  assert.equal(V.archiveUrl('item', 'dir/My Film #1.mp4'), 'https://archive.org/download/item/dir/My%20Film%20%231.mp4');
});

test('the expected position runs with the room clock while playing and stands while paused', () => {
  const s = { playing: true, pos: 10, rate: 1, at: 5000 };
  assert.equal(V.expected(s, 7500), 12.5);
  assert.equal(V.expected({ ...s, rate: 1.5 }, 7000), 13);
  assert.equal(V.expected({ ...s, playing: false }, 99999), 10);
  assert.equal(V.expected({ playing: true, pos: 0, rate: 1, at: 5000 }, 4000), 0, 'never before the start');
});

test('the drift policy: leave small gaps, nudge middling ones, jump large ones', () => {
  assert.equal(V.steer('file', 10, 10.1, 1, false).act, 'none');
  const n = V.steer('archive', 10, 10.5, 1, false);
  assert.equal(n.act, 'rate'); assert.equal(n.rate, 1.05); assert.equal(n.nudging, true);
  assert.equal(V.steer('file', 10.5, 10, 1, false).rate, 0.95, 'ahead slows down');
  assert.equal(V.steer('file', 10, 11.5, 1, false).rate, 1.1, 'over half a second pushes harder');
  assert.equal(V.steer('file', 10, 10.12, 1, true).rate, 1.05, 'a nudge keeps going until within 0.1 s');
  const done = V.steer('file', 10, 10.05, 1, true);
  assert.deepEqual([done.act, done.rate, done.nudging], ['rate', 1, false], 'then the room rate comes back');
  const far = V.steer('file', 10, 13, 1, false, 0.4);
  assert.equal(far.act, 'seek'); assert.equal(far.to, 13.4);
  assert.equal(V.steer('youtube', 10, 10.6, 1, false).act, 'none', 'YouTube does not nudge');
  assert.equal(V.steer('youtube', 10, 10.9, 1, false).act, 'seek', 'YouTube jumps over 0.75 s');
});

test('the room clock comes from the ping with the shortest round trip', () => {
  // Server clock = local + 5000. The slow ping's answer was delayed on the way back.
  const samples = [
    { sent: 100, back: 400, server: 5110 },
    { sent: 1000, back: 1040, server: 6020 },
    { sent: 2000, back: 2600, server: 7050 }
  ];
  const o = V.offsetOf(samples);
  assert.equal(o.rtt, 40); assert.equal(o.offset, 5000);
  // Negative control: averaging every sample's offset is off by over 100 ms.
  const avg = samples.reduce((n, s) => n + s.server - (s.sent + (s.back - s.sent) / 2), 0) / samples.length;
  assert.ok(Math.abs(avg - 5000) > 100);
  assert.equal(V.offsetOf([{ sent: 5, back: 1, server: 9 }, null]), null);
});

test('a jump learns how long it takes to land', () => {
  assert.equal(V.nextLead(undefined, 1), 0.51);
  assert.equal(V.nextLead(0.3, -1), 0.3);
  assert.equal(V.nextLead(0.3, 100), 2);
});

test('a stage reports one word, and the leader reads counts with no names', () => {
  assert.equal(V.statusOf({ needsPress: true, own: true }), 'press');
  assert.equal(V.statusOf({ own: true, buffering: true }), 'own');
  assert.equal(V.statusOf({ buffering: true }), 'buffer');
  assert.equal(V.statusOf({ off: 0.2 }), 'sync');
  assert.equal(V.statusOf({ off: -0.8 }), 'catching');
  assert.equal(V.watchLine({ sync: 11, catching: 2, own: 1, press: 3, buffer: 0, total: 17 }), 'Watching: 11 in step, 2 catching up, 1 on their own, 3 have not pressed play');
  assert.equal(V.watchLine({ press: 1, total: 1 }), 'Watching: 1 has not pressed play');
  assert.equal(V.watchLine(null), 'No one else has the video open yet.');
});

test('a video opens on its own page at the moment', () => {
  assert.equal(V.openLink({ kind: 'youtube', id: 'dQw4w9WgXcQ' }, 61.7), 'https://youtu.be/dQw4w9WgXcQ?t=61');
  assert.equal(V.openLink({ kind: 'archive', id: 'item', file: 'a b.mp4' }, 5), 'https://archive.org/details/item/a%20b.mp4?start=5');
  assert.equal(V.openLink({ kind: 'file', url: 'https://x.org/a.mp4#t=3' }, 0), 'https://x.org/a.mp4');
  assert.equal(V.clockText(3725), '1:02:05');
  assert.equal(V.clockText(65), '1:05');
});

// Two followers, simulated in steps of 100 ms with the stage's 500 ms check,
// one 3 s behind and one just after a jump that landed 0.4 s late: both end
// within a quarter second of the room. With steering off (the negative
// control), the gap stays.
function simulate(kind, start, steerOn) {
  const room = { playing: true, pos: 0, rate: 1, at: 0 };
  let local = start, rate = 1, nudging = false, worst = 0;
  for (let t = 0; t <= 20000; t += 100) {
    if (steerOn && t % 500 === 0) {
      const d = V.steer(kind, local, V.expected(room, t), room.rate, nudging, 0);
      if (d.act === 'seek') local = d.to; else rate = d.rate;
      nudging = d.nudging;
    }
    local += 0.1 * rate;
    if (t > 15000) worst = Math.max(worst, Math.abs(V.expected(room, t + 100) - local));
  }
  return worst;
}
test('followers converge after a 3 s offset and after a jump (negative control: no steering, no convergence)', () => {
  for (const kind of ['file', 'archive', 'youtube']) {
    assert.ok(simulate(kind, -3, true) < 0.25, kind + ' from 3 s behind');
    assert.ok(simulate(kind, 0.4, true) < (kind === 'youtube' ? 0.76 : 0.25), kind + ' after a late jump');
  }
  assert.ok(simulate('file', -3, false) > 2.9);
  assert.ok(simulate('file', 0.4, false) > 0.39);
});

test('past the video’s own length a stage is at the end, and says so', () => {
  assert.equal(V.atEnd(554.9, 555), true);
  assert.equal(V.atEnd(600, 555), true);
  assert.equal(V.atEnd(300, 555), false);
  assert.equal(V.atEnd(600, 0), false, 'an unknown length is never the end');
  assert.equal(V.statusOf({ ended: true, needsPress: true }), 'ended');
  assert.equal(V.watchLine({ sync: 1, ended: 2, total: 3 }), 'Watching: 1 in step, 2 at the end');
});
