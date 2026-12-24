// Weigh it up (ADDON-DESIGN.md, "Weight and touch"): what a leader plans, what
// a learner sends, what everyone sees, and how the balance moves.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import * as RL from '../rooms/room-logic.js';
import { makeWindow } from './fixtures/mini-dom.mjs';
import { openRoomHost } from './fixtures/open-room-harness.mjs';

const require = createRequire(import.meta.url);
const at = (p) => new URL('../../' + p, import.meta.url).pathname;
const L = require('../../assets/live-lib.js'), H = require('../../assets/heft-lib.js'), A = require('../../assets/addon-lib.js');
const P = require('../../assets/session-plan.js'), SC = require('../../assets/scene-part.js');
const Q = { kind: 'weigh', prompt: 'Does it stay?', choices: ['Keep it', 'Leave it out', 'My sister asked', 'It costs a day', 'It is fun'], points: 2 };
const settle = (b) => { let n = 0; while (b.step() && n < 3000) n += 1; assert.ok(n < 3000, 'it comes to rest'); return b.state(); };

test('a leader writes two sides and two to eight reasons, and is told what is missing', () => {
  const ask = (o) => L.parseQuestion(Object.assign({ kind: 'weigh', prompt: 'Does it stay?', sides: ['Keep it', 'Leave it out'], reasons: 'a\nb' }, o));
  assert.deepEqual(ask({}).choices, ['Keep it', 'Leave it out', 'a', 'b']);
  assert.equal(ask({ sides: ['Keep it', ''] }).error, 'Name both sides of the balance.');
  assert.equal(ask({ sides: ['Same', 'Same'] }).error, 'Give each side its own name.');
  assert.match(ask({ reasons: 'a' }).error, /two to eight reasons/);
  assert.match(ask({ reasons: 'abcdefghi'.split('').join('\n') }).error, /two to eight reasons/);
  assert.match(ask({ reasons: '' }).error, /two to eight reasons/, 'asked now, it needs its reasons');
  assert.deepEqual(ask({ reasons: '', planning: true }).choices, ['Keep it', 'Leave it out'], 'planned, they can come from the call');
});

test('an answer is a side and a weight for each reason, and never an empty balance', () => {
  assert.deepEqual(L.answerRow(Q, { weighed: [-3, 1, 0] }).value, [-3, 1, 0]);
  for (const bad of [[0, 0, 0], [1, 1], [4, 0, 0], [1.5, 0, 0], ['1', 0, 0], null]) assert.ok(L.answerRow(Q, { weighed: bad }).error, JSON.stringify(bad));
  assert.equal(L.answerText(Q, { value: [-3, 1, 0] }), 'Keep it: My sister asked (heavy); Leave it out: It costs a day (light)');
});

test('the words say which way it leans, and what a reason was holding up', () => {
  const rows = [[2, 6, 0, 0], [1, 1, 1, 3], [0, 0, 1, 1]], sides = ['Keep it', 'Leave it out'];
  assert.equal(L.balanceSays(sides, rows, []), 'It leans toward Keep it.');
  assert.equal(L.balanceSays(sides, rows, [1]), 'It leans toward Leave it out. With everything on it, it leaned toward Keep it.');
  assert.equal(L.balanceSays(sides, rows, [3]), 'It leans toward Keep it, the same as with everything on it.');
  assert.equal(L.balanceSays(sides, [[1, 2, 1, 2]], []), 'It is level.');
  assert.doesNotMatch(JSON.stringify([L.balanceSays(sides, rows, []), L.balanceSays(sides, rows, [1])]), /\d|win|best|score/i);
});

test('the balance leans where the weight is, moves only when weight lands, and rests', () => {
  const b = H.createBalance(); b.size(240, 24);
  b.set([{ i: 1, side: -1, w: 3 }], 'drop'); b.step();
  assert.equal(b.state().tilt, 0, 'nothing has landed yet');
  assert.ok(settle(b).tilt < -0.5);
  b.set([{ i: 1, side: -1, w: 3 }, { i: 2, side: 1, w: 9 }], 'drop');
  assert.ok(settle(b).tilt > 0.3);
  assert.equal(b.step(), false, 'no work at rest');
  b.set([{ i: 1, side: -1, w: 3 }], 'drop');
  assert.ok(settle(b).tilt < -0.5, 'taken off, it swings back');
});

