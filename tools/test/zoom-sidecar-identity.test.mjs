// In a Zoom meeting the leader's controls move to Zoom's side panel while the
// stage is shared. That copy can read a different saved identity, and then it
// joins as a participant with no controls (measured in a real meeting,
// December 30, 2026). The leader's copy hands over who it is with the room.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeWindow } from './fixtures/mini-dom.mjs';
const at = (p) => new URL('../../' + p, import.meta.url).pathname;

// The side panel's copy as it opens: its own saved identity, and what the
// leader's shared copy left for it. Returns who it then connects as.
function sidePanel(note) {
  const w = makeWindow();
  w.location.search = '?zym-abcd-efg&in=zoom';
  const kept = new Map();
  w.localStorage = { getItem: (k) => (kept.has(k) ? kept.get(k) : null), setItem: (k, v) => kept.set(k, String(v)), removeItem: (k) => kept.delete(k) };
  w.crypto = { getRandomValues: (b) => b.fill(7) };
  w.localStorage.setItem('hs-room-secret', 'b'.repeat(32));
  if (note) w.localStorage.setItem('hs-zoom-sidecar', JSON.stringify(note));
  w.ResizeObserver = function () { return { observe() {} }; };
  w.addEventListener = () => {};
  const d = w.document;
  if (!d.head) d.head = d.createElement('head');
  const mk = (attr, parent) => { const n = d.createElement('div'); n.setAttribute(attr, ''); (parent || d.body).appendChild(n); return n; };
  mk('data-room-ask').hidden = true;
  const page = mk('data-room-page');
  const root = mk('data-addon', page);
  mk('data-room-stage', page);
  const open = d.createElement('div'); open.setAttribute('data-state', 'open'); root.appendChild(open);
  w.OpenRoom = { mount: () => {} };
  w.load(at('assets/room-lib.js'));
  w.load(at('assets/room-client.js'));
  w.load(at('assets/room-page.js'));
  return w.RoomClient.secret();
}

test('the side panel becomes the leader whose shared copy left the note', () => {
  assert.equal(sidePanel({ code: 'zym-abcd-efg', me: 'a'.repeat(32), at: Date.now() }), 'a'.repeat(32));
});

test('an old note changes nothing', () => {
  assert.equal(sidePanel({ code: 'zym-abcd-efg', me: 'a'.repeat(32), at: Date.now() - 120000 }), 'b'.repeat(32));
  assert.equal(sidePanel(null), 'b'.repeat(32));
});
