// Sort into groups, and See the answers after answering (ADDON-DESIGN.md;
// migration 20261204060000): the rules in every place a question goes.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { apply, blank, publicRoom, summary, cleanSort } from '../rooms/room-logic.js';
import { thisSessionText } from '../../supabase/functions/mcp/shape.js';
const require = createRequire(import.meta.url);
const L = require('../../assets/live-lib.js');
globalThis.LiveLib = L;
const A = require('../../assets/addon-lib.js');
const R = require('../../assets/room-lib.js');
const P = require('../../assets/session-plan.js');
const S = require('../../assets/show-lib.js');
const K = require('../../assets/part-card-lib.js');

const sortQ = () => L.parseQuestion({ kind: 'sort', prompt: 'Keep or cut?', piles: 'Keep\nCut\nNot sure', cards: 'The intro\nThe demo\nThe quiz' });

test('a sort has two to four named piles and two to twelve cards, kept as its choices, piles first', () => {
  const q = sortQ();
  assert.deepEqual(q, { kind: 'sort', prompt: 'Keep or cut?', choices: ['Keep', 'Cut', 'Not sure', 'The intro', 'The demo', 'The quiz'], points: 3 });
  assert.deepEqual(L.sortPiles(q), ['Keep', 'Cut', 'Not sure']);
  assert.deepEqual(L.sortCards(q), ['The intro', 'The demo', 'The quiz']);
  const parse = (piles, cards) => L.parseQuestion({ kind: 'sort', prompt: 'x', piles, cards });
  assert.match(parse('Keep', 'a\nb').error, /two to four piles/);
  assert.match(parse('a\nb\nc\nd\ne', 'a\nb').error, /two to four piles/);
  assert.match(parse('Keep\nKeep', 'a\nb').error, /its own name/);
  assert.match(parse('K'.repeat(61) + '\nCut', 'a\nb').error, /60 characters/);
  assert.match(parse('Keep\nCut', 'a').error, /two to twelve cards/);
  assert.match(parse('Keep\nCut', Array.from({ length: 13 }, (_, i) => 'c' + i).join('\n')).error, /two to twelve cards/);
  assert.match(parse('Keep\nCut', 'a\n' + 'b'.repeat(121)).error, /120 characters/);
  assert.equal(parse('Keep\nCut', Array.from({ length: 12 }, (_, i) => 'c' + i).join('\n')).choices.length, 14);
  // A scene keeps it as options and points, and gives it back the same.
  const c = L.sceneQuestion(q);
  assert.deepEqual(c, { prompt: 'Keep or cut?', kind: 'sort', options: q.choices, points: 3 });
  assert.deepEqual(L.fromScene(c), Object.assign({}, q, { question_id: null }));
  const f = L.questionFields(c);
  assert.equal(f.piles, 'Keep\nCut\nNot sure');
  assert.equal(f.cards, 'The intro\nThe demo\nThe quiz');
  assert.deepEqual(L.sortPiles({ choices: ['a', 'b', 'c'], points: 2 }), [], 'a sort with one card is not one');
});

test('a sort answer puts every card in a pile that exists, and reads as the piles', () => {
  const q = sortQ();
  assert.deepEqual(L.answerRow(q, { sorted: [1, 2, 2] }), { choice: null, body: null, value: [1, 2, 2] });
  for (const bad of [[1, 2], [1, 2, 2, 1], [1, 2, 0], [1, 2, 4], [1, 2, 1.5], [1, 2, '2'], null, 'x']) {
    assert.match(L.answerRow(q, { sorted: bad }).error, /every card/, JSON.stringify(bad));
  }
  assert.equal(L.answerText(q, { value: [1, 3, 1] }), 'Keep: The intro, The quiz; Not sure: The demo');
  assert.equal(L.answerText(q, { value: [1, 2] }), null);
  assert.deepEqual(cleanSort([1, 3], 3, 2), [1, 3]);
  assert.equal(cleanSort([1, 4], 3, 2), null);
  assert.equal(cleanSort([1], 3, 2), null);
});

test('a sort’s results say, for each card, how many put it in each pile, the cards people split on first', () => {
  const r = L.results(sortQ(), { kind: 'sort', total: 4, piles: [[4, 0, 0], [2, 2, 0], [1, 1, 2]], who: ['Ada'] });
  assert.deepEqual(r.piles, ['Keep', 'Cut', 'Not sure']);
  assert.deepEqual(r.cards.map((c) => c.label), ['The demo', 'The quiz', 'The intro']);
  assert.deepEqual(r.cards[1], { label: 'The quiz', counts: [1, 1, 2], total: 4, split: true });
  assert.equal(r.cards[2].split, false);
  assert.match(r.note, /split on come first/);
  assert.equal(JSON.stringify(r).includes('Ada'), false);
  assert.deepEqual(L.results(sortQ(), null).cards.map((c) => c.counts), [[0, 0, 0], [0, 0, 0], [0, 0, 0]]);
  assert.equal(L.results(sortQ(), null).note, '');
});

