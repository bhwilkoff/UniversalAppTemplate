// The leader's controls in a Live presentation (research/inroom/LEADER-DESIGN.md). Server half:
// Show the code. Ben, December 13, 2026: "add a button in the leader controls to display the 4 digit
// code and the QR code at any time from the presentation."
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { roomsWorker, keyPair, SESSION } from './fixtures/rooms-worker-harness.mjs';
import { createRequire } from 'node:module';
const RL = createRequire(import.meta.url)('../../assets/room-lib.js');

const W = await roomsWorker();
after(() => W.stop());
let n = 0;
const nextCode = () => { const c = 'led-' + String.fromCharCode(97 + (n % 26)) + String.fromCharCode(97 + (Math.floor(n / 26) % 26)) + 'cd-xyz'; n++; return c; };
const secret = (s) => s.padEnd(20, 'x');

async function room(inperson) {
  const code = nextCode();
  const { key, keyHash } = await keyPair();
  if (inperson) await W.readyPost(code, { session: SESSION, keyHash, inperson: true });
  const lead = await W.hello(code, { secret: secret('lead' + code), name: 'Lead', role: 'panel', key: inperson ? key : undefined });
  await W.say(code, lead, { t: 'start', title: 'T' });
  const phone = await W.hello(code, { secret: secret('ana' + code), name: 'Ana', role: 'panel' });
  const proj = await W.hello(code, { secret: secret('pj' + code), name: '', role: 'projector' });
  return { code, lead, phone, proj, say: (ws, m) => W.say(code, ws, m), flush: () => W.flush(code), R: () => W.object(code).room.room };
}

test('Show the code: the leader sets it, the projector is told, phones are not', async () => {
  const r = await room(true);
  await r.say(r.lead, { t: 'code', on: true }); r.flush();
  assert.equal(r.R().codeUp, true);
  assert.equal(r.proj.last('room').room.codeUp, true);
  assert.equal(r.phone.last('room').room.codeUp, undefined);
  await r.say(r.lead, { t: 'code', on: false }); r.flush();
  assert.equal(r.proj.last('room').room.codeUp, undefined);
});

test('negative controls: a phone cannot show the code, and a Meet room refuses it', async () => {
  const r = await room(true);
  await r.say(r.phone, { t: 'code', on: true });
  assert.equal(r.R().codeUp, undefined, 'an attendee is refused');
  assert.ok(r.phone.last('error'), 'and told so');
  const m = await room(false);
  await m.say(m.lead, { t: 'code', on: true });
  assert.equal(m.R().codeUp, undefined, 'a room that is not in person refuses it');
});

test('the projector cover carries the short code in two pairs and the link, and nothing without codeUp', () => {
  const room = { on: true, inperson: true, codeUp: true, short: 'HFSC', code: 'abc-defg-hij', phones: 18 };
  const c = RL.codeCover(room, 'https://humanshaped.org');
  assert.equal(c.shown, 'HF SC');
  assert.equal(c.address, 'humanshaped.org/room');
  assert.equal(c.url, 'https://humanshaped.org/room/?HFSC');
  assert.equal(c.phones, 18);
  assert.equal(RL.codeCover(Object.assign({}, room, { codeUp: false }), 'https://humanshaped.org'), null, 'off draws nothing');
  assert.equal(RL.codeCover(Object.assign({}, room, { inperson: false }), 'https://humanshaped.org'), null, 'Meet and Zoom never');
});

// ---- the words, with no screen: PartCardLib.live* and RoomLib.nextStep's Live branch ----
const K = createRequire(import.meta.url)('../../assets/part-card-lib.js');
const base = { on: true, inperson: true, show: 'welcome', phones: 18, projectors: 1 };

test('L1: the step line says where the session is at every step', () => {
  assert.equal(K.liveStepWords(null, 24, null), '24 parts · Not started');
  assert.equal(K.liveStepWords(6, 24, 'Question'), 'Part 7 of 24 · Question');
  assert.equal(K.liveStepWords(23, 24, 'Rooms', { wrapping: true }), 'After part 24 of 24');
});

test('a title that is its kind word is said once', () => {
  assert.equal(K.kindTitle('Instructions', 'Instructions'), 'Instructions');
  assert.equal(K.kindTitle('Slides', 'Plain slides'), 'Slides: Plain slides');
});

