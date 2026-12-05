// A bare Meet link pasted into the open room's paste box was rejected, so the
// panel asked Google for calls again (filming the breakout demo, December 4, 2026).
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { meetOk } from '../rooms/room-logic.js';
const P = createRequire(import.meta.url)('../../assets/session-plan.js');

const A = 'https://meet.google.com/abc-defg-hij';
const BARE = ['meet.google.com/abc-defg-hij', '  meet.google.com/abc-defg-hij  ', 'www.meet.google.com/abc-defg-hij', 'https://www.meet.google.com/abc-defg-hij', 'meet.google.com/abc-defg-hij?authuser=0'];

test('the paste box takes a bare Meet link and reads it as https://meet.google.com/…', () => {
  assert.deepEqual(P.meetLinks('meet.google.com/abc-defg-hij'), [A]);
  assert.deepEqual(P.meetLinks('  meet.google.com/abc-defg-hij\n www.meet.google.com/klm-nopq-rst  '), [A, 'https://meet.google.com/klm-nopq-rst']);
  BARE.forEach((u) => assert.deepEqual(P.meetLinks([u]), [A], u));
  assert.deepEqual(P.meetLinks(['http://meet.google.com/abc-defg-hij', 'meet.google.com.evil.example/abc-defg-hij', 'evilmeet.google.com/abc-defg-hij', 'meet.google.com/abc-defg-hijk']), []);
});

test('a planned In groups part keeps a bare Meet link as a full one', () => {
  const [g] = P.clean([{ kind: 'groups', title: 'Pairs', minutes: 10, links: ['meet.google.com/abc-defg-hij', ' www.meet.google.com/abc-defg-hij '] }]);
  assert.deepEqual(g.links, [A]);
});

test('the relay takes a bare Meet link the same way (deploy the rooms Worker first)', () => {
  BARE.forEach((u) => assert.equal(meetOk(u), A, u));
  assert.equal(meetOk('http://meet.google.com/abc-defg-hij'), null);
  assert.equal(meetOk('meet.google.com.evil.example/abc-defg-hij'), null);
  assert.equal(meetOk('xmeet.google.com/abc-defg-hij'), null);
});
