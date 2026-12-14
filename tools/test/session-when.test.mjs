// What a session's page says about when it is, and when Join the call is the
// filled button (research/cohorts/SESSION-PAGE-DESIGN.md, section 1).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const L = createRequire(import.meta.url)('../../assets/cohort-lib.js');
const custom = { schedule: 'custom', session_minutes: 60 };
const weekly = { schedule: 'weekly', session_minutes: 60 };
const undated = { id: 's1', number: 1, starts_at: null };
const NOW = new Date('2026-12-14T15:00:00Z');
const at = (min) => new Date(NOW.getTime() + min * 60000).toISOString();

test('no date and no poll: Not decided yet, and a leader may poll', () => {
  const lead = L.whenState(undated, custom, null, NOW, true, false);
  assert.deepEqual(lead.status, ['date', 'undecided']);
  assert.deepEqual(lead.action, { label: 'Poll for a time', href: '/teach/times/new/?s=s1', filled: false });
  assert.equal(lead.at, null);
  const learner = L.whenState(undated, custom, null, NOW, false, false);
  assert.deepEqual(learner.status, ['date', 'undecided']);
  assert.equal(learner.action, null);
});

test('an open poll with no answers: a leader opens it, and a count of zero is absent', () => {
  const lead = L.whenState(undated, custom, { id: 'p1', answers: 0 }, NOW, true, false);
  assert.deepEqual(lead.status, ['date', 'polling']);
  assert.equal(lead.count, 0);
  assert.deepEqual(lead.action, { label: 'Open the poll', href: '/teach/times/poll/?p=p1', filled: false });
});

test('an open poll with answers: a leader chooses a time, with the count', () => {
  const lead = L.whenState(undated, custom, { id: 'p1', answers: 3 }, NOW, true, false);
  assert.equal(lead.count, 3);
  assert.equal(lead.action.label, 'Choose a time');
  assert.equal(lead.action.filled, false);
});

test('a learner is asked to answer the poll once, with the one filled button', () => {
  const waiting = L.whenState(undated, custom, { token: 'tok' }, NOW, false, false);
  assert.deepEqual(waiting.status, ['date', 'polling']);
  assert.deepEqual(waiting.action, { label: 'Answer the poll', href: '/times/#tok', filled: true });
  const done = L.whenState(undated, custom, { token: 'tok' }, NOW, false, true);
  assert.deepEqual(done.status, ['date', 'polling']);
  assert.equal(done.action, null);
});

test('a dated session shows its own status and its date, and no action', () => {
  const dated = (extra) => Object.assign({ id: 's1', number: 1, starts_at: at(120), meet_url: null }, extra);
  assert.deepEqual(L.whenState(dated(), custom, null, NOW, true, false).status, ['session', 'planned']);
  assert.deepEqual(L.whenState(dated({ meet_url: 'https://meet.google.com/abc-defg-hij' }), custom, null, NOW, true, false).status, ['session', 'ready']);
  assert.deepEqual(L.whenState(dated(), custom, null, NOW, false, false, { live: true }).status, ['session', 'live']);
  assert.deepEqual(L.whenState(dated({ starts_at: at(-300) }), custom, null, NOW, false, false, { finished: true }).status, ['session', 'finished']);
  assert.deepEqual(L.whenState(dated({ mode: 'own' }), custom, null, NOW, false, false).status, ['session', 'own']);
  const r = L.whenState(dated(), custom, null, NOW, true, false);
  assert.equal(r.action, null);
  assert.ok(r.at instanceof Date);
});

test('a dated session is never called Not decided, and a weekly cohort has no poll words', () => {
  const r = L.whenState({ id: 's2', number: 2, starts_at: at(10) }, custom, { id: 'p', answers: 4 }, NOW, true, false);
  assert.equal(r.status[0], 'session');
  const w = L.whenState({ id: 's3', number: 3, starts_at: null }, weekly, null, NOW, true, false);
  assert.deepEqual(w.status, ['session', 'planned']);
  assert.equal(w.action, null);
});

test('Join the call is filled exactly from 15 minutes before to the end', () => {
  const s = (start, extra) => Object.assign({ starts_at: at(start) }, extra);
  assert.equal(L.joinFilled(s(16), custom, NOW, false), false);
  assert.equal(L.joinFilled(s(15), custom, NOW, false), true);
  assert.equal(L.joinFilled(s(0), custom, NOW, false), true);
  assert.equal(L.joinFilled(s(-59), custom, NOW, false), true);
  assert.equal(L.joinFilled(s(-60), custom, NOW, false), false);
  assert.equal(L.joinFilled(s(-90), custom, NOW, true), true, 'a session still running counts as on');
  assert.equal(L.joinFilled(s(5, { mode: 'own' }), custom, NOW, false), false);
  assert.equal(L.joinFilled({ starts_at: null }, custom, NOW, false), false);
});
