import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const N = require('../../assets/notice-lib.js');

test('members go in Bcc, once each, in lower case, and nothing else is in the link', () => {
  const m = N.message({ addresses: ['Ana@minerva.edu', 'ana@minerva.edu', 'bo@example.org', 'not an address', ''], subject: '#NoSilos', body: 'Join: https://humanshaped.org/account/?join=x&k=1' });
  assert.deepEqual(m.addresses, ['ana@minerva.edu', 'bo@example.org']);
  assert.equal(m.fits, true);
  assert.ok(m.href.startsWith('mailto:?bcc=ana@minerva.edu,bo@example.org&subject=%23NoSilos&body='));
  assert.ok(!/mailto:[^?]/.test(m.href));
});

test('a list too long for a link is copied instead, and the link carries no addresses', () => {
  const many = Array.from({ length: 200 }, (_, i) => 'member' + i + '@minerva.edu');
  const m = N.message({ addresses: many, subject: 'x', body: 'y' });
  assert.equal(m.fits, false);
  assert.equal(m.addresses.length, 200);
  assert.ok(!m.href.includes('bcc='));
  assert.ok(m.href.startsWith('mailto:?subject=x'));
});

test('no one to write to is not a link that fits', () => {
  assert.equal(N.message({ addresses: [], subject: 'x' }).fits, false);
});

test('the words say what to do and carry the link', () => {
  assert.match(N.inviteBody('#NoSilos', 'https://h/x'), /#NoSilos[\s\S]*https:\/\/h\/x/);
  assert.match(N.pollBody('Session 2', 'https://h/times/#t'), /Session 2[\s\S]*times/);
});

test('a message from Write to everyone is shown, not put in a hidden line', async () => {
  const { readFileSync } = await import('node:fs');
  const js = readFileSync(new URL('../../assets/teach-cohort.js', import.meta.url), 'utf8');
  assert.match(js, /function say\(sel, text\) \{[^}]*data-leader-only[^}]*n\.hidden = !text/);
  const html = readFileSync(new URL('../../cohort/index.html', import.meta.url), 'utf8');
  assert.match(html, /data-detail-message data-leader-only hidden/, 'the line starts hidden, so say() must unhide it');
});

test('a reopened survey can be sent to everyone with its own link', async () => {
  const { readFileSync } = await import('node:fs');
  const N = (await import('node:module')).createRequire(import.meta.url)('../../assets/notice-lib.js');
  const body = N.surveyBody('Looking back on the cohort', 'https://humanshaped.org/survey/?s=abc');
  assert.match(body, /Looking back on the cohort/);
  assert.match(body, /confidential/);
  assert.match(body, /https:\/\/humanshaped\.org\/survey\/\?s=abc$/);
  const js = readFileSync(new URL('../../assets/teach-survey.js', import.meta.url), 'utf8');
  assert.match(js, /db\.rpc\('reopen_survey', \{ s: id, days: 7 \}\)/);
  const sql = readFileSync(new URL('../../supabase/migrations/20261224010000_reopen_a_survey.sql', import.meta.url), 'utf8');
  assert.match(sql, /private\.teaches\(v\.cohort_id\) or not private\.not_an_agent\(\)/, 'leaders only, never an agent');
  assert.ok(!/update public\.surveys set[^;]*questions/.test(sql), 'negative control: reopening never touches the questions');
});

test('a leader chooses when answers show, before the survey is sent, and respondents are told which', async () => {
  const { readFileSync } = await import('node:fs');
  const rd = (p) => readFileSync(new URL('../../' + p, import.meta.url), 'utf8');
  const sql = rd('supabase/migrations/20261225010000_survey_when_leaders_see_answers.sql');
  assert.match(sql, /reveal_after int not null default 3 check \(reveal_after in \(1, 3\)\)/, 'older surveys keep the rule they promised');
  assert.match(sql, /set before a survey is sent/, 'it cannot change once sent');
  assert.match(sql, /n >= v\.reveal_after/);
  assert.match(rd('assets/ui.js'), /unnamedNow:[^\n]*as they come in/);
  assert.match(rd('assets/survey.js'), /survey\.reveal_after === 1 \? 'unnamedNow' : 'unnamed'/);
  for (const p of ['teach/surveys/new/index.html', 'teach/surveys/survey/index.html']) assert.match(rd(p), /name="reveal" value="1" checked/, p);
});
