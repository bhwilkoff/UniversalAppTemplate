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

// inperson: a room in person has its own leader card (liveNow), which left a
// planned balance with nothing to press (review, December 24, 2026).
for (const inperson of [false, true]) test('a planned balance waits; the leader asks for reasons, picks some, and everyone weighs them' + (inperson ? ', in person' : ''), async () => {
  const parts = [
    { kind: 'question', ask: 'short', title: 'Private', prompt: 'What worries you?', choices: [] },
    { kind: 'question', ask: 'weigh', title: 'Weigh', prompt: 'Does it stay?', sides: ['Keep it', 'Leave it out'], choices: [] }];
  const h = inperson ? openRoomHost({ inperson, noStages: true, guest: true, inRoom: true, key: 'k'.repeat(32), ready: { title: 'S', goals: [], parts } })
    : openRoomHost({ storage: { 'hs-room-plan': JSON.stringify({ title: 'S', goals: [], parts, at: null }), 'hs-room-talk': '' } });
  await h.advance(2000);
  const bar = () => h.root.querySelector('.p2-next').getAttribute('aria-label');
  // The bar's one button, pressed until the part named is on.
  const to = async (words) => { for (let i = 0; i < 4; i++) { const b = bar(); await h.press(b); await h.advance(1000); if (b.includes(words)) return; } assert.fail('never reached ' + words); };
  if (!inperson) await h.press('Start a session');
  await to('Private');
  h.relay.answer('g1', { id: h.relay.room.question.id, body: 'Only for my leader' });
  await h.advance(100);
  await to('Weigh');
  assert.equal(h.relay.room.question.kind, 'short', 'nothing is asked before the reasons are chosen');
  const offered = () => h.root.querySelectorAll('.gather input').map ? h.root.querySelectorAll('.gather input').map((b) => b.value) : Array.from(h.root.querySelectorAll('.gather input'), (b) => b.value);
  assert.deepEqual(offered(), [], 'words written for the leader alone are not offered');
  await h.press('Ask everyone for reasons');
  const r = h.relay.room.question;
  assert.match(r.prompt, /with no name\.$/, 'people are told before they write');
  h.relay.answer('g1', { id: r.id, body: 'My sister asked for it' });
  h.relay.answer('g2', { id: r.id, body: 'It costs a day' });
  await h.advance(5000);
  assert.deepEqual(offered().sort(), ['It costs a day', 'My sister asked for it']);
  for (const t of ['My sister asked for it', 'It costs a day']) {
    const b = Array.from(h.root.querySelectorAll('.gather input')).filter((x) => x.value === t)[0];
    b.checked = true; b.dispatchEvent(new h.w.Event('change', { bubbles: true }));
  }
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

test('only words whose writers were told they may be shown can go on a balance', () => {
  const f = { kind: 'weigh', prompt: 'Does it stay?', sides: ['Keep it', 'Leave it out'] }, long = Object.assign({}, f, { prompt: 'x'.repeat(480) });
  assert.equal(L.mayUse({ kind: 'short', prompt: 'What worries you?' }), false);
  assert.equal(L.mayUse({ kind: 'words', prompt: 'One word?' }), true);
  for (const x of [f, long]) {
    const asked = L.askFor(x);
    assert.equal(asked, asked.trim(), 'the relay trims it, and it is found again by its words');
    assert.ok(asked.length <= 500);
    assert.equal(L.mayUse({ kind: 'short', prompt: asked }), true);
  }
});

test('a stage that saves twice before the first is read back keeps the last change', async () => {
  // The panel's own two functions, against a table that holds one row a person
  // for each question and answers slowly, as live_answers does.
  const src = readFileSync(at('assets/addon.js'), 'utf8');
  const code = src.slice(src.indexOf('  function sendAnswer(k, row) {'), src.indexOf('  // What a person did on their own main stage'));
  const rows = [], later = (f) => new Promise((ok) => setTimeout(() => ok(f()), 5));
  const db = { from: () => ({
    insert: (r) => later(() => (rows.some((x) => x.user_id === r.user_id && x.check_id === r.check_id) ? { error: { message: 'duplicate key' } } : (rows.push(r), { error: null }))),
    update: (r) => { const f = {}; const q = { eq: (k, v) => { f[k] = v; return q; }, then: (a, b) => later(() => { rows.filter((x) => Object.keys(f).every((k) => x[k] === f[k])).forEach((x) => Object.assign(x, r)); return { error: null }; }).then(a, b) }; return q; }
  }) };
  const send = new Function('S', 'db', 'L', 'drafts', 'myAnswer', 'refreshLive', code + '; return sendAnswer;')({ me: { id: 'u1' }, cohort: { id: 'c' }, answers: [] }, db, L, {}, () => undefined, () => {});
  const said = await Promise.all([[-1, 0, 0], [-1, 2, 0], [-1, 2, 3]].map((value) => send({ id: 'k1', kind: 'weigh' }, { value })));
  assert.deepEqual(said, [null, null, null]);
  assert.deepEqual(rows.map((r) => r.value), [[-1, 2, 3]]);
});

test('a learner cannot put back what the leader took off', () => {
  const w = makeWindow();
  ['assets/panel-controls.js', 'assets/live-lib.js', 'assets/heft-lib.js', 'assets/heft.js'].forEach((f) => w.load(at(f)));
  const s = w.Heft.scene({ sides: ['Keep it', 'Leave it out'], reasons: ['a', 'b'], rows: [[2, 4, 0, 0], [0, 0, 1, 1]], words: true, lifted: [], onLift: () => {} });
  s.set({ lifted: [1, 2], fixed: [1] });
  assert.deepEqual(Array.from(s.el.querySelectorAll('.heft-tray button'), (b) => b.textContent), ['b']);
});

test('a stage turns to everyone’s when the leader shows it or takes a reason off, and never from under a hand', () => {
  const see = (o) => Object.assign({ id: 'k1', all: false, early: false, answered: false, open: true, lifted: [] }, o);
  const run = (steps) => steps.reduce((st, [o, hand, now]) => A.heftTurn(st, see(o), hand, now), null);
  const T = 100000, shown = { all: true, answered: true };
  assert.equal(run([[{}, 0, T]]).everyone, false, 'each person starts on their own');
  assert.equal(run([[{}, 0, T], [{ all: true, early: true, answered: true }, T, T + 600]]).everyone, false, 'a first reason saved does not end their weighing');
  assert.equal(run([[{ answered: true }, 0, T], [shown, T - 9000, T + 1]]).everyone, true, 'the leader shows the answers');
  const moving = [[{ answered: true }, 0, T], [shown, T, T + 1000]];
  assert.deepEqual([run(moving).everyone, run(moving).due], [false, true], 'a hand at work is waited for');
  assert.equal(run([...moving, [shown, T, T + 6000]]).everyone, true, 'then it turns');
  assert.equal(run([[shown, 0, T]]).everyone, true, 'someone late sees where it stands');
  assert.equal(run([[{}, 0, T], [shown, T, T + 600], [shown, T, T + 60000]]).everyone, false, 'results held back until they answered leave their own in place');
  const own = Object.assign(run([[shown, 0, T]]), { all: false }), next = (o) => A.heftTurn(own, see(Object.assign({}, shown, o)), 0, T + 1);
  assert.equal(next({}).everyone, false, 'Change mine holds while others answer');
  assert.equal(next({ lifted: [1] }).everyone, true, 'and what the leader takes off is seen by everyone');
  assert.equal(next({ early: true, lifted: [1] }).everyone, true, 'also when each person sees the answers after answering');
  const hidden = A.heftTurn(run([[shown, 0, T]]), see({}), 0, T + 1);
  assert.equal(A.heftTurn(hidden, see({ all: true, early: true, answered: true }), T + 2, T + 600).everyone, false, 'shown and hidden again, a first reason still does not end their weighing');
  assert.equal(next({ open: false }).everyone, true, 'closed, there is nothing left to change');
  assert.equal(A.heftTurn(own, see({ id: 'k2' }), 0, T).everyone, false, 'the next balance starts afresh');
});

test('the leader’s list follows what people write, and what is ticked can always be seen', async () => {
  const h = openRoomHost({}), w = h.w, box = w.document.createElement('div'), calls = [];
  const f = { prompt: 'Does it stay?', sides: ['Keep it', 'Leave it out'], have: [], min: 2, max: 8 }, held = { picked: [], own: { label: 'Yours', text: '' } };
  const draw = (from, asking) => w.PickList.fill(box, f, { from, picked: held.picked, own: held.own, asking: !!asking, onAsk: () => calls.push('ask'), onUse: (l) => calls.push(Array.from(l)) });
  const rows = () => Array.from(box.querySelectorAll('.gather input'), (b) => (b.checked ? '+' : '') + b.value);
  const btn = (t) => box.querySelectorAll('button').filter((b) => b.textContent === t)[0];
  const tick = (t) => { const b = Array.from(box.querySelectorAll('.gather input')).filter((x) => x.value === t)[0]; b.checked = !b.checked; b.dispatchEvent(new w.Event('change', { bubbles: true })); };
  draw([]);
  const typed = box.querySelector('textarea');
  btn('Ask everyone for reasons').click(); btn('Ask everyone for reasons').click();
  assert.deepEqual(calls, ['ask'], 'pressed twice, asked once');
  draw([{ id: 'q1', title: 'Why?', lines: ['alpha', 'beta'] }], true);
  assert.equal(box.querySelector('textarea'), typed, 'the field being typed in is never replaced');
  tick('alpha'); tick('beta');
  assert.equal(btn('Weigh these').disabled, false, 'ready at once, however soon after asking');
  draw([{ id: 'q2', title: 'Why?', lines: ['gamma'] }], true);
  assert.deepEqual(rows(), ['+alpha', '+beta', 'gamma'], 'asked again, the first answers are still there to untick');
  draw([{ id: 'q2', title: 'Why?', lines: ['delta'] }], true);
  assert.deepEqual(rows(), ['+alpha', '+beta', 'delta'], 'a line its writer changed is gone');
  draw([{ id: 'board Ideas', title: 'Ideas', lines: ['epsilon'] }], true); tick('epsilon');
  draw([{ id: 'board Ideas', title: 'Ideas', lines: [] }], true);
  assert.deepEqual(rows(), ['+alpha', '+beta', 'delta'], 'an idea the leader removed is gone, ticked or not');
  assert.equal(Array.from(box.querySelectorAll('p')).some((x) => !x.hidden && /Nobody has written|Reasons appear/.test(x.textContent)), false);
  const again = w.document.createElement('div');
  w.PickList.fill(again, f, { from: [], picked: held.picked, own: held.own, asking: false, onAsk: () => {}, onUse: () => {} });
  assert.deepEqual(Array.from(again.querySelectorAll('.gather input'), (b) => b.value), ['alpha', 'beta'], 'drawn anew, nothing is ticked out of sight');
  await h.advance(1000);
  btn('Weigh these').click(); btn('Weigh these').click();
  assert.deepEqual(calls, ['ask', ['alpha', 'beta']]);
  await h.advance(5000);
  assert.equal(btn('Weigh these').disabled, false, 'and it can be pressed again if nothing came of it');
});

test('in an open room, someone writing a few words is told who may see them', async () => {
  const h = openRoomHost({ guest: true, storage: { 'hs-room-name': 'Test learner' } }), told = /with no names, if your leader shows them/;
  await h.advance(500);
  h.relay.lead({ t: 'start', title: 'S' });
  h.relay.lead({ t: 'ask', kind: 'words', prompt: 'One word?', choices: null, points: null });
  await h.advance(1000);
  assert.match(h.text(), told);
  h.relay.lead({ t: 'ask', kind: 'short', prompt: 'What worries you?', choices: null, points: null });
  await h.advance(1000);
  assert.match(h.text(), /What worries you/);
  assert.doesNotMatch(h.text(), told);
});

test('a question asked in person before the reasons are chosen keeps its answers, with the reasons under it', async () => {
  const parts = [{ kind: 'question', ask: 'choice', title: 'First', prompt: 'Here?', choices: ['Yes', 'No'] }, { kind: 'question', ask: 'weigh', title: 'Weigh', prompt: 'Does it stay?', sides: ['Keep it', 'Leave it out'], choices: [] }];
  const h = openRoomHost({ inperson: true, noStages: true, guest: true, inRoom: true, key: 'k'.repeat(32), ready: { title: 'S', goals: [], parts } });
  await h.advance(2000);
  await h.press(h.root.querySelector('.p2-next').getAttribute('aria-label'));
  await h.advance(1000);
  const has = (t) => h.root.querySelectorAll('button').some((b) => b.textContent === t);
  // Straight from the first question, still open, to the balance.
  assert.equal(h.relay.room.question.open, true);
  const goTo = async (title) => { await h.press(h.root.querySelectorAll('button').map((b) => b.getAttribute('aria-label') || '').filter((t) => t.includes(', ' + title) && /Go to it/.test(t))[0]); await h.advance(1000); };
  await goTo('Weigh');
  assert.ok(has('Weigh these') && !has('Reveal answers'));
  await goTo('First');
  await goTo('Weigh');
  assert.ok(has('Weigh these') && !has('Reveal answers'), 'and again on the way back');
  h.relay.sockets[0].send(JSON.stringify({ t: 'ask', kind: 'choice', prompt: 'Ready?', choices: ['Yes', 'No'], points: null }));
  await h.advance(1000);
  h.relay.answer('g1', { id: h.relay.room.question.id, choice: 1 });
  h.relay.sockets[0].send(JSON.stringify({ t: 'close' }));
  await h.advance(1000);
  assert.equal(h.relay.room.question.open, false);
  assert.ok(has('Reveal answers') || has('Hide answers'), 'its answers can still be shown');
  assert.ok(has('Weigh these'), 'and the balance is still waiting');
});
