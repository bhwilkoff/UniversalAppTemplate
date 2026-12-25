// The question bank's logic in assets/live-lib.js (R4): six kinds of
// question, parsed from a teacher's words, answered in a person's view,
// and shown with no names. The database checks the same shapes
// (supabase/tests/test_policies.py).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const lib = require('../../assets/live-lib.js');

test('there are twelve kinds, each with a name and a line', () => {
  assert.deepEqual(lib.QUESTION_KINDS.map((k) => k.key), ['choice', 'multi', 'scale', 'words', 'rank', 'dot', 'mark', 'sort', 'weigh', 'spend', 'tie', 'short']);
  lib.QUESTION_KINDS.forEach((k) => { assert.ok(k.name && k.line); assert.doesNotMatch(k.line, /—/); });
});

test('a question asked before there were kinds keeps the kind it had', () => {
  assert.equal(lib.kindOf({ choices: ['A', 'B'] }), 'choice');
  assert.equal(lib.kindOf({ choices: null }), 'short');
  assert.equal(lib.kindOf({ kind: 'rank', choices: ['A', 'B'] }), 'rank');
  assert.equal(lib.kindOf({ kind: 'essay' }), 'short');
});

test('a question is parsed from a teacher’s words, kind by kind', () => {
  assert.deepEqual(lib.parseQuestion({ kind: 'multi', prompt: ' Which? ', choices: 'Tests\n\n Docs \n' }),
    { kind: 'multi', prompt: 'Which?', choices: ['Tests', 'Docs'], points: null });
  assert.deepEqual(lib.parseQuestion({ kind: 'scale', prompt: 'How sure?', points: '5' }),
    { kind: 'scale', prompt: 'How sure?', choices: null, points: 5 });
  assert.deepEqual(lib.parseQuestion({ kind: 'scale', prompt: 'How sure?', points: 4, low: 'Not', high: 'Very' }).choices, ['Not', 'Very']);
  assert.deepEqual(lib.parseQuestion({ kind: 'words', prompt: 'One word', choices: 'ignored' }),
    { kind: 'words', prompt: 'One word', choices: null, points: null });
  assert.deepEqual(lib.parseQuestion({ kind: 'rank', prompt: 'Order', choices: ['A', 'B', 'C'] }).choices, ['A', 'B', 'C']);
});

test('a question that will not fit says why in a sentence', () => {
  assert.match(lib.parseQuestion({ kind: 'essay', prompt: 'x' }).error, /kind/);
  assert.match(lib.parseQuestion({ kind: 'choice', prompt: '  ' }).error, /Write the question/);
  assert.match(lib.parseQuestion({ kind: 'choice', prompt: 'x', choices: 'Only' }).error, /two choices/);
  assert.match(lib.parseQuestion({ kind: 'rank', prompt: 'x', choices: 'a\nb\nc\nd\ne\nf\ng\nh\ni' }).error, /Eight/);
  assert.match(lib.parseQuestion({ kind: 'scale', prompt: 'x', points: '2' }).error, /three to ten/);
  assert.match(lib.parseQuestion({ kind: 'scale', prompt: 'x', points: '11' }).error, /three to ten/);
  assert.match(lib.parseQuestion({ kind: 'scale', prompt: 'x', points: '5', low: 'Not' }).error, /both ends/);
  assert.match(lib.parseQuestion({ kind: 'short', prompt: 'x'.repeat(501) }).error, /500/);
});

test('a form starts from a bank question, an asked one, or a scene', () => {
  assert.deepEqual(lib.questionFields({ kind: 'scale', prompt: 'Sure?', choices: ['No', 'Yes'], points: 7 }),
    { kind: 'scale', prompt: 'Sure?', choices: '', points: '7', low: 'No', high: 'Yes', question_id: null });
  assert.equal(lib.questionFields({ prompt: 'x', question_id: 'q1' }).question_id, 'q1');
  assert.equal(lib.questionFields({ prompt: 'Which?', options: ['A', 'B'] }).kind, 'choice');
  assert.equal(lib.questionFields({ prompt: 'Which?', options: ['A', 'B'] }).choices, 'A\nB');
  assert.equal(lib.questionFields({ prompt: 'Why?' }).kind, 'short');
  assert.equal(lib.questionFields(null).prompt, '');
});

