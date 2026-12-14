// Where the room's controls sit, a paired phone's one tap, and table groups
// with no call (research/inroom: "Table groups"). The rooms Worker runs in
// node as it does in production; a Meet or Zoom room (no in-person seal)
// must read exactly as before.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { roomsWorker, keyPair, SESSION } from './fixtures/rooms-worker-harness.mjs';
import { apply, blank, publicRoom, tableMark, tableOf } from '../rooms/room-logic.js';
const require = createRequire(import.meta.url);
const RL = require('../../assets/room-lib.js');
const RT = require('../../assets/room-tables-lib.js');
const read = (p) => readFileSync(new URL('../../' + p, import.meta.url), 'utf8');
function body(src, name) {
  const i = src.indexOf('function ' + name + '(');
  assert.ok(i >= 0, name + ' exists');
  let d = 0;
  for (let k = src.indexOf('{', i); k < src.length; k++) { if (src[k] === '{') d++; else if (src[k] === '}' && --d === 0) return src.slice(i, k + 1); }
  throw new Error('unbalanced');
}

const W = await roomsWorker();
after(() => W.stop());
let n = 0;
const nextCode = () => { const c = 'rmt-' + String.fromCharCode(97 + (n % 26)) + String.fromCharCode(97 + (Math.floor(n / 26) % 26)) + 'cd-xyz'; n++; return c; };
const secret = (s) => s.padEnd(20, 'x');
const pidOf = (ws) => ws.deserializeAttachment().pid;
const roomOf = (ws) => ws.last('room').room;
const NAMES = ['Ana', 'Ben', 'Cy', 'Dee', 'Eli', 'Fay', 'Gus', 'Hal', 'Ivy'];

// A room in person with its leader and phones; or, with plain, a room with no seal (Meet, Zoom).
async function room(names, plain) {
  const code = nextCode();
  const { key, keyHash } = await keyPair();
  if (!plain) await W.readyPost(code, { session: SESSION, keyHash, inperson: true });
  const lead = await W.hello(code, { secret: secret('lead' + code), name: 'Lead', role: 'panel', key: plain ? undefined : key });
  await W.say(code, lead, { t: 'start', title: 'T' });
  const phones = {};
  for (const nm of names) phones[nm] = await W.hello(code, { secret: secret(nm + code), name: nm, role: 'panel' });
  return { code, key, lead, phones };
}

// ---- job 1: the leader's controls from the start

