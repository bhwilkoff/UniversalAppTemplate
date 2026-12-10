// An open room run from a Drive session, as the real Meet call of December 4,
// 2026 ran it (screenshots in ~/.humanshaped/realcall-2026-12-04-small/):
// the host's panel driven through its parts, a launch of the rooms, the call
// back, the end, and a second launch, against a stand-in relay built on the
// real tools/rooms/room-logic.js (fixtures/open-room-harness.mjs).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { openRoomHost } from './fixtures/open-room-harness.mjs';
const R = createRequire(import.meta.url)('../../assets/room-lib.js');

const LINK = 'https://meet.google.com/aaa-bbbb-ccc';
function session(google) {
  const parts = [
    { kind: 'question', title: 'Question', prompt: 'What do you notice?', ask: 'short' },
    { kind: 'groups', title: 'In groups', minutes: 10 }
  ];
  // A file with no slides of its own: keep() leaves the slides empty.
  return openRoomHost({ storage: { 'hs-room-plan': JSON.stringify({ title: 'Drive session', goals: [], parts, at: null }), 'hs-room-talk': '' }, google });
}
async function started(h) {
  await h.advance(100);
  await h.press('Start a session');
  await h.advance(100);
}
const pasteBoxes = (h) => h.root.querySelectorAll('textarea').filter(h.visible).filter((t) => /Meet link for each room/.test(t.placeholder));
function type(h, box, value) { box.focus(); box.value = value; box.dispatchEvent(new h.w.Event('input', { bubbles: true })); }

// Bug 3: closing the Question put "What are we building today?" on the stage
// and "Slides 1 of 3" in the panel, and In groups offered Start the slides.
test('a Drive session with no slides runs its own parts only: no starter slides after a question, and no slides on its last part', async () => {
  const h = session();
  await started(h);
  assert.equal(h.relay.room.talk, '', 'a file with no slides sends the room none');
  await h.press('Next: Question');
  await h.press('Close the question');
  assert.notEqual(h.relay.room.show, 'slides', 'the stage does not turn to slides the file never had');
  assert.doesNotMatch(h.text(), /What are we building today|Slide \d+ of \d+/);
  await h.press('Next: In groups');
  assert.equal(h.buttons().some((b) => /Start the slides|Back to the slides|Write your slides/.test(b.textContent)), false, 'In groups offers no slides');
  assert.ok(h.button('Next: Last part').disabled, 'the last part says so, under Next (One card, one button)');
  assert.ok(h.button('Send to breakouts'), 'its own launch is there');
});

test('a planned session’s main button offers slides only in a part that is slides', () => {
  const room = (o) => Object.assign({ on: true, show: null, at: 0, shown: 0 }, o);
  const stops = [{ slide: 0, shown: 0 }, { slide: 1, shown: 0 }];
  assert.deepEqual(R.nextStep(room({ show: 'welcome' }), { stageOn: true, stops, planned: true, partKind: 'groups' }), { label: 'Last part', act: null, disabled: true });
  assert.equal(R.nextStep(room({ show: 'slides' }), { stageOn: true, stops, planned: true, partKind: 'question', planNext: { title: 'In groups', part: 1 } }).label, 'Next: In groups');
  assert.equal(R.nextStep(room({ show: 'slides' }), { stageOn: true, stops, planned: true, partKind: 'talk' }).label, 'Next slide', 'a slides part moves through its slides');
  assert.equal(R.nextStep(room({ show: 'question' }), { stageOn: true, stops, planned: true, partKind: 'question' }).act, 'close');
  assert.equal(R.nextStep(room({ show: 'welcome' }), { stageOn: true, stops: [] }).act, 'talk', 'a room with no plan still offers to write slides');
});

// Launch with pasted links, call everyone back, end, and press Send everyone
// to a room again, as the real call did.
async function launchedAndEnded(h) {
  await started(h);
  await h.press('Next: Question');
  await h.press('Close the question');
  await h.press('Next: In groups');
  await h.press('Send to breakouts');
  await h.press('Paste links instead');
  type(h, pasteBoxes(h)[0], LINK + '\nhttps://meet.google.com/ddd-eeee-fff');
  await h.press('Send to breakouts');
  assert.equal(h.relay.room.show, 'rooms', 'the first launch went');
  await h.press('Call everyone back');
  await h.advance(31000);
  await h.press('End breakouts');
  assert.ok(h.relay.room.breakout.ended, 'the rooms ended');
}