test('a scene keeps a question’s words, and asks it the same way', () => {
  const p = lib.parseQuestion({ kind: 'scale', prompt: 'Sure?', points: 5, low: 'No', high: 'Yes' });
  const id = '0f8fad5b-d9cb-469f-a165-70867728950e';
  const c = lib.sceneQuestion(p, id);
  assert.deepEqual(c, { prompt: 'Sure?', kind: 'scale', options: ['No', 'Yes'], points: 5, question_id: id });
  assert.deepEqual(lib.fromScene(c), { kind: 'scale', prompt: 'Sure?', choices: ['No', 'Yes'], points: 5, question_id: id });
  // A scene from before kinds: choices mean choose one, none means their own words.
  assert.equal(lib.fromScene({ prompt: 'Which?', options: ['A', 'B'] }).kind, 'choice');
  assert.deepEqual(lib.sceneQuestion(lib.parseQuestion({ kind: 'choice', prompt: 'Which?', choices: 'A\nB' })), { prompt: 'Which?', options: ['A', 'B'] });
  assert.deepEqual(lib.sceneQuestion(lib.parseQuestion({ kind: 'short', prompt: 'Why?' })), { prompt: 'Why?' });
  assert.equal(lib.fromScene({ prompt: 'Why?' }).kind, 'short');
  assert.equal(lib.fromScene({}), null);
  assert.equal(lib.fromScene({ prompt: 'x', kind: 'rank', options: ['A'] }), null);
});

test('a scale’s points carry the words for its ends', () => {
  assert.deepEqual(lib.scaleLabels({ points: 4, choices: ['Lost', 'Clear'] }), ['1 (Lost)', '2', '3', '4 (Clear)']);
  assert.deepEqual(lib.scaleLabels({ points: 3, choices: null }), ['1', '2', '3']);
});

test('an answer fits its kind, as the database requires', () => {
  const choice = { kind: 'choice', choices: ['A', 'B'] };
  assert.deepEqual(lib.answerRow(choice, { choice: '2' }), { choice: 2, body: null, value: null });
  assert.ok(lib.answerRow(choice, { choice: 3 }).error);
  assert.deepEqual(lib.answerRow({ kind: 'scale', points: 5 }, { choice: 5 }).choice, 5);
  assert.ok(lib.answerRow({ kind: 'scale', points: 5 }, { choice: 6 }).error);
  assert.deepEqual(lib.answerRow({ kind: 'words' }, { body: ' Calm ' }), { choice: null, body: 'Calm', value: null });
  assert.match(lib.answerRow({ kind: 'words' }, { body: 'x'.repeat(61) }).error, /60/);
  assert.ok(lib.answerRow({ kind: 'short' }, { body: '' }).error);
  const multi = { kind: 'multi', choices: ['A', 'B', 'C'] };
  assert.deepEqual(lib.answerRow(multi, { picks: [3, 1] }).value, [3, 1]);
  assert.match(lib.answerRow(multi, { picks: [] }).error, /at least one/);
  assert.ok(lib.answerRow(multi, { picks: [1, 1] }).error);
  assert.ok(lib.answerRow(multi, { picks: [4] }).error);
  const rank = { kind: 'rank', choices: ['A', 'B', 'C'] };
  assert.deepEqual(lib.answerRow(rank, { order: [2, 3, 1] }).value, [2, 3, 1]);
  assert.match(lib.answerRow(rank, { order: [2, 1] }).error, /every choice/);
});

test('what someone answered reads in words, for every kind', () => {
  assert.equal(lib.answerText({ kind: 'multi', choices: ['A', 'B', 'C'] }, { value: [1, 3] }), 'A; C');
  assert.equal(lib.answerText({ kind: 'rank', choices: ['A', 'B'] }, { value: [2, 1] }), '1. B; 2. A');
  assert.equal(lib.answerText({ kind: 'scale', points: 5, choices: ['No', 'Yes'] }, { choice: 5 }), '5 (Yes) of 5');
  assert.equal(lib.answerText({ kind: 'scale', points: 5 }, { choice: 3 }), '3 of 5');
  assert.equal(lib.answerText({ kind: 'words' }, { body: 'calm' }), 'calm');
  assert.equal(lib.answerText({ kind: 'multi', choices: ['A'] }, { value: null }), null);
});

