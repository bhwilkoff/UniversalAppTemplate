// Each builder's slice of the time (ADDON-DESIGN.md; Ben chose "Time per
// part, demos by attendance", December 9, 2026): the part's minutes shared
// by the builders who are here, fixed for each when they come up.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const A = createRequire(import.meta.url)('../../assets/addon-lib.js');
const read = (p) => readFileSync(new URL('../../' + p, import.meta.url), 'utf8');

const here = (id, o) => Object.assign({ id, here: true, queued: true }, o);

test('five builders get six minutes each, and three get ten', () => {
  const five = A.showSlices({ minutes: 30, people: ['a', 'b', 'c', 'd', 'e'].map((x) => here(x)) });
  assert.equal(five.each, 6);
  assert.deepEqual(five.waiting, ['a', 'b', 'c', 'd', 'e']);
  assert.equal(A.showSlices({ minutes: 30, people: ['a', 'b', 'c'].map((x) => here(x)) }).each, 10);
  assert.equal(A.sliceWords(five), '6 min each');
});

test('only people present who are in the queue or have an app share it', () => {
  const s = A.showSlices({ minutes: 30, people: [
    here('a'), here('b', { queued: false, app: 'https://b.example/' }),
    here('c', { queued: false }), here('d', { here: false })
  ] });
  assert.deepEqual(s.waiting, ['a', 'b']);
  assert.equal(s.each, 15);
});

test('slices round down to whole minutes, and never under two', () => {
  const people = (n) => Array.from({ length: n }, (_, i) => here('p' + i));
  assert.equal(A.showSlices({ minutes: 30, people: people(4) }).each, 7);
  assert.equal(A.showSlices({ minutes: 30, people: people(7) }).each, 4);
  assert.equal(A.showSlices({ minutes: 30, people: people(20) }).each, 2);
  assert.equal(A.showSlices({ minutes: 30, people: [] }).each, null);
  assert.equal(A.showSlices({ minutes: 0, people: people(3) }), null);
  assert.equal(A.sliceWords(null), '');
});

test('a late arrival changes the slices only for people who have not shown', () => {
  const given = { a: 6, b: 6 };
  const people = ['a', 'b', 'c', 'd', 'e', 'f'].map((x) => here(x));
  const s = A.showSlices({ minutes: 30, people, given });
  assert.equal(s.of.a, 6);
  assert.equal(s.of.b, 6);
  assert.deepEqual(s.waiting, ['c', 'd', 'e', 'f']);
  assert.equal(s.each, 4, '18 minutes left for four');
  const gone = A.showSlices({ minutes: 30, people: people.slice(2), given });
  assert.equal(gone.of.a, 6, 'a slice given stays, even after they leave');
});

test('bringing a builder up starts their own clock, and both panels use it', () => {
  assert.deepEqual(A.turnClock('Ana', 6), { t: 'clock', seconds: 360, label: 'Ana' });
  assert.equal(A.turnClock('Ana', null), null);
  assert.match(read('assets/addon.js'), /A\.showSlices\(/);
  assert.match(read('assets/addon.js'), /A\.turnClock\(/);
  assert.match(read('assets/open-room.js'), /A\.showSlices\(/);
  assert.match(read('assets/open-room.js'), /A\.turnClock\(/);
});
