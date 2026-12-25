// Tie ideas together (ADDON-DESIGN.md, "Weight and touch"): what people tie is
// pulled together, the same on every screen, no idea ever covers another, and
// nobody learns what others tied before the leader shows it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import * as RL from '../rooms/room-logic.js';
import { makeWindow } from './fixtures/mini-dom.mjs';
import { openRoomHost } from './fixtures/open-room-harness.mjs';

const require = createRequire(import.meta.url);
const at = (p) => new URL('../../' + p, import.meta.url).pathname;
const L = require('../../assets/live-lib.js'), TL = require('../../assets/ties-lib.js'), A = require('../../assets/addon-lib.js');
const P = require('../../assets/session-plan.js'), SC = require('../../assets/scene-part.js');
const TWELVE = ['Rest', 'Sound', 'Color', 'Try it on a phone', 'Plan next week', 'Tell the story', 'Finish the shared list', 'Help each other', 'A place to keep photos',
  'Ask the neighbors what they need before we build anything', 'What if nobody comes back to it a second time', 'Write it up for the people who come after us'];
const Q = { kind: 'tie', prompt: 'What belongs together?', choices: ['Rest', 'Sound', 'Color', 'Help each other'], points: null };
const who = (pid) => ({ pid, name: pid, hostHere: true, isHere: () => true, present: 3 });
const started = () => { const room = RL.blank(); RL.apply(room, who('h'), { t: 'start', name: 'h' }, 1); room.on = true; room.host = 'h'; return room; };

test('a leader gives three to twelve ideas, each once, or none yet in a plan', () => {
  const ask = (o) => L.parseQuestion(Object.assign({ kind: 'tie', prompt: 'What belongs together?' }, o));
  assert.deepEqual(ask({ choices: 'a\nb\nc' }).choices, ['a', 'b', 'c']); assert.equal(ask({ choices: TWELVE.join('\n') }).choices.length, 12);
  assert.match(ask({ choices: 'a\nb' }).error, /three to twelve/); assert.match(ask({ choices: TWELVE.concat('More').join('\n') }).error, /three to twelve/);
  assert.match(ask({ choices: 'a\nb\nb' }).error, /once/);
  assert.match(ask({ choices: '' }).error, /three to twelve/); assert.deepEqual(ask({ choices: '', planning: true }).choices, []);
  const clean = (choices) => P.clean([{ kind: 'question', ask: 'tie', title: 'Q', prompt: 'What belongs together?', choices }])[0];
  assert.equal(P.messages(clean(TWELVE), 0)[0].choices.length, 12, 'all twelve reach the room');
  assert.deepEqual(P.messages(clean([]), 0), [], 'and nothing is asked until there are ideas');
  const config = SC.sceneOf(clean([])).scene.config;
  assert.deepEqual([config.options, 'points' in config, L.fromScene(config), L.toFill(config).min, L.toFill(config).max], [[], false, null, 3, 12]);
});

test('the page and the relay refuse the same answers', () => {
  const good = [[[1, 2]], [[1, 2], [1, 3], [2, 4]]];
  const bad = [[], null, [[2, 1]], [[1, 1]], [[0, 1]], [[1, 5]], [[1, 2], [1, 2]], [[1, 2, 3]], [1, 2], [['1', 2]], [[1.5, 2]], 'x'];
  good.forEach((t) => { assert.deepEqual(L.cleanTies(t, 4), t); assert.deepEqual(RL.cleanTies(t, 4), t); });
  bad.forEach((t) => { assert.equal(L.cleanTies(t, 4), null, JSON.stringify(t)); assert.equal(RL.cleanTies(t, 4), null, JSON.stringify(t)); });
  const many = []; for (let i = 1; i < 7; i += 1) for (let j = i + 1; j < 7; j += 1) many.push([i, j]);
  assert.equal(L.cleanTies(many.slice(0, 12), 6).length, 12); assert.equal(L.cleanTies(many.slice(0, 13), 6), null); assert.equal(RL.cleanTies(many.slice(0, 13), 6), null);
  assert.equal(L.answerText(Q, { value: [[1, 2], [3, 4]] }), 'Rest and Sound; Color and Help each other');
});

