// A board for each table group in a room in person (research/inroom, "Table
// groups"): a member of one group reads and writes only that group's board,
// the projector is sent the one board the leader chose, the caps hold, a Meet
// or Zoom room refuses and is sent nothing new, and no name reaches a phone
// or the projector. The rooms Worker runs in node as it does in production.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { roomsWorker, keyPair, SESSION } from './fixtures/rooms-worker-harness.mjs';
import { apply, blank, publicRoom, LIMITS } from '../rooms/room-logic.js';
const require = createRequire(import.meta.url);
const GB = require('../../assets/group-board-lib.js');
const RT = require('../../assets/room-tables-lib.js');
const read = (p) => readFileSync(new URL('../../' + p, import.meta.url), 'utf8');

const W = await roomsWorker();
after(() => W.stop());
let n = 0;
const nextCode = () => { const c = 'rgb-' + String.fromCharCode(97 + (n % 26)) + String.fromCharCode(97 + (Math.floor(n / 26) % 26)) + 'cd-xyz'; n++; return c; };
const secret = (s) => s.padEnd(20, 'x');
const pidOf = (ws) => ws.deserializeAttachment().pid;
const NAMES = ['Ana', 'Ben', 'Cy', 'Dee', 'Eli', 'Fay'];

async function room(names, plain) {
  const code = nextCode();
  const { key, keyHash } = await keyPair();
  if (!plain) await W.readyPost(code, { session: SESSION, keyHash, inperson: true });
  const lead = await W.hello(code, { secret: secret('lead' + code), name: 'Lead', role: 'panel', key: plain ? undefined : key });
  await W.say(code, lead, { t: 'start', title: 'T' });
  const phones = {};
  for (const nm of names) phones[nm] = await W.hello(code, { secret: secret(nm + code), name: nm, role: 'panel' });
  const proj = await W.hello(code, { secret: secret('proj' + code), name: '', role: 'projector' });
  return { code, lead, phones, proj };
}
// Two groups of three, boards on.
async function boards() {
  const r = await room(NAMES);
  await W.say(r.code, r.lead, { t: 'tables', size: 3 });
  await W.say(r.code, r.lead, { t: 'tableBoards', on: true });
  W.flush(r.code);
  const st = W.object(r.code).room.room;
  const groupOf = (nm) => st.tables.groups.findIndex((g) => g.members.includes(pidOf(r.phones[nm])));
  const a = NAMES.filter((nm) => groupOf(nm) === 0), b = NAMES.filter((nm) => groupOf(nm) === 1);
  return Object.assign(r, { a, b, st });
}
const pts = (x) => [x, 10, x + 5, 20, x + 9, 30];

test('a member draws on the group board and only the group and the leader are sent it', async () => {
  const r = await boards();
  assert.equal(r.a.length, 3); assert.equal(r.b.length, 3);
  await W.say(r.code, r.phones[r.a[0]], { t: 'tableStroke', p: pts(123) });
  W.object(r.code).room.sendGboards();
  const mineA = r.phones[r.a[1]].last('gboard').board;
  assert.equal(mineA.mark, 'A');
  assert.equal(mineA.strokes.length, 1);
  assert.deepEqual(mineA.strokes[0].p, pts(123));
  assert.ok(Number.isInteger(mineA.strokes[0].k) && mineA.strokes[0].k >= 0 && mineA.strokes[0].k < 6, 'a stroke has a slot, not a person');
  // The other group's phones are sent their own empty board and nothing of A's.
  for (const nm of r.b) {
    const got = JSON.stringify(r.phones[nm].all('gboard'));
    assert.ok(!got.includes('123'), nm + ' is sent none of group A\'s stroke');
    assert.equal(r.phones[nm].last('gboard').board.mark, 'B');
  }
  // The leader sees every group, with its mark.
  const host = r.lead.last('gboardsHost').boards;
  assert.deepEqual(host.map((x) => x.mark), ['A', 'B']);
  assert.equal(host[0].strokes.length, 1); assert.equal(host[1].strokes.length, 0);
});

