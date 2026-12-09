// What travels between an open room's breakout rooms and the main call
// (ADDON-DESIGN.md, "What travels between the rooms and the main call (B2 to
// B4, December 9, 2026)"). Ben, December 5, 2026: "Rooms should be able to
// send as many messages back as they want. The session question should be
// answered in the way that it has been asked."
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { apply, blank, publicRoom, breakoutView, hostRooms, BREAKOUT } from '../rooms/room-logic.js';

const L1 = 'https://meet.google.com/abc-defg-hij', L2 = 'https://meet.google.com/klm-nopq-rst';
const H = { pid: 'h', name: 'Ben', isHere: () => true };
const present = [{ id: 'h', name: 'Ben' }, { id: 'a', name: 'Ana' }, { id: 'b', name: 'Bo' }, { id: 'c', name: 'Cy' }];
const keep = (x) => x;
const inRoom = (pid, room, name) => ({ pid, name: name || pid, isHere: () => true, room });
function launched(ask, question) {
  const r = blank();
  apply(r, { ...H, name: 'Ben' }, { t: 'start', title: 'Hello' }, 1);
  if (question) apply(r, H, Object.assign({ t: 'ask' }, question), 500);
  apply(r, { ...H, present }, { t: 'groups', links: [L1, L2], names: ['Pricing', ''], prompts: ['Agree on one price', ''], minutes: 10, ask }, 1000, { shuffle: keep });
  return r;
}

test('a room messages its leader as often as it wants, up to the 50 a thread keeps', () => {
  const r = launched();
  assert.equal(apply(r, inRoom('a', 0, 'Ana'), { t: 'roomsSay', body: '  We need five   more minutes ' }, 2000).room, true);
  assert.match(apply(r, inRoom('a', 0), { t: 'roomsSay', body: '   ' }, 2100).error, /Write/);
  const h = hostRooms(r, {});
  assert.deepEqual(h.threads[0].map((m) => [m.from, m.name, m.body, m.at]), [['room', 'Ana', 'We need five more minutes', 2000]]);
  assert.deepEqual(h.threads[1], []);
  assert.equal(apply(r, inRoom('a', 0), { t: 'roomsSay', body: 'x'.repeat(500) }, 2200).room, true);
  assert.equal(r.breakout.thread[0][1].body.length, BREAKOUT.say);
  for (let i = 2; i < BREAKOUT.thread; i++) apply(r, inRoom('c', 0), { t: 'roomsSay', body: 'm' + i }, 3000 + i);
  assert.equal(r.breakout.thread[0].length, 50);
  assert.match(apply(r, inRoom('a', 0), { t: 'roomsSay', body: 'one more' }, 9000).error, /50/);
  assert.match(apply(r, H, { t: 'roomsReply', room: 0, body: 'one more' }, 9000).error, /50/);
});

test('only the host replies, and the reply reaches that room alone', () => {
  const r = launched();
  apply(r, inRoom('a', 0, 'Ana'), { t: 'roomsSay', body: 'Is the second question about price?' }, 2000);
  assert.match(apply(r, inRoom('a', 0), { t: 'roomsReply', room: 0, body: 'Yes' }, 2100).error, /Only the host/);
  assert.match(apply(r, H, { t: 'roomsReply', room: 7, body: 'Yes' }, 2100).error, /closed/);
  assert.equal(apply(r, H, { t: 'roomsReply', room: 0, body: 'Yes, the price' }, 3000).room, true);
  const v0 = breakoutView(r, 'abc-defg-hij', 'a', 3000), v1 = breakoutView(r, 'klm-nopq-rst', 'b', 3000);
  assert.deepEqual(v0.thread.map((m) => [m.from, m.name, m.body]), [['room', 'Ana', 'Is the second question about price?'], ['leader', 'Ben', 'Yes, the price']]);
  assert.deepEqual(v1.thread, []);
  // Everyone else in the main call reads no room's thread.
  assert.equal(JSON.stringify(publicRoom(r, null, 3000).breakout).includes('second question'), false);
});

