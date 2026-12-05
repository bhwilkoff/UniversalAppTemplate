// Pick for discussion, for every kind of answer and in open rooms
// (ADDON-DESIGN.md, Pick for discussion, rules 1 to 4; migration
// 20261204110000): one answer alone on the stage, never a name before the
// leader shows it, and the open room's relay holding the picks for the call.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { apply, blank, publicRoom, hostAnswers } from '../rooms/room-logic.js';
const require = createRequire(import.meta.url);
const L = require('../../assets/live-lib.js');
globalThis.LiveLib = L;
const A = require('../../assets/addon-lib.js');
const R = require('../../assets/room-lib.js');
const read = (p) => readFileSync(new URL('../../' + p, import.meta.url), 'utf8');

const dotQ = { kind: 'dot', prompt: 'Where is the bug?', choices: null, points: 2 };
const markQ = { kind: 'mark', prompt: 'Circle what you would cut', choices: null, points: 1 };
const sortQ = { kind: 'sort', prompt: 'Keep or cut?', choices: ['Keep', 'Cut', 'The intro', 'The demo', 'The quiz'], points: 2 };
const choiceQ = { kind: 'choice', prompt: 'Which first?', choices: ['Speed', 'Trust'], points: null };

test('every kind of answer becomes one answer to show, with nothing about who gave it', () => {
  assert.deepEqual(L.pickedView(dotQ, { value: [{ x: 0.25, y: 0.5 }] }), { kind: 'dot', dots: [{ x: 0.25, y: 0.5 }] });
  assert.deepEqual(L.pickedView(dotQ, { dots: [{ x: 0.25, y: 0.5 }] }), { kind: 'dot', dots: [{ x: 0.25, y: 0.5 }] }, 'an open room keeps dots by name');
  assert.deepEqual(L.pickedView(markQ, { value: [{ pts: [[0.1, 0.1], [0.2, 0.2]] }] }), { kind: 'mark', marks: [{ pts: [[0.1, 0.1], [0.2, 0.2]] }] });
  assert.deepEqual(L.pickedView(sortQ, { value: [1, 2, 2] }), { kind: 'sort', piles: ['Keep', 'Cut'], cards: ['The intro', 'The demo', 'The quiz'], sorted: [1, 2, 2] });
  assert.deepEqual(L.pickedView(sortQ, { sorted: [1, 2, 2] }).sorted, [1, 2, 2]);
  assert.deepEqual(L.pickedView(choiceQ, { choice: 2 }), { kind: 'choice', text: 'Trust' });
  assert.deepEqual(L.pickedView(choiceQ, { choice: 2, body: ' People leave when they are unsure. ' }), { kind: 'choice', text: 'Trust', reason: 'People leave when they are unsure.' }, 'a choice carries its typed reason');
  assert.deepEqual(L.pickedView({ kind: 'short', prompt: 'Why?' }, { body: 'Because' }), { kind: 'short', text: 'Because' });
  assert.deepEqual(L.pickedView({ kind: 'multi', prompt: 'Which?', choices: ['A', 'B', 'C'] }, { picks: [1, 3] }), { kind: 'multi', text: 'A; C' });
  assert.equal(L.pickedView(dotQ, { value: [{ x: 2, y: 0 }] }), null, 'a dot off the picture is not an answer');
  assert.equal(L.pickedView(sortQ, { value: [1, 2] }), null, 'a sort with a card left out is not an answer');
  assert.equal(L.pickedView(choiceQ, null), null);
  for (const v of [L.pickedView(dotQ, { value: [{ x: 0.1, y: 0.1 }], user_id: 'u1', name: 'Ada' }), L.pickedView(choiceQ, { choice: 1, user_id: 'u1' })]) {
    assert.equal(JSON.stringify(v).includes('u1') || JSON.stringify(v).includes('Ada'), false);
  }
});

test('the picks step in pick order, skipping any answer no longer there', () => {
  assert.deepEqual(L.pickSteps(['c', 'a', 'gone'], ['a', 'b', 'c'], null), { chosen: ['c', 'a'], at: -1, of: 2, label: '', prev: null, next: null, first: 'c' });
  assert.deepEqual(L.pickSteps(['c', 'a', 'b'], ['a', 'b', 'c'], 'a'), { chosen: ['c', 'a', 'b'], at: 1, of: 3, label: '2 of 3', prev: 'c', next: 'b', first: 'c' });
  assert.equal(L.pickSteps(['c', 'a'], ['a', 'c'], 'x').at, -1, 'an answer up that was never picked leaves Show in order');
  assert.equal(L.pickSteps([], [], null).of, 0);
});

const detail = (o) => Object.assign({ kind: 'answer', prompt: 'Where is the bug?', text: null, who: null, check: 'k1', qkind: 'dot', choices: null, points: 2, choice: null, value: [{ x: 0.25, y: 0.5 }] }, o);
const cohortState = (d, extra) => Object.assign({
  part: { key: 'p1', name: 'Bugs', endsAt: null }, onStage: { kind: 'answer', id: 'a1', named: false }, onStageDetail: d,
  beside: { kind: 'check', id: 'k1' }, checks: [{ id: 'k1', state: 'open', kind: 'dot', prompt: 'Where is the bug?', points: 2 }], results: {}, answerable: true
}, extra || {});

