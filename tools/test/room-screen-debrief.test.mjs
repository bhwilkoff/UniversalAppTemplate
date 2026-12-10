// A room's screen at the debrief, from the real calls of December 9, 2026
// (research/sessions-loop/README.md, tick L2-62): "Put up Room 1's screen"
// showed twice, a press reflowed the list under the pointer, and the stage's
// card said "Nothing marked to show" while that room was sharing.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { openRoomHost } from './fixtures/open-room-harness.mjs';
const require = createRequire(import.meta.url);
globalThis.LiveLib = require('../../assets/live-lib.js');
const RV = require('../../assets/rooms-view-lib.js');
const R = require('../../assets/room-lib.js');
const A = require('../../assets/addon-lib.js');
const read = (p) => readFileSync(new URL('../../' + p, import.meta.url), 'utf8');

const X1 = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const LINKS = 'https://meet.google.com/aaa-bbbb-ccc\nhttps://meet.google.com/ddd-eeee-fff';
const UP = 'Put up Room 1’s screen';

async function sharedAndBack() {
  const parts = [{ kind: 'groups', title: 'In groups', minutes: 10 }];
  const plan = JSON.stringify({ title: 'Drive session', goals: [], parts, at: null });
  const h = openRoomHost({ storage: { 'hs-room-plan': plan, 'hs-room-talk': '' } });
  await h.advance(100);
  await h.press('Start a session');
  await h.advance(100);
  await h.press('Next: In groups');
  await h.press('Send to breakouts');
  await h.press('Paste links instead');
  const box = h.root.querySelectorAll('textarea').filter(h.visible).filter((t) => /Meet link for each room/.test(t.placeholder))[0];
  box.focus(); box.value = LINKS; box.dispatchEvent(new h.w.Event('input', { bubbles: true }));
  await h.press('Send to breakouts');
  const pid = h.relay.room.breakout.rooms[0].members[0];
  const did = h.RL.apply(h.relay.room, { pid, name: pid, isHere: () => true, room: 0 }, { t: 'roomsScreen', screen: X1 }, h.clock.t);
  assert.equal(did.error, undefined);
  h.relay.flush();
  await h.press('Call everyone back');
  await h.advance(31000);
  return h;
}
const named = (h, t) => h.buttons().filter((b) => b.textContent.trim() === t);
// The section's own row, its place kept even when it shows nothing.
const nav = (h) => h.root.querySelectorAll('.p2-rooms-nav');

test('the debrief offers a room’s screen once, beside its room', async () => {
  const h = await sharedAndBack();
  assert.equal(named(h, UP).length, 1, 'one Put up, not the section’s and the row’s');
  assert.ok(named(h, UP)[0].closest('.p2-room-row'), 'the row’s own action');
  assert.equal(h.buttons().some((b) => /^Next: /.test(b.textContent.trim()) && /Room/.test(b.textContent)), false);
});

test('putting a room up moves nothing under the pointer', async () => {
  const h = await sharedAndBack();
  assert.equal(nav(h).length, 1, 'the section’s row is there before the press');
  const rowsBefore = h.root.querySelectorAll('.p2-room-row').map((li) => li.firstChild.textContent);
  await h.press(UP);
  assert.equal(h.relay.room.breakout.upScreen, X1, 'the screen went up');
  assert.equal(nav(h).length, 1, 'and after it, in the same place');
  assert.equal(nav(h)[0].children.length, 1, 'one control in it, before and after');
  assert.ok(named(h, 'Back to the rooms').length === 1, 'Back to the rooms is the section’s');
  const rowsAfter = h.root.querySelectorAll('.p2-room-row').map((li) => li.firstChild.textContent);
  assert.deepEqual(rowsAfter, rowsBefore, 'the rooms keep their order');
  assert.equal(named(h, 'Take it down').length, 1, 'the pressed row turns into Take it down');
});

test('the cohort’s debrief keeps one Put up per room, and the section’s row keeps its place', () => {
  const s = read('assets/addon.js');
  const at = s.indexOf('function drawRoomsWork');
  assert.ok(at > 0, 'the list is still in addon.js');
  const body = s.slice(at, s.indexOf('function drawOnStage'));
  assert.doesNotMatch(body, /putRoomUp\(nxg\)/, 'no section button for the next room');
  assert.match(body, /p2-rooms-nav/);
  assert.match(body, /visibility = [^;]*'hidden'/, 'a section button with nothing to do is kept, unseen');
  const o = read('assets/open-room.js');
  assert.doesNotMatch(o, /putUp\(Number\(nx\)\)/);
});

test('the stage’s card says a room is sharing its screen, and counts it as something to show', () => {
  const rooms = [
    { id: 'a', name: 'Room 1', members: [], people: ['Ada'], items: [], pick: { kind: 'screen', screen: X1 } },
    { id: 'b', name: 'Room 2', members: [], people: ['Bo'], items: [], pick: null }
  ];
  const back = RV.cards({ phase: 'debrief', rooms });
  assert.equal(back.rooms[0].pick, 'Sharing its screen');
  assert.equal(back.rooms[0].sharing, true);
  assert.equal(back.rooms[1].pick, null);
  const on = RV.cards({ phase: 'running', rooms });
  assert.equal(on.rooms[0].sharing, true, 'while the rooms run too');
  assert.equal(on.rooms[1].sharing, undefined);
  // Through the stage message, whole.
  assert.equal(A.roomsOf(back).rooms[0].sharing, true, 'the stage message keeps it');
  assert.equal(A.roomsOf(back).rooms[0].pick, 'Sharing its screen');
});

test('an open room sharing its screen is a card that says so, in the main call’s The rooms', async () => {
  const h = await sharedAndBack();
  const b = h.RL.publicRoom(h.relay.room, null, h.clock.t).breakout;
  const v = R.roomsStage(b, null, h.clock.t, RV);
  assert.equal(v.mode, 'rooms');
  const r1 = v.rooms.rooms.find((r) => r.name === 'Room 1');
  assert.equal(r1.pick, 'Sharing its screen', 'never “Nothing marked to show”');
  assert.equal(v.rooms.rooms.filter((r) => r.pick).length >= 1, true, 'counted as something to show');
});

test('the stage draws a sharing room’s line', () => {
  const s = read('assets/addon-stage.js');
  assert.match(s, /r\.sharing[^\n]*'Sharing its screen'/);
});
