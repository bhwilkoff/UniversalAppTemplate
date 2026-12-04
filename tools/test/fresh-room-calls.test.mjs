import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const lib = createRequire(import.meta.url)('../../assets/breakouts-lib.js');
const root = new URL('../../', import.meta.url);
const read = (p) => readFileSync(new URL(p, root), 'utf8');

test('fresh calls are off unless the cohort turned them on, and never for standing rooms', () => {
  assert.equal(lib.freshRooms({ details: {} }, false), false);
  assert.equal(lib.freshRooms({}, false), false);
  assert.equal(lib.freshRooms(null, false), false);
  assert.equal(lib.freshRooms({ details: { fresh_rooms: 'yes' } }, false), false);
  assert.equal(lib.freshRooms({ details: { fresh_rooms: true } }, false), true);
  assert.equal(lib.freshRooms({ details: { fresh_rooms: true } }, true), false);
});

test('the switch keeps every other cohort setting', () => {
  assert.deepEqual(lib.withFresh({ panel: 'old' }, true), { panel: 'old', fresh_rooms: true });
  assert.deepEqual(lib.withFresh({ panel: 'old', fresh_rooms: true }, false), { panel: 'old' });
  assert.deepEqual(lib.withFresh(null, true), { fresh_rooms: true });
  const d = { any_call: true };
  lib.withFresh(d, true);
  assert.deepEqual(d, { any_call: true });
});

test('each room asks Google for an open call', () => {
  assert.deepEqual(lib.spaceRequest(), { config: { accessType: 'OPEN' } });
});

test('a call is taken only from a Meet address', () => {
  assert.equal(lib.spaceLink({ name: 'spaces/x', meetingUri: 'https://meet.google.com/abc-defg-hij', meetingCode: 'abc-defg-hij' }), 'https://meet.google.com/abc-defg-hij');
  assert.equal(lib.spaceLink({ meetingUri: 'https://evil.example/abc-defg-hij' }), null);
  assert.equal(lib.spaceLink({ meetingUri: 'https://meet.google.com/abc-defg-hij?x=1' }), null);
  assert.equal(lib.spaceLink({}), null);
  assert.equal(lib.spaceLink(null), null);
});

test('fresh links come for every room, distinct, or not at all', () => {
  const a = { meetingUri: 'https://meet.google.com/aaa-bbbb-ccc' }, b = { meetingUri: 'https://meet.google.com/ddd-eeee-fff' };
  assert.deepEqual(lib.freshLinks([a, b], 2), [a.meetingUri, b.meetingUri]);
  assert.equal(lib.freshLinks([a], 2), null);
  assert.equal(lib.freshLinks([a, {}], 2), null);
  assert.equal(lib.freshLinks([a, a], 2), null);
  assert.equal(lib.freshLinks(null, 2), null);
  assert.equal(lib.freshLinks([], 0), null);
});

test('the launch carries links only when there are fresh calls', () => {
  const base = { session: 's', rooms: [['a']], names: ['Room 1'] };
  assert.deepEqual(lib.launchArgs(base, null), base);
  assert.deepEqual(lib.launchArgs(base, ['https://meet.google.com/aaa-bbbb-ccc']), Object.assign({}, base, { links: ['https://meet.google.com/aaa-bbbb-ccc'] }));
  assert.equal('links' in base, false);
});

test('the leader panel offers the switch and falls back to the saved links in one line', () => {
  const src = read('assets/breakouts.js');
  assert.match(src, /Fresh calls for each room/);
  assert.match(src, /L\.SAVED_LINKS/);
  assert.match(src, /L\.freshRooms\(/);
  assert.equal(lib.SAVED_LINKS, 'The rooms used the saved links.');
});

test('the migration takes links and keeps the pool path and its guards', () => {
  const sql = read('supabase/migrations/20261204020000_fresh_room_calls.sql');
  assert.match(sql, /links jsonb default null/);
  assert.match(sql, /private\.teaches\(c\)/);
  assert.match(sql, /private\.not_an_agent\(\)/);
  assert.match(sql, /from public\.breakout_rooms b/);
  assert.match(sql, /drop function if exists public\.launch_breakouts\(uuid, jsonb, jsonb, jsonb\);/);
  assert.match(sql, /revoke all on function public\.launch_breakouts\(uuid, jsonb, jsonb, jsonb, jsonb\) from public, anon;/);
  assert.match(sql, /grant execute on function public\.launch_breakouts\(uuid, jsonb, jsonb, jsonb, jsonb\) to authenticated;/);
});
