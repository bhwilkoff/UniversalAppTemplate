// The session file's rarer actions live in one Session file menu on the
// session's name (ADDON-DESIGN.md, The session file; Ben, December 9, 2026),
// never at the foot of the Session tab while it runs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openRoomHost } from './fixtures/open-room-harness.mjs';

function host(storage) {
  const parts = [{ kind: 'question', title: 'Question', prompt: 'What do you notice?', ask: 'short' }];
  return openRoomHost({ storage: Object.assign({ 'hs-room-plan': JSON.stringify({ title: 'Drive session', goals: [], parts, at: null }), 'hs-room-talk': '' }, storage || {}) });
}
async function started(h) { await h.advance(100); await h.press('Start a session'); await h.advance(100); }

test('the Session tab has no Drive block; the Session file menu holds its actions', async () => {
  const h = host({ 'hs-room-drive': JSON.stringify({ id: 'file123abcdef', name: 'Base rates' }) });
  await started(h);
  assert.doesNotMatch(h.text(), /Keep them in your Drive|Open from my Drive|Until you keep them/);
  const menu = h.root.querySelector('details.open-file-menu');
  assert.ok(menu, 'the Session file menu is on the session bar');
  const words = menu.textContent;
  assert.match(words, /In your Drive as Base rates/);
  assert.match(words, /Run another session/);
  assert.match(words, /Edit the plan/);
  assert.match(words, /Save to my Drive/);
  assert.equal(menu.querySelector('a').getAttribute('href'), '/plan/?file=file123abcdef');
});

test('a session with no file says where it is kept and offers Plan a whole session', async () => {
  const h = host();
  await started(h);
  const menu = h.root.querySelector('details.open-file-menu');
  assert.ok(menu);
  assert.match(menu.textContent, /Kept in this browser only/);
  assert.match(menu.textContent, /Plan a whole session/);
});