test('the results name no one and are ready to draw', () => {
  const multi = lib.results({ kind: 'multi', choices: ['Tests', 'Docs'] }, { kind: 'multi', total: 4, counts: [3, 1] });
  assert.deepEqual(multi.rows, [{ label: 'Tests', count: 3, share: 75, text: '3' }, { label: 'Docs', count: 1, share: 25, text: '1' }]);
  assert.match(multi.note, /more than one/);
  const scale = lib.results({ kind: 'scale', points: 3, choices: ['No', 'Yes'] }, { total: 2, counts: [0, 1, 1] });
  assert.deepEqual(scale.rows.map((r) => r.label), ['1 (No)', '2', '3 (Yes)']);
  assert.match(scale.note, /2\.5 of 3/);
  const rank = lib.results({ kind: 'rank', choices: ['Speed', 'Care', 'Cost'] }, { total: 2, places: [2, 1, 3] });
  assert.deepEqual(rank.rows.map((r) => r.label), ['Care', 'Speed', 'Cost']);
  assert.deepEqual(rank.rows.map((r) => r.share), [100, 50, 0]);
  assert.equal(rank.rows[0].text, 'about 1');
  const words = lib.results({ kind: 'words' }, { total: 3, words: [{ word: 'calm', count: 2 }, { word: 'tired', count: 1 }] });
  assert.deepEqual(words.words, [{ word: 'calm', count: 2, size: 5 }, { word: 'tired', count: 1, size: 3 }]);
  const short = lib.results({ kind: 'short' }, { total: 5 });
  assert.equal(short.total, 5); assert.deepEqual(short.rows, []); assert.deepEqual(short.words, []);
  assert.equal(lib.results({ kind: 'choice', choices: ['A', 'B'] }, null).rows[0].share, 0);
});

test('a dot question places one to three dots each, and its scene keeps the count', () => {
  assert.deepEqual(lib.parseQuestion({ kind: 'dot', prompt: ' Where do you stand? ', choices: 'ignored', points: '' }),
    { kind: 'dot', prompt: 'Where do you stand?', choices: null, points: 1 });
  assert.equal(lib.parseQuestion({ kind: 'dot', prompt: 'x', points: 3 }).points, 3);
  assert.match(lib.parseQuestion({ kind: 'dot', prompt: 'x', points: 4 }).error, /one, two, or three/);
  assert.match(lib.parseQuestion({ kind: 'dot', prompt: 'x', points: 0 }).error, /one, two, or three/);
  const c = lib.sceneQuestion(lib.parseQuestion({ kind: 'dot', prompt: 'Where is the bug?', points: 2 }));
  assert.deepEqual(c, { prompt: 'Where is the bug?', kind: 'dot', points: 2 });
  assert.deepEqual(lib.fromScene(c), { kind: 'dot', prompt: 'Where is the bug?', choices: null, points: 2, question_id: null });
  assert.equal(lib.questionFields({ kind: 'dot', prompt: 'x', points: 3 }).points, '3');
  assert.equal(lib.questionFields({ kind: 'dot', prompt: 'x' }).points, '1');
});

test('a dot answer is up to the allowed count of points on the picture, each from 0 to 1', () => {
  const one = { kind: 'dot', points: 1 }, three = { kind: 'dot', points: 3 };
  assert.deepEqual(lib.answerRow(one, { dots: [{ x: 0.25, y: 0.123456 }] }), { choice: null, body: null, value: [{ x: 0.25, y: 0.1235 }] });
  assert.match(lib.answerRow(one, { dots: [{ x: 0.1, y: 0.1 }, { x: 0.2, y: 0.2 }] }).error, /one dot/);
  assert.equal(lib.answerRow(three, { dots: [{ x: 0, y: 0 }, { x: 1, y: 1 }, { x: 0.5, y: 0.5 }] }).value.length, 3);
  assert.match(lib.answerRow(three, { dots: [{ x: 0, y: 0 }, { x: 0, y: 0 }, { x: 0, y: 0 }, { x: 0, y: 0 }] }).error, /up to 3/);
  assert.match(lib.answerRow(one, { dots: [] }).error, /picture/);
  assert.ok(lib.answerRow(one, { dots: [{ x: 1.2, y: 0.5 }] }).error);
  assert.ok(lib.answerRow(one, { dots: [{ x: -0.1, y: 0.5 }] }).error);
  assert.ok(lib.answerRow(one, { dots: [{ x: '0.5', y: 0.5 }] }).error);
  assert.ok(lib.answerRow(one, { dots: [{ x: 0.5 }] }).error);
  assert.ok(lib.answerRow({ kind: 'dot', points: 9 }, { dots: [{ x: 0.1, y: 0.1 }, { x: 0.2, y: 0.2 }] }).error);
  assert.equal(lib.answerText(one, { value: [{ x: 0.5, y: 0.5 }] }), 'A dot placed');
  assert.equal(lib.answerText(three, { value: [{ x: 0.5, y: 0.5 }, { x: 0.1, y: 0.1 }] }), '2 dots placed');
  assert.equal(lib.answerText(three, { value: null }), null);
});

