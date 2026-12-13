// The pulse (research/inroom/PLAN.md, 0c): a room in person feels its way
// through a session, and the leader (and, on a switch, the projector) sees
// how, as counts over time. It is off unless the session says so; it keeps no
// person; Meet and Zoom rooms are as they were. The rooms Worker runs in node
// as it does in production.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { roomsWorker, keyPair, SESSION } from './fixtures/rooms-worker-harness.mjs';
import { apply, blank, publicRoom, notePulse, pulsePublic, momentOf, PULSE } from '../rooms/room-logic.js';
const require = createRequire(import.meta.url);
const PU = require('../../assets/pulse-lib.js');
const RR = require('../../assets/run-record.js');
const MP = require('../../assets/my-page-lib.js');
const read = (p) => readFileSync(new URL('../../' + p, import.meta.url), 'utf8');

const W = await roomsWorker();
after(() => W.stop());
let n = 0;
const nextCode = () => { const c = 'pls-' + String.fromCharCode(97 + (n % 26)) + String.fromCharCode(97 + (Math.floor(n / 26) % 26)) + 'cd-xyz'; n++; return c; };
const secret = (s) => s.padEnd(20, 'x');

// A room in person (or, with plain, a Meet or Zoom room with no seal) with a leader, two phones, and a projector.
async function room(plain, start) {
  const code = nextCode();
  const { key, keyHash } = await keyPair();
  if (!plain) await W.readyPost(code, { session: SESSION, keyHash, inperson: true });
  const lead = await W.hello(code, { secret: secret('lead' + code), name: 'Lead', role: 'panel', key: plain ? undefined : key });
  await W.say(code, lead, Object.assign({ t: 'start', title: 'T' }, start || {}));
  const ana = await W.hello(code, { secret: secret('ana' + code), name: 'Ana', role: 'panel' });
  const bo = await W.hello(code, { secret: secret('bo' + code), name: 'Bo', role: 'panel' });
  const proj = await W.hello(code, { secret: secret('pj' + code), name: '', role: 'projector' });
  return { code, lead, leadKey: key, ana, bo, proj, R: () => W.object(code).room.room };
}

test('a room in person ignores reactions until the session or the leader turns them on', async () => {
  const r = await room(false);
  assert.equal(r.R().reactsOpen !== true, true, 'a session without the setting starts with reactions off');
  await W.say(r.code, r.ana, { t: 'react', r: 'clap' });
  assert.equal(r.R().pulse, undefined, 'ignored on the server, not only hidden on the phone');
  await W.say(r.code, r.lead, { t: 'reactions', open: true });
  await W.say(r.code, r.ana, { t: 'react', r: 'clap' });
  assert.equal(pulsePublic(r.R(), Date.now()).moments[0].e.clap, 1);
  await W.say(r.code, r.lead, { t: 'reactions', open: false });
  await W.say(r.code, r.ana, { t: 'react', r: 'clap' });
  assert.equal(pulsePublic(r.R(), Date.now()).moments[0].e.clap, 1, 'and ignored again when the leader turns them off');
});

test('the session file’s setting starts a room with reactions on; no setting means off', async () => {
  const on = await room(false, { reactions: true });
  assert.equal(on.R().reactsOpen, true);
  await W.say(on.code, on.bo, { t: 'react', r: 'smile' });
  assert.equal(pulsePublic(on.R(), Date.now()).moments[0].e.smile, 1);
  const off = await room(false, { reactions: false });
  assert.equal(off.R().reactsOpen, false);
  const src = read('assets/open-room.js');
  assert.match(src, /keeps: !!runFile\(\) && canKeep\(\), reactions: !!\(plan && plan\.reactions\)/, 'the panel sends the plan’s setting at start');
  assert.match(src, /sess\.about && sess\.about\.reactions === true/, 'read from the session file’s about section');
  const plan = read('assets/plan.js');
  assert.match(plan, /if \(a\.reactions === true\) out\.reactions = true/, 'kept in the file only when on');
  assert.match(plan, /People in the room can react/, 'and a switch to set it in the plan');
});

