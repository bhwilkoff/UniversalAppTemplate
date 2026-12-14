// The readiness check before the first session (CohortLib; COHORT-DESIGN.md,
// rule 7): what a learner sees, what their leaders read, and when it shows.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const lib = createRequire(import.meta.url)('../../assets/cohort-lib.js');

const team = { github_team: 'cohort-x', schedule: 'weekly', session_minutes: 60 };
const done = { app_repo: 'bea/garden', app_url: 'https://bea.github.io/garden/' };

test('the add-on is two steps marked together by one record of opening it in Meet', () => {
  const before = lib.setupSteps(done, { state: 'member' }, team, { github: 'bea', addon: null });
  const meet = before.find((s) => s.key === 'meet'), tried = before.find((s) => s.key === 'try');
  assert.equal(meet.href, lib.LISTING);
  assert.equal(tried.href, '/meet/before/');
  assert.equal(meet.done, false); assert.equal(tried.done, false);
  assert.equal(lib.isReady(before), false);
  const after = lib.setupSteps(done, { state: 'member' }, team, { github: 'bea', addon: '2026-12-02T18:00:00Z' });
  assert.ok(after.filter((s) => s.key === 'meet' || s.key === 'try').every((s) => s.done === true));
  assert.equal(lib.isReady(after), true);
});

test('what the site could not read stays unmarked and never blocks being ready', () => {
  const steps = lib.setupSteps(done, { state: 'member' }, team, {});
  assert.ok(!steps.some((s) => s.key === 'github' || s.key === 'try'));
  assert.equal(steps.find((s) => s.key === 'meet').done, null);
  assert.equal(lib.isReady(steps), true);
});

test('GitHub sign-in is never a step: a Google account is enough to be in a cohort', () => {
  assert.ok(!lib.setupSteps(done, null, team, { github: null, addon: null }).some((s) => s.key === 'github'));
  assert.ok(!lib.setupSteps(done, null, team, { github: 'bea', addon: null }).some((s) => s.key === 'github'));
  assert.ok(!lib.setupSteps(done, null, { schedule: 'custom' }, { github: null, addon: null }).some((s) => s.key === 'github'));
});

test('a leader reads facts the site recorded, once each, for learners only', () => {
  const people = [
    { user_id: 'a', role: 'student', status: 'active', app_repo: null, app_url: null, profiles: { github_login: 'ann', display_name: 'Ann' } },
    { user_id: 'b', role: 'student', status: 'active', ...done, profiles: { github_login: 'bea', display_name: 'Bea' } },
    { user_id: 'c', role: 'mentor', status: 'active', app_repo: 'cy/x', app_url: null, profiles: { github_login: null, display_name: 'Cy' } },
    { user_id: 'd', role: 'student', status: 'left', app_repo: null, app_url: null, profiles: { github_login: 'dee' } },
    { user_id: 't', role: 'teacher', status: 'active', app_repo: null, app_url: null, profiles: { github_login: 'tee' } }
  ];
  const access = { a: { state: 'invited' }, b: { state: 'member' } };
  const opened = { b: '2026-12-01T00:00:00Z' };
  const r = lib.readinessFor(people, team, access, opened);
  assert.equal(r.total, 3);
  assert.equal(r.ready, 1);
  assert.deepEqual(r.notReady.map((p) => p.name), ['Ann', 'Cy']);
  assert.deepEqual(r.notReady[0].facts, ['Invitation not accepted', 'No app address', 'Add-on not seen in Meet']);
  assert.deepEqual(r.notReady[1].facts, ['No app address', 'Add-on not seen in Meet']);
  const noRepo = lib.readinessFor([{ user_id: 'e', role: 'student', status: 'active', app_repo: null, app_url: 'https://e.example/', profiles: { github_login: 'e' } }], team, { e: { state: 'member' } }, { e: 'x' });
  assert.deepEqual(noRepo.notReady[0].facts, ['No app repository']);
});

test('with no record of opening the add-on readable, a leader is not told anyone lacks it', () => {
  const people = [{ user_id: 'b', role: 'student', status: 'active', ...done, profiles: { github_login: 'bea' } }];
  const r = lib.readinessFor(people, team, { b: { state: 'member' } }, undefined);
  assert.equal(r.ready, 1);
});

test('the check shows until the first session has ended, and never in a finished cohort', () => {
  const sessions = [{ number: 1, starts_at: '2026-12-10T18:00:00Z' }, { number: 0, starts_at: '2026-12-03T18:00:00Z' }];
  const w = (iso, c = team) => lib.readinessWindow(c, sessions, new Date(iso));
  assert.equal(w('2026-12-01T00:00:00Z').open, true);
  assert.equal(w('2026-12-01T00:00:00Z').first.number, 0);
  assert.equal(w('2026-12-03T18:59:00Z').open, true);
  assert.equal(w('2026-12-03T19:01:00Z').open, false);
  assert.equal(w('2026-12-01T00:00:00Z', { ...team, status: 'finished' }).open, false);
  assert.equal(lib.readinessWindow(team, [{ number: 1, starts_at: null }], new Date()).open, true);
});
