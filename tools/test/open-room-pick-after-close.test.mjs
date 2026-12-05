// Pick for discussion, rule 4 (ADDON-DESIGN.md): in an open room, closing the
// question kept its answers in the relay but took Read the answers off the
// host's card, so picks for discussion could not start after closing, as they
// can in a cohort. The host's panel driven against a stand-in relay on the
// real tools/rooms/room-logic.js (fixtures/open-room-harness.mjs).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openRoomHost } from './fixtures/open-room-harness.mjs';

function session() {
  const parts = [
    { kind: 'question', title: 'First question', prompt: 'What do you notice?', ask: 'short' },
    { kind: 'question', title: 'Second question', prompt: 'What do you wonder?', ask: 'short' }
  ];
  return openRoomHost({ storage: { 'hs-room-plan': JSON.stringify({ title: 'Drive session', goals: [], parts, at: null }), 'hs-room-talk': '' } });
}
const readAnswers = (h) => h.root.querySelectorAll('details.addon-answers').filter(h.visible)[0] || null;
async function openReadAnswers(h) {
  const d = readAnswers(h);
  assert.ok(d, 'Read the answers is on the host’s card');
  if (!d.open) { d.open = true; d.dispatchEvent(new h.w.Event('toggle')); await h.advance(0); }
  return readAnswers(h);
}
const pickButtons = (h) => h.buttons().filter((b) => /^Pick$/.test(b.textContent.trim()));

test('after the host closes the question, Read the answers stays, and Pick and Show in order work until a new question', async () => {
  const h = session();
  await h.advance(100);
  await h.press('Start a session');
  await h.advance(100);
  // 1. Ask a question.
  await h.press('Next: First question');
  const q1 = h.relay.room.question;
  assert.ok(q1 && q1.open, 'the question is up');
  // 2. Answer it.
  h.relay.answer('g1', { id: q1.id, body: 'The shadows move' });
  h.relay.answer('g2', { id: q1.id, body: 'It gets colder' });
  await h.advance(100);
  assert.ok(readAnswers(h), 'Read the answers while the question is open');
  // 3. Close it.
  await h.press('Close the question');
  assert.equal(h.relay.room.question.open, false, 'the question closed');
  // 4. Read the answers is still there, with both answers.
  const d = await openReadAnswers(h);
  assert.match(d.textContent, /2 answers/);
  assert.match(d.textContent, /The shadows move/);
  assert.match(d.textContent, /It gets colder/);
  // 5. Pick both, then Show in order and Next answer.
  await h.press('Pick');
  assert.equal(h.relay.room.picks.length, 1, 'the first pick reached the relay');
  assert.equal(pickButtons(h).length, 1, 'one answer left to pick');
  await h.press('Pick');
  assert.equal(h.relay.room.picks.length, 2);
  await h.press('Show in order (2)');
  assert.equal(h.relay.room.show, 'answer', 'the first pick is on every stage');
  assert.equal(h.relay.room.pin, h.relay.room.picks[0]);
  assert.match(readAnswers(h).textContent, /1 of 2/);
  assert.equal(h.buttons().some((b) => b.textContent.trim() === 'Close the question'), false, 'a closed question offers no Close');
  await h.press('Next answer');
  assert.equal(h.relay.room.pin, h.relay.room.picks[1], 'Next answer puts the second pick up');
  assert.match(readAnswers(h).textContent, /2 of 2/);
  await h.press('Take it down');
  assert.notEqual(h.relay.room.show, 'answer', 'the answer came down');
  assert.ok(readAnswers(h), 'Read the answers is still there after taking it down');
  // 6. Asking a new question clears them.
  await h.press('Next: Second question');
  const q2 = h.relay.room.question;
  assert.notEqual(q2.id, q1.id, 'a new question is up');
  assert.deepEqual(h.relay.room.picks, [], 'the picks are cleared');
  assert.equal(readAnswers(h), null, 'no answers to read yet for the new question');
  assert.doesNotMatch(h.text(), /The shadows move|It gets colder/, 'the last question’s answers are gone from the card');
});

test('after closing, the host’s card has one filled button', async () => {
  const h = session();
  await h.advance(100);
  await h.press('Start a session');
  await h.advance(100);
  await h.press('Next: First question');
  h.relay.answer('g1', { id: h.relay.room.question.id, body: 'The shadows move' });
  await h.advance(100);
  await h.press('Close the question');
  await openReadAnswers(h);
  await h.press('Pick');
  const filled = h.buttons().filter((b) => b.classList.contains('ctl-primary') || b.classList.contains('btn-primary'));
  assert.equal(filled.length, 1, 'one primary: ' + filled.map((b) => b.textContent.trim()).join(' | '));
});
