// The end of a Live presentation and the way back when a phone locks or a window closes
// (research/inroom, PLAN.md, "Vision completion" 6 and 7). The rooms Worker runs in node as
// it does in production; the browser's own socket client is run against a stand-in WebSocket.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { roomsWorker, keyPair, SESSION } from './fixtures/rooms-worker-harness.mjs';
const read = (p) => readFileSync(new URL('../../' + p, import.meta.url), 'utf8');

const W = await roomsWorker();
after(() => W.stop());
let n = 0;
const nextCode = () => { const c = 'ren-' + String.fromCharCode(97 + (n % 26)) + String.fromCharCode(97 + (Math.floor(n / 26) % 26)) + 'cd-xyz'; n++; return c; };
const secret = (s) => s.padEnd(20, 'x');
const pidOf = (ws) => ws.deserializeAttachment().pid;
function jpeg(bytes) { const b = Buffer.alloc(bytes, 7); b[0] = 0xff; b[1] = 0xd8; b[2] = 0xff; return 'data:image/jpeg;base64,' + b.toString('base64'); }

async function room(o) {
  o = o || {};
  const code = nextCode();
  const { key, keyHash } = await keyPair();
  const ready = o.plain ? null : await (await W.readyPost(code, { session: SESSION, keyHash, inperson: true })).json();
  const lead = await W.hello(code, { secret: secret('lead' + code), name: 'Lead', role: 'panel', key: o.plain ? undefined : key });
  await W.say(code, lead, { t: 'start', title: 'The title' });
  const phones = {};
  for (const nm of ['Ana', 'Bo', 'Cy']) phones[nm] = await W.hello(code, { secret: secret(nm + code), name: nm, role: 'panel' });
  const proj = await W.hello(code, { secret: secret('proj' + code), name: '', role: 'projector' });
  return { code, key, keyHash, ready, lead, phones, proj, R: () => W.object(code).room.room };
}

test('the end: every screen is told, the projector gets the title, and Meet and Zoom get the plain message', async () => {
  const r = await room();
  await W.say(r.code, r.lead, { t: 'end' });
  for (const ws of [...Object.values(r.phones), r.proj, r.lead]) {
    const e = ws.last('ended');
    assert.ok(e, 'told');
    assert.equal(e.done, true);
    assert.equal(e.title, 'The title');
  }
  // Negative control: a room that is not in person (Meet and Zoom) sends the message it always did.
  const m = await room({ plain: true });
  await W.say(m.code, m.lead, { t: 'end' });
  assert.deepEqual(m.phones.Ana.last('ended'), { t: 'ended' });
  assert.deepEqual(m.proj.last('ended'), { t: 'ended' });
});

test('only the leader ends it: a phone, a projector, and a paired phone that is not the host cannot', async () => {
  const r = await room();
  await W.say(r.code, r.phones.Ana, { t: 'end' });
  await W.say(r.code, r.proj, { t: 'end' });
  assert.equal(r.lead.last('ended'), null, 'nothing ended');
  assert.equal(r.R().on, true);
  await W.say(r.code, r.lead, { t: 'end' });
  assert.equal(r.R().on, false, 'negative control: the host ends it');
});