test('a dot question’s results are the dots alone, with nothing about who placed them', () => {
  const r = lib.results({ kind: 'dot', points: 2 }, { kind: 'dot', total: 2, dots: [{ x: 0.1, y: 0.2 }, { x: 0.9, y: 0.8, who: 'Ada' }, { x: 3, y: 0 }, 'x'] });
  assert.equal(r.total, 2);
  assert.deepEqual(r.dots, [{ x: 0.1, y: 0.2 }, { x: 0.9, y: 0.8 }]);
  assert.deepEqual(r.rows, []);
  assert.match(r.note, /up to 2 dots/);
  assert.equal(lib.results({ kind: 'dot', points: 1 }, { total: 0 }).note, '');
  assert.deepEqual(lib.results({ kind: 'dot', points: 1 }, null).dots, []);
});

test('a mark question draws one to three marks each, and its scene keeps the count', () => {
  assert.deepEqual(lib.parseQuestion({ kind: 'mark', prompt: ' Circle what you would cut ', choices: 'ignored', points: '' }),
    { kind: 'mark', prompt: 'Circle what you would cut', choices: null, points: 1 });
  assert.equal(lib.parseQuestion({ kind: 'mark', prompt: 'x', points: 3 }).points, 3);
  assert.match(lib.parseQuestion({ kind: 'mark', prompt: 'x', points: 4 }).error, /one, two, or three marks/);
  assert.match(lib.parseQuestion({ kind: 'mark', prompt: 'x', points: 0 }).error, /one, two, or three marks/);
  const c = lib.sceneQuestion(lib.parseQuestion({ kind: 'mark', prompt: 'Underline the claim you doubt', points: 2 }));
  assert.deepEqual(c, { prompt: 'Underline the claim you doubt', kind: 'mark', points: 2 });
  assert.deepEqual(lib.fromScene(c), { kind: 'mark', prompt: 'Underline the claim you doubt', choices: null, points: 2, question_id: null });
  assert.deepEqual(lib.questionFields({ kind: 'mark', prompt: 'x', points: 3 }), { kind: 'mark', prompt: 'x', choices: '', points: '3', low: '', high: '', question_id: null });
  assert.equal(lib.questionFields({ kind: 'mark', prompt: 'x' }).points, '1');
  assert.equal(lib.markCount(9), 1);
});

test('a stroke keeps a point only once it is far enough from the last one kept, and never more than 200', () => {
  let pts = lib.markPoint([], [0.1, 0.1]);
  assert.deepEqual(pts, [[0.1, 0.1]]);
  const same = lib.markPoint(pts, [0.102, 0.103]);
  assert.equal(same, pts, 'a point closer than the step is dropped');
  pts = lib.markPoint(pts, [0.106, 0.1]);
  assert.deepEqual(pts, [[0.1, 0.1], [0.106, 0.1]]);
  assert.equal(lib.markPoint(pts, [1.2, 0.5]), pts, 'a point off the picture is dropped');
  assert.equal(lib.markPoint(pts, ['0.5', 0.5]), pts);
  let long = [];
  for (let i = 0; i < 400; i++) long = lib.markPoint(long, [(i % 2) * 0.5, i / 400]);
  assert.equal(long.length, lib.MARK_POINTS);
  assert.equal(lib.MARK_POINTS, 200);
  // A slow hand makes many tiny moves; the stroke keeps only those a step apart.
  let slow = [];
  for (let i = 0; i <= 1000; i++) slow = lib.markPoint(slow, [0.1 + i * 0.0001, 0.5]);
  assert.ok(slow.length >= 19 && slow.length <= 21, String(slow.length));
  slow.slice(1).forEach((p, i) => assert.ok(p[0] - slow[i][0] >= lib.MARK_STEP));
});

