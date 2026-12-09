// Countdown, then end room calls, in an open room's host panel (ADDON-DESIGN.md,
// Open rooms, rule 21; Ben, December 9, 2026: "Countdown, then end room
// calls"): calls the panel made are ended once at zero, pasted calls never,
// against a stand-in relay on the real tools/rooms/room-logic.js.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openRoomHost } from './fixtures/open-room-harness.mjs';

const MADE = ['https://meet.google.com/aaa-bbbb-ccc', 'https://meet.google.com/ddd-eeee-fff'];
function session() {
  const parts = [{ kind: 'groups', title: 'In groups', minutes: 10 }];
  const h = openRoomHost({ storage: { 'hs-room-plan': JSON.stringify({ title: 'Drive session', goals: [], parts, at: null }), 'hs-room-talk': '' } });
  const ended = [];
  let made = 0;
  Object.assign(h.w.MyDrive, {
    connect: () => Promise.resolve('tok'),
    held: () => 'tok',
    space: () => Promise.resolve({ meetingUri: MADE[made++ % 2] }),
    endCall: (t, code) => { ended.push([t, code]); return Promise.resolve({ ended: true }); }
  });
  return { h, ended };
}
const pasteBoxes = (h) => h.root.querySelectorAll('textarea').filter(h.visible).filter((t) => /Meet link for each room/.test(t.placeholder));
function type(h, box, value) { box.focus(); box.value = value; box.dispatchEvent(new h.w.Event('input', { bubbles: true })); }
async function inGroups(h) {
  await h.advance(100);
  await h.press('Start a session');
  await h.advance(100);
  await h.press('Next: In groups');
}

test('the calls the panel made end once at the call back’s zero, and never again', async () => {
  const { h, ended } = session();
  await inGroups(h);
  await h.press('Send to breakouts');
  await h.advance(500);
  assert.deepEqual(h.relay.room.breakout.rooms.map((r) => [r.link, r.appMade]), MADE.map((l) => [l, true]));
  await h.press('Call everyone back');
  await h.advance(20000);
  assert.deepEqual(ended, [], 'nothing ends during the countdown');
  await h.advance(12000);
  assert.deepEqual(ended, [['tok', 'aaa-bbbb-ccc'], ['tok', 'ddd-eeee-fff']]);
  await h.advance(60000);
  assert.equal(ended.length, 2, 'never asked again');
});

test('a room given more time is ended at its own zero, not at the call back', async () => {
  const { h, ended } = session();
  await inGroups(h);
  await h.press('Send to breakouts');
  await h.advance(500);
  h.relay.room.breakout.time = { 1: { by: 'g2', name: 'Bo', at: h.clock.t } };
  h.relay.flush();
  await h.advance(100);
  await h.advance(1000);
  const asks = h.root.querySelectorAll('.breakouts-more').filter(h.visible);
  assert.equal(asks.length, 1, 'the room that asked shows in the host’s list');
  assert.match(asks[0].textContent, /Asks for more time/);
  asks[0].querySelectorAll('button').find((b) => b.textContent.trim() === 'Add 5 minutes').click();
  await h.advance(0);
  assert.ok(h.relay.room.breakout.rooms[1].endsAt, 'the room that asked has its own end');
  await h.press('Call everyone back');
  await h.advance(32000);
  assert.deepEqual(ended.map((x) => x[1]), ['aaa-bbbb-ccc']);
  await h.advance(16 * 60000);
  assert.deepEqual(ended.map((x) => x[1]), ['aaa-bbbb-ccc', 'ddd-eeee-fff']);
});

test('pasted calls are never ended', async () => {
  const { h, ended } = session();
  h.w.MyDrive.connect = () => Promise.reject(new Error('The Google window closed before Drive was connected.'));
  await inGroups(h);
  await h.press('Send to breakouts');
  await h.press('Paste links instead');
  type(h, pasteBoxes(h)[0], MADE.join('\n'));
  await h.press('Send to breakouts');
  await h.advance(500);
  assert.deepEqual(h.relay.room.breakout.rooms.map((r) => r.appMade), [false, false]);
  await h.press('Call everyone back');
  await h.advance(60000);
  assert.deepEqual(ended, []);
});
