// Changing an answer several times quickly on a slow connection. The browser's
// own client (assets/room-client.js) talks to the real worker over a line that
// holds every message until the test lets it go, so each change is made before
// the room has echoed the one before. What a person last chose is what the room
// holds and what their screen goes on showing.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { roomsWorker } from './fixtures/rooms-worker-harness.mjs';

const require = createRequire(import.meta.url);
const A = require('../../assets/addon-lib.js');
const SRC = readFileSync(new URL('../../assets/room-client.js', import.meta.url), 'utf8');

const W = await roomsWorker();
after(() => W.stop());
let n = 0;
const tick = () => new Promise((res) => setTimeout(res, 0));

// One phone on a slow line: up holds what it said, down what the room sent it.
async function phone(q) {
  const code = 'qck-' + String.fromCharCode(97 + n++) + 'bcd-xyz';
  const host = await W.hello(code, { secret: 'host'.padEnd(20, code), name: 'Host', role: 'panel' });
  await W.say(code, host, { t: 'start', title: 'T' });
  await W.say(code, host, Object.assign({ t: 'ask' }, q));
  let server = W.connect(code);
  const up = [];
  let socket = null, read = 0, mine = null, ahead = 0;
  const errors = [];
  const env = {
    WebSocket: class { constructor() { this.readyState = 1; socket = this; } send(d) { up.push(d); } close() {} },
    Date: { now: () => Date.now() + ahead },
    setTimeout, clearTimeout, setInterval: () => 0, clearInterval() {}, Promise,
    localStorage: { getItem: () => null, setItem() {} },
    crypto: { getRandomValues: (b) => b.fill(7) }, location: { hostname: 'humanshaped.org' }
  };
  env.window = env;
  env.RoomLib = { socket: () => 'wss://x', retryDelay: () => 1, steady: () => false };
  env.MEET_ADDON = { rooms: 'x' };
  vm.createContext(env);
  vm.runInContext(SRC, env);
  const client = env.RoomClient.connect({ code, role: 'panel', on: { welcome: (m) => { mine = m.mine; }, mine: (m) => { mine = m; }, error: (t) => errors.push(t) } });
  const p = {
    code, host, client, errors,
    later: (ms) => { ahead += ms; },
    // The line dies with everything on it, and the client connects again.
    async drop() {
      up.length = 0; socket.onclose();
      server = W.connect(code); read = 0;
      await new Promise((res) => setTimeout(res, 5));
      socket.onopen();
      await p.settle();
    },
    id: () => W.object(code).room.room.question.id,
    held: () => W.object(code).room.room.answers,
    // What the page's next press is worked out from.
    mine: () => (mine ? JSON.parse(JSON.stringify(mine.answer)) : null),
    async deliverUp(k = 1) { while (k-- && up.length) await W.say(code, server, JSON.parse(up.shift())); },
    deliverDown(k = 1) { while (k-- && read < server.got.length) socket.onmessage({ data: JSON.stringify(server.got[read++]) }); },
    async settle() { while (up.length || read < server.got.length) { await p.deliverUp(Infinity); p.deliverDown(Infinity); } await tick(); }
  };
  socket.onopen();
  await p.settle();
  return p;
}
const MULTI = { kind: 'multi', prompt: 'Any?', choices: ['a', 'b', 'c'] };
// The page's own rule for a press on a multi choice (assets/open-room.js).
async function press(p, c) {
  const picks = (p.mine() || {}).picks || [];
  p.client.send({ t: 'answer', id: p.id(), picks: picks.includes(c) ? picks.filter((x) => x !== c) : picks.concat([c]) });
  await tick();
}
const only = (p) => Object.values(p.held())[0];

test('two quick presses on a multi choice keep both', async () => {
  const p = await phone(MULTI);
  await press(p, 1); await press(p, 2);
  assert.deepEqual(p.mine(), { picks: [1, 2] });
  await p.settle();
  assert.deepEqual(only(p).picks, [1, 2]);
});

test('a last change that takes a pick off is not lost', async () => {
  const p = await phone(MULTI);
  await press(p, 1); await press(p, 2); await press(p, 1);
  await p.settle();
  assert.deepEqual(only(p).picks, [2]);
  assert.deepEqual(p.mine(), { picks: [2] });
});

test('taking off the only pick, then pressing another, keeps only the other', async () => {
  const p = await phone(MULTI);
  await press(p, 1); await p.settle();
  await press(p, 1); await press(p, 2);
  await p.settle();
  assert.deepEqual(only(p).picks, [2]);
  assert.deepEqual(p.mine(), { picks: [2] });
});

