import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { check, update, docsPageStale } from '../stamp-assets.mjs';

const repo = resolve(dirname(fileURLToPath(import.meta.url)), '../..');

test('every asset change in the repo carries a new stamp', () => {
  const problems = check(repo);
  if (docsPageStale(repo)) problems.push('docs-page.js is out of date with docs.html');
  assert.deepEqual(problems, [], 'Run: node tools/stamp-assets.mjs\n' + problems.join('\n'));
});

function fixture() {
  const d = mkdtempSync(join(tmpdir(), 'stamps-'));
  mkdirSync(join(d, 'assets'));
  writeFileSync(join(d, 'assets/a.js'), 'console.log(1);');
  writeFileSync(join(d, 'index.html'), '<script src="/assets/a.js?v=20260101a"></script>');
  writeFileSync(join(d, 'two.html'), '<script src="/assets/a.js?v=20260101a"></script>');
  return d;
}

test('negative control: a changed asset byte is flagged, and update restamps every page', () => {
  const d = fixture();
  try {
    const first = update(d, '2026-01-02');
    assert.equal(first.touched.length, 0, 'first run changes no page');
    assert.deepEqual(check(d), []);
    writeFileSync(join(d, 'assets/a.js'), 'console.log(2);');
    const bad = check(d);
    assert.equal(bad.length, 1);
    assert.match(bad[0], /assets\/a\.js: content changed/);
    const r = update(d, '2026-01-02');
    assert.equal(r.touched.length, 2);
    assert.deepEqual(check(d), []);
    const stamp = JSON.parse(readFileSync(join(d, 'assets/.stamps.json'), 'utf8'))['assets/a.js'].stamp;
    assert.match(stamp, /^20260102[0-9a-z]+$/);
    assert.notEqual(stamp, '20260101a');
    assert.ok(readFileSync(join(d, 'two.html'), 'utf8').includes('?v=' + stamp));
  } finally { rmSync(d, { recursive: true, force: true }); }
});

test('negative control: pages that disagree on a stamp are flagged', () => {
  const d = fixture();
  try {
    update(d);
    writeFileSync(join(d, 'two.html'), '<script src="/assets/a.js?v=20250505z"></script>');
    assert.match(check(d).join('\n'), /pages disagree/);
  } finally { rmSync(d, { recursive: true, force: true }); }
});
