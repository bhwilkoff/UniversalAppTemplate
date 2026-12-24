import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const R = require('../../assets/reminders-lib.js');

const Z = 'America/Denver';
const at = (s) => new Date(s);
const base = { zone: Z, hasItems: true, lastOn: null };

test('a thread made and never saved is found, and one another cohort has is not', () => {
  const title = R.issueTitle('Fall');
  const issues = [{ number: 3, title }, { number: 7, title: R.issueTitle('Spring') }, { number: 9, title }];
  assert.equal(R.unsavedThread(issues, title, [3]).number, 9);
  assert.equal(R.unsavedThread(issues, title, [3, 9]), null);
  assert.equal(R.unsavedThread({ message: 'no answer' }, title, []), null);
});

test('every open item starts with what to do and has a direct link', () => {
  assert.deepEqual(R.line({ kind: 'prep', slug: 'c', session_number: 2, amount: 3 }), { text: 'Answer 3 questions before Week 2', href: '/session/?c=c&s=2' });
  assert.equal(R.line({ kind: 'prep', slug: 'c', session_number: 2, amount: 1 }).text, 'Answer 1 question before Week 2');
  assert.equal(R.line({ kind: 'exchange', token: 'ab', session_number: 0, label: 'Hi' }).text, 'Reply to the exchange before Prep: Hi');
  assert.equal(R.line({ kind: 'exchange', token: 'ab', session_number: 1 }).href, '/exchange/#ab');
  assert.equal(R.line({ kind: 'repo', slug: 'c' }).href, '/cohort/?c=c&t=mine');
  assert.match(R.line({ kind: 'invite' }).href, /^https:\/\/github\.com/);
  assert.equal(R.line({ kind: 'nonsense' }), null);
});

test('the digest waits for the morning on the cohort clock', () => {
  const nextStart = '2026-11-11T20:00:00Z';
  assert.equal(R.digestDue({ ...base, nextStart, now: at('2026-11-10T14:59:00Z') }), false);
  assert.equal(R.digestDue({ ...base, nextStart, now: at('2026-11-10T15:00:00Z') }), true);
});

test('the digest goes once a day', () => {
  const nextStart = '2026-11-11T20:00:00Z', now = at('2026-11-10T16:00:00Z');
  assert.equal(R.digestDue({ ...base, nextStart, now, lastOn: '2026-11-10' }), false);
  assert.equal(R.digestDue({ ...base, nextStart, now, lastOn: '2026-11-09' }), true);
});

test('the digest starts three days before a session, and runs through its morning', () => {
  const nextStart = '2026-11-11T20:00:00Z';
  assert.equal(R.digestDue({ ...base, nextStart, now: at('2026-11-07T16:00:00Z') }), false);
  assert.equal(R.digestDue({ ...base, nextStart, now: at('2026-11-08T16:00:00Z') }), true);
  assert.equal(R.digestDue({ ...base, nextStart, now: at('2026-11-11T16:00:00Z') }), true);
});

test('no digest with nothing open, or no session coming', () => {
  const now = at('2026-11-10T16:00:00Z');
  assert.equal(R.digestDue({ ...base, hasItems: false, nextStart: '2026-11-11T20:00:00Z', now }), false);
  assert.equal(R.digestDue({ ...base, nextStart: null, now }), false);
});

test('a learner sees the session, numbered links, and a way to stop', () => {
  const m = R.learnerMessage({ login: 'amy', slug: 'c', zone: Z, nextStart: '2026-11-11T20:00:00Z', nextNumber: 2, items: [
    { kind: 'repo', slug: 'c' }, { kind: 'prep', slug: 'c', session_number: 2, amount: 3, starts_at: '2026-11-11T20:00:00Z' }] });
  assert.match(m, /^@amy/);
  assert.match(m, /Week 2 is Wednesday, November 11 at 1:00 PM MST\./);
  assert.ok(m.indexOf('Answer 3 questions') < m.indexOf('Add your repository'), 'dated work comes first');
  assert.match(m, /1\. \[Answer 3 questions before Week 2\]\(https:\/\/humanshaped\.org\/session\/\?c=c&s=2\)/);
  assert.match(m, /Stop these reminders/);
});

test('a learner message never carries anyone else', () => {
  const m = R.learnerMessage({ login: 'amy', slug: 'c', zone: Z, items: [{ kind: 'repo', slug: 'c' }], people: [{ name: 'Rosa', items: [] }] });
  assert.doesNotMatch(m, /Rosa/);
});

