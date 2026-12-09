import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const S = require('../../assets/survey-lib.js');

const q = (o) => Object.assign({ id: 'a', kind: 'open', prompt: 'What changed?' }, o);

test('the defaults are the generic questions from the research, in order', () => {
  const d = S.defaults();
  assert.deepEqual(d.map((x) => x.kind), ['pair', 'open', 'open']);
  assert.equal(d[0].prompt, 'How would you build an app with an AI agent?');
  assert.deepEqual(d[0].choices, ['I would not have tried', 'Only with a lot of help', 'On my own, slowly', 'On my own, with confidence']);
  assert.equal(d[1].prompt, 'What can you do now that you could not do five weeks ago?');
  assert.equal(d[2].prompt, 'If you could change one thing before the next cohort starts, what would it be?');
  d[0].choices.push('changed');
  assert.equal(S.defaults()[0].choices.length, 4, 'a copy each time');
});

test('a survey needs a title and at least one question', () => {
  assert.equal(S.checkSurvey({ title: ' ', questions: [q()] }).error, 'Enter a title');
  assert.equal(S.checkSurvey({ title: 'x'.repeat(121), questions: [q()] }).error, 'Title must be 120 characters or fewer');
  assert.equal(S.checkSurvey({ title: 'End', questions: [] }).error, 'Add a question');
  assert.equal(S.checkSurvey({ title: 'End', questions: Array.from({ length: 21 }, (_, i) => q({ id: 'q' + i })) }).error, 'A survey has at most 20 questions');
});

