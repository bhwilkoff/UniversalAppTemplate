// node --test tools/test/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const lib = createRequire(import.meta.url)('../../assets/teach-lib.js');

test('a 5pm Denver session is 23:00 UTC in October (daylight time)', () => {
  assert.equal(lib.zonedToUtc('2026-10-20', '17:00', 'America/Denver').toISOString(), '2026-10-20T23:00:00.000Z');
});
test('the same wall time is 00:00 UTC the next day after daylight saving ends', () => {
  assert.equal(lib.zonedToUtc('2026-11-03', '17:00', 'America/Denver').toISOString(), '2026-11-04T00:00:00.000Z');
});
test('time zones east of UTC work too', () => {
  assert.equal(lib.zonedToUtc('2026-10-20', '09:30', 'Asia/Kolkata').toISOString(), '2026-10-20T04:00:00.000Z');
});
test('sessions start on the first chosen weekday on or after the first day', () => {
  // 2026-10-19 is a Monday; Tuesday sessions start the 20th.
  assert.deepEqual(lib.sessionDates('2026-10-19', 2, 3), ['2026-10-20', '2026-10-27', '2026-11-03']);
});
test('a first day that is already the session weekday counts', () => {
  assert.deepEqual(lib.sessionDates('2026-10-20', 2, 1), ['2026-10-20']);
});
test('session rows cross the daylight saving change at the same local time', () => {
  const rows = lib.sessionRows({ id: 'x', starts_on: '2026-10-19', session_weekday: 2, session_time: '17:00:00', time_zone: 'America/Denver', weeks: 2 });
  assert.deepEqual(rows.map(r => r.starts_at), ['2026-10-20T23:00:00.000Z', '2026-10-27T23:00:00.000Z', '2026-11-04T00:00:00.000Z']);
  assert.deepEqual(rows.map(r => r.number), [0, 1, 2]);
  assert.deepEqual(rows.map(r => r.title), ['Prep', 'Week 1', 'Week 2']);
});
test('no session rows until the day, time, and first day are set', () => {
  assert.equal(lib.sessionRows({ starts_on: '2026-10-19', session_weekday: null, session_time: '17:00', time_zone: 'UTC', weeks: 5 }), null);
});
test('the Meet setup matches what tools/meet-events reads', () => {
  const out = lib.meetSetup({ slug: 'fall-2026', title: 'Fall 2026', starts_on: '2026-10-19', session_weekday: 2, session_time: '17:00:00', time_zone: 'America/Denver', session_minutes: 75, weeks: 5 }, ['a@example.org', 'b@example.org'], ['t@example.org']);
  assert.deepEqual(out, { id: 'fall-2026', title: 'Fall 2026', startDate: '2026-10-20', weekday: 'TU', startTime: '17:00', timeZone: 'America/Denver', minutes: 75, sessions: 5, members: 'a@example.org, b@example.org', teachers: 't@example.org', sessionUrl: 'https://humanshaped.org/session/?c=fall-2026' });
});

test('the feedback queue holds unanswered requests and questions, oldest first', () => {
  const shares = [
    { id: 'a', cohort_id: 'c1', kind: 'for-feedback', created_at: '2026-10-08T10:00:00Z', feedback: [] },
    { id: 'b', cohort_id: 'c1', kind: 'question', created_at: '2026-10-07T10:00:00Z' },
    { id: 'c', cohort_id: 'c1', kind: 'bring-back', created_at: '2026-10-06T10:00:00Z', feedback: [] },
    { id: 'd', cohort_id: 'c1', kind: 'for-feedback', created_at: '2026-10-05T10:00:00Z', feedback: [{ author_id: 'ben' }] },
    { id: 'e', cohort_id: 'c2', kind: 'for-feedback', created_at: '2026-10-04T10:00:00Z', feedback: [{ author_id: 'classmate' }] },
    { id: 'f', cohort_id: 'c2', kind: 'ai-review', created_at: '2026-10-03T10:00:00Z', feedback: [] }
  ];
  const teachers = { c1: ['ben'], c2: ['ben', 'ana'] };
  assert.deepEqual(lib.waitingForFeedback(shares, teachers).map((s) => s.id), ['e', 'b', 'a']);
});

