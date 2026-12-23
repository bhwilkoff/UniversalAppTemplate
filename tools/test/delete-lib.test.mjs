import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
const require = createRequire(import.meta.url);
const D = require('../../assets/delete-lib.js');

const cohort = { kind: 'cohort', sessions: 2, members: 2, guests: 1, answers: 3, shares: 1, surveys: 1, survey_answers: 1, exchanges: 1, videos: 2, boards: 0, polls_kept: 1, people: 6 };

test('only the words (delete me) mark a thing, in any case', () => {
  assert.equal(D.marked('(delete me) Survey test'), true);
  assert.equal(D.marked('Import (Delete Me)'), true);
  assert.equal(D.marked('Delete me later'), false);
  assert.equal(D.marked(null), false);
});

test('marked things come first, then the newest', () => {
  const out = D.order([
    { title: 'Old', at: '2026-01-01' }, { title: 'New', at: '2026-12-01' },
    { title: '(delete me) a', at: '2026-02-01' }, { title: '(delete me) b', at: '2026-03-01' }]);
  assert.deepEqual(out.map((i) => i.title), ['(delete me) b', '(delete me) a', 'New', 'Old']);
});

test('sections keep their order and drop the empty ones', () => {
  const s = D.sections([{ kind: 'poll', title: 'p' }, { kind: 'cohort', title: 'c' }, { kind: 'poll', title: 'q' }]);
  assert.deepEqual(s.map((x) => x.heading), ['Cohorts', 'Polls']);
  assert.equal(s[1].items.length, 2);
});

test('a cohort confirm counts what goes, whose work, and says it cannot be undone', () => {
  const w = D.confirmFor('cohort', '(delete me) Survey test', cohort, { archived: true });
  assert.equal(w.title, 'Delete (delete me) Survey test?');
  assert.equal(w.action, 'Delete cohort');
  assert.match(w.body, /^Includes the work of 6 people\./);
  assert.match(w.body, /This also deletes 2 sessions, 2 members, 1 call guest, 3 answers, 1 share, 1 survey with 1 answer, and 1 exchange with 2 videos\./);
  assert.match(w.body, /1 poll made for it stays\./);
  assert.match(w.body, /archived, not deleted/);
  assert.match(w.body, /Recordings stay in your Drive\./);
  assert.match(w.body, /It cannot be undone\.$/);
});

test('nothing is said that is not true of this thing', () => {
  const w = D.confirmFor('cohort', 'Empty', { sessions: 1 }, {});
  assert.equal(w.body, 'This also deletes 1 session. Recordings stay in your Drive. It cannot be undone.');
});

test('a survey with no answers says so, a sent one counts the people', () => {
  assert.match(D.confirmFor('survey', 'S', { sent: false, answers: 0, people: 0 }).body, /It holds no answers\./);
  assert.match(D.confirmFor('survey', 'S', { sent: true, answers: 4, people: 4 }).body, /^Includes the answers of 4 people\. It holds 4 answers\./);
});

test('plural and list read as plain sentences with the Oxford comma', () => {
  assert.equal(D.plural(1, 'session'), '1 session');
  assert.equal(D.plural(0, 'session'), '0 sessions');
  assert.equal(D.plural(2, 'person', 'people'), '2 people');
  assert.equal(D.list(['a', 'b', 'c']), 'a, b, and c');
  assert.equal(D.list(['a', 'b']), 'a and b');
});

test('what a selected cohort holds is not counted again for its own sessions, surveys, or exchanges', () => {
  const picked = [
    { kind: 'cohort', id: 'c1', title: 'C', facts: { sessions: 2, members: 3, surveys: 1, survey_answers: 2, exchanges: 1, videos: 4, answers: 5 } },
    { kind: 'session', id: 's1', cohort_id: 'c1', title: 'S', facts: { answers: 5 } },
    { kind: 'survey', id: 'v1', cohort_id: 'c1', title: 'V', facts: { answers: 2 } },
    { kind: 'poll', id: 'p1', cohort_id: 'c1', title: 'P', facts: { answers: 1 } },
    { kind: 'session', id: 's9', cohort_id: 'other', title: 'S9', facts: { answers: 1 } }];
  assert.deepEqual(D.dedupe(picked).map((i) => i.id), ['c1', 'p1', 's9']);
  assert.equal(D.covered(picked[1], [picked[0]]), true);
  assert.equal(D.covered(picked[3], [picked[0]]), false);
  const t = D.totalsFor(picked);
  assert.deepEqual({ cohort: t.cohort, session: t.session, member: t.member, survey: t.survey, poll: t.poll, exchange: t.exchange, answers: t.answers, videos: t.videos },
    { cohort: 1, session: 3, member: 3, survey: 1, poll: 1, exchange: 1, answers: 5 + 2 + 1 + 1, videos: 4 });
  const w = D.confirmMany(picked);
  assert.equal(w.title, 'Delete 3 things?');
  assert.match(w.body, /1 cohort, 3 sessions, 3 members, 1 survey, 1 poll, 1 exchange with 4 videos, and 9 answers go\./);
  assert.match(w.body, /It cannot be undone\.$/);
});

test('a plain refusal reads as the database wrote it, and permission errors as one sentence', () => {
  assert.equal(D.refusal({ message: 'Only the person who made a cohort can delete it.' }), 'Only the person who made a cohort can delete it.');
  assert.equal(D.refusal({ message: 'permission denied for function delete_cohort' }), 'You cannot delete that.');
  assert.equal(D.refusal(null), 'It could not be deleted.');
});

// SOURCE RULE: no database runs in CI, and a client call that names a function the migration does not define makes Delete fail.
test('each kind names the function and the argument the database defines', () => {
  const sql = readFileSync(new URL('../../supabase/migrations/20261215010000_delete_anything_you_lead.sql', import.meta.url), 'utf8');
  for (const k of D.KINDS) {
    const { fn, arg } = D.RPC[k];
    assert.match(sql, new RegExp('create function public\\.' + fn + '\\(' + arg + ' uuid\\)'), k);
  }
  assert.match(sql, /create function public\.deletion_preview\(kind text, thing uuid\)/);
});

test('every page that deletes asks first and never deletes from a list row', () => {
  const read = (p) => readFileSync(new URL('../../' + p, import.meta.url), 'utf8');
  for (const p of ['assets/teach-cohort.js', 'assets/session.js', 'assets/teach-survey.js', 'assets/teach-times-poll.js', 'assets/exchange.js']) {
    const s = read(p);
    assert.match(s, /DeleteFlow/, p);
    assert.ok(s.indexOf('F.ask(') > -1 && s.indexOf('F.ask(') < s.indexOf('F.run('), p + ' asks before it runs');
  }
  for (const p of ['teach/clean-up/index.html', 'cohort/index.html', 'session/index.html', 'teach/surveys/survey/index.html', 'teach/times/poll/index.html', 'exchange/index.html']) {
    const s = read(p);
    assert.match(s, /delete-lib\.js/, p);
    assert.match(s, /delete-flow\.js/, p);
  }
  assert.doesNotMatch(read('assets/teach-surveys.js'), /\.delete\(/);
});