test('a change the line dropped with is sent again on reconnecting', async () => {
  const p = await phone(MULTI);
  await press(p, 1); await p.settle();
  await press(p, 3);
  await p.drop();
  assert.deepEqual(only(p).picks, [1, 3]);
  assert.deepEqual(p.mine(), { picks: [1, 3] });
});

test('written words the room trimmed are still this phone’s own, so the lost change after them goes again', async () => {
  const p = await phone({ kind: 'words', prompt: 'One word?' });
  p.client.send({ t: 'answer', id: p.id(), body: 'calm ' }); await tick();
  await p.deliverUp(Infinity);
  p.client.send({ t: 'answer', id: p.id(), body: 'busy' }); await tick();
  await p.drop();
  assert.equal(only(p).body, 'busy');
});

test('nothing is sent again, and nothing refused, once the room is on another question', async () => {
  const q = { kind: 'choice', prompt: 'Which?', choices: ['a', 'b'] };
  const p = await phone(q);
  p.client.send({ t: 'answer', id: p.id(), choice: 1 }); await tick();
  await p.deliverUp(Infinity);
  await W.say(p.code, p.host, Object.assign({ t: 'ask' }, q));
  await p.drop();
  assert.deepEqual(p.errors, []);
  assert.deepEqual(p.held(), {});
});

test('a change lost long ago is not sent into the room later', async () => {
  const p = await phone({ kind: 'choice', prompt: 'Which?', choices: ['a', 'b'] });
  p.client.send({ t: 'answer', id: p.id(), choice: 1 }); await tick();
  p.later(120000);
  await p.drop();
  assert.deepEqual(p.held(), {});
});

test('a change lost with the line does not overwrite a newer one from another device', async () => {
  const p = await phone({ kind: 'choice', prompt: 'Which?', choices: ['a', 'b', 'c'] });
  p.client.send({ t: 'answer', id: p.id(), choice: 1 }); await p.settle();
  p.client.send({ t: 'answer', id: p.id(), choice: 2 }); await tick();
  const other = await W.hello(p.code, { secret: '07'.repeat(16), name: '', role: 'stage' });
  await W.say(p.code, other, { t: 'answer', id: p.id(), choice: 3 });
  await p.drop();
  assert.equal(only(p).choice, 3);
  assert.deepEqual(p.mine(), { choice: 3 });
});

test('an earlier answer coming back late does not replace the newer one on screen', async () => {
  const p = await phone({ kind: 'choice', prompt: 'Which?', choices: ['a', 'b', 'c'] });
  for (const c of [1, 2, 3]) { p.client.send({ t: 'answer', id: p.id(), choice: c }); await tick(); }
  await p.deliverUp(1); p.deliverDown(Infinity);
  assert.deepEqual(p.mine(), { choice: 3 });
  await p.settle();
  assert.deepEqual(p.mine(), { choice: 3 });
});

test('an answer the room refuses is taken back off the screen', async () => {
  const p = await phone({ kind: 'choice', prompt: 'Which?', choices: ['a', 'b'] });
  p.client.send({ t: 'answer', id: p.id(), choice: 1 }); await p.settle();
  p.client.send({ t: 'answer', id: p.id(), choice: 9 }); await p.settle();
  assert.deepEqual(p.mine(), { choice: 1 });
});

test('changes past the room’s rate limit do not stay on screen as if they were in', async () => {
  const p = await phone({ kind: 'choice', prompt: 'Which?', choices: ['a', 'b'] });
  for (let i = 0; i < 45; i++) p.client.send({ t: 'answer', id: p.id(), choice: 1 + (i % 2) });
  await p.settle();
  assert.deepEqual(p.mine(), { choice: only(p).choice });
});

test('the same person’s answer from another device still shows', async () => {
  const p = await phone({ kind: 'choice', prompt: 'Which?', choices: ['a', 'b'] });
  p.client.send({ t: 'answer', id: p.id(), choice: 1 }); await p.settle();
  const other = await W.hello(p.code, { secret: '07'.repeat(16), name: '', role: 'stage' });
  await W.say(p.code, other, { t: 'answer', id: p.id(), choice: 2 });
  await p.settle();
  assert.deepEqual(p.mine(), { choice: 2 });
});

test('a stage’s hand is not taken for someone else’s answer when its own earlier sends come back', () => {
  const said = [];
  const held = (mine, over) => ({ id: 'k', mine, whole: true, at: 1000, over: JSON.stringify(over), said });
  // A, then B, then back to A before anything has come back.
  said.push('[1,0]', '[0,1]');
  assert.equal(A.handOr(held([1, 0], []), 'k', [1, 0], 1200), 'saved', 'the first A comes back');
  // A new change, C, not yet sent; then B comes back.
  assert.equal(A.handOr(held([2, 0], [1, 0]), 'k', [0, 1], 1300), 'hand');
});
