// The room page (/room/) in an open room's breakout (ADDON-DESIGN.md, The
// rooms, rule 8; Open rooms, rule 7): with no Meet to carry the panel's frame
// messages, the page hands the panel's word on the rooms' clock and the call
// back to the stage in its frame, and hands it again whenever that stage loads.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { makeWindow } from './fixtures/mini-dom.mjs';
const require = createRequire(import.meta.url);
const RL = require('../../assets/room-lib.js');
const at = (p) => new URL('../../' + p, import.meta.url).pathname;
const read = (p) => readFileSync(at(p), 'utf8');

test('the page carries only the rooms’ clock and call back to its stage, and the stage reads only that', () => {
  const m = RL.toRoomPage('room', { phase: 'running', endsAt: 1733300000000 });
  assert.equal(m.hsRoomPage, 'frame');
  const f = RL.fromRoomPage(m);
  assert.equal(f.k, 'room');
  assert.equal(f.phase, 'running');
  assert.equal(f.endsAt, 1733300000000);
  assert.equal(RL.fromRoomPage(RL.toRoomPage('room', { phase: 'back', endsAt: null })).phase, 'back');
  assert.equal(RL.toRoomPage('you', { secret: 'a'.repeat(32) }), null, 'the room key never travels this way');
  assert.equal(RL.toRoomPage('edit', { on: true }), null);
  assert.equal(RL.fromRoomPage({ hsRoomPage: 'frame', payload: RL.frameMessage('you', { secret: 'a'.repeat(32) }) }), null);
  assert.equal(RL.fromRoomPage({ hsRoomPage: 'frame', payload: RL.frameMessage('room', { phase: 'over' }) }), null);
  assert.equal(RL.fromRoomPage({ hsRoomPage: 'mode', mode: 'roomdraw' }), null);
  assert.equal(RL.fromRoomPage(null), null);
});

// The room page itself, with the panel stood in for: what it gives the panel
// to call, and what reaches the stage's frame.
function roomPage() {
  const w = makeWindow();
  w.location.search = '?abc-defg-hij';
  const listeners = [];
  w.addEventListener = (t, f) => { if (t === 'message') listeners.push(f); };
  w.ResizeObserver = function () { return { observe() {} }; };
  const d = w.document;
  const mk = (tag, attr, parent) => { const n = d.createElement(tag); n.setAttribute(attr, ''); (parent || d.body).appendChild(n); return n; };
  mk('div', 'data-room-ask').hidden = true;
  const page = mk('div', 'data-room-page'); page.hidden = true;
  const root = mk('div', 'data-addon', page);
  const open = d.createElement('div'); open.setAttribute('data-state', 'open'); open.hidden = true; root.appendChild(open);
  mk('div', 'data-room-stage', page);
  mk('button', 'data-room-size', page);
  let mounted = null;
  w.OpenRoom = { mount: (o) => { mounted = o; } };
  w.load(at('assets/room-lib.js'));
  w.load(at('assets/room-page.js'));
  const frame = d.querySelector('iframe');
  const posted = [];
  frame.contentWindow = { postMessage: (m, origin) => posted.push({ m, origin }) };
  return { w, mounted, frame, posted, hear: (e) => listeners.forEach((f) => f(e)) };
}

test('the room page passes the panel’s clock to its stage, and again when the stage loads', () => {
  const { w, mounted, frame, posted, hear } = roomPage();
  assert.equal(typeof mounted.toStage, 'function', 'the panel has somewhere to send its stage words');
  mounted.toStage('you', { secret: 'a'.repeat(32) });
  assert.equal(posted.length, 0, 'only the rooms’ clock goes to the frame');
  mounted.toStage('room', { phase: 'running', endsAt: 99000 });
  assert.equal(posted.length, 1);
  assert.equal(posted[0].origin, 'https://humanshaped.org', 'to this site’s own page alone');
  assert.deepEqual(RL.fromRoomPage(posted[0].m), Object.assign(JSON.parse(posted[0].m.payload), {}));
  assert.equal(RL.fromRoomPage(posted[0].m).endsAt, 99000);
  frame.dispatchEvent(new w.Event('load'));
  assert.equal(posted.length, 2, 'a stage that loads later still hears it');
  hear({ source: frame.contentWindow, origin: 'https://humanshaped.org', data: { hsRoomPage: 'mode', mode: 'roomdraw' } });
  assert.equal(posted.length, 3, 'and once it says it is drawing');
  mounted.toStage('room', { phase: 'back', endsAt: 99000 });
  assert.equal(RL.fromRoomPage(posted[3].m).phase, 'back', 'the call back follows');
});

test('the panel and the stage are wired to it', () => {
  assert.match(read('assets/open-room.js'), /else if \(o\.toStage\) o\.toStage\(k, data\)/, 'with no Meet, the panel hands its stage words to the page');
  assert.match(read('assets/addon-stage.js'), /RL\.fromRoomPage\(e\.data\)/, 'the stage in the room page reads them');
});