test('Agree and Disagree count only while the leader has them on, in a room in person', async () => {
  const r = await room(false);
  await W.say(r.code, r.ana, { t: 'stance', stance: 'agree' });
  assert.equal(r.R().pulse, undefined);
  assert.deepEqual(r.R().stances, {}, 'nothing kept while they are off');
  await W.say(r.code, r.lead, { t: 'stances', open: true });
  await W.say(r.code, r.ana, { t: 'stance', stance: 'agree' });
  await W.say(r.code, r.bo, { t: 'stance', stance: 'disagree' });
  const m = pulsePublic(r.R(), Date.now()).moments[0];
  assert.equal(m.a, 1); assert.equal(m.d, 1);
});

test('Meet and Zoom rooms behave exactly as before: a stance is kept, a reaction floats, and no pulse is kept or sent', async () => {
  const r = await room(true);
  await W.say(r.code, r.ana, { t: 'stance', stance: 'agree' });
  assert.equal(Object.values(r.R().stances).length, 1, 'the stance is kept as it always was');
  await W.say(r.code, r.lead, { t: 'reactions', open: true });
  await W.say(r.code, r.ana, { t: 'react', r: 'clap' });
  W.flush(r.code);
  assert.equal(r.R().pulse, undefined);
  [r.lead, r.ana, r.proj].forEach((ws) => assert.equal(ws.last('pulse'), null, 'no pulse message'));
  assert.equal(W.object(r.code).room.pulseTimer == null, true);
  assert.equal(publicRoom(blank()).moment, undefined, 'a room with reactions off carries nothing new');
  // Negative control: the same messages in a room in person are counted.
  const p = await room(false, { reactions: true });
  await W.say(p.code, p.ana, { t: 'react', r: 'clap' });
  assert.ok(p.R().pulse);
});

test('the leader gets the counts; the projector only on the leader’s switch; phones never', async () => {
  const r = await room(false, { reactions: true });
  await W.say(r.code, r.ana, { t: 'react', r: 'clap' });
  await W.say(r.code, r.bo, { t: 'react', r: 'clap' });
  W.flush(r.code);
  assert.equal(r.lead.last('pulse').pulse.moments[0].e.clap, 2, 'the leader sees the room');
  assert.equal(r.proj.last('pulse'), null, 'the projector is sent nothing until it is asked');
  assert.equal(r.ana.last('pulse'), null); assert.equal(r.bo.last('pulse'), null);
  await W.say(r.code, r.ana, { t: 'pulseShow', on: true });
  assert.notEqual(r.R().pulseShow, true, 'only the leader can put it up');
  await W.say(r.code, r.lead, { t: 'pulseShow', on: true });
  W.flush(r.code);
  assert.equal(r.proj.last('pulse').pulse.moments[0].e.clap, 2, 'on the leader’s switch the projector has it');
  await W.say(r.code, r.lead, { t: 'pulseShow', on: false });
  W.flush(r.code);
  assert.equal(r.proj.last('pulse').pulse, null, 'and is told to let it go when it is turned off');
  // No phone is sent the counts through the room either.
  r.ana.all('room').forEach((m) => assert.equal(JSON.stringify(m).includes('buckets'), false));
});

test('what is kept is counts per moment and per five seconds, with no person in it', async () => {
  const room0 = blank();
  room0.on = true; room0.reactsOpen = true; room0.show = 'slides'; room0.shown = 2;
  const t0 = 1000 * 5000 + 100;
  notePulse(room0, 'e', 'clap', t0); notePulse(room0, 'e', 'clap', t0 + 1000); notePulse(room0, 'a', null, t0 + 2000);
  notePulse(room0, 'd', null, t0 + 6000);
  room0.shown = 3; notePulse(room0, 'e', 'smile', t0 + 7000);
  const p = pulsePublic(room0, t0 + 8000);
  assert.deepEqual(p.moments.map((m) => m.k), ['s:2', 's:3']);
  assert.equal(p.moments[0].e.clap, 2); assert.equal(p.moments[0].a, 1); assert.equal(p.moments[0].d, 1);
  assert.deepEqual(p.buckets.map((b) => [b.b - 1000, b.m]), [[0, 0], [1, 0], [1, 1]], 'a new bucket every five seconds and at every moment');
  assert.equal(p.buckets[0].e.clap, 2);
  assert.equal(JSON.stringify(p).match(/pid|name|secret/i), null, 'no person field anywhere');
  assert.equal(PULSE.bucketMs, 5000);
  // A reaction that is not in the set is not counted.
  const before = JSON.stringify(room0.pulse);
  notePulse(room0, 'e', '<script>', t0); assert.equal(JSON.stringify(room0.pulse), before);
});