// Bug 1: the second launch's paste box vanished when clicked into, and the
// plain button came back where it had been.
test('a second launch’s paste box, its words, and what is typed in it outlast the panel’s redraws', async () => {
  const h = session(['closed', 'closed']);
  await launchedAndEnded(h);
  await h.press('Send to breakouts');
  assert.equal(h.google.asked, 2);
  assert.equal(pasteBoxes(h).length, 0, 'a closed sign-in never opens the paste box by itself (C1-a)');
  assert.match(h.text(), /Google’s sign-in was closed, so the rooms’ calls weren’t made\./);
  await h.press('Paste links instead');
  assert.equal(pasteBoxes(h).length, 1, 'the box shows when the host chooses it');
  pasteBoxes(h)[0].focus();
  // Someone joins (the room changes) and the debrief's clock ticks: both draw the card again.
  h.relay.guests.push({ id: 'g3', name: 'Cy' }); h.relay.flush();
  await h.advance(16000);
  assert.equal(pasteBoxes(h).length, 1, 'clicked into, the box is still there after a redraw');
  assert.ok(h.w.document.activeElement === pasteBoxes(h)[0], 'and still has the cursor');
  assert.equal(h.buttons().some((b) => b.textContent.trim() === 'Try again'), false, 'Try again is put away once the box is chosen');
  type(h, pasteBoxes(h)[0], LINK);
  h.w.document.body.focus();
  await h.advance(46000);
  assert.equal(pasteBoxes(h).length, 1);
  assert.equal(pasteBoxes(h)[0].value, LINK, 'what was typed stays');
  assert.equal(h.google.asked, 2, 'Google’s chooser never opened again by itself');
  type(h, pasteBoxes(h)[0], LINK + '\nhttps://meet.google.com/ggg-hhhh-iii');
  await h.press('Send to breakouts');
  assert.equal(h.google.asked, 2, 'pasted links launch without asking Google');
  assert.equal(h.relay.room.show, 'rooms');
  assert.equal(h.relay.room.breakout.ended, null, 'the second launch went');
  assert.deepEqual(h.relay.room.breakout.rooms.map((r) => r.link), [LINK, 'https://meet.google.com/ggg-hhhh-iii']);
});

test('while Google’s chooser is open, a redraw keeps the launch waiting, and a press cannot open a second chooser', async () => {
  const h = session(['closed', 'pending']);
  await launchedAndEnded(h);
  await h.press('Send to breakouts');
  assert.equal(h.google.asked, 2);
  h.relay.guests.push({ id: 'g3', name: 'Cy' }); h.relay.flush();
  await h.advance(16000);
  assert.match(h.text(), /Google is asking which account to use\./, 'the wait says Google is asking, and outlasts the redraw (C1-a)');
  assert.doesNotMatch(h.text(), /Making a call for each room…/);
  const go = h.button('Send to breakouts');
  assert.ok(go.disabled, 'and the button stays held');
  go.disabled = false; go.click(); await h.advance(0);
  assert.equal(h.google.asked, 2, 'a press while waiting asks Google nothing');
  h.google.pending[0].rej(new Error('The Google window closed before Drive was connected.'));
  await h.advance(0);
  assert.match(h.text(), /Google’s sign-in was closed, so the rooms’ calls weren’t made\./, 'the answer reaches the card on screen, not the one drawn before');
  assert.equal(pasteBoxes(h).length, 0, 'and the paste box stays put away');
  await h.advance(46000);
  assert.equal(h.google.asked, 2, 'nothing asks again by itself');
  await h.press('Try again');
  assert.equal(h.google.asked, 3, 'Try again asks Google again');
});

test('a sign-in nobody answers times out, says the calls weren’t made, and offers Try again', async () => {
  const h = session(['closed', 'pending']);
  await launchedAndEnded(h);
  await h.press('Send to breakouts');
  await h.advance(91000);
  assert.match(h.text(), /Google’s sign-in timed out, so the rooms’ calls weren’t made\./);
  assert.equal(pasteBoxes(h).length, 0);
  assert.ok(h.button('Try again'));
  assert.equal(h.relay.room.breakout.ended != null, true, 'nothing launched');
});
