// Running Human Shaped in a room with no call (research/inroom): the
// projector is no one, a keyed room is its leader's, and six digits stand for
// a room only while it lives. These run the rooms Worker itself.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { roomsWorker, keyPair, SESSION } from './fixtures/rooms-worker-harness.mjs';
import { hereOf, roleOf, shortOk, keyHashOk, anonymous, apply, blank } from '../rooms/room-logic.js';
const require = createRequire(import.meta.url);
const RL = require('../../assets/room-lib.js');
const read = (p) => readFileSync(new URL('../../' + p, import.meta.url), 'utf8');

const W = await roomsWorker();
after(() => W.stop());
let n = 0;
const nextCode = () => { const c = 'rma-' + String.fromCharCode(97 + (n % 26)) + String.fromCharCode(97 + (Math.floor(n / 26) % 26)) + 'cd-xyz'; n++; return c; };
const secret = (s) => s.padEnd(20, 'x');
const ask = { t: 'ask', kind: 'choice', prompt: 'Pick', choices: ['One', 'Two'] };
const pidOf = (ws) => ws.deserializeAttachment().pid;

test('a projector is not a person: not in here, counts, or tabs', () => {
  const h = hereOf([{ pid: 'p1', name: 'Ana', role: 'panel' }, { pid: 'pj', name: '', role: 'projector' }, { pid: 'w', role: 'watch' }], 'p1');
  assert.equal(h.count, 1);
  assert.deepEqual(h.people.map((p) => p.id), ['p1']);
  assert.equal(h.projectors, 1);
  assert.equal(roleOf('projector'), 'projector');
  assert.equal(roleOf('nonsense'), 'panel');
  assert.equal(hereOf([{ pid: 'st', role: 'stage' }], 'x').count, 1, 'negative control: a stage of the same shape is a person');
});

test('a projector in the worker: not counted, not answering, not in a group, never the host', async () => {
  const code = nextCode();
  const host = await W.hello(code, { secret: secret('host'), name: 'Lead', role: 'panel' });
  await W.say(code, host, { t: 'start', title: 'T' });
  const proj = await W.hello(code, { secret: secret('proj'), name: 'Screen', role: 'projector' });
  const ana = await W.hello(code, { secret: secret('ana'), name: 'Ana', role: 'panel' });
  await W.say(code, host, ask);
  W.flush(code);
  const r = ana.last('room').room;
  assert.equal(r.people.length, 2, 'the leader and Ana');
  assert.equal(r.projectors, 1);
  const q = r.question;
  await W.say(code, proj, { t: 'answer', id: q.id, choice: 1 });
  await W.say(code, proj, { t: 'end' });
  await W.say(code, proj, { t: 'ask', kind: 'short', prompt: 'x' });
  await W.say(code, ana, { t: 'answer', id: q.id, choice: 1 });
  W.flush(code);
  const after1 = host.last('room').room;
  assert.equal(after1.summary.total, 1, 'only Ana answered (negative control: a panel does count)');
  assert.equal(after1.question.prompt, 'Pick', 'the projector could not change the room');
  assert.ok(proj.last('room'));
  assert.equal(proj.last('words'), null);
  await W.say(code, host, { t: 'groups', links: ['https://meet.google.com/abc-defg-hij', 'https://meet.google.com/abc-defg-hik'] });
  W.flush(code);
  assert.ok(!JSON.stringify(host.last('room').room.groups || {}).includes(pidOf(proj)), 'the projector is in no group');
  await W.leave(code, host);
  assert.ok(W.object(code).room.room.hostLeft != null, 'the host leaving is noticed with a projector still connected');
});

test('a projector on the host’s own computer does not hear host messages', async () => {
  const code = nextCode();
  const host = await W.hello(code, { secret: secret('h2'), name: 'Lead', role: 'panel' });
  await W.say(code, host, { t: 'start', title: 'T' });
  const proj = await W.hello(code, { secret: secret('h2'), name: '', role: 'projector' });
  await W.say(code, host, ask);
  W.flush(code);
  assert.ok(host.last('room'));
  assert.equal(proj.last('words'), null);
  assert.equal(proj.last('places'), null);
  assert.equal(proj.last('rooms'), null);
});

