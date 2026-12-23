// node --test tools/test/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { plan } from '../../supabase/functions/cohort-access/plan.js';

const read = (p) => readFileSync(new URL('../../' + p, import.meta.url), 'utf8');

test('the Remove and Leave targets are 44px', () => {
  assert.match(read('assets/site.css'), /\.person-remove \{ min-height: 44px; \}/);
});

test('the account page still leaves', () => {
  assert.match(read('assets/hub.js'), /db\.rpc\('leave_cohort'/);
});

// SOURCE RULE: security: the edge function has no runner here, and it must refuse anyone but a leader.
test('cohort-access removes only someone who has left, and does nothing for a Google-only member', () => {
  const cohort = { github_team: 't' };
  assert.equal(plan({ action: 'leave', login: 'bea', cohort, enrollment: { status: 'enrolled' }, teaches: false }).status, 409);
  assert.equal(plan({ action: 'leave', login: 'bea', cohort, enrollment: { status: 'left' }, teaches: false }).method, 'DELETE');
  assert.equal(plan({ action: 'leave', login: null, cohort, enrollment: { status: 'left' }, teaches: false }).skip, 'no_github');
  const f = read('supabase/functions/cohort-access/index.ts');
  assert.match(f, /input\.action === 'remove'\) return removeMember/);
  assert.match(f, /Only a leader of this cohort can do this\./);
});

// SOURCE RULE: security: no database runs in CI, and these guards decide who can remove a person and what is kept.
test('the migration is a leader-only, person-only function over one shared cleanup', () => {
  const m = read('supabase/migrations/20261222010000_remove_a_member.sql');
  assert.match(m, /private\.teaches\(c\)/);
  assert.match(m, /private\.not_an_agent\(\)/);
  assert.match(m, /perform private\.forget_member\(c, auth\.uid\(\)\)/);
  assert.doesNotMatch(m, /delete from public\.(survey_answers|poll_answers|prep_answers)/);
});
