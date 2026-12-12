// A room shows its screen (ADDON-DESIGN.md, "A room shows its screen (C5,
// Ben chose it December 9, 2026)"): what may go up, when it clears, and that
// only the leader's press puts a screen on the main stage, for a cohort's
// rooms and a Drive session's open rooms alike.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { apply, blank, publicRoom, breakoutView, stopScreen, claimScreen } from '../rooms/room-logic.js';
const require = createRequire(import.meta.url);
globalThis.LiveLib = require('../../assets/live-lib.js');
const S = require('../../assets/room-screen-lib.js');
const A = require('../../assets/addon-lib.js');
const R = require('../../assets/room-lib.js');
const RV = require('../../assets/rooms-view-lib.js');
const read = (p) => readFileSync(new URL('../../' + p, import.meta.url), 'utf8');

const X1 = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', X2 = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const L1 = 'https://meet.google.com/abc-defg-hij', L2 = 'https://meet.google.com/klm-nopq-rst';
const H = { pid: 'h', name: 'Ben', isHere: () => true };
const present = [{ id: 'h', name: 'Ben' }, { id: 'a', name: 'Ana' }, { id: 'b', name: 'Bo' }];
const inRoom = (pid, room) => ({ pid, name: pid, isHere: () => true, room });
function launched() {
  const r = blank();
  apply(r, H, { t: 'start', title: 'Hello' }, 1);
  apply(r, { ...H, present }, { t: 'groups', links: [L1, L2], names: ['Room 1', 'Room 2'], prompts: ['', ''], minutes: 10 }, 1000, { shuffle: (x) => x });
  return r;
}

test('the stage shows a room’s screen only when it is the one the leader put up', () => {
  assert.equal(S.stageFor('Room 2', X1, null, 'https://humanshaped.org'), null, 'sharing alone puts nothing up');
  assert.deepEqual(S.stageFor('Room 2', X1, X1, 'https://humanshaped.org'), { url: 'https://humanshaped.org/share/?screen=' + X1 });
  assert.deepEqual(S.stageFor('Room 2', null, X1), { stopped: 'Room 2 stopped sharing' }, 'it stopped');
  assert.deepEqual(S.stageFor('Room 2', X2, X1), { stopped: 'Room 2 stopped sharing' }, 'a new share needs a new press');
  assert.equal(S.stageFor('Room 2', 'nope', 'nope'), null);
});

test('the leader’s button names the screen only while the room shares', () => {
  assert.equal(S.upLabel('Room 2', X1), 'Put up Room 2’s screen');
  assert.equal(S.upLabel('Room 2', null), 'Put up Room 2');
  assert.equal(S.upLabel('Room 2', X1, true), 'Next: Room 2’s screen');
  assert.equal(S.press(X1), X1);
  assert.equal(S.press(null), null, 'a room that is not sharing records no screen');
});

test('a screen is a room’s pick, "Our screen", in the shape the database checks', () => {
  assert.deepEqual(S.pick(X1), { kind: 'screen', screen: X1 });
  assert.equal(S.pick('x'), null);
  assert.equal(S.screenOf({ kind: 'screen', screen: X1 }), X1);
  assert.equal(S.screenOf({ kind: 'board' }), null);
  assert.equal(RV.pickOk({ kind: 'screen', screen: X1 }), true);
  assert.equal(RV.pickOk({ kind: 'screen', screen: X1, extra: 1 }), false);
  assert.equal(RV.pickOk({ kind: 'screen', screen: 'x' }), false);
  assert.equal(RV.samePick({ kind: 'screen', screen: X1 }, { kind: 'screen', screen: X2 }), false);
  assert.equal(RV.pickLabel({ kind: 'screen', screen: X1 }), 'Their screen');
  const sql = read('supabase/migrations/20261209060000_room_screen.sql');
  assert.match(sql, /p->>'kind' = 'screen'/);
});

