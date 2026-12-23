import { test } from 'node:test';
import assert from 'node:assert/strict';
import { runCleanup, nextWait, TRIES } from '../../supabase/functions/_shared/cleanup.js';
import { fakeDb } from './fixtures/fake-db.mjs';

const now = new Date('2026-12-23T12:00:00Z');
const job = (id, kind, payload, tries = 0) => ({ id, kind, payload, tries, done_at: null, next_at: now.toISOString() });
const access = { login: 'lee', team: 'tidy', repo: 'humanshaped/tidy', cohort_id: 'c1' };
function github(status = 204) {
  const calls = [];
  const gh = async (method, path) => { calls.push(method + ' ' + path); return { status, body: status >= 300 ? { message: 'No' } : null }; };
  return { gh, calls };
}

test('someone who left loses the team and the repository, and the job is done', async () => {
  const db = fakeDb({ cleanup_jobs: [job(1, 'github-access', access)], profiles: [], cohorts: [] });
  const { gh, calls } = github();
  const out = await runCleanup({ db, gh, now });
  assert.deepEqual(calls, ['DELETE /orgs/humanshaped/teams/tidy/memberships/lee', 'DELETE /repos/humanshaped/tidy/collaborators/lee']);
  assert.equal(out.done, 1);
  assert.ok(db.tables.cleanup_jobs[0].done_at);
});

test('someone who rejoined keeps their access', async () => {
  const db = fakeDb({ cleanup_jobs: [job(1, 'github-access', access)], profiles: [{ id: 'u', github_login: 'lee' }],
    cohorts: [{ id: 'c1', github_team: 'tidy' }], enrollments: [{ cohort_id: 'c1', user_id: 'u', status: 'enrolled' }], cohort_teachers: [] });
  const { gh, calls } = github();
  await runCleanup({ db, gh, now });
  assert.deepEqual(calls, []);
});

test('a refusal is recorded, waits longer each time, and is given up after the last try', async () => {
  const db = fakeDb({ cleanup_jobs: [job(1, 'github-archive', { repo: 'humanshaped/tidy' })] });
  const { gh, calls } = github(500);
  const first = await runCleanup({ db, gh, now });
  const row = db.tables.cleanup_jobs[0];
  assert.equal(row.tries, 1);
  assert.match(row.last_error, /500 No/);
  assert.equal(first.failed.length, 1);
  assert.equal(Date.parse(row.next_at) - now.getTime(), nextWait(1));
  await runCleanup({ db, gh, now });
  assert.equal(calls.length, 1, 'not again before its time');
  row.tries = TRIES - 1; row.next_at = now.toISOString();
  assert.equal((await runCleanup({ db, gh, now })).givenUp.length, 1);
  await runCleanup({ db, gh, now: new Date(now.getTime() + 1e10) });
  assert.equal(calls.length, 2, 'never after giving up');
});

test('a deleted cohort\u2019s folders are emptied, however deep or full', async () => {
  const removed = [];
  const many = Array.from({ length: 1001 }, (_, i) => ({ name: i + '.png', id: String(i) }));
  const tree = { c1: [{ name: 'scene', id: null }], 'c1/scene': many };
  const db = fakeDb({ cleanup_jobs: [job(1, 'files', { bucket: 'deck-pictures', prefix: 'c1' })] });
  db.storage = { from: () => ({ list: async (p, { limit, offset = 0 }) => ({ data: (tree[p] || []).slice(offset, offset + limit) }), remove: async (paths) => { removed.push(...paths); return {}; } }) };
  await runCleanup({ db, gh: github().gh, now });
  assert.deepEqual(removed, many.map((f) => 'c1/scene/' + f.name));
});