test('the relay keeps what people tied to itself until the host shows it', () => {
  const room = started();
  assert.ok(RL.apply(room, who('h'), { t: 'ask', ...Q, choices: TWELVE.concat('More') }, 1).error, 'thirteen are refused, not cut');
  assert.ok(RL.apply(room, who('h'), { t: 'ask', ...Q }, 1).room);
  const id = room.question.id;
  RL.apply(room, who('a'), { t: 'answer', id, tied: [[1, 2], [3, 4]] }, 1); RL.apply(room, who('b'), { t: 'answer', id, tied: [[1, 2]] }, 1);
  assert.ok(RL.apply(room, who('b'), { t: 'answer', id, tied: [[2, 1]] }, 1).error);
  assert.deepEqual(RL.publicRoom(room, null, 1).summary, { total: 2 });
  assert.deepEqual(RL.hostWords(room).ties, [[1, 2, 2], [3, 4, 1]], 'the host sees them first');
  RL.apply(room, who('h'), { t: 'reveal', on: true }, 1);
  assert.deepEqual(RL.publicRoom(room, null, 1).summary, { total: 2, ties: [[1, 2, 2], [3, 4, 1]] });
});

test('a stage gets all twelve ideas, and the ties only when they are shown', () => {
  const stage = (o, results) => A.readStageMessage(A.stageMessage(A.stageView({ onStage: { kind: 'check', id: 'k', results: o.state === 'closed' }, answerable: true, mineOf: () => ({ tied: [[1, 12]] }), results: { k: results }, checks: [Object.assign({ id: 'k', state: 'open', kind: 'tie', prompt: 'What?', choices: TWELVE }, o)] })));
  const before = stage({}, null);
  assert.deepEqual([before.choices.length, before.count, before.mine.tied], [12, null, [[1, 12]]]);
  assert.equal(stage({ state: 'closed' }, { total: 2 }).count, null, 'closed before it is shown is not the same as nobody tying anything');
  assert.deepEqual(stage({ show_tally: true }, { total: 2, ties: [[1, 12, 2], [11, 12, 1]] }).count.ties, [[1, 12, 2], [11, 12, 1]]);
});

test('whatever is tied, no idea covers another or leaves the stage', () => {
  let seed = 7; const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
  for (let r = 0; r < 400; r += 1) {
    const n = 3 + Math.floor(rnd() * 10), total = 1 + Math.floor(rnd() * 30), ties = [];
    for (let i = 1; i <= n; i += 1) for (let j = i + 1; j <= n; j += 1) if (rnd() < [0.15, 0.3, 0.7][r % 3]) ties.push([i, j, 1 + Math.floor(rnd() * total)]);
    const ps = TL.layout(TWELVE.slice(12 - n), ties, total).at;
    ps.forEach((p, i) => {
      assert.ok(p.x - p.w / 2 >= 0 && p.x + p.w / 2 <= TL.WIDE && p.y - p.h / 2 >= 0 && p.y + p.h / 2 <= TL.TALL, 'on the stage, map ' + r);
      ps.slice(i + 1).forEach((q) => { const d = TL.apart(p, q); assert.ok(d.x > 4 || d.y > 4, 'room between, map ' + r); });
    });
  }
});

const LONG = Array.from({ length: 12 }, (_, i) => 'Ask the neighbors what they need before we build anything else for them ' + (i + 1));
test('twelve long ideas still move, and any two that everyone tied end up side by side', () => {
  const rows = TL.layout(LONG, [], 10).at, chain = TL.layout(LONG, [1, 2, 3, 4, 5, 6].map((i) => [i, i + 1, 5]), 10).at;
  assert.ok(chain.some((p, i) => Math.hypot(p.x - rows[i].x, p.y - rows[i].y) > 20), 'a chain is pulled, not left in its rows');
  for (let i = 1; i <= 12; i += 1) for (let j = i + 1; j <= 12; j += 1) {
    const ps = TL.layout(LONG, [[i, j, 10]], 10).at, d = TL.apart(ps[i - 1], ps[j - 1]);
    assert.ok(d.gap < 40, i + ' and ' + j + ' are ' + Math.round(d.gap) + ' apart');
    ps.forEach((p, k) => ps.slice(k + 1).forEach((q) => { const e = TL.apart(p, q); assert.ok(e.x > 4 || e.y > 4, 'room between'); }));
  }
});