test('memory is capped: buckets and moments never grow past their limits', () => {
  const r = blank(); r.on = true; r.reactsOpen = true; r.show = 'slides';
  for (let i = 0; i < PULSE.buckets + 150; i++) { r.shown = i % 3; notePulse(r, 'e', 'clap', i * PULSE.bucketMs); }
  assert.equal(r.pulse.buckets.length, PULSE.buckets);
  const q = blank(); q.on = true; q.reactsOpen = true; q.show = 'slides';
  for (let i = 0; i < PULSE.moments + 30; i++) { q.shown = i; notePulse(q, 'a', null, i * PULSE.bucketMs); }
  assert.equal(q.pulse.moments.length, PULSE.moments);
  assert.ok(q.pulse.buckets.every((b) => b.m >= 0 && b.m < q.pulse.moments.length), 'buckets still point at moments after the oldest moment left');
  assert.ok(JSON.stringify(q.pulse).length < 60000, 'small enough for one saved row');
});

test('the moment follows the slide or the question on now', () => {
  const r = blank(); r.on = true;
  r.show = 'slides'; r.shown = 4;
  assert.deepEqual(momentOf(r), { k: 's:4', label: 'Slide 5' });
  r.show = 'question'; r.question = { id: 'q7', prompt: 'Which one?' };
  assert.deepEqual(momentOf(r), { k: 'q:q7', label: 'Which one?' });
  r.question = { id: 'q8', of: 'q7', prompt: 'Which one?', round: 2 };
  assert.equal(momentOf(r).k, 'q:q7', 'a second round is the same moment');
  r.show = 'card'; assert.equal(momentOf(r).k, 'm:card');
});

test('the trace is smoothed, broken where nobody spoke, and marks the moment on now', () => {
  const p = { v: 1, now: 100, cur: 's:1', bucketMs: 5000, moments: [{ k: 's:0', label: 'Slide 1', a: 3, d: 1, u: 0, e: {} }, { k: 's:1', label: 'Slide 2', a: 0, d: 4, u: 0, e: { clap: 2 } }], buckets: [{ b: 90, m: 0, a: 3, d: 1, e: {} }, { b: 99, m: 1, a: 0, d: 4, e: { clap: 2 } }] };
  const s = PU.series(p, 100);
  const at = (i) => s.points.find((x) => x.i === i);
  assert.equal(at(90).net, 0.5, 'three agree and one disagree is half way to Agree');
  assert.equal(at(93).net, 0.5, 'held over the next buckets (smoothing)');
  assert.equal(at(94).net, null, 'then nothing: no line where nobody spoke');
  assert.equal(at(100).net, -1);
  assert.equal(s.points.length, PU.SPAN);
  const d = PU.path(s, 1000, 320);
  assert.equal((d.match(/M/g) || []).length, 2, 'two strokes with a gap between');
  assert.deepEqual(s.marks.map((m) => m.label), ['Slide 1', 'Slide 2']);
  const v = PU.view(p, 100 * 5000, { emoji: 4 });
  assert.equal(v.label, 'Slide 2', 'the moment on now is named');
  assert.deepEqual(v.emoji, [{ id: 'clap', n: 2 }]);
  // A lone point still shows (a dot with round caps).
  const lone = PU.path(PU.series({ now: 10, buckets: [{ b: 10, m: 0, a: 1, d: 0, e: {} }], moments: [] }, 10, 5, 1), 1000, 320);
  assert.match(lone, /^M[\d.]+ [\d.]+L[\d.]+ [\d.]+$/);
  // No data is an empty trace, never an error.
  assert.equal(PU.view(null, 0).empty, true);
});