test('a member cannot write another group\'s board, a stroke lands only in the sender\'s own', async () => {
  const r = await boards();
  const b = r.phones[r.b[0]];
  await W.say(r.code, b, { t: 'tableStroke', p: pts(456), group: 0, mark: 'A' });
  W.object(r.code).room.sendGboards();
  const g = W.object(r.code).room.room.gb.g;
  assert.equal(Object.keys(g).length, 1);
  assert.equal(g[1].strokes.length, 1, 'it went to the sender\'s own group, whatever it asked for');
  assert.ok(!g[0], 'group A has nothing');
  for (const nm of r.a) assert.ok(!JSON.stringify(r.phones[nm].all('gboard')).includes('456'));
  // Negative control: the same stroke from group A lands in group A.
  await W.say(r.code, r.phones[r.a[0]], { t: 'tableStroke', p: pts(789) });
  assert.equal(W.object(r.code).room.room.gb.g[0].strokes.length, 1);
});

test('someone in no group, a projector, and a paired leader cannot draw, and an attendee cannot turn boards on', async () => {
  const r = await boards();
  await W.say(r.code, r.lead, { t: 'pairmint' });
  const paired = await W.hello(r.code, { secret: secret('pp' + r.code), name: 'P', role: 'panel' });
  await W.say(r.code, paired, { t: 'pair', token: r.lead.last('pairing').token });
  await W.say(r.code, paired, { t: 'tableStroke', p: pts(1) });
  assert.match(paired.last('error').text, /not in a group/);
  await W.say(r.code, r.lead, { t: 'tableStroke', p: pts(1) });
  assert.match(r.lead.last('error').text, /not in a group/);
  await W.say(r.code, r.proj, { t: 'tableStroke', p: pts(1) });
  assert.equal(r.proj.last('error'), null, 'the projector may send nothing');
  const g = W.object(r.code).room.room.gb;
  assert.ok(!g || !Object.keys(g.g).length, 'no stroke was kept');
  const phone = r.phones[r.a[0]];
  await W.say(r.code, phone, { t: 'tableBoards', on: false });
  assert.match(phone.last('error').text, /Only the host/);
  await W.say(r.code, phone, { t: 'tableBoards', show: 1 });
  assert.equal(W.object(r.code).room.room.tables.board, null);
  // Negative control: the leader may.
  await W.say(r.code, r.lead, { t: 'tableBoards', show: 1 });
  assert.equal(W.object(r.code).room.room.tables.board, 1);
});

test('strokes are refused when the leader has not turned boards on', async () => {
  const r = await room(NAMES);
  await W.say(r.code, r.lead, { t: 'tables', size: 3 });
  await W.say(r.code, r.phones.Ana, { t: 'tableStroke', p: pts(1) });
  assert.match(r.phones.Ana.last('error').text, /not turned on group boards/);
  await W.say(r.code, r.lead, { t: 'tableBoards', on: true });
  await W.say(r.code, r.phones.Ana, { t: 'tableStroke', p: pts(1) });
  assert.equal(W.object(r.code).room.room.gb.g[W.object(r.code).room.room.tables.groups.findIndex((g) => g.members.includes(pidOf(r.phones.Ana)))].strokes.length, 1);
});

