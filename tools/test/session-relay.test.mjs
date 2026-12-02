import { test } from 'node:test';
import assert from 'node:assert/strict';
import { relayable, roster, admit, offered, brake, LIMITS, FILE } from '../session-relay/relay-logic.js';

test('only known messages pass, and edits only as sealed boxes', () => {
  assert.deepEqual(relayable('{"t":"edit","box":"abc","extra":1}'), { t: 'edit', box: 'abc' });
  assert.equal(relayable('{"t":"edit","value":"plain words"}'), null);
  assert.equal(relayable('{"t":"hello","token":"x"}'), null);
  assert.equal(relayable('not json'), null);
  assert.equal(relayable('x'.repeat(LIMITS.bytes + 1)), null);
  assert.deepEqual(relayable('{"t":"where","part":"p123"}'), { t: 'where', part: 'p123' });
  assert.equal(relayable('{"t":"where","part":' + JSON.stringify('x'.repeat(41)) + '}'), null);
});

test('the first to arrive keeps the file; people not yet admitted are not listed', () => {
  const list = roster([
    { id: 'b', name: 'Bea', ok: true, at: 20 },
    { id: 'a', name: 'Ana', ok: true, at: 10, part: 'p1' },
    { id: 'c', name: '', ok: false, at: 5 }
  ]);
  assert.deepEqual(list.map(p => [p.name, p.keeper, p.part]), [['Ana', true, 'p1'], ['Bea', false, null]]);
});

test('Drive decides who may edit', () => {
  assert.equal(admit(null, null).ok, false);
  assert.equal(admit({ capabilities: { canEdit: false } }, null).ok, false);
  assert.deepEqual(admit({ capabilities: { canEdit: true } }, { user: { displayName: 'Ana' } }), { ok: true, name: 'Ana' });
});

test('file ids look like Drive ids', () => {
  assert.ok(FILE.test('1HbzQMb2Snd_AjDgxNdL7w3shOYLAwD1C'));
  assert.ok(!FILE.test('../etc'));
});

test('the token comes only as the subprotocol after hs1', () => {
  assert.equal(offered('hs1, ya29.a0AfB_byC-abcdefghijklmnop'), 'ya29.a0AfB_byC-abcdefghijklmnop');
  assert.equal(offered('ya29.a0AfB_byC-abcdefghijklmnop'), null);
  assert.equal(offered('hs1'), null);
  assert.equal(offered('hs1, bad token with spaces'), null);
});

test('a connection sending faster than the brake allows is stopped; a slow one never is', () => {
  const fast = {}; let stopped = false;
  for (let i = 0; i <= LIMITS.burst; i++) stopped = brake(fast, 1000 + i);
  assert.equal(stopped, true);
  const slow = {}; let ever = false;
  for (let i = 0; i < 500; i++) ever = ever || brake(slow, i * 200);
  assert.equal(ever, false);
});

test('someone not heard from in two and a half minutes is not here, and cannot be the keeper', () => {
  const now = 1000000;
  const list = roster([
    { id: 'ghost', name: 'Old tab', ok: true, at: 1, seen: now - LIMITS.staleMs - 1 },
    { id: 'b', name: 'Bea', ok: true, at: 5, seen: now - 1000 }
  ], now);
  assert.deepEqual(list.map(p => [p.id, p.keeper]), [['b', true]]);
  assert.deepEqual(relayable('{"t":"beat"}'), { t: 'beat' });
});
