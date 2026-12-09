// Countdown, then end room calls, in an open room's relay (ADDON-DESIGN.md,
// Open rooms, rule 21): the relay keeps whether the host's panel made each
// room's call, a room's Ask for more time, and a room's own clock once the
// host adds time to it. The host's panel does the ending (BreakoutsLib).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { apply, blank, publicRoom, breakoutView, hostRooms, roomPhase, BREAKOUT } from '../rooms/room-logic.js';
const BL = createRequire(import.meta.url)('../../assets/breakouts-lib.js');

const L1 = 'https://meet.google.com/abc-defg-hij', L2 = 'https://meet.google.com/klm-nopq-rst';
const H = { pid: 'h', name: 'Ben', isHere: () => true };
const present = [{ id: 'h', name: 'Ben' }, { id: 'a', name: 'Ana' }, { id: 'b', name: 'Bo' }];
const inRoom = (pid, room) => ({ pid, name: pid, isHere: () => true, room });
function launched(extra) {
  const r = blank();
  apply(r, H, { t: 'start', title: 'Hello' }, 1);
  apply(r, { ...H, present }, Object.assign({ t: 'groups', links: [L1, L2], minutes: 10 }, extra || {}), 1000, { shuffle: (x) => x });
  return r;
}
const ZERO = 1000 + 10 * 60000;
// What the host's panel hands BreakoutsLib, from what the main call reads.
function hostCalls(r, now) {
  const b = publicRoom(r, null, now).breakout;
  return { rooms: b.rooms.map((x, i) => ({ id: i, url: x.link, appMade: x.appMade, own: x.ownEnds })), clock: { ends: b.endsAt, called: !!b.called } };
}

test('a launch from calls the host\'s panel made marks each room as the app\'s; pasted links do not', () => {
  assert.deepEqual(publicRoom(launched({ made: true }), null, 2000).breakout.rooms.map((x) => x.appMade), [true, true]);
  assert.deepEqual(publicRoom(launched(), null, 2000).breakout.rooms.map((x) => x.appMade), [false, false]);
  assert.equal(breakoutView(launched({ made: true }), 'abc-defg-hij', 'a', 2000).appMade, true);
});

test('at zero the host ends the calls it made, and a room given more time is not ended at this call back', () => {
  const r = launched({ made: true });
  assert.equal(apply(r, inRoom('b', 1), { t: 'roomsTime', on: true }, ZERO - 60000).room, true);
  assert.deepEqual(hostRooms(r, {}).time.map((x) => [x.room, x.by]), [[1, 'b']]);
  assert.equal(breakoutView(r, 'klm-nopq-rst', 'b', ZERO - 60000).time.mine, true);
  assert.match(apply(r, inRoom('b', 1), { t: 'roomsMore', room: 1 }, ZERO - 50000).error, /Only the host/);
  assert.equal(apply(r, H, { t: 'roomsMore', room: 1 }, ZERO - 50000).room, true);
  assert.deepEqual(hostRooms(r, {}).time, [], 'the ask is answered');
  // The host calls everyone back: thirty seconds, then zero.
  apply(r, H, { t: 'roomsBack' }, ZERO - 40000);
  const back = ZERO - 40000 + BREAKOUT.callBackMs;
  const c = hostCalls(r, back);
  assert.deepEqual(BL.callsToEnd(c.rooms, c.clock, {}, back).map((x) => x.code), ['abc-defg-hij']);
  assert.equal(roomPhase(r.breakout, 1, back).phase, 'running');
  const v = breakoutView(r, 'klm-nopq-rst', 'b', back);
  assert.equal(v.phase, 'running');
  assert.equal(v.endsAt, ZERO + BREAKOUT.moreS * 1000);
  assert.equal(apply(r, inRoom('b', 1), { t: 'roomsMark', text: 'Still going' }, back + 1000).room, true, 'the room still works');
  const at = ZERO + BREAKOUT.moreS * 1000;
  assert.deepEqual(BL.callsToEnd(c.rooms, c.clock, { 0: true }, at).map((x) => x.code), ['klm-nopq-rst'], 'at its own zero');
  assert.equal(breakoutView(r, 'klm-nopq-rst', 'b', at).phase, 'back');
});

test('pasted calls are never ended', () => {
  const r = launched();
  const c = hostCalls(r, ZERO);
  assert.deepEqual(BL.callsToEnd(c.rooms, c.clock, {}, ZERO), []);
});

test('Add 5 minutes for everyone makes a room\'s own end the rooms\' clock again', () => {
  const r = launched({ made: true });
  apply(r, H, { t: 'roomsMore', room: 0 }, ZERO - 60000);
  assert.equal(r.breakout.rooms[0].endsAt, ZERO + BREAKOUT.moreS * 1000);
  apply(r, H, { t: 'roomsMore' }, ZERO - 50000);
  assert.equal(r.breakout.rooms[0].endsAt, null);
});

test('only who asked takes the ask back, the host can say Not now, and a closed room cannot ask', () => {
  const r = launched({ made: true });
  apply(r, inRoom('a', 0), { t: 'roomsTime', on: true }, 2000);
  apply(r, inRoom('x', 0), { t: 'roomsTime', on: false }, 2100);
  assert.equal(hostRooms(r, {}).time.length, 1);
  apply(r, H, { t: 'roomsTimeNo', room: 0 }, 2200);
  assert.equal(hostRooms(r, {}).time.length, 0);
  assert.match(apply(r, inRoom('a', 0), { t: 'roomsTime', on: true }, ZERO + 1).error, /not open/);
});
