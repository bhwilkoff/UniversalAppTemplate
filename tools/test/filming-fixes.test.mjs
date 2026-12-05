// Three findings from filming the breakout demo video (December 4, 2026).
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import { apply, blank } from '../rooms/room-logic.js';
const lib = createRequire(import.meta.url)('../../assets/breakouts-lib.js');
const read = (p) => fs.readFileSync(new URL('../../' + p, import.meta.url), 'utf8');

test('a renamed room is renamed in every room choice of the setup at once (room 1 renamed Message still read Pricing)', () => {
  const sel = () => ({ options: [{ text: 'Pricing' }, { text: 'Room 2' }] });
  const a = sel(), b = sel();
  lib.relabelRooms([a, b], ['Message', '']);
  assert.deepEqual(a.options.map((o) => o.text), ['Message', 'Room 2']);
  assert.deepEqual(b.options.map((o) => o.text), ['Message', 'Room 2']);
  lib.relabelRooms([a], ['   ', 'Build']);
  assert.deepEqual(a.options.map((o) => o.text), ['Room 1', 'Build']);
  assert.equal(lib.roomChoiceName(['  Pricing '], 0), 'Pricing');
  assert.equal(lib.roomChoiceName([], 4), 'Room 5');
  const src = read('assets/breakouts.js');
  assert.match(src, /roomNames\[i\] = nm\.value;[^\n]*L\.relabelRooms\(/, 'typing a name relabels the choices');
  assert.match(src, /L\.roomChoiceName\(roomNames, k\)/, 'the choices are drawn with the same names');
});

test('one pasted link per room launches; too few says how many more, and Google is not asked again', () => {
  const A = 'https://meet.google.com/abc-defg-hij', B = 'https://meet.google.com/klm-nopq-rst', C = 'https://meet.google.com/uvw-xyza-bcd';
  assert.deepEqual(lib.pastedRooms([A], 1), { links: [A] });
  assert.deepEqual(lib.pastedRooms([A, B, C], 2), { links: [A, B] });
  assert.equal(lib.pastedRooms([], 2), null);
  assert.equal(lib.pastedRooms(null, 2), null);
  assert.deepEqual(lib.pastedRooms([A], 2), { line: 'Paste 1 more Meet link, one for each room.' });
  assert.deepEqual(lib.pastedRooms([A], 3), { line: 'Paste 2 more Meet links, one for each room.' });
  const src = read('assets/open-room.js');
  assert.match(src, /B\.pastedRooms\(pasted, n\)/, 'the next press reads the paste box against the Rooms count');
  assert.doesNotMatch(src, /pasted\.length >= 2/);
});

test('an open room takes the Rooms count down to one, and its rows and field agree', () => {
  assert.equal(lib.openRooms(1, 12), 1);
  assert.equal(lib.openRooms(1, 0), 1);
  assert.equal(lib.openRooms(null, 1), 1);
  assert.equal(lib.openRooms(5, 0), 1);
  const src = read('assets/open-room.js');
  assert.match(src, /n\.min = 1;/);
  assert.match(src, /n\.value = roomsFor\(n\.value\); drawBoxes\(\)/, 'the field shows the count the rows use');
});

test('the relay launches one room from one link (deploy the rooms Worker first)', () => {
  const r = blank(), H = { pid: 'h', name: 'Host', isHere: () => true };
  apply(r, H, { t: 'start' }, 1);
  const who = { ...H, present: ['h', 'a'] };
  assert.deepEqual(apply(r, who, { t: 'groups', links: ['https://meet.google.com/abc-defg-hij'], minutes: 10 }, 2, { shuffle: (x) => x }), { room: true });
  assert.equal(r.groups.length, 1);
  assert.deepEqual(r.groups[0].members, ['a']);
  const r2 = blank(); apply(r2, H, { t: 'start' }, 1);
  assert.match(apply(r2, who, { t: 'groups', links: ['https://zoom.us/j/1'] }, 2).error, /a Meet link for each room/);
});

test('the board page paints in its theme from the first frame, and the stage frame behind it is never white', () => {
  const html = read('board/index.html');
  const head = html.slice(0, html.indexOf('</head>'));
  assert.match(head, /<meta name="color-scheme" content="light dark">/);
  const style = head.indexOf('<style>'), firstSheet = head.indexOf('<link rel="stylesheet"');
  assert.ok(style > 0 && style < firstSheet, 'the background is set before any stylesheet or script loads');
  assert.match(head, /html \{ background: #FFFFFF; \}/);
  assert.match(head, /@media \(prefers-color-scheme: dark\) \{ html:not\(\[data-theme="light"\]\) \{ background: #131916; \} \}/);
  assert.match(head, /html\[data-theme="dark"\] \{ background: #131916; \}/);
  const css = read('assets/site.css');
  assert.doesNotMatch(css, /\.stage-board:not\(\[hidden\]\) \{[^}]*background: #fff/);
  assert.match(css, /\.stage-board iframe \{[^}]*color-scheme: normal/);
});
