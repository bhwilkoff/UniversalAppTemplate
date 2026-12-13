// Quiz mode, phases 1 and 2, on the client side (research/inroom/QUIZ-DESIGN.md):
// the words on a phone, which button comes next, what the Recap and Your page
// keep, and the rules for the look (no red, no "Wrong", no vibration, scoped to
// a room in person). Meet and Zoom's pages never load any of it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
const require = createRequire(import.meta.url);
globalThis.QuizLib = require('../../assets/quiz-lib.js');
const QL = globalThis.QuizLib;
const RR = require('../../assets/run-record.js');
const MP = require('../../assets/my-page-lib.js');
const RT = require('../../assets/room-tables-lib.js');
const read = (p) => readFileSync(new URL('../../' + p, import.meta.url), 'utf8');
const CHOICES = ['A dot', 'A line', 'A square'];
const mineOf = (o) => Object.assign({ id: 'q1', first: 'q1', correct: [2], why: 'A band is longer than it is wide.', right: true, answer: { choice: 2 }, round: 1, pts: 1, of: 1 }, o || {});

test('a result is a check or a neutral mark and the answer, never "Wrong", red, or a cross', () => {
  const right = QL.result(mineOf(), CHOICES, false), miss = QL.result(mineOf({ right: false, answer: { choice: 1 }, pts: 0 }), CHOICES, false);
  assert.equal(right.icon, 'check-circle'); assert.equal(right.head, 'Right');
  assert.equal(miss.icon, 'circle-dashed'); assert.equal(miss.tone, 'neutral');
  assert.equal(miss.head, 'The answer: A line. Your answer: A dot.');
  assert.equal(miss.why, 'A band is longer than it is wide.');
  assert.equal(miss.count, '0 of 1 right');
  const all = JSON.stringify([right, miss, QL.locked(CHOICES, { choice: 1 })]);
  assert.doesNotMatch(all, /wrong|incorrect|fail|❌|✗|×/i);
  // No answer at all is neither right nor wrong: only the answer is told.
  const none = QL.result(mineOf({ right: null, answer: null }), CHOICES, false);
  assert.equal(none.head, 'The answer: A line.'); assert.equal(none.tone, 'neutral');
  // A change of mind is named in words.
  assert.deepEqual(QL.result(mineOf({ changed: 'right' }), CHOICES, false).lines, ['The answer: A line.', 'Changed to right.']);
  assert.ok(QL.result(mineOf({ changed: 'both' }), CHOICES, false).lines.includes('Right both times.'));
  // Negative control: the check does catch the word.
  assert.match('Wrong answer', /wrong/i);
});

test('a phone shows its own table only while the leader has the standings up, and never another table', () => {
  const m = mineOf({ table: { mark: 'B', pts: 14 } });
  assert.equal(QL.result(m, CHOICES, false).table, '');
  assert.equal(QL.result(m, CHOICES, true).table, 'Table B: 14 points');
  assert.equal(JSON.stringify(m).includes('"tables"'), false);
});

test('the locked screen says the answers are in and names the person’s own choice', () => {
  assert.deepEqual(QL.locked(CHOICES, { choice: 3 }), { head: 'Answers are in', yours: 'Your answer: A square' });
  assert.equal(QL.locked(['a', 'b', 'c'], { picks: [1, 3] }).yours, 'Your answer: a, c');
  assert.equal(QL.locked(CHOICES, null).yours, '');
});

test('the leader’s next button: lock first, then ask again between 30 and 70 percent right, else the answer', () => {
  const st = (o) => QL.steps(Object.assign({ open: false, shown: false, round: 1, live: { answered: 10, right: 5 }, hasTables: false, board: null, done: false }, o));
  assert.deepEqual(st({ open: true }), [{ id: 'lock', label: 'Lock answers', primary: true }]);
  const mid = st({});
  assert.deepEqual(mid.map((x) => [x.id, x.primary]), [['again', true], ['show', false]]);
  assert.deepEqual(st({ live: { answered: 10, right: 9 } }).map((x) => [x.id, x.primary]), [['again', false], ['show', true]]);
  assert.deepEqual(st({ live: { answered: 10, right: 1 } }).map((x) => [x.id, x.primary]), [['again', false], ['show', true]]);
  assert.deepEqual(st({ round: 2 }).map((x) => x.id), ['show'], 'no third round');
  assert.deepEqual(st({ shown: true }), [], 'with no tables, nothing follows the answer');
  assert.deepEqual(st({ shown: true, hasTables: true, done: true }).map((x) => x.label), ['Team standings']);
  assert.deepEqual(st({ shown: true, hasTables: true, done: true, board: 'teams' }).map((x) => x.label), ['Take down the standings']);
  assert.equal(st({ live: null })[1].primary, true, 'with nothing counted yet the answer is the main step');
  // Exactly one primary at a time.
  [st({}), st({ open: true }), st({ live: { answered: 4, right: 4 } })].forEach((s) => assert.equal(s.filter((x) => x.primary).length, 1));
  assert.equal(QL.liveLine({ answered: 7, right: 3 }, 24).text, '3 of 7 right');
});

