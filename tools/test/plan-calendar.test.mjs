import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const C = require('../../assets/plan-calendar.js');

const EV = { id: 'ev1', htmlLink: 'https://www.google.com/calendar/event?eid=x', start: { dateTime: '2026-12-15T22:00:00Z' },
  conferenceData: { entryPoints: [{ entryPointType: 'phone', uri: 'tel:+1' }, { entryPointType: 'video', uri: 'https://meet.google.com/abc-defg-hij' }] } };

function fake(status, body) {
  const calls = [];
  const f = (url, init) => { calls.push({ url, method: init.method, body: JSON.parse(init.body) }); return Promise.resolve({ ok: status < 300, status, json: () => Promise.resolve(body) }); };
  return { f, calls };
}

test('the event carries the session title, the invitation, its length, and asks for a Meet call', () => {
  const b = C.event({ title: '  Base rates ', details: 'Before: read', start: '2026-12-15T15:00:00-07:00', minutes: 45, zone: 'America/Denver' });
  assert.equal(b.summary, 'Base rates');
  assert.equal(b.description, 'Before: read');
  assert.equal(b.start.dateTime, '2026-12-15T22:00:00.000Z');
  assert.equal(b.end.dateTime, '2026-12-15T22:45:00.000Z');
  assert.equal(b.start.timeZone, 'America/Denver');
  assert.equal(b.conferenceData.createRequest.conferenceSolutionKey.type, 'hangoutsMeet');
});

test('an untitled session still has a title, and no start is refused', () => {
  assert.equal(C.event({ title: '', start: '2026-12-15T22:00:00Z' }).summary, 'Untitled session');
  assert.throws(() => C.event({ title: 'x', start: '' }), /Choose when/);
});

test('the call is read from the event: its Meet link, code, event id, and page', () => {
  assert.deepEqual(C.callOf(EV), { meet: 'https://meet.google.com/abc-defg-hij', code: 'abc-defg-hij', event: 'ev1', link: EV.htmlLink, start: '2026-12-15T22:00:00Z' });
  assert.equal(C.callOf({ id: 'x' }), null);
  assert.equal(C.callOf({ hangoutLink: 'https://meet.google.com/xyz-abcd-efg' }).code, 'xyz-abcd-efg');
});

test('make posts to the primary calendar with conference data on, and returns the call', async () => {
  const { f, calls } = fake(200, EV);
  const c = await C.make('tok', C.event({ title: 'S', start: '2026-12-15T22:00:00Z' }), f);
  assert.equal(c.code, 'abc-defg-hij');
  assert.equal(calls[0].method, 'POST');
  assert.match(calls[0].url, /calendars\/primary\/events\?conferenceDataVersion=1&sendUpdates=all$/);
});

test('update patches only title, invitation, and time, keeping the call', async () => {
  const { f, calls } = fake(200, EV);
  await C.update('tok', { event: 'ev1' }, C.event({ title: 'New', start: '2026-12-15T22:00:00Z' }), f);
  assert.equal(calls[0].method, 'PATCH');
  assert.match(calls[0].url, /events\/ev1\?/);
  assert.equal(calls[0].body.conferenceData, undefined);
  assert.equal(calls[0].body.summary, 'New');
});

test('a refusal from Google is a sentence, and an event without a call is an error', async () => {
  await assert.rejects(C.make('t', C.event({ title: 'S', start: '2026-12-15T22:00:00Z' }), fake(403, { error: { message: 'Insufficient Permission' } }).f), /Google Calendar said Insufficient Permission/);
  await assert.rejects(C.make('t', C.event({ title: 'S', start: '2026-12-15T22:00:00Z' }), fake(200, { id: 'x' }).f), /without a Google Meet call/);
});

test('guests are checked, lowercased, kept once, and become the event’s attendees; Google emails them', async () => {
  assert.deepEqual(C.emails('Ada@Example.org, bob@x.io; not-an-email <cy@z.co> ada@example.org'), ['ada@example.org', 'bob@x.io', 'cy@z.co']);
  const b = C.event({ title: 'S', start: '2026-12-15T22:00:00Z', guests: ['a@x.org', 'bad'] });
  assert.deepEqual(b.attendees, [{ email: 'a@x.org' }]);
  const { f, calls } = fake(200, EV);
  await C.make('t', b, f);
  assert.match(calls[0].url, /sendUpdates=all/);
  await C.update('t', { event: 'ev1' }, b, f);
  assert.deepEqual(calls[1].body.attendees, [{ email: 'a@x.org' }]);
});