test('once most have answered, one more answer seldom sends the ideas across the stage', () => {
  let seed = 11, far = 0, answers = 0; const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
  for (let c = 0; c < 6; c += 1) {
    const by = {}, kin = TWELVE.map(() => Math.floor(rnd() * 4)); let was = null;
    for (let k = 1; k <= 30; k += 1) {
      for (let q = 0; q < 4; q += 1) {
        const i = 1 + Math.floor(rnd() * 12), j = 1 + Math.floor(rnd() * 12);
        if (i === j || (kin[i - 1] !== kin[j - 1] && rnd() < 0.8)) continue;
        const key = Math.min(i, j) + '-' + Math.max(i, j); by[key] = Math.min(k, (by[key] || 0) + 1);
      }
      const now = TL.layout(TWELVE, Object.keys(by).sort().map((x) => x.split('-').map(Number).concat(by[x])), k).at;
      if (k > 10) { answers += 1; if (now.filter((p, i) => Math.hypot(p.x - was[i].x, p.y - was[i].y) > 150).length >= 4) far += 1; }
      was = now;
    }
  }
  assert.ok(far / answers < 0.15, far + ' of ' + answers + ' answers moved four or more ideas far');
});

test('ideas everyone tied end up nearer than they began, and nearer than ones a few people tied', () => {
  const gap = (ties) => { const ps = TL.layout(TWELVE, ties, 10).at; return TL.apart(ps[0], ps[11]).gap; };
  const none = gap([]), few = gap([[1, 12, 2]]), all = gap([[1, 12, 10]]);
  assert.ok(all < few && few < none, [all, few, none].join(' '));
  assert.ok(all < none / 4, 'from opposite corners to side by side');
  assert.deepEqual(TL.layout(TWELVE, [[1, 12, 10]], 10), TL.layout(TWELVE, [[1, 12, 10]], 10), 'the same on every screen');
});

test('what drifted together is said in words, and one person’s tie does not join a class', () => {
  assert.deepEqual(TL.groups(5, [[1, 2, 6], [2, 3, 5], [4, 5, 1]], 10), [[1, 2, 3]]);
  assert.deepEqual(TL.groups(4, [[1, 2, 1], [3, 4, 1]], 2), [], 'one of two is one person');
});

const page = () => { const w = makeWindow(); ['assets/live-lib.js', 'assets/ties-lib.js', 'assets/ties.js'].forEach((f) => w.load(at(f))); return w; };
test('on a stage two presses tie, the same two untie, and everyone’s ties can be read but not changed', () => {
  const w = page(); let got = null;
  const s = w.Ties.scene({ ideas: Q.choices, editing: true, mine: [], onChange: (m) => { got = JSON.parse(JSON.stringify(m)); } });
  const b = s.el.querySelectorAll('.ties-idea'), says = () => s.el.querySelector('.ties-says').textContent;
  b[2].click(); assert.equal(got, null); assert.equal(b[2].getAttribute('aria-pressed'), 'true'); assert.equal(s.held(), true);
  b[0].click(); assert.deepEqual(got, [[1, 3]], 'the smaller number first'); assert.match(b[0].getAttribute('aria-label'), /Tied to Color/);
  b[0].click(); b[2].click(); assert.deepEqual(got, []); assert.equal(says(), 'Untied.');
  got = null; s.set({ rows: [[1, 2, 3], [1, 4, 1]], total: 3 });
  b[0].click(); assert.equal(says(), 'Rest: Sound, 3 people; Help each other, 1 person.');
  b[1].click(); assert.equal(got, null);
});

test('a press holds the stage for five seconds and no longer, so it never keeps everyone’s from showing', () => {
  const w = page(), real = Date.now; let now = 1e6; w.Date.now = Date.now = () => now;
  try {
    const s = w.Ties.scene({ ideas: Q.choices, editing: true, mine: [], onChange: () => {} });
    s.el.querySelectorAll('.ties-idea')[0].click(); assert.equal(s.held(), true); now += 5001; assert.equal(s.held(), false);
  } finally { Date.now = real; }
});

