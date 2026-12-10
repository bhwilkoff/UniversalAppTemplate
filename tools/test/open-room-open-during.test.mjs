// Open during this part (ADDON-DESIGN.md): while a part with items to open is
// the part on now, a learner's panel has one group of rows under what to do
// now, and the leader's card has the same rows in the part's own section;
// both go when the part changes. The panels driven against a stand-in relay
// on the real tools/rooms/room-logic.js (fixtures/open-room-harness.mjs).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openRoomHost } from './fixtures/open-room-harness.mjs';

const items = [
  { kind: 'drive', id: 'd1', title: 'Reading for today', type: 'application/vnd.google-apps.document', url: 'https://docs.google.com/document/d/d1/edit' },
  { kind: 'link', title: 'example.org', url: 'https://example.org/map' }
];
const groups = (h) => h.root.querySelectorAll('.open-during').filter(h.visible);
const names = (g) => g.querySelectorAll('.open-item-name').map((a) => a.textContent);

test('the leader’s card shows the part’s items in its own section while it is on, and sends them to the room', async () => {
  const parts = [
    { kind: 'card', title: 'Read and mark', body: 'Read the piece and mark one line.', open: items },
    { kind: 'card', title: 'Talk it over', body: 'Share the line you marked.' }
  ];
  const h = openRoomHost({ storage: { 'hs-room-plan': JSON.stringify({ title: 'Drive session', goals: [], parts, at: null }), 'hs-room-talk': '' } });
  await h.advance(100);
  await h.press('Start a session');
  await h.advance(100);
  assert.equal(groups(h).length, 0, 'nothing before the part');
  await h.press('Next: Read and mark');
  await h.advance(100);
  assert.deepEqual(h.relay.room.open.map((x) => x.title), ['Reading for today', 'example.org']);
  const g = groups(h);
  assert.equal(g.length, 1);
  assert.equal(g[0].querySelector('h3').textContent, 'Open during this part');
  assert.deepEqual(names(g[0]), ['Reading for today', 'example.org']);
  assert.ok(g[0].querySelectorAll('a').every((a) => a.target === '_blank'), 'each opens in a new tab');
  assert.equal(g[0].querySelectorAll('button').length, 0, 'no stage action of its own');
  let p = g[0].parentNode; while (p && !/\bpc-part\b|pc-extra|pc-section/.test(p.className || '') && p !== h.root) p = p.parentNode;
  assert.notEqual(p, h.root, 'inside the part’s own section');
  await h.press('Next: Talk it over');
  await h.advance(100);
  assert.deepEqual(h.relay.room.open, [], 'the room drops them when the part changes');
  assert.equal(groups(h).length, 0);
});

test('a learner sees Open during this part under what to do now only while the part is on', async () => {
  const h = openRoomHost({ guest: true, storage: { 'hs-room-name': 'Test learner' } });
  await h.advance(100);
  h.relay.lead({ t: 'start', title: 'Demo' });
  await h.advance(100);
  assert.equal(groups(h).length, 0);
  h.relay.lead({ t: 'card', body: 'Read the piece and mark one line.' });
  h.relay.lead({ t: 'open', items });
  await h.advance(100);
  const g = groups(h);
  assert.equal(g.length, 1);
  assert.equal(g[0].querySelector('h2').textContent, 'Open during this part');
  assert.deepEqual(names(g[0]), ['Reading for today', 'example.org']);
  assert.ok(g[0].querySelectorAll('a').every((a) => a.target === '_blank' && a.rel === 'noopener'));
  assert.equal(g[0].textContent, 'Open during this partReading for todayexample.org', 'no count, no caption');
  assert.ok(g[0].querySelectorAll('svg').length === 2, 'each row has its kind’s icon');
  // Under what to do now: after the follow line, before the status line.
  const pane = g[0].parentNode, kids = pane.childNodes;
  assert.ok(kids.indexOf(g[0]) > 0, 'what to do now comes first');
  h.relay.lead({ t: 'card', body: 'Share the line you marked.' });
  h.relay.lead({ t: 'open', items: [] });
  await h.advance(100);
  assert.equal(groups(h).length, 0, 'gone when the part changes');
});
