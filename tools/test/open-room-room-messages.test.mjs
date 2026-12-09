// An open room's host panel, with what the rooms send up (ADDON-DESIGN.md,
// "What travels between the rooms and the main call (B2 to B4, December 9,
// 2026)"), against the stand-in relay over the real room logic. Ben,
// December 5, 2026: the message back "shows up unadorned/undesigned on the
// control panel without any context for what the message, who it came from,
// or what it means."
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openRoomHost } from './fixtures/open-room-harness.mjs';

const LINKS = 'https://meet.google.com/aaa-bbbb-ccc\nhttps://meet.google.com/ddd-eeee-fff';
function session() {
  const parts = [
    { kind: 'question', title: 'Question', prompt: 'What would you charge?', ask: 'short' },
    { kind: 'groups', title: 'In groups', minutes: 10 }
  ];
  return openRoomHost({ storage: { 'hs-room-plan': JSON.stringify({ title: 'Drive session', goals: [], parts, at: null }), 'hs-room-talk': '' } });
}
function type(h, box, value) { box.focus(); box.value = value; box.dispatchEvent(new h.w.Event('input', { bubbles: true })); }
const pasteBox = (h) => h.root.querySelectorAll('textarea').filter(h.visible).filter((t) => /Meet link for each room/.test(t.placeholder))[0];
// A learner's panel in a room's call: what the Worker routes from it.
function fromRoom(h, pid, name, at, m) {
  const did = h.RL.apply(h.relay.room, { pid, name, isHere: () => true, room: at }, m, h.clock.t);
  if (did.error) throw new Error(did.error);
  h.relay.flush();
}
const btnByAria = (h, aria) => h.buttons().find((b) => b.getAttribute('aria-label') === aria);

test('the open question goes to the rooms the way the host chose, and what comes back is a designed row with Reply', async () => {
  const h = session();
  await h.advance(100);
  await h.press('Start a session');
  await h.advance(100);
  await h.press('Next: Question');
  // With the question still open, the rooms take it.
  await h.press('Tools');
  await h.press('Send to breakouts');
  assert.match(h.text(), /Each person answers/, 'the launch asks who answers the open question');
  await h.press('The room answers as one');
  await h.press('Send to breakouts');
  await h.press('Paste links instead');
  type(h, pasteBox(h), LINKS);
  await h.press('Send to breakouts');
  const b = h.relay.room.breakout;
  assert.ok(b, 'the rooms launched');
  assert.deepEqual([b.question && b.question.prompt, b.question && b.question.by], ['What would you charge?', 'room']);

  fromRoom(h, 'g1', 'Ana', 0, { t: 'roomsSay', body: 'We need five more minutes, see https://example.org/plan' });
  await h.advance(1000);
  const row = h.root.querySelectorAll('.room-post.is-say')[0];
  assert.ok(row, 'the message is a row');
  assert.ok(row.querySelector('.ctl-row-icon'), 'with its kind’s icon');
  assert.match(row.textContent, /Room 1/);
  assert.match(row.textContent, /Ana · just now/);
  assert.match(row.querySelector('.room-post-words').textContent, /^We need five more minutes, see$/);
  assert.equal(row.querySelector('.room-post-site').textContent, 'example.org', 'a website is a card');
  assert.match(h.text(), /1 new/, 'the room’s row counts what is unread');

  await h.press('Reply to Room 1');
  const input = h.root.querySelectorAll('input').find((x) => x.getAttribute('aria-label') === 'Reply to Room 1');
  type(h, input, 'Take five more');
  const send = btnByAria(h, 'Send to Room 1');
  send.click();
  await h.advance(1000);
  assert.deepEqual(b.thread[0].map((m) => [m.from, m.body]), [['room', 'We need five more minutes, see https://example.org/plan'], ['leader', 'Take five more']]);
  assert.equal((b.thread[1] || []).length, 0, 'the reply went to that room alone');
  assert.doesNotMatch(h.text(), /1 new/, 'replying reads the thread');

  fromRoom(h, 'g2', 'Bo', 0, { t: 'roomsAnswer', body: 'Per seat' });
  await h.advance(1000);
  const ans = h.root.querySelectorAll('.room-post.is-answer')[0];
  assert.ok(ans, 'the answer is a row');
  assert.match(ans.querySelector('.room-post-q').textContent, /What would you charge\?/, 'with the question it answers');
  assert.match(ans.textContent, /Bo/);
  assert.match(ans.textContent, /Per seat/);
  assert.ok([...ans.querySelectorAll('button')].some((x) => x.textContent.trim() === 'Show on the stage'));
  assert.doesNotMatch(h.text(), /Marked to show/, 'never the bare mark line');
});