test('an answer that comes during a drag is kept, and the drop adds to it', () => {
  const w = page(); let got = null;
  const s = w.Ties.scene({ ideas: Q.choices, editing: true, mine: [[1, 2]], onChange: (m) => { got = JSON.parse(JSON.stringify(m)); } }), room = s.el.querySelector('.ties-room'), b = s.el.querySelectorAll('.ties-idea');
  w.document.body.appendChild(s.el); room.getBoundingClientRect = () => ({ left: 0, top: 0, width: TL.WIDE, height: TL.TALL });
  const heard = {}; w.document.addEventListener = (t, f) => { (heard[t] = heard[t] || []).push(f); }; w.document.removeEventListener = () => {};
  const go = (on, type, x, y) => { const e = new w.Event(type, { bubbles: true }); Object.assign(e, { pointerId: 1, button: 0, isPrimary: true, clientX: x, clientY: y }); if (on === w.document) heard[type].forEach((f) => f(e)); else on.dispatchEvent(e); };
  const mid = (k) => [parseFloat(b[k].style.left) / 100 * TL.WIDE, parseFloat(b[k].style.top) / 100 * TL.TALL];
  go(b[0], 'pointerdown', ...mid(0)); go(w.document, 'pointermove', 500, 200);
  s.set({ mine: [[2, 3]] }); assert.equal(s.el.querySelectorAll('.is-loose').length, 1, 'the thread is still in the hand');
  go(w.document, 'pointerup', ...mid(3)); assert.deepEqual(got, [[1, 4], [2, 3]]);
});

test('a stage shows what the hand has until it is saved, and gives way to an answer sent from the panel', () => {
  const held = (o) => Object.assign({ id: 'k', mine: [[1, 2], [3, 4]], whole: true, at: 1000, over: '[]', said: ['[[1,2]]'] }, o);
  const who = (h, saved, now) => A.handOr(h, 'k', saved, now || 1500);
  assert.equal(who(held(), []), 'hand', 'nothing has come back yet');
  assert.equal(who(held(), [[1, 2]]), 'hand', 'its own earlier answer, coming back late');
  assert.equal(who(held(), [[1, 2], [3, 4]]), 'saved', 'saved');
  assert.equal(who(held(), [[2, 4]]), 'other', 'sent from the panel since');
  assert.equal(who(held(), [], 7001), 'saved', 'an answer that never saved is not shown as if it had');
  assert.equal(who(held({ mine: [], whole: false }), [[1, 2]], 60000), 'hand', 'what is not an answer yet stays as long as it takes');
  assert.equal(who(held({ mine: [], whole: false }), [[2, 4]], 60000), 'other');
  assert.equal(who(held({ over: '[[1,3]]' }), []), 'hand', 'a read that came back empty takes nothing from the hand');
  const said = ['[[1,2]]', '[[1,2],[3,4]]'];
  assert.equal(who(held({ said }), [[1, 2], [3, 4]]), 'saved'); assert.equal(who(held({ said, mine: [], whole: false, over: '[[1,2],[3,4]]' }), [[1, 2]]), 'other', 'once caught up, the same answer again was sent from the panel');
  assert.equal(A.handOr(held(), 'another question', [], 1500), 'saved'); assert.equal(A.handOr(null, 'k', [], 1500), 'saved');
});

test('in a panel the idea already pressed survives the panel being drawn again', () => {
  const w = page(); let got = null, from = 0;
  const make = () => w.Ties.field({ ideas: ['a', 'b', 'c'], mine: [], from, onFrom: (i) => { from = i; }, onChange: (m) => { got = JSON.parse(JSON.stringify(m)); } });
  make().el.querySelectorAll('.ties-pick')[1].click(); assert.equal(from, 2);
  const f = make(); assert.match(f.el.textContent, /Now press an idea that belongs with it/);
  f.el.querySelectorAll('.ties-pick')[0].click(); assert.deepEqual(got, [[1, 2]]); assert.equal(from, 0);
  f.el.querySelectorAll('.ties-cut')[0].click(); assert.deepEqual(got, []);
});