test('feedback from any teacher of the cohort answers a request', () => {
  const shares = [{ id: 'a', cohort_id: 'c2', kind: 'for-feedback', created_at: '2026-10-08T10:00:00Z', feedback: [{ author_id: 'ana' }] }];
  assert.deepEqual(lib.waitingForFeedback(shares, { c2: ['ben', 'ana'] }), []);
});

const C = { session_weekday: 2, session_time: '17:00:00', session_minutes: 75, time_zone: 'America/Denver', starts_on: '2026-10-06' };
const OCT = new Date('2026-10-20T12:00:00Z');
test('a schedule names the zone as it is today, not on the first day', () => {
  assert.equal(lib.scheduleText(C, 'America/Denver', 'en-US', new Date('2026-11-07T12:00:00Z')), 'Tuesdays at 5:00 PM MST, for 75 minutes.');
});
test('a schedule reads in the cohort time zone', () => {
  assert.equal(lib.scheduleText(C, 'America/Denver', 'en-US', OCT), 'Tuesdays at 5:00 PM MDT, for 75 minutes.');
});
test('a schedule adds the reader clock time when it differs', () => {
  assert.equal(lib.scheduleText(C, 'America/New_York', 'en-US', OCT), 'Tuesdays at 5:00 PM MDT, for 75 minutes (7:00 PM EDT where you are).');
});
test('a schedule names the reader day when the session crosses midnight for them', () => {
  assert.equal(lib.scheduleText(C, 'Europe/Berlin', 'en-US', OCT), 'Tuesdays at 5:00 PM MDT, for 75 minutes (Wednesdays at 1:00 AM GMT+2 where you are).');
});
test('a schedule without a day or time says so', () => {
  assert.equal(lib.scheduleText({ session_minutes: 75, time_zone: 'UTC' }), 'The weekly session time is still to come.');
});

