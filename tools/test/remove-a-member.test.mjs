// node --test tools/test/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { plan } from '../../supabase/functions/cohort-access/plan.js';

const read = (p) => readFileSync(new URL('../../' + p, import.meta.url), 'utf8');

test('a leader removes a learner through the database, then GitHub, naming the person', () => {
  const s = read('assets/teach-cohort.js');
  assert.match(s, /db\.rpc\('remove_member', \{ c: current\.id, u: p\.user_id \}\)/);
  assert.match(s, /action: 'remove', cohort_id: current\.id, user_id: p\.user_id/);
  assert.match(s, /can no longer open it\. What they shared here and their workbook answers go\. ' \+\s+'Their poll and survey answers stay\. They can join again with the invitation link/);
  assert.ok(s.indexOf("rpc('remove_member'") < s.indexOf("action: 'remove'"), 'GitHub is asked only after the database says yes');
});

test('a learner leaves from their own row, marked You', () => {
  const s = read('assets/cohort.js');
  assert.match(s, /'Leave this cohort', 'btn-danger small person-remove'/);
  assert.match(s, /role-tag', 'You'/);
  assert.match(s, /db\.rpc\('leave_cohort', \{ c: cohort\.id \}\)/);
  assert.match(s, /action: 'leave', cohort_id: cohort\.id/);
});

test('the Remove and Leave targets are 44px', () => {
  assert.match(read('assets/site.css'), /\.person-remove \{ min-height: 44px; \}/);
});

test('the account page still leaves', () => {
  assert.match(read('assets/hub.js'), /db\.rpc\('leave_cohort'/);
});

test('cohort-access removes only someone who has left, and does nothing for a Google-only member', () => {
  const cohort = { github_team: 't' };
  assert.equal(plan({ action: 'leave', login: 'bea', cohort, enrollment: { status: 'enrolled' }, teaches: false }).status, 409);
  assert.equal(plan({ action: 'leave', login: 'bea', cohort, enrollment: { status: 'left' }, teaches: false }).method, 'DELETE');
  assert.equal(plan({ action: 'leave', login: null, cohort, enrollment: { status: 'left' }, teaches: false }).skip, 'no_github');
  const f = read('supabase/functions/cohort-access/index.ts');
  assert.match(f, /input\.action === 'remove'\) return removeMember/);
  assert.match(f, /Only a leader of this cohort can do this\./);
});

test('the migration is a leader-only, person-only function over one shared cleanup', () => {
  const m = read('supabase/migrations/20261222010000_remove_a_member.sql');
  assert.match(m, /private\.teaches\(c\)/);
  assert.match(m, /private\.not_an_agent\(\)/);
  assert.match(m, /perform private\.forget_member\(c, auth\.uid\(\)\)/);
  assert.doesNotMatch(m, /delete from public\.(survey_answers|poll_answers|prep_answers)/);
});
