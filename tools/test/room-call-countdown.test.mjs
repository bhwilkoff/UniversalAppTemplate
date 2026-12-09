// Countdown, then end room calls, as the panels draw and do it (ADDON-DESIGN.md,
// The rooms, rule 16; Ben, December 9, 2026: "Countdown, then end room
// calls"): the room card's countdown and its one filled button, and the
// cohort leader's panel ending the calls the app made at zero.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeWindow } from './fixtures/mini-dom.mjs';

const at = (p) => new URL('../../' + p, import.meta.url).pathname;
const FILES = ['assets/panel-controls.js', 'assets/live-lib.js', 'assets/signals-lib.js', 'assets/breakouts-lib.js', 'assets/rooms-view-lib.js',
  'assets/signals.js', 'assets/breakouts.js'];
function panel() {
  const w = makeWindow();
  FILES.forEach((f) => w.load(at(f)));
  const root = w.document.createElement('div');
  w.document.body.appendChild(root);
  return { w, root };
}
const vis = (n) => n.getClientRects().length > 0;
const MAIN = 'https://meet.google.com/mfe-otcw-tnp';
const soon = (s) => new Date(Date.now() + s * 1000).toISOString();

test('in the last thirty seconds the room card says when, and Back to the main call is its one filled button', () => {
  const { w, root } = panel();
  w.LiveSignals.roomCard(root, { name: 'Room 1', endsAt: soon(30), mainUrl: MAIN, endsCall: true, wayBack: null });
  assert.match(root.textContent, /Back to the main call in 0:30\. This room’s call ends then\./);
  w.PanelControls.settle(root);
  const filled = root.querySelectorAll('.ctl-primary').filter(vis).map((b) => b.textContent.trim());
  assert.deepEqual(filled, ['Back to the main call'], 'shown even when learners could not come back early');
});

test('a room whose call the app did not make is not told it ends', () => {
  const { w, root } = panel();
  w.LiveSignals.roomCard(root, { name: 'Room 1', endsAt: soon(20), mainUrl: MAIN, endsCall: false, wayBack: MAIN });
  assert.match(root.textContent, /Back to the main call in 0:20\./);
  assert.doesNotMatch(root.textContent, /call ends/);
  assert.equal(root.querySelectorAll('a').filter((a) => /Back to the main call/.test(a.textContent)).length, 1, 'one way back, not two');
});

test('before the countdown the way back is outlined, and there are no countdown words', () => {
  const { w, root } = panel();
  w.LiveSignals.roomCard(root, { name: 'Room 1', endsAt: soon(300), mainUrl: MAIN, endsCall: true, wayBack: MAIN });
  assert.doesNotMatch(root.textContent, /Back to the main call in/);
  w.PanelControls.settle(root);
  assert.deepEqual(root.querySelectorAll('.ctl-primary').filter(vis).map((b) => b.textContent.trim()), []);
});

const chain = () => {
  const p = Promise.resolve({ data: [], error: null });
  const b = new Proxy(function () {}, { get: (t, k) => (k === 'then' ? p.then.bind(p) : k === 'catch' ? p.catch.bind(p) : () => b), apply: () => b });
  return b;
};
const db = { from: () => chain(), rpc: () => Promise.resolve({ data: null, error: null }), channel: () => ({ on() { return this; }, subscribe() { return this; } }) };
function leader(w, box, st, groups, extra) {
  return w.Breakouts.start(Object.assign({
    db, mount: box, cohort: { id: 'c1', groups: [] }, session: { id: 's1' }, meId: 'lead',
    people: () => [], groups: () => groups, allGroups: () => groups, presence: () => ({}),
    signals: { state: () => st, send: () => Promise.resolve(), refresh: () => Promise.resolve() },
    reload: () => Promise.resolve(), nameOf: (id) => id, requests: () => [], roomPlaces: () => ({})
  }, extra || {}));
}
const settle = async () => { for (let i = 0; i < 6; i++) await new Promise((r) => setImmediate(r)); };

test('at the call back the leader’s panel ends the calls the app made, once, and never a pasted or pool call', async () => {
  const { w, root } = panel();
  const ended = [];
  w.MyDrive = { held: () => 'tok', endCall: (t, code) => { ended.push(code); return Promise.resolve({ ended: true }); } };
  const groups = [
    { id: 'g1', name: 'Room 1', breakout: true, app_made: true, meet_url: 'https://meet.google.com/aaa-bbbb-ccc', group_members: [] },
    { id: 'g2', name: 'Room 2', breakout: true, app_made: false, meet_url: 'https://meet.google.com/ddd-eeee-fff', group_members: [] },
    { id: 'g3', name: 'Room 3', breakout: true, app_made: true, ends_at: soon(300), meet_url: 'https://meet.google.com/ggg-hhhh-iii', group_members: [] }
  ];
  const st = { rooms: null, together: { id: 'sig2', created_at: new Date().toISOString() } };
  const b = leader(w, root, st, groups);
  await settle();
  assert.deepEqual(ended, ['aaa-bbbb-ccc'], 'the room given more time keeps its call until its own zero');
  b.draw(); await settle();
  assert.deepEqual(ended, ['aaa-bbbb-ccc'], 'never asked twice');
  assert.match(root.textContent, /More time, until/);
});

test('a co-leader’s panel with no Meet permission asks nothing and says nothing', async () => {
  const { w, root } = panel();
  w.MyDrive = { held: () => null, endCall: () => { throw new Error('asked'); } };
  const groups = [{ id: 'g1', name: 'Room 1', breakout: true, app_made: true, meet_url: 'https://meet.google.com/aaa-bbbb-ccc', group_members: [] }];
  leader(w, root, { rooms: null, together: { id: 'sig2', created_at: new Date().toISOString() } }, groups);
  await settle();
  assert.doesNotMatch(root.textContent, /still open/);
});
