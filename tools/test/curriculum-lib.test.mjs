import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const K = require('../../assets/curriculum-lib.js');
const S = require('../../assets/show-lib.js');
const C = require('../../assets/cohort-lib.js');
const L = require('../../assets/live-lib.js');
const B = require('../../assets/board-lib.js');
globalThis.BoardLib = B;

const agenda = C.agenda(75);
const weeks = ['prep', 1, 2, 3, 4, 5];

test('sessions map to the plan’s weeks, and a sixth session has none', () => {
  assert.equal(K.weekOf(0), 'prep');
  assert.equal(K.weekOf(1), 1);
  assert.equal(K.weekOf(5), 5);
  assert.equal(K.weekOf(6), null);
});

test('every week’s run of show passes the class builder’s own check', () => {
  for (const w of weeks) {
    const show = K.weekShow(w, agenda, L.TURN, S);
    assert.ok(show && show.length === agenda.length, 'week ' + w);
    for (const s of show) assert.equal(S.problem(s), null, 'week ' + w + ': ' + s.title);
    assert.equal(S.total(show), 75, 'week ' + w + ' fits the session');
  }
});

test('each week puts what to show and what to watch for in Try each app, and its question in Your questions', () => {
  for (const w of weeks) {
    const show = K.weekShow(w, agenda, L.TURN, S);
    assert.deepEqual(show.map(s => s.title), ['Your plans from last week', 'One lesson from the method', 'Try each app', 'Plan your next week', 'Your questions'], 'week ' + w + ' is the five-part hour');
    assert.deepEqual(show.map(s => s.kind), ['talk', 'talk', 'presenter', 'reflection', 'question']);
    const apps = show.find(s => s.title === 'Try each app');
    assert.equal(apps.config.prompt, K.WEEKS[w].room);
    if (K.WEEKS[w].watch) assert.equal(apps.note, K.WEEKS[w].watch); else assert.equal(apps.note, undefined);
    assert.ok(!show.some(s => s.kind === 'design' || s.kind === 'rooms'), 'no board and no rooms of the old hour');
    const q = show.find(s => s.kind === 'question');
    assert.equal(q.config.prompt, K.WEEKS[w].questions[0].prompt);
    assert.equal(show.find(s => s.kind === 'reflection').config.prompt, 'What will you try, what will you change, and how will you know it worked?');
  }
});

test('a shorter session still fits, with the same five parts', () => {
  const short = C.agenda(60);
  const show = K.weekShow(2, short, L.TURN, S);
  assert.equal(S.total(show), 60);
  assert.deepEqual(show.map(s => s.minutes), [6, 8, 30, 10, 6]);
  assert.ok(!show.some(s => s.kind === 'break'));
  for (const s of show) assert.equal(S.problem(s), null);
});

test('every prepared question fits the bank’s rules, and bad ones are refused', () => {
  for (const w of weeks) for (const q of K.WEEKS[w].questions) assert.ok(K.bankQuestion(q), 'week ' + w + ': ' + q.prompt);
  assert.equal(K.bankQuestion({ kind: 'multi', prompt: 'One choice', choices: ['only'] }), null);
  assert.equal(K.bankQuestion({ kind: 'short', prompt: 'x', choices: ['a', 'b'] }), null);
  assert.equal(K.bankQuestion({ kind: 'scale', prompt: 'x', points: 2 }), null);
  assert.equal(K.bankQuestion({ kind: 'essay', prompt: 'x' }), null);
  assert.equal(K.bankQuestion({ kind: 'short', prompt: '   ' }), null);
});

test('a published plan wins when it fits, in any of its shapes', () => {
  const scenes = [{ kind: 'talk', title: 'Arrive', minutes: 10, body: 'Hello.', config: {} }, { kind: 'question', title: 'Check', minutes: 5, config: { prompt: 'Why?', kind: 'short' }, note: 'Watch for silence.' }];
  const qs = [{ kind: 'words', prompt: 'One word for today?' }];
  for (const data of [{ weeks: [{ week: 1, scenes, questions: qs }] }, { weeks: { 1: { scenes, questions: qs } } }, { 1: scenes }]) {
    const got = K.plan(1, agenda, L.TURN, S, data);
    assert.equal(got.from, 'published');
    assert.equal(got.scenes.length, 2);
    assert.equal(got.scenes[1].note, 'Watch for silence.');
  }
  assert.deepEqual(K.plan(1, agenda, L.TURN, S, { weeks: { 1: { scenes, questions: qs } } }).questions.map(q => q.prompt), ['One word for today?']);
});

test('a published week that does not fit falls back to the defaults', () => {
  const bad = { weeks: { 2: [{ kind: 'board', title: 'Old name', minutes: 5 }] } };
  const got = K.plan(2, agenda, L.TURN, S, bad);
  assert.equal(got.from, 'defaults');
  assert.equal(got.scenes.find(s => s.kind === 'presenter').config.prompt, K.WEEKS[2].room);
  assert.equal(K.plan(7, agenda, L.TURN, S, null), null);
});

