// Sending content into an open room's breakout rooms (ADDON-DESIGN.md,
// "Sending content into the rooms (B5, December 9, 2026)"). Ben, December 5,
// 2026: "I'd really like to be able to launch any kind of content into a
// breakout, including workbooks, boards, or other question types."
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { apply, blank, publicRoom, breakoutView, hostRooms, cleanSend, SEND } from '../rooms/room-logic.js';

const L1 = 'https://meet.google.com/abc-defg-hij', L2 = 'https://meet.google.com/klm-nopq-rst';
const H = { pid: 'h', name: 'Ben', isHere: () => true };
const present = [{ id: 'h', name: 'Ben' }, { id: 'a', name: 'Ana' }, { id: 'b', name: 'Bo' }, { id: 'c', name: 'Cy' }];
const keep = (x) => x;
const inRoom = (pid, room, name) => ({ pid, name: name || pid, isHere: () => true, room });
function launched() {
  const r = blank();
  apply(r, { ...H, name: 'Ben' }, { t: 'start', title: 'Hello' }, 1);
  apply(r, { ...H, present }, { t: 'groups', links: [L1, L2], names: ['Pricing', 'Onboarding'], prompts: ['', ''], minutes: 10 }, 1000, { shuffle: keep });
  return r;
}
const send = (r, to, what, now) => apply(r, H, { t: 'roomsSend', to, what }, now || 2000);
const Q = { kind: 'question', by: 'room', q: { kind: 'choice', prompt: 'Which price first?', choices: ['Per seat', 'Flat'] } };

test('every kind is cleaned to its limits, and anything else is refused', () => {
  assert.match(cleanSend({ kind: 'nope' }).error, /cannot be sent/);
  assert.match(cleanSend({ kind: 'question', by: 'all', q: Q.q }).error, /each person or of the room/);
  assert.match(cleanSend({ kind: 'question', by: 'each', q: { kind: 'choice', prompt: 'One?', choices: ['A'] } }).error, /two choices/);
  assert.deepEqual(cleanSend(Q).q, { kind: 'choice', prompt: 'Which price first?', choices: ['Per seat', 'Flat'], points: null, by: 'room' });
  assert.deepEqual(cleanSend({ kind: 'board' }), { kind: 'board', board: null, name: 'Blank' });
  assert.deepEqual(cleanSend({ kind: 'board', name: 'Two columns', board: { shape: 'columns', labels: ['Keep', 'Change'] } }).board, { shape: 'columns', labels: ['Keep', 'Change'] });
  assert.match(cleanSend({ kind: 'workbook', title: 'W', blocks: [] }).error, /nothing to answer/);
  assert.equal(cleanSend({ kind: 'workbook', title: 'Our plan', blocks: [{ type: 'free', text: 'What first?' }] }).blocks[0].key, 'b1');
  assert.equal(cleanSend({ kind: 'slide', title: 'One', text: 'x'.repeat(9000) }).text.length, SEND.slide);
  assert.match(cleanSend({ kind: 'slide', text: '  ' }).error, /empty/);
  assert.match(cleanSend({ kind: 'site', url: 'http://example.org' }).error, /cannot be shown/);
  assert.match(cleanSend({ kind: 'site', url: 'https://humanshaped.org/x' }).error, /cannot be shown/);
  assert.deepEqual(cleanSend({ kind: 'site', url: 'https://example.org/plan' }), { kind: 'site', url: 'https://example.org/plan', name: 'example.org' });
  assert.match(cleanSend({ kind: 'model', url: 'https://example.org/' }).error, /Ideas at Play/);
  assert.deepEqual(cleanSend({ kind: 'model', url: 'https://ideasatplay.org/play/base-rates?v=3', name: 'Base rates', use: 'together' }),
    { kind: 'model', url: 'https://ideasatplay.org/play/base-rates?v=3', name: 'Base rates', use: 'together' });
  assert.equal(cleanSend({ kind: 'model', url: 'https://ideasatplay.org/play/base-rates?v=3', use: 'lead' }).use, 'own', 'no leader is in a room to lead it');
});