test('the projector is sent only the board the leader chose, and none before', async () => {
  const r = await boards();
  await W.say(r.code, r.phones[r.a[0]], { t: 'tableStroke', p: pts(111) });
  await W.say(r.code, r.phones[r.b[0]], { t: 'tableStroke', p: pts(222) });
  W.flush(r.code);
  assert.equal(r.proj.last('gboardShown'), null, 'nothing is chosen, nothing is sent');
  assert.equal(r.proj.last('room').room.tables.board, null);
  assert.equal(RT.projector(r.proj.last('room').room).mode, 'tables');
  await W.say(r.code, r.lead, { t: 'tableBoards', show: 1 });
  W.flush(r.code);
  const shown = r.proj.last('gboardShown').board;
  assert.equal(shown.mark, 'B');
  assert.deepEqual(shown.strokes.map((x) => x.p), [pts(222)]);
  assert.ok(!JSON.stringify(r.proj.all('gboardShown')).includes('111'), 'group A\'s stroke never reached it');
  assert.deepEqual(RT.projector(r.proj.last('room').room), { mode: 'tablesboard', mark: 'B', prompt: '' });
  // Stepping to A replaces it; a stroke on B afterwards is not sent.
  await W.say(r.code, r.lead, { t: 'tableBoards', show: 0 });
  W.flush(r.code);
  assert.equal(r.proj.last('gboardShown').board.mark, 'A');
  await W.say(r.code, r.phones[r.b[1]], { t: 'tableStroke', p: pts(333) });
  W.object(r.code).room.sendGboards();
  assert.ok(!JSON.stringify(r.proj.all('gboardShown')).includes('333'));
  // A group that does not exist is refused; back to the marks sends nothing.
  await W.say(r.code, r.lead, { t: 'tableBoards', show: 9 });
  assert.match(r.lead.last('error').text, /no such group/);
  await W.say(r.code, r.lead, { t: 'tableBoards', show: null });
  W.flush(r.code);
  assert.equal(r.proj.last('gboardShown').board, null);
  assert.equal(RT.projector(r.proj.last('room').room).mode, 'tables');
});

test('the caps hold: strokes, points, bytes in a group, and bytes in the room', () => {
  const rm = blank(); rm.on = true; rm.host = 'h';
  const mk = (pid) => ({ pid, name: pid, present: [], leaders: [] });
  apply(rm, { pid: 'h', present: ['a', 'b'].map((id) => ({ id, name: id })) }, { t: 'tables', size: 6 }, 1, { inperson: true, shuffle: (x) => x });
  apply(rm, mk('h'), { t: 'tableBoards', on: true }, 1, { inperson: true });
  const put = (pid, p) => apply(rm, mk(pid), { t: 'tableStroke', p }, 1, { inperson: true });
  for (let i = 0; i < LIMITS.gStrokes; i++) assert.equal(put('a', [i % 900, 5]).error, undefined);
  assert.match(put('a', [1, 1]).error, /full/, 'the 151st stroke');
  assert.equal(rm.gb.g[0].strokes.length, LIMITS.gStrokes);
  // Undo makes room again.
  apply(rm, mk('a'), { t: 'tableStroke', undo: true }, 1, { inperson: true });
  assert.equal(put('a', [1, 1]).error, undefined);
  // One stroke may not be longer than the points allowed, nor a point out of the board.
  const rm2 = blank(); rm2.on = true; rm2.host = 'h';
  apply(rm2, { pid: 'h', present: [{ id: 'a', name: 'a' }] }, { t: 'tables', size: 3 }, 1, { inperson: true });
  apply(rm2, mk('h'), { t: 'tableBoards', on: true }, 1, { inperson: true });
  const long = Array.from({ length: LIMITS.gPoints * 2 + 2 }, (_, i) => i % 500);
  assert.match(apply(rm2, mk('a'), { t: 'tableStroke', p: long }, 1, { inperson: true }).error, /could not be used/);
  assert.equal(apply(rm2, mk('a'), { t: 'tableStroke', p: long.slice(0, LIMITS.gPoints * 2) }, 1, { inperson: true }).error, undefined);
  for (const bad of [[1], [1, 2, 3], ['x', 2], null, 'ab', [NaN, 1]]) assert.ok(apply(rm2, mk('a'), { t: 'tableStroke', p: bad }, 1, { inperson: true }).error, JSON.stringify(bad));
  apply(rm2, mk('a'), { t: 'tableStroke', p: [-50, 99999] }, 1, { inperson: true });
  const last = rm2.gb.g[0].strokes.pop();
  assert.deepEqual(last.p, [0, 750], 'a point outside the board is held to its edge');
  // The bytes in a group and in the whole room stop a flood of long strokes.
  const rm3 = blank(); rm3.on = true; rm3.host = 'h';
  const ids = Array.from({ length: 12 }, (_, i) => 'p' + i);
  apply(rm3, { pid: 'h', present: ids.map((id) => ({ id, name: id })) }, { t: 'tables', size: 3 }, 1, { inperson: true, shuffle: (x) => x });
  apply(rm3, mk('h'), { t: 'tableBoards', on: true }, 1, { inperson: true });
  const fat = Array.from({ length: LIMITS.gPoints * 2 }, (_, i) => i % 700);
  let groupFull = 0;
  for (let i = 0; i < 80; i++) if (/full/.test(apply(rm3, mk('p0'), { t: 'tableStroke', p: fat }, 1, { inperson: true }).error || '')) groupFull++;
  assert.ok(groupFull > 0 && rm3.gb.g[0].bytes <= LIMITS.gBytes, 'one group stops at ' + LIMITS.gBytes + ' bytes');
  let roomFull = 0;
  for (const g of [1, 2, 3]) for (let i = 0; i < 80; i++) if (/full/.test(apply(rm3, mk('p' + g * 3), { t: 'tableStroke', p: fat }, 1, { inperson: true }).error || '')) roomFull++;
  const total = Object.values(rm3.gb.g).reduce((s, g) => s + g.bytes, 0);
  assert.ok(total <= LIMITS.gTotalBytes, 'the room stops at ' + LIMITS.gTotalBytes + ' bytes, held ' + total);
  // Negative control: the byte check is what stopped them, not the stroke count.
  assert.ok(rm3.gb.g[0].strokes.length < LIMITS.gStrokes);
});

