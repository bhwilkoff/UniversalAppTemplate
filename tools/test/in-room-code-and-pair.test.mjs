// The short room code (research/inroom/ROOM-CODE.md) and a second device for
// the leader (research/inroom/PLAN.md, Queue 1). These run the rooms Worker
// itself, with Cloudflare's runtime stood in for in node.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { roomsWorker, keyPair, SESSION } from './fixtures/rooms-worker-harness.mjs';
import { shortOk, newShort, SHORT, SHORT_ALPHABET, JOIN_MISSES, missCount, missNote, pairTake, pairsLive } from '../rooms/room-logic.js';
const require = createRequire(import.meta.url);
const RL = require('../../assets/room-lib.js');
const read = (p) => readFileSync(new URL('../../' + p, import.meta.url), 'utf8');

const W = await roomsWorker();
after(() => W.stop());
let n = 0;
const nextCode = () => { const c = 'rmb-' + String.fromCharCode(97 + (n % 26)) + String.fromCharCode(97 + (Math.floor(n / 26) % 26)) + 'cd-xyz'; n++; return c; };
const secret = (s) => s.padEnd(20, 'x');
const pidOf = (ws) => ws.deserializeAttachment().pid;
const TOKEN = /^[0-9a-f]{32}$/;
const fixed = (codes) => { const flat = codes.join('').split(''); let i = 0; return () => { const c = flat[i++ % flat.length]; return (SHORT_ALPHABET.indexOf(c) + 0.5) / 26; }; };

// ---- the code itself

test('the alphabet is 26: no vowels, no look-alikes, so no word and no mix-up', () => {
  assert.equal(SHORT_ALPHABET.length, 26);
  assert.equal(new Set(SHORT_ALPHABET).size, 26);
  assert.doesNotMatch(SHORT_ALPHABET, /[AEIOULQY01]/);
  for (let i = 0; i < 3000; i++) assert.match(newShort(), SHORT);
  const seen = new Set(newShort(Math.random) + newShort(Math.random) + newShort(Math.random) + newShort(Math.random));
  assert.ok(seen.size > 1);
  for (const bad of ['K7M0', 'KLM2', 'AEIO', 'K7M', 'K7M22', '0000', 'k7m2 ']) assert.ok(!SHORT.test(bad), 'negative control: ' + bad + ' is not a code as typed');
});

test('typed any way, it reads the same; both parsers agree', () => {
  for (const t of ['k7m2', 'K7M2', 'k7 m2', 'K7-M2', ' k7-m 2 ']) { assert.equal(shortOk(t), 'K7M2'); assert.equal(RL.shortOf(t), 'K7M2'); }
  for (const bad of ['K7M', 'K7M22', 'A7M2', 'K7L2', '', null, undefined, 42]) { assert.equal(shortOk(bad), null); assert.equal(RL.shortOf(bad), null); }
  assert.equal(RL.shortOfSearch('?k7m2'), 'K7M2');
  assert.equal(RL.shortOfSearch('?K7M2&in=room'), 'K7M2');
  assert.equal(RL.shortOfSearch('?K7M2x'), null);
  assert.equal(RL.shortShown('k7m2'), 'K7 M2', 'shown as two pairs');
  assert.equal(RL.shortShown('123456'), '123456', 'an old six-digit code is shown as it was');
});

test('a short code is never a full room code, and the other way round', async () => {
  const full = 'abc-defg-hij';
  assert.equal(RL.shortOf(full), null);
  assert.equal(RL.shortOf('abcdefghij'), null);
  assert.equal(RL.shortOfSearch('?' + full), null);
  assert.equal(RL.shortOfSearch('?' + full + '&in=room'), null);
  assert.equal(RL.codeOfSearch('?K7M2'), null);
  assert.equal(RL.codeOfSearch('?K7M2&in=room'), null);
  assert.equal(RL.typed('K7M2'), null);
  assert.equal(RL.typed('123456'), null);
  assert.equal(RL.typed(full), full);
  assert.equal(RL.codeOfSearch('?' + full), full);
  assert.equal(shortOk(full), null);
  assert.equal(await RL.resolveShort(() => { throw new Error('asked'); }, 'https://r', full), null, 'a full code is never sent to /join');
  assert.equal((await W.fetchWorker('/room/K7M2', { headers: { upgrade: 'websocket' } })).status, 404, 'the room route takes only the full shape');
  assert.equal((await W.join('abcdefghij', undefined, '198.51.100.1')).status, 404, 'a full code at /join is nothing');
  const src = read('assets/room-page.js');
  assert.match(src, /R\.shortOf\(form\.code\.value\), c = d \? null : R\.typed/, 'one box: short first, full code otherwise');
});

