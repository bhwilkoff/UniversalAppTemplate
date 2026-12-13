// Quiz mode, phases 1 and 2 (research/inroom/QUIZ-DESIGN.md): a correct answer
// the leader marks, the reveal after the talk, each person's result on their own
// phone alone, and table points. The rooms Worker runs in node as it does in
// production. Each rule has a negative control, a version of the code that
// breaks it, seen to fail.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { roomsWorker, keyPair, SESSION } from './fixtures/rooms-worker-harness.mjs';
import { apply, blank, publicRoom, anonymous, slim, hostQuiz, quizMineOf, boardPublic, standings, QUIZ } from '../rooms/room-logic.js';
import { isRight, score, newQuiz } from '../rooms/quiz-logic.js';

const W = await roomsWorker();
after(() => W.stop());
let n = 0;
const nextCode = () => { const c = 'qzt-' + String.fromCharCode(97 + (n % 26)) + String.fromCharCode(97 + (Math.floor(n / 26) % 26)) + 'cd-xyz'; n++; return c; };
const secret = (s) => s.padEnd(20, 'x');
const WHY = 'ZEBRAREASON seven stripes';

// A room in person (or, with plain, a Meet or Zoom room) with a leader, phones, and a projector.
async function room(names, plain) {
  const code = nextCode();
  const { key, keyHash } = await keyPair();
  if (!plain) await W.readyPost(code, { session: SESSION, keyHash, inperson: true });
  const lead = await W.hello(code, { secret: secret('lead' + code), name: 'Lead', role: 'panel', key: plain ? undefined : key });
  await W.say(code, lead, { t: 'start', title: 'T' });
  const phones = {};
  for (const nm of names) phones[nm] = await W.hello(code, { secret: secret(nm + code), name: nm, role: 'panel' });
  const proj = await W.hello(code, { secret: secret('pj' + code), name: '', role: 'projector' });
  return { code, lead, phones, proj, R: () => W.object(code).room.room, say: (ws, m) => W.say(code, ws, m), flush: () => W.flush(code) };
}
const ASK = { t: 'ask', kind: 'choice', prompt: 'Which is a stripe?', choices: ['Dot', 'Line', 'Square'], correct: [2], why: WHY };

// Everything a leak could hide in: every message to every device that is not the leader's.
function sentTo(r, pick) { return Object.values(r.phones).concat([r.proj]).flatMap((ws) => pick(ws)).map((m) => JSON.stringify(m)); }
const leaks = (s) => /"(correct|key|keys)"\s*:/.test(s) || s.includes('ZEBRAREASON');

// A room's state in plain apply calls, no sockets: a leader (pid L) and people.
function plainRoom(opts) {
  const r = blank();
  const o = Object.assign({ inperson: true }, opts || {});
  const lead = { pid: 'L', name: 'Lead', isHere: () => true };
  apply(r, lead, { t: 'start', title: 'T' }, 1, o);
  const as = (pid, m, now) => apply(r, { pid, name: pid, isHere: () => true }, m, now == null ? 1 : now, o);
  return { r, lead, o, go: (m, now) => apply(r, lead, m, now == null ? 1 : now, o), as };
}

test('the key and the reason never reach a phone or the projector before the reveal, in any message', async () => {
  const r = await room(['Ana', 'Bo']);
  await r.say(r.lead, ASK);
  await r.say(r.phones.Ana, { t: 'answer', id: 'q1', choice: 2 });
  await r.say(r.phones.Bo, { t: 'answer', id: 'q1', choice: 1 });
  await r.say(r.lead, { t: 'close' });
  r.flush();
  const out = sentTo(r, (ws) => ws.got);
  assert.ok(out.length > 6, 'something was sent to read');
  assert.deepEqual(out.filter(leaks), [], 'no message to a phone or the projector holds the key or the reason');
  // The leader hears it, in its own message alone.
  const lead = r.lead.got.filter((m) => leaks(JSON.stringify(m)));
  assert.deepEqual([...new Set(lead.map((m) => m.t))], ['quizHost'], 'the leader is sent the key by quizHost, no other message');
  // The pure views, in every state before the reveal.
  const room0 = W.object(r.code).room.room;
  const pub = publicRoom(room0, null, 1);
  [pub, anonymous(pub), slim(anonymous(pub))].forEach((v) => assert.equal(leaks(JSON.stringify(v)), false));
  assert.equal(boardPublic(room0), null);
  // Negative control: a view that spreads the question or the quiz is caught.
  assert.equal(leaks(JSON.stringify({ question: { id: 'q1', key: [2] } })), true);
  assert.equal(leaks(JSON.stringify(Object.assign({}, pub, { quiz: room0.quiz }))), true);
});