test('the end erases pulse, photos, boards, groups, and answers from memory and storage, and lets the codes go', async () => {
  const r = await room();
  const o = W.object(r.code);
  await W.say(r.code, r.lead, { t: 'reactions', open: true });
  await W.say(r.code, r.lead, { t: 'ask', kind: 'choice', prompt: 'Pick', choices: ['A', 'B'] });
  await W.say(r.code, r.phones.Ana, { t: 'answer', id: r.R().question.id, choice: 1 });
  await W.say(r.code, r.phones.Ana, { t: 'react', r: 'clap' });
  await W.say(r.code, r.lead, { t: 'tables', size: 3 });
  await W.say(r.code, r.lead, { t: 'tableBoards', on: true });
  await W.say(r.code, r.phones.Ana, { t: 'tableStroke', p: [1, 2, 3, 4, 5, 6] });
  await W.say(r.code, r.phones.Ana, { t: 'tableNote', text: 'a note' });
  await W.say(r.code, r.lead, { t: 'photos', prompt: 'Shoot' });
  await W.say(r.code, r.phones.Bo, { t: 'photo', data: jpeg(3000) });
  o.room.save();
  for (let i = 0; i < 5; i++) await new Promise((x) => setImmediate(x));
  const before = [...o.storage.map.keys()];
  assert.ok(before.some((k) => k.startsWith('photo:')), 'the photo was written while the room ran');
  const R = r.R();
  assert.ok(R.pulse && R.photoData && Object.keys(R.photoData).length && R.gb && R.tables, 'all of it was in memory');
  assert.equal((await W.join(r.ready.short, undefined, '198.51.100.9')).status, 200, 'the short code opened the room');
  await W.say(r.code, r.lead, { t: 'end' });
  const after = o.room.room;
  assert.equal(after.pulse, undefined); assert.equal(after.gb, null); assert.equal(after.tables, undefined);
  assert.deepEqual(after.photoData, {}); assert.equal(after.photos, null); assert.deepEqual(after.answers, {});
  assert.equal(after.question, null);
  assert.deepEqual([...o.storage.map.keys()], [], 'nothing is left in storage: no photo, no seal, no pairs');
  assert.equal((await W.join(r.ready.short, undefined, '198.51.100.9')).status, 404, 'the short code is released');
  assert.equal(o.room.seal, null);
  // A reaction after the end is ignored, and the timers that sent counts are stopped.
  await W.say(r.code, r.phones.Ana, { t: 'react', r: 'clap' });
  assert.equal(o.room.room.pulse, undefined);
  assert.equal(o.room.pulseTimer, null);
});

test('Next session keeps the room’s codes and sends the plain message; a real end does not', async () => {
  const r = await room();
  await W.say(r.code, r.lead, { t: 'end', next: true });
  assert.deepEqual(r.phones.Ana.last('ended'), { t: 'ended' });
  assert.ok(W.object(r.code).room.seal, 'the seal is kept for the next session');
  assert.equal((await W.join(r.ready.short, undefined, '198.51.100.10')).status, 200);
  const e = await room();
  await W.say(e.code, e.lead, { t: 'end' });
  assert.equal(W.object(e.code).room.seal, null, 'negative control: ending for good lets the seal go');
});

test('the leader is told how many phones are in, never counting the leader, a paired phone, or the projector', async () => {
  const r = await room();
  W.flush(r.code);
  assert.equal(r.lead.last('room').room.phones, 3);
  assert.equal(r.lead.last('room').room.projectors, 1);
  // A paired phone is a leader's device, not an attendee.
  const mint = async (ws) => { await W.say(r.code, ws, { t: 'pairmint' }); return ws.last('pairing'); };
  const { token } = await mint(r.lead);
  const second = await W.hello(r.code, { secret: secret('second' + r.code), name: '', role: 'panel' });
  await W.say(r.code, second, { t: 'pair', token });
  W.flush(r.code);
  assert.equal(r.lead.last('room').room.phones, 3, 'a paired phone is not a phone in the room');
  // Meet and Zoom rooms say nothing of it.
  const m = await room({ plain: true });
  W.flush(m.code);
  assert.equal('phones' in m.lead.last('room').room, false);
});

// ---- the way back