test('a Meet or Zoom room refuses group boards and is sent nothing new', async () => {
  const r = await room(NAMES, true);
  await W.say(r.code, r.lead, { t: 'tableBoards', on: true });
  assert.match(r.lead.last('error').text, /only for a room in person/);
  await W.say(r.code, r.phones.Ana, { t: 'tableStroke', p: pts(1) });
  assert.match(r.phones.Ana.last('error').text, /only for a room in person|Only/);
  W.flush(r.code);
  W.object(r.code).room.sendGboards();
  for (const ws of [r.lead, r.proj, ...Object.values(r.phones)]) for (const t of ['gboard', 'gboardsHost', 'gboardShown']) assert.equal(ws.last(t), null, t);
  const rm = blank(); rm.on = true; rm.host = 'h';
  assert.ok(apply(rm, { pid: 'h', present: [] }, { t: 'tableBoards', on: true }, 1, {}).error);
  assert.ok(apply(rm, { pid: 'a' }, { t: 'tableStroke', p: [1, 2] }, 1, {}).error);
  assert.equal('tables' in publicRoom(rm, null, 1), false);
  // Negative control: the same message in a room in person is accepted by the Worker.
  const p = await boards();
  assert.equal(p.lead.last('error'), null);
  assert.ok(p.phones[p.a[0]].last('gboard'));
});

test('no name reaches a phone or the projector with a board, and the leader sees only marks and strokes', async () => {
  const r = await boards();
  await W.say(r.code, r.phones[r.a[0]], { t: 'tableStroke', p: pts(50) });
  await W.say(r.code, r.lead, { t: 'tableBoards', show: 0 });
  W.flush(r.code);
  const heard = (ws) => JSON.stringify([ws.all('gboard'), ws.all('gboardShown'), ws.all('gboardsHost')]);
  for (const ws of [...Object.values(r.phones), r.proj, r.lead]) for (const nm of NAMES) assert.ok(!heard(ws).includes(nm), nm);
  for (const ws of [...Object.values(r.phones), r.proj, r.lead]) assert.ok(!/"pid"|"name"/.test(heard(ws)), 'no person key');
  const roomMsgs = JSON.stringify(r.proj.all('room'));
  for (const nm of NAMES) assert.ok(!roomMsgs.includes('"' + nm + '"'), nm + ' is not in the projector\'s view');
  assert.deepEqual(Object.keys(r.proj.last('gboardShown').board.strokes[0]).sort(), ['id', 'k', 'p']);
});