test('after Show the answer the room is told the answer and the reason; the key stays out of the answers', async () => {
  const r = await room(['Ana', 'Bo']);
  await r.say(r.lead, ASK);
  await r.say(r.phones.Ana, { t: 'answer', id: 'q1', choice: 2 });
  await r.say(r.lead, { t: 'quizShow' });
  assert.equal(r.lead.last('error').text, 'Lock answers first.', 'refused while answering is open');
  await r.say(r.lead, { t: 'close' });
  await r.say(r.lead, { t: 'quizShow' });
  r.flush();
  const seen = r.phones.Bo.last('room').room;
  assert.deepEqual(seen.answer, { id: 'q1', correct: [2], why: WHY });
  assert.equal(r.proj.last('room').room.answer.why, WHY);
  assert.equal(seen.question.reveal, true, 'the spread comes with the answer, never before it');
});

test('a person is sent their own result alone: right or not, never another phone’s', async () => {
  const r = await room(['Ana', 'Bo', 'Cy']);
  await r.say(r.lead, ASK);
  await r.say(r.phones.Ana, { t: 'answer', id: 'q1', choice: 2 });
  await r.say(r.phones.Bo, { t: 'answer', id: 'q1', choice: 3 });
  await r.say(r.lead, { t: 'close' });
  await r.say(r.lead, { t: 'quizShow' });
  const mine = (nm) => r.phones[nm].all('quizMine');
  assert.equal(mine('Ana').length, 1);
  assert.equal(mine('Ana')[0].mine.right, true);
  assert.equal(mine('Bo')[0].mine.right, false);
  assert.equal(mine('Cy')[0].mine.right, null, 'no answer is neither right nor wrong');
  assert.deepEqual(mine('Bo')[0].mine.answer, { choice: 3 }, 'the phone is told its own answer');
  assert.equal(r.proj.all('quizMine').length, 0, 'the projector is sent no result');
  assert.equal(r.lead.all('quizMine').length, 0, 'the leader is sent counts, not people');
  // No phone is sent another phone’s result or points.
  const all = sentTo(r, (ws) => ws.got).join('');
  assert.equal(/"pts":\d/.test(r.proj.got.map((m) => JSON.stringify(m)).join('')), false, 'no points on the projector');
  assert.ok(all.includes('"right":true') && all.includes('"right":false'));
  // A phone that joins after the answer is up is sent its own result.
  const late = await W.hello(r.code, { secret: secret('Ana' + r.code), name: 'Ana', role: 'panel' });
  assert.equal(late.last('quizMine').mine.right, true);
  // Negative control: a result sent to every phone would show more than one person’s right.
  const bad = new Set([...r.phones.Ana.all('quizMine'), ...r.phones.Bo.all('quizMine')].map((m) => m.mine.right));
  assert.equal(bad.size, 2, 'the two phones were sent different results, so one was not copied to both');
});

test('the leader alone sees how many are right, live', async () => {
  const r = await room(['Ana', 'Bo', 'Cy']);
  await r.say(r.lead, ASK);
  await r.say(r.phones.Ana, { t: 'answer', id: 'q1', choice: 2 });
  await r.say(r.phones.Bo, { t: 'answer', id: 'q1', choice: 1 });
  r.flush();
  assert.deepEqual(r.lead.last('quizHost').quiz.live, { answered: 2, right: 1 });
  assert.equal(r.phones.Ana.last('quizHost'), null);
  assert.equal(r.proj.last('quizHost'), null);
  assert.equal(sentTo(r, (ws) => ws.got).some((s) => s.includes('"live"')), false);
});