test('the run record gets counts per moment and for the whole session, with no names', () => {
  const rec = RR.start({ title: 'T', at: Date.UTC(2026, 11, 12, 20) });
  const pulse = PU.record({ moments: [{ k: 's:0', label: 'Slide 1', a: 3, d: 1, u: 2, e: { clap: 2, smile: 1 } }, { k: 'q:q1', label: 'Which one?', a: 1, d: 0, u: 0, e: { clap: 1 } }], buckets: [] });
  assert.deepEqual(pulse.whole, { a: 4, d: 1, u: 2, e: { clap: 3, smile: 1 } });
  RR.observe(rec, { room: { on: true, title: 'T', people: [{ id: 'x', name: 'Ana' }] }, pulse }, Date.UTC(2026, 11, 12, 20, 5));
  assert.equal(rec.pulse.moments.length, 2);
  assert.deepEqual(rec.pulse.moments[1], { k: 'q:q1', label: 'Which one?', a: 1, d: 0, u: 0, e: { clap: 1 } });
  assert.deepEqual(rec.pulse.whole.e, { clap: 3, smile: 1 });
  const written = JSON.stringify(RR.out(rec));
  assert.ok(written.includes('"pulse"'), 'written into the run’s record');
  assert.ok(!/"pulse":\{[^}]*Ana/.test(written), 'no name inside the pulse');
  // Counts are cleaned: a negative or giant number is not kept.
  const bad = RR.start({ title: 'T', at: 0 });
  RR.observe(bad, { room: { on: true, people: [] }, pulse: { moments: [{ label: 'x', a: -5, d: 1e12, u: 'x', e: { clap: -1, mind: 2 } }] } }, 1000);
  assert.deepEqual(bad.pulse.moments[0], { label: 'x', a: 0, d: 0, u: 0, e: { mind: 2 } });
  // A room with no pulse leaves the record as it was.
  const none = RR.start({ title: 'T', at: 0 }); RR.observe(none, { room: { on: true, people: [] } }, 1000);
  assert.equal(none.pulse, undefined);
  assert.match(read('assets/open-room.js'), /pulse: window\.PulseLib \? window\.PulseLib\.record\(pulseData\) : null/);
});