test('boards are saved a key a group (so a sleeping room keeps them) and end with the groups or the room', async () => {
  const r = await boards();
  await W.say(r.code, r.phones[r.a[0]], { t: 'tableStroke', p: pts(77) });
  const o = W.object(r.code);
  o.room.save();
  const saved = JSON.stringify([...o.storage.map.entries()]);
  assert.ok(saved.includes('77,10') && o.storage.map.has('gb:0') || [...o.storage.map.keys()].some((k) => k.startsWith('gb:')), 'the stroke is saved under its group key');
  assert.ok(!JSON.stringify(o.storage.map.get('room')).includes('77,10'), 'and not inside the room value');
  // Turning boards off erases them and tells the phones nothing is left.
  await W.say(r.code, r.lead, { t: 'tableBoards', on: false });
  assert.equal(o.room.room.gb, null);
  o.room.save(); await new Promise((res) => setTimeout(res, 5));
  assert.equal([...o.storage.map.keys()].some((k) => k.startsWith('gb:')), false, 'turning boards off erases them from storage');
  W.flush(r.code);
  assert.equal(r.phones[r.a[0]].last('gboard').board, null);
  // On again: empty. Ending the groups erases them too.
  await W.say(r.code, r.lead, { t: 'tableBoards', on: true });
  await W.say(r.code, r.phones[r.a[0]], { t: 'tableStroke', p: pts(78) });
  await W.say(r.code, r.lead, { t: 'tables', open: false });
  assert.equal(o.room.room.gb, null);
  assert.equal(o.room.room.tables, null);
  // Dealing new groups starts new boards.
  await W.say(r.code, r.lead, { t: 'tables', size: 3 });
  assert.equal(o.room.room.gb, null);
  assert.ok(!o.room.room.tables.boards);
  // Ending the room blanks it.
  await W.say(r.code, r.lead, { t: 'tableBoards', on: true });
  await W.say(r.code, r.phones[r.a[0]], { t: 'tableStroke', p: pts(79) });
  await W.say(r.code, r.lead, { t: 'end' });
  assert.equal(o.room.room.gb, null);
});

test('undo takes back only your own last stroke, and Clear mine only your own', async () => {
  const r = await boards();
  const [x, y] = r.a.map((nm) => r.phones[nm]);
  await W.say(r.code, x, { t: 'tableStroke', p: pts(1) });
  await W.say(r.code, y, { t: 'tableStroke', p: pts(2) });
  await W.say(r.code, x, { t: 'tableStroke', p: pts(3) });
  await W.say(r.code, x, { t: 'tableStroke', undo: true });
  const left = () => W.object(r.code).room.room.gb.g[0].strokes.map((s) => s.p[0]);
  assert.deepEqual(left(), [1, 2], 'x\'s last stroke only');
  await W.say(r.code, x, { t: 'tableStroke', clear: true });
  assert.deepEqual(left(), [2], 'y\'s stays');
  const slots = W.object(r.code).room.room.gb.g[0].strokes.map((s) => s.k);
  assert.ok(slots[0] >= 0 && slots[0] < 6);
});

test('the board library: points are thinned and held on the board, colors and shapes are six and distinct, files carry a mark only', () => {
  assert.equal(GB.COLORS.length, 6); assert.equal(new Set(GB.COLORS).size, 6);
  assert.equal(GB.SHAPES.length, 6); assert.equal(new Set(GB.SHAPES).size, 6);
  const dense = Array.from({ length: 2000 }, (_, i) => [i * 0.4, 100 + (i % 7) * 5]);
  const flat = GB.simplify(dense);
  assert.ok(flat.length <= GB.LIMITS.points * 2 && flat.length % 2 === 0 && flat.length >= 4);
  assert.deepEqual(GB.simplify([[5000, -9]]), [1000, 0], 'a tap is one point on the board');
  assert.equal(GB.fileName('A'), 'group-A-board.png');
  assert.equal(GB.fileName('Ana Smith'), 'group-AnaS-board.png'.replace('AnaS', 'Ana'), 'at most three characters, no person');
  // The strokes the room accepts are the strokes the library makes.
  const rm = blank(); rm.on = true; rm.host = 'h';
  apply(rm, { pid: 'h', present: [{ id: 'a', name: 'a' }] }, { t: 'tables', size: 3 }, 1, { inperson: true });
  apply(rm, { pid: 'h' }, { t: 'tableBoards', on: true }, 1, { inperson: true });
  assert.equal(apply(rm, { pid: 'a' }, { t: 'tableStroke', p: flat }, 1, { inperson: true }).error, undefined);
  // Drawing: every stroke is a line in its slot's color and a shape at its start.
  const calls = [];
  const ctx = new Proxy({}, { get: (_, k) => (k === 'save' || k === 'restore' ? () => {} : (...a) => calls.push([k, a])), set: (_, k, v) => { calls.push(['set:' + k, v]); return true; } });
  GB.draw(ctx, 400, 300, [{ k: 1, p: [10, 10, 50, 50] }, { k: 4, p: [100, 100] }, { k: 99, p: [1] }], {});
  assert.ok(calls.some((c) => c[0] === 'set:strokeStyle' && c[1] === GB.COLORS[1]));
  assert.ok(calls.some((c) => c[0] === 'set:strokeStyle' && c[1] === GB.COLORS[4]));
  assert.equal(calls.filter((c) => c[0] === 'stroke').length, 4, 'two strokes, each with an edge for its shape; a stroke with one number draws nothing');
  assert.equal(calls.filter((c) => c[0] === 'fill' ).length, 2, 'one shape at the start of each stroke');
  // Negative control: an out-of-range slot never reads past the six colors.
  assert.equal(GB.slot(99), 0); assert.equal(GB.slot(-1), 0);
});

