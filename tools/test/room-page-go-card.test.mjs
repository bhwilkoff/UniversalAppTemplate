// The room page's side panel in the main call's open room (/room/?<main
// call>), as the real call of December 4, 2026 found it (screenshots 3a to
// 3d): the "Go to your room" card's own clock froze at 9:59 while the stage
// said 9:50, the card stayed up with Join your room after the call back and
// the end, and it said "Then leave this call…" on a page that is not a call.
// Driven against a stand-in relay on the real tools/rooms/room-logic.js.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { openRoomHost } from './fixtures/open-room-harness.mjs';
const W = createRequire(import.meta.url)('../../assets/panel-words.js');
const A = createRequire(import.meta.url)('../../assets/addon-lib.js');
const L = createRequire(import.meta.url)('../../assets/live-lib.js');

async function inRooms() {
  const h = openRoomHost({ guest: true, storage: { 'hs-room-name': 'Test learner' } });
  await h.advance(100);
  h.relay.lead({ t: 'start', title: 'Demo' });
  await h.advance(100);
  h.relay.lead({ t: 'groups', links: ['https://meet.google.com/aaa-bbbb-ccc'], minutes: 10, back: true });
  await h.advance(100);
  return h;
}
const card = (h) => h.root.querySelectorAll('section.open-groups').filter(h.visible)[0] || null;
const left = (h) => { const c = card(h), t = c && c.querySelector('.signal-time'); return t ? t.textContent.replace(/ left$/, '') : null; };

test('the Go to your room card’s clock ticks from the rooms’ own end time', async () => {
  const h = await inRooms();
  assert.ok(card(h), 'the card is up');
  assert.equal(left(h), '10:00');
  await h.advance(9900);
  assert.equal(left(h), stageSays(h), 'ten seconds on, the card says what the stage says');
  assert.equal(left(h), '9:51', 'rounded up, as at the last second the clocks redrew');
  h.relay.lead({ t: 'roomsBack' });
  await h.advance(100);
  assert.equal(left(h), '0:30', 'the call back gives the rooms thirty seconds');
  await h.advance(10000);
  assert.equal(left(h), stageSays(h));
  assert.equal(left(h), '0:21');
});
// What the stage beside it says at the same moment: the one clock rule
// (AddonLib.timeLeft), read on the wall clock's last whole second, when both
// redraw (AddonLib.everySecond).
function stageSays(h) {
  const ends = h.relay.room.breakout.endsAt;
  return L.clock(A.timeLeft(ends, Math.floor(h.clock.t / 1000) * 1000));
}

test('the card follows the call back and the end', async () => {
  const h = await inRooms();
  h.relay.lead({ t: 'roomsBack' });
  await h.advance(31000);
  assert.equal(!!card(h), false, 'called back, no one is sent to a room');
  assert.equal(h.buttons().concat(h.root.querySelectorAll('a').filter(h.visible)).some((b) => /Join your room/.test(b.textContent)), false);
  h.relay.lead({ t: 'groups', open: false });
  await h.advance(100);
  assert.equal(!!card(h), false, 'ended, still none');
});

test('on the room page the card gives no Meet call’s instructions; in the Meet panel it does', async () => {
  const h = await inRooms();
  assert.doesNotMatch(card(h).textContent, /this call/i, 'the room page is not a call');
  assert.ok(card(h).querySelector('a'), 'Join your room is still there');
  const open = W.words('open');
  assert.equal(open.roomGo, 'Then leave this call, and open Human Shaped in your room.');
  assert.equal(open.roomGoPage, '', 'the room page says nothing of a call');
});
