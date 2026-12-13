// The quiz gaps the draft-page builder reported (research/inroom/PLAN.md, December 13, 2026):
// a paired second leader device hears the same leader views as the key holder, the leader has
// switches for table scoring and the standings that stay between questions, and a session
// file can mark the right choice and give a reason, which a Live presentation's start passes
// into the ask and a Meet or Zoom run ignores.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { roomsWorker, keyPair, SESSION } from './fixtures/rooms-worker-harness.mjs';
const require = createRequire(import.meta.url);
const SP = require('../../assets/session-plan.js');
const QV = (() => { globalThis.window = globalThis; globalThis.QuizLib = require('../../assets/quiz-lib.js'); globalThis.document = { createElement: (t) => { const e = { tag: t, children: [], className: '', appendChild(c) { this.children.push(c); return c; }, setAttribute() {}, hidden: false }; return e; }, createElementNS: () => ({ setAttribute() {}, appendChild() {} }) }; return require('../../assets/quiz-view.js'); })();
const read = (p) => readFileSync(new URL('../../' + p, import.meta.url), 'utf8');

const W = await roomsWorker();
after(() => W.stop());
let n = 0;
const nextCode = () => { const c = 'qgp-' + String.fromCharCode(97 + (n % 26)) + String.fromCharCode(97 + (Math.floor(n / 26) % 26)) + 'cd-xyz'; n++; return c; };
const secret = (s) => s.padEnd(20, 'x');
const jpeg = () => { const b = Buffer.alloc(200, 7); b[0] = 0xFF; b[1] = 0xD8; b[2] = 0xFF; return 'data:image/jpeg;base64,' + b.toString('base64'); };

async function room(names, plain) {
  const code = nextCode();
  const { key, keyHash } = await keyPair();
  if (!plain) await W.readyPost(code, { session: SESSION, keyHash, inperson: true });
  const lead = await W.hello(code, { secret: secret('lead' + code), name: 'Lead', role: 'panel', key: plain ? undefined : key });
  await W.say(code, lead, { t: 'start', title: 'T' });
  const phones = {};
  for (const nm of names) phones[nm] = await W.hello(code, { secret: secret(nm + code), name: nm, role: 'panel' });
  return { code, key, lead, phones, say: (ws, m) => W.say(code, ws, m), flush: () => W.flush(code) };
}

// ---- a paired second leader device ---------------------------------------------

test('a device paired to the leader hears every leader view the key holder does: groups, quiz, boards, photos, and the trace', async () => {
  const r = await room(['Ana', 'Bo', 'Cy', 'Dee']);
  await r.say(r.lead, { t: 'pairmint' });
  const paired = await W.hello(r.code, { secret: secret('pp' + r.code), name: 'Paired', role: 'panel' });
  await r.say(paired, { t: 'pair', token: r.lead.last('pairing').token });
  assert.ok(paired.last('paired'), 'it paired');
  // A device with the key (a second computer, say) is a leader too.
  const keyed = await W.hello(r.code, { secret: secret('kk' + r.code), name: 'Keyed', role: 'panel', key: r.key });
  const proj = await W.hello(r.code, { secret: secret('pj' + r.code), name: '', role: 'projector' });
  await r.say(r.lead, { t: 'tables', size: 2 });
  await r.say(r.lead, { t: 'tableBoards', on: true });
  await r.say(r.lead, { t: 'ask', kind: 'choice', prompt: 'Which?', choices: ['A', 'B'], correct: [2], why: 'Because B' });
  await r.say(r.lead, { t: 'reactions', open: true });
  await r.say(r.lead, { t: 'photos', prompt: 'Your notes' });
  await r.say(r.phones.Ana, { t: 'photo', data: jpeg() });
  await r.say(r.phones.Ana, { t: 'react', r: 'clap' });
  r.flush();
  for (const [name, ws] of [['the device paired to the leader', paired], ['a device with the key', keyed], ['the leader', r.lead]]) {
    assert.ok(ws.last('tablesHost'), name + ' hears tablesHost');
    assert.ok(ws.last('gboardsHost'), name + ' hears gboardsHost');
    assert.equal(ws.last('quizHost').quiz.key[0], 2, name + ' hears quizHost with the key');
    assert.ok(ws.last('photo'), name + ' is sent the photo');
    assert.ok(ws.last('pulse') && ws.last('pulse').pulse, name + ' hears the trace');
  }
  // Negative control: no phone and no projector hears any of them.
  for (const [name, ws] of [['a phone', r.phones.Bo], ['the projector', proj]]) {
    for (const t of ['tablesHost', 'gboardsHost', 'quizHost']) assert.equal(ws.last(t), null, name + ' is not sent ' + t);
    assert.equal(ws.last('photo'), null, name + ' is sent no photo');
  }
  assert.equal(JSON.stringify(r.phones.Bo.got).includes('Because B'), false, 'the reason stays off a phone');
  // A device joining after the groups were made is told of them at once.
  const late = await W.hello(r.code, { secret: secret('pp' + r.code), name: 'Paired', role: 'panel' });
  assert.ok(late.last('tablesHost'), 'a paired device that reconnects is sent the groups at once');
});

