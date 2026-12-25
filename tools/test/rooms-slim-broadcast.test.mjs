// The slim broadcast (research/inroom, LIMITS.md): in a room in person, an
// attendee's phone is sent what its screen draws for the moment on, not the
// people list, other people's ideas, or the leader's planning fields. The
// leader, the projector, and a stage keep the full anonymous view, bursts
// reach each phone as one message, and Meet and Zoom rooms are untouched.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { roomsWorker, keyPair, SESSION } from './fixtures/rooms-worker-harness.mjs';
import { anonymous, slim } from '../rooms/room-logic.js';

const W = await roomsWorker();
after(() => W.stop());
const secret = (s) => s.padEnd(20, 'x');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const bytes = (m) => Buffer.byteLength(JSON.stringify(m));
const NAMES = ['Alexandria', 'Bartholomew', 'Chidinma', 'Dmitri', 'Esperanza', 'Fitzgerald', 'Guadalupe', 'Hyun-woo'];

// The fixture Ben asked for: 150 attendees with names, 10 ideas, then a six-choice question with 40 answers.
async function fixture(code, plain) {
  const { key, keyHash } = await keyPair();
  if (!plain) await W.readyPost(code, { session: SESSION, keyHash, inperson: true });
  const lead = await W.hello(code, { secret: secret('lead' + code), name: 'Lead Person', role: 'panel', key: plain ? undefined : key });
  await W.say(code, lead, { t: 'start', title: 'A room session', goals: ['Learn one thing about rooms', 'Try one more'], purpose: 'To practice in a room with real people', when: '2026-12-12T15:00:00.000Z' });
  const phones = [];
  for (let i = 0; i < 150; i++) phones.push(await W.hello(code, { secret: secret('p' + i + code), name: NAMES[i % 8] + ' Number' + i, role: 'panel' }));
  const proj = await W.hello(code, { secret: secret('pj' + code), name: '', role: 'projector' });
  const stage = await W.hello(code, { secret: secret('st' + code), name: 'Stage', role: 'stage' });
  await W.say(code, lead, { t: 'board', prompt: 'What would make this room work for you?' });
  for (let i = 0; i < 10; i++) await W.say(code, phones[i], { t: 'note', text: 'An idea about the room from ' + NAMES[i % 8] + ', number ' + i });
  await W.say(code, lead, { t: 'ask', kind: 'choice', prompt: 'Which of these is closest?', choices: ['One thing', 'Another thing', 'A third thing', 'A fourth thing', 'A fifth thing', 'A sixth thing'] });
  for (let i = 0; i < 40; i++) await W.say(code, phones[i], { t: 'answer', id: W.object(code).room.room.question.id, choice: 1 + (i % 6) });
  await sleep(200); W.flush(code);
  return { lead, phones, proj, stage };
}

test('150 attendees: each phone is sent a slim view, and the numbers say how much smaller', async () => {
  const code = 'slm-aaaa-bbb';
  const { lead, phones, proj, stage } = await fixture(code);
  const room = phones[3].last('room').room;
  assert.deepEqual(room.people, [], 'no list of people');
  assert.deepEqual(room.notes, [], 'no one else’s ideas on a question moment');
  assert.equal(room.board, '');
  assert.deepEqual(room.goals, []); assert.equal(room.purpose, ''); assert.equal(room.when, '');
  assert.equal(room.question.choices.length, 6, 'the question is whole');
  assert.deepEqual(room.summary, { total: 40 }, 'how many answered, and no counts before they are revealed');
  assert.ok(room.here >= 151, 'the count of tabs stays');
  const text = JSON.stringify(phones[3].last('room'));
  NAMES.forEach((n) => assert.ok(!text.includes(n), 'no name on a phone: ' + n));
  assert.ok(!text.includes('An idea about'), 'no idea text');

  // What today sends every phone (the anonymous full view) against what a phone is sent now.
  const after = bytes(phones[3].last('room'));
  const before = bytes({ t: 'room', room: anonymous(W.object(code).room.pub()) });
  console.log('[slim] bytes per broadcast per phone, 150 attendees, 40 answers, 10 ideas, 6 choices: before ' + before + ', after ' + after + ' (' + Math.round(100 - after * 100 / before) + '% smaller); leader ' + bytes(lead.last('room')));
  assert.ok(after < before / 4, 'the slim view is under a quarter of the old one: ' + after + ' against ' + before);

  // Everyone else keeps what they had: the leader with names, the projector and a stage anonymous and whole.
  const l = lead.last('room').room;
  assert.ok(l.people.some((p) => p.name.startsWith('Alexandria')), 'the leader still reads names');
  assert.equal(l.notes.length, 10); assert.ok(l.notes.some((n) => n.name), 'and the ideas’ names');
  assert.equal(l.summary.counts.length, 6, 'and the counts');
  for (const v of [proj, stage]) {
    const r = v.last('room').room;
    assert.ok(r.people.length >= 150 && r.people.every((p) => p.name === ''), 'the projector and a stage have the anonymous list');
    assert.equal(r.notes.length, 10); assert.equal(r.goals.length, 2);
  }
});

