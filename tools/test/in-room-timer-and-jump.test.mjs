// Defects found in the real 24-part Live presentation of December 13, 2026: an expired timer stayed
// up over every later part, and a tap on a row of the run of show did nothing while a question was open.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { openRoomHost } from './fixtures/open-room-harness.mjs';
import { roomsWorker, keyPair } from './fixtures/rooms-worker-harness.mjs';
const require = createRequire(import.meta.url);
const Merge = require('../../assets/session-merge.js');
const R = require('../../assets/room-lib.js');
const K = require('../../assets/part-card-lib.js');
const A = require('../../assets/addon-lib.js');
const FILE = JSON.parse(readFileSync(new URL('./fixtures/all-parts-plan.json', import.meta.url), 'utf8'));
const SESSION = Merge.planOf(FILE);
const PARTS = SESSION.parts;
const read = (p) => readFileSync(new URL('../../' + p, import.meta.url), 'utf8');
const W = await roomsWorker();
after(() => W.stop());
const secret = (s) => s.padEnd(20, 'x');

async function leaderOn(opts) {
  const h = openRoomHost(Object.assign({ inperson: true, noStages: true, guest: true, inRoom: true, key: 'k'.repeat(32), ready: SESSION }, opts || {}));
  await h.advance(500);
  return h;
}
const rowFor = (h, title) => h.root.querySelectorAll('.pc-row-btn').find((b) => new RegExp(', ' + title + '(, done|, on now)?(\\. Go to it)?$').test(b.getAttribute('aria-label')));
const tap = async (h, title) => { const b = rowFor(h, title); assert.ok(b, 'a row for ' + title); b.click(); await h.advance(300); };
// The run of show repeats its rows inside the fold of every part, so one part on now is one distinct row.
const nowRows = (h) => { const seen = new Set(); return h.root.querySelectorAll('.pc-row').filter((li) => li.classList.contains('is-now')).filter((li) => { const k = li.querySelector('.pc-row-btn').getAttribute('aria-label'); if (seen.has(k)) return false; seen.add(k); return true; }); };
const nextOf = (i) => 'Next: ' + K.kindTitle(K.kindWord(PARTS[i]), PARTS[i].title);
const nextLabel = (h) => { const b = h.root.querySelector('.p2-next'); return b ? (b.getAttribute('aria-label') || b.textContent.trim()) : ''; };
const idx = (title) => PARTS.findIndex((p) => p.title === title);

test('a timer that ran out lets go five seconds later, on every device, and a running one stays', () => {
  const room = { on: true, inperson: true, show: 'card', card: 'Read', host: 'h', clock: { endsAt: 100000, label: 'Timer' } };
  const view = (now) => R.toView(room, { addon: A, now });
  const real = Date.now; 
  try {
    Date.now = () => 100000 - 30000; assert.equal(view().card.endsAt, 100000, 'running: kept');
    Date.now = () => 100000 + 4000; assert.equal(view().card.endsAt, 100000, 'just ran out: Time is up still shows');
    Date.now = () => 100000 + 6000; assert.equal(view().card.endsAt, null, 'a few seconds on: gone');
    const wb = Object.assign({}, room, { show: 'workbook', workbook: { title: 'W' } });
    assert.equal(R.toView(wb, { addon: A }).card.endsAt, null, 'the huge Time is up on the workbook stage is gone too');
    const meet = Object.assign({}, room, { inperson: false });
    assert.equal(R.toView(meet, { addon: A }).card.endsAt, 100000, 'negative control: a Meet room keeps its expired clock');
  } finally { Date.now = real; }
});