test('See the answers after answering: the results show to a person once their own answer is in, never for words alone', () => {
  const k = { kind: 'choice', choices: ['A', 'B'], show_tally: false, see_after: true };
  assert.equal(L.seesResults(k, null), false);
  assert.equal(L.seesResults(k, { choice: 1 }), true);
  assert.equal(L.seesResults(Object.assign({}, k, { see_after: false }), { choice: 1 }), false);
  assert.equal(L.seesResults(Object.assign({}, k, { see_after: false, show_tally: true }), null), true);
  assert.equal(L.seesResults({ kind: 'short', see_after: true }, { body: 'Mine' }), false);
  assert.equal(L.seesResults(Object.assign({}, k, { see_after: false }), null, true), true, 'a part that shows the results');
  for (const mine of [{ value: [1] }, { picks: [2] }, { order: [1, 2] }, { dots: [{ x: 0, y: 0 }] }, { marks: [{ pts: [] }] }, { sorted: [1] }, { body: 'yes' }]) assert.equal(L.hasAnswer(mine), true, JSON.stringify(mine));
  for (const mine of [null, {}, { body: '  ' }, { picks: [] }, { choice: null }]) assert.equal(L.hasAnswer(mine), false, JSON.stringify(mine));
});

test('a cohort stage shows a See after question’s results to a learner only once they have answered, and says so', () => {
  const k = { id: 'k1', kind: 'choice', prompt: 'Which first?', choices: ['A', 'B'], state: 'open', show_tally: false, see_after: true };
  const base = { part: { key: 'p', name: 'P' }, answerable: true, onStage: { kind: 'check', id: 'k1' }, checks: [k], results: { k1: { kind: 'choice', total: 3, counts: [1, 2] } } };
  const before = A.stageView(Object.assign({}, base, { mineOf: () => null }));
  assert.equal(before.count, null);
  const after = A.stageView(Object.assign({}, base, { mineOf: () => ({ choice: 2 }) }));
  assert.equal(after.count.total, 3);
  assert.equal(after.count.early, true);
  assert.equal(after.seeAfter, true);
  const passed = A.readStageMessage(A.stageMessage(after, false, true));
  assert.equal(passed.count.early, true);
  assert.equal(passed.count.rows[1].count, 2);
  // Once the leader shows everyone, it is no longer early.
  const shown = A.stageView(Object.assign({}, base, { checks: [Object.assign({}, k, { show_tally: true })], mineOf: () => null }));
  assert.equal(shown.count.total, 3);
  assert.equal(shown.count.early, undefined);
  // A question without the setting shows nothing to someone who answered.
  const off = A.stageView(Object.assign({}, base, { checks: [Object.assign({}, k, { see_after: false })], mineOf: () => ({ choice: 2 }) }));
  assert.equal(off.count, null);
});

test('a sort reaches a stage as piles and cards, with the learner’s own sort, and its results as rows, cut to size', () => {
  const q = sortQ();
  const k = Object.assign({ id: 'k2', state: 'open', show_tally: false }, q);
  const v = A.stageView({ part: null, answerable: true, onStage: { kind: 'check', id: 'k2' }, checks: [k], results: {}, mineOf: () => ({ sorted: [1, 0, 3] }) });
  assert.equal(v.kind, 'sort');
  assert.deepEqual(v.piles, ['Keep', 'Cut', 'Not sure']);
  assert.deepEqual(v.choices, ['The intro', 'The demo', 'The quiz']);
  assert.equal(A.checkKicker(v), 'Sort each card into a pile');
  const passed = A.readStageMessage(A.stageMessage(v, false, true));
  assert.deepEqual(passed.piles, v.piles);
  assert.deepEqual(passed.choices, v.choices);
  assert.deepEqual(passed.mine.sorted, [1, 0, 3]);
  assert.equal(A.learnerStageSays(passed).includes('cards to sort'), true);
  const shown = A.stageView({ part: null, answerable: false, onStage: { kind: 'check', id: 'k2' }, checks: [Object.assign({}, k, { show_tally: true })], results: { k2: { kind: 'sort', total: 2, piles: [[2, 0, 0], [1, 1, 0], [0, 0, 2]] } } });
  const back = A.readStageMessage(A.stageMessage(shown));
  assert.deepEqual(back.count.cards.map((c) => c.label), ['The demo', 'The intro', 'The quiz']);
  assert.deepEqual(back.count.cards[0].counts, [1, 1, 0]);
  // Twelve cards pass; a card's counts are whole numbers, one for each pile.
  const odd = JSON.parse(A.stageMessage(shown));
  odd.view.count.cards = [{ label: 'x', counts: [9, -2, 'a', 4, 5], split: 'yes' }, { label: 7, counts: [1] }];
  const cleaned = A.readStageMessage(JSON.stringify(odd));
  assert.deepEqual(cleaned.count.cards, [{ label: 'x', counts: [9, 0, 0], total: 9, split: false }]);
  const many = Object.assign({}, k, { choices: ['Keep', 'Cut'].concat(Array.from({ length: 12 }, (_, i) => 'card ' + i)), points: 2 });
  const big = A.readStageMessage(A.stageMessage(A.stageView({ part: null, answerable: true, onStage: { kind: 'check', id: 'k2' }, checks: [many], results: {} })));
  assert.equal(big.choices.length, 12);
  // A sort with no piles is not drawn.
  const broken = JSON.parse(A.stageMessage(v)); broken.view.piles = ['Only one'];
  assert.equal(A.readStageMessage(JSON.stringify(broken)), null);
});

