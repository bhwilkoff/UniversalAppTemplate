// Who came, from Meet's own records (ADDON-DESIGN.md, "Who came, from Meet's
// own records"): arrivals, drops, and wrong breakouts for the leader, and the
// run record's who-came-and-when, from participantSessions.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const req = createRequire(import.meta.url);
const M = req('../../assets/meet-attendance-lib.js');
const RR = req('../../assets/run-record.js');
const read = (p) => readFileSync(new URL('../../' + p, import.meta.url), 'utf8');

const T0 = Date.parse('2026-12-09T15:00:00Z'), MIN = 60000;
const iso = (t) => new Date(t).toISOString();
const P = 'conferenceRecords/abc/participants/';

test('Meet is asked for every join of a call this app made, and nothing else', () => {
  assert.equal(M.allParticipantsUrl('conferenceRecords/abc'), 'https://meet.googleapis.com/v2/conferenceRecords/abc/participants?pageSize=100');
  assert.equal(M.sessionsUrl(P + 'p1'), 'https://meet.googleapis.com/v2/' + P + 'p1/participantSessions?pageSize=100');
  assert.equal(M.sessionsUrl('../spaces/x'), null);
  assert.equal(M.allParticipantsUrl('spaces/x'), null);
  assert.match(decodeURIComponent(M.recordsForCodeUrl('abc-defg-hij')), /conferenceRecords\?pageSize=10&filter=space\.meeting_code = "abc-defg-hij"$/);
  assert.equal(M.recordsForCodeUrl('abc"x'), null);
});

test('a 401, 403, or 404 stops the reads quietly; anything else tries later', () => {
  assert.equal(M.afterError(403), 'stop');
  assert.equal(M.afterError(404), 'stop');
  assert.equal(M.afterError(401), 'stop');
  assert.equal(M.afterError(500), 'later');
  assert.equal(M.afterError(undefined), 'later');
  assert.equal(M.QUIET, 'Meet shares who came only for calls Human Shaped made.');
});

test('joins are read again only for a participant whose first join or last leave changed', () => {
  const body = { participants: [
    { name: P + 'a', earliestStartTime: iso(T0), signedinUser: { user: 'users/1', displayName: 'Ada Lovelace' } },
    { name: P + 'b', earliestStartTime: iso(T0), latestEndTime: iso(T0 + 3 * MIN), anonymousUser: { displayName: 'Bo' } }
  ] };
  const cache = {};
  assert.deepEqual(M.needSessions(body, cache), [P + 'a', P + 'b']);
  M.keepSessions(cache, body, P + 'a', { participantSessions: [{ startTime: iso(T0) }] });
  M.keepSessions(cache, body, P + 'b', { participantSessions: [{ startTime: iso(T0 + MIN), endTime: iso(T0 + 3 * MIN) }, { startTime: iso(T0), endTime: iso(T0 + 30000) }] });
  assert.deepEqual(M.needSessions(body, cache), []);
  body.participants[1].latestEndTime = null;
  assert.deepEqual(M.needSessions(body, cache), [P + 'b'], 'a rejoin is read again');
  const people = M.people(body, cache);
  assert.equal(people.length, 2);
  assert.deepEqual(people[0], { googleId: '1', name: 'Ada Lovelace', kind: 'signedin', spans: [[T0, null]] });
  assert.deepEqual(people[1].spans, [[T0, T0 + 30000], [T0 + MIN, T0 + 3 * MIN]], 'sorted, and the cache stands until read again');
});

test('one Google account in two participant entries is one person', () => {
  const body = { participants: [
    { name: P + 'a', earliestStartTime: iso(T0), latestEndTime: iso(T0 + MIN), signedinUser: { user: 'users/1', displayName: 'Ada' } },
    { name: P + 'a2', earliestStartTime: iso(T0 + 2 * MIN), signedinUser: { user: 'users/1', displayName: 'Ada' } }
  ] };
  const people = M.people(body, {});
  assert.equal(people.length, 1);
  assert.deepEqual(people[0].spans, [[T0, T0 + MIN], [T0 + 2 * MIN, null]]);
});

