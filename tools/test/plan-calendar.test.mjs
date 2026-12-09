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