test('Look up and Turn to your neighbor sit outside the part card, so they show before any question', () => {
  const src = read('assets/open-room.js');
  const host = body(src, 'hostNow');
  assert.match(host, /if \(liveLead\(\)\) return hostLive\(pane\)/, 'a Live presentation’s leader has its own Session tab');
  assert.match(read('assets/part-card-lib.js'), /label: 'Look up'/, 'Look up is on the Now card of every step');
  const tools = body(src, 'liveTools');
  for (const w of ['Turn to your neighbor', "tablesControls(c, 'start')"]) assert.ok(tools.includes(w), w);
  assert.ok(body(src, 'liveRunning').includes("tablesControls(inner, 'running')"), 'groups that run are a row of the Now card');
  assert.ok(!src.includes('pairRow'), 'pairing is no longer drawn in the controls');
  // Negative control: the check does read where it is called.
  assert.doesNotMatch("if (room.inperson) inRoomMoves(part);", /liveLead\(\)/);
  // The card hides its part with no actions; so a control inside it would not show from the start.
  assert.match(read('assets/part-card.js'), /part\.hidden = phase === 'before' \|\| !\(acts\.children\.length/);
});

test('the part card holds no in-person control, so Meet and Zoom panels are as before', () => {
  assert.doesNotMatch(read('assets/part-card.js'), /Look up|neighbor|table groups/i);
  const src = read('assets/open-room.js');
  assert.ok(!/inRoomMoves/.test(src), 'the old stack of moves is gone');
  assert.match(body(src, 'liveLead'), /room\.inperson/, 'and every Live control is behind the in-person flag');
});

// ---- job 2: a phone that pairs offers the controls

test('a phone that pairs is offered the controls as one tap; the claim is its own tap, never automatic', async () => {
  const code = nextCode();
  const { key, keyHash } = await keyPair();
  await W.readyPost(code, { session: SESSION, keyHash, inperson: true });
  const lead = await W.hello(code, { secret: secret('pl' + code), name: 'L', role: 'panel', key });
  await W.say(code, lead, { t: 'start', title: 'T' });
  await W.say(code, lead, { t: 'pairmint' });
  const token = lead.last('pairing').token;
  const phone = await W.hello(code, { secret: secret('ph' + code), name: '', role: 'panel' });
  await W.say(code, phone, { t: 'pair', token });
  assert.ok(phone.last('paired'));
  W.flush(code);
  assert.equal(roomOf(phone).host, pidOf(lead), 'pairing alone does not move the controls');
  await W.say(code, phone, { t: 'claim' });
  W.flush(code);
  assert.equal(roomOf(phone).host, pidOf(phone), 'the tap moves them');
  assert.equal(roomOf(lead).host, pidOf(phone), 'and the first device hears it, so it draws as a non-host');
  await W.say(code, lead, { t: 'lookup', on: true });
  assert.match(lead.last('error').text, /Only the host/, 'the previous host device no longer drives');
  // Negative control: a phone that never paired cannot claim.
  const plain = await W.hello(code, { secret: secret('pn' + code), name: 'P', role: 'panel' });
  await W.say(code, plain, { t: 'claim' });
  assert.match(plain.last('error').text, /Only this room’s leader/);

  const src = read('assets/open-room.js');
  assert.match(src, /paired: function \(\) \{ pairedHere = true; becameLeader\(\); \}/);
  const guest = body(src, 'guestNow');
  assert.match(guest, /pairedHere && room\.keyed && room\.on && !isHost\(\)\) pane\.appendChild\(btn\('Use this phone for the controls', 'primary', function \(\) \{ send\(\{ t: 'claim' \}\); \}\)\)/, 'one primary tap that sends claim');
  assert.ok(guest.indexOf('Use this phone for the controls') < guest.indexOf('tableCard(pane)'), 'first thing on the phone');
  assert.match(guest, /!isHost\(\) && !pairedHere\)\) pane\.appendChild\(btn\(W\.takeOver/, 'the small Take over is for the key device, not the paired phone');
  assert.match(src, /if \(r\.host === you\) pairedHere = false/, 'once it holds the controls the offer is gone');
  assert.doesNotMatch(src.slice(src.indexOf('paired: function'), src.indexOf('paired: function') + 120), /send\(/, 'pairing never claims by itself');
});

// ---- job 3: table groups with no call

test('the leader deals only real attendees, never the projector or a paired leader, into groups of the size asked', async () => {
  const { code, lead, phones } = await room(NAMES);
  const proj = await W.hello(code, { secret: secret('proj' + code), name: '', role: 'projector' });
  await W.say(code, lead, { t: 'pairmint' });
  const pairedPhone = await W.hello(code, { secret: secret('pp' + code), name: 'Paired', role: 'panel' });
  await W.say(code, pairedPhone, { t: 'pair', token: lead.last('pairing').token });
  await W.say(code, lead, { t: 'tables', size: 4 });
  W.flush(code);
  const host = lead.last('tablesHost').tables;
  assert.deepEqual(host.groups.map((g) => g.mark), ['A', 'B', 'C']);
  assert.deepEqual(host.groups.map((g) => g.names.length), [3, 3, 3]);
  const dealt = host.groups.flatMap((g) => g.names).sort();
  assert.deepEqual(dealt, [...NAMES].sort(), 'each attendee once, no one else');
  assert.ok(!dealt.includes('Lead') && !dealt.includes('Paired'), 'not the leader, not a paired leader');
  assert.equal(proj.last('table'), null, 'the projector is dealt nothing');
  assert.equal(roomOf(proj).tables.marks.reduce((a, m) => a + m.size, 0), 9, 'and is not counted');
  for (const nm of NAMES) assert.match(phones[nm].last('table').table.mark, /^[ABC]$/);
  assert.equal(pairedPhone.last('table').table, null, 'a paired leader is in no group');
});

test('sizes run 2 to 6 with 4 by default, and a group is never larger than asked', async () => {
  for (const [ask, want] of [[undefined, 4], [1, 2], [2, 2], [9, 6], ['5', 5]]) {
    const { code, lead } = await room(NAMES);
    await W.say(code, lead, { t: 'tables', size: ask });
    assert.equal(W.object(code).room.room.tables.size, want, String(ask));
  }
  const { code, lead } = await room(NAMES.slice(0, 5));
  await W.say(code, lead, { t: 'tables', size: 4 });
  const sizes = W.object(code).room.room.tables.groups.map((g) => g.members.length);
  assert.deepEqual(sizes, [3, 2], 'five people in fours: two groups, nobody in a group of five');
  assert.ok(sizes.every((s) => s <= 4));
  assert.equal(RT.sizeOf(''), 4);
  assert.equal(RT.sizeOf('abc'), 4);
  assert.equal(RT.sizeOf(7), 6);
  assert.equal(tableMark(0, 3), 'A');
  assert.equal(tableMark(2, 40), '3', 'past 26 groups, numbers');
});

test('the room hears marks and sizes alone; the leader alone hears names', async () => {
  const { code, lead, phones } = await room(NAMES);
  const proj = await W.hello(code, { secret: secret('proj' + code), name: '', role: 'projector' });
  await W.say(code, lead, { t: 'tables', size: 3 });
  W.flush(code);
  const heard = (ws) => JSON.stringify(ws.got.filter((m) => m.t === 'room' || m.t === 'table'));
  for (const ws of [proj, ...Object.values(phones)]) {
    const text = heard(ws);
    for (const nm of NAMES) assert.ok(!text.includes('"' + nm + '"'), 'a name reached a phone or the projector: ' + nm);
  }
  assert.ok(JSON.stringify(lead.last('tablesHost')).includes('"Ana"'), 'negative control: the leader is told the names');
  for (const ws of [proj, ...Object.values(phones)]) assert.equal(ws.last('tablesHost'), null, 'only the leader gets the names message');
  const marks = roomOf(proj).tables.marks;
  assert.deepEqual(marks, [{ mark: 'A', size: 3 }, { mark: 'B', size: 3 }, { mark: 'C', size: 3 }]);
  assert.equal(JSON.stringify(roomOf(proj).tables).includes('members'), false, 'no ids of who sits where');
});

test('only the leader makes groups, sends a prompt to all, or debriefs', async () => {
  const { code, lead, phones } = await room(NAMES.slice(0, 4));
  for (const m of [{ t: 'tables', size: 3 }, { t: 'tablesPrompt', text: 'x' }, { t: 'tableDebrief', group: 0 }, { t: 'tables', open: false }]) {
    await W.say(code, phones.Ana, m);
    assert.equal(phones.Ana.last('error').text, 'Only the host can do that.', m.t);
  }
  assert.equal(W.object(code).room.room.tables, undefined, 'nothing was made');
  await W.say(code, lead, { t: 'tablesPrompt', text: 'Too early' });
  assert.match(lead.last('error').text, /Make table groups first/);
  await W.say(code, lead, { t: 'tables', size: 4 });
  await W.say(code, lead, { t: 'tablesPrompt', text: 'What would you try first?' });
  W.flush(code);
  assert.equal(phones.Ana.last('table').table.prompt, 'What would you try first?');
  assert.equal(roomOf(phones.Ben).tables.prompt, 'What would you try first?');
});

test('each group keeps its own short notes: shared inside, anonymous to the room, named to the leader', async () => {
  const { code, lead, phones } = await room(NAMES);
  const proj = await W.hello(code, { secret: secret('proj' + code), name: '', role: 'projector' });
  await W.say(code, lead, { t: 'tables', size: 3 });
  const g = W.object(code).room.room.tables.groups;
  const nameOf = (pid) => NAMES.find((nm) => pidOf(phones[nm]) === pid);
  const [a, b] = [g[0], g[1]];
  const one = phones[nameOf(a.members[0])], mate = phones[nameOf(a.members[1])], other = phones[nameOf(b.members[0])];
  await W.say(code, one, { t: 'tableNote', text: 'Start with the smallest version' });
  W.flush(code);
  assert.equal(mate.last('table').table.notes[0].text, 'Start with the smallest version', 'a group-mate reads it');
  assert.equal(mate.last('table').table.notes[0].mine, false);
  assert.equal(one.last('table').table.notes[0].mine, true, 'its writer may take it back');
  assert.deepEqual(other.last('table').table.notes, [], 'another group does not');
  for (const ws of [proj, other]) assert.ok(!JSON.stringify(ws.got).includes('smallest version'), 'the room never reads it before a debrief');
  const note = lead.last('tablesHost').tables.groups[0].notes[0];
  assert.deepEqual([note.name, note.text], [nameOf(a.members[0]), 'Start with the smallest version'], 'the leader sees whose it is');
  // Taking it back: only the writer.
  const id = one.last('table').table.notes[0].id;
  await W.say(code, mate, { t: 'tableNote', remove: id });
  assert.equal(W.object(code).room.room.tables.groups[0].notes.length, 1, 'a group-mate cannot take it back');
  await W.say(code, one, { t: 'tableNote', remove: id });
  assert.equal(W.object(code).room.room.tables.groups[0].notes.length, 0);
  // Negative controls: the leader is in no group, and a late phone has none.
  await W.say(code, lead, { t: 'tableNote', text: 'x' });
  assert.match(lead.last('error').text, /not in a group/);
  const late = await W.hello(code, { secret: secret('late' + code), name: 'Late', role: 'panel' });
  await W.say(code, late, { t: 'tableNote', text: 'x' });
  assert.match(late.last('error').text, /not in a group/);
});

test('debrief puts one group’s notes on the projector, with no names, and goes back', async () => {
  const { code, lead, phones } = await room(NAMES);
  const proj = await W.hello(code, { secret: secret('proj' + code), name: '', role: 'projector' });
  await W.say(code, lead, { t: 'tables', size: 3 });
  const g = W.object(code).room.room.tables.groups;
  const nameOf = (pid) => NAMES.find((nm) => pidOf(phones[nm]) === pid);
  await W.say(code, phones[nameOf(g[0].members[0])], { t: 'tableNote', text: 'Alpha idea' });
  await W.say(code, phones[nameOf(g[1].members[0])], { t: 'tableNote', text: 'Beta idea' });
  W.flush(code);
  assert.equal(RL.toView(roomOf(proj), { projector: true }).mode, 'tables');
  await W.say(code, lead, { t: 'tableDebrief', group: 1 });
  W.flush(code);
  const v = RL.toView(roomOf(proj), { projector: true });
  assert.equal(v.mode, 'tablesdebrief');
  assert.deepEqual([v.mark, v.notes], ['B', ['Beta idea']]);
  assert.ok(!JSON.stringify(roomOf(proj)).includes('Alpha idea'), 'one group at a time');
  assert.ok(!JSON.stringify(roomOf(proj)).includes(nameOf(g[1].members[0])), 'no names');
  await W.say(code, lead, { t: 'tableDebrief', group: 9 });
  assert.match(lead.last('error').text, /no such group/);
  await W.say(code, lead, { t: 'tableDebrief', group: null });
  W.flush(code);
  assert.equal(RL.toView(roomOf(proj), { projector: true }).mode, 'tables');
  // Ending them clears every phone and the leader's list.
  await W.say(code, lead, { t: 'tables', open: false });
  W.flush(code);
  assert.equal(phones.Ana.last('table').table, null);
  assert.equal(lead.last('tablesHost').tables, null);
  assert.equal(roomOf(proj).tables, undefined);
});

test('notes are kept short and few', async () => {
  const { code, lead, phones } = await room(['Ana', 'Ben']);
  await W.say(code, lead, { t: 'tables', size: 6 });
  await W.say(code, phones.Ana, { t: 'tableNote', text: 'x'.repeat(500) });
  assert.equal(W.object(code).room.room.tables.groups[0].notes[0].text.length, 160);
  // The Worker's own rate limit comes first on a real socket, so the cap is read from the rules.
  const rm = W.object(code).room.room;
  let last = null;
  for (let i = 0; i < 45; i++) last = apply(rm, { pid: pidOf(phones.Ana), name: 'Ana' }, { t: 'tableNote', text: 'n' + i }, 1, { inperson: true });
  assert.equal(rm.tables.groups[0].notes.length, 40);
  assert.match(last.error, /as many notes as fit/);
});

test('a Meet or Zoom room (no in-person seal) reads exactly as before', async () => {
  const { code, lead, phones } = await room(['Ana', 'Ben'], true);
  for (const m of [{ t: 'tables', size: 3 }, { t: 'tablesPrompt', text: 'x' }, { t: 'tableDebrief', group: 0 }]) {
    await W.say(code, lead, m);
    assert.equal(lead.last('error').text, 'That is only for a room in person.', m.t);
  }
  await W.say(code, phones.Ana, { t: 'tableNote', text: 'x' });
  assert.equal(phones.Ana.last('error').text, 'That is only for a room in person.');
  W.flush(code);
  for (const ws of [lead, ...Object.values(phones)]) {
    assert.equal(ws.last('table'), null, 'no table message');
    assert.equal(ws.last('tablesHost'), null);
    assert.ok(!('tables' in roomOf(ws)));
  }
  // Their existing breakout path is untouched: the groups message still deals into Meet links.
  await W.say(code, lead, { t: 'groups', links: ['https://meet.google.com/abc-defg-hij'] });
  assert.ok(W.object(code).room.room.groups, 'the Meet groups still deal');
  // Negative controls: the opts gate it, and the client lib draws nothing for a room not in person.
  const rm = blank(); rm.on = true; rm.host = 'h';
  assert.ok(apply(rm, { pid: 'h', present: [{ id: 'a', name: 'A' }] }, { t: 'tables' }, 1, {}).error);
  assert.equal(apply(rm, { pid: 'h', present: [{ id: 'a', name: 'A' }] }, { t: 'tables' }, 1, { inperson: true }).error, undefined);
  assert.equal('tables' in publicRoom(blank(), null, 1), false);
  const mk = { on: true, inperson: false, tables: { prompt: '', marks: [{ mark: 'A', size: 2 }], debrief: null } };
  assert.equal(RT.projector(mk), null);
  assert.equal(RT.phone(mk, { mark: 'A', size: 2, notes: [] }), null);
  assert.equal(tableOf(blank(), 'a'), null, 'no groups, no table');
});

test('the pages draw it: the stage views, the phone card, the leader’s form, and the libraries load before use', () => {
  for (const f of ['stage/index.html', 'addon/stage/index.html']) {
    const h = read(f);
    for (const v of ['tables', 'tablesdebrief']) assert.match(h, new RegExp('data-view="' + v + '"'), f + ' ' + v);
    assert.ok(h.indexOf('room-tables-lib.js') > 0 && h.indexOf('room-tables-lib.js') < h.indexOf('room-lib.js'), f + ' loads it first');
  }
  for (const f of ['room/index.html', 'addon/index.html']) assert.ok(read(f).indexOf('room-tables-lib.js') > 0, f);
  const st = read('assets/addon-stage.js');
  assert.match(st, /view\.mode === 'tables'\) drawTables\(view\)/);
  assert.match(st, /view\.mode === 'tablesdebrief'\) drawDebrief\(view\)/);
  const src = read('assets/open-room.js');
  assert.match(src, /table: function \(t\) \{ myTable = t;/);
  assert.match(src, /tablesHost: function \(t\) \{ tablesLead = t;/);
  const key = /var key = JSON\.stringify\(\[picking,([^\n]*)\]\);\n      if \(key === nowKey\) return;/.exec(src);
  for (const p of ['room.tables', 'myTable', 'tablesLead', 'pairedHere']) assert.ok(key[1].includes(p), 'the signature has ' + p);
  const lead = body(src, 'tablesControls');
  for (const w of ['Make groups', 'Send to groups', "'Debrief '", 'Back to groups', 'End table groups', 'RT.MIN', 'RT.sizeOf']) assert.ok(lead.includes(w), w);
  assert.doesNotMatch(lead, /Meet|link/i, 'no call, so no links');
  const card = body(src, 'tableCard');
  assert.match(card, /room-table-mark/);
  assert.match(card, /Add a note for your group/);
  assert.match(read('assets/room-client.js'), /m\.t === 'table' && on\.table/);
  // Words on screen stay essential: no explanatory sentence in the new controls.
  assert.doesNotMatch(lead + card, /so that|in order to|will be|you can /i);
});
