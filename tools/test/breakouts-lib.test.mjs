import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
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