test('with less motion the same weight ends in the same place at once', () => {
  const want = [{ i: 1, side: -1, w: 5 }, { i: 2, side: 1, w: 2 }, { i: 3, side: 1, w: 1 }];
  const a = H.createBalance(), b = H.createBalance(); a.size(240, 24); b.size(240, 24);
  a.set(want, 'drop'); settle(a); b.set(want, 'still');
  assert.equal(b.resting(), true);
  const at_ = (x) => x.state().slabs.map((s) => [s.i, Math.round(s.y), Math.round(s.h)]);
  assert.deepEqual(at_(a), at_(b)); assert.ok(Math.abs(a.state().tilt - b.state().tilt) < 0.02);
});

test('sixty people on eight reasons still fit under the roof', () => {
  const b = H.createBalance(), want = [];
  for (let i = 1; i <= 8; i += 1) { want.push({ i, side: -1, w: 90 }); if (i < 4) want.push({ i, side: 1, w: 12 }); }
  b.size(260, 24); b.set(want, 'still');
  for (const s of [-1, 1]) assert.ok(b.state().slabs.filter((x) => x.side === s).reduce((n, x) => n + x.h, 0) <= 260);
});

test('a plan keeps its sides with or without reasons, and asks nothing until there are some', () => {
  const part = (choices) => ({ kind: 'question', ask: 'weigh', title: 'Q', prompt: 'Does it stay?', sides: ['Keep it', 'Leave it out'], choices });
  const clean = (p) => P.clean([p])[0];
  assert.deepEqual(P.messages(clean(part(['a', 'b'])), 0)[0].choices, ['Keep it', 'Leave it out', 'a', 'b']);
  const later = clean(part([]));
  assert.deepEqual(later.sides, ['Keep it', 'Leave it out']);
  assert.deepEqual(P.messages(later, 0), []);
  const scene = SC.sceneOf(later).scene;
  assert.equal(L.fromScene(scene.config), null, 'nothing to ask yet');
  assert.equal(L.toFill(scene.config).max, 8);
  assert.equal(L.toFill({ kind: 'weigh', prompt: 'x', options: Q.choices, points: 2 }), null, 'nothing missing');
});

test('the relay takes a fair answer, counts it without names, and lets only the host lift', () => {
  const room = RL.blank(), now = 1;
  const who = (pid) => ({ pid, name: pid, hostHere: true, isHere: () => true, present: 3 });
  RL.apply(room, who('h'), { t: 'start', name: 'h' }, now); room.on = true; room.host = 'h';
  assert.ok(RL.apply(room, who('h'), Object.assign({ t: 'ask' }, Q, { choices: Q.choices.slice(0, 3) }), now).error);
  assert.ok(RL.apply(room, who('h'), Object.assign({ t: 'ask' }, Q), now).room);
  const id = room.question.id;
  assert.ok(RL.apply(room, who('a'), { t: 'answer', id, weighed: [0, 0, 0] }, now).error);
  assert.ok(RL.apply(room, who('a'), { t: 'answer', id, weighed: [-3, 1, 0] }, now).room);
  assert.ok(RL.apply(room, who('b'), { t: 'answer', id, weighed: [-1, -2, 2] }, now).room);
  assert.deepEqual(RL.summary(room), { total: 2, weights: [[2, 4, 0, 0], [1, 2, 1, 1], [0, 0, 1, 2]] });
  assert.ok(RL.apply(room, who('a'), { t: 'lift', n: 1, on: true }, now).error, 'a guest lifts nothing for everyone');
  assert.ok(RL.apply(room, who('h'), { t: 'lift', n: 4, on: true }, now).error);
  RL.apply(room, who('h'), { t: 'lift', n: 1, on: true }, now);
  assert.deepEqual(room.question.lifted, [1]);
  RL.apply(room, who('h'), { t: 'lift', n: 1, on: false }, now);
  assert.deepEqual(room.question.lifted, []);
});