const draft = { slug: 'spring', status: 'draft', starts_on: null, session_weekday: null, session_time: null, github_repo: null, github_team: null };
const keysDone = (steps) => steps.filter((s) => s.done).map((s) => s.key);
test('a new draft cohort has every setup step still to do, and only what a leader decides', () => {
  const steps = lib.cohortSetupSteps(draft, [], null);
  assert.deepEqual(steps.map((s) => s.key), ['schedule', 'sessions', 'repo', 'open', 'meet', 'agent']);
  assert.deepEqual(keysDone(steps), []);
  assert.equal(steps.some((s) => /host|Meet links|Rehearse/i.test(s.label)), false);
});
test('the conversation step appears once the repository and team are named, and checks off for a member', () => {
  const c = { ...draft, status: 'open', github_repo: 'humanshaped/cohort-spring', github_team: 'cohort-spring' };
  const invited = lib.cohortSetupSteps(c, [], { state: 'invited' });
  const talk = invited.find((s) => s.key === 'talk');
  assert.equal(talk.done, false);
  assert.equal(talk.href, '/cohort/?c=spring&t=talk');
  assert.deepEqual(keysDone(invited), ['repo', 'open']);
  assert.equal(lib.cohortSetupSteps(c, [], { state: 'member' }).find((s) => s.key === 'talk').done, true);
});
test('once there are sessions, reading the first one is offered, and never keeps the card open', () => {
  const c = { ...draft, status: 'open' };
  const plan = lib.cohortSetupSteps(c, [{ number: 1 }, { number: 0 }], null).find((s) => s.key === 'plan');
  assert.equal(plan.label, 'Read the prep session’s plan');
  assert.equal(plan.href, '/session/?c=spring&s=0');
  assert.equal(plan.optional, true);
});
test('the calendar is a note beside the sessions, never a step', () => {
  const now = new Date('2026-10-23T12:00:00Z');
  const ahead = (extra) => [{ starts_at: '2026-10-28T19:00:00Z', ...extra }, { starts_at: '2026-10-01T19:00:00Z' }];
  assert.match(lib.calendarNote({ status: 'draft' }, ahead({}), now), /once the cohort is open/);
  assert.match(lib.calendarNote({ status: 'open' }, ahead({}), now), /within the hour/);
  assert.match(lib.calendarNote({ status: 'open' }, ahead({ calendar_event_id: 'e1' }), now), /^On everyone’s calendar/);
  assert.equal(lib.calendarNote({ status: 'open' }, ahead({ calendar_error: 'Quota.' }), now), 'The calendar said: Quota.');
  assert.equal(lib.calendarNote({ status: 'open' }, [{ starts_at: '2026-10-01T19:00:00Z' }], now), null);
});
test('connecting an agent is optional, so it never keeps the card open', () => {
  const a = lib.cohortSetupSteps(draft, [], null).find((s) => s.key === 'agent');
  assert.equal(a.optional, true);
  assert.equal(a.href, '/connect/');
});
test('a person sees the form, their waiting request, or the answer', () => {
  assert.equal(lib.requestState(true, null), 'teacher');
  assert.equal(lib.requestState(false, null), 'ask');
  assert.equal(lib.requestState(false, { state: 'waiting' }), 'waiting');
  assert.equal(lib.requestState(false, { state: 'declined' }), 'declined');
});
test('requests waiting for an answer come oldest first, and decided ones drop out', () => {
  const r = [
    { user_id: 'b', state: 'waiting', created_at: '2026-10-05T00:00:00Z' },
    { user_id: 'a', state: 'waiting', created_at: '2026-10-04T00:00:00Z' },
    { user_id: 'c', state: 'declined', created_at: '2026-10-01T00:00:00Z' }
  ];
  assert.deepEqual(lib.waitingRequests(r).map((x) => x.user_id), ['a', 'b']);
});

// The teaching tools (M12).
test('the Meet setup asks for one room per group, by a key that survives a rename', () => {
  const out = lib.meetSetup({ slug: 'f', title: 'F', starts_on: '2026-10-19', session_weekday: 2, session_time: '17:00:00', time_zone: 'America/Denver', session_minutes: 75, weeks: 5 }, [], [],
    [{ id: '1a2b3c4d-0000-4000-8000-000000000000', name: 'Trio A', emails: ['a@example.org', 'b@example.org'] }]);
  assert.deepEqual(out.groups, [{ key: 'g-1a2b3c4d', name: 'Trio A', members: 'a@example.org, b@example.org' }]);
});
test('the last session is the one that started most recently', () => {
  const s = [{ number: 1, starts_at: '2026-10-20T23:00:00Z' }, { number: 2, starts_at: '2026-10-27T23:00:00Z' }];
  assert.equal(lib.lastStarted(s, new Date('2026-10-28T00:00:00Z')).number, 2);
  assert.equal(lib.lastStarted(s, new Date('2026-10-01T00:00:00Z')), null);
});

test("a session's checks come back with each answer in the person's words", () => {
  const checks = [{ id: 'k2', prompt: 'Muddy?', choices: null, created_at: '2' }, { id: 'k1', prompt: 'Which?', choices: ['A', 'B'], created_at: '1' }];
  const answers = [{ check_id: 'k1', user_id: 'u', choice: 2, updated_at: '1' }, { check_id: 'k2', user_id: 'u', body: 'Pipelines', updated_at: '1' }];
  const out = lib.checkAnswers(checks, answers, (id) => id.toUpperCase());
  assert.deepEqual(out.map(k => k.prompt), ['Which?', 'Muddy?']);
  assert.deepEqual(out[0].answers, [{ user_id: 'u', name: 'U', text: 'B' }]);
  assert.equal(out[1].answers[0].text, 'Pipelines');
});