test('the rooms relay asks a sort, takes every card in a pile, and counts each card’s piles with no names', () => {
  const r = blank();
  const H = { pid: 'h', name: 'Hana', isHere: () => true }, B = { pid: 'b', name: 'Bo', isHere: () => true }, C = { pid: 'c', name: 'Cy', isHere: () => true };
  apply(r, H, { t: 'start', title: 'Hello' }, 1);
  assert.match(apply(r, H, { t: 'ask', kind: 'sort', prompt: 'Keep or cut?', choices: ['Keep', 'Cut', 'One card'], points: 2 }, 2).error, /two to four piles/);
  assert.match(apply(r, H, { t: 'ask', kind: 'sort', prompt: 'Keep or cut?', choices: ['Keep', 'Keep', 'a', 'b'], points: 2 }, 2).error, /two to four piles/);
  assert.match(apply(r, H, { t: 'ask', kind: 'sort', prompt: 'Keep or cut?', choices: ['Keep', 'Cut', 'a', 'b'], points: 1 }, 2).error, /two to four piles/);
  apply(r, H, { t: 'ask', kind: 'sort', prompt: 'Keep or cut?', choices: ['Keep', 'Cut'].concat(Array.from({ length: 14 }, (_, i) => 'card ' + i)), points: 2 }, 3);
  assert.equal(r.question.choices.length, 14, 'at most twelve cards');
  apply(r, H, { t: 'ask', kind: 'sort', prompt: 'Keep or cut?', choices: ['Keep', 'Cut', 'The intro', 'The demo'], points: 2 }, 4);
  const id = r.question.id;
  assert.match(apply(r, B, { t: 'answer', id, sorted: [1] }, 5).error, /could not be read/);
  assert.match(apply(r, B, { t: 'answer', id, sorted: [1, 3] }, 5).error, /could not be read/);
  assert.deepEqual(apply(r, B, { t: 'answer', id, sorted: [1, 2] }, 6).mine.answer, { sorted: [1, 2] });
  apply(r, C, { t: 'answer', id, sorted: [1, 1] }, 7);
  assert.deepEqual(summary(r), { total: 2, piles: [[2, 0], [1, 1]] });
  const pub = publicRoom(r);
  assert.equal(JSON.stringify(pub).includes('Bo'), false);
  assert.equal(pub.question.seeAfter, undefined);
});

test('the rooms relay carries See after, and sends dots once it is on, for each person’s page to show after they answer', () => {
  const r = blank();
  const H = { pid: 'h', name: 'Hana', isHere: () => true }, B = { pid: 'b', name: 'Bo', isHere: () => true };
  apply(r, H, { t: 'start', title: 'Hello' }, 1);
  apply(r, H, { t: 'ask', kind: 'dot', prompt: 'Where?', seeAfter: true }, 2);
  apply(r, B, { t: 'answer', id: r.question.id, dots: [{ x: 0.5, y: 0.5 }] }, 3);
  assert.deepEqual(publicRoom(r).summary, { total: 1, dots: [{ x: 0.5, y: 0.5 }] });
  assert.equal(publicRoom(r).question.seeAfter, true);
  apply(r, H, { t: 'ask', kind: 'dot', prompt: 'Where?' }, 4);
  apply(r, B, { t: 'answer', id: r.question.id, dots: [{ x: 0.5, y: 0.5 }] }, 5);
  assert.deepEqual(publicRoom(r).summary, { total: 1 }, 'without it, dots wait for the reveal');
  apply(r, H, { t: 'ask', kind: 'short', prompt: 'Why?', seeAfter: true }, 6);
  assert.equal(r.question.seeAfter, undefined, 'words in their own words have no results to see');
});

