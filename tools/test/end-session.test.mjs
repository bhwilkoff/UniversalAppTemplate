// A leader ends a cohort session (ADDON-DESIGN.md, "A leader ends the
// session"): when the control is offered, when an end counts, and what the
// run of show writes.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const C = require('../../assets/cohort-lib.js');
const PK = require('../../assets/part-card-lib.js');

const leader = { teaching: true, known: true, started: true, at: 4, count: 5 };

test('a leader is offered the end on the last part, or on any part past the session’s time', () => {
  assert.equal(PK.endRow(leader), 'end');
  assert.equal(PK.endRow({ ...leader, at: 2 }), null, 'not partway through, in time');
  assert.equal(PK.endRow({ ...leader, at: 2, over: true }), 'end', 'run over, parts left');
});

test('it is not offered to a learner, before it begins, in a rehearsal, with rooms running, or where it cannot be kept', () => {
  for (const off of [{ teaching: false }, { started: false }, { early: true }, { rooms: true }, { known: false }]) {
    assert.equal(PK.endRow({ ...leader, ...off }), null, JSON.stringify(off));
  }
});

test('once ended, the leader’s card says so, and a learner is offered nothing', () => {
  assert.equal(PK.endRow({ ended: true, teaching: false }), null);
  assert.equal(PK.endRow({ ...leader, ended: true }), 'ended');
});

test('an end counts from ten minutes before the start, so a rehearsal does not finish a session', () => {
  const s = { starts_at: '2026-12-10T18:00:00Z' };
  assert.equal(C.sessionEnded(s, { ended_at: '2026-12-10T18:55:00Z' }), true);
  assert.equal(C.sessionEnded(s, { ended_at: '2026-12-10T17:52:00Z' }), true);
  assert.equal(C.sessionEnded(s, { ended_at: '2026-12-08T18:00:00Z' }), false);
  assert.equal(C.sessionEnded(s, { ended_at: null }), false);
  assert.equal(C.sessionEnded(s, null), false);
  assert.equal(C.sessionEnded({ starts_at: null }, { ended_at: '2026-12-08T18:00:00Z' }), true, 'a session with no date');
});

test('an ended session is no longer on, and the next one leads', () => {
  const sessions = [{ number: 1, starts_at: '2026-12-10T18:00:00Z' }, { number: 2, starts_at: '2026-12-17T18:00:00Z' }];
  const during = new Date('2026-12-10T18:40:00Z');
  assert.equal(C.currentAndNext(sessions, during, 60).live, true);
  sessions[0].ended = true;
  const after = C.currentAndNext(sessions, during, 60);
  assert.equal(after.live, false);
  assert.equal(after.next.number, 2);
  assert.equal(after.current.number, 1);
});
