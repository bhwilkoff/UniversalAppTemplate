// Countdown, then end room calls (ADDON-DESIGN.md, The rooms, rule 16, and
// Open rooms, rule 21; Ben, December 9, 2026: "Countdown, then end room
// calls"): which rooms' calls end, and when.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const L = createRequire(import.meta.url)('../../assets/breakouts-lib.js');

const T = Date.parse('2026-12-09T15:00:00Z');
const A = 'https://meet.google.com/aaa-bbbb-ccc', B = 'https://meet.google.com/ddd-eeee-fff', P = 'https://meet.google.com/ppp-pppp-ppp';
const rooms = [
  { id: 'r1', url: A, appMade: true, own: null },
  { id: 'r2', url: B, appMade: true, own: null },
  { id: 'r3', url: P, appMade: false, own: null }
];

test('before zero, no room call ends', () => {
  assert.deepEqual(L.callsToEnd(rooms, { ends: T + 30000, called: false }, {}, T), []);
});

test('at zero, every call the app made ends, and a pasted call never does', () => {
  assert.deepEqual(L.callsToEnd(rooms, { ends: T, called: false }, {}, T), [{ id: 'r1', code: 'aaa-bbbb-ccc' }, { id: 'r2', code: 'ddd-eeee-fff' }]);
  assert.deepEqual(L.callsToEnd(rooms, { ends: null, called: true }, {}, T).map((x) => x.id), ['r1', 'r2']);
});

test('a room given more time is not ended at this call back, only at its own zero', () => {
  const more = rooms.map((r) => (r.id === 'r2' ? Object.assign({}, r, { own: T + 5 * 60000 }) : r));
  assert.deepEqual(L.callsToEnd(more, { ends: T, called: false }, {}, T).map((x) => x.id), ['r1']);
  assert.deepEqual(L.callsToEnd(more, { ends: null, called: true }, {}, T).map((x) => x.id), ['r1'], 'Call everyone back now does not end it either');
  assert.deepEqual(L.callsToEnd(more, { ends: T, called: false }, { r1: true }, T + 5 * 60000).map((x) => x.id), ['r2']);
  assert.equal(L.nextEnd(more, { ends: T, called: false }, { r1: true }, T + 1000), T + 5 * 60000);
});

test('an own end the shared clock has passed is the shared clock again', () => {
  const c = L.roomClock(T + 10 * 60000, false, T + 5 * 60000, T);
  assert.equal(c.own, false);
  assert.equal(c.ends, T + 10 * 60000);
  assert.equal(L.callsToEnd([{ id: 'r1', url: A, appMade: true, own: T + 5 * 60000 }], { ends: T + 10 * 60000 }, {}, T + 6 * 60000).length, 0);
});

test('a call already tried is never asked again', () => {
  assert.deepEqual(L.callsToEnd(rooms, { ends: T }, { r1: true, r2: true }, T + 60000), []);
  assert.equal(L.nextEnd(rooms, { ends: T + 30000 }, { r1: true, r2: true }, T), null);
});

test('the next ending is the soonest running room clock of a call the app made', () => {
  assert.equal(L.nextEnd(rooms, { ends: T + 30000 }, {}, T), T + 30000);
  assert.equal(L.nextEnd(rooms, { ends: null }, {}, T), null, 'no end set: nothing to time');
});

test('ending marks each call tried before asking, and never asks twice', async () => {
  const asked = [], tried = {};
  const drive = { endCall: (t, code) => { asked.push(code); return code === 'ddd-eeee-fff' ? Promise.reject(Object.assign(new Error('Google said no'), { status: 403 })) : Promise.resolve({ ended: true }); } };
  const due = L.callsToEnd(rooms, { ends: T }, tried, T);
  const out = await L.endCalls(drive, 'tok', due, tried);
  assert.deepEqual(asked, ['aaa-bbbb-ccc', 'ddd-eeee-fff']);
  assert.deepEqual(out, [{ id: 'r1', ended: true, why: null }, { id: 'r2', ended: false, why: 'Google said no' }]);
  assert.deepEqual(L.callsToEnd(rooms, { ends: T }, tried, T + 1000), [], 'a refusal is not retried');
  assert.equal(L.endedWords(out, (id) => (id === 'r2' ? 'Room 2' : 'Room 1')), 'Room 2’s call is still open: Google said no.');
});

test('with no token nothing is asked, and the rooms are said to stay open', async () => {
  const tried = {}, drive = { endCall: () => { throw new Error('asked'); } };
  const out = await L.endCalls(drive, null, [{ id: 'r1', code: 'aaa-bbbb-ccc' }], tried);
  assert.equal(out[0].ended, false);
  assert.equal(out[0].why, L.NO_PERMISSION);
  assert.equal(tried.r1, true);
});

test('the countdown words are plain, and only a call that ends says so', () => {
  assert.equal(L.countdownWords(30, true), 'Back to the main call in 0:30. This room’s call ends then.');
  assert.equal(L.countdownWords(7.2, false), 'Back to the main call in 0:08.');
});

test('Add 5 minutes gives a room its own end five minutes past its clock', () => {
  assert.equal(L.moreFor(T + 20000, null, T, 5), T + 20000 + 5 * 60000);
  assert.equal(L.moreFor(T + 20000, T + 60000, T, 5), T + 60000 + 5 * 60000, 'a second press adds to its own end');
  assert.equal(L.moreFor(T - 1000, null, T, 5), T + 5 * 60000, 'after zero, from now');
});

test('rooms asking for more time are read from waiting time requests', () => {
  const g = [{ id: 'g1', name: 'Room 1', group_members: [{ user_id: 'u1' }] }, { id: 'g2', name: 'Room 2', group_members: [{ user_id: 'u2' }] }];
  const asks = L.timeAsks(g, [{ id: 'q', kind: 'time', state: 'waiting', user_id: 'u2', body: 'Room 2', created_at: 'x' }, { kind: 'help', state: 'waiting', user_id: 'u1' }, { kind: 'time', state: 'done', user_id: 'u1' }]);
  assert.deepEqual(asks.map((a) => a.group.id), ['g2']);
});

// Ben, December 9, 2026, on End breakouts: "Yes, end them too".
test('End breakouts ends every call the app made at once, even with time left', () => {
  const r = [{ id: 'r1', url: A, appMade: true, own: T + 600000 }, rooms[1], rooms[2]];
  assert.deepEqual(L.callsToEnd(r, { ends: T + 300000, called: false }, { r2: true }, T, true), [{ id: 'r1', code: 'aaa-bbbb-ccc' }]);
});