test('a cohort stage shows one picked dot answer alone on its picture, unnamed until shown', () => {
  const d = detail({ doc: { url: 'https://example.org/screen.png', name: 'The screen' } });
  const v = A.stageView(cohortState(d));
  assert.equal(v.mode, 'answer', 'a dot answer takes the stage alone, even with its question open');
  assert.equal(v.answer.kind, 'dot');
  assert.deepEqual(v.answer.dots, [{ x: 0.25, y: 0.5 }]);
  assert.equal(v.answer.who, null);
  assert.equal(v.answer.doc.url, 'https://example.org/screen.png');
  const back = A.readStageMessage(A.stageMessage(v));
  assert.deepEqual(back.answer.dots, [{ x: 0.25, y: 0.5 }], 'the stage reads the dots back');
  assert.equal(back.answer.doc.url, 'https://example.org/screen.png');
  const named = A.stageView(cohortState(detail({ who: 'Ada' })));
  assert.equal(named.answer.who, 'Ada', 'the name only once the leader shows it');
});

test('a picked mark and a picked sort reach the stage, and are read back checked', () => {
  const mv = A.stageView(cohortState(detail({ qkind: 'mark', points: 1, value: [{ pts: [[0.1, 0.1], [0.3, 0.2]] }], slide: { text: '# Cut this', at: 0, shown: 0 } })));
  assert.equal(mv.mode, 'answer');
  assert.deepEqual(mv.answer.marks, [{ pts: [[0.1, 0.1], [0.3, 0.2]] }]);
  assert.equal(mv.answer.slide.text, '# Cut this');
  const sv = A.stageView(cohortState(detail({ qkind: 'sort', choices: sortQ.choices, points: 2, value: [1, 2, 2] })));
  assert.equal(sv.mode, 'answer');
  assert.deepEqual(sv.answer.piles, ['Keep', 'Cut']);
  assert.deepEqual(sv.answer.cards, ['The intro', 'The demo', 'The quiz']);
  assert.deepEqual(sv.answer.sorted, [1, 2, 2]);
  const forged = A.readStageMessage(JSON.stringify({ type: 'hs-stage', v: 1, view: { mode: 'answer', answer: { prompt: 'x', text: '', kind: 'sort', piles: ['Keep'], cards: ['a'], sorted: [9], who: { name: 'Ada' } } } }));
  assert.ok(!forged || (!forged.answer.piles && forged.answer.who === null), 'a stage never draws a sort with one pile, or a name that is not words');
});

test('words or a choice still sit above an open question; an old answer row still shows its words', () => {
  const cv = A.stageView(cohortState(detail({ qkind: 'choice', choices: ['Speed', 'Trust'], points: null, choice: 2, value: null, text: 'They leave when unsure' }), { checks: [{ id: 'k1', state: 'open', kind: 'choice', prompt: 'Which first?', choices: ['Speed', 'Trust'] }] }));
  assert.equal(cv.mode, 'check');
  assert.equal(cv.shown.text, 'Trust');
  assert.equal(cv.shown.reason, 'They leave when unsure');
  const old = A.stageView(cohortState({ kind: 'answer', prompt: 'Why?', text: 'Because', who: null }, { beside: null }));
  assert.equal(old.mode, 'answer');
  assert.equal(old.answer.text, 'Because');
});

const H = { pid: 'h', name: 'Hana' }, B = { pid: 'b', name: 'Bo' }, C = { pid: 'c', name: 'Cy' };
function dotRoom() {
  const r = blank();
  apply(r, H, { t: 'start', title: 'Hello' }, 1);
  apply(r, H, { t: 'ask', kind: 'dot', prompt: 'Where?', points: 1 }, 2);
  apply(r, B, { t: 'answer', id: r.question.id, dots: [{ x: 0.5, y: 0.5 }] }, 3);
  apply(r, C, { t: 'answer', id: r.question.id, dots: [{ x: 0.1, y: 0.9 }] }, 4);
  return r;
}

test('an open room gives its host every answer to pick, with no names and no one’s device', () => {
  const r = dotRoom();
  const h = hostAnswers(r);
  assert.equal(h.id, r.question.id);
  assert.deepEqual(h.answers.map((a) => a.dots), [[{ x: 0.5, y: 0.5 }], [{ x: 0.1, y: 0.9 }]]);
  assert.equal(new Set(h.answers.map((a) => a.id)).size, 2);
  assert.deepEqual(h.picks, []);
  const text = JSON.stringify(h);
  assert.equal(/"(b|c)"|Bo|Cy/.test(text), false, 'neither a name nor a device id');
  apply(r, B, { t: 'answer', id: r.question.id, dots: [{ x: 0.6, y: 0.5 }] }, 5);
  assert.equal(hostAnswers(r).answers[0].id, h.answers[0].id, 'an answer changed keeps its place and its id');
  assert.equal(hostAnswers(blank()), null);
});