test('the ideas come back on the board moment, with no names, and go again after it', async () => {
  const code = 'slm-bbbb-ccc';
  const { lead, phones } = await fixture(code);
  await W.say(code, lead, { t: 'show', show: 'board' });
  await sleep(200); W.flush(code);
  const board = phones[7].last('room').room;
  assert.equal(board.notes.length, 10, 'the ideas are on the screen that draws them');
  assert.ok(board.notes.every((n) => n.name === ''), 'unnamed');
  assert.equal(board.board, 'What would make this room work for you?');
  assert.deepEqual(board.people, [], 'still no people');
  await W.say(code, lead, { t: 'show', show: 'question' });
  await sleep(200); W.flush(code);
  assert.deepEqual(phones[7].last('room').room.notes, []);
});

test('slim keeps every key the page reads, and cuts nothing it needs for a question', async () => {
  const code = 'slm-cccc-ddd';
  await fixture(code);
  const full = anonymous(W.object(code).room.pub()), s = slim(full);
  const gone = Object.keys(full).filter((k) => !(k in s));
  assert.deepEqual(gone.sort(), ['link', 'projectors', 'short'], 'only the leader’s connection facts are dropped, as keys');
  for (const k of ['on', 'host', 'hostName', 'title', 'show', 'at', 'shown', 'question', 'summary', 'pin', 'clock', 'stance', 'reactsOpen', 'stancesOpen', 'here', 'workbook', 'video', 'page', 'groups', 'breakout', 'open', 'tables', 'photos', 'moment', 'calm', 'neighbor', 'first', 'keeps']) {
    if (k in full) assert.deepEqual(s[k], full[k], k + ' is as it was');
  }
});

test('negative control: the old view fails the same checks the slim view passes', async () => {
  const code = 'slm-dddd-eee';
  await fixture(code);
  const leaks = (r) => r.people.length > 0 || r.notes.length > 0 || r.goals.length > 0;
  const pub = W.object(code).room.pub();
  assert.equal(leaks(anonymous(pub)), true, 'the anonymous view carries a list, ideas, and goals');
  assert.equal(leaks(slim(anonymous(pub))), false);
});

test('a burst of answers reaches each phone as one message, and a change it does not draw sends nothing', async () => {
  const code = 'slm-eeee-fff';
  const { lead, phones } = await fixture(code);
  await sleep(300);
  const mark = phones.map((p) => p.all('room').length);
  for (let i = 40; i < 100; i++) await W.say(code, phones[i], { t: 'answer', id: W.object(code).room.room.question.id, choice: 1 + (i % 6) });
  await sleep(400);
  const got = phones.map((p, i) => p.all('room').length - mark[i]);
  assert.ok(got.every((n) => n === 1), 'one room message per phone for sixty answers: ' + [...new Set(got)]);
  assert.equal(phones[0].last('room').room.summary.total, 100, 'and it is the latest state');
  const m2 = phones.map((p) => p.all('room').length);
  await W.say(code, phones[120], { t: 'name', name: 'Someone Else Entirely' });
  await sleep(400);
  assert.ok(phones.every((p, i) => p.all('room').length === m2[i]), 'a new name changes only the people list, so a phone is sent nothing');
  assert.ok(lead.last('room').room.people.some((p) => p.name === 'Someone Else Entirely'), 'while the leader still hears it');
});

test('a leader’s second device and a phone showing the stage keep the full anonymous view', async () => {
  const code = 'slm-ffff-ggg';
  const { key, keyHash } = await keyPair();
  await W.readyPost(code, { session: SESSION, keyHash, inperson: true });
  const lead = await W.hello(code, { secret: secret('lead' + code), name: 'Lead', role: 'panel', key });
  await W.say(code, lead, { t: 'start', title: 'T', goals: ['A goal'] });
  const second = await W.hello(code, { secret: secret('two' + code), name: 'Second', role: 'panel', key });
  const phone = await W.hello(code, { secret: secret('ph' + code), name: 'Phone', role: 'panel' });
  assert.equal(second.last('welcome').lead, true);
  assert.equal(second.last('room').room.goals.length, 1, 'a leader’s other device is not slimmed');
  assert.deepEqual(phone.last('room').room.goals, []);
  assert.equal(phone.last('room').room.people.length, 0);
  assert.equal(second.last('room').room.people.every((p) => p.name === ''), true, 'it is anonymous as it was');
});

test('Meet and Zoom rooms receive the full view, names and all, but unrevealed counts go to the host alone', async () => {
  const code = 'slm-gggg-hhh';
  const { lead, phones, stage } = await fixture(code, true);
  const w = W.object(code).room.pub();
  assert.deepEqual(phones[5].last('room').room, JSON.parse(JSON.stringify(Object.assign({}, w, { summary: { total: 40 } }))), 'a phone in a call has the whole view, without the unrevealed counts');
  assert.deepEqual(lead.last('room').room, JSON.parse(JSON.stringify(w)));
  assert.deepEqual(stage.last('room').room, phones[5].last('room').room);
  assert.ok(phones[5].last('room').room.people.some((p) => p.name.startsWith('Alexandria')), 'names are in it, as in a call they always were');
  assert.equal(phones[5].last('room').room.notes.length, 10);
});
