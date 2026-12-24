// Place your stones (ADDON-DESIGN.md, "Weight and touch"): everyone has the
// same say, nobody learns where stones went before the leader shows them, and
// what falls is what was waiting.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import * as RL from '../rooms/room-logic.js';
import { makeWindow } from './fixtures/mini-dom.mjs';
import { openRoomHost } from './fixtures/open-room-harness.mjs';

const require = createRequire(import.meta.url);
const at = (p) => new URL('../../' + p, import.meta.url).pathname;
const L = require('../../assets/live-lib.js'), SL = require('../../assets/stones-lib.js'), A = require('../../assets/addon-lib.js');
const P = require('../../assets/session-plan.js'), SC = require('../../assets/scene-part.js'), RoomLib = require('../../assets/room-lib.js');
const Q = { kind: 'spend', prompt: 'Where does our last hour go?', choices: ['Design', 'Building', 'Testing'], points: 5 };
const settle = (s) => { let n = 0; while (s.step() && n < 3000) n += 1; assert.ok(n < 3000, 'it comes to rest'); return s.state(); };
const where = (st) => st.stones.reduce((o, x) => { const k = (x.mine ? 'mine' : 'class') + x.at; o[k] = (o[k] || 0) + 1; return o; }, {});
const who = (pid) => ({ pid, name: pid, hostHere: true, isHere: () => true, present: 3 });
const started = () => { const room = RL.blank(); RL.apply(room, who('h'), { t: 'start', name: 'h' }, 1); room.on = true; room.host = 'h'; return room; };

test('a leader gives two to six choices and three to ten stones, and is told what is wrong', () => {
  const ask = (o) => L.parseQuestion(Object.assign({ kind: 'spend', prompt: 'Where?', choices: 'a\nb' }, o));
  assert.deepEqual([ask({}).choices, ask({}).points], [['a', 'b'], 5]);
  assert.equal(ask({ stones: '7' }).points, 7);
  for (const bad of ['2', '11', '4.5', 'x']) assert.match(ask({ stones: bad }).error, /three to ten stones/, bad);
  assert.match(ask({ choices: 'a' }).error, /two to six/); assert.match(ask({ choices: 'a\nb\nc\nd\ne\nf\ng' }).error, /two to six/);
  assert.match(ask({ choices: 'a\na' }).error, /its own name/);
  assert.match(ask({ choices: '' }).error, /two to six/); assert.deepEqual(ask({ choices: '', planning: true }).choices, []);
});

test('an answer places every stone, so everyone has the same say', () => {
  assert.deepEqual(L.answerRow(Q, { spent: [2, 3, 0] }).value, [2, 3, 0]);
  for (const bad of [[2, 2, 0], [3, 3, 0], [6, -1, 0], [5, 0], [2.5, 2.5, 0], ['5', 0, 0], [], null]) assert.equal(L.answerRow(Q, { spent: bad }).error, 'Place all 5 of your stones.', JSON.stringify(bad));
  assert.equal(L.answerText(Q, { value: [1, 4, 0] }), 'Design: 1 stone; Building: 4 stones');
});

test('a plan keeps its stones with or without choices, and asks nothing until there are some', () => {
  const clean = (choices, stones) => P.clean([{ kind: 'question', ask: 'spend', title: 'Q', prompt: 'Where?', choices, stones }])[0];
  assert.deepEqual(P.messages(clean(['a', 'b'], 7), 0)[0], { t: 'ask', kind: 'spend', prompt: 'Where?', choices: ['a', 'b'], points: 7 });
  const later = clean([], 40);
  assert.equal(later.stones, 5); assert.deepEqual(P.messages(later, 0), []);
  const config = SC.sceneOf(clean([], 7)).scene.config;
  assert.deepEqual([config.points, config.options], [7, []]);
  assert.equal(L.fromScene(config), null);
  assert.deepEqual([L.toFill(config).points, L.toFill(config).max], [7, 6]);
  assert.equal(L.toFill(SC.sceneOf(clean(['a', 'b'], 7)).scene.config), null, 'nothing missing');
});