test('only the host sends, while the rooms run, to every room or to one', () => {
  const r = launched();
  assert.match(apply(r, inRoom('a', 0), { t: 'roomsSend', to: null, what: Q }, 2000).error, /Only the host/);
  assert.match(send(r, 7, Q).error, /closed/);
  assert.equal(send(r, 1, { kind: 'site', url: 'https://example.org/plan' }).room, true);
  assert.equal(breakoutView(r, 'abc-defg-hij', 'a', 2000).sent, null, 'a room never sees what another room was sent');
  assert.deepEqual(breakoutView(r, 'klm-nopq-rst', 'b', 2000).sent, { id: breakoutView(r, 'klm-nopq-rst', 'b', 2000).sent.id, every: false, at: 2000, kind: 'site', url: 'https://example.org/plan', name: 'example.org' });
  assert.equal(send(r, null, { kind: 'slide', title: 'Price', text: '# Price\n\nOne price for everyone?' }, 3000).room, true);
  const a = breakoutView(r, 'abc-defg-hij', 'a', 3000).sent, b = breakoutView(r, 'klm-nopq-rst', 'b', 3000).sent;
  assert.equal(a.kind, 'slide'); assert.equal(a.every, true); assert.equal(b.kind, 'slide');
  assert.equal(Object.keys(r.breakout.sends).length, 1, 'content sent to every room is kept once');
  // Everyone else in the main call reads only what kind each room was sent.
  assert.deepEqual(publicRoom(r, null, 3000).breakout.rooms.map((x) => x.sent), [{ kind: 'slide', title: 'Price', every: true, at: 3000 }, { kind: 'slide', title: 'Price', every: true, at: 3000 }]);
  apply(r, H, { t: 'roomsBack' }, 4000);
  apply(r, H, { t: 'roomsBack' }, 4100);
  assert.match(send(r, null, Q, 4200).error, /coming back/);
});

test('a question sent to one room is that room\'s to answer, the way it was asked', () => {
  const r = launched();
  send(r, 0, Q);
  const v = breakoutView(r, 'abc-defg-hij', 'a', 2000);
  assert.equal(v.question.prompt, 'Which price first?');
  assert.equal(v.question.by, 'room');
  assert.equal(breakoutView(r, 'klm-nopq-rst', 'b', 2000).question, null);
  assert.equal(apply(r, inRoom('a', 0, 'Ana'), { t: 'roomsAnswer', choice: 2 }, 2100).room, true);
  assert.deepEqual(breakoutView(r, 'abc-defg-hij', 'c', 2100).answer, { a: { choice: 2 }, name: 'Ana', at: 2100 });
  assert.equal(apply(r, inRoom('b', 1, 'Bo'), { t: 'roomsAnswer', body: 'Our own words' }, 2200).room, true, 'the other room still answers in words');
  const pub = publicRoom(r, null, 2200).breakout.rooms;
  assert.equal(pub[0].asked.prompt, 'Which price first?');
  assert.equal(pub[1].asked, null);
  // A new question to the room keeps the old answer for the leader and starts afresh.
  send(r, 0, { kind: 'question', by: 'each', q: { kind: 'words', prompt: 'One word for it?' } }, 3000);
  assert.equal(breakoutView(r, 'abc-defg-hij', 'a', 3000).answer, null);
  apply(r, inRoom('a', 0, 'Ana'), { t: 'roomsAnswer', body: 'fair' }, 3100);
  assert.deepEqual(publicRoom(r, null, 3100).breakout.rooms[0].each, [{ body: 'fair' }]);
  assert.deepEqual(hostRooms(r, {}).kept[0].map((k) => [k.question.prompt, k.answer.a.choice]), [['Which price first?', 2]]);
});

