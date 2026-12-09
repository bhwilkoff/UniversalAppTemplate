import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const lib = createRequire(import.meta.url)('../../assets/rooms-view-lib.js');
const root = new URL('../../', import.meta.url);
const read = (p) => readFileSync(new URL(p, root), 'utf8');

const U1 = '11111111-1111-4111-8111-111111111111', U2 = '22222222-2222-4222-8222-222222222222';
const WB = '33333333-3333-4333-8333-333333333333';

test('a room is found by its call’s meeting code, from its Meet address only', () => {
  assert.equal(lib.meetCode('https://meet.google.com/abc-defg-hij'), 'abc-defg-hij');
  assert.equal(lib.meetCode('https://meet.google.com/abc-defg-hij?authuser=1'), 'abc-defg-hij');
  assert.equal(lib.meetCode('https://evil.example/abc-defg-hij'), null);
  assert.equal(lib.meetCode(null), null);
});

test('Meet is asked for the conference going on now, and who has not left it', () => {
  const r = decodeURIComponent(lib.recordsUrl('abc-defg-hij'));
  assert.match(r, /^https:\/\/meet\.googleapis\.com\/v2\/conferenceRecords\?/);
  assert.match(r, /space\.meeting_code = "abc-defg-hij" AND end_time IS NULL/);
  assert.equal(lib.recordsUrl('abc"-x'), null);
  const p = decodeURIComponent(lib.participantsUrl('conferenceRecords/abc-123'));
  assert.match(p, /^https:\/\/meet\.googleapis\.com\/v2\/conferenceRecords\/abc-123\/participants\?pageSize=100&filter=latest_end_time IS NULL$/);
  assert.equal(lib.participantsUrl('../spaces/x'), null);
  assert.equal(lib.liveRecord({ conferenceRecords: [{ name: 'conferenceRecords/old', endTime: 'x' }, { name: 'conferenceRecords/now' }] }), 'conferenceRecords/now');
  assert.equal(lib.liveRecord({}), null);
});

test('Meet’s participants become people: a Google ID when signed in, and Meet’s name', () => {
  const got = lib.inCall({ participants: [
    { name: 'p/1', signedinUser: { user: 'users/1234', displayName: 'Ana Ruiz' } },
    { name: 'p/2', signedinUser: { user: 'users/1234', displayName: 'Ana Ruiz' } },
    { name: 'p/3', anonymousUser: { displayName: 'Guest Kofi' } },
    { name: 'p/4', phoneUser: { displayName: '+1 555' } },
    { name: 'p/5', signedinUser: { user: 'users/9', displayName: 'Gone' }, latestEndTime: '2026-12-04T10:00:00Z' }
  ] });
  assert.deepEqual(got, [
    { googleId: '1234', name: 'Ana Ruiz', kind: 'signedin' },
    { googleId: null, name: 'Guest Kofi', kind: 'anonymous' },
    { googleId: null, name: '+1 555', kind: 'phone' }
  ]);
  assert.deepEqual(lib.inCall(null), []);
});

test('Meet is read every twenty seconds while rooms run, slower after failures, never without a token or after a refusal', () => {
  assert.equal(lib.nextPoll({ running: true, token: 't' }), 20000);
  assert.equal(lib.nextPoll({ running: true, token: 't', failures: 1 }), 40000);
  assert.equal(lib.nextPoll({ running: true, token: 't', failures: 2 }), 80000);
  assert.equal(lib.nextPoll({ running: true, token: 't', failures: 9 }), 120000);
  assert.equal(lib.nextPoll({ running: false, token: 't' }), null);
  assert.equal(lib.nextPoll({ running: true, token: null }), null);
  assert.equal(lib.nextPoll({ running: true, token: 't', stopped: true }), null);
  assert.equal(lib.afterError(403), 'stop');
  assert.equal(lib.afterError(401), 'stop');
  assert.equal(lib.afterError(429), 'later');
  assert.equal(lib.afterError(500), 'later');
});

test('an unknown Google account is asked about once', () => {
  const readings = { r1: [{ googleId: 'a' }, { googleId: null }], r2: [{ googleId: 'b' }, { googleId: 'a' }] };
  assert.deepEqual(lib.unknownIds(readings, {}), ['a', 'b']);
  assert.deepEqual(lib.unknownIds(readings, { a: 'u1', b: null }), []);
});

const room = { id: 'r1', group_members: [{ user_id: 'ana' }, { user_id: 'kofi' }, { user_id: 'lee' }] };