test('one socket per phone: the in-room page holds no stage frame by default', () => {
  const page = read('assets/room-page.js');
  assert.match(page, /if \(!inRoom\) box\.insertBefore\(f, box\.firstChild\)/, 'the frame is added at once only outside a room');
  assert.match(page, /seeHere\(false\)/);
  assert.ok(RL.inRoom('?123456&in=room'));
  assert.ok(!RL.inRoom('?abc-defg-hij'), 'a call’s room page is unchanged');
  assert.match(read('room/index.html'), /data-room-see/);
  assert.match(read('assets/site.css'), /\.in-room \.room-page:not\(\.has-stage\) \.room-stage/);
});

test('one socket per audience phone, counted at the worker', async () => {
  const code = nextCode();
  const host = await W.hello(code, { secret: secret('h3'), name: 'L', role: 'panel' });
  await W.say(code, host, { t: 'start', title: 'T' });
  for (let i = 0; i < 5; i++) await W.hello(code, { secret: secret('ph' + i), name: '', role: 'panel' });
  assert.equal(W.object(code).sockets.length, 6);
  W.flush(code);
  assert.equal(host.last('room').room.people.length, 6);
});

test('a keyed room: only the key starts, claims, or hands', async () => {
  const code = nextCode();
  const { key, keyHash } = await keyPair();
  assert.equal((await W.readyPost(code, { session: SESSION, keyHash, inperson: true })).status, 200);
  const a = await W.hello(code, { secret: secret('att'), name: 'Att', role: 'panel' });
  assert.equal(a.last('ready'), null, 'the session goes only to the key');
  await W.say(code, a, { t: 'start', title: 'Mine' });
  assert.match(a.last('error').text, /Only this room’s leader/);
  assert.equal(W.object(code).room.room.on, false);
  const wrong = await W.hello(code, { secret: secret('bad'), name: 'Bad', role: 'panel', key: 'f'.repeat(32) });
  assert.equal(wrong.last('ready'), null);
  const lead = await W.hello(code, { secret: secret('lead'), name: 'Lead', role: 'panel', key });
  assert.ok(lead.last('ready'), 'the key gets the session');
  await W.say(code, lead, { t: 'start', title: 'Real' });
  assert.equal(W.object(code).room.room.on, true);
  assert.equal(W.object(code).room.room.host, pidOf(lead));
  await W.say(code, a, { t: 'claim' });
  assert.match(a.last('error').text, /Only this room’s leader/);
  W.object(code).room.room.hostLeft = 1;
  await W.say(code, a, { t: 'claim' });
  assert.equal(W.object(code).room.room.host, pidOf(lead), 'not even after the host has been gone a long while');
  await W.say(code, a, { t: 'hand', to: pidOf(a), name: 'Att' });
  assert.equal(W.object(code).room.room.host, pidOf(lead));
  const other = await W.hello(code, { secret: secret('lead2'), name: 'Lead', role: 'panel', key });
  await W.say(code, other, { t: 'claim' });
  assert.equal(W.object(code).room.room.host, pidOf(other), 'the key takes it back from another device at once');
  const second = await keyPair();
  await W.say(code, other, { t: 'end' });
  assert.equal((await W.readyPost(code, { session: SESSION, keyHash: second.keyHash })).status, 200, 'an ended room is free');
  assert.ok(!JSON.stringify([...W.object(code).storage.map]).includes(key), 'the room holds only the hash');
});