test('the window’s messages are read only in their own shape', () => {
  assert.deepEqual(S.readMessage(S.message(X1, true)), { screen: X1, on: true, stop: false });
  assert.equal(S.readMessage({ type: 'other', screen: X1 }), null);
  assert.equal(S.readMessage({ type: S.MESSAGE, screen: 'x' }), null);
  const u = new URL(S.shareUrl('https://humanshaped.org', { screen: X1, name: 'Room 2', cohort: 'demo', session: 3, group: X2 }));
  assert.equal(u.pathname, '/share/');
  assert.deepEqual([u.searchParams.get('screen'), u.searchParams.get('room'), u.searchParams.get('c'), u.searchParams.get('s'), u.searchParams.get('g')], [X1, 'Room 2', 'demo', '3', X2]);
  assert.equal(new URL(S.shareUrl('https://humanshaped.org', { screen: X1, name: 'Room 2', code: 'abc-defg-hij' })).searchParams.get('code'), 'abc-defg-hij');
});

test('a cohort room’s screen goes up through on_stage only with the leader’s press', () => {
  const room = (d) => A.stageView({ onStage: { kind: 'room', id: X2 }, onStageDetail: Object.assign({ kind: 'room', name: 'Room 2', people: [] }, d) });
  assert.equal(room({ screenUrl: 'https://humanshaped.org/share/?screen=' + X1 }).mode, 'app');
  assert.equal(room({ screenUrl: 'https://humanshaped.org/share/?screen=' + X1 }).who, 'Room 2');
  const off = room({ shows: 'Room 2 stopped sharing' });
  assert.equal(off.mode, 'room');
  assert.equal(off.room.shows, 'Room 2 stopped sharing');
  const sql = read('supabase/migrations/20261209060000_room_screen.sql');
  assert.match(sql, /'screen_up', g\.screen_up/, 'on_stage gives the leader’s press');
  assert.match(sql, /function public\.put_up_room_screen/);
  assert.match(sql, /function public\.stop_room_screen/);
});

test('an open room shares, and only its own room, while the rooms run', () => {
  const r = launched();
  assert.match(apply(r, inRoom('a', 0), { t: 'roomsScreen', screen: 'x' }, 2000).error, /screen/);
  assert.match(apply(r, H, { t: 'roomsScreen', screen: X1 }, 2000).error, /room/);
  apply(r, inRoom('a', 0), { t: 'roomsScreen', screen: X1 }, 2000);
  assert.equal(publicRoom(r, null, 2000).breakout.rooms[0].screen, X1);
  assert.equal(publicRoom(r, null, 2000).breakout.rooms[1].screen, null);
  assert.equal(breakoutView(r, 'abc-defg-hij', 'a', 2000).screen, X1);
  assert.equal(breakoutView(r, 'klm-nopq-rst', 'b', 2000).screen, null);
  apply(r, H, { t: 'roomsBack' }, 2000);
  assert.match(apply(r, inRoom('b', 1), { t: 'roomsScreen', screen: X2 }, 1000 + 11 * 60000).error, /called back/);
});

test('an open room’s screen goes up only on the host’s press, and comes down when it stops', () => {
  const r = launched();
  apply(r, inRoom('a', 0), { t: 'roomsScreen', screen: X1 }, 2000);
  apply(r, H, { t: 'roomsUp', room: 0 }, 3000);
  assert.equal(r.breakout.upScreen, null, 'putting the room up is not putting its screen up');
  assert.equal(R.roomsStage(r.breakout, null, 3000, RV).mode, 'room');
  assert.match(apply(r, inRoom('a', 0), { t: 'roomsUp', room: 0, screen: true }, 3000).error, /Only the host/);
  assert.match(apply(r, H, { t: 'roomsUp', room: 1, screen: true }, 3000).error, /not sharing/);
  apply(r, H, { t: 'roomsUp', room: 0, screen: true }, 3000);
  const up = R.roomsStage(publicRoom(r, null, 3000).breakout, null, 3000, RV);
  assert.equal(up.mode, 'app');
  assert.equal(up.url, 'https://humanshaped.org/share/?screen=' + X1);
  // It stops after the call back: the room's card says so.
  apply(r, H, { t: 'roomsBack' }, 4000);
  apply(r, inRoom('a', 0), { t: 'roomsScreen', screen: X1, on: false }, 1000 + 11 * 60000);
  const off = R.roomsStage(publicRoom(r, null, 1000 + 11 * 60000).breakout, null, 1000 + 11 * 60000, RV);
  assert.equal(off.mode, 'room');
  assert.equal(off.room.shows, 'Room 1 stopped sharing');
  // A new share is not shown until the host presses again.
  apply(r, H, { t: 'roomsUp', room: null }, 5000);
  assert.equal(r.breakout.upScreen, null);
});

