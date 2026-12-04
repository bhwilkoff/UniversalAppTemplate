// The learner's panel is the class in order, one thing open at a time
// (ADDON-DESIGN.md, December 4, 2026).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const lib = createRequire(import.meta.url)('../../assets/addon-lib.js');
const read = (p) => readFileSync(new URL('../../' + p, import.meta.url), 'utf8');
const at = (order, k) => order.indexOf(k);

test('the footer is always last, and nothing sits under it', () => {
  for (const s of [{}, { begun: true }, { begun: true, work: 'lead' }, { work: 'folded' }]) {
    const o = lib.learnerOrder(s);
    assert.equal(o[o.length - 1], 'foot');
    assert.equal(new Set(o).size, o.length, 'each section once');
  }
});

test('the class’s order: the room before the question, the question before what the stage says, Ask your leader after the part', () => {
  const o = lib.learnerOrder({ begun: true, work: 'folded' });
  assert.ok(at(o, 'where') < at(o, 'questions'));
  assert.ok(at(o, 'questions') < at(o, 'card'));
  assert.ok(at(o, 'slots') < at(o, 'work'));
  assert.ok(at(o, 'work') < at(o, 'ask'));
  assert.ok(at(o, 'ask') < at(o, 'name'), 'a name, mid-session, is a rare job near the foot');
});

test('Show your work leads on its part, and folds below the part otherwise', () => {
  const lead = lib.learnerOrder({ begun: true, work: 'lead' });
  assert.ok(at(lead, 'work') < at(lead, 'card'));
  assert.ok(at(lead, 'questions') < at(lead, 'work'), 'an open question still comes first');
  const folded = lib.learnerOrder({ begun: true, work: 'folded' });
  assert.ok(at(folded, 'work') > at(folded, 'mini-stage'));
});

test('before the session the name box comes near the top', () => {
  const o = lib.learnerOrder({ begun: false, work: 'folded' });
  assert.ok(at(o, 'name') < at(o, 'what'));
});

test('Show your work: lead on its part, while waiting, or while shown; folded unless opened', () => {
  assert.equal(lib.learnerWork({ presenter: true }), 'lead');
  assert.equal(lib.learnerWork({ queued: true }), 'lead');
  assert.equal(lib.learnerWork({ onStage: true }), 'lead');
  assert.equal(lib.learnerWork({}), 'folded');
  assert.equal(lib.learnerWork({ opened: true }), 'open');
});

test('a name is a box before the session, one line during it, and nothing once set in a cohort', () => {
  assert.equal(lib.nameAsk({ name: '', begun: false }).kind, 'form');
  const p = lib.nameAsk({ name: '', login: 'adal', begun: true });
  assert.equal(p.kind, 'prompt');
  assert.equal(p.text, 'The class sees you as adal.');
  assert.equal(p.button, 'Add your name');
  assert.equal(lib.nameAsk({ name: '', begun: true, group: 'room' }).text, 'The room sees no name for you.');
  assert.equal(lib.nameAsk({ name: '', begun: true, opened: true }).kind, 'form');
  assert.equal(lib.nameAsk({ name: 'Ada', begun: true }).kind, 'none');
  assert.deepEqual(lib.nameAsk({ name: 'Ada', changeHere: true }), { kind: 'line', text: 'Ada', button: 'Change' });
  assert.equal(lib.nameAsk({ name: 'Ada', changeHere: true, opened: true }).kind, 'form');
});

test('Ask your leader shows what is waiting and what was answered in this part, never a room’s help', () => {
  const since = '2026-12-04T10:00:00Z';
  const rows = [
    { id: 'old', user_id: 'me', kind: 'other', state: 'done', created_at: '2026-12-04T09:50:00Z' },
    { id: 'help', user_id: 'me', kind: 'help', state: 'done', created_at: '2026-12-04T10:01:00Z' },
    { id: 'helpw', user_id: 'me', kind: 'help', state: 'waiting', created_at: '2026-12-04T10:01:00Z' },
    { id: 'wait', user_id: 'me', kind: 'other', state: 'waiting', created_at: '2026-12-04T09:40:00Z' },
    { id: 'now', user_id: 'me', kind: 'other', state: 'done', created_at: '2026-12-04T10:02:00Z' },
    { id: 'theirs', user_id: 'you', kind: 'other', state: 'waiting', created_at: '2026-12-04T10:03:00Z' }
  ];
  assert.deepEqual(lib.myAsks(rows, 'me', since).map((r) => r.id), ['now', 'wait']);
  assert.deepEqual(lib.myAsks(rows, 'me', null).map((r) => r.id), ['wait'], 'before a part, only what waits');
});

test('the cohort panel places a learner’s sections by learnerOrder, and never fills Save or Send', () => {
  const src = read('assets/addon.js');
  assert.match(src, /A\.learnerOrder\(/);
  assert.match(src, /A\.learnerWork\(/);
  assert.match(src, /A\.nameAsk\(/);
  assert.match(src, /A\.myAsks\(/);
  assert.doesNotMatch(src, /button\('Send', 'btn-primary/);
  assert.doesNotMatch(src, /el\('button', 'btn-primary small', 'Send'\)/);
  assert.doesNotMatch(src, /You asked your leader to come to/);
});

test('an open room’s guest view uses the same name and Show your work decisions', () => {
  const src = read('assets/open-room.js');
  assert.match(src, /A\.nameAsk\(/);
});
