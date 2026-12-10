// A room's own end on its stages (ADDON-DESIGN.md, The rooms, rule 16, and
// Open rooms, rule 21; Ben, December 9, 2026: "Countdown, then end room
// calls"). A room given more time keeps running past the call back, so its
// own stage and the main call's The rooms follow its own end, read through
// BreakoutsLib.roomClock, never the shared clock alone.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const req = createRequire(import.meta.url);
const BL = req('../../assets/breakouts-lib.js');
const RV = req('../../assets/rooms-view-lib.js');
const A = req('../../assets/addon-lib.js');
const R = req('../../assets/room-lib.js');
const read = (p) => readFileSync(new URL('../../' + p, import.meta.url), 'utf8');

const T = Date.parse('2026-12-09T15:00:00Z');
const OWN = T + 5 * 60000;

test('a room’s own stage keeps running on its own end after the call back', () => {
  const back = { phase: 'back', because: 'called', endsAt: null };
  assert.deepEqual(BL.ownPhase(back, T - 1000, true, OWN, T), { phase: 'running', because: null, endsAt: OWN });
  assert.deepEqual(BL.ownPhase({ phase: 'back', because: 'time', endsAt: null }, T - 1000, false, OWN, T), { phase: 'running', because: null, endsAt: OWN });
  assert.deepEqual(BL.ownPhase(back, T - 1000, true, OWN, OWN + 1000), { phase: 'back', because: 'time', endsAt: null }, 'its own zero sends it back');
  assert.deepEqual(BL.ownPhase(back, T - 1000, true, null, T), back, 'a room with no time of its own follows the rooms');
  assert.deepEqual(BL.ownPhase({ phase: 'running', because: null, endsAt: T + 60000 }, T + 60000, false, OWN, T), { phase: 'running', because: null, endsAt: OWN }, 'while the rooms run its card counts to its own end');
  assert.deepEqual(BL.ownPhase({ phase: null }, null, false, OWN, T), { phase: null }, 'no rooms, nothing to keep running');
});

test('the room’s own stage says Come back only at its own zero', () => {
  const ph = BL.ownPhase({ phase: 'back', because: 'called', endsAt: null }, T - 1000, true, OWN, T);
  const v = A.roomStage({ inRoom: true, phase: ph.phase, because: ph.because, endsAt: ph.endsAt, board: null, sent: { kind: 'note', body: 'Keep going' } });
  assert.ok(!v || v.scene == null || v.scene.title !== 'Come back to the main call', 'not the way back while its time runs');
});

const rooms = [
  { id: 'a', name: 'Room 1', members: [], people: ['Ada'], items: [], pick: { kind: 'board' }, own: null },
  { id: 'b', name: 'Room 2', members: [], people: ['Bo'], items: [], pick: null, own: OWN }
];

test('the main call’s The rooms shows a room on its own time as still running, with its time left', () => {
  const v = RV.cards({ phase: 'debrief', endsAt: null, clock: { ends: T - 1000, called: true }, now: T, breakouts: BL, rooms });
  const a = v.rooms.find((r) => r.id === 'a'), b = v.rooms.find((r) => r.id === 'b');
  assert.equal(v.phase, 'debrief');
  assert.equal(a.running, undefined);
  assert.equal(a.pick, 'Their board');
  assert.equal(b.running, true);
  assert.equal(b.endsAt, OWN);
  assert.equal(b.pick, undefined, 'a room still working has nothing marked to show yet');
  const later = RV.cards({ phase: 'debrief', endsAt: null, clock: { ends: T - 1000, called: true }, now: OWN + 1000, breakouts: BL, rooms });
  assert.equal(later.rooms.find((r) => r.id === 'b').running, undefined, 'back with the others at its own zero');
});

test('while the rooms run, a room on its own time counts down to its own end', () => {
  const v = RV.cards({ phase: 'running', endsAt: T + 60000, clock: { ends: T + 60000, called: false }, now: T, breakouts: BL, rooms });
  assert.equal(v.rooms.find((r) => r.id === 'b').endsAt, OWN);
  assert.equal(v.rooms.find((r) => r.id === 'a').endsAt, undefined, 'the rooms’ clock is the header’s');
});

test('the stage message keeps a room’s own time', () => {
  const v = RV.cards({ phase: 'debrief', endsAt: null, clock: { ends: T - 1000, called: true }, now: T, breakouts: BL, rooms });
  const out = A.roomsOf(v).rooms.find((r) => r.name === 'Room 2');
  assert.equal(out.running, true);
  assert.equal(out.endsAt, OWN);
  assert.equal(A.roomsOf(v).rooms.find((r) => r.name === 'Room 1').running, undefined);
});

test('an open room’s The rooms reads each room’s own end from the relay', () => {
  const b = { at: T - 600000, endsAt: T - 1000, called: T - 1000, ended: null, back: true, shown: {}, notes: { all: null, each: {} }, question: null,
    rooms: [{ name: 'Room 1', prompt: '', members: [], names: [], ownEnds: null }, { name: 'Room 2', prompt: '', members: [], names: [], ownEnds: OWN }] };
  const v = R.roomsStage(b, null, T, RV, BL);
  assert.equal(v.rooms.phase, 'debrief');
  assert.equal(v.rooms.rooms.find((r) => r.name === 'Room 2').running, true);
  assert.equal(v.rooms.rooms.find((r) => r.name === 'Room 2').endsAt, OWN);
  assert.equal(R.roomsStage(Object.assign({}, b, { ended: T }), null, T, RV, BL).rooms.rooms.find((r) => r.name === 'Room 2').running, undefined, 'End breakouts ends it too');
});

test('the panels and the stage read a room’s own end', () => {
  assert.match(read('assets/addon.js'), /BL\.ownPhase\(/, 'the room’s own stage, answer, and stage offer');
  assert.match(read('assets/addon.js'), /own: g && g\.ends_at/, 'the cohort’s The rooms passes each room’s own end');
  assert.match(read('addon/stage/index.html'), /breakouts-lib\.js/, 'the stage loads the clock it reads');
  assert.match(read('assets/addon-stage.js'), /r\.running/, 'the stage draws a room on its own time as running');
});
