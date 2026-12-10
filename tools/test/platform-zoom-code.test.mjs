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

test('a Zoom breakout room makes its own Meet-shaped code starting with zz', () => {
  const a = P.zoomBreakoutCode('8F3A2C1E-1111-2222-3333-444455556666');
  assert.match(a, CODE);
  assert.equal(a.slice(0, 2), 'zz');
  assert.equal(a, P.zoomBreakoutCode('8F3A2C1E-1111-2222-3333-444455556666'));
  assert.notEqual(a, P.zoomBreakoutCode('8F3A2C1E-1111-2222-3333-444455556667'));
  assert.equal(P.zoomBreakoutCode(''), null);
});
test('a breakout code never equals a meeting code for real meeting numbers', () => {
  for (const id of ['74926846903', '73652666613', '74973700044', '99999999999', '123456789']) {
    assert.notEqual(P.zoomCode(id).slice(0, 2), 'zz');
  }
});

test('a Zoom meeting UUID makes a Meet-shaped code starting with zy, apart from rooms and numbers', () => {
  const m = P.zoomMeetingCode('d4nTca8OQniPmEzdPpaZDw==');
  assert.match(m, CODE);
  assert.equal(m.slice(0, 2), 'zy');
  assert.equal(m, P.zoomMeetingCode(' d4nTca8OQniPmEzdPpaZDw== '));
  assert.notEqual(m, P.zoomMeetingCode('d4nTca8OQniPmEzdPpaZDx=='));
  assert.notEqual(m, P.zoomBreakoutCode('d4nTca8OQniPmEzdPpaZDw=='));
  assert.equal(P.zoomMeetingCode(null), null);
  for (const id of ['74926846903', '99999999999', '123456789']) assert.notEqual(P.zoomCode(id).slice(0, 2), 'zy');
});
