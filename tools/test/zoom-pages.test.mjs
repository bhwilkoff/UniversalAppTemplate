// December 14, 2026: the Zoom host also runs as a Cloudflare Pages project, so
// it answers at zoom.humanshaped.org with one CNAME at WordPress.com, and Zoom
// verifies humanshaped.org instead of workers.dev (Ben: "Go for it!").
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';

const root = new URL('../../', import.meta.url);
const read = (p) => readFileSync(new URL(p, root), 'utf8');

test('the Pages project uses the same hand-off store and origin as the Worker', () => {
  const pages = read('tools/zoom-pages/wrangler.toml'), worker = read('tools/zoom-host/wrangler.toml');
  const kv = (t) => (t.match(/binding = "HANDOFF"\s*\nid = "([0-9a-f]+)"/) || [])[1];
  assert.ok(kv(pages) && kv(pages) === kv(worker), 'same HANDOFF namespace');
  assert.match(pages, /ORIGIN = "https:\/\/humanshaped\.org"/);
  assert.match(pages, /pages_build_output_dir = "\.\/dist"/);
});

test('the build runs the Worker unchanged behind a default-only entry, and serves the libraries as files', () => {
  execFileSync(process.execPath, [new URL('tools/zoom-pages/build.mjs', root).pathname]);
  const dist = (p) => new URL('tools/zoom-pages/dist/' + p, root);
  assert.equal(readFileSync(dist('_worker.js/worker.js'), 'utf8'), read('tools/zoom-host/worker.js'));
  assert.equal(readFileSync(dist('_worker.js/docs-page.js'), 'utf8'), read('tools/zoom-host/docs-page.js'));
  assert.equal(readFileSync(dist('_worker.js/index.js'), 'utf8'), "import worker from './worker.js';\nexport default worker;\n");
  assert.deepEqual(JSON.parse(readFileSync(dist('_routes.json'), 'utf8')), { version: 1, include: ['/*'], exclude: ['/vendor/*'] });
  assert.equal(readFileSync(dist('_headers'), 'utf8'), read('tools/zoom-host/public/_headers'));
  assert.ok(existsSync(dist('vendor')));
});

test('every service that checks origins also accepts zoom.humanshaped.org, and still the old address', () => {
  for (const f of ['tools/rooms/wrangler.toml', 'tools/session-relay/wrangler.toml', 'supabase/functions/cohort-access/index.ts', 'supabase/functions/github-read/index.ts', 'supabase/functions/github-token/index.ts']) {
    const t = read(f);
    assert.match(t, /https:\/\/zoom\.humanshaped\.org/, f);
    assert.match(t, /https:\/\/humanshaped-zoom\.benwilkoff\.workers\.dev/, f + ' keeps the old address while the app moves');
  }
  assert.match(read('assets/zoom-links.js'), /'zoom\.humanshaped\.org'/);
});
