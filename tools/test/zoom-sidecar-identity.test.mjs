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
function sidePanel(note) { return page(note).RoomClient.secret(); }
function page(note) {
  const w = makeWindow();
  w.location.search = '?zym-abcd-efg&in=zoom';
  const kept = new Map();
  w.localStorage = { getItem: (k) => (kept.has(k) ? kept.get(k) : null), setItem: (k, v) => kept.set(k, String(v)), removeItem: (k) => kept.delete(k) };
  w.crypto = { getRandomValues: (b) => b.fill(7) };
  w.localStorage.setItem('hs-room-secret', 'b'.repeat(32));
  if (note) w.localStorage.setItem('hs-zoom-sidecar', JSON.stringify(note));
  w.ResizeObserver = function () { return { observe() {} }; };
  const on = {};
  w.addEventListener = (t, f) => { (on[t] = on[t] || []).push(f); };
  w.dispatchEvent = (e) => (on[e.type] || []).forEach((f) => f(e));
  w.Event = class { constructor(type) { this.type = type; } };
  w.setInterval = () => 0;
  w.clearInterval = () => {};
  w.setTimeout = setTimeout;
  const d = w.document;
  if (!d.head) d.head = d.createElement('head');
  const mk = (attr, parent) => { const n = d.createElement('div'); n.setAttribute(attr, ''); (parent || d.body).appendChild(n); return n; };
  mk('data-room-ask').hidden = true;
  const page = mk('data-room-page');
  const root = mk('data-addon', page);
  mk('data-room-stage', page);
  const open = d.createElement('div'); open.setAttribute('data-state', 'open'); root.appendChild(open);
  w.OpenRoom = { mount: (o) => { w.mounted = o; } };
  w.load(at('assets/room-lib.js'));
  w.load(at('assets/room-client.js'));
  w.load(at('assets/room-page.js'));
  return w;
}

test('the side panel becomes the leader whose shared copy left the note', () => {
  assert.equal(sidePanel({ code: 'zym-abcd-efg', me: 'a'.repeat(32), at: Date.now() }), 'a'.repeat(32));
});

test('an old note changes nothing', () => {
  assert.equal(sidePanel({ code: 'zym-abcd-efg', me: 'a'.repeat(32), at: Date.now() - 120000 }), 'b'.repeat(32));
  assert.equal(sidePanel(null), 'b'.repeat(32));
});

// The leader's copy, with Zoom stood in for. A reviewer who closes the stage
// and opens it again needs the side panel again, not only the first time.
test('each time the stage opens, the leader asks Zoom for the side panel', async () => {
  const w = page(null);
  let changed = null, asked = 0;
  const zoom = {
    config: () => Promise.resolve({}),
    getUserContext: () => Promise.resolve({ role: 'host' }),
    addEventListener: (name, f) => { if (name === 'onCollaborateChange') changed = f; },
    startCollaborateSidecar: () => { asked++; return Promise.resolve({}); },
    expandApp: () => Promise.resolve({}),
    getRunningContext: () => Promise.resolve({}),
    callZoomApi: () => Promise.resolve({})
  };
  w.zoomSdk = zoom;
  const sdk = w.document.head.children.find((n) => /zoom\.us\/sdk/.test(n.src || ''));
  const settle = () => new Promise((r) => setTimeout(r, 20));
  sdk.onload();
  await settle();
  w.innerWidth = 1484;
  const open = async () => { changed({ action: 'start' }); w.dispatchEvent(new w.Event('resize')); await settle(); };
  await open();
  assert.equal(asked, 1);
  changed({ action: 'end' });
  await open();
  assert.equal(asked, 2);
});

// Zoom asks the host before it shares. Unanswered or refused, nothing is
// shared, and the panel must go on offering to open the stage.
test('a stage Zoom did not open is not called open', async () => {
  const w = page(null);
  w.zoomSdk = {
    config: () => Promise.resolve({}),
    getUserContext: () => Promise.resolve({ role: 'host' }),
    addEventListener: () => {},
    startCollaborate: () => Promise.reject(new Error('startCollaborate took longer than 10000ms to respond.')),
    expandApp: () => Promise.resolve({}),
    getRunningContext: () => Promise.resolve({}),
    callZoomApi: () => Promise.resolve({ isActiveCollaboration: false, collaborationInitiator: { participantUUID: '' } })
  };
  const sdk = w.document.head.children.find((n) => /zoom\.us\/sdk/.test(n.src || ''));
  sdk.onload();
  await new Promise((r) => setTimeout(r, 20));
  await assert.rejects(w.mounted.side.startActivity());
  assert.equal(w.mounted.side.stageState(), false);
});