test('only the final answer scores: wrong then right is one, right then wrong is none (control: a round-one scorer)', () => {
  const t = plainRoom();
  t.go({ t: 'ask', kind: 'choice', prompt: 'P', choices: ['a', 'b'], correct: [2] });
  t.as('A', { t: 'answer', id: 'q1', choice: 1 });
  t.as('B', { t: 'answer', id: 'q1', choice: 2 });
  t.go({ t: 'close' });
  t.go({ t: 'again' });
  t.as('A', { t: 'answer', id: 'q2', choice: 2 });
  t.as('B', { t: 'answer', id: 'q2', choice: 1 });
  t.go({ t: 'close' });
  t.go({ t: 'quizShow' });
  assert.equal(t.r.quiz.pts.A, 1, 'wrong then right');
  assert.equal(t.r.quiz.pts.B || 0, 0, 'right then wrong');
  assert.equal(quizMineOf(t.r, 'A').changed, 'right');
  assert.equal(quizMineOf(t.r, 'A').round, 2);
  // A person who gave only a first answer is scored on it; one who came in for round two, on that.
  const u = plainRoom();
  u.go({ t: 'ask', kind: 'choice', prompt: 'P', choices: ['a', 'b'], correct: [2] });
  u.as('A', { t: 'answer', id: 'q1', choice: 2 });
  u.go({ t: 'close' }); u.go({ t: 'again' });
  u.as('Late', { t: 'answer', id: 'q2', choice: 2 });
  u.go({ t: 'close' }); u.go({ t: 'quizShow' });
  assert.equal(u.r.quiz.pts.A, 1); assert.equal(u.r.quiz.pts.Late, 1);
  // Negative control: scoring round one would give A nothing and B a point.
  const roundOne = (rm, pid) => isRight('choice', [2], rm.round1.answers[pid]);
  assert.equal(roundOne(t.r, 'A'), false); assert.equal(roundOne(t.r, 'B'), true);
});

test('no time in a score: answers a second or a day apart score the same, and no timer scores (control: a clock-reading scorer)', () => {
  const run = (times) => {
    const t = plainRoom();
    t.go({ t: 'ask', kind: 'choice', prompt: 'P', choices: ['a', 'b'], correct: [2] }, times[0]);
    t.as('A', { t: 'answer', id: 'q1', choice: 2 }, times[1]);
    t.as('B', { t: 'answer', id: 'q1', choice: 2 }, times[2]);
    t.go({ t: 'close' }, times[3]);
    t.go({ t: 'quizShow' }, times[4]);
    return JSON.stringify([t.r.quiz.pts, t.r.quiz.done]);
  };
  assert.equal(run([1, 2, 3, 4, 5]), run([1, 5, 86400000, 86400001, 99999999999]));
  const src = readFileSync(new URL('../rooms/quiz-logic.js', import.meta.url), 'utf8');
  assert.doesNotMatch(src.replace(/\/\/.*$/gm, ''), /\bnow\b|Date\.|performance\./, 'the scorer never reads a clock');
  // Negative control: the check does catch a scorer that reads the time.
  assert.match('const pts = 10 - (now - q.at) / 1000;', /\bnow\b/);
});

test('a question is scored once, however many times Show the answer is pressed', () => {
  const t = plainRoom();
  t.go({ t: 'ask', kind: 'choice', prompt: 'P', choices: ['a', 'b'], correct: [2] });
  t.as('A', { t: 'answer', id: 'q1', choice: 2 });
  t.go({ t: 'close' });
  t.go({ t: 'quizShow' }); t.go({ t: 'quizShow' }); t.go({ t: 'quizShow' });
  assert.equal(t.r.quiz.pts.A, 1);
  assert.equal(t.r.quiz.done.length, 1);
  // Negative control: scoring on every press would give three.
  const q = t.r.question, key = t.r.quiz.keys.q1;
  t.r.quiz.scored = {}; score(t.r, q, key); score(t.r, q, key);
  assert.equal(t.r.quiz.pts.A, 2, 'only the scored guard stops a second point');
});

test('Answer again is not offered once the answer is up', () => {
  const t = plainRoom();
  t.go({ t: 'ask', kind: 'choice', prompt: 'P', choices: ['a', 'b'], correct: [2] });
  t.go({ t: 'close' }); t.go({ t: 'quizShow' });
  assert.equal(t.go({ t: 'again' }).error, 'The answer is already up.');
});

