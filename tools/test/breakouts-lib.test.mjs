import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
const lib = createRequire(import.meta.url)('../../assets/breakouts-lib.js');

test('about four to a room, and never fewer than two rooms', () => {
  assert.equal(lib.roomCount(4), 2);
  assert.equal(lib.roomCount(30), 8);
  assert.equal(lib.roomCount(0), 2);
});
test('people are dealt evenly', () => {
  assert.deepEqual(lib.split(['a', 'b', 'c', 'd', 'e'], 2), [['a', 'c', 'e'], ['b', 'd']]);
});
test('a person has arrived once their add-on says it is in the room', () => {
  const g = { id: 'r1', group_members: [{ user_id: 'a' }, { user_id: 'b' }] };
  assert.deepEqual(lib.arrived(g, { a: [{ room: 'r1' }], b: [{ room: null }] }), { here: ['a'], total: 2 });
  assert.deepEqual(lib.arrived(g, {}), { here: [], total: 2 });
});

test('a random order is the same for the same seed, and different for another', () => {
  const ids = ['a', 'b', 'c', 'd', 'e', 'f'];
  const one = lib.shuffle(ids, 'part-1');
  assert.deepEqual(lib.shuffle(ids, 'part-1'), one);
  assert.deepEqual(one.slice().sort(), ids);
  assert.notDeepEqual(lib.shuffle(ids, 'part-2'), one);
});

test('the cohort’s groups become rooms for the people here, and newcomers join the smallest', () => {
  const groups = [{ name: 'Builders', members: ['a', 'b', 'c'] }, { name: 'Makers', members: ['d', 'e'] }, { name: 'Away', members: ['z'] }];
  const r = lib.fromGroups(groups, ['a', 'b', 'd', 'n']);
  assert.deepEqual(r.names, ['Builders', 'Makers']);
  assert.deepEqual(r.rooms, [['a', 'b'], ['d', 'n']]);
  assert.deepEqual(lib.fromGroups([], ['a']).rooms, [['a']]);
});

test('rooms kept as groups carry names, and an empty room is not kept', () => {
  assert.deepEqual(lib.toGroups([['a'], [], ['b', 'c']], ['  Front  row ', 'x', '']), [{ name: 'Front row', members: ['a'] }, { name: 'Group 3', members: ['b', 'c'] }]);
});

test('standing groups from the cohort page become groups breakouts can launch', () => {
  const rows = [
    { name: 'Roots', breakout: false, ended_at: null, group_members: [{ user_id: 'a' }, { user_id: 'b' }] },
    { name: 'Room 1', breakout: true, ended_at: null, group_members: [{ user_id: 'c' }] },
    { name: 'Old', breakout: false, ended_at: '2026-11-01', group_members: [{ user_id: 'd' }] },
    { name: 'Empty', breakout: false, ended_at: null, group_members: [] }
  ];
  assert.deepEqual(lib.standingGroups(rows), [{ name: 'Roots', members: ['a', 'b'] }]);
});

test('unplaced lists people here who are in no open room, once each', () => {
  const groups = [{ id: 'g1', group_members: [{ user_id: 'a' }, { user_id: 'b' }] }, { id: 'g2', group_members: [{ user_id: 'c' }] }];
  assert.deepEqual(lib.unplaced(groups, ['a', 'd', 'c', 'e', 'd']), ['d', 'e']);
  assert.deepEqual(lib.unplaced([], ['x']), ['x']);
  assert.deepEqual(lib.unplaced(groups, []), []);
});

test('suggestRoom picks the smallest room, then the emptiest one, then the first', () => {
  const g = (id, ids) => ({ id, group_members: ids.map((user_id) => ({ user_id })) });
  const groups = [g('g1', ['a', 'b', 'c']), g('g2', ['d', 'e']), g('g3', ['f', 'h'])];
  const presence = { d: [{ room: 'g2' }], e: [{ room: 'g2' }], f: [{ room: 'g3' }] };
  assert.equal(lib.suggestRoom(groups, presence), 'g3', 'same size, fewer arrived');
  assert.equal(lib.suggestRoom([g('g1', ['a']), g('g2', [])], {}), 'g2', 'smallest wins');
  assert.equal(lib.suggestRoom([], {}), null);
  // Negative control: a rule that ignored size would pick g2 or g3 by arrival alone.
  assert.notEqual(lib.suggestRoom([g('g1', []), g('g2', ['x'])], { x: [] }), 'g2');
});

test('rooms get a name each, Room N when left blank, and prompts only when one is written', () => {
  assert.deepEqual(lib.labels(3, ['  Pricing ', '', null], []), { names: ['Pricing', 'Room 2', 'Room 3'], prompts: null });
  assert.deepEqual(lib.labels(2, [], ['', ' Sketch  the first screen ']), { names: ['Room 1', 'Room 2'], prompts: ['', 'Sketch the first screen'] });
  assert.equal(lib.labels(1, ['x'.repeat(80)]).names[0].length, 60);
});

const kept = (id, name, session, ended, ids) => ({ id, name, session_id: session, ended_at: ended, breakout: true, group_members: ids.map((user_id) => ({ user_id })) });