test('a phone that locks and returns is sent the moment it was in, with its answers, its table, and its photo count', async () => {
  const r = await room();
  const secretOf = (nm) => secret(nm + r.code);
  await W.say(r.code, r.lead, { t: 'ask', kind: 'choice', prompt: 'Pick', choices: ['A', 'B'] });
  const q1 = r.R().question.id;
  await W.say(r.code, r.phones.Ana, { t: 'answer', id: q1, choice: 2 });
  await W.say(r.code, r.lead, { t: 'again' });
  await W.say(r.code, r.phones.Ana, { t: 'answer', id: r.R().question.id, choice: 1 });
  await W.say(r.code, r.lead, { t: 'tables', size: 3 });
  W.flush(r.code);
  const mark = r.phones.Ana.last('table').table.mark;
  await W.say(r.code, r.lead, { t: 'photos', prompt: 'Shoot' });
  // The phone's connection closes (locked, or lost signal).
  await W.leave(r.code, r.phones.Ana);
  const back = await W.hello(r.code, { secret: secretOf('Ana'), name: 'Ana', role: 'panel' });
  assert.equal(back.last('welcome').you, pidOf(r.phones.Ana), 'the same person');
  assert.deepEqual(back.last('welcome').mine.answer.choice, 1, 'the round it is in');
  assert.equal(back.last('mine').mine.first.choice, 2, 'and its first answer, which stays its own');
  assert.equal(back.last('table').table.mark, mark, 'the table group mark');
  const view = back.last('room').room;
  assert.equal(view.question.round, 2);
  assert.ok(view.photos && view.photos.open, 'the photo moment, if the leader opened it');
  assert.equal(view.inperson, true);
  assert.equal('people' in view && view.people.length, 0, 'still the anonymous, slim view');
  // Negative control: another device with its own secret is not that person and has no answer.
  const other = await W.hello(r.code, { secret: secret('other' + r.code), name: 'Dee', role: 'panel' });
  assert.equal(other.last('welcome').mine, null);
  assert.equal(other.last('table'), null);
});

test('a leader window closed and opened again with the host key takes the controls back in one message', async () => {
  const r = await room();
  const first = r.R().host;
  assert.equal(first, pidOf(r.lead));
  await W.leave(r.code, r.lead);
  // A new window has a new secret (another browser profile): it is not the host yet.
  const again = await W.hello(r.code, { secret: secret('again' + r.code), name: 'Lead', role: 'panel', key: r.key });
  assert.equal(again.last('welcome').lead, true, 'the key is its credential');
  assert.notEqual(r.R().host, pidOf(again));
  await W.say(r.code, again, { t: 'claim' });
  assert.equal(r.R().host, pidOf(again), 'one claim and the controls are back');
  assert.equal(again.last('error'), null);
  // Negative control: the same window without the key is refused.
  const plain = await W.hello(r.code, { secret: secret('nokey' + r.code), name: 'Eve', role: 'panel' });
  await W.say(r.code, plain, { t: 'claim' });
  assert.ok(plain.last('error'));
  assert.equal(r.R().host, pidOf(again));
});

test('a paired phone keeps its role when it returns, and its controls are the host’s once claimed', async () => {
  const r = await room();
  await W.say(r.code, r.lead, { t: 'pairmint' });
  const { token } = r.lead.last('pairing');
  const sec = secret('paired' + r.code);
  const phone = await W.hello(r.code, { secret: sec, name: '', role: 'panel' });
  await W.say(r.code, phone, { t: 'pair', token });
  assert.ok(phone.last('paired'));
  await W.leave(r.code, phone);
  const back = await W.hello(r.code, { secret: sec, name: '', role: 'panel' });
  assert.equal(back.last('welcome').lead, true, 'still a leader’s device after the lock');
  await W.say(r.code, back, { t: 'claim' });
  assert.equal(r.R().host, pidOf(back));
  // Negative control: an attendee phone that returns is not a leader.
  await W.leave(r.code, r.phones.Bo);
  const bo = await W.hello(r.code, { secret: secret('Bo' + r.code), name: 'Bo', role: 'panel' });
  assert.equal(bo.last('welcome').lead, false);
});

