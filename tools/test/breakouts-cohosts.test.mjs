// Two leaders in one call (ADDON-DESIGN.md, breakouts rule 17; K1 row 17).
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import fs from 'node:fs';
const lib = createRequire(import.meta.url)('../../assets/breakouts-lib.js');

test('who is going to a room that asked: nobody, this leader, or another, in each panel’s words', () => {
  const names = { ana: 'Ana', ben: 'Ben' }, nameOf = (id) => names[id];
  const open = lib.going({ going_by: null }, 'ben'), mine = lib.going({ going_by: 'ben', going_at: 't' }, 'ben'), other = lib.going({ going_by: 'ana' }, 'ben');
  assert.equal(open.kind, 'open');
  assert.equal(mine.kind, 'mine');
  assert.equal(other.kind, 'other');
  assert.equal(lib.goingWords(open, nameOf), null);
  assert.equal(lib.goingWords(mine, nameOf), 'You are going');
  assert.equal(lib.goingWords(other, nameOf), 'Ana is going');
  assert.equal(lib.goingWords(other, nameOf, true), 'Ana is on the way');
  assert.equal(lib.goingWords(lib.going({ going_by: 'zed' }, null), () => undefined, true), 'Your leader is on the way');
});

test('a kept setup is read back safely, whatever another panel wrote', () => {
  const id = 'aaaaaaaa-0000-4000-8000-000000000001';
  assert.deepEqual(lib.setupOf(null), { count: null, minutes: null, placed: {}, names: [], prompts: [], back: true, record: false, ask: 'each' });
  assert.equal(lib.setupOf({ ask: 'room' }).ask, 'room', 'the open question can be asked of the room');
  assert.equal(lib.setupOf({ ask: 'everyone' }).ask, 'each');
  const s = lib.setupOf({ count: 3, minutes: 15, placed: { [id]: 2, 'not-an-id': 1, [id.replace('01', '02')]: 99 }, names: ['Pricing', 7, 'x'.repeat(90)], prompts: ['Who pays?'], back: false, record: true });
  assert.equal(s.count, 3);
  assert.equal(s.minutes, 15);
  assert.deepEqual(s.placed, { [id]: 2 });
  assert.deepEqual(s.names, ['Pricing', null, 'x'.repeat(60)]);
  assert.deepEqual(s.prompts, ['Who pays?']);
  assert.equal(s.back, false);
  assert.equal(s.record, true);
  assert.equal(lib.setupOf({ count: 0, minutes: 500 }).count, null);
  assert.equal(lib.setupOf({ count: 2.5 }).count, null);
  assert.equal(lib.setupOf({ record: 'yes' }).record, false);
});

test('the rooms answer the newest question still open in the session', () => {
  const checks = [
    { id: 'k1', session_id: 's1', state: 'open', created_at: '2026-12-09T15:00:00Z' },
    { id: 'k2', session_id: 's1', state: 'closed', created_at: '2026-12-09T15:05:00Z' },
    { id: 'k3', session_id: 's1', state: 'open', created_at: '2026-12-09T15:03:00Z' },
    { id: 'k4', session_id: 's2', state: 'open', created_at: '2026-12-09T15:09:00Z' }
  ];
  assert.equal(lib.roomsQuestion(checks, 's1').id, 'k3');
  assert.equal(lib.roomsQuestion([], 's1'), null);
});

test('first arrivals come from the here rows every panel keeps, so any leader knows who went', () => {
  const ev = [
    { kind: 'here', user_id: 'a', detail: 'room:r1', at: '2026-12-04T13:02:00Z' },
    { kind: 'here', user_id: 'a', detail: 'room:r1', at: '2026-12-04T13:01:00Z' },
    { kind: 'here', user_id: 'b', detail: 'room:old', at: '2026-12-04T13:01:00Z' },
    { kind: 'here', user_id: 'c', detail: null, at: '2026-12-04T13:01:00Z' }
  ];
  const got = lib.arrivalsFrom(ev, ['r1', 'r2']);
  assert.deepEqual(got, { 'r1:a': Date.parse('2026-12-04T13:01:00Z') });
  assert.deepEqual(lib.mergeArrivals({ 'r1:a': 5, 'r2:b': 9 }, { 'r1:a': 3, 'r2:c': 4 }), { 'r1:a': 3, 'r2:b': 9, 'r2:c': 4 });
  const g = { id: 'r1', group_members: [{ user_id: 'a' }] };
  assert.deepEqual(lib.whereNow(g, { a: [{ room: null }] }, got).back, ['a'], 'back in the main room, seen from rows another panel kept');
});

test('the launch setup is not kept in one browser', () => {
  const src = fs.readFileSync(new URL('../../assets/breakouts.js', import.meta.url), 'utf8');
  assert.match(src, /breakout_setups/);
  assert.doesNotMatch(src, /localStorage/);
});

test('a co-leader once a call guest is never dealt into a room (real call, December 4, 2026)', () => {
  const people = [{ user_id: 'ana' }, { user_id: 'kofi' }];
  const guests = [{ user_id: 'lead2', name: 'Ben', member_id: null }, { user_id: 'g7', name: 'Guest 7', member_id: null }, { user_id: 'tied', member_id: 'ana' }, { user_id: 'gone', member_id: null }];
  const presence = { lead2: [{}], g7: [{}], tied: [{}] };
  const names = { ana: 'Ana', kofi: 'Kofi' };
  const got = lib.dealable(people, guests, presence, ['lead1', 'lead2'], (id) => names[id]);
  assert.deepEqual(got.map((p) => p.id), ['ana', 'kofi', 'g7']);
  assert.equal(got[2].name, 'Guest 7');
  assert.deepEqual(lib.dealable([{ user_id: 'lead1' }, { user_id: 'ana' }], [], {}, ['lead1'], (id) => names[id]).map((p) => p.id), ['ana'], 'an enrolled leader is not dealt either');
  const shown = lib.guestRows(guests, presence, ['lead2']);
  assert.deepEqual(shown.map((g) => g.user_id), ['g7', 'tied', 'gone'], 'a leader is under Leaders in People, not Guests');
});

test('the panel deals from dealable, and a room asking for a leader carries Go to the room on its own line', () => {
  const addon = fs.readFileSync(new URL('../../assets/addon.js', import.meta.url), 'utf8');
  assert.match(addon, /people: function \(\) \{ return window\.BreakoutsLib\.dealable\(/);
  assert.match(addon, /BreakoutsLib\.guestRows\(/);
  const src = fs.readFileSync(new URL('../../assets/breakouts.js', import.meta.url), 'utf8');
  const row = src.slice(src.indexOf('function roomRow'), src.indexOf('function noteForm'));
  assert.match(row, /Go to the room/);
  assert.match(row, /'Done'/);
  assert.doesNotMatch(row, /'primary/, 'never a second filled button');
});
