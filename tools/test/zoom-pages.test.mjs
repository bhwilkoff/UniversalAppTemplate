// December 14, 2026: the Zoom host also runs as a Cloudflare Pages project, so
// it answers at zoom.humanshaped.org with one CNAME at WordPress.com, and Zoom
// verifies humanshaped.org instead of workers.dev (Ben: "Go for it!").
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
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

test('every service that checks origins accepts sessions.humanshaped.org, and still the two older addresses while the app moves', () => {
  for (const f of ['tools/rooms/wrangler.toml', 'tools/session-relay/wrangler.toml', 'supabase/functions/cohort-access/index.ts', 'supabase/functions/github-read/index.ts', 'supabase/functions/github-token/index.ts']) {
    const t = read(f);
    assert.match(t, /https:\/\/sessions\.humanshaped\.org/, f);
    assert.match(t, /https:\/\/zoom\.humanshaped\.org/, f);
    assert.match(t, /https:\/\/humanshaped-zoom\.benwilkoff\.workers\.dev/, f + ' keeps the old address while the app moves');
  }
  assert.match(read('assets/zoom-links.js'), /'zoom\.humanshaped\.org'/);
  assert.match(read('assets/zoom-links.js'), /'sessions\.humanshaped\.org'/);
});

// Zoom's reviewer, December 29, 2026: the domain can't contain "zoom", and
// features that are not used must be removed.
test('the address people and Zoom are given does not contain "zoom"', () => {
  for (const f of ['tools/zoom-host/docs.html', 'assets/zoom-connect.js', 'assets/plan.js']) {
    const hosts = [...read(f).matchAll(/https:\/\/([a-z0-9.-]*(?:humanshaped)[a-z0-9.-]*)/g)].map((m) => m[1]);
    assert.ok(hosts.length, f);
    for (const h of hosts) assert.doesNotMatch(h, /zoom/, f);
  }
});

test('the app asks Zoom only for the features it calls', () => {
  const pages = ['zoom/index.html', 'assets/room-page.js', 'assets/zoom-side.js'];
  const all = ['zoom/index.html', 'room/index.html', ...readdirSync(new URL('assets/', root)).filter((f) => f.endsWith('.js') && f !== 'zoom-immersive.js').map((f) => 'assets/' + f)]
    .map(read).join('\n').replace(/capabilities: \[[^\]]*\]/g, '');
  const unused = new Set();
  for (const f of pages) {
    const list = read(f).match(/capabilities: \[([^\]]*)\]/)[1].match(/\w+/g);
    for (const c of list) {
      const used = c.startsWith('on') ? new RegExp('\\b' + c + '\\b') : new RegExp("\\b" + c + "\\s*\\(|['\"]" + c + "['\"]");
      if (!used.test(all)) unused.add(f + ': ' + c);
    }
  }
  assert.deepEqual([...unused], []);
});