test('an event alone is enough, and nothing at all says nothing', () => {
  const m = R.learnerMessage({ login: 'amy', slug: 'c', zone: Z, items: [], events: [{ kind: 'reply', token: 'ab' }] });
  assert.match(m, /Watch the reply to your video\]\(https:\/\/humanshaped\.org\/exchange\/#ab\)/);
  assert.equal(R.learnerMessage({ login: 'amy', slug: 'c', zone: Z, items: [], events: [] }), null);
});

test('a leader sees who has what open, feedback, and open issues', () => {
  const m = R.leaderMessage({ login: 'ben', slug: 'c', zone: Z, nextStart: '2026-11-11T20:00:00Z', nextNumber: 2, feedback: 2,
    people: [{ name: 'Rosa', items: [{ kind: 'prep', slug: 'c', session_number: 2, amount: 3 }] }],
    issues: [{ title: 'Broken [link]', html_url: 'https://github.com/x/y/issues/1' }] });
  assert.match(m, /- Rosa: answer 3 questions before Week 2/);
  assert.match(m, /Give feedback on 2 pieces of shared work/);
  assert.match(m, /\[Broken link\]\(https:\/\/github\.com\/x\/y\/issues\/1\)/);
  assert.equal(R.leaderMessage({ login: 'ben', slug: 'c', zone: Z }), null);
});

test('a repository name is one person\'s, and safe for GitHub', () => {
  assert.equal(R.repoFor('SattikBhaumik'), 'reminders-sattikbhaumik');
});

test('a cohort on its own schedule names sessions, not weeks', () => {
  assert.equal(R.line({ kind: 'prep', slug: 'c', session_number: 1, amount: 2, schedule: 'custom' }).text, 'Answer 2 questions before Session 1');
  const m = R.learnerMessage({ login: 'amy', slug: 'c', schedule: 'custom', zone: Z, nextStart: '2026-11-11T20:00:00Z', nextNumber: 3, items: [
    { kind: 'prep', slug: 'c', session_number: 3, amount: 1, starts_at: '2026-11-11T20:00:00Z' }] });
  assert.match(m, /Session 3 is Wednesday, November 11 at 1:00 PM MST\./);
  assert.match(m, /Answer 1 question before Session 3/);
  const l = R.leaderMessage({ login: 'ben', slug: 'c', schedule: 'custom', zone: Z, nextStart: '2026-11-11T20:00:00Z', nextNumber: 3,
    people: [{ name: 'Rosa', items: [{ kind: 'prep', slug: 'c', session_number: 3, amount: 3 }] }] });
  assert.match(l, /Session 3 is/);
  assert.match(l, /- Rosa: answer 3 questions before Session 3/);
});

test('feedback goes in whole, with the moment to watch', () => {
  const m = R.feedbackMessage({ author: 'Ana', number: 2, schedule: 'weekly', at: 725, body: 'You asked the room first.\nThat worked.', outcome: 'questions', slug: 'c1' });
  assert.match(m, /^\*\*Feedback from Ana on .*, at 12:05\*\*/);
  assert.match(m, /> You asked the room first\.\n> That worked\./);
  assert.match(m, /#questions/);
  assert.match(m, /\[Watch that moment\]\(https:\/\/humanshaped\.org\/session\/\?c=c1&s=2&t=recording&at=725\)/);
});

test('feedback on an answer says so, and opens beside it on After', () => {
  const m = R.feedbackMessage({ author: 'Ana', number: 2, schedule: 'weekly', at: 725, body: 'You named who it is for.', slug: 'c1', moment: 'answer:k1' });
  assert.match(m, /^\*\*Feedback from Ana on your answer in .*, at 12:05\*\*/);
  assert.match(m, /\]\(https:\/\/humanshaped\.org\/session\/\?c=c1&s=2&t=after\)/);
  assert.match(R.feedbackMessage({ number: 2, schedule: 'weekly', body: 'x', slug: 'c1', moment: 'model:praise-or-yell-5ad08e' }), /on your saved model in /);
});

test('an announcement says who wrote it and where', () => {
  assert.match(R.announcementBody({ body: ' No session Friday. ', author: 'Ana', cohort: 'Spring', slug: 'c1' }), /^No session Friday\.\n\n_From Ana, for Spring, on \[humanshaped\.org\]/);
});

test('feedback on a workbook answer says so', () => {
  assert.match(R.feedbackMessage({ number: 2, schedule: 'weekly', body: 'x', slug: 'c1', moment: 'workbook:a1' }), /on your workbook answer in .*\n\n> x\n\n\[Read it and reply\]\(https:\/\/humanshaped\.org\/session\/\?c=c1&s=2&t=after\)/);
});

test('a learner’s reply reaches the leader as a link to the note, never its words', () => {
  const m = R.leaderMessage({ login: 'ben', slug: 'c1', schedule: 'custom', zone: Z,
    events: [{ kind: 'moment_reply', token: 'f1', session_number: 3, body: 'I will ask her.' }] });
  assert.match(m, /^@ben\n\n- \[Read the reply to your feedback in Session 3\]\(https:\/\/humanshaped\.org\/session\/\?c=c1&s=3&t=after&note=f1\)/);
  assert.ok(!m.includes('ask her'));
  assert.equal(R.leaderMessage({ login: 'ben', slug: 'c1', zone: Z, events: [{ kind: 'moment_reply', token: 'f1', session_number: null }] }), null);
});

// The end-of-cohort survey (migration 20261209070000): a notice when it is
// sent, then a reminder on day 2 and day 5, each only to someone who has
// not answered.
test('an open survey is a line in Waiting for you that opens it', () => {
  assert.deepEqual(R.line({ kind: 'survey', token: 'abc', label: 'How it went' }), { text: 'Answer the survey: How it went', href: '/survey/?s=abc' });
});

test('a survey notice goes when it is sent, then on day 2 and day 5', () => {
  const sent = '2026-12-09T18:00:00Z', closesAt = '2026-12-16T18:00:00Z';
  assert.equal(R.surveyStage(sent, at('2026-12-09T18:05:00Z')), 0);
  assert.equal(R.surveyStage(sent, at('2026-12-11T17:59:00Z')), 0);
  assert.equal(R.surveyStage(sent, at('2026-12-11T18:00:00Z')), 1);
  assert.equal(R.surveyStage(sent, at('2026-12-14T18:00:00Z')), 2);
  assert.equal(R.surveyDue({ sentAt: sent, closesAt, now: at('2026-12-09T18:05:00Z'), last: null }), 0);
  assert.equal(R.surveyDue({ sentAt: sent, closesAt, now: at('2026-12-10T18:05:00Z'), last: 0 }), null);
  assert.equal(R.surveyDue({ sentAt: sent, closesAt, now: at('2026-12-12T18:05:00Z'), last: 0 }), 1);
  assert.equal(R.surveyDue({ sentAt: sent, closesAt, now: at('2026-12-15T18:05:00Z'), last: null }), 2, 'one message for someone missed');
  assert.equal(R.surveyDue({ sentAt: sent, closesAt, now: at('2026-12-16T18:00:00Z'), last: 0 }), null, 'never once it has closed');
  assert.equal(R.surveyDue({ sentAt: null, closesAt: null, now: at('2026-12-12T18:00:00Z'), last: null }), null, 'never before Send');
});

test('a survey notice names the survey, links to it, and says when it closes', () => {
  const o = { login: 'bea', id: 'abc', title: 'How it went', closesAt: '2026-12-16T18:00:00Z', zone: Z };
  const first = R.surveyMessage({ ...o, stage: 0 });
  assert.match(first, /^@bea/);
  assert.match(first, /\[Answer the survey: How it went\]\(https:\/\/humanshaped\.org\/survey\/\?s=abc\)/);
  assert.match(first, /Open until Wednesday, December 16(,| at) 11:00 AM MST\./);
  assert.match(R.surveyMessage({ ...o, stage: 1 }), /Still open until Wednesday, December 16/);
  assert.match(first, /Stop these reminders/);
});

test('a session\'s poll is a row for the member, and two for the leader', () => {
  assert.deepEqual(R.line({ kind: 'poll', slug: 'c', session_number: 2, token: 'abc' }), { text: 'Answer the poll for Session 2', href: '/times/#abc' });
  assert.deepEqual(R.line({ kind: 'undated', slug: 'c', session_number: 3, token: 'sid' }), { text: 'Poll for a time for Session 3', href: '/teach/times/new/?s=sid' });
  assert.deepEqual(R.line({ kind: 'choose', slug: 'c', session_number: 1, amount: 4, token: 'pid' }), { text: 'Choose a time for Session 1, 4 answered', href: '/teach/times/poll/?p=pid' });
});