test('four characters: made with the room, resolved in any case, erased with it, refused when stale', async () => {
  const code = nextCode();
  const { keyHash } = await keyPair();
  const res = await (await W.readyPost(code, { session: SESSION, keyHash, inperson: true })).json();
  assert.match(res.short, SHORT);
  for (const t of [res.short, res.short.toLowerCase(), res.short.slice(0, 2) + ' ' + res.short.slice(2)]) {
    if (t.includes(' ')) continue;
    const j = await W.join(t, undefined, '198.51.100.2');
    assert.equal(j.status, 200);
    assert.deepEqual(await j.json(), { ok: true, code });
  }
  const other = res.short[0] === 'B' ? 'C' : 'B';
  assert.equal((await W.join(other + res.short.slice(1), undefined, '198.51.100.2')).status, 404, 'negative control: another code is not this room');
  W.object('join:' + res.short).storage.map.get('alias').until = 1;
  assert.equal((await W.join(res.short, undefined, '198.51.100.2')).status, 404, 'an alias past its day is refused');
});

test('a code that is live for another room is never handed out: the draw is repeated', async () => {
  const { keyHash } = await keyPair();
  const a = nextCode(), b = nextCode(), c = nextCode();
  W.object(a).room.rand = fixed(['BCDF']);
  const ra = await (await W.readyPost(a, { session: SESSION, keyHash, inperson: true })).json();
  assert.equal(ra.short, 'BCDF');
  W.object(b).room.rand = fixed(['BCDF', 'BCDF', 'GHJK']);
  const rb = await (await W.readyPost(b, { session: SESSION, keyHash, inperson: true })).json();
  assert.equal(rb.short, 'GHJK', 'two collisions, then a free one');
  assert.deepEqual(await (await W.join('BCDF', undefined, '198.51.100.3')).json(), { ok: true, code: a }, 'the first room keeps its code');
  W.object(c).room.rand = fixed(['BCDF']);
  const rc = await (await W.readyPost(c, { session: SESSION, keyHash, inperson: true })).json();
  assert.equal(rc.short, null, 'negative control: when every draw collides the room goes without, never shares');
});

test('six digits made before the change still open their room until it ends', async () => {
  const code = nextCode();
  const { keyHash } = await keyPair();
  await W.readyPost(code, { session: SESSION, keyHash, inperson: true });
  const room = W.object(code);
  const fresh = room.room.seal.short;
  await W.object('join:' + fresh).room.fetch(new Request('https://room/alias', { method: 'DELETE', body: JSON.stringify({ code }) }));
  room.room.seal = Object.assign({}, room.room.seal, { short: '123456' });
  await room.storage.put('seal', room.room.seal);
  await W.object('join:123456').room.fetch(new Request('https://room/alias', { method: 'POST', body: JSON.stringify({ code }) }));
  const j = await W.join('123456', undefined, '198.51.100.4');
  assert.equal(j.status, 200);
  assert.deepEqual(await j.json(), { ok: true, code });
  assert.equal((await W.join('123457', undefined, '198.51.100.4')).status, 404, 'negative control: another six digits is nothing');
  assert.equal(RL.shortOf('123 456'), '123456');
  await room.room.alarm();
  assert.equal((await W.join('123456', undefined, '198.51.100.4')).status, 404, 'and they go with the room');
  for (let i = 0; i < 40; i++) assert.match(newShort(), SHORT, 'only the new form is ever issued');
});

// ---- misses, per network address

test('an address that keeps missing is refused for the minute; others and hits are not', async () => {
  const ip = '203.0.113.7';
  for (let i = 0; i < JOIN_MISSES; i++) assert.equal((await W.join('ZXWV', undefined, ip)).status, 404, 'miss ' + (i + 1));
  const blocked = await W.join('ZXWV', undefined, ip);
  assert.equal(blocked.status, 429);
  assert.equal(blocked.headers.get('retry-after'), '60');
  const code = nextCode();
  const { keyHash } = await keyPair();
  const made = await (await W.readyPost(code, { session: SESSION, keyHash, inperson: true })).json();
  assert.equal((await W.join(made.short, undefined, ip)).status, 429, 'even the right code, from that address');
  assert.equal((await W.join(made.short, undefined, '203.0.113.8')).status, 200, 'negative control: another address is fine');
  const key = [...W.objects.keys()].find((k) => k.startsWith('miss:'));
  assert.ok(key && !JSON.stringify([...W.objects.keys()]).includes(ip), 'the address itself is never kept, only a hash');
  const o = [...W.objects.values()].find((x) => x.storage.map.has('miss') && x.storage.map.get('miss').n >= JOIN_MISSES);
  o.storage.map.get('miss').at = Date.now() - 61000;
  assert.equal((await W.join(made.short, undefined, ip)).status, 200, 'a minute later it is let in again');
});

