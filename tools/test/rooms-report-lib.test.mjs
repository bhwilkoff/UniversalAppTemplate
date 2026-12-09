import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const lib = createRequire(import.meta.url)('../../assets/rooms-report-lib.js');

const A = 'aaaaaaaa-0000-4000-8000-000000000001', B = 'aaaaaaaa-0000-4000-8000-000000000002', C = 'aaaaaaaa-0000-4000-8000-000000000003', LEAD = 'aaaaaaaa-0000-4000-8000-0000000000ff';
const names = { [A]: 'Ana', [B]: 'Kofi', [C]: 'Lee', [LEAD]: 'Ben' };
const nameOf = (id) => names[id] || '';
const here = (user, room, at) => ({ kind: 'here', user_id: user, detail: 'room:' + room, at });

test('minutes in a room are the here rows that name it, one a minute, for each person', () => {
  const m = lib.minutesByRoom([here(A, 'r1', '2026-12-04T13:01:00Z'), here(A, 'r1', '2026-12-04T13:02:00Z'), here(B, 'r1', '2026-12-04T13:02:00Z'),
    here(A, 'r2', '2026-12-04T13:03:00Z'), { kind: 'here', user_id: C, detail: null, at: '2026-12-04T13:02:00Z' }, { kind: 'reaction', user_id: C, detail: 'room:r1' }]);
  assert.deepEqual(m, { r1: { [A]: 2, [B]: 1 }, r2: { [A]: 1 } });
});

test('launches are told apart by when their rooms ended, and each starts at its own rooms signal', () => {
  const groups = [
    { id: 'r1', name: 'Room 1', breakout: true, ended_at: '2026-12-04T13:20:00Z' },
    { id: 'r2', name: 'Room 2', breakout: true, ended_at: '2026-12-04T13:20:00Z' },
    { id: 'r3', name: 'Pricing', breakout: true, ended_at: null },
    { id: 'standing', name: 'Builders', breakout: false, ended_at: null }
  ];
  const signals = [{ kind: 'rooms', created_at: '2026-12-04T13:05:00Z' }, { kind: 'together', created_at: '2026-12-04T13:18:00Z' }, { kind: 'rooms', created_at: '2026-12-04T13:30:00Z' }];
  const l = lib.launchesOf(groups, signals);
  assert.equal(l.length, 2);
  assert.deepEqual(l[0].groups.map((g) => g.id), ['r1', 'r2']);
  assert.equal(l[0].startedAt, '2026-12-04T13:05:00.000Z');
  assert.deepEqual(l[1].groups.map((g) => g.id), ['r3']);
  assert.equal(l[1].startedAt, '2026-12-04T13:30:00.000Z');
});

test('a call for help belongs to the room the asker was in during that launch', () => {
  const groups = [
    { id: 'r1', name: 'Room 1', breakout: true, ended_at: '2026-12-04T13:20:00Z', group_members: [{ user_id: A }] },
    { id: 'r3', name: 'Room 1', breakout: true, ended_at: '2026-12-04T13:50:00Z', group_members: [{ user_id: B }, { user_id: A }] }
  ];
  const l = lib.launchesOf(groups, []);
  assert.equal(lib.roomOfRequest({ user_id: A, body: 'Room 1', created_at: '2026-12-04T13:10:00Z' }, l), 'r1');
  assert.equal(lib.roomOfRequest({ user_id: A, body: 'Room 1', created_at: '2026-12-04T13:40:00Z' }, l), 'r3');
  assert.equal(lib.roomOfRequest({ user_id: C, body: 'Room 1', created_at: '2026-12-04T13:40:00Z' }, l), 'r3', 'by the name it gives when the asker is not a member');
  assert.equal(lib.roomOfRequest({ user_id: A, body: 'Room 1', created_at: '2026-12-04T14:40:00Z' }, l), null);
});