test('each question is checked in its own terms', () => {
  const one = (o) => S.checkSurvey({ title: 'End', questions: [q(o)] }).error;
  assert.equal(one({ prompt: '' }), 'Question 1: enter the question');
  assert.equal(one({ prompt: 'x'.repeat(301) }), 'Question 1: the question must be 300 characters or fewer');
  assert.equal(one({ kind: 'choice', choices: ['Only'] }), 'Question 1: give at least two choices');
  assert.equal(one({ kind: 'pair', choices: ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I'] }), 'Question 1: give at most eight choices');
  assert.equal(one({ kind: 'choice', choices: ['A', 'A'] }), 'Question 1: give each choice once');
  assert.equal(one({ kind: 'choice', choices: ['A', 'x'.repeat(121)] }), 'Question 1: each choice must be 120 characters or fewer');
  assert.equal(one({ kind: 'nonsense' }), 'Question 1: choose a kind');
});

test('a checked survey is cleaned: trimmed, empty choices dropped, ids kept or made', () => {
  const r = S.checkSurvey({
    title: '  How it went ',
    questions: [
      { id: 'then-now', kind: 'pair', prompt: ' Then? ', choices: [' A ', '', 'B'], more: 'ignored' },
      { kind: 'choice', prompt: 'Which?', choices: ['X', 'Y'], more: '  What happened? ' },
      { id: 'BAD ID', kind: 'open', prompt: 'Why?', choices: ['no'] },
      { id: 'then-now', kind: 'choice', prompt: 'Again?', choices: ['X', 'Y'], more: ' ' }
    ]
  });
  assert.equal(r.error, undefined);
  assert.equal(r.row.title, 'How it went');
  assert.deepEqual(r.row.questions[0], { id: 'then-now', kind: 'pair', prompt: 'Then?', choices: ['A', 'B'] });
  assert.deepEqual(r.row.questions[1], { id: 'q2', kind: 'choice', prompt: 'Which?', choices: ['X', 'Y'], more: 'What happened?' });
  assert.deepEqual(r.row.questions[2], { id: 'q3', kind: 'open', prompt: 'Why?' });
  assert.equal(r.row.questions[3].id, 'q4');
  assert.equal('more' in r.row.questions[3], false);
});

const QS = [
  { id: 'tn', kind: 'pair', prompt: 'Then and now?', choices: ['Low', 'Mid', 'High'] },
  { id: 'cd', kind: 'open', prompt: 'What can you do?' },
  { id: 'tl', kind: 'choice', prompt: 'Which tool?', choices: ['Slides', 'Board'], more: 'What happened?' },
  { id: 'pl', kind: 'choice', prompt: 'Pace?', choices: ['Slow', 'Fast'] }
];

test('answers keep only what fits the questions, and need at least one', () => {
  assert.equal(S.checkAnswers(QS, {}).error, 'Answer at least one question');
  assert.equal(S.checkAnswers(QS, { cd: { text: '   ' } }).error, 'Answer at least one question');
  const r = S.checkAnswers(QS, {
    tn: { before: 'Low', now: 'High' },
    cd: { text: '  Ship it. ' },
    tl: { pick: 'Board', more: ' It froze. ' },
    pl: { pick: 'Slow', more: 'no box for this' },
    zz: { text: 'not a question' }
  });
  assert.deepEqual(r.answers, {
    tn: { before: 'Low', now: 'High' },
    cd: { text: 'Ship it.' },
    tl: { pick: 'Board', more: 'It froze.' },
    pl: { pick: 'Slow' }
  });
  assert.equal(S.checkAnswers(QS, { tl: { pick: 'Sheets' } }).error, 'Question 3: pick one of its choices');
  assert.equal(S.checkAnswers(QS, { tn: { now: 'Top' } }).error, 'Question 1: pick one of its choices');
  assert.deepEqual(S.checkAnswers(QS, { tl: { more: 'Said more without a pick' }, cd: { text: 'Yes' } }).answers, { cd: { text: 'Yes' } });
  assert.equal(S.checkAnswers(QS, { cd: { text: 'x'.repeat(4001) } }).error, 'Question 2: answers must be 4000 characters or fewer');
});

test('results are counts and words, never a percentage', () => {
  const rows = [
    { answers: { tn: { before: 'Low', now: 'High' }, tl: { pick: 'Board', more: 'It froze.' } }, follow_up: false, name: null },
    { answers: { tn: { before: 'Low', now: 'Mid' }, cd: { text: 'Read a diff.' } }, follow_up: true, name: 'Bea' },
    { answers: { tl: { pick: 'Board' }, cd: { text: 'Ship.' } }, follow_up: false, name: null }
  ];
  const t = S.tally(QS, rows);
  assert.deepEqual(t[0].before, [{ choice: 'Low', n: 2 }, { choice: 'Mid', n: 0 }, { choice: 'High', n: 0 }]);
  assert.deepEqual(t[0].now, [{ choice: 'Low', n: 0 }, { choice: 'Mid', n: 1 }, { choice: 'High', n: 1 }]);
  assert.equal(t[0].answered, 2);
  assert.deepEqual(t[1].words, [{ text: 'Read a diff.', name: 'Bea' }, { text: 'Ship.', name: null }]);
  assert.deepEqual(t[2].counts, [{ choice: 'Slides', n: 0 }, { choice: 'Board', n: 2 }]);
  assert.deepEqual(t[2].words, [{ text: 'It froze.', name: null }]);
  assert.equal(t[3].answered, 0);
  assert.doesNotMatch(JSON.stringify(t), /%/);
});

test('a survey is a draft, open, or closed', () => {
  const now = new Date('2026-12-10T12:00:00Z');
  assert.equal(S.state({ sent_at: null }, now), 'draft');
  assert.equal(S.state({ sent_at: '2026-12-09T00:00:00Z', closes_at: '2026-12-16T00:00:00Z' }, now), 'open');
  assert.equal(S.state({ sent_at: '2026-12-01T00:00:00Z', closes_at: '2026-12-08T00:00:00Z' }, now), 'closed');
  assert.equal(S.answeredLine({ answered: 3, members: 5 }), '3 of 5 answered');
  assert.equal(S.answeredLine({ answered: 1, members: 1 }), '1 of 1 answered');
});