test('making the sessions again adds no second copy of a question', () => {
  const wanted = K.defaultQuestions(1);
  assert.equal(K.newQuestions(wanted, []).length, wanted.length);
  assert.equal(K.newQuestions(wanted, [{ kind: 'short', prompt: '  what questions do you still HAVE? ' }]).length, wanted.length - 1);
  assert.equal(K.newQuestions(wanted.concat(wanted), []).length, wanted.length);
});

test('the page’s sentences say what was planned', () => {
  assert.equal(K.summary({ weeks: 5, scenes: 35, questions: 9, errors: [] }), '5 weeks have the course’s run of show, ready to change, and 9 prepared questions are in your question bank.');
  assert.equal(K.summary({ weeks: 1, scenes: 7, questions: 0, errors: [] }), 'One week has the course’s run of show, ready to change.');
  assert.equal(K.summary({ weeks: 0, scenes: 0, questions: 0, errors: [] }), '');
  assert.match(K.summary({ weeks: 0, scenes: 0, questions: 0, errors: ['week 2: refused'] }), /^Not every week could be planned: week 2: refused\.$/);
  assert.equal(K.startLabel(3), 'Start from the course’s plan for week 3');
});

test('Problem tests lays the student’s problem, Ben’s tests, and the conversations, every word inside its frame', () => {
  assert.equal(B.template('hum'), null, 'the hum sort is retired');
  const t = B.template('problem-tests');
  assert.equal(t.frames.length, 12);
  assert.equal(t.frames[0].title, 'My problem');
  assert.equal(t.frames[11].title, 'What the conversations showed');
  for (const f of t.frames.slice(1, 11)) assert.match(f.title, /\?$/, 'each test is a plain question');
  // It never asks anyone to sort Ben's published examples.
  assert.ok(!/sort/i.test(JSON.stringify(t)));
  const els = B.templateElements('problem-tests', 0);
  assert.equal(els.length, 36);
  assert.equal(new Set(els.map(e => e.id)).size, 36, 'ids never collide');
  const rects = els.filter(e => e.type === 'rectangle');
  assert.equal(new Set(rects.map(r => r.y)).size, 3, 'four frames to a row');
  for (const e of els.filter(e => e.type === 'text')) {
    const frame = rects.find(r => e.x >= r.x && e.x < r.x + r.width && e.y >= r.y && e.y < r.y + r.height);
    assert.ok(frame && e.y + e.height <= frame.y + frame.height, e.text.slice(0, 20));
    assert.ok(e.x + e.width <= frame.x + frame.width, e.text.slice(0, 20));
  }
});

test('week 1 asks how sure the student is that others have their problem, and never says hum', () => {
  const qs = K.WEEKS[1].questions;
  assert.ok(qs.some(q => q.kind === 'scale' && /someone besides you has this problem/.test(q.prompt)));
  for (const q of qs.concat(K.WEEKS.prep.questions)) assert.ok(K.bankQuestion(q), q.prompt);
  assert.ok(!/hum/i.test(JSON.stringify([K.WEEKS.prep, K.WEEKS[1]])), 'no hum instruction');
});

test('the fallback is the published plan: same board, rooms, note, and questions for every week', () => {
  const published = JSON.parse(readFileSync(new URL('./fixtures-runs-of-show-main.json', import.meta.url), 'utf8'));
  for (const w of published.weeks) {
    const key = w.week === 0 ? 'prep' : String(w.week);
    const mine = K.WEEKS[key];
    assert.ok(mine, 'week ' + key);
    const design = w.scenes.find(s => s.kind === 'design');
    const rooms = w.scenes.find(s => s.kind === 'rooms') || w.scenes.find(s => s.kind === 'presenter');
    assert.equal(mine.template, design ? design.config.template : 'questions', 'week ' + key + ' board');
    assert.equal(mine.room, rooms.config.prompt, 'week ' + key + ' room');
    assert.equal(mine.watch, rooms.note || '', 'week ' + key + ' note');
    assert.deepEqual(mine.questions.map(q => q.prompt), (w.questions || []).map(q => q.prompt), 'week ' + key + ' questions');
    const got = K.fromPublished(published, w.week, S);
    assert.ok(got && got.scenes.length, 'week ' + key + ' passes the hub’s own scene rules');
  }
});

// MEASURES (function): a cohort with hour-long sessions gets the hour's plan, with no groups for a small one
// IF RED (2): hold the merge; a leader's session would run long
// SEEN RED: assets/curriculum-lib.js: `entry.lengths[String(minutes)] : null` -> `null : null`
test('a week carries a plan for each session length, and an hour-long cohort gets the hour', () => {
  const published = JSON.parse(readFileSync(new URL('./fixtures-runs-of-show-main.json', import.meta.url), 'utf8'));
  const hour = K.fromPublished(published, K.weekOf(0), S, 60);
  assert.ok(K.fromPublished(published, 'prep', S), 'the prep session is found by the key the seed asks with');
  assert.ok(hour, 'the prep session has a 60-minute plan that passes the hub’s own scene rules');
  assert.equal(hour.scenes.reduce((n, s) => n + s.minutes, 0), 60);
  assert.equal(hour.scenes.some(s => s.kind === 'rooms'), false, 'no groups below eight learners');
  const full = K.fromPublished(published, 0, S, 75);
  assert.equal(full.scenes.reduce((n, s) => n + s.minutes, 0), 75, 'a length with no plan of its own keeps the main one');
});
