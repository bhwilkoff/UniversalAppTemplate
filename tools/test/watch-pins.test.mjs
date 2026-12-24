// The watch scans the versions that are really used: every function import is
// pinned to the one it is told about, and the browser libraries match their files.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
const W = createRequire(import.meta.url)('../../assets/watch-lib.js');
const root = new URL('../../', import.meta.url);
const read = (f) => readFileSync(new URL(f, root), 'utf8');
// Our own pages and scripts, without the libraries and authored models.
const shipped = () => execFileSync('git', ['ls-files', '*.html', '*.js'], { cwd: root, encoding: 'utf8' }).split('\n')
  .filter((f) => f && !/^(tools|research|assets\/vendor|assets\/ideas-at-play)\//.test(f));

test('every function import is pinned to a version the watch scans', () => {
  const dir = new URL('supabase/functions/', root);
  for (const f of readdirSync(dir)) {
    const file = new URL(f + '/index.ts', dir);
    if (!existsSync(file)) continue;
    for (const [, spec] of readFileSync(file, 'utf8').matchAll(/['"]npm:([^'"]+)['"]/g)) {
      const cut = spec.lastIndexOf('@'), name = cut > 0 ? spec.slice(0, cut) : spec;
      assert.equal(spec, name + '@' + W.LOOSE['function imports'][name], f);
    }
  }
});

test('the browser libraries listed are the ones in the tree', () => {
  const have = readdirSync(new URL('tools/zoom-host/public/vendor/', root)).join(' ');
  const b = W.LOOSE['browser libraries'];
  assert.ok(have.includes('excalidraw-' + b['@excalidraw/excalidraw']) && have.includes('pdfjs-' + b['pdfjs-dist']) && have.includes('pyodide-' + b.pyodide) && have.includes('supabase-js-' + b['@supabase/supabase-js']));
  assert.ok(existsSync(new URL('assets/vendor/three-' + b.three, root)));
});

test('every library a page loads from a CDN is listed at that version', () => {
  const seen = new Set();
  for (const f of shipped()) {
    for (const [, a, b, c, d] of read(f).matchAll(/cdn\.jsdelivr\.net\/npm\/((?:@[\w-]+\/)?[\w.-]+)@([\w.-]+)|cdnjs\.cloudflare\.com\/ajax\/libs\/([\w.-]+)\/([\w.-]+)/g)) {
      const name = a || c, version = b || d;
      assert.equal(version, W.LOOSE['browser libraries'][name], `${f}: ${name}@${version}`);
      seen.add(name);
    }
  }
  assert.ok(seen.has('dompurify') && seen.has('@supabase/supabase-js'), 'the pattern still finds them');
});

test('a PDF someone picks cannot run script in the page (CVE-2024-4367)', () => {
  const using = shipped().filter((f) => /getDocument\(/.test(read(f)));
  assert.deepEqual(using, ['assets/board-pages.js', 'assets/pptx-import.js']);
  for (const f of using) for (const [call] of read(f).matchAll(/getDocument\([^)]*\)/g)) assert.match(call, /isEvalSupported: false/, f);
});