test('the stage and the phone redraw by a local timeout, and a part started after expiry clears the timer', async () => {
  assert.match(read('assets/addon-stage.js'), /clockTimer = setTimeout\(roomDraw,/, 'the stage sets its own timeout at expiry');
  const h = await leaderOn();
  await h.press('Start: Instructions');
  await h.press('Next: Timer');
  assert.ok(h.relay.room.clock, 'the timer is running');
  await h.advance(130000);
  await tap(h, 'Plain slides');
  assert.equal(h.relay.room.clock, null, 'an expired timer is gone when the next part starts');
  await tap(h, 'Timer');
  assert.ok(h.relay.room.clock && h.relay.room.clock.label === 'Timer', 'starting the timer part sets a timer');
  const p = await (async () => { const x = openRoomHost({ guest: true, inRoom: true, inperson: true, storage: { 'hs-room-name': 'T' } }); await x.advance(100); x.relay.lead({ t: 'start', title: 'D' }); await x.advance(100); return x; })();
  p.relay.lead({ t: 'clock', seconds: 600, label: 'Old' });
  const first = p.relay.room.clock.endsAt;
  await p.advance(1000);
  p.relay.lead({ t: 'clock', seconds: 3, label: 'Quick' });
  assert.ok(p.relay.room.clock.label === 'Quick' && p.relay.room.clock.endsAt < first, 'a new timer replaces the old one');
  await p.advance(1100);
  assert.equal(p.root.querySelector('.moment-clock').hidden, false);
  await p.advance(9000);
  assert.equal(p.root.querySelector('.moment-clock').hidden, true, 'the phone lets go a few seconds after zero');
});

test('timer chip css: a slim line on a phone, a small chip in the margin on the projector, only in person', () => {
  const site = read('assets/site.css'), pj = read('assets/projector.css');
  assert.match(site, /\.addon-stage\.is-inperson \.stage-leader-clock \{ top: 0; right: 0; left: 0;/);
  assert.match(pj, /body\[data-projector\] \.addon-stage\.is-inperson \.stage-leader-clock \{ top: 0.6vh;/);
  assert.match(pj, /has-lclock \.stage-ready:not\(\[hidden\]\)[^{]*\{ padding-top: 5vh; \}/);
});

test('the brand mark stays on the propose and vote board and the drawing on the projector', () => {
  assert.match(read('assets/projector.css'), /\[data-view="roomdraw"\]:not\(\[hidden\]\), \[data-view="roomboard"\]:not\(\[hidden\]\)\) \.stage-head \.addon-mark \{ visibility: visible;/);
});

// Every state a leader may be in when they tap a row.
const STATES = [
  ['a question open', 'One choice', 'Plain slides'],
  ['a scale question open', 'A scale', 'Model, shared'],
  ['slides mid-part', 'Kinetic slides, order', 'One word'],
  ['a model', 'Model, a copy each', 'Propose and vote'],
  ['the workbook', 'A workbook', 'Draw together'],
  ['the last part', 'In groups', 'Instructions']
];
for (const [name, from, to] of STATES) {
  test('tapping a row from ' + name + ' puts that part current at once, with no question to answer', async () => {
    const h = await leaderOn();
    await tap(h, from);
    if (/question/.test(name)) assert.notEqual(h.relay.room.question.open, false, 'the question is open before the tap');
    const mark = h.relay.sent.length;
    await tap(h, to);
    assert.equal(nowRows(h).length, 1);
    assert.match(nowRows(h)[0].querySelector('.pc-row-btn').getAttribute('aria-label'), new RegExp(', ' + to + ', on now'));
    assert.ok(!/Go|Stay/.test(h.root.querySelector('.pc-confirm, .pc-ask') ? h.root.querySelector('.pc-confirm, .pc-ask').textContent : ''), 'no confirmation');
    const i = idx(to), p = PARTS[i];
    if (p.kind === 'question') assert.equal(h.relay.room.question.prompt, p.prompt);
    else assert.notEqual(h.relay.room.show === 'question' && h.relay.room.question.open !== false, true, 'no question is left open under the new part');
    if (p.kind === 'talk') assert.equal(h.relay.room.show, 'slides');
    if (p.kind === 'vote') assert.equal(h.relay.room.show, 'board');
    if (p.kind === 'draw') assert.equal(h.relay.room.show, 'draw');
    if (i + 1 < PARTS.length && p.kind !== 'question' && p.kind !== 'talk') assert.equal(nextLabel(h), nextOf(i + 1));
    if (/question/.test(name)) assert.ok(h.relay.sent.slice(mark).some((m) => m.t === 'close'), 'the open question was closed first');
    // Back and Next continue from there.
    if (i + 1 < PARTS.length && p.kind !== 'question' && p.kind !== 'talk') { await h.press(nextOf(i + 1)); assert.match(nowRows(h)[0].querySelector('.pc-row-btn').getAttribute('aria-label'), new RegExp(', ' + PARTS[i + 1].title + ', ')); }
  });
}

test('a tap on a row while a question is open reaches the projector and both phones in the real Worker', async () => {
  const h = await leaderOn();
  await tap(h, 'One choice');
  const code = 'tjw-aacd-xyz';
  const { key, keyHash } = await keyPair();
  await W.readyPost(code, { session: SESSION, keyHash, inperson: true });
  const lead = await W.hello(code, { secret: secret('lead'), name: 'Lead', role: 'panel', key });
  await W.say(code, lead, { t: 'start', title: SESSION.title });
  const ana = await W.hello(code, { secret: secret('ana'), name: 'Ana', role: 'panel' });
  const bo = await W.hello(code, { secret: secret('bo'), name: 'Bo', role: 'panel' });
  const proj = await W.hello(code, { secret: secret('pj'), name: '', role: 'projector' });
  for (const m of h.relay.sent.filter((x) => !['hello', 'time', 'place', 'ping', 'name', 'vreport', 'start', 'end', 'keeps'].includes(x.t))) await W.say(code, lead, m);
  W.flush(code);
  const marks = [proj, ana, bo].map((ws) => ws.got.length);
  const mark = h.relay.sent.length;
  await tap(h, 'Propose and vote');
  for (const m of h.relay.sent.slice(mark).filter((x) => !['hello', 'time', 'place', 'ping', 'name', 'vreport'].includes(x.t))) await W.say(code, lead, m);
  W.flush(code);
  [proj, ana, bo].forEach((ws, i) => {
    const r = ws.got.slice(marks[i]).filter((m) => m.t === 'room').map((m) => m.room).pop();
    assert.ok(r, 'device ' + i + ' was sent the room');
    assert.equal(r.show, 'board', 'device ' + i + ' shows the part tapped');
    assert.equal(r.board, PARTS[idx('Propose and vote')].prompt);
  });
});

test('a room in a call keeps its question before leaving a part with answers coming', () => {
  const src = read('assets/open-room.js');
  assert.match(src, /if \(room && room\.inperson && !live\) return '';\n\s+var st = \{ open: asking\(\)/, 'a Live presentation asks only while answers are still coming (LEADER-DESIGN.md)');
});
