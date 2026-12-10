// See what each learner sees, and Not recording (ADDON-DESIGN.md; Ben chose
// "See what each learner sees" and "Last session + recording warning" on
// December 9, 2026). The leader's People tab shows where each learner's panel
// is and what they chose to show; the leader's chips say Not recording until
// the session's recorder runs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { apply, blank, hostPlaces } from '../rooms/room-logic.js';
const require = createRequire(import.meta.url);
const A = require('../../assets/addon-lib.js');
const PK = require('../../assets/part-card-lib.js');
const read = (p) => readFileSync(new URL('../../' + p, import.meta.url), 'utf8');

test('where a learner’s panel is: the Session, Tools, or the room it is in', () => {
  assert.equal(A.panelAt({}), 'session');
  assert.equal(A.panelAt({ tab: 'now' }), 'session');
  assert.equal(A.panelAt({ tab: 'tools' }), 'tools');
  assert.equal(A.panelAt({ tab: 'people' }), 'session');
  assert.equal(A.panelAt({ tab: 'tools', roomId: 'g1' }), 'room:g1');
});

test('what a learner chose to show: the route and the name, or asking', () => {
  assert.equal(A.showingOf({}), null);
  const app = { kind: 'app', url: 'https://bea.github.io/garden-swap/' };
  assert.deepEqual(A.showingOf({ item: app, name: 'Garden Swap' }), { route: 'stage', name: 'Garden Swap', asking: true });
  assert.deepEqual(A.showingOf({ item: app, onStage: true, name: 'Garden Swap' }), { route: 'stage', name: 'Garden Swap', asking: false });
  assert.deepEqual(A.showingOf({ item: { kind: 'tab', url: 'https://bea.onrender.com/' }, onStage: true }), { route: 'tab', name: 'bea.onrender.com', asking: false });
  assert.deepEqual(A.showingOf({ item: { kind: 'screen', url: 'https://humanshaped.org/share/' }, onStage: true }), { route: 'screen', name: '', asking: false });
  // An open room's offer: its address, and whether it is for everyone's tab.
  assert.deepEqual(A.showingOf({ url: 'https://ana.example/', tab: true }), { route: 'tab', name: 'ana.example', asking: true });
  assert.deepEqual(A.showingOf({ route: 'screen' }), { route: 'screen', name: '', asking: false });
});

test('only the two small fields, in their own shapes, are sent or read', () => {
  assert.deepEqual(A.cleanPlace('session', null), { at: 'session', showing: null });
  assert.deepEqual(A.cleanPlace('room:6f1c2a', { route: 'tab', name: 'x'.repeat(200), asking: false, url: 'https://secret/' }), { at: 'room:6f1c2a', showing: { route: 'tab', name: 'x'.repeat(80), asking: false } });
  assert.equal(A.cleanPlace('my screen', null), null);
  assert.equal(A.cleanPlace('session', { route: 'video' }).showing, null);
});

test('the leader’s row: status pieces from the registry, never sentences', () => {
  assert.deepEqual(A.placeLine({ open: false, at: 'tools', showing: { route: 'stage', name: 'Garden', asking: false } }), { at: { state: 'closed' }, shown: null });
  assert.deepEqual(A.placeLine({ open: true }), { at: { state: 'session' }, shown: null });
  assert.deepEqual(A.placeLine({ open: true, at: 'tools' }).at, { state: 'tools' });
  assert.deepEqual(A.placeLine({ open: true, at: 'room:g1', roomName: 'Garden' }).at, { state: 'room', name: 'Garden' });
  assert.deepEqual(A.placeLine({ open: true, at: 'room:g1' }).at, { state: 'room', name: 'A breakout room' });
  assert.deepEqual(A.placeLine({ open: true, showing: { route: 'tab', name: 'Garden', asking: false } }).shown, { state: 'tab', name: 'Garden' });
  assert.deepEqual(A.placeLine({ open: true, showing: { route: 'stage', name: 'Garden', asking: true } }).shown, { state: 'asking', name: 'Garden' });
  assert.deepEqual(A.placeLine({ open: true, showing: { route: 'screen', name: '', asking: false } }).shown, { state: 'screen', name: '' });
  // Every state is a word in the kit's registry.
  const ui = read('assets/ui.js');
  ['session', 'tools', 'room', 'closed'].forEach((s) => assert.match(ui, new RegExp('panel: \\{[^}]*' + s + ':')));
  ['asking', 'stage', 'tab', 'screen'].forEach((s) => assert.match(ui, new RegExp('shown: \\{[^}]*' + s + ':')));
});

test('an open room keeps each panel’s place for the host alone, and a breakout room from its call', () => {
  const r = blank(), host = { pid: 'h', name: 'Host', isHere: () => true }, bo = { pid: 'b', name: 'Bo', isHere: () => true }, cy = { pid: 'c', name: 'Cy', isHere: () => true };
  apply(r, host, { t: 'start', title: 'x' }, 1);
  assert.deepEqual(apply(r, bo, { t: 'place', at: 'session', showing: { route: 'tab', name: 'Bo app', asking: true } }, 2), { places: true });
  assert.match(apply(r, bo, { t: 'place', at: 'everything' }, 3).error, /understood/);
  r.breakout = { rooms: [{ name: 'Garden', members: ['c'] }] };
  const out = hostPlaces(r, { main: ['h', 'b'], rooms: { 0: ['c'] } });
  assert.deepEqual(out, { places: [
    { id: 'b', at: 'session', showing: { route: 'tab', name: 'Bo app', asking: true } },
    { id: 'c', at: 'room:0', room: 'Garden', showing: null }
  ] });
  // Someone who has left is not listed, whatever they sent before.
  assert.deepEqual(hostPlaces(r, { main: ['h'], rooms: {} }), { places: [] });
  assert.equal(hostPlaces(blank(), { main: [], rooms: {} }), null);
  // The places go to the host's socket only.
  const worker = read('tools/rooms/worker.js');
  assert.match(worker, /places && s\.who\.pid === this\.room\.host/);
});

test('Not recording from the start until the recorder runs, then Recording; never without a recorder', () => {
  assert.equal(PK.recordChip({ started: false, recording: false, canRecord: true }), null);
  assert.deepEqual(PK.recordChip({ started: true, recording: false, canRecord: true }), { text: 'Not recording', warn: true, act: 'Record', compact: true });
  assert.deepEqual(PK.recordChip({ started: true, recording: true, canRecord: true }), { text: 'Recording', on: true });
  assert.deepEqual(PK.recordChip({ started: false, recording: true, canRecord: true }), { text: 'Recording', on: true });
  // An open room or a Drive session has no recorder.
  assert.equal(PK.recordChip({ started: true, recording: false, canRecord: false }), null);
  // The chip's action is drawn in the chip line, which keeps its height.
  const frame = read('assets/panel-frame.js');
  assert.match(frame, /p2-chip-act/);
  assert.match(read('assets/site.css'), /\.p2-chip\.is-warn/);
});
