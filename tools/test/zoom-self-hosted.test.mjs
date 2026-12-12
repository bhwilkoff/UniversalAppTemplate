// December 12, 2026: Zoom's domain policy flags public CDNs and raw GitHub
// ("permits serving user-generated content"), so the pinned libraries a Zoom
// page needs ship with the Zoom Worker as static assets, and nothing a Zoom
// page loads names jsDelivr, unpkg, cdnjs, raw.githubusercontent.com, or
// youtube-nocookie. Meet and the plain site still use the CDNs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync, readdirSync, statSync } from 'node:fs';
import worker, { localScripts, localJs, SELF_HOSTED, REWRITTEN_JS, VENDOR } from '../zoom-host/worker.js';

const root = new URL('../../', import.meta.url);
const read = (p) => readFileSync(new URL(p, root), 'utf8');
const FLAGGED = /(cdn\.jsdelivr\.net|unpkg\.com|cdnjs\.cloudflare\.com|raw\.githubusercontent\.com|youtube-nocookie\.com)/;
const PAGES = ['addon/index.html', 'addon/stage/index.html', 'room/index.html', 'board/index.html', 'board/room/index.html', 'zoom/index.html'];

// Files that mention a flagged host without loading from it in Zoom, and why.
const NAMED_ONLY = {
  'room-lib.js': 'builds GitHub addresses; open-room.js refuses a repository with no Pages site in Zoom before any is fetched',
  'board-lib.js': 'recognises an Excalidraw library address a person pastes; names it, loads nothing at startup',
  'video-sync-lib.js': 'recognises a pasted YouTube address; the player is www.youtube.com',
  'zoom-links.js': 'a list of hosts a link may open; the Production allow list leaves it out',
};

function zoomFiles() {
  const out = new Map();
  for (const p of PAGES) {
    const html = localScripts(read(p));
    out.set(p, html);
    for (const m of html.matchAll(/src="(\/assets\/[^"?]+\.js)/g)) {
      if (m[1].includes('/vendor/')) continue;
      const name = m[1].split('/').pop();
      const text = read(m[1].slice(1));
      out.set(m[1], REWRITTEN_JS.has(name) ? localJs(text) : text);
    }
  }
  return out;
}

test('every self-hosted address points at files that ship with the Worker', () => {
  for (const local of [...Object.values(SELF_HOSTED), ...Object.keys(VENDOR)]) {
    const path = 'tools/zoom-host/public' + local;
    assert.ok(existsSync(new URL(path, root)), path + ' is missing');
    if (local.endsWith('/')) assert.ok(readdirSync(new URL(path, root)).length > 0, path + ' is empty');
  }
  assert.ok(existsSync(new URL('tools/zoom-host/public/vendor/pyodide-0.26.4/pyodide.asm.wasm', root)), 'Pyodide needs its core files');
});

test('static files stay within Cloudflare\'s free limits (25 MiB each, 20,000 files)', () => {
  let n = 0;
  (function walk(dir) {
    for (const e of readdirSync(dir)) {
      const full = dir + '/' + e, st = statSync(full);
      if (st.isDirectory()) walk(full); else { n++; assert.ok(st.size <= 25 * 1024 * 1024, full + ' is over 25 MiB'); }
    }
  })(new URL('tools/zoom-host/public', root).pathname);
  assert.ok(n > 0 && n < 20000);
});

test('the Worker serves them as static assets and never runs first for them', () => {
  const toml = read('tools/zoom-host/wrangler.toml');
  assert.match(toml, /\[assets\][\s\S]*directory = "\.\/public"/);
  assert.doesNotMatch(toml, /run_worker_first/);
});