test('the relay tells a guest how many have placed theirs, and where only once the host shows them', () => {
  const room = started();
  assert.ok(RL.apply(room, who('h'), { t: 'ask', ...Q, choices: ['a', 'b', 'c', 'd', 'e', 'f', 'g'] }, 1).error, 'seven choices are refused, not cut');
  assert.ok(RL.apply(room, who('h'), { t: 'ask', ...Q }, 1).room);
  const id = room.question.id;
  assert.ok(RL.apply(room, who('a'), { t: 'answer', id, spent: [2, 2, 0] }, 1).error, 'one stone still in the hand');
  assert.ok(RL.apply(room, who('a'), { t: 'answer', id, spent: [6, 0, 0] }, 1).error);
  RL.apply(room, who('a'), { t: 'answer', id, spent: [2, 3, 0] }, 1); RL.apply(room, who('b'), { t: 'answer', id, spent: [0, 4, 1] }, 1);
  assert.deepEqual(RL.publicRoom(room, null, 1).summary, { total: 2 });
  assert.deepEqual(RL.hostWords(room).stones, [[1, 2], [2, 7], [1, 1]], 'the host sees them first');
  RL.apply(room, who('h'), { t: 'reveal', on: true }, 1);
  assert.deepEqual(RL.publicRoom(room, null, 1).summary, { total: 2, stones: [[1, 2], [2, 7], [1, 1]] });
});

const stage = (o, more) => A.readStageMessage(A.stageMessage(A.stageView(Object.assign({ onStage: { kind: 'check', id: 'k' }, answerable: true, mineOf: () => null, gatheredOf: () => 2,
  results: { k: { total: 2, stones: [[1, 2], [2, 7], [1, 1]] }, f: { total: 2, stones: [[2, 10], [0, 0], [0, 0]] } }, checks: [Object.assign({ id: 'k', state: 'open' }, Q, o), { id: 'f', state: 'closed', ...Q }] }, more))));

test('a stage knows how many are waiting before the answers show, and where they fell after', () => {
  const before = stage({});
  assert.equal(before.count, null); assert.deepEqual([before.each, before.gathered], [5, 2]);
  assert.doesNotMatch(JSON.stringify(before), /stones/, 'nothing about where, even in the message');
  const shown = stage({ show_tally: true });
  assert.deepEqual(shown.count.stones, [[1, 2], [2, 7], [1, 1]]); assert.equal(shown.count.before, undefined);
  assert.deepEqual(stage({ show_tally: true, rerun_of: 'f' }).count.before, [10, 0, 0], 'placed again, the first time stays as a line');
});

test('closed before the leader shows them, the gate stays shut: nothing told is not none placed', () => {
  const closed = (kind, results) => A.readStageMessage(A.stageMessage(A.stageView({ onStage: { kind: 'check', id: 'k', results: true }, answerable: true, mineOf: () => null, gatheredOf: () => 3, results: { k: results }, checks: [{ id: 'k', state: 'closed', ...kind }] })));
  const W = { kind: 'weigh', prompt: 'Does it stay?', choices: ['Keep it', 'Leave it out', 'It is fun', 'It costs a day'], points: 2 };
  for (const told of [null, { total: 3 }]) {
    const v = closed(Q, told);
    assert.equal(v.count, null, 'no row of zeros'); assert.equal(v.gathered, 3);
    assert.equal(closed(W, told).count, null, 'and no empty balance');
  }
  assert.deepEqual(closed(Q, { total: 1, stones: [[1, 5], [0, 0], [0, 0]] }).count.stones[0], [1, 5], 'the leader, who may read them, still does');
});

test('a second time in person, each person can read where they put theirs the first time', () => {
  const RM = require('../../assets/room-moves-lib.js');
  assert.equal(RM.answerText(Q, { spent: [2, 0, 3] }), Q.choices[0] + ' 2, ' + Q.choices[2] + ' 3');
});

test('in a room in person, stones can be placed again after talking, and the stage keeps the first time', () => {
  const room = started(), opts = { inperson: true };
  RL.apply(room, who('h'), { t: 'ask', ...Q }, 1, opts);
  RL.apply(room, who('a'), { t: 'answer', id: room.question.id, spent: [5, 0, 0] }, 1, opts);
  assert.ok(RL.apply(room, who('h'), { t: 'again' }, 1, opts).room);
  RL.apply(room, who('a'), { t: 'answer', id: room.question.id, spent: [0, 5, 0] }, 1, opts);
  RL.apply(room, who('h'), { t: 'reveal', on: true }, 1, opts);
  const pub = Object.assign(RL.publicRoom(room, null, 1), { inperson: true });
  const v = RoomLib.toView(pub, { addon: A, you: 'x', projector: true });
  assert.deepEqual([v.count.stones[1], v.count.before], [[1, 5], [5, 0, 0]]);
});

