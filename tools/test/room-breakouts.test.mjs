// An open room's breakouts (ADDON-DESIGN.md, Open rooms, rule 11 and after):
// the main call's room keeps what the rooms share and hands each room's
// panels their part.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { apply, blank, publicRoom, breakoutView, hostRooms, breakoutPhase, roomOfCode, breakoutCodes, noteSeen, BREAKOUT } from '../rooms/room-logic.js';

const L1 = 'https://meet.google.com/abc-defg-hij', L2 = 'https://meet.google.com/klm-nopq-rst';
const H = { pid: 'h', name: 'Ben', isHere: () => true };
const present = [{ id: 'h', name: 'Ben' }, { id: 'a', name: 'Ana' }, { id: 'b', name: 'Bo' }, { id: 'c', name: 'Cy' }];
const keep = (x) => x;
function launched(extra) {
  const r = blank();
  apply(r, H, { t: 'start', title: 'Hello' }, 1);
  apply(r, { ...H, present }, Object.assign({ t: 'groups', links: [L1, L2], names: ['Pricing', ''], prompts: ['Agree on one price', ''], minutes: 10 }, extra || {}), 1000, { shuffle: keep });
  return r;
}
const inRoom = (pid, room, name) => ({ pid, name: name || pid, isHere: () => true, room });

test('a launch names its rooms, starts their clock, and puts the rooms on the stage', () => {
  const r = launched();
  const b = publicRoom(r, null, 2000).breakout;
  assert.deepEqual(b.rooms.map((x) => [x.name, x.prompt, x.members]), [['Pricing', 'Agree on one price', ['a', 'c']], ['Room 2', '', ['b']]]);
  assert.equal(b.endsAt, 1000 + 10 * 60000);
  assert.equal(b.back, true);
  assert.equal(r.show, 'rooms');
  assert.deepEqual(breakoutCodes(r), ['abc-defg-hij', 'klm-nopq-rst']);
  assert.equal(roomOfCode(r, 'klm-nopq-rst'), 1);
  assert.equal(roomOfCode(r, 'zzz-zzzz-zzz'), -1);
  assert.equal(launched({ back: false }).breakout.back, false);
  assert.equal(launched({ minutes: 0 }).breakout.endsAt, null);
});

test('a room\'s panel sees its own card, and nothing of another room', () => {
  const r = launched();
  const v = breakoutView(r, 'abc-defg-hij', 'a', 2000);
  assert.equal(v.on, true);
  assert.equal(v.name, 'Pricing');
  assert.deepEqual(v.with, ['Cy']);
  assert.equal(v.mine, true);
  assert.equal(v.phase, 'running');
  assert.equal(breakoutView(r, 'abc-defg-hij', 'b', 2000).mine, false);
  assert.deepEqual(breakoutView(r, 'zzz-zzzz-zzz', 'a', 2000), { on: false });
  assert.deepEqual(breakoutView(blank(), 'abc-defg-hij', 'a', 2000), { on: false });
});

test('a message goes to every room or to one room, newest first, and only from the host', () => {
  const r = launched();
  assert.match(apply(r, inRoom('a', 0), { t: 'roomsNote', body: 'hi' }, 2000).error, /Only the host/);
  assert.match(apply(r, H, { t: 'roomsNote', body: '   ' }, 2000).error, /Write/);
  apply(r, H, { t: 'roomsNote', body: 'Five minutes in', to: null }, 3000);
  apply(r, H, { t: 'roomsNote', body: 'Pricing: pick one', to: 0 }, 4000);
  assert.deepEqual(breakoutView(r, 'abc-defg-hij', 'a', 5000).notes.map((n) => [n.to, n.body]), [['room', 'Pricing: pick one'], ['all', 'Five minutes in']]);
  assert.deepEqual(breakoutView(r, 'klm-nopq-rst', 'b', 5000).notes.map((n) => n.to), ['all']);
  assert.match(apply(r, H, { t: 'roomsNote', body: 'x', to: 9 }, 5000).error, /closed/);
  assert.equal(apply(r, H, { t: 'roomsNote', body: 'x'.repeat(500) }, 6000).room, true);
  assert.equal(r.breakout.notes.all.body.length, BREAKOUT.note);
});

test('call back gives the rooms thirty seconds, then is at once; time up brings everyone back', () => {
  const r = launched();
  assert.match(apply(r, inRoom('a', 0), { t: 'roomsBack' }, 2000).error, /Only the host/);
  apply(r, H, { t: 'roomsBack' }, 2000);
  assert.equal(r.breakout.endsAt, 2000 + 30000);
  assert.deepEqual(breakoutPhase(r.breakout, 2000), { phase: 'running', because: null });
  assert.deepEqual(breakoutPhase(r.breakout, 32000), { phase: 'back', because: 'time' });
  const s = launched();
  s.breakout.endsAt = 20000;
  apply(s, H, { t: 'roomsBack' }, 2000);
  assert.deepEqual(breakoutPhase(s.breakout, 2001), { phase: 'back', because: 'called' });
  const n = launched({ minutes: 0 });
  apply(n, H, { t: 'roomsBack' }, 2000);
  assert.equal(n.breakout.endsAt, 32000);
});

test('Add 5 minutes adds to the clock, or starts one, and not once the rooms are coming back', () => {
  const r = launched();
  apply(r, H, { t: 'roomsMore' }, 2000);
  assert.equal(r.breakout.endsAt, 1000 + 15 * 60000);
  const n = launched({ minutes: 0 });
  apply(n, H, { t: 'roomsMore' }, 2000);
  assert.equal(n.breakout.endsAt, 2000 + 5 * 60000);
  n.breakout.called = 3000;
  assert.match(apply(n, H, { t: 'roomsMore' }, 4000).error, /coming back/);
});