test('an ask carries marks and a reason only for choices and sets of choices, the reason up to 280 characters', () => {
  assert.deepEqual(QL.askExtra('choice', [2], 'Because.'), { correct: [2], why: 'Because.' });
  assert.deepEqual(QL.askExtra('multi', [3, 1, 3], ''), { correct: [1, 3] });
  assert.deepEqual(QL.askExtra('scale', [1], 'x'), {});
  assert.deepEqual(QL.askExtra('choice', [], 'x'), {}, 'a reason with no mark makes no quiz');
  assert.equal(QL.askExtra('choice', [1], 'y'.repeat(500)).why.length, 280);
  assert.deepEqual(QL.keepMarks([1, 3, 5], 3), [1, 3], 'a mark on a choice that was deleted goes with it');
});

function recapRec() {
  const rec = RR.start({ title: 'T', at: Date.parse('2026-12-13T15:00:00Z') });
  rec.asks.push({ id: 'q1', m: 0, kind: 'choice', prompt: 'Which?', choices: ['a', 'b', 'c'], total: 9, counts: [2, 6, 1] });
  rec.asks.push({ id: 'q2', m: 1, kind: 'choice', prompt: 'Which?', choices: ['a', 'b', 'c'], total: 8, counts: [1, 7, 0], round: 2, of: 'q1' });
  rec.joined = 9;
  rec.quiz = { done: [{ id: 'q1', correct: [2], why: 'Because b.', r1: { right: 6, total: 9 }, r2: { right: 7, total: 8 }, tables: [{ mark: 'A', pts: 8 }, { mark: 'B', pts: 5 }] }, { id: 'q3', correct: [1], why: '', r1: { right: 1, total: 2 }, tables: [{ mark: 'A', pts: 5 }, { mark: 'B', pts: 0 }] }] };
  return rec;
}