test('stones wait above the gate, and the same ones fall when it opens', () => {
  const s = SL.createStones(), none = [0, 0, 0]; s.size(600, 300);
  s.set({ mine: { hand: 0, places: [2, 3, 0] }, others: { pot: 10, places: none } }, 'drop', false); settle(s);
  assert.deepEqual(where(s.state()), { mine0: 2, mine1: 3, 'class-1': 10 }); assert.equal(s.state().open, 0);
  assert.ok(s.state().stones.filter((x) => !x.mine).every((x) => x.y < s.state().top), 'all above the gate');
  const waiting = s.state().stones.slice();
  s.set({ mine: { hand: 0, places: [2, 3, 0] }, others: { pot: 0, places: [1, 4, 5] } }, 'drop', true);
  s.step(); assert.ok(s.state().stones.every((x) => x.mine || x.y < s.state().top), 'the gate opens before any falls');
  settle(s);
  assert.deepEqual(where(s.state()), { mine0: 2, mine1: 3, class0: 1, class1: 4, class2: 5 });
  assert.ok(s.state().stones.every((x) => waiting.includes(x)), 'the ones that waited, not new ones');
  assert.equal(s.state().open, 1); assert.equal(s.step(), false, 'no work at rest');
});

test('no two stones sit in the same spot, and three hundred stay inside their places', () => {
  const s = SL.createStones(); s.size(700, 240);
  s.set({ mine: { hand: 0, places: [0, 0] }, others: { pot: 0, places: [260, 40] } }, 'still', true);
  const st = s.state().stones, spots = new Set(st.map((x) => Math.round(x.x * 10) + ',' + Math.round(x.y * 10)));
  assert.equal(spots.size, 300);
  st.forEach((x) => { assert.ok(x.y - x.r >= -0.5 && x.y + x.r <= 240, 'inside, top to bottom'); assert.ok(x.at === 0 ? x.x + x.r < 350 : x.x - x.r > 350, 'on its own side'); });
  const near = st.some((a, i) => st.some((b, j) => j > i && Math.hypot(a.x - b.x, a.y - b.y) < a.r * 1.9));
  assert.equal(near, false, 'and none over another');
});

test('with less motion the stones are at once where they would have landed', () => {
  const want = { mine: { hand: 0, places: [1, 0] }, others: { pot: 0, places: [7, 12] } }, a = SL.createStones(), b = SL.createStones();
  a.size(400, 200); b.size(400, 200); a.set(want, 'drop', true); settle(a); b.set(want, 'still', true);
  assert.equal(b.resting(), true);
  const spots = (s) => s.state().stones.map((x) => Math.round(x.x) + ',' + Math.round(x.y)).sort();
  assert.deepEqual(spots(a), spots(b));
});

test('on a stage a press places one, a key places or takes one back, and nothing is sent until all are down', () => {
  const w = makeWindow(); ['assets/live-lib.js', 'assets/stones-lib.js', 'assets/stones.js'].forEach((f) => w.load(at(f)));
  let got = null;
  const s = w.Stones.scene({ places: Q.choices, each: 5, editing: true, mine: [], gathered: 3, onChange: (m) => { got = Array.from(m); } });
  const spots = s.el.querySelectorAll('.stones-spot'), says = () => s.el.querySelector('.stones-says').textContent;
  const key = (b, k) => { const e = new w.Event('keydown', { bubbles: true, cancelable: true }); e.key = k; b.dispatchEvent(e); };
  spots[0].click(); spots[0].click(); assert.deepEqual(got, [2, 0, 0]); assert.equal(says(), '3 stones left.');
  key(spots[1], 'ArrowUp'); key(spots[0], 'ArrowDown'); assert.deepEqual(got, [1, 1, 0]);
  for (let i = 0; i < 9; i += 1) spots[2].click();
  assert.deepEqual(got, [1, 1, 3], 'never more than five'); assert.match(says(), /Take one back/);
  s.set({ rows: [[1, 1], [2, 6], [2, 8]], mine: [1, 1, 3] });
  got = null; spots[0].click(); key(spots[0], 'ArrowDown'); assert.equal(got, null, 'while everyone’s show, nothing is moved');
  assert.match(spots[1].getAttribute('aria-label'), /Building\. 6 stones from 2 people/);
});

