// The load tool (tools/rooms/loadtest.mjs) and the test Worker's config
// (research/inroom/LOADTEST.md). The tool must refuse production, speak the
// Worker's real protocol (proved here against the Worker's own Room class),
// and count failures rather than hide them.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { roomsWorker } from './fixtures/rooms-worker-harness.mjs';
import { checkTarget, run, percentile, TEST_ORIGIN } from '../rooms/loadtest.mjs';

const read = (p) => readFileSync(new URL('../../' + p, import.meta.url), 'utf8');
const W = await roomsWorker();
W.env.ORIGINS = 'https://humanshaped.org ' + TEST_ORIGIN;
after(() => W.stop());

const PROD = 'https://humanshaped-rooms.benwilkoff.workers.dev';

test('it refuses production, lookalikes, and anything that is not a test Worker or this computer', () => {
  for (const bad of [PROD, PROD + '/', PROD + '/room/abc-defg-hij', 'https://humanshaped-rooms.example.workers.dev', 'https://humanshaped-rooms-test.evil.com', 'https://evilhumanshaped-rooms-test.x.workers.dev', 'https://humanshaped.org', 'http://humanshaped-rooms-test.x.workers.dev', 'https://localhost.evil.com', 'not an address', '']) {
    assert.throws(() => checkTarget(bad), undefined, 'refused: ' + bad);
  }
  assert.equal(checkTarget('https://humanshaped-rooms-test.benwilkoff.workers.dev').ws, 'wss://humanshaped-rooms-test.benwilkoff.workers.dev');
  assert.equal(checkTarget('http://localhost:8787/x').ws, 'ws://localhost:8787');
  assert.equal(checkTarget('http://127.0.0.1:8787').base, 'http://127.0.0.1:8787');
});

test('run() refuses production before it opens anything, and so does the command', async () => {
  let touched = 0;
  const Spy = class { constructor() { touched++; } };
  await assert.rejects(run({ url: PROD, WebSocket: Spy, fetch: async () => { touched++; return { ok: true }; } }), /Refused/);
  assert.equal(touched, 0, 'no socket, no request');
  const r = spawnSync(process.execPath, [new URL('../rooms/loadtest.mjs', import.meta.url).pathname, '--url', PROD], { encoding: 'utf8', timeout: 20000 });
  assert.equal(r.status, 1);
  assert.match(r.stderr, /Refused/);
  const none = spawnSync(process.execPath, [new URL('../rooms/loadtest.mjs', import.meta.url).pathname], { encoding: 'utf8', timeout: 20000 });
  assert.equal(none.status, 1);
});

// A socket that talks to the Worker's real Room class, with no network.
function fakeWS(deliver) {
  return class {
    constructor(url, opts) {
      this.code = new URL(url).pathname.split('/').pop();
      assert.equal(opts.headers.Origin, TEST_ORIGIN, 'the tool sends the test origin');
      this.readyState = 0;
      queueMicrotask(() => {
        this.inner = W.connect(this.code);
        this.inner.send = (s) => { if (deliver) setTimeout(() => this.onmessage && this.onmessage({ data: s }), 1); };
        this.readyState = 1; this.onopen && this.onopen();
      });
    }
    send(s) { if (s !== 'ping' && this.inner) W.object(this.code).room.webSocketMessage(this.inner, s); }
    close() { if (this.inner) W.leave(this.code, this.inner); }
  };
}
const fakeFetch = async (url, init) => { const u = new URL(url); return W.fetchWorker(u.pathname, init); };

// MEASURES (function): 60 phones join, hear every question and reaction, and hear it within seconds
// IF RED (2): hold the merge; a full class would miss questions
// SEEN RED: tools/rooms/loadtest.mjs: `askLatency, 50), p95` -> `[], 50), p95`
test('60 phones join, answer, react, and hear everything; latencies and bytes are reported', async () => {
  const rep = await run({ url: 'http://localhost:8787', phones: 60, rounds: 2, ramp: 0, wait: 30000, WebSocket: fakeWS(true), fetch: fakeFetch });
  assert.equal(rep.phonesJoined, 60); assert.equal(rep.connectionFailures, 0);
  assert.equal(rep.missedQuestion, 0); assert.equal(rep.missedSettle, 0);
  assert.equal(rep.askLatencyMs.n, 120);
  assert.ok(rep.askLatencyMs.p50 > 0 && rep.askLatencyMs.p50 < 6000, 'a question reaches phones within seconds: ' + rep.askLatencyMs.p50);
  assert.ok(rep.askLatencyMs.p95 >= rep.askLatencyMs.p50);
  assert.ok(rep.bytesPerPhone.p50 > 500, 'bytes are counted');
  assert.ok(rep.floatsSeen > 0 && rep.reactionsSent > 0, 'reactions reach phones as floats');
  console.log('[loadtest] 60 phones, local stand-in: ' + JSON.stringify({ ask: rep.askLatencyMs, settle: rep.settleLatencyMs, bytes: rep.bytesPerPhone }));
});

test('negative control: phones that never hear back are counted as missed, not as passes', async () => {
  const rep = await run({ url: 'http://localhost:8787', phones: 5, rounds: 1, ramp: 0, wait: 300, WebSocket: fakeWS(false), fetch: fakeFetch }).catch((e) => e);
  assert.ok(rep instanceof Error && /leader/.test(rep.message), 'a leader that hears nothing is not a pass: ' + (rep.message || ''));
  const refuse = async () => ({ ok: false, status: 403 });
  await assert.rejects(run({ url: 'http://localhost:8787', phones: 2, WebSocket: fakeWS(true), fetch: refuse }), /ORIGINS/);
});

test('percentiles', () => {
  assert.equal(percentile([1, 2, 3, 4, 5, 6, 7, 8, 9, 10], 50), 5);
  assert.equal(percentile([1, 2, 3, 4, 5, 6, 7, 8, 9, 10], 95), 10);
  assert.equal(percentile([], 50), null);
});

test('the test Worker is a separate deployment: its own name, bindings, migrations, and a test origin', () => {
  const t = read('tools/rooms/wrangler.test.toml'), p = read('tools/rooms/wrangler.toml');
  assert.match(t, /^name = "humanshaped-rooms-test"/m);
  assert.match(p, /^name = "humanshaped-rooms"/m);
  for (const cls of ['Room', 'Diag']) assert.match(t, new RegExp('class_name = "' + cls + '"'));
  assert.match(t, /tag = "test-v1"[\s\S]*new_sqlite_classes = \["Room"\]/);
  assert.ok(!/tag = "v1"/.test(t), 'its own migration tags');
  assert.ok(t.includes('ORIGINS = "' + TEST_ORIGIN + '"'), 'allows the load tool’s origin');
  assert.ok(!t.includes('humanshaped.org "') && !/ORIGINS = "[^"]*https:\/\/humanshaped\.org/.test(t), 'and no real site');
  assert.match(t, /workers_dev = true/);
  assert.equal(TEST_ORIGIN.startsWith('https://'), true);
});