test('the control center says who arrived late, who left, and who is in the wrong breakout', () => {
  const rooms = [{ id: 'r1', name: 'Room 1', members: ['ada', 'bo', 'cy'] }, { id: 'r2', name: 'Room 2', members: ['di'] }];
  const names = { ada: 'Ada', bo: 'Bo', cy: 'Cy', di: 'Di' };
  const people = {
    r1: [
      { googleId: 'g-ada', name: 'Ada L', spans: [[T0 + 6 * MIN, null]] },
      { googleId: 'g-bo', name: 'Bo', spans: [[T0, T0 + 8 * MIN]] },
      { googleId: 'g-cy', name: 'Cy', spans: [[T0 + 30000, null]] },
      { googleId: 'g-di', name: 'Di', spans: [[T0 + MIN, null]] }
    ],
    r2: []
  };
  const google = { 'g-ada': 'ada', 'g-bo': 'bo', 'g-cy': 'cy', 'g-di': 'di' };
  const out = M.roomNotes({ rooms, people, tie: (p) => google[p.googleId] || null, nameOf: (id) => names[id], launchedAt: T0, now: T0 + 9 * MIN });
  assert.deepEqual(out.r1.notes.map((n) => n.text), ['Ada arrived 3 min ago', 'Bo left 1 min ago', 'Di is here, placed in Room 2']);
  assert.deepEqual(out.r1.notes.map((n) => n.kind), ['arrived', 'left', 'wrong']);
  assert.deepEqual(out.r1.wrong, ['di']);
  assert.deepEqual(out.r2.notes, []);
  const later = M.roomNotes({ rooms, people, tie: (p) => google[p.googleId] || null, nameOf: (id) => names[id], launchedAt: T0, now: T0 + 20 * MIN });
  assert.ok(!later.r1.notes.some((n) => n.kind === 'arrived'), 'an arrival shows for ten minutes');
  const back = { r1: [{ googleId: 'g-cy', name: 'Cy', spans: [[T0, T0 + MIN], [T0 + 2 * MIN, null]] }], r2: [] };
  assert.deepEqual(M.roomNotes({ rooms, people: back, tie: (p) => google[p.googleId] || null, nameOf: (id) => names[id], launchedAt: T0, now: T0 + 2 * MIN + 10000 }).r1.notes.map((n) => n.text), ['Cy arrived just now'], 'a rejoin after a drop is an arrival');
});

test('an open room ties Meet names to typed names: whole names across every breakout, first names in its own', () => {
  const tie = M.nameTie([{ id: '0', members: [{ id: 'p1', name: 'Ada Lovelace' }, { id: 'p2', name: 'Bo Diddley' }] }, { id: '1', members: [{ id: 'p3', name: 'Cy Twombly' }] }]);
  assert.equal(tie({ name: 'ada lovelace' }, '1'), 'p1');
  assert.equal(tie({ name: 'Bo' }, '0'), 'p2');
  assert.equal(tie({ name: 'Bo' }, '1'), null);
  assert.equal(tie({ name: 'Guest 7' }, '0'), null);
});

test('a run record keeps who came by the name Meet shows and the minutes of each join, no account IDs', () => {
  const rec = RR.start({ title: 'A', at: T0 });
  RR.meet(rec, [{ googleId: '1', name: 'Ada', kind: 'signedin', spans: [[T0 + 2 * MIN, T0 + 58 * MIN]] }, { googleId: null, name: 'Bo', spans: [[T0 - 5 * MIN, null]] }]);
  assert.deepEqual(rec.meet, { people: [{ name: 'Ada', joins: [[2, 58]] }, { name: 'Bo', joins: [[0, null]] }] });
  assert.ok(!JSON.stringify(RR.out(rec)).includes('googleId'));
  assert.deepEqual(RR.out(rec).meet, rec.meet);
  const came = RR.came(RR.out(rec), 'en-US', 'UTC');
  assert.deepEqual(came, [{ name: 'Ada', line: '3:02 PM to 3:58 PM' }, { name: 'Bo', line: 'From 3:00 PM' }]);
  assert.deepEqual(RR.came({ startedAt: iso(T0) }), []);
});

test('records during a run are the ones still going or ended after it began', () => {
  const body = { conferenceRecords: [{ name: 'conferenceRecords/now' }, { name: 'conferenceRecords/mid', endTime: iso(T0 + MIN) }, { name: 'conferenceRecords/old', endTime: iso(T0 - MIN) }] };
  assert.deepEqual(M.recordsDuring(body, T0), ['conferenceRecords/now', 'conferenceRecords/mid']);
  assert.deepEqual(M.recordsDuring({}, T0), []);
});

test('every Meet read goes through MyDrive, and the panels load the lib with a fresh stamp', () => {
  const presence = read('assets/meet-presence.js');
  assert.ok(!/fetch\(/.test(presence), 'meet-presence.js reads Meet only through MyDrive');
  assert.match(presence, /MyDrive\.meetGet/);
  assert.match(read('assets/my-drive.js'), /meetGet/);
  for (const page of ['addon/index.html']) assert.match(read(page), /meet-attendance-lib\.js\?v=\w+/);
  assert.ok(!/talk ?time/i.test(read('assets/meet-attendance-lib.js').replace(/\/\/.*$/gm, '')), 'no talk time in code');
});

test('a run reads Meet once a minute, slower after failures, and stops when refused or when no record comes in ten minutes', () => {
  assert.equal(M.runNext({ found: true, failures: 0, startedAt: T0, now: T0 + 30 * MIN }), MIN);
  assert.equal(M.runNext({ found: true, failures: 1, startedAt: T0, now: T0 }), 2 * MIN);
  assert.equal(M.runNext({ found: true, failures: 9, startedAt: T0, now: T0 }), 4 * MIN);
  assert.equal(M.runNext({ found: false, startedAt: T0, now: T0 + 5 * MIN }), MIN);
  assert.equal(M.runNext({ found: false, startedAt: T0, now: T0 + 11 * MIN }), null);
  assert.equal(M.runNext({ stopped: true, found: true, startedAt: T0, now: T0 }), null);
});