test('a person’s own stones are never also in the pile, open or closed', () => {
  const w = makeWindow(); ['assets/live-lib.js', 'assets/stones-lib.js', 'assets/stones.js'].forEach((f) => w.load(at(f)));
  for (const editing of [true, false]) {
    const s = w.Stones.scene({ places: Q.choices, each: 5, editing, mine: [2, 3, 0], sent: true, gathered: 3, onChange: () => {} });
    const got = where(s.state()); assert.deepEqual([got.mine0, got.mine1, got['class-1']], [2, 3, 10], 'three people, fifteen stones');
  }
});

test('in a panel each choice has one more and one less, and stops at none and at all', () => {
  const w = makeWindow(); ['assets/live-lib.js', 'assets/stones-lib.js', 'assets/stones.js'].forEach((f) => w.load(at(f)));
  let got = null;
  const f = w.Stones.field({ places: ['a', 'b'], each: 3, mine: [], onChange: (m) => { got = Array.from(m); } });
  const press = (label) => f.el.querySelectorAll('button').filter((b) => b.getAttribute('aria-label') === label)[0].click();
  press('Take one back from a'); assert.equal(got, null);
  press('Put one on a'); press('Put one on a'); press('Put one on b'); press('Put one on b');
  assert.deepEqual(got, [2, 1]); assert.match(f.el.textContent, /All 3 are placed/);
  press('Take one back from a'); assert.deepEqual(got, [1, 1]); assert.match(f.el.textContent, /1 stone left/);
});

for (const inperson of [false, true]) test('the class’s own words become the choices, and everyone’s stones fall on them' + (inperson ? ', in person' : ''), async () => {
  const parts = [{ kind: 'question', ask: 'spend', title: 'Stones', prompt: 'What do we do next?', choices: [], stones: 4 }];
  const h = inperson ? openRoomHost({ inperson, noStages: true, guest: true, inRoom: true, key: 'k'.repeat(32), ready: { title: 'S', goals: [], parts } })
    : openRoomHost({ storage: { 'hs-room-plan': JSON.stringify({ title: 'S', goals: [], parts, at: null }), 'hs-room-talk': '' } });
  await h.advance(2000);
  if (!inperson) await h.press('Start a session');
  await h.press(h.root.querySelector('.p2-next').getAttribute('aria-label')); await h.advance(1000);
  assert.equal(h.relay.room.question, null, 'nothing is asked before the choices are picked');
  await h.press('Ask everyone for choices');
  const r = h.relay.room.question; assert.match(r.prompt, /with no name\.$/);
  h.relay.answer('g1', { id: r.id, body: 'Go outside' }); h.relay.answer('g2', { id: r.id, body: 'Fix the bug' });
  await h.advance(5000);
  h.root.querySelectorAll('.gather input').forEach((b) => { b.checked = true; b.dispatchEvent(new h.w.Event('change', { bubbles: true })); });
  await h.press('Ask with these');
  const q = h.relay.room.question;
  assert.deepEqual([q.kind, q.points, q.choices.slice().sort()], ['spend', 4, ['Fix the bug', 'Go outside']]);
  h.relay.answer('g1', { id: q.id, spent: [4, 0] }); h.relay.answer('g2', { id: q.id, spent: [1, 3] });
  await h.advance(1000);
  assert.match(h.text(), /5 stones from 2 people/); assert.match(h.text(), /3 stones from 1 person/);
});

test('a room in person offers Ask again for exactly what the relay asks again', () => {
  assert.deepEqual(RoomLib.AGAIN_KINDS, RL.AGAIN_KINDS);
  assert.equal(RoomLib.goesAgain({ kind: 'spend' }), true);
  assert.equal(RoomLib.goesAgain({ kind: 'spend', round: 2 }), false, 'a second time is the last');
  assert.equal(RoomLib.goesAgain(null), false);
});
