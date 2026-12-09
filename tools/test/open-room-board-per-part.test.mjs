// Each part its own board (Ben, December 5, 2026; ADDON-DESIGN.md, Board
// templates, rule 5), in an open room: a Drive session's second Draw together
// part opened on the first part's drawing cleared, and going back cleared it
// again. The host's panel driven against a stand-in relay on the real
// tools/rooms/room-logic.js (fixtures/open-room-harness.mjs).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openRoomHost } from './fixtures/open-room-harness.mjs';

const el = (id) => ({ id, type: 'rectangle', version: 1, versionNonce: 1, x: 0, y: 0 });
function draw(h, id) {
  const did = h.RL.apply(h.relay.room, { pid: 'g1', name: 'Ana', hostHere: true, isHere: () => true, present: [] }, { t: 'strokes', elements: [el(id)] }, h.clock.t);
  assert.ok(did.strokes, 'the stroke was taken: ' + JSON.stringify(did));
}
const ids = (h) => Object.keys(h.relay.room.drawing || {}).sort();

test('in an open room each Draw together part has its own drawing, and going back brings it back', async () => {
  const parts = [{ kind: 'draw', title: 'First board' }, { kind: 'draw', title: 'Second board' }];
  const h = openRoomHost({ storage: { 'hs-room-plan': JSON.stringify({ title: 'Drive session', goals: [], parts, at: null }), 'hs-room-talk': '' } });
  await h.advance(100);
  await h.press('Start a session');
  await h.advance(100);
  if (h.relay.room.show !== 'draw') await h.press('Next: First board');
  assert.equal(h.relay.room.show, 'draw');
  draw(h, 'first');
  await h.press('Next: Second board');
  assert.deepEqual(ids(h), [], 'the second part starts on a fresh drawing');
  draw(h, 'second');
  await h.advance(1000);
  const row = h.buttons().find((b) => /First board$/.test(b.textContent.trim()));
  assert.ok(row, 'the run of show has the first part');
  row.click();
  await h.advance(0);
  assert.deepEqual(ids(h), ['first'], 'going back brings the first part’s drawing back');
  await h.press('Next: Second board');
  assert.deepEqual(ids(h), ['second'], 'and forward again, the second’s');
});