test('misses are counted only for what could be a code, and a hit counts nothing', async () => {
  const ip = '203.0.113.9';
  for (let i = 0; i < 30; i++) await W.join('abcdefghij', undefined, ip);
  for (let i = 0; i < 30; i++) await W.join('K7M', undefined, ip);
  const code = nextCode();
  const { keyHash } = await keyPair();
  const made = await (await W.readyPost(code, { session: SESSION, keyHash, inperson: true })).json();
  for (let i = 0; i < 30; i++) assert.equal((await W.join(made.short, undefined, ip)).status, 200);
  for (let i = 0; i < JOIN_MISSES - 1; i++) await W.join('ZXWV', undefined, ip);
  assert.equal((await W.join(made.short, undefined, ip)).status, 200, 'one under the limit');
  await W.join('ZXWV', undefined, ip);
  assert.equal((await W.join(made.short, undefined, ip)).status, 429, 'the limit');
  assert.equal(missCount({ n: 5, at: 1000 }, 1000 + 59999), 5);
  assert.equal(missCount({ n: 5, at: 1000 }, 1000 + 60000), 0);
  assert.deepEqual(missNote({ n: 5, at: 1000 }, 2000), { n: 6, at: 1000 });
  assert.deepEqual(missNote({ n: 5, at: 1000 }, 70000), { n: 1, at: 70000 });
});

// ---- a second device

async function keyedRoom(extra) {
  const code = nextCode();
  const { key, keyHash } = await keyPair();
  assert.equal((await W.readyPost(code, Object.assign({ session: SESSION, keyHash, inperson: true }, extra))).status, 200);
  return { code, key, keyHash };
}
const mint = async (code, ws) => { await W.say(code, ws, { t: 'pairmint' }); return ws.last('pairing'); };

test('a leader makes a one-time token; the room keeps only its hash', async () => {
  const { code, key } = await keyedRoom();
  const lead = await W.hello(code, { secret: secret('pl1'), name: 'L', role: 'panel', key });
  const before = Date.now();
  const p = await mint(code, lead);
  assert.match(p.token, TOKEN);
  assert.ok(p.until >= before + 89000 && p.until <= Date.now() + 90000);
  const kept = JSON.stringify([...W.object(code).storage.map]);
  assert.ok(!kept.includes(p.token), 'only the hash is stored');
  assert.ok(!kept.includes(key));
  assert.equal(W.object(code).storage.map.get('pairs').length, 1);
  const q = await mint(code, lead);
  assert.notEqual(q.token, p.token);
});

test('a phone with the token becomes a leader: it starts, claims, and hands; a plain attendee cannot', async () => {
  const { code, key } = await keyedRoom();
  const lead = await W.hello(code, { secret: secret('pl2'), name: 'L', role: 'panel', key });
  const { token } = await mint(code, lead);
  const att = await W.hello(code, { secret: secret('att2'), name: 'A', role: 'panel' });
  await W.say(code, att, { t: 'start', title: 'No' });
  assert.match(att.last('error').text, /Only this room’s leader/);
  const phone = await W.hello(code, { secret: secret('phone2'), name: '', role: 'panel' });
  assert.equal(phone.last('welcome').lead, false, 'before pairing it is no leader');
  assert.equal(phone.last('ready'), null);
  await W.say(code, phone, { t: 'pair', token });
  assert.ok(phone.last('paired'));
  assert.ok(phone.last('ready'), 'the session goes to a paired phone, as to the key');
  await W.say(code, phone, { t: 'start', title: 'From the phone' });
  assert.equal(W.object(code).room.room.on, true);
  assert.equal(W.object(code).room.room.host, pidOf(phone));
  await W.say(code, att, { t: 'claim' });
  assert.match(att.last('error').text, /Only this room’s leader/);
  await W.say(code, lead, { t: 'claim' });
  assert.equal(W.object(code).room.room.host, pidOf(lead), 'the key takes it back');
  await W.say(code, phone, { t: 'claim' });
  assert.equal(W.object(code).room.room.host, pidOf(phone), 'and so does the phone');
  await W.say(code, phone, { t: 'hand', to: pidOf(lead), name: 'L' });
  assert.equal(W.object(code).room.room.host, pidOf(lead), 'the phone hands it on');
  await W.say(code, att, { t: 'hand', to: pidOf(att), name: 'A' });
  assert.equal(W.object(code).room.room.host, pidOf(lead), 'negative control: an attendee cannot');
});