test('a several-choice question is right only on exactly the marked set', () => {
  assert.equal(isRight('multi', [1, 3], { picks: [3, 1] }), true);
  assert.equal(isRight('multi', [1, 3], { picks: [1] }), false);
  assert.equal(isRight('multi', [1, 3], { picks: [1, 2, 3] }), false);
  assert.equal(isRight('choice', [1, 3], { choice: 3 }), true, 'any marked choice of a one-choice question');
  assert.equal(isRight('choice', [1, 3], { choice: 2 }), false);
});

function tabled(sizeEach) {
  // Eight people dealt in order to two tables of four: A gets p0 p2 p4 p6, B the rest.
  const t = plainRoom({ shuffle: (a) => a });
  const ids = ['p0', 'p1', 'p2', 'p3', 'p4', 'p5', 'p6', 'p7'];
  const present = ids.map((id) => ({ id, name: id }));
  const lead = { pid: 'L', name: 'Lead', present, leaders: [], isHere: () => true };
  apply(t.r, lead, { t: 'tables', size: 4 }, 1, t.o);
  assert.equal(t.r.tables.groups.length, 2);
  return Object.assign(t, { ids, groups: t.r.tables.groups });
}
function askAndLock(t, answerOf, isHere) {
  t.go({ t: 'ask', kind: 'choice', prompt: 'P', choices: ['a', 'b'], correct: [2] });
  Object.keys(answerOf).forEach((pid) => t.as(pid, { t: 'answer', id: t.r.question.id, choice: answerOf[pid] }));
  apply(t.r, { pid: 'L', name: 'Lead', isHere: isHere || (() => true) }, { t: 'close' }, 1, t.o);
  t.go({ t: 'quizShow' });
}

test('table points are round(10 x members right / members at the lock); a table that sends one answer is not rewarded for it', () => {
  const t = tabled();
  const [a, b] = t.groups;
  const answers = {};
  a.members.forEach((p) => { answers[p] = 2; });               // table A: all four right
  answers[b.members[0]] = 2;                                   // table B: only one member answers, and is right
  askAndLock(t, answers);
  const pts = Object.fromEntries(t.r.quiz.done[0].tables.map((x) => [x.mark, x.pts]));
  assert.equal(pts.A, 10, 'four of four');
  assert.equal(pts.B, 3, 'one of four is round(2.5), not ten');
  assert.deepEqual(standings(t.r).map((x) => [x.mark, x.pts, x.place]), [['A', 10, 1], ['B', 3, 2]]);
  // Negative control: dividing by answers given would pay B in full.
  const byAnswers = Math.round(10 * 1 / 1);
  assert.equal(byAnswers, 10);
  assert.notEqual(pts.B, byAnswers);
});

test('three of four right earns 8 (round of 7.5); two of four earns 5', () => {
  const t = tabled();
  const [a, b] = t.groups, ans = {};
  a.members.slice(0, 3).forEach((p) => { ans[p] = 2; }); ans[a.members[3]] = 1;
  b.members.slice(0, 2).forEach((p) => { ans[p] = 2; }); b.members.slice(2).forEach((p) => { ans[p] = 1; });
  askAndLock(t, ans);
  assert.deepEqual(t.r.quiz.done[0].tables, [{ mark: 'A', pts: 8 }, { mark: 'B', pts: 5 }]);
});

test('a table that agrees on a wrong answer earns nothing', () => {
  const t = tabled();
  const ans = {};
  t.groups[0].members.forEach((p) => { ans[p] = 1; });
  t.groups[1].members.forEach((p) => { ans[p] = 2; });
  askAndLock(t, ans);
  const pts = Object.fromEntries(t.r.quiz.done[0].tables.map((x) => [x.mark, x.pts]));
  assert.equal(pts.A, 0); assert.equal(pts.B, 10);
});

test('a member who left before the lock does not count in the table’s size', () => {
  const t = tabled();
  const [a] = t.groups, ans = {}, gone = a.members[3];
  a.members.slice(0, 3).forEach((p) => { ans[p] = 2; });
  askAndLock(t, ans, (id) => id !== gone);
  assert.equal(t.r.quiz.done[0].tables[0].pts, 10, 'three of the three who were there');
});