test('no Zoom page, and no script it loads, names a flagged host (Meet and the site keep theirs)', () => {
  const offenders = [];
  for (const [file, text] of zoomFiles()) {
    if (!FLAGGED.test(text)) continue;
    const name = file.split('/').pop();
    if (file.endsWith('.js') && NAMED_ONLY[name]) continue;
    offenders.push(file + ': ' + text.match(FLAGGED)[1]);
  }
  assert.deepEqual(offenders, [], 'add the address to SELF_HOSTED (and the files to public/vendor), or to NAMED_ONLY with the reason');
  assert.match(read('addon/index.html'), /cdn\.jsdelivr\.net/, 'the Meet pages are not changed on disk');
});

test('negative control: an address left in a rewritten script is caught', () => {
  assert.ok(FLAGGED.test(localJs("var X = 'https://unpkg.com/some-lib/x.js';")));
  assert.ok(FLAGGED.test(localJs("var X = 'https://cdn.jsdelivr.net/npm/other@1.0.0/x.js';")));
  assert.ok(!FLAGGED.test(localJs("var X = 'https://cdn.jsdelivr.net/pyodide/v0.26.4/full/';")));
});

test('a script opened from a blob can find Pyodide: the address carries the origin', () => {
  const out = localJs(read('assets/code-runner.js'));
  assert.match(out, /var PYODIDE = \(location\.origin \+ '\/vendor\/pyodide-0\.26\.4\/'\);/);
});

test('excalidraw fonts and pdf.js load from the Worker', () => {
  assert.match(localJs(read('assets/board.js')), /EXCALIDRAW_ASSET_PATH = \(location\.origin \+ '\/vendor\/excalidraw-0\.18\.1\/'\)/);
  assert.match(localJs(read('assets/board-pages.js')), /\/vendor\/pdfjs-3\.11\.174\/pdf\.worker\.min\.js/);
  assert.match(localScripts(read('addon/stage/index.html')), /src="\/vendor\/qrcode-generator-1\.4\.4\/qrcode\.js/);
});

test('the Worker rewrites only the listed scripts', async () => {
  const real = globalThis.fetch;
  const body = (name) => "var A = 'https://cdn.jsdelivr.net/pyodide/v0.26.4/full/'; // " + name;
  globalThis.fetch = async (u) => new Response(body(String(u)), { headers: { 'Content-Type': 'application/javascript' } });
  try {
    const env = { ORIGIN: 'https://humanshaped.org' };
    const a = await worker.fetch(new Request('https://z.example/assets/code-runner.js?v=1'), env);
    assert.match(await a.text(), /location\.origin \+ '\/vendor\/pyodide/);
    assert.ok(a.headers.get('Content-Security-Policy'));
    const b = await worker.fetch(new Request('https://z.example/assets/other.js'), env);
    assert.match(await b.text(), /cdn\.jsdelivr\.net\/pyodide/);
  } finally { globalThis.fetch = real; }
});

test('in Zoom a repository with no Pages site is refused plainly, before anything is fetched from GitHub', () => {
  const src = read('assets/open-room.js');
  const gate = src.indexOf('if (IN_ZOOM) throw new Error(W.linkNoSiteInZoom);');
  assert.ok(gate > 0 && gate < src.indexOf('fetch(R.rawUrl(x, sha, file)'));
  assert.ok(src.indexOf('info.has_pages') < gate, 'a repository with Pages (*.github.io) still shows');
  const words = read('assets/panel-words.js').match(/linkNoSiteInZoom: '([^']+)'/)[1];
  assert.ok(words.split(/\s+/).length <= 20, 'short and plain: ' + words);
});

test('static files carry the same four Zoom security headers as the Worker\'s pages', async () => {
  const { withZoomHeaders } = await import('../zoom-host/worker.js');
  const h = withZoomHeaders(new Response('', { headers: { 'Content-Type': 'text/html' } })).headers;
  const file = read('tools/zoom-host/public/_headers');
  for (const k of ['Strict-Transport-Security', 'X-Content-Type-Options', 'Content-Security-Policy', 'Referrer-Policy']) {
    assert.ok(file.includes('  ' + k + ': ' + h.get(k) + '\n'), k + ' in public/_headers differs from worker.js; run node tools/zoom-host/build-headers.mjs');
  }
});