test('the class’s own words become the ideas', async () => {
  const parts = [{ kind: 'question', ask: 'tie', title: 'Ties', prompt: 'What belongs together?', choices: [] }];
  const h = openRoomHost({ storage: { 'hs-room-plan': JSON.stringify({ title: 'S', goals: [], parts, at: null }), 'hs-room-talk': '' } });
  await h.advance(2000); await h.press('Start a session');
  await h.press(h.root.querySelector('.p2-next').getAttribute('aria-label')); await h.advance(1000);
  assert.equal(h.relay.room.question, null, 'nothing is asked before the ideas are picked');
  await h.press('Ask everyone for ideas');
  const r = h.relay.room.question; assert.match(r.prompt, /with no name\.$/);
  ['Rest', 'Sound', 'Color'].forEach((body, i) => h.relay.answer('g' + i, { id: r.id, body }));
  await h.advance(5000);
  h.root.querySelectorAll('.gather input').forEach((b) => { b.checked = true; b.dispatchEvent(new h.w.Event('change', { bubbles: true })); });
  await h.press('Ask with these');
  const q = h.relay.room.question; assert.deepEqual([q.kind, q.choices.slice().sort()], ['tie', ['Color', 'Rest', 'Sound']]);
  h.relay.answer('g1', { id: q.id, tied: [[1, 2]] }); h.relay.answer('g2', { id: q.id, tied: [[1, 2], [2, 3]] });
  await h.advance(1000);
  assert.match(h.text(), /2 people/); assert.doesNotMatch(h.text(), /at least half/, 'a pair is already the first line');
  h.relay.answer('g1', { id: q.id, tied: [[1, 2], [2, 3]] }); await h.advance(1000);
  assert.match(h.text(), /Tied by at least half/, 'three that drifted together are said once, together');
});

test('every page that asks questions loads what draws each kind, with a version so nobody keeps an old copy', () => {
  const pages = execFileSync('git', ['grep', '-l', '/assets/heft.js', '--', '*.html'], { cwd: at('.'), encoding: 'utf8' }).trim().split('\n');
  assert.ok(pages.length >= 6, 'the panels, the stages, the room, and the session page');
  for (const p of pages) for (const f of ['heft-lib', 'heft', 'stones-lib', 'stones', 'ties-lib', 'ties'])
    assert.match(readFileSync(at(p), 'utf8'), new RegExp('<script src="/assets/' + f + '\\.js\\?v=\\w+" defer>'), p + ' loads ' + f);
  for (const p of pages.filter((x) => /stage\/index\.html$/.test(x))) assert.match(readFileSync(at(p), 'utf8'), /data-ties-stage/, p + ' has a place for ties');
});

for (const hz of [144, 120, 60.5, 60, 24]) test('at ' + hz + ' frames a second every idea gets all the way to its place, then nothing is drawn', () => {
  const w = page(); let due = null, clock = 1000;
  w.requestAnimationFrame = (f) => { due = f; return 1; };
  const s = w.Ties.scene({ ideas: TWELVE, mine: [], rows: [], total: 10 }); w.document.body.appendChild(s.el);
  const play = () => { let n = 0; while (due && n < 3000) { const f = due; due = null; clock += 1000 / hz; f(clock); n += 1; } return n; };
  play();
  const rows = [[1, 12, 10], [2, 5, 7], [3, 9, 3]]; s.set({ rows, total: 10 });
  assert.ok(play() < 3000, 'it comes to rest');
  const want = TL.layout(TWELVE, rows, 10).at, got = s.el.querySelectorAll('.ties-idea').map((b) => [parseFloat(b.style.left) * 10, parseFloat(b.style.top) * 4]);
  want.forEach((p, i) => assert.ok(Math.hypot(p.x - got[i][0], p.y - got[i][1]) < 1, TWELVE[i] + ' stopped at ' + got[i].map(Math.round) + ', not ' + [p.x, p.y].map(Math.round)));
});