test('the role survives a reconnect: it follows the secret kept on the phone', async () => {
  const { code, key } = await keyedRoom();
  const lead = await W.hello(code, { secret: secret('pl3'), name: 'L', role: 'panel', key });
  const { token } = await mint(code, lead);
  const phone = await W.hello(code, { secret: secret('phone3'), name: '', role: 'panel' });
  await W.say(code, phone, { t: 'pair', token });
  await W.leave(code, phone);
  const back = await W.hello(code, { secret: secret('phone3'), name: '', role: 'panel' });
  assert.equal(back.last('welcome').lead, true);
  assert.ok(back.last('ready'));
  const stranger = await W.hello(code, { secret: secret('phone3b'), name: '', role: 'panel' });
  assert.equal(stranger.last('welcome').lead, false, 'negative control: another device does not inherit it');
  assert.equal(stranger.last('ready'), null);
  const seal = JSON.stringify(W.object(code).storage.map.get('seal'));
  assert.ok(seal.includes(pidOf(back)) && !seal.includes('phone3'), 'the seal holds the device’s id, never its secret');
});

test('a token works once, expires, and belongs to its room', async () => {
  const a = await keyedRoom(), b = await keyedRoom();
  const lead = await W.hello(a.code, { secret: secret('pl4'), name: 'L', role: 'panel', key: a.key });
  const leadB = await W.hello(b.code, { secret: secret('pl4b'), name: 'L', role: 'panel', key: b.key });
  const one = await mint(a.code, lead), two = await mint(a.code, lead);
  const p1 = await W.hello(a.code, { secret: secret('p4one'), name: '', role: 'panel' });
  await W.say(a.code, p1, { t: 'pair', token: one.token });
  assert.ok(p1.last('paired'));
  const p2 = await W.hello(a.code, { secret: secret('p4two'), name: '', role: 'panel' });
  await W.say(a.code, p2, { t: 'pair', token: one.token });
  assert.ok(!p2.last('paired'), 'a reused token is refused');
  assert.match(p2.last('error').text, /run out/);
  await W.say(a.code, p2, { t: 'start', title: 'x' });
  assert.match(p2.last('error').text, /Only this room’s leader/);
  W.object(a.code).storage.map.get('pairs')[0].until = Date.now() - 1;
  const late = W.object(a.code).storage.map.get('pairs');
  assert.ok(late.length === 1 && late[0].until < Date.now());
  await W.say(a.code, p2, { t: 'pair', token: two.token });
  assert.ok(!p2.last('paired'), 'an expired token is refused');
  const fresh = await mint(a.code, lead);
  await W.say(b.code, (await W.hello(b.code, { secret: secret('p4three'), name: '', role: 'panel' })), { t: 'pair', token: fresh.token });
  assert.equal(W.object(b.code).storage.map.get('seal').leaders, undefined, 'a token from another room does nothing');
  const wrongRoom = await W.hello(b.code, { secret: secret('p4four'), name: '', role: 'panel' });
  await W.say(b.code, wrongRoom, { t: 'pair', token: fresh.token });
  assert.ok(!wrongRoom.last('paired') && wrongRoom.last('error'));
  const ok = await W.hello(a.code, { secret: secret('p4five'), name: '', role: 'panel' });
  await W.say(a.code, ok, { t: 'pair', token: fresh.token });
  assert.ok(ok.last('paired'), 'negative control: the same token in its own room works');
  for (const bad of ['', 'x', 'g'.repeat(32), 'A'.repeat(32), 42, null, { $: 1 }]) {
    const w = await W.hello(a.code, { secret: secret('p4bad'), name: '', role: 'panel' });
    await W.say(a.code, w, { t: 'pair', token: bad });
    assert.ok(!w.last('paired'), 'refused: ' + JSON.stringify(bad));
  }
  assert.ok(leadB);
});