test('the views reach a leader device only in a room in person with a key; a Meet room has none', async () => {
  const r = await room(['Ana'], true);
  await r.say(r.lead, { t: 'ask', kind: 'choice', prompt: 'Which?', choices: ['A', 'B'] });
  r.flush();
  for (const t of ['tablesHost', 'gboardsHost', 'quizHost', 'pulse']) assert.equal(r.lead.last(t), null, t);
});

// ---- table scoring and the standings, as switches --------------------------------

function ctxFor(quiz, sent) {
  const made = [];
  const btn = (label, v, fn, extra) => { const b = { label, fn, extra }; made.push(b); return { appendChild() {}, ...b }; };
  return { ctx: { quiz, send: (m) => sent.push(m), btn }, made };
}
test('the leader has a switch for scoring by table and one for the standings, each flipping its word and its message', () => {
  const sent = [];
  let c = ctxFor({ teams: true, board: null, done: [{}] }, sent);
  const box = { appendChild() {} };
  assert.equal(QV.scoring(box, c.ctx), true);
  assert.deepEqual(c.made.map((b) => b.label), ['Stop scoring by table', 'Show table standings']);
  c.made[0].fn(); c.made[1].fn();
  assert.deepEqual(sent, [{ t: 'quiz', teams: false }, { t: 'quizBoard', show: 'teams' }]);
  // On again, and the standings up: the words are the other ones.
  sent.length = 0;
  c = ctxFor({ teams: false, board: null, done: [{}] }, sent);
  QV.scoring(box, c.ctx);
  assert.deepEqual(c.made.map((b) => b.label), ['Score by table'], 'no standings to show while tables are not scoring');
  c.made[0].fn();
  assert.deepEqual(sent, [{ t: 'quiz', teams: true }]);
  sent.length = 0;
  c = ctxFor({ teams: true, board: 'teams', done: [{}] }, sent);
  QV.scoring(box, c.ctx);
  assert.equal(c.made[1].label, 'Hide table standings');
  c.made[1].fn();
  assert.deepEqual(sent, [{ t: 'quizBoard', show: null }]);
  // Before any table has scored there are no standings to show.
  c = ctxFor({ teams: true, board: null, done: [] }, sent);
  QV.scoring(box, c.ctx);
  assert.deepEqual(c.made.map((b) => b.label), ['Stop scoring by table']);
  // Negative control: no quiz, no switches.
  assert.equal(QV.scoring(box, ctxFor(null, sent).ctx), false);
  // The controls draw them with the groups, and the panel redraws when they change.
  const src = read('assets/open-room.js');
  assert.match(src, /window\.QuizView\.scoring\(sec, \{ quiz: quizLead, send: send, btn: btn \}\)/);
});

test('the switches work end to end: scoring off stops points, standings go up and come down for the projector', async () => {
  const r = await room(['Ana', 'Bo', 'Cy', 'Dee']);
  const proj = await W.hello(r.code, { secret: secret('pj' + r.code), name: '', role: 'projector' });
  await r.say(r.lead, { t: 'tables', size: 2 });
  await r.say(r.lead, { t: 'ask', kind: 'choice', prompt: 'Which?', choices: ['A', 'B'], correct: [2] });
  for (const nm of Object.keys(r.phones)) await r.say(r.phones[nm], { t: 'answer', id: 'q1', choice: 2 });
  await r.say(r.lead, { t: 'close' });
  await r.say(r.lead, { t: 'quizShow' });
  r.flush();
  assert.equal(r.lead.last('quizHost').quiz.teams, true);
  await r.say(r.lead, { t: 'quizBoard', show: 'teams' });
  r.flush();
  assert.ok(proj.last('quizBoard').board, 'the standings are up');
  await r.say(r.lead, { t: 'quizBoard', show: null });
  r.flush();
  assert.equal(proj.last('quizBoard').board, null, 'and down');
  await r.say(r.lead, { t: 'quiz', teams: false });
  r.flush();
  assert.equal(r.lead.last('quizHost').quiz.teams, false);
});

// ---- the plan file: which choice is right, and why -------------------------------

const QPART = (o) => Object.assign({ kind: 'question', title: 'Q', prompt: 'Which is a stripe?', ask: 'choice', choices: ['Dot', 'Line', 'Square'] }, o);