test('the pages draw it: scripts load, the phone canvas takes a finger only while Draw is on, the leader steps through groups, nothing is a new corner control', () => {
  for (const f of ['stage/index.html', 'addon/stage/index.html']) {
    const h = read(f);
    assert.match(h, /data-view="tablesboard"/, f);
    assert.ok(h.indexOf('group-board-lib.js') > h.indexOf('room-tables-lib.js'), f);
  }
  for (const f of ['room/index.html', 'addon/index.html']) assert.ok(read(f).includes('group-board-lib.js'), f);
  const src = read('assets/open-room.js');
  const phone = src.slice(src.indexOf('function groupBoard('), src.indexOf('function tableCard('));
  for (const w of ["'Undo'", "'Clear mine'", "'Done'", "'Draw'", 'tableStroke', 'pointercancel', 'isPrimary']) assert.ok(phone.includes(w), w);
  assert.match(phone, /if \(!gbDrawing \|\| live \|\| ev\.isPrimary === false/, 'only while Draw is on, only the first finger');
  assert.match(phone, /ev\.preventDefault\(\)/);
  const css = read('assets/site.css');
  assert.match(css, /\.in-room \.room-board\.is-drawing-on \.room-board-canvas \{[^}]*touch-action: none/, 'a finger draws and does not scroll');
  assert.match(css, /\.in-room \.room-board-canvas \{[^}]*touch-action: pan-y/, 'with Draw off the page scrolls');
  const own = css.slice(css.indexOf('/* A table group\'s board'), css.indexOf('/* END touch-first in-person audience */'));
  assert.ok(own.length > 200);
  for (const line of own.split('\n').filter((l) => /\{/.test(l))) assert.match(line, /^(\.in-room |\/\*)/, 'scoped to .in-room: ' + line.slice(0, 60));
  const pj = read('assets/projector.css');
  for (const line of pj.split('\n').filter((l) => /stage-board|is-board/.test(l))) assert.match(line, /^body\[data-projector\]/, line.slice(0, 60));
  const lead = src.slice(src.indexOf('function tablesControls('), src.indexOf('function photoControls('));
  for (const w of ["'Group boards'", "'Stop group boards'", "'Previous group'", "'Next group'", 'tableBoards', "'Debrief '", 'saveBoard', 'downloadBoard']) assert.ok(lead.includes(w) || src.includes(w), w);
  assert.match(src, /D\.photos\(r\[0\], \[\{ name: GB\.fileName\(g\.mark\), blob: r\[1\], type: 'image\/png' \}\]/, 'the photo save path, no new scope');
  assert.doesNotMatch(read('assets/group-board-lib.js'), /fetch\(|XMLHttp|WebSocket|localStorage/, 'the library keeps nothing and sends nothing');
  // Words stay essential: no explanatory sentence in the new controls.
  assert.doesNotMatch(phone, /so that|in order to|will be|you can /i);
});