test('a room asks the host to come; the host says they are going; only who asked takes it back', () => {
  const r = launched();
  assert.match(apply(r, { pid: 'x', isHere: () => true }, { t: 'roomsHelp', on: true }, 2000).error, /not open/);
  apply(r, inRoom('a', 0, 'Ana'), { t: 'roomsHelp', on: true }, 2000);
  apply(r, inRoom('c', 0, 'Cy'), { t: 'roomsHelp', on: true }, 2500);
  assert.equal(r.breakout.help[0].by, 'a');
  assert.deepEqual(breakoutView(r, 'abc-defg-hij', 'a', 3000).help, { mine: true, going: null });
  assert.deepEqual(breakoutView(r, 'abc-defg-hij', 'c', 3000).help, { mine: false, going: null });
  apply(r, inRoom('c', 0), { t: 'roomsHelp', on: false }, 3000);
  assert.ok(r.breakout.help[0], 'someone else cannot take it back');
  assert.match(apply(r, inRoom('a', 0), { t: 'roomsGoing', room: 0 }, 3000).error, /Only the host/);
  apply(r, H, { t: 'roomsGoing', room: 0 }, 4000);
  assert.equal(breakoutView(r, 'abc-defg-hij', 'c', 5000).help.going, 'Ben');
  assert.deepEqual(hostRooms(r, {}).help.map((h) => [h.room, h.name, h.going]), [[0, 'Ana', 'Ben']]);
  apply(r, H, { t: 'roomsDone', room: 0 }, 6000);
  assert.equal(breakoutView(r, 'abc-defg-hij', 'a', 6000).help, null);
  apply(r, inRoom('a', 0), { t: 'roomsHelp', on: true }, 7000);
  apply(r, inRoom('a', 0), { t: 'roomsHelp', on: false }, 8000);
  assert.equal(r.breakout.help[0], undefined);
  assert.match(apply(r, H, { t: 'roomsGoing', room: 1 }, 8000).error, /no longer asking/);
});

test('a room marks one thing to show until the call back, and empty takes it back', () => {
  const r = launched();
  apply(r, inRoom('a', 0), { t: 'roomsMark', text: '  One price for everyone.  ' }, 2000);
  assert.deepEqual(publicRoom(r, null, 2000).breakout.rooms[0].mark, { text: 'One price for everyone.', at: 2000 });
  apply(r, inRoom('c', 0), { t: 'roomsMark', text: '' }, 2500);
  assert.equal(publicRoom(r, null, 2500).breakout.rooms[0].mark, null);
  apply(r, inRoom('c', 0), { t: 'roomsMark', text: 'https://example.org/app' }, 3000);
  r.breakout.called = 3500;
  assert.match(apply(r, inRoom('a', 0), { t: 'roomsMark', text: 'late' }, 4000).error, /called back/);
  assert.equal(breakoutView(r, 'abc-defg-hij', 'a', 4000).canMark, false);
  assert.equal(r.breakout.marks[0].text, 'https://example.org/app');
});

test('the host sees who has Human Shaped open in each room, and who came back early', () => {
  const r = launched();
  assert.equal(noteSeen(r, 0, 'a', 2000), true);
  assert.equal(noteSeen(r, 0, 'a', 3000), false);
  noteSeen(r, 0, 'c', 2000);
  const h = hostRooms(r, { rooms: { 0: ['c', 'c'], 1: [] }, main: ['h', 'a', 'b'] });
  assert.deepEqual(h.here, [['c'], []]);
  assert.deepEqual(h.back, [['a'], []], 'Bo never went, so Bo is not back');
  assert.equal(hostRooms(blank(), {}), null);
});

test('End breakouts lets the calls go and keeps what the rooms marked for the debrief', () => {
  const r = launched();
  apply(r, inRoom('a', 0), { t: 'roomsMark', text: 'One price' }, 2000);
  apply(r, inRoom('a', 0), { t: 'roomsHelp', on: true }, 2000);
  apply(r, H, { t: 'groups', open: false }, 3000);
  assert.equal(r.groups, null);
  assert.deepEqual(breakoutCodes(r), []);
  assert.deepEqual(breakoutView(r, 'abc-defg-hij', 'a', 3000), { on: false });
  const b = publicRoom(r, null, 3000).breakout;
  assert.equal(b.phase, 'ended');
  assert.equal(b.rooms[0].mark.text, 'One price');
  assert.deepEqual(hostRooms(r, {}).help, []);
  apply(r, H, { t: 'roomsUp', room: 0 }, 4000);
  assert.equal(r.breakout.up, 0);
  assert.equal(r.breakout.shown[0], true);
  apply(r, H, { t: 'roomsUp', room: null }, 5000);
  assert.equal(r.breakout.up, null);
  assert.equal(r.show, 'rooms');
  assert.match(apply(r, inRoom('a', 0), { t: 'roomsUp', room: 0 }, 5000).error, /Only the host/);
});

test('with no rooms, the breakout messages say so', () => {
  const r = blank();
  apply(r, H, { t: 'start' }, 1);
  assert.match(apply(r, H, { t: 'roomsBack' }, 2).error, /no breakout rooms/);
  assert.equal(publicRoom(r, null, 2).breakout, null);
});
