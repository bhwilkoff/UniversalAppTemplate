// The leader's card is headed by the part on now (ADDON-DESIGN.md, "Controls
// in the panel"). The real call of December 4, 2026 (late): after a Question
// part was asked, answered, and closed, Next: In groups left the card headed
// "Question" with the question icon, above the rooms' minutes, because the
// closed question stays on the card for Read the answers (141bcbde) and the
// heading followed it. The host's panel driven against a stand-in relay on
// the real tools/rooms/room-logic.js (fixtures/open-room-harness.mjs).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openRoomHost } from './fixtures/open-room-harness.mjs';

function session() {
  const parts = [
    { kind: 'question', title: 'First question', prompt: 'What do you notice?', ask: 'short' },
    { kind: 'groups', title: 'In groups', minutes: 10 }
  ];
  return openRoomHost({ storage: { 'hs-room-plan': JSON.stringify({ title: 'Drive session', goals: [], parts, at: null }), 'hs-room-talk': '' } });
}
const heading = (h) => h.root.querySelectorAll('.pc-head-text').filter(h.visible).map((n) => n.textContent.trim());

async function toGroups(h, answerUp) {
  await h.advance(100);
  await h.press('Start a session');
  await h.advance(100);
  await h.press('Next: First question');
  const q = h.relay.room.question;
  h.relay.answer('g1', { id: q.id, body: 'The shadows move' });
  await h.advance(100);
  // The bar's Close the question is the question's only Close (rule 6; H7).
  const closes = h.root.querySelectorAll('button').filter(h.visible).map((b) => b.textContent.trim()).filter((t) => /^Close/.test(t));
  assert.deepEqual(closes, ['Close the question'], 'one Close while it is asked: ' + closes.join(' | '));
  await h.press('Close the question');
  if (answerUp) {
    // As in the call: the answer put up for discussion is still on the stage.
    const d = h.root.querySelectorAll('details.addon-answers').filter(h.visible)[0];
    d.open = true; d.dispatchEvent(new h.w.Event('toggle')); await h.advance(0);
    await h.press('Pick');
    await h.press('Show in order (1)');
    assert.equal(h.relay.room.show, 'answer');
  }
  await h.press('Next: In groups');
}
const headedRooms = (h) => {
  const heads = heading(h);
  assert.ok(heads.includes('Breakout rooms'), 'the card is headed Breakout rooms: ' + heads.join(' | '));
  assert.equal(heads.includes('Question'), false, 'no Question heading on the In groups part: ' + heads.join(' | '));
  assert.ok(h.root.querySelectorAll('details.addon-answers').filter(h.visible).length, 'Read the answers stays for the closed question');
};

test('with the closed question’s answer still on the stage, Next: In groups heads the card Breakout rooms', async () => {
  const h = session();
  await toGroups(h, true);
  headedRooms(h);
  assert.ok(h.buttons().some((b) => b.textContent.trim() === 'Send to breakouts'), 'the rooms’ own button is on the card');
});

test('after a closed question, Next: In groups heads the card Breakout rooms, and Read the answers stays below it', async () => {
  const h = session();
  await toGroups(h, false);
  assert.equal(h.relay.room.question.open, false, 'the closed question is still the room’s last');
  headedRooms(h);
});

// H7, December 9, 2026: a closed question left the open room's card with no
// way to ask it again. Ask it again asks the same question with fresh answers.
test('a closed question offers Ask it again, which asks it afresh', async () => {
  const h = session();
  await h.advance(100);
  await h.press('Start a session');
  await h.advance(100);
  await h.press('Next: First question');
  const first = h.relay.room.question;
  h.relay.answer('g1', { id: first.id, body: 'The shadows move' });
  await h.advance(100);
  await h.press('Close the question');
  await h.advance(100);
  assert.ok(h.buttons().some((b) => b.textContent.trim() === 'Ask it again'), 'Ask it again on the card once closed');
  await h.press('Ask it again');
  await h.advance(100);
  const again = h.relay.room.question;
  assert.notEqual(again.id, first.id);
  assert.equal(again.open, true);
  assert.equal(again.prompt, first.prompt);
});
