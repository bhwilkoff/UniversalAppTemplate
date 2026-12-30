// December 12, 2026: Zoom's documentation page is served only by the Zoom
// Worker, never by humanshaped.org (Ben: follow Zoom's "not public").
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import worker from '../zoom-host/worker.js';
import DOCS from '../zoom-host/docs-page.js';

const root = new URL('../../', import.meta.url);

test('the built page matches its source', () => {
  assert.equal(DOCS, readFileSync(new URL('tools/zoom-host/docs.html', root), 'utf8'), 'run node tools/zoom-host/build-docs.mjs');
});
test('humanshaped.org no longer holds the page', () => {
  assert.equal(existsSync(new URL('zoom/docs/index.html', root)), false);
});
test('the Worker serves it, noindex, with Zoom headers', async () => {
  const res = await worker.fetch(new Request('https://humanshaped-zoom.benwilkoff.workers.dev/zoom/docs/'), {});
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('X-Robots-Tag'), 'noindex');
  assert.ok(res.headers.get('Content-Security-Policy'));
  assert.match(await res.text(), /name="robots" content="noindex"/);
});
test('it names the app host, not the main site, as its address', () => {
  assert.doesNotMatch(DOCS, /https:\/\/(www\.)?humanshaped\.org\/zoom\/docs/);
  assert.match(DOCS, /rel="canonical" href="https:\/\/sessions\.humanshaped\.org\/zoom\/docs\/"/);
});