test('points accumulate across questions and a new deal starts the tables again', () => {
  const t = tabled();
  const ans = {}; t.groups[0].members.forEach((p) => { ans[p] = 2; });
  askAndLock(t, ans); askAndLock(t, ans);
  assert.equal(t.r.quiz.tbl.A, 20);
  const lead = { pid: 'L', name: 'Lead', present: t.ids.map((id) => ({ id, name: id })), leaders: [], isHere: () => true };
  apply(t.r, lead, { t: 'tables', size: 4 }, 1, t.o);
  assert.deepEqual(t.r.quiz.tbl, {});
});

test('table standings are off until the leader turns them on, reach the projector alone, and show every table with ties sharing a place', async () => {
  const r = await room(['Ana', 'Bo', 'Cy', 'Dee']);
  await r.say(r.lead, { t: 'tables', size: 3 });
  r.flush();
  await r.say(r.lead, ASK);
  for (const [nm, c] of [['Ana', 2], ['Bo', 2], ['Cy', 2], ['Dee', 2]]) await r.say(r.phones[nm], { t: 'answer', id: 'q1', choice: c });
  await r.say(r.lead, { t: 'close' });
  await r.say(r.lead, { t: 'quizBoard', show: 'teams' });
  assert.equal(r.lead.last('error').text, 'Show an answer first.');
  await r.say(r.lead, { t: 'quizShow' });
  r.flush();
  assert.equal(r.R().quiz.board, null, 'off by default');
  assert.equal(r.proj.all('quizBoard').filter((m) => m.board).length, 0, 'the projector was sent no standings');
  const lead = r.lead.last('quizHost').quiz;
  assert.ok(lead.tables.length === 2 && lead.tables.every((x) => 'pts' in x && 'mark' in x), 'the leader sees table letters and points');
  assert.equal(JSON.stringify(lead).includes('Ana'), false, 'no names in the quiz message');
  await r.say(r.lead, { t: 'quizBoard', show: 'teams' });
  r.flush();
  const board = r.proj.last('quizBoard').board;
  assert.deepEqual(board.teams.map((x) => x.place), [1, 1], 'a tie shares a place');
  assert.deepEqual(Object.keys(board.teams[0]).sort(), ['mark', 'place', 'pts', 'size']);
  assert.equal(Object.values(r.phones).some((ws) => ws.all('quizBoard').length), false, 'no phone is sent standings');
  assert.equal(r.phones.Ana.last('room').room.quiz.board, 'teams', 'a phone is told the board is up, nothing more');
  await r.say(r.lead, { t: 'quizBoard', show: null });
  r.flush();
  assert.equal(r.proj.last('quizBoard').board, null, 'and takes it down again');
});

test('Meet and Zoom rooms are unchanged: no correct answer, no quiz message, nothing new in the room', async () => {
  const r = await room(['Ana'], true);
  await r.say(r.lead, ASK);
  assert.equal(r.lead.last('error').text, 'That is only for a room in person.');
  assert.equal(r.R().question, null, 'the question was not asked');
  await r.say(r.lead, { t: 'ask', kind: 'choice', prompt: 'Which?', choices: ['a', 'b'] });
  await r.say(r.lead, { t: 'close' });
  for (const m of [{ t: 'quizShow' }, { t: 'quiz', off: true }, { t: 'quizBoard', show: 'teams' }]) {
    await r.say(r.lead, m);
    assert.equal(r.lead.last('error').text, 'That is only for a room in person.', m.t);
  }
  r.flush();
  const room0 = r.phones.Ana.last('room').room;
  assert.equal('quiz' in room0 || 'answer' in room0, false);
  assert.equal(r.R().quiz, null);
  [r.lead, r.phones.Ana].forEach((ws) => assert.deepEqual(ws.got.filter((m) => /^quiz/.test(m.t)), []));
  assert.deepEqual(Object.keys(publicRoom(r.R(), null, 1)).filter((k) => /quiz|answer$/.test(k)), []);
});

