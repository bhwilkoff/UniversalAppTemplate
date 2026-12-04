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

test('runs merge by id: the later updatedAt wins, and a run on one side is kept', () => {
  const r = (id, updatedAt) => ({ id, updatedAt });
  const base = s('A', []);
  const mine = Object.assign(s('A', []), { runs: [r('x', '2026-12-04T10:00:00Z'), r('m', '2026-12-04T09:00:00Z')] });
  const theirs = Object.assign(s('A', []), { runs: [r('x', '2026-12-04T10:01:00Z'), r('t', '2026-12-04T09:30:00Z')], other: 1 });
  const out = M.merge(base, mine, theirs).session;
  assert.deepEqual(out.runs, [r('x', '2026-12-04T10:01:00Z'), r('m', '2026-12-04T09:00:00Z'), r('t', '2026-12-04T09:30:00Z')]);
  assert.equal(out.other, 1);
  assert.deepEqual(M.extra(theirs), { runs: theirs.runs, other: 1 });
  assert.equal(M.samePlan(mine, theirs), true);
  assert.equal(M.samePlan(mine, s('B', [])), false);
});

test('the rooms Worker gets the plan alone, never the runs', async () => {
  const src = (await import('node:fs')).readFileSync(new URL('../../assets/plan.js', import.meta.url), 'utf8');
  assert.match(src, /session: Merge\.planOf\(whole\(\)\)/);
  const M = globalThis.SessionMerge || (await import('node:module')).createRequire(import.meta.url)('../../assets/session-merge.js');
  const out = M.planOf({ kind: 'k', version: 1, title: 't', length: 60, about: '', parts: [], runs: [{ id: 'r1' }] });
  assert.equal(out.runs, undefined);
  assert.equal(out.title, 't');
});

// Real check, December 4, 2026: a co-writer set What to do before; a tab
// holding the old copy changed only a part's title and erased it, with no
// "saved too". The session's about and length merge field by field too.
const about = (o = {}) => ({ outcomes: [], before: '', notes: '', ...o });

test('their about and length are kept when I changed only a part', () => {
  const base = { ...s('A', [card('a', '1', 'Open')]), length: 60, about: about() };
  const mine = { ...s('A', [card('a', '1', 'Opening')]), length: 60, about: about() };
  const theirs = { ...s('A', [card('a', '1', 'Open')]), length: 45, about: about({ before: 'race A' }) };
  const r = M.merge(base, mine, theirs);
  assert.equal(r.session.about.before, 'race A');
  assert.equal(r.session.length, 45);
  assert.equal(r.session.parts[0].title, 'Opening');
  assert.deepEqual(r.both, []);
});

test('the about fields and length: whoever changed it wins; both changing one is named', () => {
  const base = { ...s('A', []), length: 60, about: about() };
  const r = M.merge(base, { ...base, length: 90, about: about({ before: 'mine', notes: 'n' }) }, { ...base, length: 45, about: about({ before: 'theirs', outcomes: ['o'] }) });
  assert.deepEqual(r.session.about, { outcomes: ['o'], before: 'mine', notes: 'n' });
  assert.equal(r.session.length, 90);
  assert.deepEqual(r.both, ['the length', 'what to do before']);
  // A base from before the session had an about counts as an empty one.
  const old = M.merge(s('A', []), { ...s('A', []), about: about() }, { ...s('A', []), about: about({ before: 'race A' }) });
  assert.equal(old.session.about.before, 'race A');
  assert.deepEqual(old.both, []);
});