test('a room with only a prompt answers in words, up to 400 characters, as the mark was', () => {
  const r = launched();
  const v = breakoutView(r, 'abc-defg-hij', 'a', 1500);
  assert.equal(v.question, null);
  assert.equal(v.canAnswer, true);
  apply(r, inRoom('a', 0, 'Ana'), { t: 'roomsAnswer', body: 'One price for everyone' }, 2000);
  assert.deepEqual(breakoutView(r, 'abc-defg-hij', 'c', 2000).answer, { body: 'One price for everyone', name: 'Ana', at: 2000 });
  assert.deepEqual(publicRoom(r, null, 2000).breakout.rooms[0].answer, { body: 'One price for everyone', at: 2000 });
  assert.deepEqual(hostRooms(r, {}).answerBy, ['Ana', null], 'the host alone reads who gave it');
  apply(r, inRoom('c', 0), { t: 'roomsAnswer', body: 'y'.repeat(900) }, 2500);
  assert.equal(breakoutView(r, 'abc-defg-hij', 'a', 2500).answer.body.length, BREAKOUT.mark);
  apply(r, inRoom('c', 0), { t: 'roomsAnswer', body: '' }, 2600);
  assert.equal(breakoutView(r, 'abc-defg-hij', 'a', 2600).answer, null);
});

test('a question asked of the room gets one answer, of its kind, until the call back', () => {
  const r = launched('room', { kind: 'choice', prompt: 'Which price first?', choices: ['Per seat', 'Flat'] });
  const v = breakoutView(r, 'abc-defg-hij', 'a', 1500);
  assert.deepEqual([v.question.prompt, v.question.kind, v.question.choices, v.question.by], ['Which price first?', 'choice', ['Per seat', 'Flat'], 'room']);
  assert.match(apply(r, inRoom('a', 0), { t: 'roomsAnswer', choice: 5 }, 2000).error, /fit/);
  apply(r, inRoom('a', 0, 'Ana'), { t: 'roomsAnswer', choice: 2 }, 2000);
  apply(r, inRoom('c', 0, 'Cy'), { t: 'roomsAnswer', choice: 1 }, 2500);
  assert.deepEqual(breakoutView(r, 'abc-defg-hij', 'a', 2500).answer, { a: { choice: 1 }, name: 'Cy', at: 2500 });
  const pub = publicRoom(r, null, 2500).breakout;
  assert.deepEqual(pub.question.prompt, 'Which price first?');
  assert.deepEqual(pub.rooms[0].answer, { a: { choice: 1 }, at: 2500 });
  assert.equal(pub.rooms[1].answer, null);
  r.breakout.called = 3000;
  assert.match(apply(r, inRoom('a', 0), { t: 'roomsAnswer', choice: 2 }, 4000).error, /called back/);
});

test('a question asked of each person is answered by everyone in the room, shown with no names', () => {
  const r = launched('each', { kind: 'scale', prompt: 'How sure are you?', points: 5 });
  apply(r, inRoom('a', 0, 'Ana'), { t: 'roomsAnswer', choice: 4 }, 2000);
  apply(r, inRoom('c', 0, 'Cy'), { t: 'roomsAnswer', choice: 2 }, 2100);
  apply(r, inRoom('a', 0, 'Ana'), { t: 'roomsAnswer', choice: 5 }, 2200);
  assert.deepEqual(breakoutView(r, 'abc-defg-hij', 'a', 2300).myAnswer, { choice: 5 });
  assert.equal(breakoutView(r, 'abc-defg-hij', 'a', 2300).answer, null);
  const each = publicRoom(r, null, 2300).breakout.rooms[0].each;
  assert.deepEqual(each, [{ choice: 5 }, { choice: 2 }]);
  assert.equal(JSON.stringify(each).includes('Ana'), false);
  assert.deepEqual(hostRooms(r, {}).answered[0].sort(), ['Ana', 'Cy']);
});

test('without an open question, a launch asks nothing, whatever the host sent', () => {
  const r = launched('room');
  assert.equal(breakoutView(r, 'abc-defg-hij', 'a', 1500).question, null);
});