test('the last launch is read from kept rooms, so any leader can launch it again', () => {
  const rows = [
    kept('a', 'Room 2', 's1', '2026-11-26T18:20:00Z', ['c']),
    kept('b', 'Room 1', 's1', '2026-11-26T18:20:00Z', ['a', 'b']),
    kept('c', 'Pairs', 's1', '2026-11-26T17:50:00Z', ['a', 'c']),
    kept('d', 'Room 1', 's2', '2026-12-03T18:10:00Z', ['b', 'c']),
    kept('e', 'Room 2', 's2', '2026-12-03T18:10:00Z', ['a']),
    { id: 'f', name: 'Roots', breakout: false, ended_at: null, group_members: [] },
    kept('g', 'Open', 's2', null, ['a'])
  ];
  const l = lib.launches(rows);
  assert.equal(l.length, 3, 'one launch per session and end time; open rooms and standing groups are not launches');
  assert.deepEqual(l[1].rooms.map((r) => r.name), ['Room 1', 'Room 2']);
  const pick = lib.toRelaunch(rows, 's2');
  assert.equal(pick.last.endedAt, '2026-12-03T18:10:00Z');
  assert.equal(pick.earlier.session, 's1');
  assert.equal(pick.earlier.endedAt, '2026-11-26T18:20:00Z', 'the newest launch of the earlier session');
  assert.equal(lib.toRelaunch(rows, 's3').last, null);
  assert.equal(lib.toRelaunch(rows, 's3').earlier.session, 's2');
  assert.deepEqual(lib.again(pick.earlier, ['a', 'c', 'n']), { rooms: [['a'], ['c']], names: ['Room 1', 'Room 2'] });
  assert.equal(lib.again(pick.earlier, ['z']), null);
});

test('someone who went to their room and is in the main call again counts as back; someone who never went does not', () => {
  const g = { id: 'g1', group_members: [{ user_id: 'a' }, { user_id: 'b' }, { user_id: 'c' }] };
  let been = lib.noteArrivals([g], { a: [{ room: 'g1' }], b: [{ room: 'g1' }], c: [{ room: null }] }, {}, 1000);
  assert.deepEqual(Object.keys(been).sort(), ['g1:a', 'g1:b']);
  been = lib.noteArrivals([g], { a: [{ room: 'g1' }] }, been, 5000);
  assert.equal(been['g1:a'], 1000, 'the first time seen is kept');
  const now = lib.whereNow(g, { a: [{ room: 'g1' }], b: [{ room: null }], c: [{ room: null }] }, been);
  assert.deepEqual(now, { here: ['a'], total: 3, back: ['b'] });
  assert.deepEqual(lib.whereNow(g, { b: [{ room: null }, { room: 'g1' }] }, been).back, [], 'a panel still in the room means not back');
});

test('a room’s last activity says what and when, and a room is quiet after a stretch with nothing', () => {
  const min = 60000, T = 10 * min;
  const ev = [{ what: 'Saved their workbook', at: T + 2 * min }, { what: 'Asked for help', at: T + 4 * min }, { what: 'Old', at: T - min }];
  assert.deepEqual(lib.roomActivity(ev, T, T + 5 * min, 5 * min), { text: 'Asked for help, 1 minute ago', quiet: false, quietText: null });
  assert.deepEqual(lib.roomActivity(ev, T, T + 10 * min, 5 * min), { text: 'Asked for help, 6 minutes ago', quiet: true, quietText: 'Nothing new for 6 minutes' });
  assert.deepEqual(lib.roomActivity([], T, T + 3 * min, 5 * min), { text: null, quiet: false, quietText: null });
  assert.equal(lib.roomActivity([ev[2]], T, T + 6 * min, 5 * min).quietText, 'Nothing yet after 6 minutes', 'activity before the launch does not count');
});

// The room-open notice stayed on learners' and guests' main stages after a
// normal call back (real call, December 4, 2026): that call back is the
// rooms' clock running out, with no together signal, so the rooms signal
// alone said the rooms were still open. It cleared only on Call everyone back
// now, which sends together.
test('the rooms are open only while their clock runs, not after a call back by the clock', () => {
  const t = Date.parse('2026-12-04T16:15:00Z');
  const rooms = (ends) => ({ rooms: { id: 'r1', ends_at: new Date(ends).toISOString() }, together: null });
  assert.equal(lib.roomsOpen(rooms(t + 60000), t), true);
  assert.equal(lib.roomsOpen(rooms(t - 1000), t), false, 'the clock ran out: everyone is called back');
  assert.equal(lib.roomsOpen({ rooms: null, together: { id: 'b1' } }, t), false, 'Call everyone back now');
  assert.equal(lib.roomsOpen({}, t), false);
  const src = readFileSync(new URL('../../assets/addon.js', import.meta.url), 'utf8');
  assert.match(src, /BL\.roomsOpen\(S\.signals\.state\(\), Date\.now\(\)\)/, 'the learner’s stage message asks roomsOpen, not whether a rooms signal exists');
});