test('an attendee cannot make a token, and a room with no key has no pairing', async () => {
  const { code, key } = await keyedRoom();
  const att = await W.hello(code, { secret: secret('att5'), name: 'A', role: 'panel' });
  await W.say(code, att, { t: 'pairmint' });
  assert.equal(att.last('pairing'), null);
  assert.match(att.last('error').text, /Only this room’s leader/);
  const wrong = await W.hello(code, { secret: secret('wk5'), name: 'W', role: 'panel', key: 'f'.repeat(32) });
  await W.say(code, wrong, { t: 'pairmint' });
  assert.equal(wrong.last('pairing'), null);
  const lead = await W.hello(code, { secret: secret('pl5'), name: 'L', role: 'panel', key });
  assert.ok(await mint(code, lead), 'negative control: the key can');
  const meet = nextCode();
  assert.equal((await W.readyPost(meet, { session: SESSION })).status, 200);
  const host = await W.hello(meet, { secret: secret('meet5'), name: 'H', role: 'panel' });
  await W.say(meet, host, { t: 'pairmint' });
  assert.equal(host.last('pairing'), null, 'a Meet or Zoom room is unchanged');
  assert.ok(!W.object(meet).room.seal && !W.object(meet).storage.map.has('pairs'));
  const phone = await W.hello(meet, { secret: secret('phone5'), name: '', role: 'panel' });
  await W.say(meet, phone, { t: 'pair', token: 'a'.repeat(32) });
  assert.ok(!phone.last('paired'));
  assert.equal(host.last('welcome').lead, false);
});

test('a paired phone may make more links, a limit holds, and nothing outlives the room', async () => {
  const { code, key } = await keyedRoom();
  const lead = await W.hello(code, { secret: secret('pl6'), name: 'L', role: 'panel', key });
  const { token } = await mint(code, lead);
  const phone = await W.hello(code, { secret: secret('phone6'), name: '', role: 'panel' });
  await W.say(code, phone, { t: 'pair', token });
  assert.ok(await mint(code, phone), 'a paired device is a leader and may pair another (our choice)');
  assert.ok(await mint(code, phone));
  assert.ok(await mint(code, phone));
  assert.ok(await mint(code, phone));
  await W.say(code, phone, { t: 'pairmint' });
  assert.match(phone.last('error').text, /Too many/);
  assert.equal(W.object(code).storage.map.get('pairs').length, 4);
  await W.say(code, lead, { t: 'start', title: 'T' });
  await W.say(code, lead, { t: 'end' });
  assert.ok(!W.object(code).storage.map.has('pairs') && !W.object(code).storage.map.has('seal'));
  const again = await W.hello(code, { secret: secret('phone6'), name: '', role: 'panel' });
  assert.equal(again.last('welcome').lead, false, 'a new room does not inherit the old leaders');
  assert.equal(pairsLive([{ h: 'a', until: 5 }, { h: 'b', until: 50 }], 10).length, 1);
  assert.equal(pairTake([{ h: 'a', until: 50 }], 'z', 10).ok, false);
});

