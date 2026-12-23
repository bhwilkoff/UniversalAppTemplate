import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const R = createRequire(import.meta.url)('../../assets/record-lib.js');

test('once a piece will not write, it and every later one are held, and the leader hears once', async () => {
  const written = [], kept = [], heard = [];
  let full = false;
  const k = R.pieceKeeper(async (d) => { if (full) throw new Error('full'); written.push(d); }, (d) => kept.push(d), (e) => heard.push(e.message));
  k.add('one'); await k.queue;
  full = true; k.add('two'); await k.queue;
  full = false; k.add('three'); await k.queue;
  assert.deepEqual(written, ['one']);
  assert.deepEqual(k.held, ['two', 'three']);
  assert.deepEqual(kept, ['one', 'two', 'three']);
  assert.deepEqual(heard, ['full']);
});

test('the note after one piece is written before the next piece begins', async () => {
  const order = [];
  const slow = (x) => new Promise((r) => setTimeout(() => { order.push(x); r(); }, x.startsWith('note') ? 5 : 0));
  const k = R.pieceKeeper((d) => slow('piece ' + d), (d) => slow('note ' + d), () => {});
  k.add('1'); k.add('2'); await k.queue;
  assert.deepEqual(order, ['piece 1', 'note 1', 'piece 2', 'note 2']);
});