test('with Meet’s list, a room says who is in the call, who has not opened Human Shaped, and who has not arrived', () => {
  const presence = { ana: [{ room: 'r1' }], lee: [{ room: null }] };
  const meet = [{ googleId: 'g-ana', name: 'Ana' }, { googleId: 'g-kofi', name: 'Kofi M' }, { googleId: 'g-ben', name: 'Ben' }, { googleId: null, name: 'Guest 7' }, { googleId: 'g-x', name: 'Sam' }];
  const google = { 'g-ana': 'ana', 'g-kofi': 'kofi', 'g-ben': 'ben', 'g-x': null };
  const p = lib.presenceOf(room, presence, meet, google);
  assert.equal(p.source, 'meet');
  assert.deepEqual(p.inCall, ['ana', 'kofi']);
  assert.deepEqual(p.notOpened, ['kofi']);
  assert.deepEqual(p.missing, ['lee']);
  assert.deepEqual(p.visiting, ['ben']);
  assert.deepEqual(p.others, ['Guest 7', 'Sam']);
  const w = lib.presenceWords(p, (id) => id[0].toUpperCase() + id.slice(1));
  assert.equal(w.line, '2 of 3 in the call');
  assert.deepEqual(w.notes.map((n) => n.text), ['Kofi has not opened Human Shaped', 'Lee is not in the call yet', 'Ben is visiting', 'Also in the call: Guest 7 and Sam']);
});

test('a panel open in the room counts as in its call, even before Meet’s list has them', () => {
  const p = lib.presenceOf(room, { lee: [{ room: 'r1' }] }, [], {});
  assert.deepEqual(p.inCall, ['lee']);
  assert.deepEqual(p.notOpened, []);
  assert.deepEqual(p.missing, ['ana', 'kofi']);
});

test('without Meet’s list, presence falls back to open panels, in the old words', () => {
  const p = lib.presenceOf(room, { ana: [{ room: 'r1' }] }, null, null);
  assert.equal(p.source, 'addon');
  assert.deepEqual(p.inCall, ['ana']);
  assert.deepEqual(p.notOpened, []);
  assert.deepEqual(lib.presenceWords(p), { line: '1 of 3 there', notes: [] });
});

test('a room marks one answer, its workbook, its board, or a member’s app, and nothing else', () => {
  assert.ok(lib.pickOk({ kind: 'answer', workbook: WB, block: 'b2' }));
  assert.ok(lib.pickOk({ kind: 'workbook', workbook: WB }));
  assert.ok(lib.pickOk({ kind: 'board' }));
  assert.ok(lib.pickOk({ kind: 'app', user: U1 }));
  assert.ok(!lib.pickOk({ kind: 'answer', workbook: WB }));
  assert.ok(!lib.pickOk({ kind: 'board', url: 'https://x' }));
  assert.ok(!lib.pickOk({ kind: 'app', user: 'not-a-uuid' }));
  assert.ok(!lib.pickOk({ kind: 'video' }));
  assert.ok(!lib.pickOk(null));
  assert.ok(lib.samePick({ kind: 'app', user: U1 }, { kind: 'app', user: U1 }));
  assert.ok(!lib.samePick({ kind: 'app', user: U1 }, { kind: 'app', user: U2 }));
});

test('a room’s choices come from what it made', () => {
  const items = [{ workbook: WB, block: 'b1', q: 'What would you charge?', a: 'Per seat' }, { workbook: WB, block: 'b2', q: 'Why?', a: '' }, { workbook: WB, block: 'b3', q: 'Who pays?', a: 'Schools' }];
  const c = lib.pickChoices({ items, board: true, members: [U1, U2], apps: { [U1]: 'https://a.github.io/', [U2]: '' }, you: U1, nameOf: () => 'Bea' });
  assert.deepEqual(c.map((x) => x.label), ['Our answer to “What would you charge?”', 'Our answer to “Who pays?”', 'Our whole workbook', 'Our board', 'My app']);
  assert.ok(c.every((x) => lib.pickOk(x.pick)));
  assert.deepEqual(lib.pickChoices({}), []);
  assert.equal(lib.pickLabel({ kind: 'answer', workbook: WB, block: 'b1' }, items), 'Their answer to “What would you charge?”');
  assert.equal(lib.pickLabel({ kind: 'app', user: U2 }, items, () => 'Bea'), 'Bea’s app');
  assert.equal(lib.pickLabel(null), null);
});

test('the debrief puts up rooms that marked something first, one at a time, in room order', () => {
  const rooms = [{ id: 'c', name: 'Room 10', pick: { kind: 'board' } }, { id: 'a', name: 'Room 2', pick: null }, { id: 'b', name: 'Room 1', pick: { kind: 'board' } }, { id: 'd', name: 'Pricing', pick: null }];
  const order = lib.debriefOrder(rooms);
  assert.deepEqual(order, ['b', 'c', 'd', 'a']);
  assert.equal(lib.nextRoom(order, {}, null), 'b');
  assert.equal(lib.nextRoom(order, { b: true }, 'b'), 'c');
  assert.equal(lib.nextRoom(order, { b: true, c: true, d: true }, 'd'), 'a');
  assert.equal(lib.nextRoom(order, { c: true }, 'a'), 'b');
  assert.equal(lib.nextRoom(order, { b: true, c: true }, 'b'), 'd');
  assert.equal(lib.nextRoom(order, { a: true, b: true, c: true, d: true }, 'd'), null);
});