test('an open room’s stage shows a See after count only once that person has answered, and never early to the host', () => {
  const room = (o) => Object.assign({ on: true, host: 'h', hostName: 'Hana', title: 'T', show: 'question', at: 0, shown: 0, notes: [], people: [], page: null, card: '', clock: null }, o);
  const q = { id: 'q1', kind: 'sort', prompt: 'Keep or cut?', choices: ['Keep', 'Cut', 'The intro', 'The demo'], points: 2, reveal: false, open: true, seeAfter: true };
  const sum = { total: 2, piles: [[2, 0], [1, 1]] };
  const before = R.toView(room({ question: q, summary: sum }), { addon: A, you: 'p', mine: null });
  assert.equal(before.count, null);
  assert.deepEqual(before.piles, ['Keep', 'Cut']);
  const after = R.toView(room({ question: q, summary: sum }), { addon: A, you: 'p', mine: { sorted: [1, 2] } });
  assert.deepEqual(after.count.cards.map((c) => c.label), ['The demo', 'The intro']);
  assert.equal(after.count.early, true);
  const host = R.toView(room({ question: q, summary: sum }), { addon: A, you: 'h', mine: null });
  assert.equal(host.count, null);
});

test('a session file keeps a sort’s piles and cards, and See after, from a cohort plan too, and asks the room with them', () => {
  const p = P.clean([
    { kind: 'question', title: 'Sort', prompt: 'Keep or cut?', ask: 'sort', piles: ['Keep', 'Cut', ''], choices: ['The intro', 'The demo'], seeAfter: true },
    { kind: 'question', prompt: 'One pile', ask: 'sort', piles: ['Keep'], choices: ['a', 'b'] },
    { kind: 'question', prompt: 'Same piles', ask: 'sort', piles: ['Keep', 'Keep'], choices: ['a', 'b'] },
    { kind: 'question', prompt: 'One card', ask: 'sort', piles: ['Keep', 'Cut'], choices: ['a'] },
    { kind: 'question', prompt: 'Why?', ask: 'short', seeAfter: true }
  ]);
  assert.deepEqual(p, [
    { kind: 'question', title: 'Sort', prompt: 'Keep or cut?', ask: 'sort', choices: ['The intro', 'The demo'], piles: ['Keep', 'Cut'], seeAfter: true },
    { kind: 'question', title: 'Question', prompt: 'Why?', ask: 'short', choices: [] }
  ]);
  assert.deepEqual(P.messages(p[0]), [{ t: 'ask', kind: 'sort', prompt: 'Keep or cut?', choices: ['Keep', 'Cut', 'The intro', 'The demo'], points: 2, seeAfter: true }]);
  assert.deepEqual(P.messages(p[1]), [{ t: 'ask', kind: 'short', prompt: 'Why?', choices: [] }]);
  const f = P.fromScenes([{ id: 's', kind: 'question', title: 'Sorted', config: { prompt: 'Keep or cut?', kind: 'sort', points: 2, options: ['Keep', 'Cut', 'A', 'B'], see_after: true } }], {});
  assert.deepEqual(f[0], { kind: 'question', title: 'Sorted', prompt: 'Keep or cut?', ask: 'sort', choices: ['A', 'B'], piles: ['Keep', 'Cut'], seeAfter: true });
  // What the room is sent is what the relay accepts.
  const r = blank();
  const H = { pid: 'h', name: 'Hana', isHere: () => true };
  apply(r, H, { t: 'start', title: 'Hello' }, 1);
  apply(r, H, P.messages(p[0])[0], 2);
  assert.deepEqual(r.question.choices, ['Keep', 'Cut', 'The intro', 'The demo']);
  assert.equal(r.question.seeAfter, true);
});

