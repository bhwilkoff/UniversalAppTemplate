// In Zoom, a page cannot open a window that keeps an opener, and Zoom's
// breakout rooms are host-only (drive-session-zoom audit, rows 21 and 32).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
const require = createRequire(import.meta.url);
const S = require('../../assets/room-screen-lib.js');
const read = (p) => readFileSync(new URL('../../' + p, import.meta.url), 'utf8');

function shim() {
  const mk = (tag) => ({ tag, children: [], className: '', textContent: '', setAttribute() {}, appendChild(c) { this.children.push(c); return c; } });
  globalThis.document = { createElement: mk };
  globalThis.window = globalThis;
  globalThis.PanelControls = { b: (t) => ({ tag: 'button', textContent: t, children: [] }) };
}
const texts = (n) => [n.textContent].concat((n.children || []).flatMap(texts));

test('in Zoom, Share our screen is replaced by one plain sentence and never opens a window', () => {
  shim();
  let opened = 0; globalThis.open = () => { opened++; };
  const z = S.box({ sharing: null, canShare: true, inZoom: true, url: () => '', set() {}, clear() {}, redraw() {} });
  const all = texts(z).join(' ');
  assert.match(all, /Zoom’s Share/);
  assert.doesNotMatch(all, /Share our screen/);
  assert.equal(opened, 0);
  const m = S.box({ sharing: null, canShare: true, url: () => '', set() {}, clear() {}, redraw() {} });
  assert.match(texts(m).join(' '), /Share our screen/);
});

test('Make leader and Send to breakouts say the host rule only in Zoom', () => {
  const src = read('assets/open-room.js');
  assert.match(src, /if \(IN_ZOOM\) say\('Zoom’s host must also be the one who sends people to breakout rooms/);
  assert.match(src, /zhost\.hidden = !\(IN_ZOOM && !\(window\.HSZoom && window\.HSZoom\.host\)\)/);
  assert.match(src, /if \(IN_ZOOM\) box\.appendChild\(zhost\)/);
});

test('in Zoom a guest\'s Keep a copy appears in the panel (Zoom saves no downloads)', async () => {
  const { readFileSync } = await import('node:fs');
  const src = readFileSync(new URL('../../assets/open-room.js', import.meta.url), 'utf8');
  assert.match(src, /if \(box && o\.side && o\.side\.zoom\) \{[\s\S]{0,400}open-copy/);
});

test('Send to breakouts ends the shared stage and retries when Zoom says the sidecar cannot make rooms', async () => {
  const { readFileSync } = await import('node:fs');
  const src = readFileSync(new URL('../../assets/open-room.js', import.meta.url), 'utf8');
  assert.match(src, /sidecar\|not supported/);
  assert.match(src, /o\.side\.endActivity\(\)/);
});
