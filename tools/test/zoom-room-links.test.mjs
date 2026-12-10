// Z19d step 3, December 10, 2026: a cohort's group room in Zoom is linked as
// its humanshaped.org room address (supabase/migrations/20261210090000), and
// the add-on reads that address as the room's code, so the group and Zoom's
// room are one room.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
const A = createRequire(import.meta.url)('../../assets/addon-lib.js');

test('a Zoom room address reads as its code; other sites never do', () => {
  assert.equal(A.meetingCode('https://humanshaped.org/room/?zzq-abcd-efg&in=zoom'), 'zzq-abcd-efg');
  assert.equal(A.meetingCode('https://meet.google.com/abc-defg-hij'), 'abc-defg-hij');
  assert.equal(A.meetingCode('https://evil.example/room/?zzq-abcd-efg&in=zoom'), null);
  assert.equal(A.meetingCode('https://humanshaped.org/plan/?zzq-abcd-efg'), null);
});

test('the group found for a Zoom room code is the group whose link is that room', () => {
  const groups = [{ id: 'g1', cohort_id: 'c', meet_url: 'https://humanshaped.org/room/?zzq-abcd-efg&in=zoom' }];
  const r = A.findRoom('zzq-abcd-efg', { groups, sessions: [], teaching: [] });
  assert.equal(r.groupId, 'g1');
  assert.equal(r.room, 'group');
});

test('the launch function takes exactly the shape the panel makes', () => {
  const sql = readFileSync(new URL('../../supabase/migrations/20261210090000_zoom_room_links.sql', import.meta.url), 'utf8');
  const re = new RegExp(sql.match(/fl ~ '(\^https:\/\/humanshaped[^']+)'/)[1].replace(/\\\\/g, '\\'));
  assert.ok(re.test('https://humanshaped.org/room/?zzq-abcd-efg&in=zoom'));
  assert.ok(!re.test('https://humanshaped.org/room/?zyq-abcd-efg&in=zoom'), 'a main meeting is never a breakout room');
  assert.ok(!re.test('https://humanshaped.org/room/?zzq-abcd-efg&in=zoom&x=1'));
});
