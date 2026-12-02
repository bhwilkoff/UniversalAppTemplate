import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const M = createRequire(import.meta.url)('../../assets/session-merge.js');

const card = (id, body, title = 'Card') => ({ id, kind: 'card', title, body });
const s = (title, parts) => ({ kind: 'human-shaped-session', version: 1, title, parts });

test('changes to different parts are both kept, with no clash', () => {
  const base = s('A', [card('a', 'one'), card('b', 'two')]);
  const mine = s('A', [card('a', 'ONE'), card('b', 'two')]);
  const theirs = s('A', [card('a', 'one'), card('b', 'TWO')]);
  const r = M.merge(base, mine, theirs);
  assert.deepEqual(r.session.parts.map(p => p.body), ['ONE', 'TWO']);
  assert.deepEqual(r.both, []);
});

test('different fields of one part merge; the same field keeps mine and is named', () => {
  const base = s('A', [card('a', 'one', 'Pair')]);
  const mine = s('A', [card('a', 'mine', 'Pair')]);
  const theirs = s('A', [card('a', 'theirs', 'Pair up')]);
  const r = M.merge(base, mine, theirs);
  assert.equal(r.session.parts[0].body, 'mine');
  assert.equal(r.session.parts[0].title, 'Pair up');
  assert.deepEqual(r.both, ['Pair']);
});

test('a part they added stays where they put it; a part I added stays too', () => {
  const base = s('A', [card('a', '1'), card('c', '3')]);
  const mine = s('A', [card('a', '1'), card('c', '3'), card('d', '4')]);
  const theirs = s('A', [card('a', '1'), card('b', '2'), card('c', '3')]);
  const r = M.merge(base, mine, theirs);
  assert.deepEqual(r.session.parts.map(p => p.id), ['a', 'b', 'c', 'd']);
});

test('a part one side removed goes, unless the other side changed it', () => {
  const base = s('A', [card('a', '1'), card('b', '2')]);
  const gone = M.merge(base, s('A', [card('a', '1')]), s('A', [card('a', '1'), card('b', '2')]));
  assert.deepEqual(gone.session.parts.map(p => p.id), ['a']);
  const kept = M.merge(base, s('A', [card('a', '1')]), s('A', [card('a', '1'), card('b', 'changed')]));
  assert.deepEqual(kept.session.parts.map(p => p.id), ['a', 'b']);
  assert.deepEqual(kept.both, ['Card']);
});

test('their reorder is kept when I only edited words', () => {
  const base = s('A', [card('a', '1'), card('b', '2'), card('c', '3')]);
  const mine = s('A', [card('a', 'one'), card('b', '2'), card('c', '3')]);
  const theirs = s('A', [card('c', '3'), card('a', '1'), card('b', '2')]);
  const r = M.merge(base, mine, theirs);
  assert.deepEqual(r.session.parts.map(p => p.id), ['c', 'a', 'b']);
  assert.equal(r.session.parts[1].body, 'one');
});

test('the name: whoever changed it wins', () => {
  const base = s('A', []);
  assert.equal(M.merge(base, s('A', []), s('B', [])).session.title, 'B');
  assert.equal(M.merge(base, s('C', []), s('A', [])).session.title, 'C');
  assert.deepEqual(M.merge(base, s('C', []), s('B', [])).both, ['the name']);
});

test('ids gives each part a unique id and keeps existing ones', () => {
  const out = M.ids([{ kind: 'card' }, { id: 'x', kind: 'card' }, { id: 'x', kind: 'card' }]);
  assert.equal(out[1].id, 'x');
  assert.ok(out[0].id && out[2].id && out[2].id !== 'x' && out[0].id !== out[2].id);
});
