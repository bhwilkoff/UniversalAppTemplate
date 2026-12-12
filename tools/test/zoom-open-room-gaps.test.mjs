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
  assert.match(src, /mountSide\.endActivity\(\)/);
  assert.match(src, /var mountSide = o\.side;/);
});

test('in Zoom with an offer, Share our screen offers the screen and a key, then opens a link carrying only code and key', () => {
  shim();
  Object.defineProperty(globalThis, 'crypto', { configurable: true, value: { randomUUID: () => 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', getRandomValues: (b) => { b.fill(171); return b; } } });
  let offered = null, url = null;
  globalThis.open = (u) => { url = u; return { closed: false }; };
  globalThis.PanelControls = { b: (t, k, fn) => ({ tag: 'button', textContent: t, children: [], onclick: fn }) };
  globalThis.addEventListener = () => {}; globalThis.removeEventListener = () => {}; globalThis.setInterval = () => 0; globalThis.clearInterval = () => {};
  const z = S.box({ sharing: null, canShare: true, inZoom: true, offer: (s, k) => { offered = [s, k]; }, url: (s, k) => S.shareUrl('https://humanshaped.org', { screen: s, name: 'Room 1', code: 'abc-defg-hij', key: k }), set() {}, clear() {}, redraw() {} });
  const btn = (n) => n.tag === 'button' ? n : (n.children || []).map(btn).find(Boolean);
  const b = btn(z);
  assert.equal(b.textContent, 'Share our screen');
  b.onclick();
  assert.deepEqual(offered, ['aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'ab'.repeat(16)]);
  assert.equal(new URL(url).searchParams.get('key'), 'ab'.repeat(16));
  const u = new URL(S.shareUrl('https://humanshaped.org', { screen: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', name: 'R', code: 'abc-defg-hij', key: 'ab'.repeat(16) }));
  assert.equal(u.searchParams.get('key'), 'ab'.repeat(16));
  assert.equal(new URL(S.shareUrl('https://humanshaped.org', { screen: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', name: 'R', code: 'abc-defg-hij', key: 'nope' })).searchParams.get('key'), null);
  assert.deepEqual([...u.searchParams.keys()].sort(), ['code', 'key', 'room', 'screen']);
  assert.match(read('assets/share.js'), /claim\(\{ on: true \}\)/);
});

test('in Zoom a room shares with Zoom\'s own Share: the panel offers no browser share page (Ben, December 11, 2026)', async () => {
  const { readFileSync } = await import('node:fs');
  const src = readFileSync(new URL('../../assets/open-room.js', import.meta.url), 'utf8');
  const box = src.slice(src.indexOf('function screenBox'), src.indexOf('function screenBox') + 900);
  assert.match(box, /offer: null/);
  assert.doesNotMatch(box, /roomsScreenOffer/);
});

test('the host stage counts its own deck with the point-by-point marks, not the cleaned deck the room sends', () => {
  const src = readFileSync(new URL('../../assets/open-room.js', import.meta.url), 'utf8');
  assert.match(src, /function shown\(\) \{ return roomDeck != null && roomDeck !== deck\(\) \? R\.deckBody\(roomDeck\) : talk; \}/);
});