test('a sort scene keeps its piles and cards, a part keeps See after, and the stage preview lists the cards', () => {
  const ok = { kind: 'question', title: 'Sort', minutes: 5, config: { prompt: 'Keep or cut?', kind: 'sort', points: 2, options: ['Keep', 'Cut', 'A', 'B'] } };
  assert.equal(S.problem(ok), null);
  assert.equal(S.problem({ ...ok, config: { ...ok.config, options: ['Keep', 'Cut'].concat(Array.from({ length: 12 }, (_, i) => 'c' + i)) } }), null);
  assert.match(S.problem({ ...ok, config: { ...ok.config, options: ['Keep', 'Cut'].concat(Array.from({ length: 13 }, (_, i) => 'c' + i)) } }), /two to twelve cards/);
  assert.match(S.problem({ ...ok, config: { ...ok.config, options: ['Keep', 'Cut', 'A'] } }), /two to twelve cards/);
  assert.match(S.problem({ ...ok, config: { ...ok.config, points: 5 } }), /two to four piles/);
  assert.match(S.problem({ ...ok, config: { ...ok.config, points: undefined } }), /two to four piles/);
  assert.match(S.problem({ ...ok, config: { ...ok.config, options: ['K'.repeat(61), 'Cut', 'A', 'B'] } }), /60 characters/);
  assert.deepEqual(S.callConfig('question', { see_after: true }), { see_after: true });
  assert.deepEqual(S.callConfig('question', { see_after: false }), {});
  assert.deepEqual(S.callConfig('rooms', { see_after: true }), {});
  assert.equal(S.carriedConfig('question', { see_after: true, show_tally: true }).see_after, true);
  const pv = S.stagePreview(ok);
  assert.deepEqual(pv.items, ['A', 'B']);
  assert.match(pv.note, /Piles: Keep, Cut\. No names are shown\./);
});

test('the part card counts who has sorted', () => {
  assert.deepEqual(K.roomLines({ asking: true, answered: 2, here: 3, sorts: true }).map((x) => x.text), ['2 of 3 sorted']);
});

test('a learner’s agent reads a sort’s piles and cards, their own sort, and the counts it is allowed', () => {
  const k = { id: 'k1', kind: 'sort', prompt: 'Keep or cut?', choices: ['Keep', 'Cut', 'The intro', 'The demo'], points: 2, state: 'open' };
  const t = thisSessionText({ slug: 'x', title: 'X', status: 'running', weeks: 5 }, { number: 1 }, true, [], [k], [{ check_id: 'k1', value: [2, 1] }], { k1: { kind: 'sort', total: 3, piles: [[1, 2], [3, 0]] } }, 'me');
  assert.match(t, /Sort each card into a pile\. Piles: Keep; Cut\. Cards: The intro; The demo\./);
  assert.match(t, /You answered: Keep: The demo; Cut: The intro/);
  assert.match(t, /The intro \(Keep 1, Cut 2\); The demo \(Keep 3, Cut 0\)/);
});

test('their sort beside the class’s: once a learner’s sort is in, their stage keeps their piles, movable, beside the results', () => {
  const k = { id: 'k2', kind: 'sort', prompt: 'Keep or cut?', choices: ['Keep', 'Cut', 'Not sure', 'The intro', 'The demo', 'The quiz'], points: 3, state: 'open', show_tally: false, see_after: true };
  const results = { k2: { kind: 'sort', total: 3, piles: [[2, 1, 0], [1, 1, 1], [0, 0, 3]] } };
  const view = (over) => A.readStageMessage(A.stageMessage(A.stageView(Object.assign({ part: null, answerable: true, onStage: { kind: 'check', id: 'k2' }, checks: [k], results }, over)), false, true));
  const after = view({ mineOf: () => ({ sorted: [1, 2, 3] }) });
  assert.equal(after.count.early, true);
  assert.deepEqual(after.mine.sorted, [1, 2, 3], 'the stage still has their own sort');
  assert.deepEqual(L.sortStage(after), { field: true, results: true }, 'their sort beside the class’s');
  // Before they answer: their field alone, and nothing of anyone else's.
  assert.deepEqual(L.sortStage(view({ mineOf: () => null })), { field: true, results: false });
  // A reveal while the question is open keeps their sort beside it too.
  const revealed = view({ checks: [Object.assign({}, k, { show_tally: true })], mineOf: () => ({ sorted: [1, 2, 3] }) });
  assert.deepEqual(L.sortStage(revealed), { field: true, results: true });
  // The leader, or a closed question: the class's grid alone.
  const leader = A.stageView({ part: null, answerable: false, onStage: { kind: 'check', id: 'k2' }, checks: [Object.assign({}, k, { show_tally: true })], results });
  assert.deepEqual(L.sortStage(A.readStageMessage(A.stageMessage(leader))), { field: false, results: true });
  assert.equal(L.sortStage({ kind: 'choice' }), null);
  // And the stage draws what this says.
  assert.match(readFileSync(new URL('../../assets/addon-stage.js', import.meta.url), 'utf8'), /L\.sortStage\(v\)/);
});