test('the report: people with their minutes, nobody marked absent, a visiting leader apart, help, the mark, the recording, and the work', () => {
  const groups = [
    { id: 'r1', name: 'Pricing', prompt: 'Agree on one price', breakout: true, ended_at: '2026-12-04T13:20:00Z', show_pick: { kind: 'board' }, record_asked: true, group_members: [{ user_id: A }, { user_id: C }] },
    { id: 'r2', name: 'Onboarding', breakout: true, ended_at: '2026-12-04T13:20:00Z', show_pick: null, record_asked: true, group_members: [{ user_id: B }] }
  ];
  const events = [here(A, 'r1', '2026-12-04T13:06:00Z'), here(A, 'r1', '2026-12-04T13:07:00Z'), here(B, 'r1', '2026-12-04T13:06:00Z'),
    here(B, 'r2', '2026-12-04T13:08:00Z'), here(LEAD, 'r1', '2026-12-04T13:09:00Z')];
  const requests = [
    { id: 'h1', kind: 'help', user_id: A, body: 'Pricing', state: 'done', going_by: LEAD, created_at: '2026-12-04T13:08:00Z' },
    { id: 'q1', kind: 'question', user_id: A, body: 'Why?', state: 'waiting', created_at: '2026-12-04T13:08:00Z' }
  ];
  const out = lib.report({ groups, events, requests, signals: [{ kind: 'rooms', created_at: '2026-12-04T13:05:00Z' }],
    recordings: [{ id: 'rec1', group_id: 'r1', started_at: '2026-12-04T13:06:00Z', drive_url: 'https://drive.google.com/file/d/abcdefghijkl/view' }],
    declined: [{ group_id: 'r2' }],
    answers: [{ group_id: 'r1', workbook_id: 'w1', value: { text: 'Per seat' } }, { group_id: 'r2', workbook_id: 'w1', value: { text: '  ' } }],
    boards: [{ group_id: 'r1' }], leaders: [LEAD], nameOf });
  assert.equal(out.length, 1);
  const [onb, pr] = out[0].rooms;
  assert.equal(onb.name, 'Onboarding');
  assert.deepEqual(pr.people, [{ id: A, minutes: 2 }, { id: B, minutes: 1 }, { id: C, minutes: 0 }], 'Kofi was moved out after a minute; Lee has no minutes and is not called absent');
  assert.deepEqual(pr.visits, [{ id: LEAD, minutes: 1 }]);
  assert.deepEqual(pr.help, [{ id: 'h1', by: A, at: '2026-12-04T13:08:00Z', goingBy: LEAD, answered: true }]);
  assert.deepEqual(pr.pick, { kind: 'board' });
  assert.deepEqual(pr.recording, { kind: 'recorded', ids: ['rec1'] });
  assert.deepEqual(pr.workbooks, ['w1']);
  assert.equal(pr.board, true);
  assert.deepEqual(onb.recording, { kind: 'declined', ids: [] });
  assert.deepEqual(onb.workbooks, [], 'a blank answer is not work');
  assert.equal(onb.board, false);
});

test('the report keeps each room’s answer and every message both ways, in order (B2 to B4)', () => {
  const g = { id: 'r1', name: 'Room 1', breakout: true, ended_at: '2026-12-09T15:30:00Z', group_members: [{ user_id: A }] };
  const posts = [
    { group_id: 'r1', kind: 'reply', user_id: LEAD, body: 'Take five more', created_at: '2026-12-09T15:12:00Z' },
    { group_id: 'r1', kind: 'say', user_id: A, body: 'We need five more minutes', created_at: '2026-12-09T15:10:00Z' },
    { group_id: 'r1', kind: 'answer', user_id: A, body: 'Per seat', check_id: null, created_at: '2026-12-09T15:05:00Z', updated_at: '2026-12-09T15:20:00Z' },
    { group_id: 'other', kind: 'say', user_id: B, body: 'Not this room', created_at: '2026-12-09T15:11:00Z' }
  ];
  const room = lib.report({ groups: [g], signals: [], posts, nameOf })[0].rooms[0];
  assert.deepEqual(room.messages.map((m) => [m.kind, m.by, m.body]), [['say', A, 'We need five more minutes'], ['reply', LEAD, 'Take five more']]);
  assert.deepEqual([room.answer.by, room.answer.body, room.answer.at], [A, 'Per seat', '2026-12-09T15:20:00Z']);
  assert.equal(lib.messageLine(room.messages[0], nameOf, () => '3:10 PM'), 'Ana at 3:10 PM: We need five more minutes');
  assert.equal(lib.messageLine({ kind: 'say', by: null, body: 'Hi', at: 'x' }, nameOf, null), 'Someone in the room: Hi');
  assert.equal(lib.report({ groups: [g], signals: [], nameOf })[0].rooms[0].answer, null);
});

test('no rooms asked to record say nothing about recording', () => {
  assert.equal(lib.recordingOf({ id: 'r1', record_asked: false }, [], []), null);
  assert.deepEqual(lib.recordingOf({ id: 'r1', record_asked: true }, [], []), { kind: 'asked', ids: [] });
});