test('the repository step asks the hub to make it', () => {
  assert.equal(lib.cohortSetupSteps(draft, [], null).find((s) => s.key === 'repo').action, 'provision');
});

test('a short name for the address comes from the title, the way the database allows', () => {
  assert.equal(lib.slugFrom('Fall 2026: Evenings!'), 'fall-2026-evenings');
  assert.equal(lib.slugFrom('  Café & Code  '), 'cafe-and-code');
  assert.equal(lib.slugFrom('---'), '');
  assert.equal(lib.slugFrom('x'.repeat(80)).length, 60);
  assert.equal(lib.slugProblem('fall-2026'), null);
  assert.match(lib.slugProblem('Fall 2026'), /lowercase letters/);
  assert.match(lib.slugProblem(''), /short name/);
});

test('the line under a cohort on /cohorts/ says when it begins, how long, and how many', () => {
  assert.equal(lib.openingLine({ starts_on: '2026-11-02', weeks: 5, capacity: 12 }, 'en-US'), 'Begins November 2, 2026, for 5 weeks, with room for 12 people.');
  assert.equal(lib.openingLine({ starts_on: null, weeks: 5, capacity: null }, 'en-US'), 'Dates to come, for 5 weeks.');
});

test('a custom cohort has no weekly rows, time, or length in weeks', () => {
  const c = { id: 'c', slug: 's', schedule: 'custom', starts_on: '2026-12-01', session_weekday: 2, session_time: '17:00', time_zone: 'America/Denver', weeks: 5, session_minutes: 90, status: 'draft' };
  assert.equal(lib.sessionRows(c), null);
  assert.equal(lib.scheduleText(c), 'Each session on its own date, for 90 minutes.');
  assert.equal(lib.openingLine(Object.assign({ session_count: 7 }, c), 'en-US'), 'Begins December 1, 2026, 7 sessions.');
  const steps = lib.cohortSetupSteps(c, [{ number: 1, starts_at: '2026-12-02T00:00:00Z' }]);
  assert.equal(steps[0].key, 'sessions');
  assert.equal(steps[0].label, 'Add the sessions');
  assert.equal(steps[0].done, true);
  assert.equal(lib.cohortSetupSteps(c, [{ number: 1, starts_at: null }])[0].done, false);
  assert.ok(!steps.some((s) => s.key === 'schedule'));
  assert.ok(steps.some((s) => s.key === 'repo'));
});

test('a stored moment fills a form in the cohort\'s own zone', () => {
  assert.deepEqual(lib.zonedParts('2026-12-02T00:00:00Z', 'America/Denver'), { date: '2026-12-01', time: '17:00' });
  const back = lib.zonedToUtc('2026-12-01', '17:00', 'America/Denver').toISOString();
  assert.equal(back, '2026-12-02T00:00:00.000Z');
});

test('outcomesFrom keeps ids and refs, names new ones, drops empty rows', () => {
  const old = [{ id: 'glo:7', ref: 7, name: 'audience', text: 'Old' }];
  const out = lib.outcomesFrom([{ id: 'glo:7', name: ' audience ', text: 'Know who it is for' }, { name: '' }, { name: 'Explain photosynthesis', text: '' }], old);
  assert.equal(out.length, 2);
  assert.deepEqual(out[0], { id: 'glo:7', ref: 7, name: 'audience', text: 'Know who it is for' });
  assert.match(out[1].id, /^o:[a-z0-9]+$/);
  assert.equal(out[1].text, null);
  assert.equal(lib.outcomesFrom([{ id: 'glo:999', name: 'x' }], old)[0].id.startsWith('o:'), true);
});

