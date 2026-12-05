// How many have an open room open, in words that say what the relay counts
// (ADDON-DESIGN.md, Open rooms, rule 13). Real call, December 4, 2026 (late):
// a learner with Meet's panel and /room/ open was two people, "3 here" for
// two. The relay knows a browser by the room key in its storage
// (room-client.js), and Chrome keeps a panel inside Meet apart from
// humanshaped.org's own pages, so the two tabs hold two keys under two names
// (the account name in Meet, the typed one on /room/). It cannot tell they are
// one person, so the host's words count tabs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { openRoomHost } from './fixtures/open-room-harness.mjs';
const require = createRequire(import.meta.url);
const R = require('../../assets/room-lib.js');
const K = require('../../assets/part-card-lib.js');

test('the count says tabs, one or many', () => {
  assert.equal(R.here(1), 'Open in 1 tab');
  assert.equal(R.here(3), 'Open in 3 tabs');
});

test('an open room’s answer count and leave guard say tabs; a cohort’s still count people', () => {
  assert.equal(K.roomLines({ asking: true, answered: 1, here: 2, tabs: true })[0].text, '1 of 2 tabs answered');
  assert.equal(K.roomLines({ asking: true, answered: 1, here: 2, tabs: true, dots: true })[0].text, '1 of 2 tabs placed dots');
  assert.equal(K.roomLines({ asking: true, answered: 1, here: 2 })[0].text, '1 of 2 answered');
  assert.equal(K.leaveWords({ answered: 1, here: 2, tabs: true }, 'In groups'), '1 of 2 tabs answered. Go to In groups?');
  assert.equal(K.leaveWords({ answered: 1, here: 2 }, 'In groups'), '1 of 2 answered. Go to In groups?');
});

test('one learner in Meet and on /room/ is two tabs to the relay, and the host reads it so', async () => {
  const parts = [{ kind: 'question', title: 'First question', prompt: 'What is one word for today?', ask: 'short' }];
  const h = openRoomHost({ storage: { 'hs-room-plan': JSON.stringify({ title: 'Drive session', goals: [], parts, at: null }), 'hs-room-talk': '' } });
  // One learner: their panel in Meet and their /room/ page, two keys, two names.
  h.relay.guests = [{ id: 'meet-key', name: 'Ana Account' }, { id: 'page-key', name: 'Test learner' }];
  await h.advance(100);
  await h.press('Start a session');
  await h.advance(100);
  assert.match(h.text(), /Open in 3 tabs/, 'the host, the learner in Meet, the learner on /room/');
  assert.doesNotMatch(h.text(), /\b3 here\b/, 'never "3 here", which reads as three people');
  await h.press('Next: First question');
  h.relay.answer('page-key', { id: h.relay.room.question.id, body: 'Curious' });
  await h.advance(100);
  assert.match(h.text(), /1 of 2 tabs answered/, 'the learner answered once, from one of their two tabs');
});
