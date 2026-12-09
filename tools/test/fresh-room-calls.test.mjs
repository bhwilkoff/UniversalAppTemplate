import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const lib = createRequire(import.meta.url)('../../assets/breakouts-lib.js');
const root = new URL('../../', import.meta.url);
const read = (p) => readFileSync(new URL(p, root), 'utf8');

test('each room asks Google for an open call', () => {
  assert.deepEqual(lib.spaceRequest(), { config: { accessType: 'OPEN', attendanceReportGenerationType: 'GENERATE_REPORT' } });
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

const A = 'https://meet.google.com/aaa-bbbb-ccc', B = 'https://meet.google.com/ddd-eeee-fff';
function fakeDrive(over) {
  let i = 0; const asked = [];
  return Object.assign({ asked, connect: (opt) => { asked.push(opt); return Promise.resolve('tok'); }, space: () => Promise.resolve({ meetingUri: [A, B][i++] }) }, over || {});
}

test('every launch makes one open call per room with a Meet token', async () => {
  const d = fakeDrive();
  assert.deepEqual(await lib.makeCalls(d, 2), [A, B]);
  assert.deepEqual(d.asked, [{ meet: true }]);
});

test('any failure to make the calls resolves null, never a mix', async () => {
  assert.equal(await lib.makeCalls(null, 2), null);
  assert.equal(await lib.makeCalls(fakeDrive({ connect: () => Promise.reject(new Error('closed')) }), 2), null);
  assert.equal(await lib.makeCalls(fakeDrive({ connect: () => { throw new Error('no Google'); } }), 2), null);
  assert.equal(await lib.makeCalls(fakeDrive({ space: () => Promise.reject(new Error('quota')) }), 2), null);
  assert.equal(await lib.makeCalls(fakeDrive({ space: () => Promise.resolve({ meetingUri: A }) }), 2), null);
});

test('a Google window nobody answers ends at the time limit, and a later answer is ignored', async () => {
  // Raced against a second clock, so a launch with no limit fails here instead of hanging.
  const within = (p) => Promise.race([p, new Promise((r) => setTimeout(() => r('still waiting'), 1000))]);
  let answer;
  const late = lib.makeCalls(fakeDrive({ connect: () => new Promise((r) => { answer = r; }) }), 2, 40);
  assert.equal(await within(late), null);
  answer('tok');
  assert.equal(await late, null);
  assert.equal(await within(lib.makeCalls(fakeDrive({ space: () => new Promise(() => {}) }), 2, 40)), null);
  assert.equal(lib.CALLS_MS, 20000);
});

test('an open room makes the part\'s rooms, or one for every four here, between one and the people here', () => {
  assert.equal(lib.openRooms(3, 12), 3);
  assert.equal(lib.openRooms(null, 12), 3);
  assert.equal(lib.openRooms(undefined, 5), 2);
  assert.equal(lib.openRooms(5, 3), 3);
  assert.equal(lib.openRooms(5, 0), 1);
  assert.equal(lib.openRooms(30, 100), 20);
  assert.equal(lib.openRooms(null, 200), 20);
  assert.equal(lib.openRooms(1, 12), 1);
});

test('the leader panel has no switch, always makes calls, and falls back to the saved links in one line', () => {
  const src = read('assets/breakouts.js');
  assert.doesNotMatch(src, /Fresh calls for each room/);
  assert.doesNotMatch(src, /fresh_rooms|freshRooms|withFresh/);
  assert.match(src, /L\.callsFor\(window\.MyDrive, n, /);
  assert.match(src, /L\.SAVED_LINKS/);
  assert.match(src, /fellBack = true/);
  assert.equal(lib.SAVED_LINKS, 'The rooms used the saved links.');
});

test('open rooms make the calls on the press and show the paste box only when Google cannot', () => {
  const src = read('assets/open-room.js');
  assert.doesNotMatch(src, /meet\.new|Make a Meet link/);
  assert.match(src, /B\.callsFor\(window\.MyDrive, n, /);
  // The box starts hidden and opens only when Google cannot; its state
  // outlives the card's redraws (open-room-relaunch.test.mjs drives it).
  assert.match(src, /\{ open: false, text: '', said: '', busy: false, view: null, missed: false \}/);
  assert.match(src, /v\.paste\.hidden = !st\.open/);
  assert.match(src, /st\.open = true; st\.said = B \? B\.NO_CALLS/);
  assert.match(read('room/index.html'), /breakouts-lib\.js\?v=[^"]+" defer><\/script>\s*<script src="\/assets\/open-room\.js/);
  assert.equal(lib.NO_CALLS, 'Google could not make the calls. Paste a Meet link for each room.');
});

test('an open room\'s open tool sits in the one box the shared frame shows', () => {
  assert.match(read('assets/open-room.js'), /var box = el\('div', 'is-tool open-tool'\);[\s\S]{0,1200}\[tool\]\(box, line\)/);
  assert.match(read('assets/site.css'), /\[data-pane="tools"\]\[data-tool\] > :not\(\.p2-toolback\):not\(\.is-tool\)/);
});

test('a Meet token asks only when a grant is missing', () => {
  const src = read('assets/my-drive.js');
  assert.match(src, /var quiet = opt\.meet \|\| framed\(\);/);
  assert.match(src, /requestAccessToken\(quiet \? \{ prompt: '' \} : undefined\)/);
});

test('the plan editor asks for rooms and minutes, never Meet links', () => {
  const src = read('assets/plan.js');
  assert.doesNotMatch(src, /meet\.new|Make a Meet link|A Meet link for each room/);
  assert.match(src, /field\('Rooms', gr/);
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

// Real call, December 4, 2026: choosing an account the first time, through
// Google's unverified-app screens, took longer than the calls' limit, so the
// rooms fell back though the leader had said yes. The token waits longer.
test('a slow first answer from Google still makes the calls', async () => {
  const later = (v, ms) => new Promise((r) => setTimeout(() => r(v), ms));
  const d = fakeDrive({ connect: () => later('tok', 120) });
  assert.deepEqual(await lib.makeCalls(d, 2, 50, 400), [A, B]);
  assert.equal(await lib.makeCalls(fakeDrive({ connect: () => later('tok', 300) }), 2, 50, 100), null);
  assert.ok(lib.TOKEN_MS > lib.CALLS_MS);
});

// Real call, December 4, 2026: no Google window ever opened (a blocked
// window calls nothing back), and the leader waited the whole limit. While
// the calls are being made, the leader can launch from the saved links.
test('the leader can stop waiting for Google and use the saved links', () => {
  const src = read('assets/breakouts.js');
  const fn = src.slice(src.indexOf('function freshCalls'), src.indexOf('function setBack'));
  assert.match(fn, /Use the saved links now/);
  assert.match(fn, /Promise\.race\(\[made, stop\]\)/);
});
