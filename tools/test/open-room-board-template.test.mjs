// An open room's breakout rooms take their In groups part's board template
// (ADDON-DESIGN.md, Board templates, rules 3, 5, and 7): the launch carries
// the part's setting through the relay to every room, and a room's first
// Put our board on the stage lays it, only on a drawing nothing was ever on.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { apply, blank, breakoutView, breakoutBoard } from '../rooms/room-logic.js';
const require = createRequire(import.meta.url);
const BT = require('../../assets/board-templates-lib.js');
globalThis.BoardTemplates = BT;
const P = require('../../assets/session-plan.js');
const read = (p) => readFileSync(new URL('../../' + p, import.meta.url), 'utf8');

const L1 = 'https://meet.google.com/abc-defg-hij', L2 = 'https://meet.google.com/klm-nopq-rst';
const H = { pid: 'h', name: 'Ben', isHere: () => true };
const present = [{ id: 'h', name: 'Ben' }, { id: 'a', name: 'Ana' }, { id: 'b', name: 'Bo' }];
const columns = { shape: 'columns', labels: ['Keep', 'Change'] };

test('a file’s In groups part keeps its board setting, and a cohort’s breakout part brings its own', () => {
  const [g] = P.session('S', [{ kind: 'groups', title: 'Pairs', minutes: 8, prompt: 'Sort the ideas', board: columns }]).parts;
  assert.deepEqual(g.board, { shape: 'columns', labels: ['Keep', 'Change'] });
  const [none] = P.session('S', [{ kind: 'groups', title: 'Pairs', minutes: 8, board: { shape: 'nothing' } }]).parts;
  assert.equal(none.board, undefined, 'a setting that is not a shape is dropped');
  const parts = P.fromScenes([{ id: 's1', kind: 'rooms', title: 'Pairs', minutes: 8, config: { prompt: 'Sort the ideas', board: columns } }], {}, []);
  assert.deepEqual(parts.find((p) => p.kind === 'groups').board, columns);
});

test('the launch’s board is the part’s, headed by its own heading or else by what the rooms are for', () => {
  assert.deepEqual(P.launchBoard({ kind: 'groups', prompt: 'Sort the ideas', board: columns }), Object.assign({}, columns, { prompt: 'Sort the ideas' }));
  assert.equal(P.launchBoard({ kind: 'groups', prompt: 'Sort the ideas', board: Object.assign({}, columns, { prompt: 'Two piles' }) }).prompt, 'Two piles');
  assert.equal(P.launchBoard({ kind: 'groups', prompt: 'Sort the ideas' }), null, 'a blank board lays nothing');
  assert.equal(P.launchBoard(null), null);
});

test('the relay keeps the launch’s board, cleaned, and gives it to each room’s panels', () => {
  assert.deepEqual(breakoutBoard({ shape: 'timeline', labels: ['Then', 'Now', 'x', 'y', 'z'], marks: 40, prompt: 'When?', extra: 'no' }), { shape: 'timeline', labels: ['Then', 'Now'], marks: 5, prompt: 'When?' });
  assert.equal(breakoutBoard({ shape: 'blank' }), null);
  assert.equal(breakoutBoard({ shape: '<script>' }), null);
  assert.equal(breakoutBoard('columns'), null);
  assert.equal(breakoutBoard({ shape: 'map', labels: ['a'.repeat(200)] }).labels[0].length, 60);
  const r = blank();
  apply(r, H, { t: 'start', title: 'Hello' }, 1);
  apply(r, { ...H, present }, { t: 'groups', links: [L1, L2], minutes: 10, board: Object.assign({ prompt: 'Sort the ideas' }, columns) }, 1000, { shuffle: (x) => x });
  assert.deepEqual(breakoutView(r, 'abc-defg-hij', 'a', 2000).board, { shape: 'columns', labels: ['Keep', 'Change'], prompt: 'Sort the ideas' });
  assert.deepEqual(breakoutView(r, 'klm-nopq-rst', 'b', 2000).board, breakoutView(r, 'abc-defg-hij', 'a', 2000).board);
  const plain = blank();
  apply(plain, H, { t: 'start' }, 1);
  apply(plain, { ...H, present }, { t: 'groups', links: [L1, L2], minutes: 10 }, 1000, { shuffle: (x) => x });
  assert.equal(breakoutView(plain, 'abc-defg-hij', 'a', 2000).board, null, 'the Breakout rooms tool launches onto blank boards');
});

test('a room lays its template once, on a drawing nothing was ever on, headed by its own prompt when the part has none', () => {
  const laid = P.layMessages({ shape: 'columns', labels: ['Keep', 'Change'] }, 'Agree on one price');
  assert.equal(laid.length, 1);
  assert.equal(laid[0].t, 'lay');
  assert.ok(laid[0].elements.every((e) => /^tpl-/.test(e.id)));
  assert.ok(laid[0].elements.some((e) => e.text === 'Agree on one price'), 'the room’s prompt heads it');
  assert.ok(P.layMessages(Object.assign({ prompt: 'Two piles' }, columns), 'Agree').at(0).elements.some((e) => e.text === 'Two piles'));
  assert.deepEqual(P.layMessages(null, 'x'), []);

  const call = blank();
  const guest = { pid: 'g1', name: 'Ana', isHere: () => true };
  const did = apply(call, guest, laid[0], 5000, { linked: true });
  assert.equal(call.show, 'draw', 'the board is up');
  assert.equal(did.strokes.length, laid[0].elements.length);
  assert.equal(Object.keys(call.drawing).length, laid[0].elements.length);
  const again = apply(call, { pid: 'g2', name: 'Bo', isHere: () => true }, laid[0], 6000, { linked: true });
  assert.equal(again.strokes, undefined, 'a second press lays nothing more');
  assert.equal(Object.keys(call.drawing).length, laid[0].elements.length);
});

test('a lay never draws over anything, takes only template pieces, and only in a linked room call or from the host', () => {
  const laid = P.layMessages(columns, 'x')[0];
  const drawn = blank();
  apply(drawn, { pid: 'g1', isHere: () => true }, { t: 'draw' }, 1, { linked: true });
  apply(drawn, { pid: 'g1', isHere: () => true }, { t: 'strokes', elements: [{ id: 'note1', version: 2, versionNonce: 1, isDeleted: true }] }, 2, { linked: true });
  apply(drawn, { pid: 'g1', isHere: () => true }, laid, 3, { linked: true });
  assert.deepEqual(Object.keys(drawn.drawing), ['note1'], 'something erased still counts');
  const mixed = blank();
  const r = apply(mixed, { pid: 'g1', isHere: () => true }, { t: 'lay', elements: [{ id: 'mine', version: 1, versionNonce: 1 }] }, 1, { linked: true });
  assert.ok(r.error, 'not a template piece');
  assert.deepEqual(mixed.drawing, {});
  const unlinked = blank();
  assert.ok(apply(unlinked, { pid: 'g1', isHere: () => true }, laid, 1, {}).error, 'an unlinked call with no session refuses');
});

test('the open room sends the part’s board with a planned launch, and a room’s first press lays it', () => {
  const src = read('assets/open-room.js');
  assert.match(src, /board: window\.SessionPlan\.launchBoard\(gp\)/, 'a planned launch carries the part’s board');
  // The launch's board, or a board the room was sent (Sending content into the rooms).
  assert.match(src, /shape = sent && sent\.kind === 'board' \? sent\.board : bview && bview\.board/, 'a sent board takes the launch board’s place');
  assert.match(src, /window\.SessionPlan\.layMessages\(shape, bview\.prompt\)/, 'Put our board on the stage lays it');
});