test('a room kept by its key refuses another key’s session', async () => {
  const code = nextCode();
  const one = await keyPair(), two = await keyPair();
  await W.readyPost(code, { session: SESSION, keyHash: one.keyHash });
  assert.equal((await W.readyPost(code, { session: SESSION, keyHash: two.keyHash })).status, 403);
  assert.equal((await W.readyPost(code, { session: SESSION })).status, 403, 'nor a session with no key');
  assert.equal((await W.readyPost(code, { session: SESSION, keyHash: one.keyHash })).status, 200);
});

test('a bad key hash is refused; the page’s key and hash agree', async () => {
  assert.equal(keyHashOk('abc'), null);
  assert.equal((await W.readyPost(nextCode(), { session: SESSION, keyHash: 'zz' })).status, 400);
  const k = RL.hostKey();
  assert.match(k, /^[0-9a-f]{32}$/);
  const h = await RL.keyHash(k);
  assert.match(h, /^[0-9a-f]{64}$/);
  const code = nextCode();
  await W.readyPost(code, { session: SESSION, keyHash: h });
  const lead = await W.hello(code, { secret: secret('pk'), name: 'L', role: 'panel', key: k });
  assert.ok(lead.last('ready'), 'a key made by the page opens the room it sealed');
  assert.equal(RL.leadOf('#lead=' + k), k);
  assert.equal(RL.leadOf('#lead=nope'), null);
});

test('an unkeyed room behaves as it did: take over after a minute, no key needed', async () => {
  const code = nextCode();
  assert.equal((await W.readyPost(code, { session: SESSION })).status, 200);
  const a = await W.hello(code, { secret: secret('u1'), name: 'A', role: 'panel' });
  assert.ok(a.last('ready'), 'the first panel gets the session');
  await W.say(code, a, { t: 'start', title: 'T' });
  const b = await W.hello(code, { secret: secret('u2'), name: 'B', role: 'panel' });
  await W.say(code, b, { t: 'claim' });
  assert.match(b.last('error').text, /still here/);
  assert.ok(!W.object(code).room.seal, 'no seal and no digits for a Meet or Zoom room');
  W.flush(code);
  assert.equal(b.last('room').room.keyed, false);
  assert.equal(b.last('room').room.short, null);
  assert.ok(JSON.stringify(b.last('room').room).includes('"name":"A"') || JSON.stringify(b.last('room').room).includes('A'), 'names are not hidden outside a room in a room');
  const x = { pid: 'x', name: 'X', isHere: () => true };
  assert.equal(apply(blank(), x, { t: 'start', title: 'T' }, 1, { keyed: false }).error, undefined);
  assert.ok(apply(blank(), x, { t: 'start', title: 'T' }, 1, { keyed: true }).error, 'negative control: keyed refuses a start with no key');
});

test('names are the leader’s alone in a room in a room', async () => {
  const code = nextCode();
  const { key, keyHash } = await keyPair();
  await W.readyPost(code, { session: SESSION, keyHash, inperson: true });
  const lead = await W.hello(code, { secret: secret('l5'), name: 'Lead', role: 'panel', key });
  await W.say(code, lead, { t: 'start', title: 'T' });
  const ana = await W.hello(code, { secret: secret('a5'), name: 'Ana Smith', role: 'panel' });
  W.flush(code);
  assert.ok(JSON.stringify(lead.last('room').room).includes('Ana Smith'), 'the leader reads the name');
  assert.ok(!JSON.stringify(ana.last('room').room).includes('Ana Smith'), 'the room never does');
  assert.equal(anonymous({ people: [{ id: 'a', name: 'Ana' }] }).people[0].name, '');
});

