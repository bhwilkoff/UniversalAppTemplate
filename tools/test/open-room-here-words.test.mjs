// How many have an open room open, in words that say what the relay counts
// (ADDON-DESIGN.md, Open rooms, rule 13). Real call, December 4, 2026 (late):
// a learner with Meet's panel and /room/ open was two people, "3 here" for
// two. The relay knows a browser by the room key in its storage
// (room-client.js), and Chrome keeps a panel inside Meet apart from
// humanshaped.org's own pages, so the two tabs hold two keys under two names
// (the account name in Meet, the typed one on /room/). It cannot tell they are
// one person, so the host's words count tabs.
// Real call, December 4, 2026 (realcall-2026-12-04-l2, 1a, 2a to 2d): the
// chip said "Open in 2 tabs" (the host's own included) beside "1 of 1 tabs
// answered" (without it), learners saw the chip too, and a picked answer on
// the stage left the learner's panel on "With Ben Wilkoff, on the main stage."
// Now both count the learners' tabs, in the singular for one, for the host only.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { openRoomHost } from './fixtures/open-room-harness.mjs';
const require = createRequire(import.meta.url);
const R = require('../../assets/room-lib.js');
const K = require('../../assets/part-card-lib.js');

test('the count says tabs, one or many, and nothing for none', () => {
  assert.equal(R.here(1), '1 open');
  assert.equal(R.here(3), '3 open');
  assert.equal(R.here(0), '');
});

test('an open room’s answer count and leave guard say tabs; a cohort’s still count people', () => {
  assert.equal(K.roomLines({ asking: true, answered: 1, here: 2, tabs: true })[0].text, '1 of 2 answered');
  assert.equal(K.roomLines({ asking: true, answered: 1, here: 2, tabs: true, dots: true })[0].text, '1 of 2 placed dots');
  assert.equal(K.roomLines({ asking: true, answered: 1, here: 2 })[0].text, '1 of 2 answered');
  assert.equal(K.leaveWords({ answered: 1, here: 2, tabs: true }, 'In groups'), '1 of 2 answered. Go to In groups?');
  assert.equal(K.leaveWords({ answered: 1, here: 2 }, 'In groups'), '1 of 2 answered. Go to In groups?');
});

test('one tab is a tab, not tabs', () => {
  assert.equal(K.roomLines({ asking: true, answered: 1, here: 1, tabs: true })[0].text, '1 of 1 answered');
  assert.equal(K.roomLines({ asking: true, answered: 0, here: 1, tabs: true, marks: true })[0].text, '0 of 1 marked');
  assert.equal(K.leaveWords({ answered: 0, here: 1, tabs: true }, 'In groups'), '0 of 1 answered. Go to In groups?');
});

test('one learner in Meet and on /room/ is two tabs to the relay, and the host reads it so', async () => {
  const parts = [{ kind: 'question', title: 'First question', prompt: 'What is one word for today?', ask: 'short' }];
  const h = openRoomHost({ storage: { 'hs-room-plan': JSON.stringify({ title: 'Drive session', goals: [], parts, at: null }), 'hs-room-talk': '' } });
  // One learner: their panel in Meet and their /room/ page, two keys, two names.
  h.relay.guests = [{ id: 'meet-key', name: 'Ana Account' }, { id: 'page-key', name: 'Test learner' }];
  await h.advance(100);
  await h.press('Start a session');
  await h.advance(100);
  assert.match(h.text(), /2 open/, 'the learner in Meet and the learner on /room/, not the host');
  assert.doesNotMatch(h.text(), /Open in \d+ tabs?/);
  assert.doesNotMatch(h.text(), /\b3 here\b/, 'never "3 here", which reads as three people');
  await h.press('Next: First question');
  h.relay.answer('page-key', { id: h.relay.room.question.id, body: 'Curious' });
  await h.advance(100);
  assert.match(h.text(), /1 of 2 answered/, 'the learner answered once, from one of their two tabs');
});

test('the chip and the meter count the same tabs', async () => {
  const parts = [{ kind: 'question', title: 'First question', prompt: 'What is one word for today?', ask: 'short' }];
  const h = openRoomHost({ storage: { 'hs-room-plan': JSON.stringify({ title: 'Drive session', goals: [], parts, at: null }), 'hs-room-talk': '' } });
  h.relay.guests = [{ id: 'g1', name: 'Ana' }];
  await h.advance(100);
  await h.press('Start a session');
  await h.press('Next: First question');
  h.relay.answer('g1', { id: h.relay.room.question.id, body: 'Curious' });
  await h.advance(100);
  assert.match(h.text(), /1 open/);
  assert.match(h.text(), /1 of 1 answered/);
  assert.doesNotMatch(h.text(), /tabs? answered|2 open/);
});

async function learner() {
  const h = openRoomHost({ guest: true, storage: { 'hs-room-name': 'Test learner' } });
  await h.advance(100);
  h.relay.lead({ t: 'start', title: 'Demo' });
  await h.advance(100);
  return h;
}

test('a learner sees no tab count, in Meet or on /room/', async () => {
  const h = await learner();
  assert.ok(h.relay.room.on, 'the session is on');
  assert.doesNotMatch(h.text(), /\btabs? open\b|Open in \d+ tabs?/);
});

test('with a picked answer on the stage, the learner’s line says so, not the welcome', async () => {
  const h = await learner();
  assert.match(h.text(), /on the main stage\./, 'before, the follow line');
  h.relay.lead({ t: 'ask', kind: 'short', prompt: 'What is one word for today?' });
  h.relay.answer('g1', { id: h.relay.room.question.id, body: 'Curious' });
  h.relay.lead({ t: 'close' });
  h.relay.lead({ t: 'pin', id: h.relay.room.aids.g1 });
  await h.advance(100);
  assert.equal(h.relay.room.show, 'answer');
  assert.doesNotMatch(h.text(), /With Ben, on the main stage|Follow along on the main stage/);
  assert.match(h.text(), /One answer is on the stage\./);
});

test('an open room says what its count counts in a tooltip (Ben, December 5, 2026)', () => {
  assert.match(K.roomLines({ asking: true, answered: 1, here: 2, tabs: true })[0].tip, /browser tabs/);
  assert.equal(K.roomLines({ asking: true, answered: 1, here: 2 })[0].tip, '');
  assert.match(R.HERE_TIP, /browser tabs/);
});