test('the Recap holds the correct answer, the reason, how many were right per round, and table letters with points', () => {
  const r = RR.recap(recapRec());
  const q = r.questions[0];
  assert.deepEqual(q.correct, [2]); assert.equal(q.why, 'Because b.');
  assert.deepEqual(q.rounds.map((x) => x.right), [6, 7]);
  assert.deepEqual(r.tables, [{ mark: 'A', pts: 13 }, { mark: 'B', pts: 5 }]);
  const md = RR.recapMarkdown(r, '2026-12-13');
  assert.match(md, /- Correct: b/); assert.match(md, /- Why: Because b\./);
  assert.match(md, /Round 1: 6 of 9 right; Round 2: 7 of 8 right/);
  assert.match(md, /## Tables\n\n- Table A: 13 points\n- Table B: 5 points/);
  // Counts and table letters only: no person, no nickname, no per-person row.
  assert.doesNotMatch(JSON.stringify(r) + md, /nick|"pid"|"name"|"by"/i);
  // The Drive run record carries it too.
  const o = RR.out(recapRec());
  assert.deepEqual(o.recap.tables, r.tables); assert.deepEqual(o.recap.questions[0].correct, [2]);
  // A room with no quiz reads as before.
  const plain = recapRec(); delete plain.quiz;
  assert.equal(RR.recap(plain).tables, undefined); assert.equal(RR.recap(plain).questions[0].correct, undefined);
  assert.doesNotMatch(RR.recapMarkdown(RR.recap(plain), 'd'), /Correct:|## Tables/);
});

test('observe folds the leader’s quiz counts into the record', () => {
  const rec = RR.start({ title: 'T', at: 1 });
  RR.observe(rec, { room: { on: true, people: [], question: null }, quiz: { done: [{ id: 'q1', correct: [1], r1: { right: 1, total: 2 } }], key: [9] } }, 2);
  assert.deepEqual(Object.keys(rec.quiz), ['done'], 'the live key is never kept in the record');
  assert.equal(JSON.stringify(rec).includes('[9]'), false);
});

test('Your page holds this person’s own answers marked right or not, the answer, the reason, and a top line; nothing of anyone else', () => {
  const rec = MP.blank('abc');
  MP.noteAnswer(rec, { id: 'q1', prompt: 'Which?', kind: 'choice', choices: CHOICES }, { choice: 1 });
  assert.equal(MP.noteQuiz(rec, 'q1', mineOf({ right: false, answer: { choice: 1 }, pts: 0, of: 1 })), true);
  assert.equal(MP.noteQuiz(rec, 'q1', mineOf({ right: false, answer: { choice: 1 }, pts: 0, of: 1 })), false, 'no change, no save');
  assert.equal(MP.noteQuiz(rec, 'nope', mineOf()), false, 'a result for a question this person has no entry for is dropped');
  MP.noteAnswer(rec, { id: 'q2', prompt: 'Next?', kind: 'choice', choices: CHOICES }, { choice: 2 });
  MP.noteQuiz(rec, 'q2', mineOf({ id: 'q2', first: 'q2', pts: 1, of: 2 }));
  let md = MP.toMarkdown(rec, '2026-12-13');
  assert.match(md, /Quiz: 1 of 2 right\./);
  assert.match(md, /### Which\?\n\n- A dot\n- The answer: A line\.\n- Why: A band is longer than it is wide\./);
  assert.match(md, /### Next\?\n\n- A line\n- Right\. The answer: A line\./);
  assert.doesNotMatch(md, /Table /, 'no table until the leader has shown standings');
  MP.noteTable(rec, 'A', 18, true);
  assert.match(MP.toMarkdown(rec, 'd'), /Quiz: 1 of 2 right\. Table A, 18 points\./);
  MP.noteTable(rec, 'A', 18, false);
  assert.doesNotMatch(MP.toMarkdown(rec, 'd'), /Table A/);
  assert.doesNotMatch(md, /wrong|nick|other|everyone else/i);
  // Without the quiz library a page reads as before.
  const keep = globalThis.QuizLib; delete globalThis.QuizLib;
  assert.doesNotMatch(MP.toMarkdown(rec, 'd'), /Quiz:|The answer:/);
  globalThis.QuizLib = keep;
});

test('no quiz script or style is loaded by Meet’s or Zoom’s pages, and the in-person pages guard each hook', () => {
  for (const p of ['addon/index.html', 'addon/stage/index.html']) assert.doesNotMatch(read(p), /quiz/i, p);
  for (const p of ['room/index.html', 'stage/index.html']) { const h = read(p); assert.match(h, /quiz-lib\.js\?v=/); assert.match(h, /quiz-view\.js\?v=/); assert.match(h, /quiz\.css\?v=/); assert.ok(h.indexOf('quiz-lib.js') < h.indexOf('quiz-view.js'), 'the library first'); }
  const open = read('assets/open-room.js');
  for (const re of [/room\.inperson && window\.QuizView\) window\.QuizView\.leaderCard/, /attendee\(\) && room\.inperson && window\.QuizView && room\.question && window\.QuizView\.phone/, /window\.QuizView && room\.inperson \? window\.QuizView\.askFields/]) assert.match(open, re);
  assert.match(read('assets/addon-stage.js'), /window\.QuizView && roomState && roomState\.inperson\) window\.QuizView\.stageMarks/);
});

test('the look: every quiz rule is scoped, nothing is red, nothing vibrates, and a mark is a word and an icon as well as an outline', () => {
  const css = read('assets/quiz.css').replace(/\/\*[\s\S]*?\*\//g, '');
  const sels = css.split('}').map((b) => b.split('{')[0].trim()).filter(Boolean);
  assert.ok(sels.length > 15);
  sels.forEach((s) => s.split(',').forEach((one) => assert.match(one.trim(), /^(\.in-room|body\[data-projector\])\s/, 'scoped: ' + one.trim())));
  assert.doesNotMatch(css, /\bred\b|crimson|#(?:[cdef][0-9a-f]){1}0000|#d[0-9a-f]0|#c00|#e00|rgb\(\s*2\d\d\s*,\s*[0-5]?\d\s*,/i);
  const js = read('assets/quiz-lib.js') + read('assets/quiz-view.js');
  assert.doesNotMatch(js, /vibrate|haptic|Audio\(|\.play\(/);
  assert.match(read('assets/quiz-view.js'), /icon\('check-circle', 'quiz-stage-icon'\)[\s\S]{0,200}'Correct'/);
  // The reason is body size or larger on the projector (body is 1.4584 u).
  assert.match(css, /\.quiz-why-stage \{[^}]*font-size: calc\(var\(--u\) \* 2\)/);
  // The answer card on a phone is a status, so a screen reader hears the result.
  assert.match(read('assets/quiz-view.js'), /setAttribute\('role', 'status'\)/);
  // Touch: a mark toggle is 48 tall.
  assert.match(css, /\.quiz-mark \{[^}]*min-height: var\(--tap, 48px\)/);
});

test('a quiz question takes the screen from table groups until the leader moves on', () => {
  assert.equal(RT.quizUp({ on: true, show: 'question', quiz: { current: true } }), true);
  assert.equal(RT.quizUp({ on: true, show: 'slides', quiz: { current: true } }), false, 'after Next the groups return');
  assert.equal(RT.quizUp({ on: true, show: 'question', quiz: { current: false } }), false, 'an ordinary question is as before');
  assert.equal(RT.quizUp({ on: true, show: 'question' }), false);
  const RL = require('../../assets/room-lib.js');
  const room = { on: true, inperson: true, show: 'question', tables: { marks: [{ mark: 'A', size: 3 }], prompt: '' }, quiz: { on: true, current: true }, question: { id: 'q1', kind: 'choice', prompt: 'P', choices: ['a', 'b'], open: true }, summary: { total: 0 } };
  globalThis.RoomTables = RT;
  const v = RL.toView(room, { addon: require('../../assets/addon-lib.js'), projector: true, you: 'x' });
  assert.notEqual(v.mode, 'tables', 'the projector shows the question, not the groups');
  assert.equal(RL.toView(Object.assign({}, room, { quiz: { on: true, current: false } }), { addon: require('../../assets/addon-lib.js'), projector: true, you: 'x' }).mode, 'tables');
  delete globalThis.RoomTables;
});