test('cancel deletes the event and tells guests; an event already gone counts as cancelled', async () => {
  const calls = [];
  const f = (url, init) => { calls.push({ url, method: init.method }); return Promise.resolve({ ok: false, status: 410 }); };
  assert.equal(await C.cancel('t', { event: 'ev1' }, f), true);
  assert.equal(calls[0].method, 'DELETE');
  assert.match(calls[0].url, /events\/ev1\?sendUpdates=all$/);
  await assert.rejects(C.cancel('t', { event: 'ev1' }, () => Promise.resolve({ ok: false, status: 403 })), /said 403/);
});

test('an event takes a call the app made by its code, so it can be joined (measured December 9, 2026)', () => {
  const b = C.event({ title: 'S', start: '2026-12-15T22:00:00Z', meetCode: 'abc-defg-hij' });
  assert.equal(b.conferenceData.conferenceId, 'abc-defg-hij');
  assert.equal(b.conferenceData.createRequest, undefined);
  assert.equal(b.conferenceData.entryPoints[0].uri, 'https://meet.google.com/abc-defg-hij');
});

// E1, "A series for a session that repeats" (research/sessions-loop/README.md).
test('a repeating session is one RRULE: weekly or every two weeks, for 2 to 20 sessions', () => {
  assert.equal(C.rrule({ every: 1, count: 6 }), 'RRULE:FREQ=WEEKLY;INTERVAL=1;COUNT=6');
  assert.equal(C.rrule({ every: 2, count: 5 }), 'RRULE:FREQ=WEEKLY;INTERVAL=2;COUNT=5');
  assert.equal(C.rrule({ every: 1, count: 40 }), 'RRULE:FREQ=WEEKLY;INTERVAL=1;COUNT=20');
  assert.equal(C.rrule({ every: 2, count: 1 }), 'RRULE:FREQ=WEEKLY;INTERVAL=2;COUNT=2');
  assert.equal(C.rrule({ every: 3, count: 4 }), null, 'only every week or every two weeks');
  assert.equal(C.rrule(null), null);
  assert.equal(C.rrule({}), null);
});

test('the series event carries its RRULE and the one call the app made; a single session has none', () => {
  const b = C.event({ title: 'S', start: '2026-12-15T15:00:00-07:00', zone: 'America/Denver', meetCode: 'abc-defg-hij', repeat: { every: 1, count: 6 } });
  assert.deepEqual(b.recurrence, ['RRULE:FREQ=WEEKLY;INTERVAL=1;COUNT=6']);
  assert.equal(b.start.timeZone, 'America/Denver', 'a series repeats on the host’s own clock');
  assert.equal(b.conferenceData.conferenceId, 'abc-defg-hij', 'one call serves the whole series');
  assert.equal(C.event({ title: 'S', start: '2026-12-15T22:00:00Z' }).recurrence, undefined);
});

test('update and cancel act on the whole series: the RRULE goes with the patch, and none clears it', async () => {
  const { f, calls } = fake(200, EV);
  await C.update('t', { event: 'ev1' }, C.event({ title: 'S', start: '2026-12-15T22:00:00Z', repeat: { every: 2, count: 4 } }), f);
  assert.deepEqual(calls[0].body.recurrence, ['RRULE:FREQ=WEEKLY;INTERVAL=2;COUNT=4']);
  assert.match(calls[0].url, /events\/ev1\?/, 'the series’ own event, not one instance');
  await C.update('t', { event: 'ev1' }, C.event({ title: 'S', start: '2026-12-15T22:00:00Z' }), f);
  assert.deepEqual(calls[1].body.recurrence, []);
});

test('the series line says how often, how many, and the last date', () => {
  assert.equal(C.seriesLine(null, '2026-12-15T15:00'), '');
  assert.equal(C.seriesLine({ every: 1, count: 6 }, '2026-12-15T15:00', 'en-US'), 'Every week, 6 sessions, the last on Tue, Jan 19');
  assert.equal(C.seriesLine({ every: 2, count: 3 }, '2026-12-15T15:00', 'en-US'), 'Every two weeks, 3 sessions, the last on Tue, Jan 12');
  assert.equal(C.seriesLine({ every: 1, count: 6 }, '', 'en-US'), 'Every week, 6 sessions');
  assert.equal(C.lastLine({ every: 1, count: 6 }, '2026-12-15T15:00', 'en-US'), 'Last on Tue, Jan 19');
  assert.equal(C.lastLine(null, '2026-12-15T15:00', 'en-US'), '');
});

// Real call, December 9, 2026: an event deleted in Calendar still accepts a
// PATCH (it stays cancelled), and the plan said "The series is updated."
test('updating an event that was deleted in Calendar says it is gone', async () => {
  const gone = Object.assign({}, EV, { status: 'cancelled' });
  await assert.rejects(C.update('t', { event: 'ev1' }, C.event({ title: 'S', start: '2026-12-15T22:00:00Z' }), fake(200, gone).f), (e) => e.gone === true);
});