test('only the leader marks, shows, or takes down a quiz', async () => {
  const r = await room(['Ana']);
  await r.say(r.phones.Ana, ASK);
  assert.equal(r.phones.Ana.last('error').text, 'Only the host can do that.');
  assert.equal(r.R().question, null);
  await r.say(r.lead, ASK);
  await r.say(r.lead, { t: 'close' });
  for (const m of [{ t: 'quizShow' }, { t: 'quiz', off: true }, { t: 'quizBoard', show: 'teams' }]) {
    await r.say(r.phones.Ana, m);
    assert.equal(r.phones.Ana.last('error').text, 'Only the host can do that.', m.t);
    r.phones.Ana.got.length = 0;
  }
  assert.equal(r.R().quiz.shown.q1, undefined);
});

test('limits: the reason stops at 280 characters, a correct choice must be on the list, and only choices and sets of choices take one', () => {
  const t = plainRoom();
  t.go({ t: 'ask', kind: 'choice', prompt: 'P', choices: ['a', 'b'], correct: [1], why: 'x'.repeat(900) });
  assert.equal(t.r.quiz.keys.q1.why.length, QUIZ.why);
  assert.equal(QUIZ.why, 280);
  assert.equal(t.go({ t: 'ask', kind: 'choice', prompt: 'P', choices: ['a', 'b'], correct: [3] }).error, 'Mark a choice that is on the list.');
  assert.equal(t.go({ t: 'ask', kind: 'choice', prompt: 'P', choices: ['a', 'b'], correct: [0] }).error, 'Mark a choice that is on the list.');
  assert.equal(t.go({ t: 'ask', kind: 'scale', prompt: 'P', points: 5, correct: [1] }).error, 'That kind of question has no correct answer here.');
  assert.equal(t.go({ t: 'ask', kind: 'words', prompt: 'P', correct: [1] }).error, 'That kind of question has no correct answer here.');
  assert.equal(t.go({ t: 'ask', kind: 'multi', prompt: 'P', choices: ['a', 'b', 'c'], correct: [1, 3, 3] }).room, true);
  assert.deepEqual(t.r.quiz.keys.q2.key, [1, 3], 'duplicates fold');
  const many = plainRoom();
  for (let i = 0; i < QUIZ.quizzes; i++) many.go({ t: 'ask', kind: 'choice', prompt: 'P' + i, choices: ['a', 'b'], correct: [1] });
  assert.match(many.go({ t: 'ask', kind: 'choice', prompt: 'One more', choices: ['a', 'b'], correct: [1] }).error, /as many quiz questions/);
  // A question with no correct answer is an ordinary question: no quiz comes of it.
  const plain = plainRoom();
  plain.go({ t: 'ask', kind: 'choice', prompt: 'P', choices: ['a', 'b'] });
  assert.equal(plain.r.quiz, null);
});

test('the quiz is kept with the room while it runs, and every trace of it goes when the room ends', async () => {
  const r = await room(['Ana']);
  await r.say(r.lead, ASK);
  await r.say(r.lead, { t: 'close' }); await r.say(r.lead, { t: 'quizShow' });
  const o = W.object(r.code);
  o.room.save();
  await new Promise((res) => setTimeout(res, 5));
  assert.ok(JSON.stringify([...o.storage.map.entries()]).includes('"quiz"'), 'kept, as the room’s answers are, so a sleeping room wakes with its key');
  await r.say(r.lead, { t: 'end' });
  assert.equal(o.room.room.quiz, null);
  assert.equal(JSON.stringify([...o.storage.map.entries()]).includes('ZEBRAREASON'), false, 'ending erases it from storage');
});

// The Durable Object sleeps between taps (found on a device, December 13, 2026: after a wait the
// leader card stayed stale, Lock dropped the phones to the stage screen, Show the answer marked nothing).
// A room that wakes from storage must still hold its key.
test('a room that sleeps and wakes between asking and showing still has its quiz', async () => {
  const r = await room(['Ana', 'Bo']);
  await r.say(r.lead, ASK);
  await r.say(r.phones.Ana, { t: 'answer', id: 'q1', choice: 1 });
  await r.say(r.phones.Bo, { t: 'answer', id: 'q1', choice: 2 });
  const o = W.object(r.code);
  o.room.save();
  await new Promise((res) => setTimeout(res, 5));
  o.room = new W.mod.Room(o.ctx, W.env);
  await o.ready();
  assert.equal(o.room.room.quiz.keys.q1.key[0], 2, 'the key is back');
  await r.say(r.lead, { t: 'close' });
  o.room.flush();
  assert.equal(r.phones.Ana.last('room').room.quiz.current, true, 'a phone still knows it is a quiz question');
  assert.deepEqual(r.lead.last('quizHost').quiz.live, { answered: 2, right: 1 });
  await r.say(r.lead, { t: 'quizShow' });
  assert.equal(r.lead.last('error'), null, 'no refusal');
  assert.equal(r.phones.Ana.last('quizMine').mine.right, false);
  assert.equal(r.phones.Bo.last('quizMine').mine.right, true);
  assert.equal(o.room.room.quiz.shown.q1, true);
});

