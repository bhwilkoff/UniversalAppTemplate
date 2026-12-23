// The watch scans the versions that are really used: every function import is
// pinned to the one it is told about, and the browser libraries match their files.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
const W = createRequire(import.meta.url)('../../assets/watch-lib.js');
const root = new URL('../../', import.meta.url);

test('every function import is pinned to a version the watch scans', () => {
  const dir = new URL('supabase/functions/', root);
  for (const f of readdirSync(dir)) {
    const file = new URL(f + '/index.ts', dir);
    if (!existsSync(file)) continue;
    for (const [, name, version] of readFileSync(file, 'utf8').matchAll(/'npm:((?:@[\w-]+\/)?[\w-]+)@([^'/]+)'/g)) {
      assert.equal(version, W.LOOSE['function imports'][name], `${f}: ${name}@${version}`);
    }
  }
});

test('the browser libraries listed are the ones in the tree', () => {
  const have = readdirSync(new URL('tools/zoom-host/public/vendor/', root)).join(' ');
  const b = W.LOOSE['browser libraries'];
  assert.ok(have.includes('excalidraw-' + b['@excalidraw/excalidraw']) && have.includes('pdfjs-' + b['pdfjs-dist']) && have.includes('pyodide-' + b.pyodide) && have.includes('supabase-js-' + b['@supabase/supabase-js']));
  assert.ok(existsSync(new URL('assets/vendor/three-' + b.three, root)));
});

test('a PDF someone picks cannot run script in the page (CVE-2024-4367)', () => {
  for (const f of ['assets/board-pages.js', 'assets/pptx-import.js']) {
    const s = readFileSync(new URL(f, root), 'utf8');
    for (const [call] of s.matchAll(/getDocument\(\{[^}]*\}/g)) assert.match(call, /isEvalSupported: false/, f);
  }
});
