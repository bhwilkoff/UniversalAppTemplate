// Batch B, December 10, 2026: in a Zoom meeting, windows and new-tab links go
// to the person's own browser (assets/zoom-links.js); elsewhere nothing changes.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
const src = readFileSync(new URL('../../assets/zoom-links.js', import.meta.url), 'utf8');
function load(search, opened) {
  const win = { open: () => 'native', zoomSdk: { openUrl: (o) => { opened.push(o.url); return Promise.resolve(); } } };
  const ctx = { window: win, location: { search, href: 'https://humanshaped-zoom.example/addon/' + search, origin: 'https://humanshaped-zoom.example' }, document: { addEventListener() {} }, URL, Promise, console };
  vm.runInNewContext(src, ctx);
  return win;
}
test('in Zoom, window.open goes to the browser, and this site\'s pages open on humanshaped.org', () => {
  const opened = [];
  const w = load('?in=zoom', opened);
  const r = w.open('/record/?c=x&s=1', 'hs-record', 'popup');
  assert.equal(opened[0], 'https://humanshaped.org/record/?c=x&s=1');
  assert.equal(r.closed, false, 'callers see an open window, not a blocked one');
  w.open('https://someone.github.io/app/');
  assert.equal(opened[1], 'https://someone.github.io/app/');
  assert.equal(w.open('javascript:alert(1)'), 'native', 'only web addresses are handed to Zoom');
});
test('outside Zoom nothing changes', () => {
  const opened = [];
  const w = load('?c=abc', opened);
  assert.equal(w.open('/x'), 'native');
  assert.equal(opened.length, 0);
  assert.equal(w.HSZoomLinks, undefined);
});

test('in Zoom, a site off the allow list is never framed: the site check says refuses', async () => {
  const opened = [];
  const win = { open: () => 'native', fetch: async () => new Response(JSON.stringify({ ok: true })), zoomSdk: { openUrl: () => Promise.resolve() } };
  const ctx = { window: win, location: { search: '?in=zoom', href: 'https://z.example/addon/?in=zoom', origin: 'https://z.example' }, document: { addEventListener() {} }, URL, Promise, console, Response };
  vm.runInNewContext(src, ctx);
  const off = await (await win.fetch('https://rooms.example/frame?url=' + encodeURIComponent('https://example.com/page'))).json();
  assert.deepEqual([off.ok, off.why], [false, 'refuses']);
  const on = await (await win.fetch('https://rooms.example/frame?url=' + encodeURIComponent('https://ana.github.io/app/'))).json();
  assert.equal(on.ok, true, 'a learner app on github.io goes to the real check');
  assert.equal(win.HSZoomLinks.frames('https://www.youtube.com/watch?v=1'), true);
  assert.equal(win.HSZoomLinks.frames('https://evilgithub.io/'), false);
});

test('Ideas at Play models are framed in Zoom, its own pages are not (they send X-Frame-Options: DENY)', () => {
  const win = { open: () => 'native', fetch: async () => new Response('{}'), zoomSdk: { openUrl: () => Promise.resolve() } };
  const ctx = { window: win, location: { search: '?in=zoom', href: 'https://z.example/addon/?in=zoom', origin: 'https://z.example' }, document: { addEventListener() {} }, URL, Response, decodeURIComponent, JSON, Promise };
  vm.runInNewContext(src, ctx);
  assert.equal(win.HSZoomLinks.frames('https://ideasatplay.org/play/the-positive-test-fa15c9?v=8'), true);
  assert.equal(win.HSZoomLinks.frames('https://ideasatplay.org/'), false);
});
