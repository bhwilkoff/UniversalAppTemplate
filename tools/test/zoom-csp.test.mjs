// December 10, 2026 (tick 64): YouTube didn't load in Zoom because the Zoom
// Worker's own Content-Security-Policy had no YouTube in script-src, though
// the Marketplace allow list did. Every outside script a Zoom page loads,
// in its HTML or from its scripts, must be in the Worker's script-src.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { withZoomHeaders, localScripts } from '../zoom-host/worker.js';

const root = new URL('../../', import.meta.url);
const read = (p) => readFileSync(new URL(p, root), 'utf8');
const csp = withZoomHeaders(new Response('', { headers: { 'Content-Type': 'text/html' } })).headers.get('Content-Security-Policy');
const directive = (name) => (csp.split(';').map((d) => d.trim()).find((d) => d.startsWith(name + ' ')) || '').split(/\s+/).slice(1);
const hostOf = (u) => new URL(u).origin;

test('every outside script a Zoom page loads is allowed by the Worker', () => {
  const allowed = directive('script-src');
  const pages = ['addon/index.html', 'addon/stage/index.html', 'room/index.html', 'board/index.html', 'zoom/index.html'];
  const hosts = new Set();
  for (const p of pages) {
    for (const m of localScripts(read(p)).matchAll(/<script[^>]+src="(https:\/\/[^"]+)"/g)) hosts.add(hostOf(m[1]));
  }
  for (const f of readdirSync(new URL('assets/', root)).filter((f) => f.endsWith('.js'))) {
    for (const m of read('assets/' + f).matchAll(/\.src = '(https:\/\/[^']+)'/g)) hosts.add(hostOf(m[1]));
  }
  const missing = [...hosts].filter((h) => !allowed.includes(h));
  assert.deepEqual(missing, [], 'add these to script-src in tools/zoom-host/worker.js: ' + missing.join(' '));
});

// December 14, 2026: the board's library, fonts, and styles ship with the
// Worker (SELF_HOSTED), so the policy names no public CDN that a reviewer
// reading the header would flag (D3-DAST-RESULTS.md, "To decide").
test('the policy names no public CDN Zoom flags', () => {
  for (const d of ['script-src', 'style-src', 'font-src']) {
    for (const h of ['https://cdn.jsdelivr.net', 'https://unpkg.com', 'https://cdnjs.cloudflare.com']) assert.ok(!directive(d).includes(h), d + ' still names ' + h);
  }
});

test('models that run Python or R in the browser may compile WebAssembly (December 11, 2026: 23 of 78 models)', () => {
  assert.ok(directive('script-src').includes("'wasm-unsafe-eval'"), "script-src needs 'wasm-unsafe-eval' for Pyodide and webR");
  assert.ok(directive('worker-src').includes('blob:'), 'their workers start from blob: URLs');
});

test('only the sandboxed model frame may use eval; the stage pages never may (December 11, 2026)', async () => {
  const { MODEL_CSP } = await import('../zoom-host/worker.js');
  assert.ok(!directive('script-src').includes("'unsafe-eval'"), 'the page that holds the Drive token must not allow eval');
  assert.match(MODEL_CSP, /'unsafe-eval'/);
  assert.match(MODEL_CSP, /'wasm-unsafe-eval'/);
  assert.ok(withZoomHeaders(new Response('', { headers: { 'Content-Type': 'text/html' } }), MODEL_CSP).headers.get('Content-Security-Policy').includes("'unsafe-eval'"));
  assert.match(read('model-frame/index.html'), /hsFrame/);
  assert.match(read('assets/addon-stage.js'), /f\.src = '\/model-frame\/'/);
});

test('no page loads from a host Zoom refused in Development (cdnjs.cloudflare.com, December 11, 2026)', () => {
  for (const f of readdirSync(new URL('assets/', root)).filter((f) => f.endsWith('.js'))) {
    assert.ok(!/https:\/\/cdnjs\.cloudflare\.com/.test(read('assets/' + f)), f + ' loads from cdnjs; use cdn.jsdelivr.net');
  }
});

// December 14, 2026: a repository page with no website sets its base to
// jsDelivr (room-lib.js assetBase), which the policy above refuses and Zoom's
// allow list blocks. In Zoom the stage says so instead of a broken page; Meet
// and the plain site keep showing it.
test('in Zoom the stage does not load a repository page from jsDelivr', () => {
  const stage = read('assets/addon-stage.js');
  const at = stage.indexOf('RL.rawUrl(p, p.sha, file)');
  const guard = stage.lastIndexOf('if (inZoomStage) { box.replaceChildren(el(\'p\', \'stage-quiet\', W.pageNoSiteInZoom)); return; }', at);
  assert.ok(at > 0 && guard > 0 && at - guard < 400, 'the Zoom guard comes just before the repository fetch');
  assert.match(read('assets/panel-words.js'), /pageNoSiteInZoom: '/);
});

test('no page the Zoom app opens names a public CDN after the Worker rewrites it', () => {
  for (const p of ['addon/index.html', 'addon/stage/index.html', 'room/index.html', 'board/index.html', 'zoom/index.html']) {
    assert.doesNotMatch(localScripts(read(p)), /https:\/\/(cdn\.jsdelivr\.net|unpkg\.com|cdnjs\.cloudflare\.com)/, p);
    assert.doesNotMatch(read(p), /credential-check\.js|path-marks\.js/, p + ' loads a script that names jsDelivr');
  }
});