test('what a room marked, and a call for help, in words', () => {
  assert.equal(lib.pickWords({ kind: 'answer', workbook: 'w1', block: 'b1' }, { 'w1:b1': 'Who pays?' }), 'Their answer to “Who pays?”');
  assert.equal(lib.pickWords({ kind: 'app', user: A }, {}, nameOf), 'Ana’s app');
  assert.equal(lib.pickWords(null), null);
  const clock = () => '1:08 PM';
  assert.equal(lib.helpLine({ by: A, at: 'x', goingBy: LEAD, answered: true }, nameOf, clock), 'Ana asked at 1:08 PM · Ben went · Answered');
  assert.equal(lib.helpLine({ by: A, at: 'x', goingBy: null, answered: false }, nameOf, clock), 'Ana asked at 1:08 PM');
});

test('nothing in the report reads talk time, words, or captions', async () => {
  const fs = await import('node:fs');
  const src = fs.readFileSync(new URL('../../assets/rooms-report-lib.js', import.meta.url), 'utf8').replace(/^\s*\/\/.*$/gm, '');
  assert.doesNotMatch(src, /session_talk|session_words|session_captions|spoke|talk/i);
});

test('a leader dealt into a room as a guest is a visit, never one of its people (real call, December 4, 2026)', () => {
  const groups = [{ id: 'r1', name: 'Room 2', breakout: true, ended_at: '2026-12-04T13:20:00Z', group_members: [{ user_id: A }, { user_id: LEAD }] }];
  const one = lib.report({ groups, events: [here(LEAD, 'r1', '2026-12-04T13:06:00Z'), here(A, 'r1', '2026-12-04T13:06:00Z')], leaders: [LEAD], nameOf })[0].rooms[0];
  assert.deepEqual(one.people.map((p) => p.id), [A]);
  assert.deepEqual(one.visits, [{ id: LEAD, minutes: 1 }]);
  const none = lib.report({ groups, events: [], leaders: [LEAD], nameOf })[0].rooms[0];
  assert.deepEqual(none.people.map((p) => p.id), [A]);
  assert.deepEqual(none.visits, [], 'a leader dealt in who never went is nowhere');
});

test('many launches: newest first, the newest open, each folded one named by its time and rooms', () => {
  const groups = [];
  for (let i = 0; i < 27; i++) groups.push({ id: 'g' + i, name: 'Room 1', breakout: true, ended_at: new Date(Date.UTC(2026, 11, 4, 13, i * 2 + 1)).toISOString() });
  groups.push({ id: 'g27b', name: 'Room 2', breakout: true, ended_at: groups[26].ended_at });
  const signals = groups.map((g, i) => ({ kind: 'rooms', created_at: new Date(Date.UTC(2026, 11, 4, 13, i * 2)).toISOString() }));
  const shown = lib.newestFirst(lib.report({ groups, signals, nameOf }));
  assert.equal(shown.length, 27);
  assert.equal(shown[0].rooms.length, 2, 'the newest launch is first');
  assert.ok(Date.parse(shown[0].endedAt) > Date.parse(shown[1].endedAt));
  const clock = (t) => new Date(t).toISOString().slice(11, 16);
  assert.equal(lib.launchLine(shown[0], clock), 'Launched at 13:52, 2 rooms');
  assert.equal(lib.launchLine(shown[26], clock), 'Launched at 13:00, 1 room');
  assert.equal(lib.launchLine({ startedAt: null, rooms: [{}, {}, {}] }, clock), 'Rooms, 3 rooms');
});

// Final real-call recheck, December 4, 2026: every card read "Add-on open"
// although nobody went into a room's call.
test('a room’s card heads its minutes only when that room’s own rows name it', async () => {
  const { readFileSync } = await import('node:fs');
  const groups = [{ id: 'r1', name: 'Pricing', breakout: true, ended_at: null, group_members: [{ user_id: A }] }, { id: 'r2', name: 'Room 2', breakout: true, ended_at: null, group_members: [{ user_id: B }] }];
  // Time in the main call names no room, and counts for none.
  const events = [{ kind: 'here', user_id: A, detail: null, at: '2026-12-04T13:01:00Z' }, { kind: 'here', user_id: B, detail: null, at: '2026-12-04T13:01:00Z' }, here(B, 'r2', '2026-12-04T13:02:00Z')];
  const [launch] = lib.report({ groups, events, nameOf });
  const [r1, r2] = launch.rooms;
  assert.equal(lib.peopleHead(r1), null, 'nobody opened Human Shaped in Pricing’s call: no heading');
  assert.equal(lib.peopleHead(r2), 'Human Shaped open in this room');
  assert.equal(lib.peopleHead({ people: [] }), null);
  const src = readFileSync(new URL('../../assets/session.js', import.meta.url), 'utf8');
  assert.doesNotMatch(src, /session-room-people-head[\s\S]{0,120}'Add-on open'/, 'the report never heads a card with Add-on open');
  assert.match(src, /RoomsReportLib\.peopleHead\(r\)/);
});