test('closing the window clears its screen by its id alone', () => {
  const r = launched();
  apply(r, inRoom('a', 0), { t: 'roomsScreen', screen: X1 }, 2000);
  assert.equal(stopScreen(r, X2), false);
  assert.equal(stopScreen(r, 'x'), false);
  assert.equal(stopScreen(r, X1), true);
  assert.equal(publicRoom(r, null, 2000).breakout.rooms[0].screen, null);
  apply(r, inRoom('a', 0), { t: 'roomsScreen', screen: X2 }, 2000);
  apply(r, inRoom('b', 1), { t: 'roomsScreen', screen: X2, on: false }, 2000);
  assert.equal(r.breakout.screens[0], X2, 'another room cannot clear it');
  assert.equal(stopScreen(blank(), X1), false);
  const w = read('tools/rooms/worker.js');
  assert.match(w, /'roomsScreen'/, 'a room’s own panel may send it');
  assert.match(w, /\/screen\$/, 'the window can clear it when its opener is gone');
});

test('Zoom: a share page with no opener claims its room screen only with the key its panel offered', () => {
  const K = 'a'.repeat(32), K2 = 'b'.repeat(32), r = launched();
  assert.equal(claimScreen(r, { screen: X1, key: K, on: true }, 2000).ok, false, 'no offer, no claim');
  assert.match(apply(r, inRoom('a', 0), { t: 'roomsScreenOffer', screen: X1, key: 'short' }, 2000).error, /screen/);
  assert.match(apply(r, H, { t: 'roomsScreenOffer', screen: X1, key: K }, 2000).error, /room/);
  apply(r, inRoom('a', 0), { t: 'roomsScreenOffer', screen: X1, key: K }, 2000);
  assert.equal(publicRoom(r, null, 2000).breakout.rooms[0].screen, null, 'an offer shows nothing');
  assert.equal(JSON.stringify(publicRoom(r, null, 2000)).includes(K), false, 'the key is never broadcast');
  assert.equal(claimScreen(r, { screen: X1, key: K2, on: true }, 2000).ok, false, 'a wrong key');
  assert.equal(claimScreen(r, { screen: X2, key: K, on: true }, 2000).ok, false, 'a screen nobody offered');
  assert.equal(claimScreen(r, { screen: X1, key: K, on: true }, 1000 + 11 * 60000).ok, false, 'rooms called back');
  assert.deepEqual(claimScreen(r, { screen: X1, key: K, on: true }, 2000), { ok: true, changed: true });
  assert.equal(publicRoom(r, null, 2000).breakout.rooms[0].screen, X1);
  assert.equal(claimScreen(r, { screen: X1, key: K, check: true }, 2000).ok, true);
  apply(r, inRoom('a', 0), { t: 'roomsScreen', screen: X1, on: false }, 2000);
  assert.equal(claimScreen(r, { screen: X1, key: K, check: true }, 2000).ok, false, 'the panel stopped it');
  assert.equal(claimScreen(r, { screen: X1, key: K2, on: false }, 2000).ok, false);
  const w = read('tools/rooms/worker.js');
  assert.match(w, /claimScreen\(this\.room, b, Date\.now\(\)\)/);
});
