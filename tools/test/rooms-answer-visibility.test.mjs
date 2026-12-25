// What a question's answers add up to leaves the relay only for those allowed
// to see it: the leader, everyone once it is revealed, and, when people see the
// answers after answering, a person whose own answer is in. A page that only
// hides it still hands it to anyone who reads their network traffic. Each case
// drives the real worker and reads what each connection was actually sent.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { roomsWorker, keyPair, SESSION } from './fixtures/rooms-worker-harness.mjs';

const require = createRequire(import.meta.url);
const L = require('../../assets/live-lib.js');
globalThis.LiveLib = L;
const A = require('../../assets/addon-lib.js'), R = require('../../assets/room-lib.js');

const W = await roomsWorker();
after(() => W.stop());
let n = 0;
const secret = (s) => s.padEnd(20, 'x');
const RESULTS = ['counts', 'places', 'piles', 'weights', 'stones', 'ties', 'dots', 'marks', 'words'];

async function room(inperson) {
  const code = 'vis-' + String.fromCharCode(97 + n++) + 'bcd-xyz';
  let key;
  if (inperson) { const k = await keyPair(); key = k.key; await W.readyPost(code, { session: SESSION, keyHash: k.keyHash, inperson: true }); }
  const join = (name, role, extra) => W.hello(code, Object.assign({ secret: secret(name + code), name, role }, extra));
  const host = await join('Host', 'panel', { key });
  await W.say(code, host, { t: 'start', title: 'T' });
  const r = {
    code, host, key, join,
    say: async (ws, m) => { await W.say(code, ws, m); W.flush(code); },
    ask: (m) => r.say(host, Object.assign({ t: 'ask' }, m))
  };
  return r;
}
// Every result this connection has been sent, in any room message.
const leaked = (ws) => ws.all('room').flatMap((m) => RESULTS.filter((k) => m.room.summary && k in m.room.summary));
const sum = (ws) => ws.last('room').room.summary;

const CHOICE = { kind: 'choice', prompt: 'Which?', choices: ['a', 'b'] };
const DOT = { kind: 'dot', prompt: 'Where?' };

for (const inperson of [false, true]) {
  const where = inperson ? 'a room in person' : 'a call';
  for (const [name, q, answer, field] of [['choice', CHOICE, { choice: 1 }, 'counts'], ['dot', DOT, { dots: [{ x: 0.2, y: 0.3 }] }, 'dots']]) {
    test('see after answering, ' + name + ', ' + where + ': results reach only those who have answered and the leader', async () => {
      const r = await room(inperson);
      const ann = await r.join('Ann', 'panel'), bo = await r.join('Bo', 'panel');
      const annStage = await r.join('Ann', 'stage'), proj = await r.join('Pj', 'projector'), watch = await r.join('Wa', 'watch');
      await r.ask(Object.assign({ seeAfter: true }, q));
      await r.say(ann, Object.assign({ t: 'answer', id: r.host.last('room').room.question.id }, answer));
      for (const ws of [bo, proj, watch]) {
        assert.deepEqual(leaked(ws), [], 'sent before answering');
        assert.equal(sum(ws).total, 1, 'how many have answered is still told');
      }
      for (const ws of [r.host, ann, annStage]) assert.ok(sum(ws)[field], 'allowed');
      const again = await r.join('Bo', 'panel');
      assert.deepEqual(leaked(again), [], 'nor on coming back');
      assert.ok(sum(await r.join('Ann', 'panel'))[field], 'someone who answered has it on coming back');
      await r.say(bo, Object.assign({ t: 'answer', id: r.host.last('room').room.question.id }, answer));
      assert.ok(sum(bo)[field], 'sent once Bo has answered');
      await r.say(r.host, { t: 'reveal', on: true });
      for (const ws of [proj, watch]) assert.ok(sum(ws)[field], 'everyone once revealed');
    });
  }
  test('an unrevealed question sends no results to anyone but the leader, ' + where, async () => {
    for (const [q, answer] of [[CHOICE, { choice: 2 }], [{ kind: 'words', prompt: 'One word?' }, { body: 'zebra' }]]) {
      const r = await room(inperson);
      const ann = await r.join('Ann', 'panel'), bo = await r.join('Bo', 'panel');
      await r.ask(q);
      await r.say(ann, Object.assign({ t: 'answer', id: r.host.last('room').room.question.id }, answer));
      assert.deepEqual(leaked(ann), []); assert.deepEqual(leaked(bo), []);
      assert.equal(leaked(r.host).length > 0, true);
    }
  });
}

test('taking every pick off is no answer, so it brings no results', async () => {
  const r = await room(false);
  const ann = await r.join('Ann', 'panel');
  await r.ask({ kind: 'multi', prompt: 'Any?', choices: ['a', 'b'], seeAfter: true });
  await r.say(ann, { t: 'answer', id: r.host.last('room').room.question.id, picks: [] });
  assert.deepEqual(leaked(ann), []);
});

test('a second device that leads a room in person has the results', async () => {
  const r = await room(true);
  const second = await r.join('Second', 'panel', { key: r.key }), ann = await r.join('Ann', 'panel');
  await r.ask(CHOICE);
  await r.say(ann, { t: 'answer', id: r.host.last('room').room.question.id, choice: 1 });
  assert.deepEqual(sum(second).counts, [1, 0]);
});

test('a stage draws no empty results for someone whose answer is in but whose counts have not arrived', () => {
  const q = { id: 'q1', kind: 'choice', prompt: 'Which?', choices: ['a', 'b'], reveal: false, open: true, seeAfter: true };
  const v = R.toView({ on: true, host: 'h', show: 'question', at: 0, shown: 0, notes: [], people: [], question: q, summary: { total: 3 } }, { addon: A, you: 'p', mine: { choice: 1 } });
  assert.equal(v.count, null);
});