test('a stage gets everyone’s weights only once they are shown, and never more than a balance holds', () => {
  const view = (o, mine) => A.readStageMessage(A.stageMessage(A.stageView({ onStage: { kind: 'check', id: 'k' }, answerable: true, mineOf: () => mine || null,
    results: { k: { total: 2, weights: [[2, 4, 0, 0], [1, 2, 1, 1], [0, 0, 1, 2]] } }, checks: [Object.assign({ id: 'k', state: 'open' }, Q, o)] })));
  const before = view({});
  assert.ok(!before.count, 'nobody’s weights before they are shown'); assert.deepEqual(before.sides, ['Keep it', 'Leave it out']);
  assert.equal(before.choices.length, 3);
  const shown = view({ show_tally: true, lifted: [1, 9] }, { weighed: [-1, 0, 2] });
  assert.deepEqual(shown.count.weights[0], [2, 4, 0, 0]); assert.deepEqual(shown.lifted, [1]); assert.deepEqual(shown.mine.weighed, [-1, 0, 2]);
});

test('in a learner’s panel each reason takes a side and a weight by button, and off again', () => {
  const w = makeWindow();
  ['assets/panel-controls.js', 'assets/live-lib.js', 'assets/heft-lib.js', 'assets/heft.js'].forEach((f) => w.load(at(f)));
  let got = null;
  const f = w.Heft.field({ sides: ['Keep it', 'Leave it out'], reasons: ['a', 'b'], mine: [], onChange: (v) => { got = v; } });
  const press = (i, words) => f.el.querySelectorAll('ol li')[i].querySelectorAll('button').filter((b) => b.textContent === words)[0].click();
  press(0, 'Keep it'); assert.deepEqual(got, [-2, 0], 'it goes on at medium');
  press(0, 'Heavy'); assert.deepEqual(got, [-3, 0]);
  press(0, 'Leave it out'); assert.deepEqual(got, [3, 0], 'changing sides keeps its weight');
  press(1, 'Keep it'); press(0, 'Leave it out'); assert.deepEqual(got, [0, -2], 'pressed again, it comes off');
});

test('a planned balance with no reasons waits; the leader picks from what people wrote, and everyone weighs them', async () => {
  const parts = [
    { kind: 'question', ask: 'short', title: 'Reasons', prompt: 'Why keep it?', choices: [] },
    { kind: 'question', ask: 'weigh', title: 'Weigh', prompt: 'Does it stay?', sides: ['Keep it', 'Leave it out'], choices: [] }];
  const h = openRoomHost({ storage: { 'hs-room-plan': JSON.stringify({ title: 'S', goals: [], parts, at: null }), 'hs-room-talk': '' } });
  await h.advance(2000);
  await h.press('Start a session');
  await h.press('Next: Reasons');
  h.relay.answer('g1', { id: h.relay.room.question.id, body: 'My sister asked for it' });
  h.relay.answer('g2', { id: h.relay.room.question.id, body: 'It costs a day' });
  await h.advance(100);
  await h.press('Close the question');
  await h.press('Next: Weigh');
  assert.equal(h.relay.room.question.kind, 'short', 'nothing is asked before the reasons are chosen');
  assert.match(h.text(), /My sister asked for it/);
  const boxes = h.root.querySelectorAll('.gather input');
  boxes.forEach((b) => { b.checked = true; b.dispatchEvent(new h.w.Event('change', { bubbles: true })); });
  await h.press('Weigh these');
  const q = h.relay.room.question;
  assert.equal(q.kind, 'weigh');
  assert.deepEqual(q.choices, ['Keep it', 'Leave it out', 'My sister asked for it', 'It costs a day']);
  h.relay.answer('g1', { id: q.id, weighed: [-3, 1] });
  await h.advance(1000);
  assert.match(h.text(), /It leans toward Keep it\./);
  await h.press('Take it off: My sister asked for it');
  assert.deepEqual(h.relay.room.question.lifted, [1]);
  assert.match(h.text(), /It leans toward Leave it out\. With everything on it, it leaned toward Keep it\./);
});