test('each person’s own reactions, per moment, on Your page from today', () => {
  const rec = MP.blank('abc');
  assert.equal(MP.isEmpty(rec), true);
  assert.ok(MP.noteReact(rec, 's:2', 'Why we build', 'e', 'Clap'));
  MP.noteReact(rec, 's:2', 'Why we build', 'e', 'Clap');
  MP.noteReact(rec, 's:2', 'Why we build', 's', 'agree');
  MP.noteReact(rec, 'q:q1', 'Which one?', 's', 'disagree');
  MP.noteReact(rec, 'q:q1', 'Which one?', 's', 'disagree');
  assert.equal(MP.isEmpty(rec), false, 'reactions alone make a page');
  assert.equal(MP.noteReact(rec, '', 'x', 'e', 'Clap'), false);
  const md = MP.toMarkdown(rec, '2026-12-12');
  assert.match(md, /## Your reactions/);
  assert.match(md, /- Why we build: Agree, Clap 2 times/);
  assert.match(md, /- Which one\?: none/, 'a stance taken back is not kept');
  // Nothing about anyone else: the record holds this person's own keys only.
  assert.deepEqual(Object.keys(rec.reacts[0]).sort(), ['e', 'key', 'label', 'stance']);
  // An older page, saved before reactions, still loads.
  const store = { getItem: () => JSON.stringify({ v: 1, code: 'abc', title: '', questions: [], ideas: [], workbooks: [] }) };
  assert.deepEqual(MP.load(store, 'abc').reacts, []);
});

test('the leader’s controls and the projector draw the trace, and the stage sheet follows the projector rules', () => {
  const open = read('assets/open-room.js');
  assert.match(open, /Show the trace on the projector/); assert.match(open, /t: 'pulseShow', on: true/);
  assert.match(open, /pulse: function \(p\) \{ pulseData = p; paintPulse\(\)/);
  const stage = read('assets/addon-stage.js');
  assert.match(stage, /pulse: function \(p\) \{ pulseData = p; drawPulse\(\); \}/);
  assert.match(stage, /var on = !!\(projector && PU && roomState && roomState\.pulseShow === true && pulseData\)/, 'only the projector, only when the leader put it up');
  assert.equal(read('addon/stage/index.html').includes('data-pulse'), read('stage/index.html').includes('data-pulse'), 'the two stage pages agree');
  const css = read('assets/projector.css');
  const block = css.slice(css.indexOf('The pulse: how the room'));
  const thick = /\.pulse-line \{[^}]*stroke-width: calc\(var\(--u\) \* ([\d.]+)\)/.exec(block);
  assert.ok(thick && Number(thick[1]) >= 0.5, 'a thick line: at least half a unit, about ten pixels at 1920 by 1080');
  assert.match(block, /\.pulse-svg \* \{ vector-effect: non-scaling-stroke/, 'and it keeps its thickness however the box is shaped');
  assert.match(block, /\.pulse-end \{[^}]*font-size: var\(--pj-body\)/, 'the ends in words at body size');
  assert.match(block, /\.pulse-zero \{[^}]*stroke-dasharray/, 'the middle is dashed, not colored');
});

// ---- the first real-device run: the trace never drew

import { openRoomHost } from './fixtures/open-room-harness.mjs';

test('the page hears the pulse message: the room client hands it to the panel and the stage', () => {
  assert.match(read('assets/room-client.js'), /m\.t === 'pulse' && on\.pulse\) on\.pulse\(m\.pulse\)/);
});

test('an ad hoc question, with no slide, is a moment, and the leader gets the snapshot when its panel connects', async () => {
  const r = await room(false, { reactions: true });
  await W.say(r.code, r.lead, { t: 'stances', open: true });
  await W.say(r.code, r.lead, { t: 'ask', kind: 'choice', prompt: 'Which one?', choices: ['A', 'B'] });
  await W.say(r.code, r.ana, { t: 'stance', stance: 'agree' });
  await W.say(r.code, r.ana, { t: 'react', r: 'clap' });
  const p = pulsePublic(r.R(), Date.now());
  assert.equal(p.moments[0].label, 'Which one?');
  assert.equal(p.moments[0].a, 1);
  // The leader's panel closes and opens again: it is told at once, with no new reaction.
  const again = await W.hello(r.code, { secret: secret('lead' + r.code), name: 'Lead', role: 'panel', key: r.leadKey });
  W.flush(r.code);
  assert.ok(again.last('pulse') && again.last('pulse').pulse.moments[0].a === 1, 'the snapshot comes with the connection');
});

test('the leader’s card draws a line from a single reaction and names the moment', async () => {
  const h = openRoomHost({ inperson: true });
  await h.advance(100);
  const say = (m) => h.relay.sockets[0].send(JSON.stringify(m));
  say({ t: 'start', title: 'Demo' }); say({ t: 'reactions', open: true });
  say({ t: 'ask', kind: 'choice', prompt: 'Which one?', choices: ['A', 'B'] });
  await h.advance(100);
  const now = Math.floor(h.clock.t / 5000);
  const one = { v: 1, now, cur: 'q:x', bucketMs: 5000, moments: [{ k: 'q:x', label: 'Which one?', a: 1, d: 0, u: 0, e: {} }], buckets: [{ b: now, m: 0, a: 1, d: 0, e: {} }] };
  h.relay.sockets.forEach((s) => s.onmessage({ data: JSON.stringify({ t: 'pulse', pulse: one }) }));
  await h.advance(100);
  const card = h.root.querySelector('.open-pulse-card');
  assert.ok(card, 'the card');
  assert.equal(card.querySelectorAll('path').length, 1, 'a stroke for one reaction');
  assert.match(card.querySelector('.open-pulse-moment').textContent, /Which one\?/);
});

test('the projector says what the band is and drops the older stance band while it shows', () => {
  const stage = read('assets/addon-stage.js');
  assert.match(stage, /Reactions: /);
  assert.match(stage, /\[data-stance\]'\)\.hidden = true/);
});