test('a short code: made with the room, resolved, erased with it, refused when stale', async () => {
  const code = nextCode();
  const { keyHash } = await keyPair();
  const res = await (await W.readyPost(code, { session: SESSION, keyHash, inperson: true })).json();
  assert.match(res.short, /^[BCDFGHJKMNPRSTVWXZ2-9]{4}$/);
  assert.equal(shortOk(res.short), res.short);
  const j = await W.join(res.short);
  assert.equal(j.status, 200);
  assert.deepEqual(await j.json(), { ok: true, code });
  assert.equal(RL.shortOf('123 456'), '123456');
  assert.equal(RL.shortOf('12345'), null);
  assert.equal(RL.shortOfSearch('?123456'), '123456');
  assert.equal((await W.join(res.short, 'https://evil.example')).status, 403);
  assert.equal((await W.fetchWorker('/join/12ab56', { headers: { origin: 'https://humanshaped.org' } })).status, 404);
  assert.equal((await W.join('654321')).status, 404, 'digits never made');
  await W.object(code).room.alarm();
  assert.equal((await W.join(res.short)).status, 404, 'erased with the room');
  assert.equal(W.object('join:' + res.short).storage.map.size, 0);
  const code2 = nextCode();
  const r2 = await (await W.readyPost(code2, { session: SESSION, keyHash, inperson: true })).json();
  W.object(code2).room.seal = null; await W.object(code2).storage.delete('seal');
  assert.equal((await W.join(r2.short)).status, 404, 'digits that outlive their room are refused');
  assert.equal(W.object('join:' + r2.short).storage.map.size, 0, 'and let go');
});

test('two rooms never hold the same digits', async () => {
  const { keyHash } = await keyPair();
  const seen = new Set();
  for (let i = 0; i < 12; i++) { const r = await (await W.readyPost(nextCode(), { session: SESSION, keyHash, inperson: true })).json(); assert.ok(r.short); seen.add(r.short); }
  assert.equal(seen.size, 12);
});

test('the projector page is the stage page, and its welcome shows the way in', () => {
  const a = read('addon/stage/index.html'), p = read('stage/index.html');
  const norm = (s) => s.replace(/\s*<p class="addon-mark stage-end-mark"[^\n]*\n\s*<h1 class="stage-title stage-end-name"[^\n]*<\/h1>/, '').replace(/<h1>(Open this in Google Meet&trade;|That room is not open)<\/h1>\s*<p>[^\n]*<\/p>/, '').replace(/<title>.*<\/title>/, '').replace(/<meta name="description"[^>]*>/, '').replace(' data-projector', '').replace(/\s*<link rel="stylesheet" href="\/assets\/projector\.css[^>]*>/, '').replace(/\s*<script src="\/assets\/projector-lib\.js[^>]*><\/script>/, '').replace(/\s*<link rel="stylesheet" href="\/assets\/quiz\.css[^>]*>/, '').replace(/\s*<script src="\/assets\/quiz-(?:lib|view)\.js[^>]*><\/script>/g, '');
  assert.equal(norm(p), norm(a), 'the two pages differ only in what names the projector, and its sheet and library');
  assert.match(p, /<body[^>]*data-projector/);
  assert.doesNotMatch(a, /data-projector/);
  assert.match(p, /data-rw-digits/);
  const js = read('assets/addon-stage.js');
  assert.match(js, /role: projector \? 'projector' : 'stage'/);
  assert.match(js, /\(roomPage && !projector\)/, 'the unframed welcome still draws the code to scan');
  assert.equal(RL.projectorUrl('https://humanshaped.org', 'abc-defg-hij'), 'https://humanshaped.org/stage/?abc-defg-hij');
  assert.match(read('PAGES.md'), /\| `\/stage\/\?<code>` \|/);
});

test('the view of a projector never offers an answer', () => {
  const room = { on: true, show: 'question', question: { id: 'q1', kind: 'choice', prompt: 'P', choices: ['A', 'B'], open: true }, host: 'h', summary: { total: 0 } };
  globalThis.LiveLib = require('../../assets/live-lib.js');
  const A = require('../../assets/addon-lib.js');
  const v = RL.toView(room, { addon: A, you: 'x', projector: true });
  const w = RL.toView(room, { addon: A, you: 'x' });
  assert.ok(v && w);
  assert.notEqual(JSON.stringify(v), JSON.stringify(w), 'a projector’s view differs from a participant’s');
});
