// Live presentation from /plan/ (research/inroom, slice 6): a code and a host
// key made in the leader's browser, only the key's hash posted, the key kept
// to the controls' address fragment. Meet and Zoom runs are untouched.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { webcrypto } from 'node:crypto';
import { roomsWorker, SESSION } from './fixtures/rooms-worker-harness.mjs';
const require = createRequire(import.meta.url);
const RL = require('../../assets/room-lib.js');
const read = (p) => readFileSync(new URL('../../' + p, import.meta.url), 'utf8');
const W = await roomsWorker();
after(() => W.stop());

const plan = read('assets/plan.js');
const start = plan.indexOf('function runLive()');
const body = plan.slice(start, plan.indexOf("$('[data-plan-run-have]')", start));

test('the room code is the shape every room takes, and differs each time', () => {
  const a = RL.newRoomCode(webcrypto), b = RL.newRoomCode(webcrypto);
  assert.ok(RL.code(a) && RL.code(b));
  assert.notEqual(a, b);
  assert.equal(RL.code('abcdefghij'), null, 'negative control: the shape check refuses a wrong code');
});

test('the posted body carries the hash and the in-person mark, never the key', async () => {
  const key = RL.hostKey(webcrypto), hash = await RL.keyHash(key, webcrypto);
  const posted = RL.inRoomBody(SESSION, { id: 'f', name: 'T' }, hash);
  const o = JSON.parse(posted);
  assert.equal(o.keyHash, hash); assert.equal(o.inperson, true);
  assert.ok(!posted.includes(key), 'the key is not in what is sent');
  assert.ok(RL.inRoomBody(SESSION, null, key).includes(key), 'negative control: a body built from the key itself would be caught');
});

test('the rooms Worker takes that body and keeps the room its leader\'s', async () => {
  const code = RL.newRoomCode(webcrypto), key = RL.hostKey(webcrypto), hash = await RL.keyHash(key, webcrypto);
  const r = await W.fetchWorker('/room/' + code + '/ready', { method: 'POST', headers: { origin: 'https://humanshaped.org', 'content-type': 'application/json' }, body: RL.inRoomBody(SESSION, { id: '', name: 'T' }, hash) });
  assert.equal(r.status, 200);
  const j = await r.json();
  assert.match(String(j.short), /^[BCDFGHJKMNPRSTVWXZ2-9]{4}$/);
  const other = await RL.keyHash(RL.hostKey(webcrypto), webcrypto);
  const r2 = await W.fetchWorker('/room/' + code + '/ready', { method: 'POST', headers: { origin: 'https://humanshaped.org', 'content-type': 'application/json' }, body: RL.inRoomBody(SESSION, null, other) });
  assert.equal(r2.status, 403, 'negative control: another key cannot take the room');
});

test('plan.js: the key goes only into the controls\' fragment', () => {
  assert.ok(start > 0, 'runLive is in plan.js');
  assert.match(body, /roomLink\([^)]*\) \+ '#lead=' \+ key/);
  assert.match(body, /inRoomBody\(/);
  const uses = body.match(/\bkey\b/g) || [];
  assert.ok(uses.length >= 3);
  assert.ok(!/console\./.test(body), 'nothing logged');
  assert.ok(!/[?&]lead=/.test(body), 'never in a query string');
  assert.ok(!/localStorage|sessionStorage/.test(body), 'not written to storage here');
  // every fetch URL in the function is the rooms address and code only
  for (const m of body.matchAll(/fetch\(([^,]+),/g)) assert.ok(!/\bkey\b/.test(m[1]), 'the key is not in a request address');
  const bad = body.replace("'#lead=' + key", "'?lead=' + key");
  assert.ok(/\?lead=/.test(bad) && !/#lead=/.test(bad), 'negative control: the check would see a query-string key');
});