test('L3: the Now card facts, by what the room shows', () => {
  const f = (r, c) => K.liveFacts(Object.assign({}, base, r), c);
  assert.equal(f({}).projector.value, 'The welcome and the code');
  assert.equal(f({ show: 'card' }, { clock: true }).projector.value, 'Instructions and the clock');
  assert.equal(f({ show: 'card' }).phones.value, '18 joined, the instructions');
  const q = f({ show: 'question', question: { open: true, reveal: false } }, { answered: 12 });
  assert.equal(q.projector.value, 'The question');
  assert.equal(q.phones.value, '18 joined, answering');
  assert.equal(q.meter.text, '12 of 18 answered');
  assert.equal(f({ show: 'question', question: { open: false, reveal: true } }).projector.value, 'The question and answers');
  assert.equal(f({ show: 'slides' }, { slide: { at: 2, count: 5 } }).projector.value, 'Slide 3 of 5');
  assert.equal(f({ codeUp: true, show: 'card' }).projector.value, 'The code', 'the code wins over the rest');
  assert.equal(f({ calm: true }).phones.value, '18 joined, calm');
  assert.equal(f({ projectors: 0 }).projector.value, 'Not connected');
  assert.equal(f({ projectors: 0 }).projector.warn, true);
  assert.equal(f({ phones: 0 }).phones.value, 'None joined yet');
  assert.equal(f({ show: 'question', question: { open: false } }, { quizLive: { right: 11, answered: 18 } }).meter.text, '11 of 18 right');
});

test('L5: at most three actions, the first leading, Look up last and gone while phones are calm', () => {
  const a = (k, st) => K.liveActions(k, st).map((x) => x.label);
  assert.deepEqual(a('card', { clock: true }), ['Stop the clock', 'Take it down', 'Look up']);
  assert.deepEqual(a('card', {}), ['Take it down', 'Look up']);
  assert.deepEqual(a('question', { open: true }), ['Reveal answers', 'Look up']);
  assert.deepEqual(a('question', { open: false, again: true, revealed: true }), ['Ask again', 'Hide answers', 'Look up']);
  assert.deepEqual(a('question', { quizSteps: [{ id: 'show', label: 'Show the answer' }] }), ['Show the answer', 'Look up']);
  assert.deepEqual(a('card', { calm: true }), ['Take it down']);
  assert.deepEqual(a('slides', {}), ['Look up']);
  assert.ok(a('question', { open: false, again: true, quizSteps: [1, 2, 3, 4].map((i) => ({ id: i, label: 'x' + i })) }).length <= 3);
});

test('L2: the bar, from before the start through the end', () => {
  const step = (r, s) => RL.nextStep(Object.assign({}, base, r), Object.assign({ inperson: true, live: true, planned: true, stageOn: true }, s));
  const first = { title: 'Instructions', part: 0, kind: 'card', kindWord: 'Instructions' };
  let b = K.liveBar(step({}, { planNext: first, partKind: null }));
  assert.deepEqual([b.label, b.sub], ['Start', 'Instructions']);
  const plain = { title: 'Plain slides', part: 2, kind: 'talk', kindWord: 'Slides' };
  b = K.liveBar(step({ show: 'card' }, { planNext: plain, partKind: 'clock' }));
  assert.deepEqual([b.label, b.sub], ['Next', 'Slides: Plain slides']);
  b = K.liveBar(step({ show: 'question', question: { open: true } }, { planNext: plain, partKind: 'question' }), { answered: 12, phones: 18 });
  assert.deepEqual([b.label, b.sub], ['Close the question', '12 of 18 answered']);
  b = K.liveBar(step({ show: 'question', question: { open: true } }, { quizStep: { id: 'lock', label: 'Lock answers' }, partKind: 'question' }), { answered: 12, phones: 18 });
  assert.deepEqual([b.label, b.sub], ['Lock answers', '12 of 18 answered']);
  b = K.liveBar(step({ show: 'card' }, { planNext: null, partKind: 'card' }));
  assert.deepEqual([b.label, b.sub], ['Wrap up', 'Recap and end']);
  b = K.liveBar(step({}, { wrapping: true }));
  assert.deepEqual([b.label, b.sub, !!b.danger], ['End Live presentation', 'Ends it for everyone', false]);
  b = K.liveBar(step({}, { wrapping: true, armed: true }));
  assert.deepEqual([b.label, b.sub, !!b.danger], ['End now', 'Press again to end for everyone', true]);
  b = K.liveBar(step({}, { wrapping: true, armed: true, risk: true }));
  assert.equal(b.label, 'End and erase');
});

test('Meet and Zoom keep today\'s bar: without live the old words stand', () => {
  const s = RL.nextStep({ on: true, show: 'card' }, { stageOn: true, planned: true, partKind: 'card', planNext: null });
  assert.equal(s.label, 'Last part');
});
