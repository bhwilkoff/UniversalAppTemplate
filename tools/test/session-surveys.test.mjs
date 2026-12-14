import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';

// Ben, December 14, 2026: "if we are doing a cohort, we should not do a survey
// at the end of each session. That would be a huge burden on our participants."
// A survey is made in one place, from a leader pressing Make the survey, and a
// session's survey only from that session's own page (?s=).
const assets = new URL('../../assets/', import.meta.url);
const files = readdirSync(assets).filter((f) => f.endsWith('.js'));

test('only the survey form ever inserts a survey, and no migration does', () => {
  const makers = files.filter((f) => /from\('surveys'\)\.insert|from\("surveys"\)\.insert/.test(readFileSync(new URL(f, assets), 'utf8')));
  assert.deepEqual(makers, ['teach-surveys-new.js']);
  const migrations = new URL('../../supabase/migrations/', import.meta.url);
  for (const m of readdirSync(migrations).filter((f) => /^202612(18|19)/.test(f))) {
    assert.ok(!/insert into public\.surveys/i.test(readFileSync(new URL(m, migrations), 'utf8')), m);
  }
});

test('a session survey is added from a session page, by a link that carries the session', () => {
  const session = readFileSync(new URL('session.js', assets), 'utf8');
  assert.match(session, /\/teach\/surveys\/new\/\?s=' \+ session\.id/);
  const form = readFileSync(new URL('teach-surveys-new.js', assets), 'utf8');
  assert.match(form, /session \? \{ session_id: session\.id \} : \{\}/);
});

test('the Surveys page names the session a survey is about', () => {
  assert.match(readFileSync(new URL('teach-surveys.js', assets), 'utf8'), /'Session ' \+ s\.sessions\.number/);
});
