import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const A = require('../../assets/addon-lib.js');
const B = require('../../assets/board-lib.js');

// Each part its own board (Ben, December 5, 2026; ADDON-DESIGN.md, Board
// templates, rule 5).
const P1 = '11111111-1111-4111-8111-111111111111', P2 = '22222222-2222-4222-8222-222222222222', G = '33333333-3333-4333-8333-333333333333';

test('every On the board part carries its own id to its board, with or without a setting', () => {
  assert.equal(A.boardPart({ own: true, id: P1, kind: 'design', config: {} }, null), P1);
  assert.equal(A.boardPart({ own: true, id: P2, kind: 'design', config: { board: { shape: 'columns' } } }, null), P2);
  assert.equal(A.boardPart({ own: true, id: P1, kind: 'design' }, G), P1, 'a room’s board in a design part lays its template');
  const cohort = { slug: 'demo' }, session = { number: 2 };
  const one = A.boardLinks(cohort, session, null, null, A.boardPart({ own: true, id: P1, kind: 'design', config: {} }, null));
  const two = A.boardLinks(cohort, session, null, null, A.boardPart({ own: true, id: P2, kind: 'design', config: {} }, null));
  assert.notEqual(one.stage, two.stage, 'two board parts put two boards on the stage');
});

test('an In groups part carries its id only to a room’s board with a setting, and other parts carry none', () => {
  assert.equal(A.boardPart({ own: true, id: P1, kind: 'rooms', config: { board: { shape: 'map' } } }, G), P1);
  assert.equal(A.boardPart({ own: true, id: P1, kind: 'rooms', config: { board: { shape: 'map' } } }, null), null);
  assert.equal(A.boardPart({ own: true, id: P1, kind: 'rooms', config: {} }, G), null);
  assert.equal(A.boardPart({ own: true, id: P1, kind: 'talk', config: {} }, null), null);
  assert.equal(A.boardPart({ own: false, key: 'x', kind: 'design', config: {} }, null), null, 'a method part has no row to key a board by');
  assert.equal(A.boardPart(null, null), null);
});

test('the session page lists each part’s board by name in plan order, then the session’s own, and leaves out boards nothing was saved on', () => {
  const scenes = [{ id: P2, title: 'Second board', position: 4 }, { id: P1, title: 'First board', position: 1 }];
  const t0 = '2026-12-09T10:00:00+00:00', t1 = '2026-12-09T10:05:00+00:00';
  const boards = [
    { id: 'a', part_key: null, group_id: null, created_at: t0, updated_at: t1 },
    { id: 'b', part_key: P2, group_id: null, created_at: t0, updated_at: t1 },
    { id: 'c', part_key: P1, group_id: null, created_at: t0, updated_at: t1 },
    { id: 'd', part_key: null, group_id: G, created_at: t0, updated_at: t1 },
    { id: 'e', part_key: '44444444-4444-4444-8444-444444444444', group_id: null, created_at: t0, updated_at: t1 }
  ];
  assert.deepEqual(B.partBoards(boards, scenes), [
    { part: P1, name: 'First board' }, { part: P2, name: 'Second board' }, { part: null, name: 'The session’s board' }
  ]);
  assert.deepEqual(B.partBoards([{ id: 'x', part_key: P1, group_id: null, created_at: t0, updated_at: t0 }], scenes), []);
  assert.deepEqual(B.partBoards(null, null), []);
});