// The browser's own client (assets/room-client.js) against a stand-in WebSocket.
function client(opts) {
  opts = opts || {};
  const timers = [], sockets = [], seen = [];
  const listeners = {};
  const store = new Map();
  const env = {
    window: null,
    WebSocket: class { constructor(url) { this.url = url; this.readyState = 0; this.sent = []; sockets.push(this); }
      send(d) { this.sent.push(d); } close() { this.readyState = 3; if (this.onclose) this.onclose(); } },
    setTimeout: (f, ms) => { timers.push({ f, ms }); return timers.length; }, clearTimeout: (id) => { if (timers[id - 1]) timers[id - 1].f = null; },
    setInterval: () => 0, clearInterval() {},
    localStorage: { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, v) },
    crypto: { getRandomValues: (b) => { for (let i = 0; i < b.length; i++) b[i] = i + 1; return b; } },
    document: { hidden: false, addEventListener: (t, f) => { (listeners[t] = listeners[t] || []).push(f); }, removeEventListener() {} },
    Date, Uint8Array, JSON, Array
  };
  env.window = env;
  env.window.RoomLib = { socket: (rooms, code) => 'wss://' + rooms + '/room/' + code, retryDelay: () => 2000, steady: () => false };
  env.window.MEET_ADDON = { rooms: 'rooms.test' };
  vm.createContext(env);
  vm.runInContext(read('assets/room-client.js'), env);
  const c = env.window.RoomClient.connect({ code: 'abc-defg-hij', role: 'panel', on: { welcome: (m) => seen.push(['welcome', m.you]), room: (r) => seen.push(['room', r.title]), ended: (m) => seen.push(['ended', m]), status: (s) => seen.push(['status', s]) } });
  const open = (i) => { const s = sockets[i == null ? sockets.length - 1 : i]; s.readyState = 1; s.onopen(); return s; };
  const hear = (s, m) => s.onmessage({ data: JSON.stringify(m) });
  const wake = (hidden) => { env.document.hidden = hidden; (listeners.visibilitychange || []).forEach((f) => f()); };
  return { c, env, sockets, timers, seen, open, hear, wake, store };
}

test('the client: a closed socket reopens with the same secret, says hello again, and sends what was queued', () => {
  const k = client();
  const s1 = k.open(0);
  const hello1 = JSON.parse(s1.sent[0]);
  assert.equal(hello1.t, 'hello');
  k.hear(s1, { t: 'welcome', you: 'p1' });
  k.c.send({ t: 'answer', id: 'q1', choice: 1 });
  assert.equal(s1.sent.length, 2, 'sent at once while connected');
  // The phone locks: the socket closes.
  s1.close();
  assert.deepEqual(k.seen.filter((x) => x[0] === 'status').pop(), ['status', 'off']);
  k.c.send({ t: 'answer', id: 'q1', choice: 2 });
  assert.equal(k.sockets.length, 1, 'waits out its pause first');
  k.timers.filter((t) => t.f).forEach((t) => t.f());
  assert.equal(k.sockets.length, 2, 'the pause ends and it opens again');
  const s2 = k.open();
  assert.equal(JSON.parse(s2.sent[0]).secret, hello1.secret, 'the same person');
  k.hear(s2, { t: 'welcome', you: 'p1' });
  assert.equal(JSON.parse(s2.sent[1]).choice, 2, 'what was said while it was away goes out once it is back');
  assert.deepEqual(k.seen.filter((x) => x[0] === 'status').pop(), ['status', 'on']);
});

test('the client: seen again after a lock it does not wait out its pause, and a quiet connection is replaced', () => {
  const k = client();
  const s1 = k.open(0); k.hear(s1, { t: 'welcome', you: 'p1' });
  k.wake(true);
  s1.close();
  assert.equal(k.sockets.length, 1);
  k.wake(false);
  assert.equal(k.sockets.length, 2, 'seen again: it opens at once, without the timer');
  // A connection that looks open but has been silent for over a minute is replaced when seen again.
  const s2 = k.open(); k.hear(s2, { t: 'welcome', you: 'p1' });
  const t0 = Date.now;
  Date.now = () => t0() + 120000;
  try { k.wake(false); } finally { Date.now = t0; }
  assert.equal(s2.readyState, 3, 'the quiet one is closed');
  assert.equal(k.sockets.length, 3, 'and another opened in its place');
  // Negative control: a connection that spoke a moment ago is left alone.
  const s3 = k.open(); k.hear(s3, { t: 'welcome', you: 'p1' }); k.hear(s3, 'pong');
  k.wake(false);
  assert.equal(s3.readyState, 1);
  assert.equal(k.sockets.length, 3);
});

test('the client hands the end message, with its title, to the page', () => {
  const k = client();
  const s = k.open(0); k.hear(s, { t: 'welcome', you: 'p1' });
  k.hear(s, { t: 'ended', done: true, title: 'The title' });
  assert.deepEqual(k.seen.filter((x) => x[0] === 'ended').pop(), ['ended', { t: 'ended', done: true, title: 'The title' }]);
});