test('a mark answer is up to the allowed count of strokes, each 2 to 200 points from 0 to 1', () => {
  const one = { kind: 'mark', points: 1 }, three = { kind: 'mark', points: 3 };
  const line = { pts: [[0.1, 0.2], [0.30004, 0.123456]] };
  assert.deepEqual(lib.answerRow(one, { marks: [line] }), { choice: null, body: null, value: [{ pts: [[0.1, 0.2], [0.3, 0.123]] }] });
  assert.match(lib.answerRow(one, { marks: [line, line] }).error, /one mark/);
  assert.equal(lib.answerRow(three, { marks: [line, line, line] }).value.length, 3);
  assert.match(lib.answerRow(three, { marks: [line, line, line, line] }).error, /up to 3 marks/);
  assert.match(lib.answerRow(one, { marks: [] }).error, /picture/);
  assert.match(lib.answerRow(one, {}).error, /picture/);
  const many = { pts: Array.from({ length: 201 }, (_, i) => [i / 300, 0.5]) };
  assert.ok(lib.answerRow(one, { marks: [many] }).error, 'more than 200 points');
  assert.ok(lib.answerRow(one, { marks: [{ pts: Array.from({ length: 200 }, (_, i) => [i / 300, 0.5]) }] }).value);
  for (const bad of [
    { pts: [[0.5, 0.5]] }, { pts: [[0.5, 0.5], [1.01, 0.5]] }, { pts: [[0.5, 0.5], [-0.01, 0.5]] }, { pts: [[0.5, 0.5], ['0.5', 0.5]] },
    { pts: [[0.5, 0.5], [0.5]] }, { pts: [[0.5, 0.5], [0.5, 0.5, 0.5]] }, { pts: [[0.5, 0.5], { x: 0.5, y: 0.5 }] }, { pts: [[0.5, 0.5], [NaN, 0.5]] },
    { pts: 'a line' }, { pts: [[0.5, 0.5], [0.6, 0.6]], who: 'Ada' }, [[0.5, 0.5], [0.6, 0.6]], { x: 0.5, y: 0.5 }, null
  ]) assert.ok(lib.answerRow(three, { marks: [bad] }).error, JSON.stringify(bad));
  assert.ok(lib.answerRow({ kind: 'mark', points: 9 }, { marks: [line, line] }).error);
  assert.equal(lib.answerText(one, { value: [line] }), 'A mark drawn');
  assert.equal(lib.answerText(three, { value: [line, line] }), '2 marks drawn');
  assert.equal(lib.answerText(three, { value: null }), null);
});

test('a mark question’s results are the strokes alone, with nothing about who drew them, in no one’s order', () => {
  const r = lib.results({ kind: 'mark', points: 2 }, { kind: 'mark', total: 2, more: 4, marks: [
    { pts: [[0.9, 0.1], [0.8, 0.2]], who: 'Ada' }, { pts: [[0.1, 0.5], [0.2, 0.5]] }, { pts: [[0.1, 0.2], [0.3, 0.3]] }, { pts: [[3, 0], [0, 0]] }, { pts: [[0.5, 0.5]] }, 'x'
  ] });
  assert.equal(r.total, 2);
  assert.deepEqual(r.marks, [{ pts: [[0.1, 0.2], [0.3, 0.3]] }, { pts: [[0.1, 0.5], [0.2, 0.5]] }, { pts: [[0.9, 0.1], [0.8, 0.2]] }]);
  assert.equal(JSON.stringify(r).includes('Ada'), false);
  assert.equal(r.more, 4);
  assert.deepEqual(r.rows, []);
  assert.match(r.note, /up to 2 marks/);
  assert.equal(lib.results({ kind: 'mark', points: 1 }, { total: 0 }).note, '');
  assert.deepEqual(lib.results({ kind: 'mark', points: 1 }, null).marks, []);
});