test('the footer counts rooms that answered each question, among rooms given it', () => {
  const W2 = '44444444-4444-4444-8444-444444444444';
  const rooms = [
    { id: 'a', workbook: WB, items: [{ workbook: WB, block: 'b1', a: 'x' }, { workbook: WB, block: 'b2', a: 'y' }] },
    { id: 'b', workbook: WB, items: [{ workbook: WB, block: 'b1', a: 'x' }, { workbook: WB, block: 'b2', a: '' }] },
    { id: 'c', workbook: W2, items: [] }
  ];
  const qs = [{ workbook: WB, block: 'b1', q: 'Price?' }, { workbook: WB, block: 'b2', q: 'Why?' }];
  assert.deepEqual(lib.answerCounts(rooms, qs), [{ label: 'Q1', q: 'Price?', n: 2, of: 2 }, { label: 'Q2', q: 'Why?', n: 1, of: 2 }]);
});

test('the stage’s cards show presence only from the leader’s panel, and the marked thing only at the debrief', () => {
  const r = [{ id: 'r1', name: 'Room 1', prompt: 'Price it', members: ['ana', 'kofi', 'lee'], items: [{ workbook: WB, block: 'b1', q: 'Price?', a: 'Per seat' }], pick: { kind: 'board' } }];
  const nameOf = (id) => ({ ana: 'Ana', kofi: 'Kofi', lee: 'Lee', ben: 'Ben' })[id] || 'Someone';
  const who = { r1: { inCall: ['ana', 'kofi'], open: ['ana'], notOpened: ['kofi'], missing: ['lee'], visiting: ['ben'], others: ['Guest 7'], total: 3 } };
  const run = lib.cards({ phase: 'running', rooms: r, who, nameOf, places: { r1: { text: 'Step 3 of 4' } }, help: { r1: true }, endsAt: 5 });
  assert.equal(run.phase, 'running');
  assert.deepEqual(run.rooms[0].people.map((p) => p.state), ['in', 'notopen', 'missing', 'visiting', 'other']);
  assert.equal(run.rooms[0].board, 'Step 3 of 4');
  assert.equal(run.rooms[0].asking, true);
  assert.equal(run.rooms[0].pick, undefined);
  const plain = lib.cards({ phase: 'running', rooms: r, nameOf });
  assert.deepEqual(plain.rooms[0].people, [{ name: 'Ana', state: null }, { name: 'Kofi', state: null }, { name: 'Lee', state: null }]);
  assert.equal(plain.rooms[0].asking, undefined);
  const back = lib.cards({ phase: 'debrief', rooms: r, who, nameOf, places: { r1: { text: 'Step 3 of 4' } }, help: { r1: true }, shown: { r1: true } });
  assert.equal(back.rooms[0].pick, 'Their board');
  assert.equal(back.rooms[0].shown, true);
  assert.equal(back.rooms[0].board, undefined);
  assert.equal(back.rooms[0].asking, undefined);
  assert.deepEqual(back.rooms[0].people.map((p) => p.state), [null, null, null]);
  assert.deepEqual(back.rooms[0].answers, []);
  const two = [{ workbook: WB, block: 'b1', q: 'Price?', a: 'Per seat' }, { workbook: WB, block: 'b2', q: 'Who?', a: 'Schools' }];
  const one = lib.cards({ phase: 'debrief', nameOf, rooms: [{ id: 'r', name: 'Room 2', members: [], items: two, pick: { kind: 'answer', workbook: WB, block: 'b2' } }] });
  assert.deepEqual(one.rooms[0].answers, [{ q: 'Who?', a: 'Schools' }]);
  assert.equal(one.rooms[0].pick, 'Their answer to “Who?”');
  const none = lib.cards({ phase: 'debrief', nameOf, rooms: [{ id: 'r', name: 'Room 2', members: [], items: two, pick: null }] });
  assert.equal(none.rooms[0].answers.length, 2);
  assert.equal(none.rooms[0].pick, null);
});

