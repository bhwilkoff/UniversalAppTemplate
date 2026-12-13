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

test('plan.js and the page: the button, the library, and Meet and Zoom as they were', () => {
  const html = read('plan/index.html');
  assert.match(html, /data-plan-live[^>]*aria-label="Live presentation"[^>]*title="Live presentation"[^>]*hidden>/);
  assert.ok(!/Run in the room/i.test(html + plan), 'negative control: the retired button name appears nowhere');
  const order = ['data-plan-run ', 'data-plan-run-zoom', 'data-plan-live'].map((a) => html.indexOf(a));
  assert.ok(order[0] > 0 && order[0] < order[1] && order[1] < order[2], 'Meet, Zoom, then Live as the rightmost');
  assert.match(html, /data-plan-run popovertarget="plan-run-menu" aria-label="Run in Google Meet" title="Run in Google Meet"/);
  assert.match(html, /data-plan-run-zoom popovertarget="plan-zoom-menu" aria-label="Run in Zoom" title="Run in Zoom"/);
  for (const n of ['zoom', 'audience']) assert.match(read('assets/icons.svg'), new RegExp('<symbol id="' + n + '"'));
  assert.ok(html.indexOf('room-lib.js') > 0 && html.indexOf('room-lib.js') < html.indexOf('assets/plan.js'), 'room-lib loads before plan.js');
    assert.match(html, /data-plan-run-zoom popovertarget="plan-zoom-menu"/);
  assert.match(plan, /function prepare\(code\) \{[^}]*JSON\.stringify\(\{ session: Merge\.planOf\(whole\(\)\), file: \{ id: fileId \|\| '', name: sessionTitle\(\) \} \}\)/, 'Meet\'s ready body has no key, hash, or in-person mark');
  assert.ok(!/keyHash|inperson/.test(plan.slice(plan.indexOf('function prepare(code)'), plan.indexOf('function codeOf'))));
  assert.ok(!/\$\('\[data-plan-live\]'\)\.addEventListener/.test(plan), 'the audience icon only opens its menu, like Meet\'s');
  assert.match(plan, /data-plan-live-projector\]'\)\.addEventListener\('click', function \(\) \{ if \(liveRoom\) window\.open\(liveRoom\.projector, 'hs-room-projector'\); else runLive\(\); \}\)/);
});

test('the Meet button shows the official mark, unmodified and no larger than the Zoom icon', async () => {
  const { createHash } = await import('node:crypto');
  const html = read('plan/index.html'), css = read('assets/site.css');
  const btn = html.match(/<button[^>]*data-plan-run popovertarget[^>]*>(.*?)<\/button>/)[1];
  const img = btn.match(/<img[^>]*src="\/assets\/brand\/google-meet\.svg"[^>]*>/);
  assert.ok(img, 'the Meet button holds an img of the official mark');
  assert.ok(!/<svg/.test(btn), 'the mark is never inlined');
  const w = +img[0].match(/width="(\d+)"/)[1], h = +img[0].match(/height="(\d+)"/)[1];
  assert.ok(w >= 24 && h >= 24, 'at least 24 pixels');
  assert.match(css, /\.plan-app-button \.icon, \.plan-app-button \.plan-app-mark \{ width: 1\.75rem; height: 1\.75rem; \}/, 'Meet mark and Zoom icon share one size');
  assert.ok(w <= 28 && h <= 28, 'not larger than the Zoom icon (1.75rem = 28 pixels)');
  const bytes = readFileSync(new URL('../../assets/brand/google-meet.svg', import.meta.url));
  const SHA = 'ae2e86aa009fd7e1952082bff7d4fa9eca8f45ff46d0298800d53c5d6bdcb3b4';
  const sha = (b) => createHash('sha256').update(b).digest('hex');
  assert.equal(sha(bytes), SHA, 'the file is byte for byte what Google serves');
  const changed = Buffer.from(bytes); changed[10] ^= 1;
  assert.notEqual(sha(changed), SHA, 'negative control: one changed byte fails');
  assert.ok(!/<symbol id="meet"/.test(read('assets/icons.svg')), 'the generic Meet glyph is gone');
});