test('a session file keeps the right choice and a reason of up to 280 characters, and nothing it cannot use', () => {
  const [q] = SP.clean([QPART({ correct: [2], why: 'x'.repeat(400) })]);
  assert.deepEqual(q.correct, [2]);
  assert.equal(q.why.length, 280);
  assert.deepEqual(SP.clean([QPART({ ask: 'multi', correct: [3, 1, 1] })])[0].correct, [1, 3], 'several choices: any set, in order, once each');
  // Dropped: a mark off the list, two marks on a one-choice question, a reason with no mark, another kind of question.
  assert.equal(SP.clean([QPART({ correct: [4] })])[0].correct, undefined);
  assert.equal(SP.clean([QPART({ correct: [1, 2] })])[0].correct, undefined);
  assert.equal(SP.clean([QPART({ why: 'no mark' })])[0].why, undefined);
  assert.equal(SP.clean([QPART({ ask: 'rank', correct: [1] })])[0].correct, undefined);
  assert.equal(SP.clean([QPART({ ask: 'short', choices: [], correct: [1], why: 'x' })])[0].why, undefined);
  // A file with no marks reads exactly as it did.
  const plain = SP.clean([QPART()])[0];
  assert.deepEqual(Object.keys(plain).sort(), ['ask', 'choices', 'kind', 'prompt', 'title']);
  // A mark and a reason survive a copy through the plan page's own clean.
  assert.deepEqual(SP.clean(SP.clean([QPART({ correct: [2], why: 'Because' })])), SP.clean([QPART({ correct: [2], why: 'Because' })]));
});

test('a Live presentation asks with the mark and the reason; a Meet or Zoom run, and the breakout sends, ignore them', async () => {
  const part = SP.clean([QPART({ correct: [2], why: 'A stripe is a line' })])[0];
  const live = SP.messages(part, 0, { inperson: true })[0];
  assert.deepEqual(live.correct, [2]);
  assert.equal(live.why, 'A stripe is a line');
  for (const m of [SP.messages(part, 0)[0], SP.messages(part, 0, {})[0], SP.messages(part, 0, { inperson: false })[0]]) {
    assert.equal('correct' in m, false, 'no mark for a run that is not in person');
    assert.equal('why' in m, false);
  }
  assert.deepEqual(SP.messages(SP.clean([QPART()])[0], 0, { inperson: true })[0], SP.messages(SP.clean([QPART()])[0], 0)[0], 'a question with no mark asks the same either way');
  // The Worker takes it in a room in person, and refuses a mark in a Meet room (which is why Meet is never sent one).
  const r = await room(['Ana', 'Bo']);
  await r.say(r.lead, live);
  r.flush();
  assert.deepEqual(r.lead.last('quizHost').quiz.key, [2], 'the question is a quiz question');
  assert.equal(r.lead.last('quizHost').quiz.why, 'A stripe is a line');
  const meet = await room(['Ana'], true);
  await meet.say(meet.lead, live);
  assert.ok(meet.lead.last('error'), 'a Meet room refuses a marked question');
  await meet.say(meet.lead, SP.messages(part, 0)[0]);
  meet.flush();
  assert.equal(meet.lead.last('room').room.question.prompt, 'Which is a stripe?', 'and runs the one without the mark');
  // The start passes the room's own word on whether it is in person.
  assert.match(read('assets/open-room.js'), /P\.messages\(part, i, \{ inperson: !!\(room && room\.inperson\) \}\)/);
  // The breakout send helper does not pass it.
  assert.match(read('assets/open-room.js'), /SP\.messages\(p\)\[0\]/);
});

test('the plan page draws the choice as a toggle on each choice and a reason, with no caption sentence, and only for one choice or several', () => {
  const src = read('assets/plan.js'), css = read('assets/site.css');
  const i = src.indexOf('// The right answer, for a Live presentation'), j = src.indexOf("var dots = el('select')", i);
  const part = src.slice(i, j);
  assert.ok(i > 0 && j > i);
  assert.match(part, /setAttribute\('aria-label', 'Correct answer'\)/);
  assert.match(part, /aria-pressed/);
  assert.match(part, /U\.icon\('check'\)/);
  assert.match(part, /maxLength = P\.WHY_MAX/);
  assert.match(part, /how\.value !== 'choice' && how\.value !== 'multi'/, 'only for one choice or several choices');
  assert.doesNotMatch(part, /el\('(p|small)'/, 'no caption paragraph');
  assert.match(css, /\.plan-correct-mark\[aria-pressed="true"\]/, 'the pressed state is styled');
  assert.equal(SP.WHY_MAX, 280);
  // The plan page does not call a part with no marks anything new.
  assert.match(part, /else \{ delete p\.correct; delete p\.why; \}/, 'unmarking removes both fields');
});