test('a room’s answer to what it was asked leads its card, and the debrief puts answering rooms first (B2)', () => {
  const nameOf = () => 'Someone';
  const rooms = [
    { id: 'a', name: 'Room 1', members: [], items: [], pick: null, reply: null },
    { id: 'b', name: 'Room 2', members: [], items: [{ workbook: WB, block: 'b1', q: 'Price?', a: 'Per seat' }], pick: null, reply: { q: 'Which price first?', a: 'Flat' } },
    { id: 'c', name: 'Room 3', members: [], items: [], pick: null, reply: { q: 'Which price first?', each: ['Flat', 'Per seat'] } }
  ];
  assert.deepEqual(lib.debriefOrder(rooms), ['b', 'c', 'a']);
  const back = lib.cards({ phase: 'debrief', rooms, nameOf });
  const b = back.rooms.filter((x) => x.id === 'b')[0], c = back.rooms.filter((x) => x.id === 'c')[0];
  assert.deepEqual(b.answers[0], { q: 'Which price first?', a: 'Flat' });
  assert.equal(b.pick, 'Their answer to “Which price first?”');
  assert.deepEqual(c.answers, [{ q: 'Which price first?', a: 'Flat' }, { q: 'Which price first?', a: 'Per seat' }], 'each person’s answer, with no names');
  const run = lib.cards({ phase: 'running', rooms, nameOf });
  assert.deepEqual(run.rooms.filter((x) => x.id === 'b')[0].answers.map((x) => x.a), ['Flat', 'Per seat']);
});

test('the panel and the stage read Meet only through this library', () => {
  const panel = read('assets/meet-presence.js');
  assert.match(panel, /var R = window\.RoomsViewLib/);
  assert.match(panel, /R\.recordsUrl/);
  assert.match(panel, /R\.nextPoll/);
  assert.doesNotMatch(read('assets/addon-stage.js'), /meet\.googleapis\.com/);
  assert.doesNotMatch(read('assets/addon.js'), /meet\.googleapis\.com/);
});

// Real call, December 4, 2026: a guest sat in a saved-link room while the
// leader's list said "0 of 1 in the call". Meet shows only the calls this app
// created, so no conference record is no reading, never an empty room.
test('a room with no Meet record has no reading, not an empty call', async () => {
  const { readFileSync } = await import('node:fs');
  const src = readFileSync(new URL('../../assets/meet-presence.js', import.meta.url), 'utf8');
  assert.match(src, /if \(!recs\.length\) return undefined;/);
  assert.match(src, /if \(r !== undefined\) \{ next\[g\.id\] = r\.people;/);
});

// Meet's notifyMainStage takes fewer than 1,000,000 characters
// (research/drive-content-type/research-meet-launch.md). The rooms view is
// capped at every level, so even forty rooms with every field at its cap
// stays far below it (measured December 4, 2026: 100,194 characters).
test('the rooms view always fits one stage message', async () => {
  const { createRequire } = await import('node:module');
  const A = createRequire(import.meta.url)('../../assets/addon-lib.js');
  const L = (n) => 'é'.repeat(n);
  const big = { phase: 'running', endsAt: 1, rooms: Array.from({ length: 60 }, () => ({ id: L(80), name: L(200), prompt: L(2000),
    people: Array.from({ length: 50 }, () => ({ name: L(200), state: 'notOpened' })), answers: Array.from({ length: 20 }, () => ({ q: L(500), a: L(5000) })),
    more: 500, board: L(500), asking: true, pick: L(500) })), questions: Array.from({ length: 30 }, () => ({ label: L(200), q: L(1000), n: 3, of: 8 })) };
  const msg = A.stageMessage({ mode: 'rooms', part: null, rooms: A.roomsOf(big) }, false, false, null, false, null);
  assert.ok(msg.length < 200000, msg.length + ' characters');
});

test('You takes the plural verb: "You are visiting", never "You is visiting"', () => {
  const w = lib.presenceWords({ source: 'meet', inCall: [], notOpened: ['me'], missing: [], visiting: ['me'], others: [], total: 1 }, (x) => (x === 'me' ? 'You' : x));
  assert.deepEqual(w.notes.map((x) => x.text), ['You have not opened Human Shaped', 'You are visiting']);
  const one = lib.presenceWords({ source: 'meet', inCall: [], notOpened: [], missing: [], visiting: ['ana'], others: [], total: 1 }, (x) => 'Ana');
  assert.equal(one.notes[0].text, 'Ana is visiting');
});

// Real call, December 4, 2026: with nothing marked, the leader's row read only
// "Room 1 (2)".
test('a room’s line in Each room’s work says who is in it and what it shows, in words', () => {
  assert.equal(lib.workLine(2, null, false), '2 people, nothing marked yet');
  assert.equal(lib.workLine(1, null, true), '1 person, nothing marked');
  assert.equal(lib.workLine(3, 'Their board', true), '3 people, shows their board');
  assert.equal(lib.workLine(2, 'Bea’s app', false), '2 people, shows Bea’s app');
  const src = read('assets/addon.js');
  assert.doesNotMatch(src, /g\.name \+ ' \(' \+ \(g\.group_members/, 'no bare count in brackets');
  assert.match(src, /RV\.workLine\(\(g\.group_members \|\| \[\]\)\.length, label, debrief\)/);
});