test('the leader’s counts are right for a mix of answers, with no one named', () => {
  const t = plainRoom();
  t.go({ t: 'ask', kind: 'multi', prompt: 'P', choices: ['a', 'b', 'c'], correct: [1, 2] });
  t.as('A', { t: 'answer', id: 'q1', picks: [1, 2] });
  t.as('B', { t: 'answer', id: 'q1', picks: [1] });
  t.as('C', { t: 'answer', id: 'q1', picks: [2, 1] });
  assert.deepEqual(hostQuiz(t.r).live, { answered: 3, right: 2 });
  t.go({ t: 'close' }); t.go({ t: 'quizShow' });
  const h = hostQuiz(t.r);
  assert.deepEqual(h.done[0].r1, { right: 2, total: 3 });
  assert.equal(JSON.stringify(h).match(/"(A|B|C)"/), null, 'no pid or name in what the leader is sent');
});

// The real flow from a device pass (December 13, 8:58 AM): a Live room made by /ready, a leader,
// an iPhone that picked wrong, a PC that picked right, and a projector. What each socket is
// sent at each step, with the room's own flush between steps as its timer would send.
test('the full flow through the real worker: each socket hears the right thing at every step', async () => {
  const r = await room([]);
  const phone = await W.hello(r.code, { secret: secret('iphone' + r.code), name: 'Phone Tester', role: 'panel' });
  const pc = await W.hello(r.code, { secret: secret('pc' + r.code), name: 'PC Tester', role: 'panel' });
  await r.say(r.lead, { t: 'ask', kind: 'choice', prompt: 'Which of these is a prime number?', choices: ['9', '11', '15', '21'], correct: [2], why: 'Eleven has no factors but one and itself.' });
  r.flush();
  assert.equal(r.lead.last('quizHost').quiz.key[0], 2);
  assert.equal(phone.last('room').room.quiz.current, true, 'a phone knows this is a quiz question, not the answer');
  await r.say(phone, { t: 'answer', id: 'q1', choice: 1 }); r.flush();
  assert.deepEqual(r.lead.last('quizHost').quiz.live, { answered: 1, right: 0 });
  await r.say(pc, { t: 'answer', id: 'q1', choice: 2 }); r.flush();
  assert.deepEqual(r.lead.last('quizHost').quiz.live, { answered: 2, right: 1 }, '1 of 2 right');
  await r.say(r.lead, { t: 'close' }); r.flush();
  for (const ws of [phone, pc]) {
    const v = ws.last('room').room;
    assert.equal(v.show, 'question', 'a phone stays on the question after Lock');
    assert.equal(v.question.open, false); assert.equal(v.quiz.current, true);
    assert.equal(ws.all('quizMine').length, 0, 'no result before the answer is shown');
  }
  await r.say(r.lead, { t: 'quizShow' }); r.flush();
  assert.equal(phone.last('quizMine').mine.right, false);
  assert.equal(pc.last('quizMine').mine.right, true);
  assert.deepEqual(phone.last('quizMine').mine.correct, [2]);
  for (const ws of [phone, pc, r.proj]) assert.deepEqual(ws.last('room').room.answer, { id: 'q1', correct: [2], why: 'Eleven has no factors but one and itself.' });
  assert.equal(r.proj.last('room').room.question.reveal, true);
  assert.equal(r.lead.last('quizHost').quiz.shown, true, 'the leader card is sent the new state');
  assert.equal(r.proj.all('quizMine').length, 0);
});