test('only the host picks and puts one answer up; the stage shows it without a name', () => {
  const r = dotRoom();
  const [one, two] = hostAnswers(r).answers.map((a) => a.id);
  assert.match(apply(r, B, { t: 'pick', id: one, on: true }, 6).error, /Only the host/);
  assert.match(apply(r, B, { t: 'pin', id: one }, 6).error, /Only the host/);
  apply(r, H, { t: 'pick', id: two, on: true }, 6);
  apply(r, H, { t: 'pick', id: one, on: true }, 7);
  apply(r, H, { t: 'pick', id: one, on: true }, 7);
  assert.deepEqual(hostAnswers(r).picks, [two, one], 'in the order picked, once each');
  assert.equal(JSON.stringify(publicRoom(r)).includes(two), false, 'picks go to the host alone');
  assert.match(apply(r, H, { t: 'pick', id: 'a99', on: true }, 7).error, /no longer there/);
  assert.match(apply(r, H, { t: 'pin', id: 'a99' }, 7).error, /no longer there/);
  assert.equal(apply(r, H, { t: 'pin', id: two }, 8).room, true);
  const pub = publicRoom(r);
  assert.equal(pub.show, 'answer');
  assert.deepEqual(pub.pin, { id: two, answer: { dots: [{ x: 0.1, y: 0.9 }] } });
  assert.equal(/Cy|"c"/.test(JSON.stringify(pub.pin)), false);
  const v = R.toView(Object.assign({}, pub, { people: [] }), { addon: A, you: 'b', talk: '# The screen' });
  assert.equal(v.mode, 'answer');
  assert.deepEqual(v.answer.dots, [{ x: 0.1, y: 0.9 }]);
  assert.equal(v.answer.who, null);
  assert.equal(v.answer.slide.text, '# The screen', 'on the slide the room is on, as the question was answered');
  apply(r, H, { t: 'pin', id: null }, 9);
  assert.equal(publicRoom(r).show, 'question', 'taking it down brings the question back');
  assert.equal(publicRoom(r).pin, null);
  apply(r, H, { t: 'pick', id: two, on: false }, 10);
  assert.deepEqual(hostAnswers(r).picks, [one]);
  apply(r, H, { t: 'pin', id: one }, 11);
  apply(r, H, { t: 'ask', kind: 'choice', prompt: 'Next?', choices: ['A', 'B'] }, 12);
  assert.deepEqual(hostAnswers(r).picks, [], 'a new question starts with no picks');
  assert.equal(publicRoom(r).pin, null);
  assert.equal(publicRoom(r).show, 'question');
});

test('a sort and a choice go up from an open room too', () => {
  const r = blank();
  apply(r, H, { t: 'start', title: 'Hello' }, 1);
  apply(r, H, { t: 'ask', kind: 'sort', prompt: 'Keep or cut?', choices: ['Keep', 'Cut', 'The intro', 'The demo'], points: 2 }, 2);
  apply(r, B, { t: 'answer', id: r.question.id, sorted: [2, 1] }, 3);
  apply(r, H, { t: 'pin', id: hostAnswers(r).answers[0].id }, 4);
  const v = R.toView(publicRoom(r), { addon: A, you: 'c' });
  assert.equal(v.mode, 'answer');
  assert.deepEqual(v.answer.piles, ['Keep', 'Cut']);
  assert.deepEqual(v.answer.sorted, [2, 1]);
  apply(r, H, { t: 'ask', kind: 'choice', prompt: 'Which first?', choices: ['Speed', 'Trust'] }, 5);
  apply(r, B, { t: 'answer', id: r.question.id, choice: 2 }, 6);
  apply(r, H, { t: 'pin', id: hostAnswers(r).answers[0].id }, 7);
  const cv = R.toView(publicRoom(r), { addon: A, you: 'c' });
  assert.equal(cv.mode, 'check', 'a choice sits above its open question');
  assert.equal(cv.shown.text, 'Trust');
});

test('both panels draw Read the answers from one module, and the stage has a place for a dot, a mark, and a sort', () => {
  for (const f of ['assets/addon.js', 'assets/open-room.js']) assert.match(read(f), /PickList\.draw\(/, f + ' draws its picks with PickList');
  const stage = read('addon/stage/index.html');
  assert.match(stage, /data-view="answer"[\s\S]*?data-answer-field[\s\S]*?data-answer-sort/);
  assert.match(stage, /data-answer-reason/);
  for (const page of ['addon/index.html', 'room/index.html']) assert.match(read(page), /pick-list\.js\?v=\w+/, page + ' loads PickList');
  assert.doesNotMatch(read('assets/pick-list.js'), /user_id|display_name/, 'the module draws what it is given, never looks a person up');
});