test('a workbook sent to a room is answered by the room together, within its limit', () => {
  const r = launched();
  send(r, null, { kind: 'workbook', title: 'Our plan', blocks: [{ type: 'free', text: 'What first?' }, { type: 'choice', text: 'Which?', choices: ['A', 'B'] }, { type: 'free', text: 'Why?' }] });
  assert.equal(breakoutView(r, 'abc-defg-hij', 'a', 2000).wb.title, 'Our plan');
  assert.equal(apply(r, inRoom('a', 0, 'Ana'), { t: 'roomsWb', key: 'b1', value: 'Talk to five people' }, 2100).room, true);
  assert.equal(apply(r, inRoom('c', 0, 'Cy'), { t: 'roomsWb', key: 'b2', value: [1] }, 2200).room, true);
  assert.match(apply(r, inRoom('a', 0), { t: 'roomsWb', key: 'b9', value: 'x' }, 2300).error, /could not be read/);
  assert.equal(apply(r, inRoom('a', 0), { t: 'roomsWb', key: 'b3', value: 'y'.repeat(4000) }, 2300).room, true);
  assert.match(apply(r, inRoom('a', 0), { t: 'roomsWb', key: 'b1', value: 'x'.repeat(SEND.wbRoom) }, 2300).error, /more than/);
  apply(r, inRoom('a', 0), { t: 'roomsWb', key: 'b3', value: '' }, 2300);
  assert.deepEqual(breakoutView(r, 'abc-defg-hij', 'a', 2300).wb.a, { b1: 'Talk to five people', b2: [1], b3: '' });
  assert.deepEqual(breakoutView(r, 'klm-nopq-rst', 'b', 2300).wb.a, {}, 'each room answers its own copy');
  // The main call reads only how many blocks a room answered; the host reads the answers, and each workbook once.
  assert.deepEqual(publicRoom(r, null, 2300).breakout.rooms[0].wb, { title: 'Our plan', answered: 3 });
  const h = hostRooms(r, {});
  assert.deepEqual(h.wb[0].a, { b1: 'Talk to five people', b2: [1], b3: '' });
  assert.equal(h.wb[0].id, h.wb[1].id);
  assert.deepEqual(Object.keys(h.wbSends), [h.wb[0].id]);
  apply(r, H, { t: 'roomsBack' }, 2400); apply(r, H, { t: 'roomsBack' }, 2500);
  assert.match(apply(r, inRoom('a', 0), { t: 'roomsWb', key: 'b1', value: 'late' }, 2600).error, /called back/);
});

test('a room\'s own call keeps a shared model\'s state, which anyone there may move', () => {
  const call = blank();
  assert.equal(apply(call, inRoom('a', 0), { t: 'mstate', state: '{"n":1}' }, 2000, { linked: true }).room, true);
  assert.equal(publicRoom(call, null, 2000).mstate.state, '{"n":1}');
  assert.match(apply(call, inRoom('a', 0), { t: 'mstate', state: 'not json' }, 2100, { linked: true }).error, /could not be shared/);
  assert.match(apply(blank(), inRoom('a', 0), { t: 'mstate', state: '{"n":1}' }, 2000).error, /No shared model/, 'an unlinked call takes none');
});

// Rooms only (Ben, December 9, 2026, multiple choice: "Rooms only"): a
// question sent into the rooms lives with the breakout, never as the main
// call's question, in a Drive session as in a cohort.
test('rooms only: a question sent to the rooms is never the main call’s question', () => {
  const r = launched();
  const show = r.show;
  send(r, null, Q, 2000);
  send(r, 1, { kind: 'question', by: 'each', q: { kind: 'words', prompt: 'One word for it?' } }, 2100);
  assert.equal(r.question == null, true, 'the main call has no question of its own');
  assert.equal(publicRoom(r, null, 2100).question, null, 'so no panel in the main call sees one open');
  assert.equal(publicRoom(r, null, 2100).summary, null);
  assert.equal(r.show, show, 'the main stage stays where it was');
  assert.equal(breakoutView(r, 'klm-nopq-rst', 'b', 2100).question.prompt, 'One word for it?');
  assert.equal(breakoutView(r, 'abc-defg-hij', 'a', 2100).question.prompt, 'Which price first?');
  // A question the main call asks meanwhile stays the main call's alone.
  apply(r, H, { t: 'ask', kind: 'words', prompt: 'What did you hear?' }, 2200);
  send(r, 0, { kind: 'question', by: 'room', q: { kind: 'words', prompt: 'Our pick?' } }, 2300);
  assert.equal(publicRoom(r, null, 2300).question.prompt, 'What did you hear?');
  assert.equal(breakoutView(r, 'abc-defg-hij', 'a', 2300).question.prompt, 'Our pick?');
  // Its answers come back under the room, never beside the main call's.
  apply(r, inRoom('a', 0, 'Ana'), { t: 'roomsAnswer', body: 'Flat' }, 2400);
  assert.deepEqual(publicRoom(r, null, 2400).summary, { total: 0, words: [] });
  assert.deepEqual(publicRoom(r, null, 2400).breakout.rooms[0].answer.a, { body: 'Flat' });
});