test('readingsFrom keeps titles, https links, and notes only', () => {
  const out = lib.readingsFrom([{ title: 'Chapter 1', url: 'https://example.org/a', note: 'pages 1-9' }, { title: '', url: 'https://x.org' }, { title: 'Bad link', url: 'javascript:alert(1)' }]);
  assert.deepEqual(out, [{ title: 'Chapter 1', url: 'https://example.org/a', note: 'pages 1-9' }, { title: 'Bad link' }]);
  assert.equal(lib.readingProblem({ title: 'A', url: 'http://x.org' }), 'A link starts with https:// and has no spaces.');
  assert.equal(lib.readingProblem({ title: '', url: 'https://x.org' }), 'Give each link a title people will recognize.');
  assert.equal(lib.readingProblem({ title: 'A', url: '' }), null);
});

// A cohort of your own that people join by its link (build step 7).
const mine = { id: 'c', slug: 'nosilos', schedule: 'custom', listed: false, status: 'open', calendar_by: 'leader' };
test('a new invitation-only cohort asks to invite people, then to poll for its first session', () => {
  const steps = lib.cohortSetupSteps(mine, [{ id: 's1', number: 1, starts_at: null }], null, null, { joined: 0, polls: [] });
  assert.deepEqual(steps.map((s) => s.key), ['invite', 'poll', 'meet', 'plan']);
  assert.equal(steps[0].action, 'invite');
  assert.equal(steps[0].done, false);
  assert.equal(steps[1].label, 'Poll for Session 1');
  assert.equal(steps[1].href, '/teach/times/new/?s=s1');
  assert.equal(steps[1].note, 'No poll');
  assert.ok(!steps.some((s) => s.key === 'repo' || s.key === 'open'));
});
test('people joined, then a poll with answers, then choosing the time', () => {
  const s = [{ id: 's1', number: 1, starts_at: null }];
  const joined = lib.cohortSetupSteps(mine, s, null, null, { joined: 3, polls: [{ session_id: 's1', open: true, answered: 0 }] });
  assert.equal(joined[0].done, true);
  assert.equal(joined[0].note, '3 joined');
  assert.equal(joined[1].done, true);
  assert.equal(joined[1].note, 'No answers yet');
  assert.ok(!joined.some((x) => x.key === 'choose'));
  const answered = lib.cohortSetupSteps(mine, s, null, null, { joined: 3, polls: [{ session_id: 's1', open: true, answered: 5 }] });
  assert.equal(answered[1].note, '5 answered');
});
test('the choose step opens the poll, and a dated session asks for its invitations', () => {
  const s = [{ id: 's1', number: 1, starts_at: null }];
  const steps = lib.cohortSetupSteps(mine, s, null, null, { joined: 3, polls: [{ id: 'p1', session_id: 's1', open: true, answered: 5 }] });
  const choose = steps.find((x) => x.key === 'choose');
  assert.equal(choose.href, '/teach/times/poll/?p=p1');
  const dated = [{ id: 's1', number: 1, starts_at: '2099-01-05T00:00:00Z' }, { id: 's2', number: 2, starts_at: null }];
  const after = lib.cohortSetupSteps(mine, dated, null, null, { joined: 3, polls: [] });
  assert.equal(after.find((x) => x.key === 'poll').label, 'Poll for Session 2');
  assert.equal(after.find((x) => x.key === 'calendar').done, false);
  const sent = lib.cohortSetupSteps(mine, [{ id: 's1', number: 1, starts_at: '2099-01-05T00:00:00Z', calendar_event_id: 'e' }], null, null, { joined: 3, polls: [] });
  assert.equal(sent.find((x) => x.key === 'calendar').done, true);
  assert.equal(sent.find((x) => x.key === 'sessions').done, true);
});
test('a cohort listed on the cohorts page keeps its old steps', () => {
  assert.equal(lib.cohortSetupSteps({ ...mine, listed: true }, [{ number: 1, starts_at: null }], null)[0].key, 'sessions');
});
