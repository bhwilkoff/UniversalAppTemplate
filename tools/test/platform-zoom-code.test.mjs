// Z9, December 10, 2026: a Zoom meeting's number becomes a room code in the
// Meet code's shape, so the room page, the stage, and the rooms Worker all
// take it unchanged (research/zoom/Z6-what-it-takes.md).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
const P = createRequire(import.meta.url)('../../assets/platform.js');
const CODE = /^[a-z]{3}-[a-z]{4}-[a-z]{3}$/;

test('a Zoom meeting number makes a Meet-shaped code starting with z', () => {
  const c = P.zoomCode('74926846903');
  assert.match(c, CODE);
  assert.equal(c[0], 'z');
});
test('the same meeting always makes the same code, and different meetings differ', () => {
  assert.equal(P.zoomCode('74926846903'), P.zoomCode(74926846903));
  assert.equal(P.zoomCode('749 2684 6903'), P.zoomCode('74926846903'));
  assert.notEqual(P.zoomCode('74926846903'), P.zoomCode('74926846904'));
});
test('nothing, letters, or a number too long makes no code', () => {
  assert.equal(P.zoomCode(''), null);
  assert.equal(P.zoomCode(null), null);
  assert.equal(P.zoomCode('abc'), null);
  assert.equal(P.zoomCode('99999999999999'), null);
});
test('the rooms Worker and the room page accept the code', () => {
  const worker = readFileSync(new URL('../rooms/worker.js', import.meta.url), 'utf8');
  const rx = new RegExp(/const CODE = \/(.+?)\/;/.exec(worker)[1]);
  assert.ok(rx.test(P.zoomCode('74926846903')));
});