test('the projector never receives the host key or a pairing token, and cannot ask for one', async () => {
  const { code, key, keyHash } = await keyedRoom();
  const proj = await W.hello(code, { secret: secret('proj7'), name: '', role: 'projector' });
  const lead = await W.hello(code, { secret: secret('pl7'), name: 'L', role: 'panel', key });
  await W.say(code, lead, { t: 'start', title: 'T' });
  const { token } = await mint(code, lead);
  const phone = await W.hello(code, { secret: secret('phone7'), name: '', role: 'panel' });
  await W.say(code, phone, { t: 'pair', token });
  await W.say(code, proj, { t: 'pairmint' });
  await W.say(code, proj, { t: 'pair', token: (await mint(code, lead)).token });
  W.flush(code);
  const heard = JSON.stringify(proj.got);
  for (const secretText of [key, keyHash, token, 'pairing', 'paired', 'leaders']) assert.ok(!heard.includes(secretText), 'the projector heard ' + secretText);
  assert.equal(proj.last('pairing'), null);
  assert.equal(proj.last('paired'), null);
  assert.equal(W.object(code).storage.map.get('seal').leaders.includes(pidOf(proj)), false, 'it is no leader');
  assert.ok(JSON.stringify(lead.got).includes(token), 'negative control: the leader who asked did hear it');
  const att = await W.hello(code, { secret: secret('att7'), name: 'A', role: 'panel' });
  W.flush(code);
  assert.ok(!JSON.stringify(att.got).includes(token) && !JSON.stringify(att.got).includes(key), 'nor does an attendee');
  const page = read('stage/index.html') + read('assets/addon-stage.js');
  assert.doesNotMatch(page, /leadOf|pairOf|#lead=|pair=|pairmint|hs-room-lead/, 'the projector page has no way to hold or show either');
});

// ---- the pages

test('the link, the token in the address bar, and the screen kept awake', async () => {
  const token = 'a1'.repeat(16);
  assert.equal(RL.pairLink('https://humanshaped.org', 'abc-defg-hij', token), 'https://humanshaped.org/room/?abc-defg-hij&in=room#pair=' + token);
  assert.equal(RL.pairOf('#pair=' + token), token);
  assert.equal(RL.pairOf('#pair=nope'), null);
  assert.equal(RL.pairOf('#lead=' + token), null, 'a key is not a token');
  assert.equal(RL.leadOf('#pair=' + token), null, 'nor a token a key');
  assert.ok(RL.inRoom('?abc-defg-hij&in=room'));
  const page = read('assets/room-page.js');
  assert.match(page, /R\.pairOf\(location\.hash\)/);
  assert.match(page, /if \(pair\) \{ try \{ history\.replaceState\(null, '', location\.pathname \+ location\.search\)/, 'taken out of the address bar');
  assert.match(page, /pair: pair \|\| undefined/);
  const open = read('assets/open-room.js');
  assert.doesNotMatch(open, /Pair a phone|pairRow|pairmint/, 'the controls page is already the phone: pairing is not drawn there');
  const plan = read('assets/plan.js'), planHtml = read('plan/index.html');
  assert.match(planHtml, /data-plan-live-pair[^>]*>\s*<span class="plan-run-title">Pair a phone</, 'the plan page’s Live menu holds Pair a phone');
  assert.match(plan, /t: 'pairmint'/, 'the plan page asks for the token with the room’s key');
  assert.match(plan, /key: liveRoom\.key/);
  assert.ok(!/localStorage|sessionStorage/.test(plan.slice(plan.indexOf('function livePair('), plan.indexOf('function livePair(') + 2500)), 'the key and token are kept nowhere on disk');
  assert.match(planHtml, /qrcode-generator@1\.4\.4/, 'the same code library as the projector’s welcome');
  assert.match(open, /m\.lead === true/, 'the room, never the page, says who leads');
  assert.match(open, /keepAwake\(navigator, document\)/);
  assert.match(read('room/index.html'), /qrcode-generator@1\.4\.4/, 'the same code library as the projector’s welcome');
  const calls = [];
  const lock = { released: false, release() { this.released = true; } };
  const nav = { wakeLock: { request: async (k) => { calls.push(k); return lock; } } };
  const listeners = [];
  const doc = { hidden: false, addEventListener: (t, f) => listeners.push([t, f]) };
  const k = RL.keepAwake(nav, doc);
  assert.deepEqual(calls, [], 'nothing asked until a leader is here');
  k.start();
  await new Promise((r) => setTimeout(r, 0));
  assert.deepEqual(calls, ['screen']);
  assert.equal(k.held(), true);
  lock.released = true;
  doc.hidden = false; listeners.forEach(([t, f]) => t === 'visibilitychange' && f());
  await new Promise((r) => setTimeout(r, 0));
  assert.deepEqual(calls, ['screen', 'screen'], 'asked again when the page is seen again');
  k.stop();
  assert.equal(k.held(), false);
  assert.doesNotThrow(() => RL.keepAwake({}, {}).start(), 'a browser without it does without');
  assert.doesNotThrow(() => RL.keepAwake(undefined, undefined).start());
});

test('the leader’s controls are drawn again when Look up, a neighbor turn, changes', () => {
  const src = read('assets/open-room.js');
  const key = /var key = JSON\.stringify\(\[picking,([^\n]*)\]\);\n      if \(key === nowKey\) return;/.exec(src);
  assert.ok(key, 'the panel’s change signature is found');
  for (const part of ['room.calm', 'room.neighbor', 'room.first', 'room.question', 'room.inperson', 'room.keyed', 'leadHere']) assert.ok(key[1].includes(part), 'the signature has ' + part);
  assert.ok(!/room\.nope/.test(key[1]), 'negative control: the check does read the list');
});
