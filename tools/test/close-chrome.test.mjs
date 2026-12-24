// A Chrome that never finishes closing must not hold up the tests, and must
// not hide one that failed (close-chrome.mjs).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

// Run as the suite is: a file of its own under node --test.
const run = async (passes) => {
  const dir = await mkdtemp(join(tmpdir(), 'close-chrome-')), file = join(dir, 'held.test.mjs');
  await writeFile(file, `import { test, after } from 'node:test'; import { closeChrome } from ${JSON.stringify(new URL('./close-chrome.mjs', import.meta.url).href)};
    setInterval(() => {}, 1000); after(() => closeChrome({ close: () => new Promise(() => {}) }, 200)); test('x', () => { if (!${passes}) throw new Error('no'); });`);
  const env = { ...process.env }; delete env.NODE_TEST_CONTEXT;
  try {
    return await new Promise((done) => {
      const p = spawn(process.execPath, ['--test', '--test-reporter=spec', file], { env, stdio: ['ignore', 'pipe', 'ignore'] }); let out = '';
      const stop = setTimeout(() => p.kill(), 20000);
      p.stdout.on('data', (d) => { out += d; }); p.on('close', (exit, signal) => { clearTimeout(stop); done({ exit, signal, out }); });
    });
  } finally { await rm(dir, { recursive: true, force: true }); }
};
test('a browser that never closes lets the file end, with its result', async () => {
  const [good, bad] = await Promise.all([run(true), run(false)]);
  assert.deepEqual([good.exit, good.signal], [0, null]); assert.match(good.out, /pass 1/);
  assert.equal(bad.signal, null); assert.notEqual(bad.exit, 0, 'a failure still fails'); assert.match(bad.out, /fail 1/);
});
